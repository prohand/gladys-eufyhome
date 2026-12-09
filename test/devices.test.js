import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_POLL_FREQUENCIES,
  DEVICE_TRANSPORTS,
} from '@gladysassistant/integration-sdk';
import { TRIGGERS, createPoller } from '../src/devices/index.js';
import {
  MAX_MIRED,
  MIN_MIRED,
  fromMired,
  intToRgb,
  rgbToInt,
  toMired,
} from '../src/devices/light.js';
import { CODES, setup } from './helpers/setup.js';

const featuresOf = (device) => Object.fromEntries(device.features.map((f) => [f.name, f]));

test('Gladys accepts the discovery payload', async () => {
  const { gladys, eufy } = await setup();
  // The SDK fake checks the payload like the host API does (external_id
  // prefix, category/type/unit, poll_frequency, the NOT NULL columns...): a
  // refusal is a 400 for the WHOLE list.
  await gladys.publishDiscoveredDevices(eufy.buildDiscoveredDevices());
  assert.equal(gladys.fake.discoveredDevices.length, 3);
});

test('every feature carries the columns Gladys needs to create it', async () => {
  const { eufy } = await setup();
  for (const device of eufy.buildDiscoveredDevices()) {
    for (const feature of device.features) {
      const where = `${device.name} / ${feature.name ?? feature.external_id}`;
      assert.ok(typeof feature.name === 'string' && feature.name.length > 0, `${where}: name`);
      assert.ok(Number.isFinite(feature.min), `${where}: min must be a finite number`);
      assert.ok(Number.isFinite(feature.max), `${where}: max must be a finite number`);
      assert.ok(feature.min <= feature.max, `${where}: min must not exceed max`);
      assert.equal(typeof feature.read_only, 'boolean', `${where}: read_only`);
      assert.equal(typeof feature.has_feedback, 'boolean', `${where}: has_feedback`);
    }
  }
});

test('each model publishes the features it supports', async () => {
  const { eufy, byName } = await setup();
  const color = featuresOf(eufy.buildDevice(byName('Living room')));
  assert.deepEqual(Object.keys(color), ['Power', 'Brightness', 'Color temperature', 'Color']);
  assert.equal(color.Color.type, DEVICE_FEATURE_TYPES.LIGHT.COLOR);
  assert.equal(color['Color temperature'].min, MIN_MIRED);
  assert.equal(color['Color temperature'].max, MAX_MIRED);

  const white = featuresOf(eufy.buildDevice(byName('Bedroom')));
  assert.deepEqual(Object.keys(white), ['Power', 'Brightness'], 'T1011: no temperature');

  const plug = featuresOf(eufy.buildDevice(byName('Coffee machine')));
  assert.deepEqual(Object.keys(plug), ['Power']);
  assert.equal(plug.Power.category, DEVICE_FEATURE_CATEGORIES.SWITCH);
});

test('devices are polled, keep their address in params and never expose the code', async () => {
  const { eufy, byName } = await setup();
  const device = eufy.buildDevice(byName('Living room'));
  assert.equal(device.should_poll, true);
  assert.equal(device.poll_frequency, DEVICE_POLL_FREQUENCIES.EVERY_30_SECONDS);
  assert.deepEqual(device.params, [
    { name: 'IP_ADDRESS', value: '192.168.1.20' },
    { name: 'MODEL', value: 'T1013' },
  ]);
  assert.ok(!JSON.stringify(eufy.buildDiscoveredDevices()).includes(CODES.COLOR));
});

test('external ids follow the device, not its address', async () => {
  const first = await setup();
  const moved = await setup({
    manualDevices: `T1013,192.168.1.99,${CODES.COLOR},Living room`,
  });
  assert.equal(
    first.deviceOf('Living room').device,
    moved.deviceOf('Living room').device,
    'a new DHCP lease must not create a new device',
  );
});

test('a poll publishes the state of a color bulb in white mode', async () => {
  const { gladys, eufy, deviceOf } = await setup();
  const ids = deviceOf('Living room');
  await eufy.poll({ external_id: ids.device });
  assert.equal(gladys.fake.lastState(ids.feature('power')), 1);
  assert.equal(gladys.fake.lastState(ids.feature('brightness')), 80);
  assert.equal(gladys.fake.lastState(ids.feature('temperature')), toMired(40));
  assert.equal(gladys.fake.lastState(ids.feature('color')), undefined, 'no color in white mode');
});

test('a poll of an unknown device fails so Gladys logs it', async () => {
  const { eufy } = await setup();
  await assert.rejects(eufy.poll({ external_id: 'ext:test-integration:light:nope' }), /Unknown/);
});

