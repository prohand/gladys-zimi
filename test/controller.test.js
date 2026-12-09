import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ZimiController } from '../src/zimi/controller.js';
import { FAST_TIMEOUTS, FakeCloudConnect, settle } from './helpers/fakeCloudConnect.js';

function controllerFor(hub, options = {}) {
  return new ZimiController({
    host: '192.168.1.50',
    port: 5003,
    clientMac: '02aabbccddee',
    createConnection: hub.createConnection,
    timeouts: FAST_TIMEOUTS,
    ...options,
  });
}

test('connect authenticates, reads the whole table and subscribes', async () => {
  const hub = new FakeCloudConnect();
  const controller = controllerFor(hub);
  const gateway = await controller.connect();
  try {
    assert.equal(controller.connected, true);
    assert.equal(gateway.networkName, 'Home');
    assert.equal(gateway.mac, 'aa:bb:cc:dd:ee:ff');
    assert.equal(controller.controlPoints.size, hub.controlPoints.size);
    const dimmer = controller.controlPoints.get('aaa111_1');
    assert.equal(dimmer.properties.controlPointType, 'dimmer');
    assert.ok(dimmer.actions.actions.SetBrightness);
    assert.equal(dimmer.states.controlState.dimmer.brightness, 60);
    assert.equal(dimmer.manufactureInfo.model, 'Zimi device');
    assert.deepEqual(hub.connections, [{ host: '192.168.1.50', port: 5003 }]);
    const kinds = hub.requests.map((r) => r.type ?? r.path);
    assert.deepEqual(kinds, [
      'auth_app',
      'start_session',
      'api/v1/gateway/properties',
      'api/v1/controlpoint/manufacture_info',
      'api/v1/controlpoint/properties',
      'api/v1/controlpoint/actions',
      'api/v1/controlpoint/states',
      'api/v1/subscribe/controlpoint/states',
    ]);
  } finally {
    controller.close();
  }
});

test('a firmware without gateway properties still loads the table', async () => {
  const hub = new FakeCloudConnect({ gateway: false });
  const controller = controllerFor(hub);
  await controller.connect();
  try {
    assert.equal(controller.gateway, null);
    assert.equal(controller.controlPoints.size, hub.controlPoints.size);
  } finally {
    controller.close();
  }
});

test('a refused authorization rejects and closes the socket', async () => {
  const hub = new FakeCloudConnect({ authOk: false });
  const controller = controllerFor(hub);
  await assert.rejects(controller.connect(), { code: 'AUTH_FAILED' });
  await settle();
  assert.equal(controller.connected, false);
  assert.equal(hub.sockets.size, 0);
});

test('an unreachable controller rejects with the socket error', async () => {
  const hub = new FakeCloudConnect({ reachable: false });
  await assert.rejects(controllerFor(hub).connect(), { code: 'ECONNREFUSED' });
});

test('state events update the table and are emitted with the previous states', async () => {
  const hub = new FakeCloudConnect();
  const controller = controllerFor(hub);
  await controller.connect();
  try {
    const events = [];
    controller.on('state', (cp, previous) => events.push({ cp, previous }));
    await controller.setAction('bbb222_1', 'TurnOn');
    await settle();
    assert.deepEqual(hub.actions, [{ id: 'bbb222_1', action: 'TurnOn' }]);
    assert.equal(events.length, 1);
    assert.equal(events[0].cp.states.controlState.switch.isOn, true);
    assert.equal(events[0].previous.controlState.switch.isOn, false);

    // The same states again: no event.
    hub.pushStates('bbb222_1', hub.controlPoints.get('bbb222_1').states);
    await settle();
    assert.equal(events.length, 1);
  } finally {
    controller.close();
  }
});

test('setAction refuses an unknown device and a closed session', async () => {
  const hub = new FakeCloudConnect();
  const controller = controllerFor(hub);
  await controller.connect();
  await assert.rejects(controller.setAction('nope_1', 'TurnOn'), { code: 'UNKNOWN_DEVICE' });
  controller.close();
  await assert.rejects(controller.setAction('bbb222_1', 'TurnOn'), { code: 'NOT_CONNECTED' });
});

test('close() is expected, a dropped link is not', async () => {
  const hub = new FakeCloudConnect();
  const first = controllerFor(hub);
  await first.connect();
  const closes = [];
  first.on('close', (event) => closes.push(event));
  hub.drop();
  await settle();
  assert.deepEqual(closes, [{ expected: false }]);
  assert.equal(first.connected, false);

  const second = controllerFor(hub);
  await second.connect();
  second.on('close', (event) => closes.push(event));
  second.close();
  await settle();
  assert.deepEqual(closes.at(-1), { expected: true });
});

test('a reset request from the controller drops the session', async () => {
  const hub = new FakeCloudConnect();
  const controller = controllerFor(hub);
  await controller.connect();
  const closes = [];
  controller.on('close', (event) => closes.push(event));
  for (const socket of hub.sockets) hub.send(socket, { zcc_status: { reset: true } });
  await settle();
  assert.deepEqual(closes, [{ expected: false }]);
});

test('refreshStates re-reads the states', async () => {
  const hub = new FakeCloudConnect();
  const controller = controllerFor(hub);
  await controller.connect();
  try {
    assert.equal(await controller.refreshStates(), hub.controlPoints.size);
  } finally {
    controller.close();
  }
});

test('lines split across TCP chunks are reassembled', async () => {
  const controller = new ZimiController({ host: 'h', clientMac: 'x' });
  const seen = [];
  controller.handle = (response) => seen.push(response);
  controller.onData('{"response":{"a":');
  controller.onData('1}}\r\n{"response":{"b":2}}\r\nnot json\r\n');
  assert.deepEqual(seen, [{ a: 1 }, { b: 2 }]);
});
