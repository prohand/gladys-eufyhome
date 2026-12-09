// -----------------------------------------------------------------------------
// Inventory: the EufyHome devices the integration knows, from two sources:
//   - the EufyHome account (optional): address + local code read from the
//     cloud, cached under /data so a restart works with the cloud down;
//   - the manual list of the configuration, `type,address,code[,name]`
//     entries separated by `;` (or new lines) — Home Assistant's `devices:`.
// A manual entry wins over the cloud one of the same device (fixed IP...).
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { findModel } from './eufy/models.js';

const CACHE_FILE = 'eufyhome-devices.json';

/**
 * Stable platform id of a device: a digest of its local code. The local code
 * is the only identifier both sources share (the manual list has no cloud id,
 * the IP changes with DHCP), and it never leaves the integration in clear:
 * external ids are visible in Gladys, the code is a secret.
 */
export function platformIdOf(code) {
  return createHash('sha256').update(String(code)).digest('hex').slice(0, 16);
}

/** Build an inventory entry; undefined when the product is not supported. */
export function makeEntry({ type, address, code, name, source }) {
  const model = findModel(type);
  const cleanCode = String(code ?? '').trim();
  if (!model || !cleanCode) {
    return undefined;
  }
  const productCode = String(type).trim().toUpperCase();
  const cleanAddress = String(address ?? '').trim();
  return {
    platformId: platformIdOf(cleanCode),
    type: productCode,
    model,
    kind: model.kind,
    protocol: model.protocol,
    address: cleanAddress,
    code: cleanCode,
    name: String(name ?? '').trim() || `EufyHome ${productCode} ${cleanAddress}`.trim(),
    source,
  };
}

/**
 * Parse the manual list. Resolves `{ entries, errors }`: an invalid entry is
 * reported (by position, never by content: it holds a code) and skipped.
 */
export function parseManualDevices(text) {
  const entries = [];
  const errors = [];
  const lines = String(text ?? '')
    .split(/[;\n]/)
    .map((line) => line.trim())
    .filter(Boolean);
  lines.forEach((line, index) => {
    const [type, address, code, ...nameParts] = line.split(',').map((part) => part.trim());
    const entry = makeEntry({ type, address, code, name: nameParts.join(', '), source: 'manual' });
    if (!entry || !entry.address) {
      errors.push(index + 1);
      return;
    }
    entries.push(entry);
  });
  return { entries, errors };
}

/** Merge the cloud and manual entries (manual wins), sorted by name. */
export function mergeEntries(cloudEntries, manualEntries) {
  const byId = new Map();
  for (const entry of cloudEntries) {
    byId.set(entry.platformId, entry);
  }
  for (const entry of manualEntries) {
    const cloud = byId.get(entry.platformId);
    // Keep the name given in the app when the manual entry has none.
    const name = entry.name.startsWith('EufyHome ') && cloud ? cloud.name : entry.name;
    byId.set(entry.platformId, { ...entry, name });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Cloud devices list -> entries (unsupported products dropped). */
export function cloudEntries(devices) {
  return devices.map((device) => makeEntry({ ...device, source: 'cloud' })).filter(Boolean);
}

export async function readCloudCache(dataDir) {
  try {
    const raw = JSON.parse(await readFile(path.join(dataDir, CACHE_FILE), 'utf8'));
    return Array.isArray(raw?.devices) ? raw.devices : [];
  } catch {
    return [];
  }
}

export async function writeCloudCache(dataDir, devices) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(
    path.join(dataDir, CACHE_FILE),
    JSON.stringify({ updated_at: new Date().toISOString(), devices }),
    { mode: 0o600 },
  );
}
