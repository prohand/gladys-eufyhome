// -----------------------------------------------------------------------------
// EufyHome local protocol (the one the `lakeside` library used by Home
// Assistant speaks): protobuf messages, zero-padded and encrypted with
// AES-128-CBC under a key and IV shared by every device, sent over TCP to port
// 55556 of the bulb or plug.
//
// Requests carry the device "local code" (an access token handed out by the
// EufyHome cloud) and a sequence number: the device answers a ping with its
// current sequence, and the next request must carry that sequence + 1.
//
// Responses start with a 2-byte little-endian length, then the protobuf
// message, then the padding.
//
// The messages are small and fixed, so a 60-line protobuf encoder/decoder
// covers them: no runtime dependency besides the SDK.
// -----------------------------------------------------------------------------

import { createCipheriv, createDecipheriv } from 'node:crypto';

export const EUFY_PORT = 55556;

// Shared by every EufyHome device (lakeside, Apache-2.0): not a secret of the
// user, the per-device secret is the local code.
const KEY = Buffer.from('244e6d8a56ac879124432d8b6cbca2c4', 'hex');
const IV = Buffer.from('772456f2a7664cf3392c3597e93e5747', 'hex');

// Values seen in the official app traffic (lakeside): `command: 7` sets a
// state, the `unknown1` header differs between the white and color bulbs.
const SET_COMMAND = 7;
const WHITE_BULB_HEADER = 100;
const COLOR_BULB_HEADER = 10;
const SWITCH_HEADER = 100;
const INFO_REQUEST = 1;
const SET_REQUEST = 0;

// Protocol families: the product code decides which messages a device speaks.
export const PROTOCOLS = {
  WHITE_BULB: 'white-bulb', // T1011, T1012
  COLOR_BULB: 'color-bulb', // T1013
  SWITCH: 'switch', // T1201, T1202, T1203, T1211
};

// --- Minimal protobuf (proto2, varints and length-delimited fields only) -----

const WIRE_VARINT = 0;
const WIRE_LENGTH_DELIMITED = 2;

function encodeVarint(value) {
  // int32 values are encoded as 64-bit two's complement varints.
  let n = BigInt.asUintN(64, BigInt(Math.trunc(value)));
  const bytes = [];
  do {
    let byte = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) {
      byte |= 0x80;
    }
    bytes.push(byte);
  } while (n > 0n);
  return Buffer.from(bytes);
}

/**
 * Encode a message described as `[[fieldNumber, value], ...]`: a number is a
 * varint, a string or Buffer a length-delimited field, a nested array a
 * sub-message. `undefined` fields are skipped; zeros are kept (proto2 sends
 * every field explicitly set).
 */
export function encodeMessage(fields) {
  const parts = [];
  for (const [number, value] of fields) {
    if (value === undefined || value === null) {
      continue;
    }
    if (typeof value === 'number') {
      parts.push(encodeVarint((number << 3) | WIRE_VARINT), encodeVarint(value));
      continue;
    }
    const payload = Array.isArray(value)
      ? encodeMessage(value)
      : Buffer.isBuffer(value)
        ? value
        : Buffer.from(String(value), 'utf8');
    parts.push(
      encodeVarint((number << 3) | WIRE_LENGTH_DELIMITED),
      encodeVarint(payload.length),
      payload,
    );
  }
  return Buffer.concat(parts);
}

function readVarint(buffer, offset) {
  let result = 0n;
  let shift = 0n;
  let position = offset;
  for (;;) {
    if (position >= buffer.length) {
      throw new Error('Truncated protobuf varint');
    }
    const byte = buffer[position];
    position += 1;
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      break;
    }
    shift += 7n;
    if (shift > 63n) {
      throw new Error('Protobuf varint too long');
    }
  }
  return { value: Number(BigInt.asIntN(64, result)), offset: position };
}

/**
 * Decode one protobuf message level into a Map `fieldNumber -> value`: a
 * number for a varint, a Buffer for a length-delimited field (decode it again
 * for a sub-message). Fixed 32/64-bit fields are skipped (never used here).
 */
