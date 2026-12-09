// The LAN client against a fake device listening on 127.0.0.1 (no network
// beyond the loopback).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EufyLocalClient } from '../src/eufy/client.js';
import { PROTOCOLS } from '../src/eufy/protocol.js';
import { startFakeDevice } from './helpers/fakeDevice.js';

const CODE = '0123456789abcdef';

async function withDevice(state, run) {
  const fake = await startFakeDevice({ code: CODE, ...state });
  const client = new EufyLocalClient({ port: fake.port, timeoutMs: 1000 });
  const entry = { address: '127.0.0.1', code: CODE, protocol: state.protocol };
  try {
    await run({ fake, client, entry });
  } finally {
    await fake.close();
  }
}

test('reads a tunable white bulb', () =>
  withDevice(
    { protocol: PROTOCOLS.WHITE_BULB, power: true, brightness: 64, temperature: 20 },
    async ({ client, entry }) => {
      assert.deepEqual(await client.getState(entry), {
        power: true,
        brightness: 64,
        temperature: 20,
        color: null,
      });
    },
  ));

test('sets a white bulb, keeping the values the command does not change', () =>
  withDevice(
    { protocol: PROTOCOLS.WHITE_BULB, power: false, brightness: 30, temperature: 70 },
    async ({ fake, client, entry }) => {
      const target = await client.setState(entry, { power: true, brightness: 90 });
      assert.deepEqual(target, { power: true, brightness: 90, temperature: 70, color: null });
      // The set is not acknowledged: give the device a moment to apply it.
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.deepEqual(fake.history.at(-1), {
        power: true,
        brightness: 90,
        temperature: 70,
        color: undefined,
      });
      assert.deepEqual(await client.getState(entry), target);
    },
  ));

test('switches a color bulb between color and white modes', () =>
  withDevice(
    { protocol: PROTOCOLS.COLOR_BULB, power: true, brightness: 50, temperature: 40, color: null },
    async ({ client, entry }) => {
      await client.setState(entry, { color: { red: 255, green: 0, blue: 128 } });
      assert.deepEqual(await client.getState(entry), {
        power: true,
        brightness: 50,
        temperature: 50,
        color: { red: 255, green: 0, blue: 128 },
      });
      await client.setState(entry, { temperature: 10, color: null });
      assert.deepEqual(await client.getState(entry), {
        power: true,
        brightness: 50,
        temperature: 10,
        color: null,
      });
    },
  ));

test('turns a plug on and off', () =>
  withDevice({ protocol: PROTOCOLS.SWITCH, power: false }, async ({ client, entry }) => {
    await client.setState(entry, { power: true });
    assert.deepEqual(await client.getState(entry), { power: true });
    await client.setState(entry, { power: false });
    assert.deepEqual(await client.getState(entry), { power: false });
  }));

test('serializes concurrent operations on one device', () =>
  withDevice({ protocol: PROTOCOLS.SWITCH, power: false }, async ({ fake, client, entry }) => {
    await Promise.all([
      client.setState(entry, { power: true }),
      client.getState(entry),
      client.setState(entry, { power: false }),
    ]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(
      fake.history.map((state) => state.power),
      [true, false],
    );
  }));

test('flashes a bulb then restores its state', () =>
  withDevice(
    { protocol: PROTOCOLS.COLOR_BULB, power: true, brightness: 35, temperature: 80, color: null },
    async ({ fake, client, entry }) => {
      const original = await client.flash(entry, {
        times: 2,
        color: { red: 255, green: 0, blue: 0 },
        intervalMs: 1,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(fake.history.length, 5, '2 × (on + off) + restore');
      assert.deepEqual(fake.history[0].color, { red: 255, green: 0, blue: 0 });
      assert.equal(fake.history[1].power, false);
      assert.deepEqual(fake.device.color, null, 'back to white');
      assert.equal(fake.device.brightness, 35);
      assert.equal(fake.device.temperature, 80);
      assert.equal(original.brightness, 35);
    },
  ));

test('a wrong local code fails instead of hanging', () =>
  withDevice({ protocol: PROTOCOLS.SWITCH, power: false }, async ({ client, entry }) => {
    await assert.rejects(client.getState({ ...entry, code: 'wrong-code-00000' }), /closed/);
  }));

test('a device that does not answer times out', () =>
  withDevice({ protocol: PROTOCOLS.SWITCH, power: false }, async ({ fake, client, entry }) => {
    fake.device.silent = true;
    await assert.rejects(client.getState(entry), /did not answer/);
  }));

test('an address where nothing listens fails', async () => {
  const fake = await startFakeDevice({ code: CODE, protocol: PROTOCOLS.SWITCH });
  const { port } = fake;
  await fake.close();
  const client = new EufyLocalClient({ port, timeoutMs: 1000 });
  await assert.rejects(
    client.getState({ address: '127.0.0.1', code: CODE, protocol: PROTOCOLS.SWITCH }),
  );
});

test('a device without a known address fails without connecting anywhere', async () => {
  const client = new EufyLocalClient({ timeoutMs: 1000 });
  await assert.rejects(
    client.getState({ address: '', code: CODE, protocol: PROTOCOLS.SWITCH }),
    /No IP address/,
  );
});
