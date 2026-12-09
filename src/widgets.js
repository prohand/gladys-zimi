// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`).
//
// `zimi_overview`: the Cloud Connect link and the house at a glance — how many
// Zimi devices, how many are on, offline, covers open — with two shortcuts:
// turn every light off, re-read the states.
//
// The content is declarative (the core renders it with its own theme). The
// service nudges the dashboards when the numbers change, the TTL is a safety
// net.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS, createLogger } from '@gladysassistant/integration-sdk';
import { STATUS } from './service.js';

const logger = createLogger({ name: 'widgets' });

export const OVERVIEW_WIDGET = 'zimi_overview';

export const OVERVIEW_ACTIONS = { ALL_LIGHTS_OFF: 'all_lights_off', REFRESH: 'refresh' };

const STATUS_TEXT = {
  [STATUS.CONNECTED]: {
    value: { en: 'Connected', fr: 'Connecté', de: 'Verbunden', es: 'Conectado' },
    color: WIDGET_COLORS.SUCCESS,
  },
  [STATUS.CONNECTING]: {
    value: { en: 'Connecting', fr: 'Connexion…', de: 'Verbinde…', es: 'Conectando' },
    color: WIDGET_COLORS.INFO,
  },
  [STATUS.DISCONNECTED]: {
    value: { en: 'Disconnected', fr: 'Déconnecté', de: 'Getrennt', es: 'Desconectado' },
    color: WIDGET_COLORS.DANGER,
  },
  [STATUS.STOPPED]: {
    value: { en: 'Stopped', fr: 'Arrêté', de: 'Gestoppt', es: 'Detenido' },
    color: WIDGET_COLORS.NEUTRAL,
  },
};

function overviewContent(service) {
  const summary = service.summary();
  const components = [
    {
      type: 'value',
      label: { en: 'Devices', fr: 'Appareils', de: 'Geräte', es: 'Dispositivos' },
      icon: 'grid',
      value: summary.devices,
    },
    {
      type: 'value',
      label: { en: 'On', fr: 'Allumés', de: 'Eingeschaltet', es: 'Encendidos' },
      icon: 'sun',
      value: summary.switchedOn,
      color: summary.switchedOn > 0 ? WIDGET_COLORS.PRIMARY : WIDGET_COLORS.NEUTRAL,
    },
    {
      type: 'value',
      label: { en: 'Offline', fr: 'Hors ligne', de: 'Offline', es: 'Sin conexión' },
      icon: 'wifi-off',
      value: summary.offline,
      color: summary.offline > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
    },
    {
      type: 'value',
      label: {
        en: 'Covers open',
        fr: 'Volets ouverts',
        de: 'Offene Rollos',
        es: 'Persianas abiertas',
      },
      icon: 'sidebar',
      value: summary.coversOpen,
    },
  ];
  const { value, color } = STATUS_TEXT[summary.status] ?? STATUS_TEXT[STATUS.STOPPED];
  const items = [{ label: 'Cloud Connect', icon: 'radio', value, color }];
  if (summary.host) {
    items.push({
      label: { en: 'Address', fr: 'Adresse', de: 'Adresse', es: 'Dirección' },
      icon: 'server',
      value: `${summary.host}:${summary.port}`,
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (summary.networkName) {
    items.push({
      label: { en: 'Zimi network', fr: 'Réseau Zimi', de: 'Zimi-Netzwerk', es: 'Red Zimi' },
      icon: 'share-2',
      value: String(summary.networkName).slice(0, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  if (summary.firmwareVersion) {
    items.push({
      label: { en: 'Firmware', fr: 'Micrologiciel', de: 'Firmware', es: 'Firmware' },
      icon: 'cpu',
      value: String(summary.firmwareVersion).slice(0, 40),
      color: WIDGET_COLORS.NEUTRAL,
    });
  }
  components.push({ type: 'status', items });
  if (summary.connected) {
    components.push(
      {
        type: 'button',
        label: {
          en: 'All lights off',
          fr: 'Tout éteindre',
          de: 'Alle Lichter aus',
          es: 'Apagar todo',
        },
        icon: 'power',
        style: 'secondary',
        action: { key: OVERVIEW_ACTIONS.ALL_LIGHTS_OFF, confirm: true },
      },
      {
        type: 'button',
        label: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
        icon: 'refresh-cw',
        style: 'secondary',
        action: { key: OVERVIEW_ACTIONS.REFRESH },
      },
    );
  }
  return { ttl_seconds: 60, components };
}

export const WIDGETS = {
  [OVERVIEW_WIDGET]: {
    async get(service) {
      logger.debug(`onWidgetGet <- ${OVERVIEW_WIDGET}`);
      return overviewContent(service);
    },

    // Resolves the toast; throwing shows the error instead.
    async action(service, { actionKey }) {
      logger.info(`onWidgetAction <- ${OVERVIEW_WIDGET}.${actionKey}`);
      if (actionKey === OVERVIEW_ACTIONS.ALL_LIGHTS_OFF) {
        const count = await service.switchGroup({ target: 'lights', state: 'off' });
        return {
          en: `${count} light(s) turned off`,
          fr: `${count} lumière(s) éteinte(s)`,
          de: `${count} Licht(er) ausgeschaltet`,
          es: `${count} luz/luces apagada(s)`,
        };
      }
      if (actionKey === OVERVIEW_ACTIONS.REFRESH) {
        await service.refreshStates();
        return {
          en: 'States refreshed',
          fr: 'États actualisés',
          de: 'Zustände aktualisiert',
          es: 'Estados actualizados',
        };
      }
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};
