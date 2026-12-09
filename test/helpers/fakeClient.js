// An in-memory stand-in for EufyLocalClient: the devices are a Map of states
// keyed by local code, `offline` lists the codes that do not answer.

export function createFakeClient(states = {}) {
  const devices = new Map(Object.entries(states));
  const offline = new Set();
  const calls = [];
  const reach = (entry) => {
    if (offline.has(entry.code) || !devices.has(entry.code)) {
      throw new Error(`No answer from ${entry.address}`);
    }
    return devices.get(entry.code);
  };
  return {
    devices,
    offline,
    calls,
    async getState(entry) {
      calls.push(['getState', entry.code]);
      return { ...reach(entry) };
    },
    async setState(entry, change) {
      calls.push(['setState', entry.code, change]);
      const target = { ...reach(entry), ...change };
      devices.set(entry.code, target);
      return { ...target };
    },
    async flash(entry, options) {
      calls.push(['flash', entry.code, options]);
      return { ...reach(entry) };
    },
  };
}
