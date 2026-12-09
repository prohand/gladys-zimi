// -----------------------------------------------------------------------------
// TCP client of ONE Zimi Cloud Connect, on the LAN.
//
// Opens the socket, authenticates, reads the device table (manufacture info,
// properties, actions, states), subscribes to the state events and keeps the
// table up to date. Emits:
//   - 'state'  (controlPoint, previousStates): a control point changed (only
//     once connected, not during the initial read);
//   - 'close'  ({ expected }): the socket closed — `expected` is true after
//     close(), false when the Cloud Connect or the network dropped it.
//
// No reconnection logic here: the service (src/service.js) owns the retry
// policy, so a closed controller is simply thrown away and a new one built.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { EventEmitter } from 'node:events';
import { createLogger } from '@gladysassistant/integration-sdk';
import {
  DEFAULT_TCP_PORT,
  RESPONSE,
  actionMessage,
  authoriseMessage,
  gatewayPropertiesMessage,
  getMessage,
  normalizeMac,
  startSessionMessage,
  subscribeMessage,
} from './protocol.js';

const logger = createLogger({ name: 'zimi' });

export const DEFAULT_TIMEOUTS = {
  connect: 10_000,
  auth: 30_000,
  session: 30_000,
  gateway: 10_000,
  // Large installations stream the table in several messages: wait for the
  // count announced by the gateway, or for a quiet period after the last one.
  load: 30_000,
  idle: 3_000,
};

export class ZimiError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'ZimiError';
    this.code = code;
  }
}

// `target` of each table response: the key holding the data in every entry.
const TABLE_TARGETS = {
  [RESPONSE.PROPERTIES]: 'properties',
  [RESPONSE.ACTIONS]: 'actions',
  [RESPONSE.STATES]: 'states',
  [RESPONSE.STATES_EVENTS]: 'states',
};

export class ZimiController extends EventEmitter {
  /**
   * @param {object} options
   * @param {string} options.host Cloud Connect IP address or hostname
   * @param {number} [options.port] TCP port (5003)
   * @param {string} options.clientMac identity of this client towards the controller
   * @param {Function} [options.createConnection] net.createConnection (injected by the tests)
   * @param {object} [options.timeouts] overrides of DEFAULT_TIMEOUTS, in ms
   */
  constructor({ host, port = DEFAULT_TCP_PORT, clientMac, createConnection, timeouts } = {}) {
    super();
    if (!host) {
      throw new ZimiError('NO_HOST', 'The Cloud Connect address is missing');
    }
    this.host = host;
    this.port = Number(port) || DEFAULT_TCP_PORT;
    this.clientMac = clientMac;
    this.createConnection = createConnection ?? net.createConnection;
    this.timeouts = { ...DEFAULT_TIMEOUTS, ...timeouts };
    this.connected = false;
    this.gateway = null;
    /** @type {Map<string, {id: string, properties: object, actions: object, states: object, manufactureInfo: object|null}>} */
    this.controlPoints = new Map();
    this.manufactureInfos = new Map();
    this.socket = null;
    this.buffer = '';
    this.closing = false;
    this.waiters = new Set();
    this.received = new Map();
  }

  /** Open the session and read the whole device table. */
  async connect() {
    await this.open();
    try {
      const auth = await this.request(
        authoriseMessage(this.clientMac),
        (r) => r[RESPONSE.AUTH_SUCCESS] || r[RESPONSE.AUTH_FAILED],
        this.timeouts.auth,
        'AUTH_TIMEOUT',
      );
      const accessToken = auth[RESPONSE.AUTH_SUCCESS]?.accessToken;
      if (!accessToken) {
        // The Cloud Connect rate-limits authorizations: a burst of attempts
        // is refused for a few minutes.
        throw new ZimiError('AUTH_FAILED', 'The Cloud Connect refused the authorization');
      }
      const session = await this.request(
        startSessionMessage(this.clientMac, accessToken),
        (r) => r[RESPONSE.SESSION_SUCCESS] || r[RESPONSE.SESSION_FAILED],
        this.timeouts.session,
        'SESSION_TIMEOUT',
      );
      if (!session[RESPONSE.SESSION_SUCCESS]) {
        throw new ZimiError('SESSION_FAILED', 'The Cloud Connect refused the session');
      }
      try {
        await this.request(
          gatewayPropertiesMessage(),
          (r) => r[RESPONSE.GATEWAY_PROPERTIES],
          this.timeouts.gateway,
          'GATEWAY_TIMEOUT',
        );
      } catch (err) {
        if (err.code !== 'GATEWAY_TIMEOUT') throw err;
        // Older firmwares may not answer: the table counts are then unknown.
        logger.warn('No gateway properties received, reading the device table anyway');
      }
      await this.load('manufacture_info', RESPONSE.MANUFACTURE_INFO, this.gateway?.numberOfDevices);
      const count = await this.load(
        'properties',
        RESPONSE.PROPERTIES,
        this.gateway?.numberOfControlPoints,
      );
      if (count === 0) {
        throw new ZimiError('NO_DEVICES', 'The Cloud Connect sent no device');
      }
      await this.load('actions', RESPONSE.ACTIONS, this.gateway?.numberOfControlPoints);
      await this.load('states', RESPONSE.STATES, this.gateway?.numberOfControlPoints);
      for (const controlPoint of this.controlPoints.values()) {
        const deviceId = controlPoint.id.split('_')[0];
        controlPoint.manufactureInfo = this.manufactureInfos.get(deviceId) ?? null;
      }
      this.write(subscribeMessage());
      this.connected = true;
      return this.gateway;
    } catch (err) {
      this.close();
      throw err;
    }
  }

