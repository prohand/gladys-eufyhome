import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { FLASH_COLORS, SCENE_ACTIONS } from '../src/scenes.js';
import { TRIGGERS } from '../src/devices/index.js';
import { CODES, setup } from './helpers/setup.js';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);

const declarationOf = (list, key) => manifest[list].find((entry) => entry.key === key);
const keysOf = (list) => (list ?? []).map((entry) => entry.key);

function assertDeclaredOutputs(key, outputs) {
  const declared = keysOf(declarationOf('scene_actions', key).outputs);
  assert.deepEqual(Object.keys(outputs).sort(), [...declared].sort(), `${key} outputs`);
}

test('flash_light blinks the chosen bulb in the chosen color', async () => {
  const { eufy, client, deviceOf, config } = await setup();
  const outputs = await SCENE_ACTIONS.flash_light(eufy, {
    fields: { device: deviceOf('Living room').device, color: 'red', times: 9 },
    config,
  });
  assert.deepEqual(outputs, { flashed: true });
  assertDeclaredOutputs('flash_light', outputs);
  assert.deepEqual(client.calls.at(-1), [
    'flash',
    CODES.COLOR,
    { times: 5, color: FLASH_COLORS.red },
  ]);
});

test('flash_light keeps the current color by default, and reports a plug', async () => {
  const { eufy, client, deviceOf, config } = await setup();
  await SCENE_ACTIONS.flash_light(eufy, {
    fields: { device: deviceOf('Living room').device, color: 'current', times: 2 },
    config,
  });
  assert.deepEqual(client.calls.at(-1)[2], { times: 2, color: null });
  // Not a failure: a scene action is never a condition, the author gates on
  // the output.
  const outputs = await SCENE_ACTIONS.flash_light(eufy, {
    fields: { device: deviceOf('Coffee machine').device },
    config,
  });
  assert.deepEqual(outputs, { flashed: false });
});

test('every flash color is an option of the manifest', () => {
  const options = declarationOf('scene_actions', 'flash_light')
    .fields.find((field) => field.key === 'color')
    .options.map((option) => option.value);
  for (const color of Object.keys(FLASH_COLORS)) {
    assert.ok(options.includes(color), `${color} is offered`);
  }
});

test('turn_all_off turns off the chosen devices and counts them', async () => {
  const { eufy, client, config } = await setup();
  const outputs = await SCENE_ACTIONS.turn_all_off(eufy, { fields: { kind: 'plugs' }, config });
  assert.deepEqual(outputs, { turned_off: 1, failed: 0 });
  assertDeclaredOutputs('turn_all_off', outputs);
  assert.equal(client.devices.get(CODES.PLUG).power, false);
  assert.equal(client.devices.get(CODES.COLOR).power, true, 'the bulbs are left alone');

  client.offline.add(CODES.WHITE);
  assert.deepEqual(await SCENE_ACTIONS.turn_all_off(eufy, { fields: {}, config }), {
    turned_off: 2,
    failed: 1,
  });
});

test('refresh_devices reads every device and fires no event', async () => {
  const { gladys, eufy, client, config } = await setup();
  client.offline.add(CODES.PLUG);
  const outputs = await SCENE_ACTIONS.refresh_devices(eufy, { fields: {}, config });
  assert.deepEqual(outputs, { reachable: 2, unreachable: 1 });
  assertDeclaredOutputs('refresh_devices', outputs);
  assert.equal(gladys.fake.sceneEvents.length, 0);
});

test('trigger data only carries keys the trigger declares', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const plug = { external_id: deviceOf('Coffee machine').device };
  await eufy.poll(plug);
  client.devices.get(CODES.PLUG).power = false;
  await eufy.poll(plug);
  client.offline.add(CODES.PLUG);
  await eufy.poll(plug).catch(() => {});
  client.offline.delete(CODES.PLUG);
  await eufy.poll(plug);

  const fired = gladys.fake.sceneEvents.map((event) => event.key);
  assert.deepEqual(fired, [TRIGGERS.SWITCHED_OUTSIDE, TRIGGERS.OFFLINE, TRIGGERS.ONLINE]);
  for (const { key, data } of gladys.fake.sceneEvents) {
    const trigger = declarationOf('scene_triggers', key);
    // The core keeps the `fields` keys (filters) and the `variables` keys
    // (exposed to the scene): any other key would be silently dropped.
    const declared = [...keysOf(trigger.fields), ...keysOf(trigger.variables)];
    for (const [name, value] of Object.entries(data)) {
      assert.ok(declared.includes(name), `${key}: data.${name} is not declared`);
      assert.ok(value === null || typeof value !== 'object', `${key}: data.${name} primitive`);
    }
    // A `"source": "devices"` filter stores a device external_id.
    assert.equal(data.device, plug.external_id);
  }
  const power = declarationOf('scene_triggers', TRIGGERS.SWITCHED_OUTSIDE)
    .fields.find((field) => field.key === 'power')
    .options.map((option) => option.value);
  assert.ok(power.includes(gladys.fake.sceneEvents[0].data.power));
});