test('commands map Gladys values to the bulb and publish the result', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const ids = deviceOf('Living room');
  const device = { external_id: ids.device };

  await eufy.setValue(device, { external_id: ids.feature('color') }, 0xff8000);
  assert.deepEqual(client.devices.get(CODES.COLOR).color, { red: 255, green: 128, blue: 0 });
  assert.equal(gladys.fake.lastState(ids.feature('color')), 0xff8000);

  await eufy.setValue(device, { external_id: ids.feature('temperature') }, MAX_MIRED);
  assert.equal(client.devices.get(CODES.COLOR).color, null, 'a temperature leaves color mode');
  assert.equal(client.devices.get(CODES.COLOR).temperature, 0, 'warmest');

  await eufy.setValue(device, { external_id: ids.feature('brightness') }, 25);
  assert.equal(client.devices.get(CODES.COLOR).brightness, 25);

  await eufy.setValue(device, { external_id: ids.feature('brightness') }, 0);
  assert.equal(client.devices.get(CODES.COLOR).power, false, '0 % turns the bulb off');
  assert.equal(client.devices.get(CODES.COLOR).brightness, 25, 'and keeps its brightness');
  assert.equal(gladys.fake.lastState(ids.feature('power')), 0);
});

test('a plug turns on and off', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const ids = deviceOf('Coffee machine');
  await eufy.setValue({ external_id: ids.device }, { external_id: ids.feature('power') }, 0);
  assert.equal(client.devices.get(CODES.PLUG).power, false);
  assert.equal(gladys.fake.lastState(ids.feature('power')), 0);
});

test('a command to an unreachable device fails, so Gladys shows the failure', async () => {
  const { eufy, client, deviceOf } = await setup();
  client.offline.add(CODES.PLUG);
  const ids = deviceOf('Coffee machine');
  await assert.rejects(
    eufy.setValue({ external_id: ids.device }, { external_id: ids.feature('power') }, 1),
    /No answer/,
  );
});

test('an unknown feature cannot be controlled', async () => {
  const { eufy, deviceOf } = await setup();
  const ids = deviceOf('Bedroom');
  await assert.rejects(
    eufy.setValue({ external_id: ids.device }, { external_id: ids.feature('color') }, 1),
    /cannot be controlled/,
  );
});

test('a device going offline then back fires the triggers and the badge', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const ids = deviceOf('Coffee machine');
  const device = { external_id: ids.device };

  await eufy.poll(device);
  assert.equal(gladys.fake.sceneEvents.length, 0, 'the first read only learns the situation');
  assert.deepEqual(gladys.fake.transports.at(-1), {
    device_external_id: ids.device,
    transport: DEVICE_TRANSPORTS.LOCAL,
  });

  client.offline.add(CODES.PLUG);
  await assert.rejects(eufy.poll(device));
  await assert.rejects(eufy.poll(device));
  assert.equal(gladys.fake.sceneEvents.length, 1, 'one event per transition');
  assert.deepEqual(gladys.fake.sceneEvents[0], {
    key: TRIGGERS.OFFLINE,
    data: { device: ids.device, device_name: 'Coffee machine', address: '192.168.1.30' },
  });
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.UNREACHABLE);

  client.offline.delete(CODES.PLUG);
  await eufy.poll(device);
  assert.equal(gladys.fake.sceneEvents.at(-1).key, TRIGGERS.ONLINE);
  assert.equal(gladys.fake.transports.at(-1).transport, DEVICE_TRANSPORTS.LOCAL);
});

test('a switch made outside Gladys fires a trigger, a Gladys command does not', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const ids = deviceOf('Bedroom');
  const device = { external_id: ids.device };
  await eufy.poll(device);

  // Turned on from the EufyHome app.
  client.devices.get(CODES.WHITE).power = true;
  await eufy.poll(device);
  assert.deepEqual(gladys.fake.sceneEvents, [
    {
      key: TRIGGERS.SWITCHED_OUTSIDE,
      data: { device: ids.device, device_name: 'Bedroom', power: 'on' },
    },
  ]);

  // Turned off from Gladys: the next poll sees what Gladys asked for.
  await eufy.setValue(device, { external_id: ids.feature('power') }, 0);
  await eufy.poll(device);
  assert.equal(gladys.fake.sceneEvents.length, 1);
});

