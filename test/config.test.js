import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
  assert.equal(DEFAULT_CONFIG.port, 5003);
});

test('normalizeConfig trims the address and coerces the port from a form', () => {
  const config = normalizeConfig({ host: ' 192.168.1.50 ', port: '5004' });
  assert.equal(config.host, '192.168.1.50');
  assert.equal(config.port, 5004);
});

test('a blank or invalid port means the default one', () => {
  for (const port of ['', null, undefined, 'abc', 0, 70000, 12.5]) {
    assert.equal(normalizeConfig({ port }).port, 5003, String(port));
  }
});

test('a missing address means discovery', () => {
  assert.equal(normalizeConfig({ host: null }).host, '');
});
