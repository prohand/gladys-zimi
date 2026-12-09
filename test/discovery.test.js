import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { discoverControllers } from '../src/zimi/discovery.js';
import { ACTION_HANDLERS } from '../src/actions.js';

const reply = (mac, tcp = 5003) =>
  Buffer.from(
    `${JSON.stringify({ brand: 'Zimi', product: 'zcc', mac, tcp, availableTcps: 4 })}\n`,
  ).toString('base64');

test('the core broadcasts "ZIMI" on 5001 and the replies are parsed once per controller', async () => {
  const gladys = createFakeGladys({
    scanResults: {
      'udp-active-broadcast': [
        { source_ip: '192.168.1.50', source_port: 5001, payload_base64: reply('AABBCCDDEEFF') },
      ],
      // The same controller heard on 5002, plus our own request echoed.
      'udp-broadcast': [
        {
          source_ip: '192.168.1.50',
          source_port: 5001,
          payload_base64: reply('aa:bb:cc:dd:ee:ff'),
        },
        {
          source_ip: '192.168.1.9',
          source_port: 40000,
          payload_base64: Buffer.from('ZIMI').toString('base64'),
        },
        {
          source_ip: '192.168.1.51',
          source_port: 5001,
          payload_base64: reply('112233445566', 5004),
        },
      ],
    },
  });
  await gladys.connect();
  const found = await discoverControllers(gladys, { timeoutSeconds: 2 });
  assert.deepEqual(
    found.map(({ host, port, mac }) => ({ host, port, mac })),
    [
      { host: '192.168.1.50', port: 5003, mac: 'aa:bb:cc:dd:ee:ff' },
      { host: '192.168.1.51', port: 5004, mac: '11:22:33:44:55:66' },
    ],
  );
  const active = gladys.fake.scans.find((scan) => scan.type === 'udp-active-broadcast');
  assert.equal(active.port, 5001);
  assert.equal(Buffer.from(active.payload_base64, 'base64').toString(), 'ZIMI');
  assert.ok(gladys.fake.scans.some((scan) => scan.type === 'udp-broadcast'));
  await gladys.disconnect();
});

test('the discover action lists the controllers, or explains what to do', async () => {
  const gladys = createFakeGladys();
  const found = [{ host: '192.168.1.50', port: 5003, mac: 'aa:bb:cc:dd:ee:ff' }];
  const message = await ACTION_HANDLERS.discover({ gladys, discover: async () => found });
  assert.equal(message.en, 'Found: 192.168.1.50:5003 (aa:bb:cc:dd:ee:ff)');
  assert.deepEqual(Object.keys(message).sort(), ['de', 'en', 'es', 'fr']);
  const none = await ACTION_HANDLERS.discover({ gladys, discover: async () => [] });
  assert.match(none.en, /IP address/);
});
