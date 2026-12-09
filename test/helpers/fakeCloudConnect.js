// -----------------------------------------------------------------------------
// An in-memory Zimi Cloud Connect for the tests: no network. It hands out
// fake sockets through `createConnection` (the option ZimiController takes)
// and answers the local API like a real controller does.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { ZimiController } from '../../src/zimi/controller.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

export function sampleControlPoints() {
  const on = (kind, extra = {}) => ({ [kind]: { isOn: true, ...extra } });
  const off = (kind, extra = {}) => ({ [kind]: { isOn: false, ...extra } });
  const actions = (...names) => ({ actions: Object.fromEntries(names.map((n) => [n, {}])) });
  return [
    {
      id: 'aaa111_1',
      properties: { name: 'Downlights', roomName: 'Kitchen', controlPointType: 'dimmer' },
      actions: actions('TurnOn', 'TurnOff', 'SetBrightness'),
      states: { isConnected: true, controlState: on('dimmer', { brightness: 60 }) },
    },
    {
      id: 'aaa111_2',
      properties: { name: 'Pantry light', roomName: 'Kitchen', controlPointType: 'light' },
      actions: actions('TurnOn', 'TurnOff'),
      states: { isConnected: true, controlState: off('switch') },
    },
    {
      id: 'bbb222_1',
      properties: { name: 'Heater', roomName: 'Bathroom', controlPointType: 'switch' },
      actions: actions('TurnOn', 'TurnOff'),
      states: { isConnected: true, controlState: off('switch') },
    },
    {
      id: 'ccc333_1',
      properties: { name: 'Power point left', roomName: 'Lounge', controlPointType: 'outlet' },
      actions: actions('TurnOn', 'TurnOff'),
      states: { isConnected: true, controlState: on('outlet') },
    },
    {
      id: 'ddd444_1',
      properties: { name: 'Ceiling fan', roomName: 'Bedroom', controlPointType: 'fan' },
      actions: actions('TurnOn', 'TurnOff', 'SetFanSpeed'),
      states: { isConnected: true, controlState: on('fan', { fanspeed: 3 }) },
    },
    {
      id: 'eee555_1',
      properties: { name: 'Blind', roomName: 'Lounge', controlPointType: 'blind' },
      actions: actions('OpenToPercentage', 'OpenDoor', 'CloseDoor'),
      states: { isConnected: true, controlState: { blind: { openpercentage: 100 } } },
    },
    {
      id: 'fff666_1',
      properties: { name: 'Garage door', roomName: 'Garage', controlPointType: 'garagedoor' },
      actions: actions('OpenToPercentage', 'OpenDoor', 'CloseDoor'),
      states: {
        isConnected: true,
        controlState: {
          garagedoor: { openpercentage: 0 },
          sensor: { garagetemp: 21.5, garagehumidity: 55, doortemp: 14, batterylevel: 90 },
        },
      },
    },
    {
      id: 'ggg777_1',
      properties: { name: 'Goodnight', roomName: '', controlPointType: 'behaviourlink' },
      actions: actions(),
      states: { isConnected: true, controlState: {} },
    },
  ];
}

class FakeSocket extends EventEmitter {
  constructor(hub) {
    super();
    this.hub = hub;
    this.destroyed = false;
  }

  setEncoding() {}

  setKeepAlive() {}

  write(text) {
    this.hub.receive(this, text);
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.hub.sockets.delete(this);
    setImmediate(() => this.emit('close'));
  }
}

export class FakeCloudConnect {
  constructor({
    controlPoints = sampleControlPoints(),
    reachable = true,
    authOk = true,
    gateway = true,
    networkName = 'Home',
  } = {}) {
    this.controlPoints = new Map(controlPoints.map((cp) => [cp.id, clone(cp)]));
    this.reachable = reachable;
    this.authOk = authOk;
    this.gateway = gateway;
    this.networkName = networkName;
    this.sockets = new Set();
    this.connections = [];
    this.requests = [];
    this.actions = [];
    this.createConnection = (options) => this.connect(options);
  }

  connect(options) {
    this.connections.push(options);
    const socket = new FakeSocket(this);
    setImmediate(() => {
      if (!this.reachable) {
        const err = new Error(`connect ECONNREFUSED ${options.host}:${options.port}`);
        err.code = 'ECONNREFUSED';
        socket.emit('error', err);
        socket.destroy();
        return;
      }
      this.sockets.add(socket);
      socket.emit('connect');
    });
    return socket;
  }

  send(socket, response) {
    setImmediate(() => {
      if (!socket.destroyed) {
        socket.emit('data', `${JSON.stringify({ response })}\r\n`);
      }
    });
  }

  receive(socket, text) {
    for (const lineText of text.split('\n')) {
      if (!lineText.trim()) continue;
      const { request } = JSON.parse(lineText);
      this.requests.push(request);
      this.answer(socket, request);
    }
  }

  table(target) {
    return [...this.controlPoints.values()].map((cp) => ({
      id: cp.id,
      [target]: clone(cp[target]),
    }));
  }

