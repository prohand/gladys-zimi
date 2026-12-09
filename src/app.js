// -----------------------------------------------------------------------------
// SDK wiring: registers every handler on a GladysIntegration (the real one in
// index.js, the SDK's fake Gladys in the tests) and returns the Zimi service.
// Handlers must be registered BEFORE gladys.connect().
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './config.js';
import { ZimiService } from './service.js';
import { ACTION_HANDLERS } from './actions.js';
import { SCENE_ACTIONS } from './scenes.js';
import { WIDGETS } from './widgets.js';

const logger = createLogger({ name: 'app' });

const sameTarget = (a, b) => a.host === b.host && a.port === b.port;

/**
 * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
 * @param {object} [serviceOptions] injected into ZimiService (tests)
 */
export function createApp(gladys, serviceOptions = {}) {
  const service = new ZimiService(gladys, {
    widgetKeys: Object.keys(WIDGETS),
    ...serviceOptions,
  });

  // (Re)start the Cloud Connect session only when needed: a Gladys
  // reconnection or a config save that keeps the address does not drop a
  // working Zimi link (the Cloud Connect rate-limits authorizations).
  async function applyConfig(rawConfig) {
    const config = normalizeConfig(rawConfig);
    if (service.config && sameTarget(service.config, config) && service.connected) {
      service.config = config;
      await service.publishAll();
      await gladys.setConnectionStatus(true);
      return;
    }
    await service.start(config);
  }

  // --- Discovery: the user opens the Discovery screen -------------------------
  gladys.onScanRequest(async () => {
    logger.info('onScanRequest -> publishing the Zimi devices');
    if (!service.connected) {
      await service.retryNow();
    }
    await service.publishAll();
  });

  // --- Command: the user acts on a device feature -----------------------------
  // Throwing acks the command as failed; the new state comes back as a Cloud
  // Connect event.
  gladys.onSetValue(async (device, feature, value) => {
    logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
    await service.setValue(device, feature, value);
  });

  // A device just created by the user: Gladys dropped its states until now.
  gladys.onDeviceCreated(async (device) => {
    await service.publishDeviceStates(device.external_id);
  });

  // --- Manifest actions (Configuration screen) --------------------------------
  for (const [actionKey, handler] of Object.entries(ACTION_HANDLERS)) {
    gladys.onAction(actionKey, () => handler(service));
  }

  // --- Scene actions ------------------------------------------------------------
  for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(actionKey, (fields) => handler(service, fields));
  }

  // --- Dashboard widgets --------------------------------------------------------
  for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
    gladys.onWidgetGet(widgetKey, (request) => widget.get(service, request));
    gladys.onWidgetAction(widgetKey, (actionKey, params) =>
      widget.action(service, { actionKey, params }),
    );
  }

  // --- Configuration -------------------------------------------------------------
  gladys.onConfigUpdated(async (newConfig) => {
    logger.info('onConfigUpdated -> applying the new configuration');
    await applyConfig(newConfig);
  });

  gladys.on('connected', async () => {
    try {
      await applyConfig(await gladys.getConfig());
    } catch (err) {
      logger.error('Post-connection initialization failed', err);
      await gladys
        .setConnectionStatus(false, {
          en: 'Initialization failed, check the integration logs.',
          fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
          de: 'Initialisierung fehlgeschlagen, Integrationsprotokolle prüfen.',
          es: 'La inicialización falló, revise los registros de la integración.',
        })
        .catch(() => {});
    }
  });

  return service;
}
