// -----------------------------------------------------------------------------
// Device registry and runtime: the bridge between the EufyHome inventory and
// Gladys.
//
// One blueprint per device kind (light.js, plug.js) exposes the same shape:
//   - kind                         : 'light' | 'plug', the external id type
//   - buildFeatures(ids, entry)    : the features published to Gladys. Every
//     feature carries `name`, `min`, `max`, `read_only` and `has_feedback`
//   - states(ids, entry, state)    : a device state -> Gladys states
//   - change(key, value, entry)    : a Gladys command -> partial device state
//
// The EufyHome class holds what lives across calls: the inventory, the last
// state read from each device and its reachability, which the scene triggers
// compare against.
// -----------------------------------------------------------------------------

import {
  createLogger,
  DEVICE_POLL_FREQUENCIES,
  DEVICE_TRANSPORTS,
} from '@gladysassistant/integration-sdk';
import { EufyLocalClient } from '../eufy/client.js';
import { fetchCloudDevices } from '../eufy/cloud.js';
import {
  cloudEntries,
  mergeEntries,
  parseManualDevices,
  readCloudCache,
  writeCloudCache,
} from '../inventory.js';
import { hasAccount } from '../config.js';
import { light } from './light.js';
import { plug } from './plug.js';

const logger = createLogger({ name: 'eufyhome' });

export const BLUEPRINTS = { [light.kind]: light, [plug.kind]: plug };

// Scene trigger keys, as declared in the manifest `scene_triggers`. Keys are
// forever: scenes store them.
export const TRIGGERS = {
  OFFLINE: 'device_offline',
  ONLINE: 'device_online',
  SWITCHED_OUTSIDE: 'switched_outside_gladys',
};
export const SCENE_TRIGGER_KEYS = Object.values(TRIGGERS);

// Gladys polls the devices every 30 seconds; the config interval is applied
// by skipping polls (createPoller).
export const DEVICE_POLL_FREQUENCY = DEVICE_POLL_FREQUENCIES.EVERY_30_SECONDS;

// An unchanged value is re-sent every 30 minutes so it stays recently dated.
const STATE_HEARTBEAT_MS = 30 * 60 * 1000;

export class EufyHome {
  /**
   * @param {object} gladys the SDK client
   * @param {object} [options]
   * @param {EufyLocalClient} [options.client] LAN client (a fake one in tests)
   * @param {string} [options.dataDir] writable directory for the cloud cache
   * @param {Function} [options.fetch] fetch for the EufyHome account calls
   * @param {Function} [options.onChange] called when a state or a
   *   reachability changes (index.js nudges the dashboard widget)
   */
  constructor(
    gladys,
    { client = new EufyLocalClient(), dataDir = '/data', fetch, onChange = () => {} } = {},
  ) {
    this.gladys = gladys;
    this.onChange = onChange;
    this.client = client;
    this.dataDir = dataDir;
    this.fetch = fetch;
    this.entries = [];
    // platformId -> last state read or commanded
    this.lastStates = new Map();
    // platformId -> true | false (unknown until the first poll)
    this.reachability = new Map();
    // Memory of the scene triggers, fed by the polls only (see readDevice).
    this.observedPower = new Map();
  }

  /**
   * (Re)load the inventory from the account (when filled in) and the manual
   * list. A cloud failure falls back to the devices cached by the last
   * successful sign-in. Resolves a report: `{ count, cloudError, manualErrors }`.
   */
  async load(config, { refreshCloud = true } = {}) {
    let cloudDevices = await readCloudCache(this.dataDir);
    let cloudError = null;
    if (hasAccount(config) && refreshCloud) {
      try {
        cloudDevices = await fetchCloudDevices(config.email, config.password, {
          fetch: this.fetch,
        });
        await writeCloudCache(this.dataDir, cloudDevices);
      } catch (err) {
        cloudError = err;
        logger.warn(`EufyHome account unavailable, using the cached devices: ${err.message}`);
      }
    } else if (!hasAccount(config)) {
      cloudDevices = [];
    }
    const manual = parseManualDevices(config.manual_devices);
    if (manual.errors.length > 0) {
      logger.warn(`Manual device list: invalid entries #${manual.errors.join(', #')}`);
    }
    this.entries = mergeEntries(cloudEntries(cloudDevices), manual.entries);
    logger.info(`${this.entries.length} EufyHome device(s) in the inventory`);
    return { count: this.entries.length, cloudError, manualErrors: manual.errors };
  }

