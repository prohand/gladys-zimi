import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { startApp } from './helpers/fakeCloudConnect.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const start = (options = {}) =>
  startApp({ createFakeGladys, createApp, buildDiscoveredDevices, ...options });

function assertDeclaredOutputs(key, data) {
  const declared = keysOf(declarationOf('scene_actions', key).outputs);
  for (const output of Object.keys(data)) {
    assert.ok(declared.includes(output), `output "${output}" is not declared, the core drops it`);
  }
}

test('switch_group turns off the lights of one Zimi room', async () => {
  const { gladys, service, hub } = await start();
  try {
    const ack = await gladys.fake.sceneAction('switch_group', {
      target: 'lights',
      state: 'off',
      room: 'kitchen',
    });
    assert.deepEqual(ack, { success: true, data: { outputs: { count: 2 } } });
    assertDeclaredOutputs('switch_group', ack.data.outputs);
    assert.deepEqual(hub.actions.map((a) => `${a.id}:${a.action}`).sort(), [
      'aaa111_1:TurnOff',
      'aaa111_2:TurnOff',
    ]);
  } finally {
    service.stop();
  }
});

test('switch_group on covers opens the blinds and the garage door', async () => {
  const { gladys, service, hub } = await start();
  try {
    const ack = await gladys.fake.sceneAction('switch_group', { target: 'covers', state: 'on' });
    assert.equal(ack.data.outputs.count, 2);
    assert.deepEqual(hub.actions.map((a) => a.action).sort(), ['OpenDoor', 'OpenToPercentage']);
  } finally {
    service.stop();
  }
});

test('switch_group "all" skips covers and offline devices', async () => {
  const { gladys, service, hub } = await start();
  try {
    hub.setConnected('bbb222_1', false);
    await sleep(10);
    const ack = await gladys.fake.sceneAction('switch_group', { target: 'all', state: 'on' });
    // 2 lights + 1 outlet + 1 fan; the offline heater and the covers are left alone.
    assert.equal(ack.data.outputs.count, 4);
    assert.ok(!hub.actions.some((a) => a.id === 'bbb222_1' || a.id.startsWith('eee')));
  } finally {
    service.stop();
  }
});

test('fade_light sends one SetBrightness with the duration', async () => {
  const { gladys, service, hub } = await start();
  try {
    const device = gladys.externalIds('light', 'aaa111_1').device;
    const ack = await gladys.fake.sceneAction('fade_light', {
      device,
      brightness: 80,
      duration: 120,
    });
    assert.deepEqual(ack, { success: true, data: { outputs: { brightness: 80 } } });
    assertDeclaredOutputs('fade_light', ack.data.outputs);
    assert.deepEqual(hub.actions.at(-1), {
      id: 'aaa111_1',
      action: 'SetBrightness',
      actionParams: { brightness: 80, timeperiod: 120 },
    });

    const notADimmer = await gladys.fake.sceneAction('fade_light', {
      device: gladys.externalIds('light', 'aaa111_2').device,
      brightness: 50,
      duration: 10,
    });
    assert.equal(notADimmer.success, false);
  } finally {
    service.stop();
  }
});

test('refresh_states counts the devices and the offline ones', async () => {
  const { gladys, service, hub } = await start();
  try {
    hub.controlPoints.get('ccc333_1').states.isConnected = false;
    const ack = await gladys.fake.sceneAction('refresh_states', {});
    assert.deepEqual(ack, { success: true, data: { outputs: { devices: 7, offline: 1 } } });
    assertDeclaredOutputs('refresh_states', ack.data.outputs);
  } finally {
    service.stop();
  }
});

test('the scene actions fail cleanly while disconnected', async () => {
  const { gladys, service } = await start();
  service.stop();
  const ack = await gladys.fake.sceneAction('switch_group', { target: 'lights', state: 'off' });
  assert.equal(ack.success, false);
});

test('the trigger events only carry keys their declaration knows', () => {
  // Checked against the events fired in test/service.test.js: the data keys
  // must be declared fields (filters) or variables, the rest is dropped.
  const expected = {
    device_connectivity_changed: ['device', 'status', 'device_name', 'room'],
    controller_connection_changed: ['status', 'host'],
  };
  for (const [key, dataKeys] of Object.entries(expected)) {
    const trigger = declarationOf('scene_triggers', key);
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const dataKey of dataKeys) {
      assert.ok(declared.includes(dataKey), `${key}: data.${dataKey} is not declared`);
    }
    const status = trigger.fields.find((field) => field.key === 'status');
    assert.ok(status.options.length === 2, `${key}: the status filter lists both values`);
  }
});