export function decodeMessage(buffer) {
  const fields = new Map();
  let offset = 0;
  while (offset < buffer.length) {
    const tag = readVarint(buffer, offset);
    offset = tag.offset;
    const number = tag.value >>> 3;
    const wireType = tag.value & 0x7;
    if (number === 0) {
      throw new Error('Invalid protobuf field number 0');
    }
    if (wireType === WIRE_VARINT) {
      const varint = readVarint(buffer, offset);
      fields.set(number, varint.value);
      offset = varint.offset;
    } else if (wireType === WIRE_LENGTH_DELIMITED) {
      const length = readVarint(buffer, offset);
      offset = length.offset;
      if (offset + length.value > buffer.length) {
        throw new Error('Truncated protobuf field');
      }
      fields.set(number, buffer.subarray(offset, offset + length.value));
      offset += length.value;
    } else if (wireType === 5) {
      offset += 4;
    } else if (wireType === 1) {
      offset += 8;
    } else {
      throw new Error(`Unsupported protobuf wire type ${wireType}`);
    }
  }
  return fields;
}

// Walk a path of sub-message field numbers; undefined when a level is absent.
function dig(fields, ...path) {
  let current = fields;
  for (const number of path) {
    const raw = current?.get(number);
    if (!Buffer.isBuffer(raw)) {
      return undefined;
    }
    current = decodeMessage(raw);
  }
  return current;
}

// --- Encryption ---------------------------------------------------------------

/** Zero-pad (always 1 to 16 bytes, like lakeside) then encrypt a request. */
export function encryptPacket(plain) {
  const padding = 16 - (plain.length % 16);
  const padded = Buffer.concat([plain, Buffer.alloc(padding)]);
  const cipher = createCipheriv('aes-128-cbc', KEY, IV);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(padded), cipher.final()]);
}

