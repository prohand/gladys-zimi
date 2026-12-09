import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { TRIGGERS } from '../src/service.js';
import { FakeCloudConnect, settle, startApp } from './helpers/fakeCloudConnect.js';

const start = (options = {}) =>
  startApp({ createFakeGladys, createApp, buildDiscoveredDevices, ...options });

const deviceOf = (gladys, externalId) =>
  gladys.fake.devices.find((device) => device.external_id === externalId);

async function waitFor(predicate, what, timeoutMs = 1000) {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) assert.fail(`timed out waiting for ${what}`);
    await sleep(5);
  }
}

test('on connection: devices, states, transports and status are published', async () => {
  const { gladys, service } = await start();
  try {
    assert.equal(service.connected, true);
    assert.equal(gladys.fake.discoveredDevices.length, 7);
    assert.equal(gladys.fake.connectionStatus.connected, true);
    const dimmer = gladys.externalIds('light', 'aaa111_1');
    assert.equal(gladys.fake.lastState(dimmer.feature('brightness')), 60);
    assert.equal(gladys.fake.lastState(gladys.externalIds('fan', 'ddd444_1').feature('speed')), 3);
    assert.ok(gladys.fake.transports.length >= 7);
    assert.ok(gladys.fake.transports.every((entry) => entry.transport === 'local'));
    assert.equal(gladys.fake.sceneEvents.length, 0, 'the first connection is not an event');
  } finally {
    service.stop();
  }
});

test('a Gladys command becomes a Zimi action, the event updates the state', async () => {
  const { gladys, service, hub } = await start();
  try {
    const device = deviceOf(gladys, gladys.externalIds('light', 'aaa111_1').device);
    const brightness = device.features.find((f) => f.external_id.endsWith(':brightness'));
    assert.deepEqual(await gladys.fake.setValue(device, brightness, 25), { success: true });
    assert.deepEqual(hub.actions.at(-1), {
      id: 'aaa111_1',
      action: 'SetBrightness',
      actionParams: { brightness: 25 },
    });
    await waitFor(() => gladys.fake.lastState(brightness.external_id) === 25, 'the new brightness');

    const cover = deviceOf(gladys, gladys.externalIds('cover', 'eee555_1').device);
    const position = cover.features.find((f) => f.external_id.endsWith(':position'));
    await gladys.fake.setValue(cover, position, 40);
    await waitFor(() => gladys.fake.lastState(position.external_id) === 40, 'the new position');
  } finally {
    service.stop();
  }
});

test('a command on an unknown device or while disconnected is refused', async () => {
  const { gladys, service, hub } = await start();
  try {
    const ack = await gladys.fake.setValue(
      { external_id: 'ext:test-integration:light:nope_1' },
      { external_id: 'ext:test-integration:light:nope_1:on-off' },
      1,
    );
    assert.equal(ack.success, false);
    service.stop();
    const device = deviceOf(gladys, gladys.externalIds('switch', 'bbb222_1').device);
    const refused = await gladys.fake.setValue(device, device.features[0], 1);
    assert.equal(refused.success, false);
    assert.equal(hub.actions.length, 0);
  } finally {
    service.stop();
  }
});

test('a device leaving the Zimi mesh fires device_connectivity_changed', async () => {
  const { gladys, service, hub } = await start();
  try {
    hub.setConnected('bbb222_1', false);
    await waitFor(() => gladys.fake.sceneEvents.length === 1, 'the offline event');
    const ids = gladys.externalIds('switch', 'bbb222_1');
    assert.deepEqual(gladys.fake.sceneEvents[0], {
      key: TRIGGERS.DEVICE_CONNECTIVITY,
      data: { device: ids.device, status: 'offline', device_name: 'Heater', room: 'Bathroom' },
    });
    assert.deepEqual(gladys.fake.transports.at(-1), {
      device_external_id: ids.device,
      transport: 'unreachable',
    });
    hub.setConnected('bbb222_1', true);
    await waitFor(() => gladys.fake.sceneEvents.length === 2, 'the online event');
    assert.equal(gladys.fake.sceneEvents[1].data.status, 'online');

    // A plain on/off change is a state, not an event.
    hub.apply({ id: 'bbb222_1', action: 'TurnOn' });
    await settle();
    assert.equal(gladys.fake.sceneEvents.length, 2);
  } finally {
    service.stop();
  }
});

