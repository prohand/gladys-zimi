import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import {
  DEVICE_BLUEPRINTS,
  blueprintOf,
  buildDiscoveredDevices,
  statesOf,
} from '../src/devices/index.js';
import { COVER_STATE, coverState } from '../src/devices/cover.js';
import { platformId } from '../src/devices/common.js';
import { sampleControlPoints } from './helpers/fakeCloudConnect.js';

const controlPoints = sampleControlPoints();
const byId = (id) => controlPoints.find((cp) => cp.id === id);
const actionsOf = (id, featureKey, value) =>
  blueprintOf(byId(id)).command(byId(id), featureKey, value);

test('every supported control point becomes a device, the others are skipped', () => {
  const gladys = createFakeGladys();
  const devices = buildDiscoveredDevices(gladys, controlPoints);
  assert.equal(devices.length, controlPoints.length - 1, 'the behaviour link is not a device');
  assert.deepEqual(
    devices.map((device) => device.external_id),
    [
      'ext:test-integration:light:aaa111_1',
      'ext:test-integration:light:aaa111_2',
      'ext:test-integration:switch:bbb222_1',
      'ext:test-integration:switch:ccc333_1',
      'ext:test-integration:fan:ddd444_1',
      'ext:test-integration:cover:eee555_1',
      'ext:test-integration:cover:fff666_1',
    ],
    'external ids are forever: built from the Zimi control point id',
  );
  assert.equal(devices[0].name, 'Downlights (Kitchen)');
  assert.equal(devices[6].name, 'Garage door', 'a room already in the name is not repeated');
});

test('every feature carries name, min, max, read_only and has_feedback', () => {
  // Gladys stores them NOT NULL: a missing one fails when the user adds the device.
  const gladys = createFakeGladys();
  for (const device of buildDiscoveredDevices(gladys, controlPoints)) {
    assert.equal(device.should_poll, false, 'fed by events, never polled');
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.external_id}`;
      assert.equal(typeof feature.name, 'string', `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min`);
      assert.ok(Number.isFinite(feature.max), `${where}: max`);
      assert.ok(feature.min <= feature.max, `${where}: min <= max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
      assert.ok(feature.external_id.startsWith(`${device.external_id}:`), `${where}: id`);
    }
  }
});

test('the fake Gladys accepts the publication and every published state', async () => {
  const gladys = createFakeGladys();
  await gladys.connect();
  await gladys.publishDiscoveredDevices(buildDiscoveredDevices(gladys, controlPoints));
  const states = controlPoints.flatMap((cp) => statesOf(gladys, cp));
  await gladys.publishStates(states);
  const featureIds = new Set(
    gladys.fake.discoveredDevices.flatMap((d) => d.features.map((f) => f.external_id)),
  );
  for (const state of states) {
    assert.ok(featureIds.has(state.device_feature_external_id), state.device_feature_external_id);
  }
  await gladys.disconnect();
});

test('dimmer: on/off and brightness, read and commanded', () => {
  const gladys = createFakeGladys();
  const ids = gladys.externalIds('light', 'aaa111_1');
  assert.deepEqual(statesOf(gladys, byId('aaa111_1')), [
    { device_feature_external_id: ids.feature('on-off'), state: 1 },
    { device_feature_external_id: ids.feature('brightness'), state: 60 },
  ]);
  assert.deepEqual(actionsOf('aaa111_1', 'on-off', 0), [{ action: 'TurnOff' }]);
  assert.deepEqual(actionsOf('aaa111_1', 'brightness', 35), [
    { action: 'SetBrightness', params: { brightness: 35 } },
  ]);
  assert.deepEqual(actionsOf('aaa111_1', 'brightness', 0), [{ action: 'TurnOff' }]);
  assert.deepEqual(actionsOf('aaa111_1', 'brightness', 250), [
    { action: 'SetBrightness', params: { brightness: 100 } },
  ]);
});

test('plain light and switches: on/off only', () => {
  const gladys = createFakeGladys();
  const light = buildDiscoveredDevices(gladys, [byId('aaa111_2')])[0];
  assert.equal(light.features.length, 1);
  assert.equal(actionsOf('aaa111_2', 'brightness', 30), null, 'no brightness on a plain light');
  assert.deepEqual(actionsOf('bbb222_1', 'on-off', 1), [{ action: 'TurnOn' }]);
  assert.deepEqual(statesOf(gladys, byId('ccc333_1')), [
    {
      device_feature_external_id: gladys.externalIds('switch', 'ccc333_1').feature('on-off'),
      state: 1,
    },
  ]);
});