  answer(socket, request) {
    if (request.type === 'auth_app') {
      this.send(
        socket,
        this.authOk
          ? { auth_app_success: { accessToken: 'session-token' } }
          : { auth_app_failed: { reason: 'rate limited' } },
      );
      return;
    }
    if (request.type === 'start_session') {
      this.send(socket, { start_session_success: {} });
      return;
    }
    const path = request.path;
    if (path === 'api/v1/gateway/properties') {
      if (!this.gateway) return;
      const deviceIds = new Set([...this.controlPoints.keys()].map((id) => id.split('_')[0]));
      this.send(socket, {
        gateway_properties: {
          properties: {
            brand: 'Zimi',
            product: 'zcc',
            mac: 'AABBCCDDEEFF',
            availableTcps: 4,
            apiVersion: '1.0',
            firmwareVersion: '2.1.0',
            numberOfDevices: deviceIds.size,
            numberOfControlPoints: this.controlPoints.size,
            networkName: this.networkName,
            uptime: 1000,
          },
        },
      });
      return;
    }
    if (path === 'api/v1/controlpoint/manufacture_info') {
      const deviceIds = new Set([...this.controlPoints.keys()].map((id) => id.split('_')[0]));
      this.send(socket, {
        controlpoint_manufacture_info: [...deviceIds].map((id) => ({
          id,
          info: {
            manufacturer: 'Zimi',
            model: 'Zimi device',
            hwVersion: '1',
            firmwareVersion: '3.2',
          },
        })),
      });
      return;
    }
    const table = path.match(/^api\/v1\/controlpoint\/(properties|actions|states)$/);
    if (table && request.method === 'GET') {
      // Two messages, like a large installation streaming its table.
      const entries = this.table(table[1]);
      const half = Math.ceil(entries.length / 2);
      this.send(socket, { [`controlpoint_${table[1]}`]: entries.slice(0, half) });
      this.send(socket, { [`controlpoint_${table[1]}`]: entries.slice(half) });
      return;
    }
    if (path === 'api/v1/controlpoint/actions' && request.method === 'POST') {
      for (const entry of request.body.actions) {
        this.actions.push(entry);
        this.apply(entry);
      }
    }
  }

  apply({ id, action, actionParams }) {
    const cp = this.controlPoints.get(id);
    if (!cp) return;
    const controlState = cp.states.controlState;
    const key = Object.keys(controlState).find((k) => k !== 'sensor');
    const state = { ...controlState[key] };
    if (action === 'TurnOn') state.isOn = true;
    if (action === 'TurnOff') state.isOn = false;
    if (action === 'SetBrightness') {
      state.brightness = actionParams.brightness;
      state.isOn = actionParams.brightness > 0;
    }
    if (action === 'SetFanSpeed') {
      state.fanspeed = actionParams.fanspeed;
      state.isOn = true;
    }
    if (action === 'OpenToPercentage') state.openpercentage = actionParams.openpercentage;
    if (action === 'OpenDoor') state.openpercentage = 100;
    if (action === 'CloseDoor') state.openpercentage = 0;
    this.pushStates(id, { ...cp.states, controlState: { ...controlState, [key]: state } });
  }

  /** The controller reports a new state (wall switch, Zimi app...). */
  pushStates(id, states) {
    const cp = this.controlPoints.get(id);
    cp.states = clone(states);
    for (const socket of this.sockets) {
      this.send(socket, { controlpoint_states_events: [{ id, states: clone(states) }] });
    }
  }

  setConnected(id, connected) {
    const cp = this.controlPoints.get(id);
    this.pushStates(id, { ...cp.states, isConnected: connected });
  }

  /** The link drops (Cloud Connect unplugged, Wi-Fi down). */
  drop() {
    for (const socket of [...this.sockets]) {
      socket.destroy();
    }
  }
}

/** Resolve once the pending setImmediate callbacks ran (a few rounds). */
export async function settle(rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

export const FAST_TIMEOUTS = {
  connect: 200,
  auth: 200,
  session: 200,
  gateway: 50,
  load: 300,
  idle: 20,
};

/**
 * The whole integration against the SDK's fake Gladys and a fake Cloud
 * Connect. `created`: the devices the user already added in Gladys.
 */
export async function startApp({
  createFakeGladys,
  createApp,
  buildDiscoveredDevices,
  hub = new FakeCloudConnect(),
  config = { host: '192.168.1.50', port: 5003 },
  created = true,
  discover,
  connect = true,
} = {}) {
  const probe = createFakeGladys();
  const devices = created ? buildDiscoveredDevices(probe, [...hub.controlPoints.values()]) : [];
  const gladys = createFakeGladys({ config, devices });
  const service = createApp(gladys, {
    createController: (options) =>
      new ZimiController({
        ...options,
        createConnection: hub.createConnection,
        timeouts: FAST_TIMEOUTS,
      }),
    loadClientMac: async () => '02aabbccddee',
    discover: discover ?? (async () => []),
    retryDelaysMs: [20],
  });
  if (connect) {
    await gladys.connect();
  }
  return { gladys, service, hub };
}