  idsOf(entry) {
    return this.gladys.externalIds(entry.kind, entry.platformId);
  }

  buildDevice(entry) {
    const ids = this.idsOf(entry);
    return {
      name: entry.name,
      external_id: ids.device,
      should_poll: true,
      poll_frequency: DEVICE_POLL_FREQUENCY,
      // The address changes with DHCP: re-published params are upserted on
      // devices already created. The local code stays in the integration.
      params: [
        { name: 'IP_ADDRESS', value: entry.address },
        { name: 'MODEL', value: entry.type },
      ],
      features: BLUEPRINTS[entry.kind].buildFeatures(ids, entry),
    };
  }

  buildDiscoveredDevices() {
    return this.entries.map((entry) => this.buildDevice(entry));
  }

  /** The inventory entry of a device external_id, or undefined. */
  findEntry(externalId) {
    return this.entries.find((entry) => this.idsOf(entry).device === externalId);
  }

  // Feature key of a feature external_id (`<device>:<key>`).
  featureKeyOf(entry, featureExternalId) {
    const prefix = `${this.idsOf(entry).device}:`;
    return featureExternalId.startsWith(prefix) ? featureExternalId.slice(prefix.length) : '';
  }

  async publishStates(entry, state) {
    const before = this.lastStates.get(entry.platformId);
    this.lastStates.set(entry.platformId, state);
    if (JSON.stringify(before) !== JSON.stringify(state)) {
      this.onChange();
    }
    await this.gladys.publishChangedStates(
      BLUEPRINTS[entry.kind].states(this.idsOf(entry), entry, state),
      { heartbeat: STATE_HEARTBEAT_MS },
    );
  }

  /**
   * Read a device and publish its state. `observe: true` (the polls) also
   * feeds the scene triggers: reachability changes and switches made outside
   * Gladys. Reads asked by a scene action or a button never fire an event, so
   * a scene cannot loop through the integration; the next poll reports what
   * they saw.
   */
  async readDevice(entry, { observe = false } = {}) {
    let state;
    try {
      state = await this.client.getState(entry);
    } catch (err) {
      if (observe) {
        await this.observeReachability(entry, false);
      }
      throw err;
    }
    if (observe) {
      await this.observeReachability(entry, true);
      await this.observePower(entry, state.power);
    }
    await this.publishStates(entry, state);
    return state;
  }

  async observeReachability(entry, reachable) {
    const before = this.reachability.get(entry.platformId);
    if (before === reachable) {
      return;
    }
    this.reachability.set(entry.platformId, reachable);
    this.onChange();
    const deviceId = this.idsOf(entry).device;
    await this.gladys.publishTransports([
      {
        external_id: deviceId,
        transport: reachable ? DEVICE_TRANSPORTS.LOCAL : DEVICE_TRANSPORTS.UNREACHABLE,
      },
    ]);
    // The first read only learns the situation: no event at startup.
    if (before === undefined) {
      return;
    }
    logger.info(`${entry.name} is ${reachable ? 'back online' : 'offline'}`);
    await this.gladys.publishSceneEvent(reachable ? TRIGGERS.ONLINE : TRIGGERS.OFFLINE, {
      device: deviceId,
      device_name: entry.name,
      address: entry.address,
    });
  }