test('a dropped link is reported, then the service reconnects by itself', async () => {
  const { gladys, service, hub } = await start();
  try {
    hub.reachable = false;
    hub.drop();
    await waitFor(() => gladys.fake.connectionStatus.connected === false, 'the lost status');
    assert.deepEqual(gladys.fake.sceneEvents.at(-1), {
      key: TRIGGERS.CONTROLLER_CONNECTION,
      data: { status: 'disconnected', host: '192.168.1.50' },
    });
    assert.ok(gladys.fake.transports.some((entry) => entry.transport === 'unreachable'));

    hub.reachable = true;
    await waitFor(() => service.connected, 'the reconnection');
    await waitFor(() => gladys.fake.sceneEvents.at(-1).data.status === 'connected', 'the event');
    assert.equal(gladys.fake.connectionStatus.connected, true);
  } finally {
    service.stop();
  }
});

test('a refused authorization says to wait, and keeps retrying', async () => {
  const hub = new FakeCloudConnect({ authOk: false });
  const { gladys, service } = await start({ hub });
  try {
    assert.equal(service.connected, false);
    const status = gladys.fake.connectionStatus;
    assert.equal(status.connected, false);
    assert.match(JSON.stringify(status), /5 minutes/);
    assert.match(JSON.stringify(status), /5 Minuten/);
    hub.authOk = true;
    await waitFor(() => service.connected, 'the retry');
  } finally {
    service.stop();
  }
});

test('without an address the first Cloud Connect found is used', async () => {
  const hub = new FakeCloudConnect();
  const { service } = await start({
    hub,
    config: {},
    discover: async () => [
      { host: '192.168.1.77', port: 5003, mac: 'aa:bb:cc:dd:ee:ff' },
      { host: '192.168.1.78', port: 5003, mac: 'aa:bb:cc:dd:ee:00' },
    ],
  });
  try {
    assert.equal(service.connected, true);
    assert.deepEqual(hub.connections[0], { host: '192.168.1.77', port: 5003 });
  } finally {
    service.stop();
  }
});

test('without an address and nothing found, the status asks for one', async () => {
  const { gladys, service } = await start({ config: {} });
  try {
    assert.equal(gladys.fake.connectionStatus.connected, false);
    assert.match(JSON.stringify(gladys.fake.connectionStatus), /IP/);
  } finally {
    service.stop();
  }
});

test('a config update to another address reconnects, the same one does not', async () => {
  const { gladys, service, hub } = await start();
  try {
    await gladys.fake.configUpdated({ host: '192.168.1.50', port: 5003 });
    assert.equal(hub.connections.length, 1, 'same address: the session is kept');
    await gladys.fake.configUpdated({ host: '192.168.1.60', port: '5003' });
    assert.equal(hub.connections.length, 2);
    assert.deepEqual(hub.connections[1], { host: '192.168.1.60', port: 5003 });
    assert.equal(service.connected, true);
    assert.equal(gladys.fake.sceneEvents.length, 0, 'a config change is not a lost link');
  } finally {
    service.stop();
  }
});

test('a device created by the user gets its states again', async () => {
  const { gladys, service } = await start({ created: false });
  try {
    const device = gladys.fake.discoveredDevices.find((d) =>
      d.external_id.endsWith('switch:ccc333_1'),
    );
    const before = gladys.fake.states.length;
    await gladys.fake.deviceCreated(device);
    assert.ok(gladys.fake.states.length > before, 'the states were sent again');
  } finally {
    service.stop();
  }
});

test('the scan request re-publishes the devices', async () => {
  const { gladys, service } = await start();
  try {
    const before = gladys.fake.requests.filter((r) => r.path === '/discovered_device').length;
    await gladys.fake.scanRequest();
    const after = gladys.fake.requests.filter((r) => r.path === '/discovered_device').length;
    assert.equal(after, before + 1);
  } finally {
    service.stop();
  }
});