/** Decrypt a raw block-aligned buffer (no length handling). */
export function decryptBlocks(encrypted) {
  const decipher = createDecipheriv('aes-128-cbc', KEY, IV);
  decipher.setAutoPadding(false);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

/**
 * Extract the protobuf payload of a response from the bytes received so far.
 * Resolves `undefined` while the response is incomplete (TCP may split it).
 */
export function decodeResponse(encrypted) {
  if (encrypted.length < 16 || encrypted.length % 16 !== 0) {
    return undefined;
  }
  const plain = decryptBlocks(encrypted);
  const length = plain.readUInt16LE(0);
  if (length + 2 > plain.length) {
    return undefined;
  }
  return plain.subarray(2, 2 + length);
}

/**
 * Decode a request as a device receives it: decrypt, then cut the zero
 * padding where the next top-level tag would be (field 0 does not exist).
 * Used by the tests' fake device.
 */
export function decodeRequest(encrypted) {
  const plain = decryptBlocks(encrypted);
  let offset = 0;
  while (offset < plain.length && plain[offset] !== 0) {
    const tag = readVarint(plain, offset);
    offset = tag.offset;
    const wireType = tag.value & 0x7;
    if (wireType === WIRE_VARINT) {
      offset = readVarint(plain, offset).offset;
    } else if (wireType === WIRE_LENGTH_DELIMITED) {
      const length = readVarint(plain, offset);
      offset = length.offset + length.value;
    } else {
      throw new Error(`Unsupported protobuf wire type ${wireType}`);
    }
  }
  return plain.subarray(0, offset);
}

/** Build the bytes a device sends back (used by the tests' fake device). */
export function encodeResponse(message) {
  const length = Buffer.alloc(2);
  length.writeUInt16LE(message.length);
  return encryptPacket(Buffer.concat([length, message]));
}

// --- Requests -----------------------------------------------------------------
// Every family shares the envelope: 1 sequence, 2 code, 3 ping, 5 payload.

function envelope(sequence, code, payload) {
  return encodeMessage([[1, sequence >>> 0], [2, code], ...payload]);
}

export function buildPing(sequence, code) {
  return envelope(sequence, code, [[3, [[1, 0]]]]);
}

export function buildStatusRequest(sequence, code) {
  return envelope(sequence, code, [[5, [[1, INFO_REQUEST]]]]);
}

/** Sequence carried by any response (ping answer included). */
export function parseSequence(message) {
  const sequence = decodeMessage(message).get(1);
  if (typeof sequence !== 'number') {
    throw new Error('Response without a sequence');
  }
  return sequence >>> 0;
}

/**
 * Normalized state of a device, whatever its family:
 * `{ power: boolean, brightness?: 0-100, temperature?: 0-100 (0 = warm),
 *    color?: { red, green, blue } | null }`.
 */
export function parseStatus(protocol, message) {
  const fields = decodeMessage(message);
  if (protocol === PROTOCOLS.SWITCH) {
    const status = dig(fields, 5, 2, 5);
    if (!status) {
      throw new Error('Switch status missing from the response');
    }
    return { power: status.get(2) === 1 };
  }
  if (protocol === PROTOCOLS.WHITE_BULB) {
    const state = dig(fields, 5, 2, 2);
    if (!state) {
      throw new Error('Bulb status missing from the response');
    }
    const values = dig(state, 2);
    return {
      power: state.get(3) === 1,
      brightness: values?.get(1) ?? 0,
      temperature: values?.get(2) ?? 0,
      color: null,
    };
  }
  const info = dig(fields, 5, 2, 2);
  if (!info) {
    throw new Error('Bulb status missing from the response');
  }
  const power = info.get(3) === 1;
  if (info.get(2) === 1) {
    const colors = dig(info, 5);
    return {
      power,
      brightness: colors?.get(4) ?? 0,
      // White temperature is not reported in color mode: keep a neutral one.
      temperature: 50,
      color: {
        red: colors?.get(1) ?? 0,
        green: colors?.get(2) ?? 0,
        blue: colors?.get(3) ?? 0,
      },
    };
  }
  const values = dig(info, 4);
  return {
    power,
    brightness: values?.get(1) ?? 0,
    temperature: values?.get(2) ?? 0,
    color: null,
  };
}

/**
 * Build the request applying a COMPLETE target state (power, brightness,
 * temperature, color): the color bulbs need every value in each command, so
 * the caller merges the change into the current state first.
 */
export function buildSetRequest(protocol, sequence, code, state) {
  const power = state.power ? 1 : 0;
  if (protocol === PROTOCOLS.SWITCH) {
    const set = [
      [1, SET_COMMAND],
      [2, power],
    ];
    return envelope(sequence, code, [
      [
        5,
        [
          [1, SET_REQUEST],
          [
            2,
            [
              [1, SWITCH_HEADER],
              [3, set],
            ],
          ],
        ],
      ],
    ]);
  }
  if (protocol === PROTOCOLS.WHITE_BULB) {
    const values = [
      [1, clampPercent(state.brightness)],
      [2, state.temperature === undefined ? undefined : clampPercent(state.temperature)],
    ];
    const set = [
      [1, SET_COMMAND],
      [2, values],
      [3, power],
    ];
    return envelope(sequence, code, [
      [
        5,
        [
          [1, SET_REQUEST],
          [
            2,
            [
              [1, WHITE_BULB_HEADER],
              [3, set],
            ],
          ],
        ],
      ],
    ]);
  }
  const control = state.color
    ? [
        [1, SET_COMMAND],
        [2, 1],
        [
          4,
          [
            [1, clampByte(state.color.red)],
            [2, clampByte(state.color.green)],
            [3, clampByte(state.color.blue)],
            [4, clampPercent(state.brightness)],
          ],
        ],
        [5, power],
      ]
    : [
        [1, SET_COMMAND],
        [2, 0],
        [
          3,
          [
            [1, clampPercent(state.brightness)],
            [2, clampPercent(state.temperature ?? 50)],
          ],
        ],
        [5, power],
      ];
  return envelope(sequence, code, [
    [
      5,
      [
        [1, SET_REQUEST],
        [
          2,
          [
            [1, COLOR_BULB_HEADER],
            [3, control],
          ],
        ],
      ],
    ],
  ]);
}

function clampPercent(value) {
  return Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(Number(value) || 0)));
}
