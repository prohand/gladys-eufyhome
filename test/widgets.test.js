import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { OVERVIEW_WIDGET, WIDGETS, refreshWidgets } from '../src/widgets.js';
import { CODES, setup } from './helpers/setup.js';

const overview = WIDGETS[OVERVIEW_WIDGET];

const getContent = (eufy, config) =>
  overview.get(eufy, { settings: {}, language: 'en', units: 'metric', config });

test('the overview content is rendered exactly as sent', async () => {
  const { eufy, client, config, deviceOf } = await setup();
  await eufy.poll({ external_id: deviceOf('Living room').device });
  client.offline.add(CODES.PLUG);
  await eufy.poll({ external_id: deviceOf('Coffee machine').device }).catch(() => {});
  await eufy.poll({ external_id: deviceOf('Coffee machine').device }).catch(() => {});
  // [] = nothing the core would drop, truncate or trim to the content budget.
  const content = await getContent(eufy, config);
  assert.deepEqual(validateWidgetContent(content), []);
});

test('the overview tells the state of each device', async () => {
  const { eufy, config, deviceOf } = await setup();
  await eufy.poll({ external_id: deviceOf('Living room').device });
  await eufy.poll({ external_id: deviceOf('Bedroom').device });
  const content = await getContent(eufy, config);
  const tiles = content.components.filter((c) => c.type === 'value');
  assert.equal(tiles[0].value, '1/2', 'one of the two bulbs is on');
  assert.equal(tiles[1].value, '3/3', 'nothing unreachable yet');
  const rows = content.components.find((c) => c.type === 'status').items;
  const row = (name) => rows.find((item) => item.label === name);
  assert.equal(row('Living room').value.en, 'On · 80 %');
  assert.equal(row('Living room').value.fr, 'Allumé · 80 %');
  assert.equal(row('Bedroom').value.en, 'Off');
  assert.equal(row('Coffee machine').value.en, 'Not read yet');
});

test('an empty inventory shows how to start, validly', async () => {
  const { eufy, config } = await setup({ manualDevices: '' });
  const content = await getContent(eufy, config);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components[0].type, 'text');
});

test('the overview lists ten devices at most', async () => {
  const many = Array.from(
    { length: 14 },
    (_, i) => `T1201,192.168.1.${i + 2},code${String(i).padStart(12, '0')},Plug ${i}`,
  ).join(';');
  const { eufy, config } = await setup({ manualDevices: many });
  const content = await getContent(eufy, config);
  assert.deepEqual(validateWidgetContent(content), []);
  assert.equal(content.components.find((c) => c.type === 'status').items.length, 10);
});

test('every button action of the content is handled and answers a short toast', async () => {
  const { eufy, config } = await setup();
  const buttons = (await getContent(eufy, config)).components.filter(
    (c) => c.type === 'button' && c.action,
  );
  assert.equal(buttons.length, 2);
  for (const { action } of buttons) {
    const message = await overview.action(eufy, {
      actionKey: action.key,
      params: action.params ?? {},
      settings: {},
      config,
    });
    for (const lang of ['en', 'fr', 'de', 'es']) {
      assert.ok(message[lang], `the toast has a ${lang} text`);
      assert.ok(message[lang].length <= 200, 'toasts are capped at 200 characters');
    }
  }
});

test('the all-off button turns off the bulbs only and tells the failures', async () => {
  const { eufy, client, config } = await setup();
  client.offline.add(CODES.WHITE);
  const message = await overview.action(eufy, { actionKey: 'lights_off', params: {}, config });
  assert.equal(message.en, '1 light(s) off, 1 did not answer.');
  assert.equal(client.devices.get(CODES.COLOR).power, false);
  assert.equal(client.devices.get(CODES.PLUG).power, true, 'plugs are left alone');
});

test('an unknown widget action fails, so the user sees the error', async () => {
  const { eufy, config } = await setup();
  await assert.rejects(
    overview.action(eufy, { actionKey: 'unknown', params: {}, settings: {}, config }),
    /Unknown widget action/,
  );
});

test('refreshWidgets nudges every widget', () => {
  const fresh = createFakeGladys();
  refreshWidgets(fresh);
  assert.deepEqual(fresh.fake.widgetRefreshes, Object.keys(WIDGETS));
});
