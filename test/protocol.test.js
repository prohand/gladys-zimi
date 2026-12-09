import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIONS,
  actionMessage,
  authoriseMessage,
  brightness,
  fanSpeed,
  getMessage,
  isConnected,
  isOn,
  mainControlState,
  normalizeMac,
  openPercentage,
  parseDiscoveryReply,
  sensorState,
  startSessionMessage,
  subscribeMessage,
} from '../src/zimi/protocol.js';

const parse = (message) => {
  assert.ok(message.endsWith('\r\n'), 'one JSON document per line');
  return JSON.parse(message);
};

test('the session messages carry the client identity', () => {
  const auth = parse(authoriseMessage('02aabbccddee'));
  assert.equal(auth.request.type, 'auth_app');
  assert.equal(auth.request.params.deviceMac, '02aabbccddee');
  assert.ok(auth.request.params.appId);
  const start = parse(startSessionMessage('02aabbccddee', 'token'));
  assert.equal(start.request.type, 'start_session');
  assert.equal(start.request.params.accessToken, 'token');
});

test('GET and subscribe requests target the controlpoint API', () => {
  assert.deepEqual(parse(getMessage('states')).request, {
    path: 'api/v1/controlpoint/states',
    method: 'GET',
  });
  assert.throws(() => getMessage('everything'));
  assert.equal(parse(subscribeMessage()).request.path, 'api/v1/subscribe/controlpoint/states');
});

test('actions with and without parameters', () => {
  assert.deepEqual(parse(actionMessage('a_1', ACTIONS.TURN_ON)).request.body, {
    actions: [{ id: 'a_1', action: 'TurnOn' }],
  });
  assert.deepEqual(
    parse(actionMessage('a_1', ACTIONS.SET_BRIGHTNESS, { brightness: 40 })).request.body,
    { actions: [{ id: 'a_1', action: 'SetBrightness', actionParams: { brightness: 40 } }] },
  );
  assert.throws(() => actionMessage('a_1', ACTIONS.SET_FAN_SPEED), /needs parameters/);
  assert.throws(() => actionMessage('a_1', 'Explode'), /Unsupported/);
});

test('a discovery reply is parsed, anything else ignored', () => {
  const reply = JSON.stringify({
    brand: 'Zimi',
    product: 'zcc',
    mac: 'AABBCCDDEEFF',
    tcp: 5003,
    availableTcps: 4,
    firmwareVersion: '2.1.0',
  });
  assert.deepEqual(parseDiscoveryReply(Buffer.from(`${reply}\n`), '192.168.1.50'), {
    host: '192.168.1.50',
    port: 5003,
    mac: 'aa:bb:cc:dd:ee:ff',
    brand: 'Zimi',
    product: 'zcc',
    apiVersion: null,
    firmwareVersion: '2.1.0',
  });
  assert.equal(parseDiscoveryReply(Buffer.from('ZIMI'), '192.168.1.2'), null);
  assert.equal(parseDiscoveryReply(Buffer.from('{"hello":1}'), '192.168.1.2'), null);
  assert.equal(normalizeMac('aa-bb-cc-dd-ee-ff'), 'aa:bb:cc:dd:ee:ff');
});

test('state readers pick the main control state, not the sensor', () => {
  const garage = {
    states: {
      isConnected: true,
      controlState: { sensor: { garagetemp: 20 }, garagedoor: { openpercentage: 40 } },
    },
  };
  assert.deepEqual(mainControlState(garage), { openpercentage: 40 });
  assert.equal(openPercentage(garage), 40);
  assert.deepEqual(sensorState(garage), { garagetemp: 20 });
  assert.equal(isConnected(garage), true);

  const dimmer = { states: { controlState: { dimmer: { isOn: true, brightness: 70 } } } };
  assert.equal(isOn(dimmer), true);
  assert.equal(brightness(dimmer), 70);
  assert.equal(fanSpeed(dimmer), null);
  assert.equal(isConnected(dimmer), false, 'no isConnected means offline');
  assert.deepEqual(mainControlState({}), {});
});
