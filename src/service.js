// -----------------------------------------------------------------------------
// The Zimi service: one Cloud Connect, bridged to Gladys.
//
//   - connects (configured address, or the first controller found on the LAN),
//     reconnects with a backoff when the link drops;
//   - publishes the control points as Gladys devices and their states, live
//     from the Cloud Connect events;
//   - runs the Gladys commands, the scene actions and the widget shortcuts;
//   - fires the scene triggers (device offline/online, controller link).
//
// Everything that touches the network is injected (`createController`,
// `discover`, `loadClientMac`) so the tests run against a fake Cloud Connect.
// -----------------------------------------------------------------------------

import { DEVICE_TRANSPORTS, createLogger } from '@gladysassistant/integration-sdk';
import { ZimiController } from './zimi/controller.js';
import { discoverControllers } from './zimi/discovery.js';
import { loadClientMac } from './zimi/clientId.js';
import {
  ACTIONS,
  CONTROL_POINT_TYPES,
  OPEN_CLOSE_TOLERANCE,
  controlPointName,
  controlPointRoom,
  controlPointType,
  isConnected,
  isOn,
  openPercentage,
} from './zimi/protocol.js';
import {
  blueprintOf,
  buildDiscoveredDevices,
  deviceExternalIdOf,
  statesOf,
  supportedControlPoints,
} from './devices/index.js';

const logger = createLogger({ name: 'zimi-service' });

// Scene trigger keys, as declared in the manifest `scene_triggers`.
export const TRIGGERS = {
  DEVICE_CONNECTIVITY: 'device_connectivity_changed',
  CONTROLLER_CONNECTION: 'controller_connection_changed',
};
export const SCENE_TRIGGER_KEYS = Object.values(TRIGGERS);

// Delays between two connection attempts; the last one repeats. The Cloud
// Connect rate-limits authorizations, so the retries slow down quickly.
export const RETRY_DELAYS_MS = [5_000, 15_000, 30_000, 60_000, 300_000];
// Periodic re-read of every state: proves the session is alive (zcc-helper's
// watchdog does the same every 30 minutes).
export const REFRESH_INTERVAL_MS = 30 * 60 * 1000;
// Trailing delay of the widget nudges (the core drops more than 1 per 10 s).
const WIDGET_NUDGE_DELAY_MS = 10_000;
const TRANSPORTS_BATCH = 100;

export const STATUS = {
  STOPPED: 'stopped',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
};

const MESSAGES = {
  noController: {
    en: 'No Zimi Cloud Connect found on the network: enter its IP address.',
    fr: 'Aucun Zimi Cloud Connect trouvé sur le réseau : saisissez son adresse IP.',
    de: 'Kein Zimi Cloud Connect im Netzwerk gefunden: IP-Adresse eingeben.',
    es: 'No se encontró ningún Zimi Cloud Connect en la red: introduzca su IP.',
  },
  authFailed: {
    en: 'The Cloud Connect refused the connection. Wait 5 minutes, then save again.',
    fr: 'Le Cloud Connect a refusé la connexion. Attendez 5 minutes puis réenregistrez.',
    de: 'Der Cloud Connect hat die Verbindung abgelehnt. 5 Minuten warten, dann erneut speichern.',
    es: 'El Cloud Connect rechazó la conexión. Espere 5 minutos y vuelva a guardar.',
  },
  unreachable: (host, port) => ({
    en: `Cannot reach the Cloud Connect at ${host}:${port}. Retrying.`,
    fr: `Impossible de joindre le Cloud Connect sur ${host}:${port}. Nouvel essai en cours.`,
    de: `Cloud Connect unter ${host}:${port} nicht erreichbar. Neuer Versuch läuft.`,
    es: `No se puede contactar con el Cloud Connect en ${host}:${port}. Reintentando.`,
  }),
  lost: {
    en: 'Connection to the Cloud Connect lost. Reconnecting.',
    fr: 'Connexion au Cloud Connect perdue. Reconnexion en cours.',
    de: 'Verbindung zum Cloud Connect verloren. Verbindung wird wiederhergestellt.',
    es: 'Conexión con el Cloud Connect perdida. Reconectando.',
  },
};

