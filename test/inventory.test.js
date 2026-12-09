import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  cloudEntries,
  mergeEntries,
  parseManualDevices,
  platformIdOf,
  readCloudCache,
  writeCloudCache,
} from '../src/inventory.js';
import { PROTOCOLS } from '../src/eufy/protocol.js';
import { fetchCloudDevices } from '../src/eufy/cloud.js';
import { CODES, setup } from './helpers/setup.js';

test('the manual list accepts the documented format', () => {
  const { entries, errors } = parseManualDevices(
    ' t1013 , 192.168.1.20 , 0123456789abcdef , Living room, north ;\nT1202,192.168.1.31,fedcba9876543210',
  );
  assert.deepEqual(errors, []);
  assert.equal(entries.length, 2);
  assert.deepEqual(
    {
      type: entries[0].type,
      address: entries[0].address,
      name: entries[0].name,
      protocol: entries[0].protocol,
    },
    {
      type: 'T1013',
      address: '192.168.1.20',
      name: 'Living room, north',
      protocol: PROTOCOLS.COLOR_BULB,
    },
  );
  assert.equal(entries[1].name, 'EufyHome T1202 192.168.1.31', 'a default name');
  assert.equal(entries[1].kind, 'plug');
});

test('invalid manual entries are reported by position, never by content', () => {
  const { entries, errors } = parseManualDevices(
    'T9999,192.168.1.2,secretcode;T1201,,secretcode;T1201,192.168.1.3;T1201,192.168.1.4,ok',
  );
  assert.deepEqual(errors, [1, 2, 3]);
  assert.equal(entries.length, 1);
  assert.deepEqual(parseManualDevices(''), { entries: [], errors: [] });
});

test('the platform id is a stable digest that does not reveal the code', () => {
  assert.equal(platformIdOf('0123456789abcdef'), platformIdOf('0123456789abcdef'));
  assert.notEqual(platformIdOf('0123456789abcdef'), platformIdOf('0123456789abcdee'));
  assert.match(platformIdOf('0123456789abcdef'), /^[0-9a-f]{16}$/);
  assert.ok(!platformIdOf('0123456789abcdef').includes('0123456789abcdef'));
});

test('a manual entry overrides the cloud one of the same device', () => {
  const cloud = cloudEntries([
    { id: '1', name: 'Kitchen', type: 'T1012', address: '10.0.0.5', code: 'k1' },
    { id: '2', name: 'Robot vacuum', type: 'T2118', address: '10.0.0.6', code: 'k2' },
  ]);
  assert.equal(cloud.length, 1, 'unsupported products are dropped');
  const manual = parseManualDevices('T1012,10.0.0.50,k1').entries;
  const [merged] = mergeEntries(cloud, manual);
  assert.equal(merged.address, '10.0.0.50', 'the fixed address typed by hand wins');
  assert.equal(merged.name, 'Kitchen', 'the name from the app is kept');
  assert.equal(merged.source, 'manual');
});

test('the cloud cache round-trips under the data directory, private', async () => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'eufyhome-'));
  assert.deepEqual(await readCloudCache(dataDir), [], 'no cache yet');
  const devices = [{ id: '1', name: 'Kitchen', type: 'T1012', address: '10.0.0.5', code: 'k1' }];
  await writeCloudCache(path.join(dataDir, 'nested'), devices);
  assert.deepEqual(await readCloudCache(path.join(dataDir, 'nested')), devices);
  const file = path.join(dataDir, 'nested', 'eufyhome-devices.json');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.ok(JSON.parse(await readFile(file, 'utf8')).updated_at);
});

// --- EufyHome account ---------------------------------------------------------

function fakeCloud({ loginOk = true, items } = {}) {
  const requests = [];
  const fetch = async (url, options = {}) => {
    requests.push({ url, options });
    if (url.endsWith('/user/email/login')) {
      return {
        ok: loginOk,
        status: loginOk ? 200 : 401,
        json: async () => (loginOk ? { access_token: 'token-123' } : { message: 'denied' }),
      };
    }
    return { ok: true, status: 200, json: async () => ({ items }) };
  };
  return { fetch, requests };
}

const CLOUD_ITEMS = [
  {
    device: {
      id: 'dev-1',
      alias_name: 'Hallway',
      local_code: CODES.COLOR,
      product: { product_code: 'T1013' },
      wifi: { lan_ip_addr: '192.168.1.40' },
    },
  },
  { device: null, group: { id: 'g1' } },
];

test('the account lists the devices with their address and local code', async () => {
  const { fetch, requests } = fakeCloud({ items: CLOUD_ITEMS });
  const devices = await fetchCloudDevices('me@example.com', 'pw', { fetch });
  assert.deepEqual(devices, [
    { id: 'dev-1', name: 'Hallway', type: 'T1013', address: '192.168.1.40', code: CODES.COLOR },
  ]);
  const login = JSON.parse(requests[0].options.body);
  assert.equal(login.email, 'me@example.com');
  assert.equal(login.client_id, 'eufyhome-app');
  assert.equal(requests[1].options.headers.token, 'token-123');
});

test('a refused sign-in is a clear error', async () => {
  const { fetch } = fakeCloud({ loginOk: false });
  await assert.rejects(fetchCloudDevices('me@example.com', 'bad', { fetch }), /sign-in refused/);
});

test('the account devices are cached, and used when the cloud is down', async () => {
  const { fetch } = fakeCloud({ items: CLOUD_ITEMS });
  const first = await setup({
    manualDevices: '',
    fetch,
    configExtra: { email: 'me@example.com', password: 'pw' },
  });
  assert.equal(first.report.count, 1);
  assert.equal(first.eufy.entries[0].name, 'Hallway');

  // Restart with the cloud down: same data directory, cached devices.
  const cloudDown = async () => {
    throw new Error('getaddrinfo ENOTFOUND');
  };
  first.eufy.fetch = cloudDown;
  const report = await first.eufy.load(first.config);
  assert.equal(report.count, 1);
  assert.match(report.cloudError.message, /ENOTFOUND/);
});

test('without an account, cached cloud devices are forgotten', async () => {
  const { fetch } = fakeCloud({ items: CLOUD_ITEMS });
  const { eufy, config } = await setup({
    manualDevices: '',
    fetch,
    configExtra: { email: 'me@example.com', password: 'pw' },
  });
  const report = await eufy.load({ ...config, email: '', password: '' });
  assert.equal(report.count, 0);
});
