// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // EufyHome account, optional: only used to read the devices' LAN address
  // and local code. Secrets have no default in the manifest.
  email: '',
  password: '',
  // Manual list, `type,address,code[,name]` entries separated by `;`.
  manual_devices: '',
  // Seconds between two reads of a device. Gladys polls every 30 seconds:
  // slower intervals are applied by skipping polls (see createPoller in
  // src/devices/index.js).
  poll_frequency: 30,
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const pollFrequency = Number(raw.poll_frequency ?? DEFAULT_CONFIG.poll_frequency);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    email: String(raw.email ?? '').trim(),
    password: String(raw.password ?? ''),
    manual_devices: String(raw.manual_devices ?? ''),
    // Force the type (a form may send a string) and the manifest bounds.
    poll_frequency: Number.isFinite(pollFrequency)
      ? Math.min(3600, Math.max(30, pollFrequency))
      : DEFAULT_CONFIG.poll_frequency,
  };
}

/** True when both account fields are filled in. */
export function hasAccount(config) {
  return config.email !== '' && config.password !== '';
}