test('reads asked by an action publish states but never fire an event', async () => {
  const { gladys, eufy, client, deviceOf } = await setup();
  const ids = deviceOf('Bedroom');
  await eufy.poll({ external_id: ids.device });
  client.devices.get(CODES.WHITE).power = true;
  client.offline.add(CODES.PLUG);
  assert.deepEqual(await eufy.refreshAll(), { reachable: 2, unreachable: 1 });
  assert.equal(gladys.fake.sceneEvents.length, 0, 'no scene loop through the integration');
  assert.equal(gladys.fake.lastState(ids.feature('power')), 1);
});

test('state changes nudge the dashboard, unchanged reads do not', async () => {
  const { eufy, deviceOf, changes } = await setup();
  const device = { external_id: deviceOf('Coffee machine').device };
  await eufy.poll(device);
  const afterFirst = changes();
  assert.ok(afterFirst > 0);
  await eufy.poll(device);
  assert.equal(changes(), afterFirst);
});

test('an unchanged state is published once, then only as a heartbeat', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const { gladys, eufy, deviceOf } = await setup();
  const device = { external_id: deviceOf('Coffee machine').device };
  await eufy.poll(device);
  await eufy.poll(device);
  assert.equal(gladys.fake.states.length, 1);
  t.mock.timers.tick(30 * 60 * 1000);
  await eufy.poll(device);
  assert.equal(gladys.fake.states.length, 2);
});

test('turnAllOff turns off the chosen kind and counts the failures', async () => {
  const { eufy, client } = await setup();
  client.offline.add(CODES.PLUG);
  assert.deepEqual(await eufy.turnAllOff('all'), { turnedOff: 2, failed: 1 });
  client.devices.get(CODES.COLOR).power = true;
  assert.deepEqual(await eufy.turnAllOff('light'), { turnedOff: 2, failed: 0 });
  assert.equal(client.devices.get(CODES.COLOR).power, false);
});

test('flash blinks a bulb in color only when the bulb has colors', async () => {
  const { eufy, client, deviceOf } = await setup();
  const red = { red: 255, green: 0, blue: 0 };
  assert.equal(await eufy.flash(deviceOf('Living room').device, { times: 2, color: red }), true);
  assert.deepEqual(client.calls.at(-1), ['flash', CODES.COLOR, { times: 2, color: red }]);
  await eufy.flash(deviceOf('Bedroom').device, { times: 1, color: red });
  assert.deepEqual(client.calls.at(-1), ['flash', CODES.WHITE, { times: 1, color: null }]);
  assert.equal(await eufy.flash(deviceOf('Coffee machine').device), false, 'a plug never blinks');
  await assert.rejects(eufy.flash('ext:test-integration:light:nope'), /Unknown/);
});

test('the poller reads a device at the refresh interval of the config', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const reads = [];
  const pollDevice = createPoller({ poll: async (device) => reads.push(device.external_id) });
  const device = { external_id: 'ext:test-integration:plug:1' };
  const config = { poll_frequency: 120 };

  assert.equal(await pollDevice(device, config), true, 'the first poll reads');
  for (let tick = 1; tick < 4; tick += 1) {
    t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_30_SECONDS);
    assert.equal(await pollDevice(device, config), false, `skipped at ${tick * 30} s`);
  }
  // Gladys' tick may land a little early: the read is still due.
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_30_SECONDS - 50);
  assert.equal(await pollDevice(device, config), true, 'read again at 120 s');
  assert.equal(reads.length, 2);
});

test('the poller does not hammer an unreachable device', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const pollDevice = createPoller({
    poll: async () => {
      throw new Error('No answer');
    },
  });
  const device = { external_id: 'ext:test-integration:plug:1' };
  await assert.rejects(pollDevice(device, { poll_frequency: 60 }));
  t.mock.timers.tick(DEVICE_POLL_FREQUENCIES.EVERY_30_SECONDS);
  assert.equal(await pollDevice(device, { poll_frequency: 60 }), false);
});

test('color and temperature conversions round-trip', () => {
  assert.equal(rgbToInt(intToRgb(0x12abef)), 0x12abef);
  assert.deepEqual(intToRgb(-5), { red: 0, green: 0, blue: 0 });
  assert.equal(toMired(0), MAX_MIRED, 'bulb 0 = 2700 K = warmest');
  assert.equal(toMired(100), MIN_MIRED, 'bulb 100 = 6500 K = coldest');
  for (const temperature of [0, 25, 50, 75, 100]) {
    assert.equal(fromMired(toMired(temperature)), temperature);
  }
  assert.equal(fromMired(1000), 0, 'clamped to the warmest');
  assert.equal(fromMired(0), 100, 'clamped to the coldest');
});