  async observePower(entry, power) {
    const before = this.observedPower.get(entry.platformId);
    this.observedPower.set(entry.platformId, power);
    if (before === undefined || before === power) {
      return;
    }
    // Gladys' own commands update observedPower (see applyChange): a
    // difference here comes from the EufyHome app, a wall switch, a voice
    // assistant...
    await this.gladys.publishSceneEvent(TRIGGERS.SWITCHED_OUTSIDE, {
      device: this.idsOf(entry).device,
      device_name: entry.name,
      power: power ? 'on' : 'off',
    });
  }

  /** Apply a partial change to a device, publish the resulting state. */
  async applyChange(entry, change) {
    const target = await this.client.setState(entry, change);
    this.observedPower.set(entry.platformId, Boolean(target.power));
    await this.publishStates(entry, target);
    return target;
  }

  /** onPoll: read one created device. */
  async poll(device) {
    const entry = this.findEntry(device.external_id);
    if (!entry) {
      throw new Error(`Unknown EufyHome device ${device.external_id}, run a new scan`);
    }
    await this.readDevice(entry, { observe: true });
  }

  /** onSetValue: run a Gladys command. */
  async setValue(device, feature, value) {
    const entry = this.findEntry(device.external_id);
    if (!entry) {
      throw new Error(`Unknown EufyHome device ${device.external_id}, run a new scan`);
    }
    const change = BLUEPRINTS[entry.kind].change(
      this.featureKeyOf(entry, feature.external_id),
      value,
      entry,
    );
    if (!change) {
      throw new Error(`Feature ${feature.external_id} cannot be controlled`);
    }
    logger.info(`Command for ${entry.name}: ${JSON.stringify(change)}`);
    await this.applyChange(entry, change);
  }

  /** Blink a bulb; resolves false for a plug (it has no way to signal). */
  async flash(externalId, { times = 3, color = null } = {}) {
    const entry = this.findEntry(externalId);
    if (!entry) {
      throw new Error('Unknown EufyHome device, run a new scan');
    }
    if (entry.kind !== light.kind) {
      return false;
    }
    const original = await this.client.flash(entry, {
      times,
      color: entry.model.color ? color : null,
    });
    await this.publishStates(entry, original);
    return true;
  }

  /** Turn off every device of a kind ('all' | 'light' | 'plug'). */
  async turnAllOff(kind = 'all') {
    const targets = this.entries.filter((entry) => kind === 'all' || entry.kind === kind);
    const results = await Promise.allSettled(
      targets.map((entry) => this.applyChange(entry, { power: false })),
    );
    const failed = results.filter((result) => result.status === 'rejected').length;
    return { turnedOff: targets.length - failed, failed };
  }

  /** Read every device now. Resolves `{ reachable, unreachable }`. */
  async refreshAll() {
    const results = await Promise.allSettled(this.entries.map((entry) => this.readDevice(entry)));
    const unreachable = results.filter((result) => result.status === 'rejected').length;
    return { reachable: results.length - unreachable, unreachable };
  }

  /** What the dashboard widget shows. */
  summary() {
    return this.entries.map((entry) => ({
      entry,
      state: this.lastStates.get(entry.platformId),
      reachable: this.reachability.get(entry.platformId),
    }));
  }
}

// Gladys' poll ticks drift by a few milliseconds: a read due within the next
// half-period runs now, so a 60 s interval does not slip to 90 s.
const POLL_TOLERANCE_MS = DEVICE_POLL_FREQUENCY / 2;

/**
 * Create the `onPoll` dispatcher: read the device at the refresh interval the
 * user chose (`poll_frequency` config, in seconds), skipping the polls in
 * between. Resolves `true` when the device was read, `false` when skipped.
 */
export function createPoller(eufy) {
  const lastReads = new Map();
  return async function pollDevice(device, config) {
    const now = Date.now();
    const lastRead = lastReads.get(device.external_id);
    if (
      lastRead !== undefined &&
      now - lastRead < config.poll_frequency * 1000 - POLL_TOLERANCE_MS
    ) {
      return false;
    }
    // Recorded before the read: an unreachable device is not hammered at
    // every tick, it is retried at the user's interval like any other.
    lastReads.set(device.external_id, now);
    await eufy.poll(device);
    return true;
  };
}
