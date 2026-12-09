import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { createApp } from '../src/app.js';
import { buildDiscoveredDevices } from '../src/devices/index.js';
import { OVERVIEW_ACTIONS, OVERVIEW_WIDGET } from '../src/widgets.js';
import { startApp } from './helpers/fakeCloudConnect.js';

const start = (options = {}) =>
  startApp({ createFakeGladys, createApp, buildDiscoveredDevices, ...options });

const getContent = async (gladys, language = 'en') => {
  const ack = await gladys.fake.widgetGet(OVERVIEW_WIDGET, {
    settings: {},
    language,
    units: 'metric',
  });
  assert.equal(ack.success, true, ack.error);
  return ack.data.content;
};

test('the overview is rendered exactly as sent, with the live numbers', async () => {
  const { gladys, service } = await start();
  try {
    const content = await getContent(gladys);
    assert.deepEqual(validateWidgetContent(content), []);
    const tile = (label) =>
      content.components.find((c) => c.type === 'value' && c.label.en === label);
    assert.equal(tile('Devices').value, 7);
    assert.equal(tile('On').value, 3, 'dimmer + outlet + fan');
    assert.equal(tile('Offline').value, 0);
    assert.equal(tile('Covers open').value, 1);
    const status = content.components.find((c) => c.type === 'status');
    assert.equal(status.items[0].value.en, 'Connected');
    assert.ok(status.items.some((item) => item.value === '192.168.1.50:5003'));
    assert.ok(status.items.some((item) => item.value === 'Home'));
    assert.equal(content.components.filter((c) => c.type === 'button').length, 2);
  } finally {
    service.stop();
  }
});

test('the disconnected overview is valid too, without the shortcuts', async () => {
  const { gladys, service } = await start({ config: {} });
  try {
    const content = await getContent(gladys);
    assert.deepEqual(validateWidgetContent(content), []);
    const status = content.components.find((c) => c.type === 'status');
    assert.equal(status.items[0].value.en, 'Disconnected');
    assert.equal(content.components.filter((c) => c.type === 'button').length, 0);
  } finally {
    service.stop();
  }
});

test('every text of the content is in English, French, German and Spanish', async () => {
  const { gladys, service } = await start();
  try {
    const content = await getContent(gladys);
    const texts = content.components.flatMap((c) => [
      c.label,
      ...(c.items ?? []).flatMap((item) => [item.label, item.value]),
    ]);
    for (const text of texts.filter((t) => t && typeof t === 'object')) {
      assert.deepEqual(Object.keys(text).sort(), ['de', 'en', 'es', 'fr'], JSON.stringify(text));
    }
  } finally {
    service.stop();
  }
});

test('the shortcuts turn the lights off and refresh the states', async () => {
  const { gladys, service, hub } = await start();
  try {
    const off = await gladys.fake.widgetAction(
      OVERVIEW_WIDGET,
      OVERVIEW_ACTIONS.ALL_LIGHTS_OFF,
      {},
      {
        settings: {},
      },
    );
    assert.equal(off.success, true);
    assert.match(off.data.message?.en ?? off.data.en ?? JSON.stringify(off.data), /2 light/);
    assert.deepEqual(hub.actions.map((a) => a.id).sort(), ['aaa111_1', 'aaa111_2']);
    const refresh = await gladys.fake.widgetAction(
      OVERVIEW_WIDGET,
      OVERVIEW_ACTIONS.REFRESH,
      {},
      {
        settings: {},
      },
    );
    assert.equal(refresh.success, true);
    const unknown = await gladys.fake.widgetAction(
      OVERVIEW_WIDGET,
      'explode',
      {},
      { settings: {} },
    );
    assert.equal(unknown.success, false);
  } finally {
    service.stop();
  }
});

test('the dashboards are nudged when the link changes', async () => {
  const { gladys, service } = await start();
  try {
    assert.ok(gladys.fake.widgetRefreshes.some((r) => (r.key ?? r) === OVERVIEW_WIDGET));
  } finally {
    service.stop();
  }
});
