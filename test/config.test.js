import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConfig, DEFAULT_CONFIG, hasAccount } from '../src/config.js';

test('normalizeConfig returns the defaults when called with no argument', () => {
  assert.deepEqual(normalizeConfig(), DEFAULT_CONFIG);
});

test('normalizeConfig keeps user values over the defaults', () => {
  const config = normalizeConfig({
    email: ' me@example.com ',
    password: 'pw',
    manual_devices: 'T1201,192.168.1.2,code',
  });
  assert.equal(config.email, 'me@example.com');
  assert.equal(config.password, 'pw');
  assert.equal(config.manual_devices, 'T1201,192.168.1.2,code');
});

test('normalizeConfig coerces and bounds the refresh interval', () => {
  assert.equal(normalizeConfig({ poll_frequency: '600' }).poll_frequency, 600);
  assert.equal(normalizeConfig({ poll_frequency: 5 }).poll_frequency, 30);
  assert.equal(normalizeConfig({ poll_frequency: 99999 }).poll_frequency, 3600);
  assert.equal(normalizeConfig({ poll_frequency: 'abc' }).poll_frequency, 30);
});

test('the account is used only when both fields are filled in', () => {
  assert.equal(hasAccount(normalizeConfig()), false);
  assert.equal(hasAccount(normalizeConfig({ email: 'me@example.com' })), false);
  assert.equal(hasAccount(normalizeConfig({ email: 'me@example.com', password: 'pw' })), true);
});
