import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PROTOCOLS,
  buildPing,
  buildSetRequest,
  buildStatusRequest,
  decodeMessage,
  decodeRequest,
  decodeResponse,
  encodeMessage,
  encodeResponse,
  encryptPacket,
  parseSequence,
  parseStatus,
} from '../src/eufy/protocol.js';

const CODE = 'abcdef0123456789';

// Reference bytes serialized by the official protobuf runtime from the
// `lakeside.proto` of python-lakeside (the library behind Home Assistant's
// integration): the hand-written encoder must produce exactly these.
const LAKESIDE = {
  ping: '0887ad4b1210616263646566303132333435363738391a020800',
  status: '082a1210616263646566303132333435363738392a020801',
  whiteSet: '082b1210616263646566303132333435363738392a120800120e08641a0a080712040850101e1801',
  colorSet:
    '082c1210616263646566303132333435363738392a1a08001216080a1a1208071001220a08ff011080011800203c2801',
  colorWhiteSet:
    '082d1210616263646566303132333435363738392a1408001210080a1a0c080710001a04084610142801',
  switchSet: '082e1210616263646566303132333435363738392a0c0800120808641a0408071001',
  whiteStatus: '08631210616263646566303132333435363738392a120801120e0864120a08021204083710191801',
  colorStatus:
    '08631210616263646566303132333435363738392a230801121f080a121b0802100118012a08080a1014181e202840c4ffffffffffffffff01',
  switchStatus: '08631210616263646566303132333435363738392a0c0801120808642a0408031001',
};

const hex = (buffer) => buffer.toString('hex');
const bytes = (value) => Buffer.from(value, 'hex');

test('requests are byte-identical to the lakeside protobuf messages', () => {
  assert.equal(hex(buildPing(1234567, CODE)), LAKESIDE.ping);
  assert.equal(hex(buildStatusRequest(42, CODE)), LAKESIDE.status);
  assert.equal(
    hex(
      buildSetRequest(PROTOCOLS.WHITE_BULB, 43, CODE, {
        power: true,
        brightness: 80,
        temperature: 30,
      }),
    ),
    LAKESIDE.whiteSet,
  );
  assert.equal(
    hex(
      buildSetRequest(PROTOCOLS.COLOR_BULB, 44, CODE, {
        power: true,
        brightness: 60,
        color: { red: 255, green: 128, blue: 0 },
      }),
    ),
    LAKESIDE.colorSet,
  );
  assert.equal(
    hex(
      buildSetRequest(PROTOCOLS.COLOR_BULB, 45, CODE, {
        power: true,
        brightness: 70,
        temperature: 20,
        color: null,
      }),
    ),
    LAKESIDE.colorWhiteSet,
  );
  assert.equal(
    hex(buildSetRequest(PROTOCOLS.SWITCH, 46, CODE, { power: true })),
    LAKESIDE.switchSet,
  );
});

test('status responses decode for every protocol family', () => {
  assert.deepEqual(parseStatus(PROTOCOLS.WHITE_BULB, bytes(LAKESIDE.whiteStatus)), {
    power: true,
    brightness: 55,
    temperature: 25,
    color: null,
  });
  assert.deepEqual(parseStatus(PROTOCOLS.COLOR_BULB, bytes(LAKESIDE.colorStatus)), {
    power: true,
    brightness: 40,
    temperature: 50,
    color: { red: 10, green: 20, blue: 30 },
  });
  assert.deepEqual(parseStatus(PROTOCOLS.SWITCH, bytes(LAKESIDE.switchStatus)), { power: true });
  assert.equal(parseSequence(bytes(LAKESIDE.whiteStatus)), 99);
});

test('a response without the expected status is refused', () => {
  const pingAnswer = buildPing(5, CODE);
  for (const protocol of Object.values(PROTOCOLS)) {
    assert.throws(() => parseStatus(protocol, pingAnswer), /status missing/);
  }
});

test('values are clamped to the ranges the devices accept', () => {
  const request = buildSetRequest(PROTOCOLS.COLOR_BULB, 1, CODE, {
    power: true,
    brightness: 180,
    color: { red: 300, green: -4, blue: 12.6 },
  });
  const control = decodeMessage(
    decodeMessage(decodeMessage(decodeMessage(request).get(5)).get(2)).get(3),
  );
  const colors = decodeMessage(control.get(4));
  assert.deepEqual([colors.get(1), colors.get(2), colors.get(3), colors.get(4)], [255, 0, 13, 100]);
});

test('requests are zero-padded to whole AES blocks, always with some padding', () => {
  for (const length of [1, 15, 16, 17, 32]) {
    const encrypted = encryptPacket(Buffer.alloc(length, 1));
    assert.equal(encrypted.length % 16, 0);
    assert.ok(encrypted.length > length, `${length} bytes get padding`);
  }
  const ping = buildPing(77, CODE);
  assert.deepEqual(decodeRequest(encryptPacket(ping)), ping, 'a device reads the request back');
});

test('responses are read once complete, even split by TCP', () => {
  const message = bytes(LAKESIDE.colorStatus);
  const encrypted = encodeResponse(message);
  assert.ok(encrypted.length > 16);
  assert.equal(decodeResponse(encrypted.subarray(0, 16)), undefined, 'first block only');
  assert.equal(decodeResponse(encrypted.subarray(0, 20)), undefined, 'not block-aligned');
  assert.deepEqual(decodeResponse(encrypted), message);
});

test('the protobuf codec round-trips varints, negatives and nested messages', () => {
  const encoded = encodeMessage([
    [1, 0],
    [2, 300],
    [3, -60],
    [4, 'é'],
    [
      5,
      [
        [1, 4294967295],
        [2, undefined],
      ],
    ],
  ]);
  const decoded = decodeMessage(encoded);
  assert.equal(decoded.get(1), 0, 'an explicit zero is kept');
  assert.equal(decoded.get(2), 300);
  assert.equal(decoded.get(3), -60);
  assert.equal(decoded.get(4).toString('utf8'), 'é');
  const nested = decodeMessage(decoded.get(5));
  assert.equal(nested.get(1), 4294967295);
  assert.equal(nested.has(2), false, 'undefined fields are skipped');
  assert.throws(() => decodeMessage(Buffer.from([0x0a, 0x05, 0x01])), /Truncated/);
  assert.throws(() => decodeMessage(Buffer.from([0x00])), /field number 0/);
});