export class ZimiService {
  /**
   * @param {import('@gladysassistant/integration-sdk').GladysIntegration} gladys
   * @param {object} [options]
   * @param {Function} [options.createController] (options) => ZimiController
   * @param {Function} [options.discover] (gladys) => Promise<controller descriptions>
   * @param {Function} [options.loadClientMac] () => Promise<string>
   * @param {string[]} [options.widgetKeys] widgets to nudge when the data changes
   * @param {number[]} [options.retryDelaysMs] overrides RETRY_DELAYS_MS
   */
  constructor(gladys, options = {}) {
    this.gladys = gladys;
    this.createController = options.createController ?? ((opts) => new ZimiController(opts));
    this.discover = options.discover ?? discoverControllers;
    this.loadClientMac = options.loadClientMac ?? loadClientMac;
    this.config = null;
    this.controller = null;
    this.status = STATUS.STOPPED;
    this.lastError = null;
    this.host = null;
    this.port = null;
    this.attempt = 0;
    this.retryTimer = null;
    this.refreshTimer = null;
    this.nudgeTimer = null;
    // Set when an established link dropped: its restoration is an event.
    this.linkLost = false;
    this.generation = 0;
    this.clientMac = null;
    this.widgetKeys = options.widgetKeys ?? [];
    this.retryDelaysMs = options.retryDelaysMs ?? RETRY_DELAYS_MS;
  }

  // --- Lifecycle -----------------------------------------------------------------

  /** (Re)start with a configuration: drops the current session, if any. */
  async start(config) {
    this.stop();
    this.config = config;
    this.status = STATUS.CONNECTING;
    this.attempt = 0;
    await this.connect();
  }

  /** Close everything; no reconnection until the next start(). */
  stop() {
    this.generation += 1;
    clearTimeout(this.retryTimer);
    clearInterval(this.refreshTimer);
    clearTimeout(this.nudgeTimer);
    this.retryTimer = null;
    this.refreshTimer = null;
    this.nudgeTimer = null;
    const controller = this.controller;
    this.controller = null;
    if (controller) {
      controller.removeAllListeners();
      controller.close();
    }
    this.status = STATUS.STOPPED;
  }

  get connected() {
    return this.status === STATUS.CONNECTED && Boolean(this.controller?.connected);
  }

  /** One connection attempt; schedules the next one when it fails. */
  async connect() {
    const generation = this.generation;
    this.status = STATUS.CONNECTING;
    let controller;
    try {
      this.clientMac ??= await this.loadClientMac();
      const target = await this.resolveTarget();
      if (generation !== this.generation) return false;
      if (!target) {
        this.lastError = 'NO_CONTROLLER';
        await this.reportDisconnected(MESSAGES.noController);
        this.scheduleRetry(generation);
        return false;
      }
      this.host = target.host;
      this.port = target.port;
      controller = this.createController({
        host: target.host,
        port: target.port,
        clientMac: this.clientMac,
      });
      await controller.connect();
    } catch (err) {
      if (generation !== this.generation) return false;
      this.lastError = err.code ?? err.message;
      logger.warn(`Connection to the Cloud Connect failed: ${err.message}`);
      await this.reportDisconnected(
        err.code === 'AUTH_FAILED' || err.code === 'SESSION_FAILED'
          ? MESSAGES.authFailed
          : MESSAGES.unreachable(this.host, this.port),
      );
      this.scheduleRetry(generation);
      return false;
    }
    if (generation !== this.generation) {
      // stop() or a new start() happened while connecting.
      controller.close();
      return false;
    }
    this.controller = controller;
    this.attempt = 0;
    this.lastError = null;
    this.status = STATUS.CONNECTED;
    controller.on('state', (controlPoint, previous) => {
      this.onControlPointState(controlPoint, previous).catch((err) =>
        logger.error('Publishing a Zimi state failed', err),
      );
    });
    controller.on('close', ({ expected }) => {
      if (!expected && generation === this.generation) {
        this.onConnectionLost(generation).catch((err) =>
          logger.error('Handling the lost connection failed', err),
        );
      }
    });
    this.refreshTimer = setInterval(
      () => this.refreshStates().catch(() => {}),
      REFRESH_INTERVAL_MS,
    );
    logger.info(
      `Connected to the Cloud Connect ${this.host}:${this.port} (${controller.controlPoints.size} control points)`,
    );
    try {
      await this.publishAll();
      await this.gladys.setConnectionStatus(true);
    } catch (err) {
      // The Zimi link is up: keep it, the next Gladys (re)connection or scan
      // publishes again.
      logger.error('Publishing the Zimi devices to Gladys failed', err);
    }
    if (this.linkLost) {
      this.linkLost = false;
      await this.fireControllerEvent('connected');
    }
    this.nudgeWidgets(true);
    return true;
  }