  /** Close the socket; emits 'close' with `expected: true`. */
  close() {
    this.closing = true;
    this.connected = false;
    if (this.socket) {
      this.socket.destroy();
    }
  }

  /** Send an action to a control point (the new state follows as an event). */
  async setAction(id, action, params) {
    if (!this.connected) {
      throw new ZimiError('NOT_CONNECTED', 'The Cloud Connect is not connected');
    }
    if (!this.controlPoints.has(id)) {
      throw new ZimiError('UNKNOWN_DEVICE', `Unknown Zimi device ${id}`);
    }
    this.write(actionMessage(id, action, params));
  }

  /** Re-read every state: a liveness check of a session that may be stale. */
  async refreshStates() {
    if (!this.connected) {
      throw new ZimiError('NOT_CONNECTED', 'The Cloud Connect is not connected');
    }
    const count = await this.load('states', RESPONSE.STATES, this.controlPoints.size);
    if (count === 0) {
      throw new ZimiError('STATES_TIMEOUT', 'The Cloud Connect did not answer');
    }
    return count;
  }

  // --- Socket ------------------------------------------------------------------

  open() {
    return new Promise((resolve, reject) => {
      let settled = false;
      const socket = this.createConnection({ host: this.host, port: this.port });
      this.socket = socket;
      const timer = setTimeout(() => {
        fail(new ZimiError('CONNECT_TIMEOUT', `No answer from ${this.host}:${this.port}`));
        socket.destroy();
      }, this.timeouts.connect);
      const fail = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      };
      socket.setEncoding?.('utf8');
      socket.once('connect', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        // Detect a silently dead link (Cloud Connect unplugged).
        socket.setKeepAlive?.(true, 60_000);
        resolve();
      });
      socket.on('data', (chunk) => this.onData(chunk));
      socket.on('error', (err) => {
        if (!settled) {
          fail(new ZimiError(err.code ?? 'SOCKET_ERROR', err.message));
          return;
        }
        logger.warn(`Cloud Connect socket error: ${err.message}`);
      });
      socket.on('close', () => {
        fail(new ZimiError('CLOSED', 'The Cloud Connect closed the connection'));
        const expected = this.closing;
        this.connected = false;
        this.socket = null;
        for (const waiter of [...this.waiters]) {
          waiter.onClose();
        }
        this.emit('close', { expected });
      });
    });
  }

  write(message) {
    if (!this.socket) {
      throw new ZimiError('NOT_CONNECTED', 'The Cloud Connect is not connected');
    }
    this.socket.write(message);
  }

  onData(chunk) {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    let index = this.buffer.indexOf('\n');
    while (index !== -1) {
      const text = this.buffer.slice(0, index).trim();
      this.buffer = this.buffer.slice(index + 1);
      if (text) {
        this.onLine(text);
      }
      index = this.buffer.indexOf('\n');
    }
  }

  onLine(text) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      logger.warn('Unreadable message from the Cloud Connect, ignored');
      return;
    }
    const response = message?.response;
    if (!response || typeof response !== 'object') {
      return;
    }
    this.handle(response);
    for (const waiter of [...this.waiters]) {
      waiter.onResponse(response);
    }
  }

  handle(response) {
    if (response[RESPONSE.GATEWAY_PROPERTIES]) {
      this.updateGateway(response[RESPONSE.GATEWAY_PROPERTIES].properties);
    }
    if (Array.isArray(response[RESPONSE.MANUFACTURE_INFO])) {
      const received = this.receivedSet(RESPONSE.MANUFACTURE_INFO);
      for (const { id, info } of response[RESPONSE.MANUFACTURE_INFO]) {
        if (id && info) {
          this.manufactureInfos.set(id, info);
          received.add(id);
        }
      }
    }
    for (const [key, target] of Object.entries(TABLE_TARGETS)) {
      if (Array.isArray(response[key])) {
        this.updateTable(key, target, response[key]);
      }
    }
    if (response[RESPONSE.ZCC_STATUS]) {
      // The Cloud Connect asks its clients to start over (restart, new
      // configuration from the Zimi app): drop the session, the service
      // reconnects and re-reads the table.
      logger.warn('The Cloud Connect asked for a reconnection');
      this.socket?.destroy();
    }
  }

  updateGateway(properties) {
    if (!properties) return;
    this.gateway = {
      brand: properties.brand ?? null,
      product: properties.product ?? null,
      mac: properties.mac ? normalizeMac(properties.mac) : null,
      apiVersion: properties.apiVersion ?? null,
      firmwareVersion: properties.firmwareVersion ?? null,
      numberOfDevices: Number(properties.numberOfDevices) || 0,
      numberOfControlPoints: Number(properties.numberOfControlPoints) || 0,
      networkName: properties.networkName ?? null,
    };
  }

  updateTable(key, target, entries) {
    const received = this.receivedSet(key === RESPONSE.STATES_EVENTS ? RESPONSE.STATES : key);
    for (const entry of entries) {
      const id = entry?.id;
      if (!id || entry[target] === undefined) continue;
      received.add(id);
      let controlPoint = this.controlPoints.get(id);
      if (!controlPoint) {
        controlPoint = { id, properties: {}, actions: {}, states: {}, manufactureInfo: null };
        this.controlPoints.set(id, controlPoint);
      }
      const previous = controlPoint[target];
      if (JSON.stringify(previous) === JSON.stringify(entry[target])) continue;
      controlPoint[target] = entry[target];
      if (target === 'states' && this.connected) {
        this.emit('state', controlPoint, previous);
      }
    }
  }

  receivedSet(key) {
    if (!this.received.has(key)) {
      this.received.set(key, new Set());
    }
    return this.received.get(key);
  }

  // --- Request helpers -----------------------------------------------------------

  /** Write a message and resolve the first response matching `match`. */
  request(message, match, timeoutMs, timeoutCode) {
    return new Promise((resolve, reject) => {
      const waiter = {
        onResponse: (response) => {
          if (match(response)) done(() => resolve(response));
        },
        onClose: () =>
          done(() => reject(new ZimiError('CLOSED', 'The Cloud Connect closed the connection'))),
      };
      const timer = setTimeout(
        () => done(() => reject(new ZimiError(timeoutCode, 'No answer from the Cloud Connect'))),
        timeoutMs,
      );
      const done = (settle) => {
        clearTimeout(timer);
        this.waiters.delete(waiter);
        settle();
      };
      this.waiters.add(waiter);
      try {
        this.write(message);
      } catch (err) {
        done(() => reject(err));
      }
    });
  }

  /**
   * GET one table and wait until `expected` entries arrived — or, when the
   * count is unknown or never reached, for a quiet period after the last
   * message. Resolves the number of entries received.
   */
  load(target, key, expected) {
    const received = new Set();
    this.received.set(key, received);
    return new Promise((resolve, reject) => {
      let idleTimer = null;
      const waiter = {
        onResponse: (response) => {
          const matches =
            response[key] !== undefined ||
            (key === RESPONSE.STATES && response[RESPONSE.STATES_EVENTS] !== undefined);
          if (!matches) return;
          if (expected > 0 && received.size >= expected) {
            finish();
            return;
          }
          clearTimeout(idleTimer);
          idleTimer = setTimeout(finish, this.timeouts.idle);
        },
        onClose: () => {
          cleanup();
          reject(new ZimiError('CLOSED', 'The Cloud Connect closed the connection'));
        },
      };
      const overall = setTimeout(finish, this.timeouts.load);
      function cleanup() {
        clearTimeout(overall);
        clearTimeout(idleTimer);
        waiters.delete(waiter);
      }
      const waiters = this.waiters;
      function finish() {
        cleanup();
        resolve(received.size);
      }
      this.waiters.add(waiter);
      try {
        this.write(getMessage(target));
      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}