test('fan: 7 speeds, 0 turns it off, an off fan reads speed 0', () => {
  const gladys = createFakeGladys();
  const ids = gladys.externalIds('fan', 'ddd444_1');
  assert.deepEqual(statesOf(gladys, byId('ddd444_1')), [
    { device_feature_external_id: ids.feature('on-off'), state: 1 },
    { device_feature_external_id: ids.feature('speed'), state: 3 },
  ]);
  assert.deepEqual(actionsOf('ddd444_1', 'speed', 5), [
    { action: 'SetFanSpeed', params: { fanspeed: 5 } },
  ]);
  assert.deepEqual(actionsOf('ddd444_1', 'speed', 12), [
    { action: 'SetFanSpeed', params: { fanspeed: 7 } },
  ]);
  assert.deepEqual(actionsOf('ddd444_1', 'speed', 0), [{ action: 'TurnOff' }]);
  const stopped = {
    ...byId('ddd444_1'),
    states: { isConnected: true, controlState: { fan: { isOn: false, fanspeed: 4 } } },
  };
  assert.equal(statesOf(gladys, stopped)[1].state, 0);
});

test('blind: positions, and open/close sent as positions', () => {
  const gladys = createFakeGladys();
  const ids = gladys.externalIds('cover', 'eee555_1');
  assert.deepEqual(statesOf(gladys, byId('eee555_1')), [
    { device_feature_external_id: ids.feature('state'), state: COVER_STATE.OPEN },
    { device_feature_external_id: ids.feature('position'), state: 100 },
  ]);
  const openTo = (openpercentage) => [{ action: 'OpenToPercentage', params: { openpercentage } }];
  assert.deepEqual(actionsOf('eee555_1', 'position', 30), openTo(30));
  assert.deepEqual(actionsOf('eee555_1', 'state', COVER_STATE.CLOSE), openTo(0));
  assert.deepEqual(actionsOf('eee555_1', 'state', COVER_STATE.OPEN), openTo(100));
  assert.deepEqual(
    actionsOf('eee555_1', 'state', COVER_STATE.STOP),
    openTo(100),
    'stop = stay here',
  );
  assert.throws(() => actionsOf('eee555_1', 'state', 7), /Invalid cover state/);
});

test('garage door: door actions and the sensors of the kit', () => {
  const gladys = createFakeGladys();
  const ids = gladys.externalIds('cover', 'fff666_1');
  assert.deepEqual(actionsOf('fff666_1', 'state', COVER_STATE.OPEN), [{ action: 'OpenDoor' }]);
  assert.deepEqual(actionsOf('fff666_1', 'state', COVER_STATE.CLOSE), [{ action: 'CloseDoor' }]);
  const states = Object.fromEntries(
    statesOf(gladys, byId('fff666_1')).map((s) => [s.device_feature_external_id, s.state]),
  );
  assert.deepEqual(states, {
    [ids.feature('state')]: COVER_STATE.CLOSE,
    [ids.feature('position')]: 0,
    [ids.feature('garage-temperature')]: 21.5,
    [ids.feature('garage-humidity')]: 55,
    [ids.feature('outside-temperature')]: 14,
    [ids.feature('battery')]: 90,
  });
  const device = buildDiscoveredDevices(gladys, [byId('fff666_1')])[0];
  const sensors = device.features.filter((f) => f.read_only);
  assert.equal(sensors.length, 4);
});

test('cover state from the open percentage, within the 5 % tolerance', () => {
  assert.equal(coverState(0), COVER_STATE.CLOSE);
  assert.equal(coverState(5), COVER_STATE.CLOSE);
  assert.equal(coverState(50), COVER_STATE.STOP);
  assert.equal(coverState(96), COVER_STATE.OPEN);
});

test('a control point id never breaks the external id separators', () => {
  assert.equal(platformId({ id: 'ab:cd/ef_1' }), 'ab-cd-ef_1');
  for (const blueprint of DEVICE_BLUEPRINTS) {
    assert.match(blueprint.key, /^[a-z-]+$/);
  }
});
