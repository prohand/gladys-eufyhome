// -----------------------------------------------------------------------------
// Local TCP client of the EufyHome bulbs and plugs.
//
// One short session per operation (connect, ping for the sequence, request,
// close) instead of lakeside's long-lived socket and its 10-second keepalive:
// Gladys polls every 30 seconds at most, a bulb that rebooted or changed IP is
// picked up by the next session, and nothing leaks when a device disappears.
// Operations on one device are queued: the bulbs answer one client at a time.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { randomInt } from 'node:crypto';
import {
  EUFY_PORT,
  buildPing,
  buildSetRequest,
  buildStatusRequest,
  decodeResponse,
  encryptPacket,
  parseSequence,
  parseStatus,
} from './protocol.js';

const DEFAULT_TIMEOUT_MS = 5000;

// lakeside draws its first sequence below 3,000,000: the device only checks
// the one following its answer to the ping.
const MAX_PING_SEQUENCE = 3_000_000;

class Session {
  constructor(socket, timeoutMs) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.buffer = Buffer.alloc(0);
    this.waiter = null;
    this.closedError = null;
    socket.on('data', (chunk) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.flush();
    });
    socket.on('error', (err) => this.fail(err));
    socket.on('close', () => this.fail(new Error('Connection closed by the device')));
  }

  fail(err) {
    this.closedError ??= err;
    if (this.waiter) {
      const { reject } = this.waiter;
      this.waiter = null;
      reject(err);
    }
  }

  flush() {
    if (!this.waiter) {
      return;
    }
    let message;
    try {
      message = decodeResponse(this.buffer);
    } catch (err) {
      this.fail(err);
      return;
    }
    if (message !== undefined) {
      const { resolve } = this.waiter;
      this.waiter = null;
      this.buffer = Buffer.alloc(0);
      resolve(message);
    }
  }

  // Resolves once the bytes are handed to the OS, so a close right after
  // never drops them.
  send(packet) {
    return new Promise((resolve, reject) => {
      this.socket.write(encryptPacket(packet), (err) => (err ? reject(err) : resolve()));
    });
  }

  request(packet) {
    if (this.closedError) {
      return Promise.reject(this.closedError);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = null;
        reject(new Error('The device did not answer in time'));
      }, this.timeoutMs);
      this.waiter = {
        resolve: (message) => {
          clearTimeout(timer);
          resolve(message);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.buffer = Buffer.alloc(0);
      this.send(packet).catch((err) => this.fail(err));
    });
  }

  async nextSequence(code) {
    const answer = await this.request(buildPing(randomInt(MAX_PING_SEQUENCE), code));
    return (parseSequence(answer) + 1) >>> 0;
  }

  async readStatus(protocol, code) {
    const sequence = await this.nextSequence(code);
    return parseStatus(protocol, await this.request(buildStatusRequest(sequence, code)));
  }

  async writeState(protocol, code, state) {
    const sequence = await this.nextSequence(code);
    // The devices do not acknowledge a set: like lakeside, send and move on.
    await this.send(buildSetRequest(protocol, sequence, code, state));
  }

  close() {
    this.socket.removeAllListeners('close');
    this.socket.destroy();
  }
}

function openSession(address, port, timeoutMs) {
  // An account device seen offline by the cloud has no LAN address: an empty
  // host would silently mean localhost.
  if (!address) {
    return Promise.reject(new Error('No IP address known for this device'));
  }
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: address, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`No answer from ${address}:${port}`));
    }, timeoutMs);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.removeAllListeners('error');
      resolve(new Session(socket, timeoutMs));
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

/**
 * Client of the devices of the LAN. `device` arguments are inventory entries:
 * `{ address, code, protocol }`.
 */
export class EufyLocalClient {
  constructor({ port = EUFY_PORT, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    this.port = port;
    this.timeoutMs = timeoutMs;
    this.queues = new Map();
  }

  // Run `work(session)` in a fresh session, after the pending operations on
  // the same device.
  run(device, work) {
    const previous = this.queues.get(device.address) ?? Promise.resolve();
    const next = previous
      .catch(() => {})
      .then(async () => {
        const session = await openSession(device.address, this.port, this.timeoutMs);
        try {
          return await work(session);
        } finally {
          session.close();
        }
      });
    this.queues.set(device.address, next);
    next
      .catch(() => {})
      .finally(() => {
        if (this.queues.get(device.address) === next) {
          this.queues.delete(device.address);
        }
      });
    return next;
  }

  /** Read the current state of a device. */
  getState(device) {
    return this.run(device, (session) => session.readStatus(device.protocol, device.code));
  }

  /**
   * Apply a partial change (`{ power?, brightness?, temperature?, color? }`):
   * the current state is read first and the change merged into it, since a
   * command carries every value. Resolves the state sent to the device.
   */
  setState(device, change) {
    return this.run(device, async (session) => {
      const current = await session.readStatus(device.protocol, device.code);
      const target = { ...current, ...change };
      await session.writeState(device.protocol, device.code, target);
      return target;
    });
  }

  /**
   * Blink a bulb `times` times (in `color` when given and supported), then
   * put it back in the state it was in. Resolves that restored state.
   */
  flash(device, { times = 3, color = null, intervalMs = 700 } = {}) {
    const wait = () => new Promise((resolve) => setTimeout(resolve, intervalMs));
    return this.run(device, async (session) => {
      const original = await session.readStatus(device.protocol, device.code);
      const lit = { ...original, power: true, brightness: 100, ...(color ? { color } : {}) };
      try {
        for (let i = 0; i < times; i += 1) {
          await session.writeState(device.protocol, device.code, lit);
          await wait();
          await session.writeState(device.protocol, device.code, { ...lit, power: false });
          await wait();
        }
      } finally {
        await session.writeState(device.protocol, device.code, original);
      }
      return original;
    });
  }
}
