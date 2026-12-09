import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, noDeviceMessage } from '../src/actions.js';
import { CODES, setup } from './helpers/setup.js';

const LANGUAGES = ['en', 'fr', 'de', 'es'];

const assertTranslated = (message) => {
  for (const lang of LANGUAGES) {
    assert.ok(message[lang], `message in ${lang}`);
  }
};

test('identify blinks a bulb and explains why a plug cannot', async () => {
  const { eufy, client, deviceOf, config } = await setup();
  const bulb = await ACTIONS.identify(eufy, {
    fields: { device: deviceOf('Bedroom').device },
    config,
  });
  assertTranslated(bulb);
  assert.match(bulb.en, /blinking/);
  assert.equal(client.calls.at(-1)[0], 'flash');

  const plug = await ACTIONS.identify(eufy, {
    fields: { device: deviceOf('Coffee machine').device },
    config,
  });
  assertTranslated(plug);
  assert.match(plug.en, /cannot signal/);
});

test('check_devices reloads the inventory and counts the devices that answer', async () => {
  const { eufy, client, config } = await setup();
  client.offline.add(CODES.PLUG);
  const message = await ACTIONS.check_devices(eufy, {
    fields: {},
    config: { ...config, manual_devices: `${config.manual_devices};T1201,,broken` },
  });
  assertTranslated(message);
  assert.equal(
    message.en,
    '2 of 3 devices answered on the local network. Invalid manual entries: #4.',
  );
});

test('check_devices explains an empty configuration', async () => {
  const { eufy, config } = await setup({ manualDevices: '' });
  const message = await ACTIONS.check_devices(eufy, { fields: {}, config });
  assert.deepEqual(message, noDeviceMessage(null));
  assertTranslated(noDeviceMessage(new Error('down')));
});
