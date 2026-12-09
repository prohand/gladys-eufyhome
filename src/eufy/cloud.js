// -----------------------------------------------------------------------------
// EufyHome account: the ONLY use of the cloud is to read, once, the list of the
// devices with their LAN address and their local code (the per-device access
// token the local protocol requires, which the app never displays). Control
// and state never go through the cloud.
//
// Same requests as lakeside / Home Assistant. Never log the password, the
// token nor the local codes.
// -----------------------------------------------------------------------------

const API_URL = 'https://home-api.eufylife.com/v1';

// Public identifiers of the EufyHome app (lakeside, Apache-2.0).
const CLIENT_ID = 'eufyhome-app';
const CLIENT_SECRET = 'GQCpr9dSp3uQpsOMgJ4xQ';

const TIMEOUT_MS = 15_000;

export class EufyCloudError extends Error {}

/**
 * Sign in and list the devices of the account:
 * `[{ id, name, type, address, code }]`.
 */
export async function fetchCloudDevices(email, password, { fetch = globalThis.fetch } = {}) {
  const login = await fetch(`${API_URL}/user/email/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      client_id: CLIENT_ID,
      client_Secret: CLIENT_SECRET,
      email,
      password,
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const session = await readJson(login);
  if (!login.ok || typeof session?.access_token !== 'string') {
    throw new EufyCloudError('EufyHome sign-in refused, check the email and password');
  }

  const list = await fetch(`${API_URL}/device/list/devices-and-groups`, {
    headers: { token: session.access_token, category: 'Home' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = await readJson(list);
  if (!list.ok || !Array.isArray(body?.items)) {
    throw new EufyCloudError(`EufyHome device list unavailable (HTTP ${list.status})`);
  }

  return body.items
    .map((item) => item?.device)
    .filter((device) => device && device.local_code)
    .map((device) => ({
      id: String(device.id ?? ''),
      name: String(device.alias_name ?? ''),
      type: String(device.product?.product_code ?? ''),
      address: String(device.wifi?.lan_ip_addr ?? ''),
      code: String(device.local_code),
    }));
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}
