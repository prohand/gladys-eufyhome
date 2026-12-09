// A EufyHome runtime wired to the SDK's fake Gladys and an in-memory client,
// with a three-device inventory typed in the manual list.

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { EufyHome } from '../../src/devices/index.js';
import { normalizeConfig } from '../../src/config.js';
import { createFakeClient } from './fakeClient.js';

export const CODES = {
  COLOR: 'c0c0c0c0c0c0c0c0',
  WHITE: 'a1a1a1a1a1a1a1a1',
  PLUG: 'b2b2b2b2b2b2b2b2',
};

export const MANUAL_DEVICES = [
  `T1013,192.168.1.20,${CODES.COLOR},Living room`,
  `T1011,192.168.1.21,${CODES.WHITE},Bedroom`,
  `T1201,192.168.1.30,${CODES.PLUG},Coffee machine`,
].join(';');

export async function setup({ manualDevices = MANUAL_DEVICES, fetch, configExtra = {} } = {}) {
  const gladys = createFakeGladys();
  const client = createFakeClient({
    [CODES.COLOR]: { power: true, brightness: 80, temperature: 40, color: null },
    [CODES.WHITE]: { power: false, brightness: 50, temperature: 0, color: null },
    [CODES.PLUG]: { power: true },
  });
  const dataDir = await mkdtemp(path.join(tmpdir(), 'eufyhome-'));
  let changes = 0;
  const eufy = new EufyHome(gladys, {
    client,
    dataDir,
    fetch:
      fetch ??
      (async () => {
        throw new Error('no network in the tests');
      }),
    onChange: () => {
      changes += 1;
    },
  });
  const config = normalizeConfig({ manual_devices: manualDevices, ...configExtra });
  const report = await eufy.load(config);
  const byName = (name) => eufy.entries.find((entry) => entry.name === name);
  const deviceOf = (name) => eufy.idsOf(byName(name));
  return {
    gladys,
    client,
    eufy,
    config,
    report,
    dataDir,
    byName,
    deviceOf,
    changes: () => changes,
  };
}
