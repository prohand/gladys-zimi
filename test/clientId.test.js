import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { generateClientMac, loadClientMac } from '../src/zimi/clientId.js';

test('a generated identifier is a locally administered unicast MAC', () => {
  const mac = generateClientMac(() => Buffer.from([0xff, 1, 2, 3, 4, 5]));
  assert.equal(mac, 'fe0102030405');
});

test('the identifier is created once in the data directory, then reused', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'zimi-'));
  try {
    const first = await loadClientMac(dir);
    assert.match(first, /^[0-9a-f]{12}$/);
    assert.equal((await readFile(join(dir, 'zimi-client-id'), 'utf8')).trim(), first);
    assert.equal(await loadClientMac(dir), first);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