  /** The configured address, or the first Cloud Connect found on the LAN. */
  async resolveTarget() {
    if (this.config.host) {
      return { host: this.config.host, port: this.config.port };
    }
    const found = await this.discover(this.gladys);
    if (found.length === 0) {
      return null;
    }
    if (found.length > 1) {
      logger.warn(
        `${found.length} Cloud Connect found, using ${found[0].host}: enter an address to pick another one`,
      );
    }
    return { host: found[0].host, port: found[0].port || this.config.port };
  }

  /** Skip the backoff wait: try to connect now (manifest action). */
  async retryNow() {
    if (this.connected || !this.config) return this.connected;
    if (this.status === STATUS.CONNECTING) return false;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    return this.connect();
  }

  scheduleRetry(generation) {
    if (generation !== this.generation) return;
    const delays = this.retryDelaysMs;
    const delay = delays[Math.min(this.attempt, delays.length - 1)];
    this.attempt += 1;
    this.status = STATUS.DISCONNECTED;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect().catch((err) => logger.error('Reconnection failed', err));
    }, delay);
  }

  async onConnectionLost(generation) {
    logger.warn('Connection to the Cloud Connect lost');
    clearInterval(this.refreshTimer);
    this.refreshTimer = null;
    const lostController = this.controller;
    this.controller = null;
    lostController?.removeAllListeners();
    this.lastError = 'CONNECTION_LOST';
    this.linkLost = true;
    await this.reportDisconnected(MESSAGES.lost, lostController);
    await this.fireControllerEvent('disconnected');
    this.nudgeWidgets(true);
    this.scheduleRetry(generation);
  }

  async reportDisconnected(message, lostController) {
    this.status = STATUS.DISCONNECTED;
    await this.gladys.setConnectionStatus(false, message).catch(() => {});
    const controlPoints = lostController
      ? supportedControlPoints(lostController.controlPoints.values())
      : [];
    await this.publishTransports(
      controlPoints.map((controlPoint) => ({
        external_id: deviceExternalIdOf(this.gladys, controlPoint),
        transport: DEVICE_TRANSPORTS.UNREACHABLE,
      })),
    );
  }

  /** Re-read every state from the Cloud Connect; a dead session reconnects. */
  async refreshStates() {
    if (!this.connected) {
      throw new Error('The Cloud Connect is not connected');
    }
    try {
      return await this.controller.refreshStates();
    } catch (err) {
      logger.warn(`State refresh failed, reconnecting: ${err.message}`);
      // Dropping the socket (not close()) counts as a lost link: the 'close'
      // handler reconnects.
      this.controller?.socket?.destroy();
      throw err;
    }
  }

  // --- Gladys side ---------------------------------------------------------------

  controlPoints() {
    return this.controller ? supportedControlPoints(this.controller.controlPoints.values()) : [];
  }

  /** Publish the devices, their states and their transport badges. */
  async publishAll() {
    if (!this.controller) return;
    const controlPoints = this.controlPoints();
    await this.gladys.publishDiscoveredDevices(buildDiscoveredDevices(this.gladys, controlPoints));
    await this.gladys.publishChangedStates(
      controlPoints.flatMap((cp) => statesOf(this.gladys, cp)),
    );
    await this.publishTransports(controlPoints.map((cp) => this.transportEntry(cp)));
  }

  /** Re-send the states of one device (Gladys just created it). */
  async publishDeviceStates(deviceExternalId) {
    const controlPoint = this.findControlPoint(deviceExternalId);
    if (!controlPoint) return;
    await this.gladys.publishChangedStates(statesOf(this.gladys, controlPoint));
    await this.publishTransports([this.transportEntry(controlPoint)]);
  }

  transportEntry(controlPoint) {
    return {
      external_id: deviceExternalIdOf(this.gladys, controlPoint),
      transport: isConnected(controlPoint)
        ? DEVICE_TRANSPORTS.LOCAL
        : DEVICE_TRANSPORTS.UNREACHABLE,
    };
  }

  /** Transport badges, for the devices the user created only. */
  async publishTransports(entries) {
    const created = new Set((this.gladys.devices ?? []).map((device) => device.external_id));
    const known = entries.filter((entry) => created.has(entry.external_id));
    for (let i = 0; i < known.length; i += TRANSPORTS_BATCH) {
      await this.gladys
        .publishTransports(known.slice(i, i + TRANSPORTS_BATCH))
        .catch((err) => logger.warn(`Publishing the transports failed: ${err.message}`));
    }
  }

  async onControlPointState(controlPoint, previous) {
    if (!blueprintOf(controlPoint)) return;
    await this.gladys.publishChangedStates(statesOf(this.gladys, controlPoint));
    const wasOnline = previous?.isConnected === true;
    const online = isConnected(controlPoint);
    // The first states of a control point (no previous states) are not a
    // transition: no event.
    if (previous && Object.keys(previous).length > 0 && wasOnline !== online) {
      await this.publishTransports([this.transportEntry(controlPoint)]);
      await this.gladys
        .publishSceneEvent(TRIGGERS.DEVICE_CONNECTIVITY, {
          device: deviceExternalIdOf(this.gladys, controlPoint),
          status: online ? 'online' : 'offline',
          device_name: controlPointName(controlPoint),
          room: controlPointRoom(controlPoint),
        })
        .catch((err) => logger.warn(`Scene event failed: ${err.message}`));
    }
    this.nudgeWidgets();
  }

  async fireControllerEvent(status) {
    await this.gladys
      .publishSceneEvent(TRIGGERS.CONTROLLER_CONNECTION, { status, host: this.host })
      .catch((err) => logger.warn(`Scene event failed: ${err.message}`));
  }

  /**
   * Ask the dashboards to re-pull the widgets: at once on a connection
   * change, else at most every 10 s (trailing) so a burst of state events
   * ends with an up-to-date card instead of a dropped nudge.
   */
  nudgeWidgets(now = false) {
    if (this.widgetKeys.length === 0) return;
    if (now) {
      clearTimeout(this.nudgeTimer);
      this.nudgeTimer = null;
      for (const key of this.widgetKeys) this.gladys.requestWidgetRefresh(key);
      return;
    }
    if (this.nudgeTimer) return;
    this.nudgeTimer = setTimeout(() => {
      this.nudgeTimer = null;
      for (const key of this.widgetKeys) this.gladys.requestWidgetRefresh(key);
    }, WIDGET_NUDGE_DELAY_MS);
  }

  findControlPoint(deviceExternalId) {
    return this.controlPoints().find(
      (controlPoint) => deviceExternalIdOf(this.gladys, controlPoint) === deviceExternalId,
    );
  }

  requireConnected() {
    if (!this.connected) {
      throw new Error('The Zimi Cloud Connect is not connected');
    }
  }

  requireControlPoint(deviceExternalId) {
    this.requireConnected();
    const controlPoint = this.findControlPoint(deviceExternalId);
    if (!controlPoint) {
      throw new Error(`Unknown Zimi device ${deviceExternalId}`);
    }
    return controlPoint;
  }

  async run(controlPoint, actions) {
    for (const { action, params } of actions) {
      await this.controller.setAction(controlPoint.id, action, params);
    }
  }

  // --- Commands ------------------------------------------------------------------

  /** A Gladys command on a device feature (onSetValue). */
  async setValue(device, feature, value) {
    const controlPoint = this.requireControlPoint(device.external_id);
    const prefix = `${device.external_id}:`;
    if (!feature.external_id.startsWith(prefix)) {
      throw new Error(`Feature ${feature.external_id} does not belong to ${device.external_id}`);
    }
    const featureKey = feature.external_id.slice(prefix.length);
    const actions = blueprintOf(controlPoint).command(controlPoint, featureKey, value);
    if (!actions) {
      throw new Error(`No command for the feature ${feature.external_id}`);
    }
    await this.run(controlPoint, actions);
  }

  /**
   * Switch a whole group on or off (covers: open or close), optionally in one
   * Zimi room. Resolves the number of devices commanded.
   */
  async switchGroup({ target = 'lights', state = 'off', room = '' } = {}) {
    this.requireConnected();
    const on = state === 'on';
    const wantedRoom = String(room ?? '')
      .trim()
      .toLowerCase();
    const groups = target === 'all' ? ['lights', 'switches', 'fans'] : [target];
    const selected = this.controlPoints().filter((controlPoint) => {
      if (!groups.includes(blueprintOf(controlPoint).group)) return false;
      if (wantedRoom && (controlPointRoom(controlPoint) ?? '').toLowerCase() !== wantedRoom) {
        return false;
      }
      return isConnected(controlPoint);
    });
    for (const controlPoint of selected) {
      await this.run(controlPoint, blueprintOf(controlPoint).power(controlPoint, on));
    }
    return selected.length;
  }

  /** Fade a dimmer to a brightness over a duration (SetBrightness + timeperiod). */
  async fade(deviceExternalId, brightness, durationSeconds) {
    const controlPoint = this.requireControlPoint(deviceExternalId);
    if (controlPointType(controlPoint) !== CONTROL_POINT_TYPES.DIMMER) {
      throw new Error('Only a Zimi dimmer can fade');
    }
    const level = Math.max(0, Math.min(100, Math.round(Number(brightness))));
    const seconds = Math.max(0, Math.min(3600, Math.round(Number(durationSeconds) || 0)));
    if (!Number.isFinite(level)) {
      throw new Error(`Invalid brightness: ${brightness}`);
    }
    await this.controller.setAction(controlPoint.id, ACTIONS.SET_BRIGHTNESS, {
      brightness: level,
      timeperiod: seconds,
    });
    return level;
  }

  /** What the widget and the configuration screen show. */
  summary() {
    const controlPoints = this.controlPoints();
    const gateway = this.controller?.gateway ?? null;
    return {
      status: this.status,
      connected: this.connected,
      host: this.host,
      port: this.port,
      lastError: this.lastError,
      networkName: gateway?.networkName ?? null,
      firmwareVersion: gateway?.firmwareVersion ?? null,
      devices: controlPoints.length,
      offline: controlPoints.filter((cp) => !isConnected(cp)).length,
      lightsOn: controlPoints.filter((cp) => blueprintOf(cp).group === 'lights' && isOn(cp)).length,
      switchedOn: controlPoints.filter(
        (cp) => ['lights', 'switches', 'fans'].includes(blueprintOf(cp).group) && isOn(cp),
      ).length,
      coversOpen: controlPoints.filter(
        (cp) =>
          blueprintOf(cp).group === 'covers' && (openPercentage(cp) ?? 0) > OPEN_CLOSE_TOLERANCE,
      ).length,
    };
  }
}
