// A EufyHome device on 127.0.0.1 speaking the local protocol, for the client
// tests: it answers pings and status requests, applies the set requests, and
// drops the connection on a wrong local code or sequence, like a real bulb.

import net from 'node:net';
import {
  PROTOCOLS,
  decodeMessage,
  decodeRequest,
  encodeMessage,
  encodeResponse,
} from '../../src/eufy/protocol.js';

function sub(fields, number) {
  const raw = fields.get(number);
  return Buffer.isBuffer(raw) ? decodeMessage(raw) : undefined;
}

function statusPayload(device) {
  const power = device.power ? 1 : 0;
  if (device.protocol === PROTOCOLS.SWITCH) {
    return [
      [1, 1],
      [
        2,
        [
          [1, 100],
          [
            5,
            [
              [1, 3],
              [2, power],
            ],
          ],
        ],
      ],
    ];
  }
  if (device.protocol === PROTOCOLS.WHITE_BULB) {
    return [
      [1, 1],
      [
        2,
        [
          [1, 100],
          [
            2,
            [
              [1, 2],
              [
                2,
                [
                  [1, device.brightness],
                  [2, device.temperature],
                ],
              ],
              [3, power],
            ],
          ],
        ],
      ],
    ];
  }
  const info = device.color
    ? [
        [1, 2],
        [2, 1],
        [3, power],
        [
          5,
          [
            [1, device.color.red],
            [2, device.color.green],
            [3, device.color.blue],
            [4, device.brightness],
          ],
        ],
        [8, -60],
      ]
    : [
        [1, 2],
        [2, 0],
        [3, power],
        [
          4,
          [
            [1, device.brightness],
            [2, device.temperature],
          ],
        ],
        [8, -60],
      ];
  return [
    [1, 1],
    [
      2,
      [
        [1, 10],
        [2, info],
      ],
    ],
  ];
}

function applySet(device, payload) {
  const packet = sub(payload, 2);
  if (device.protocol === PROTOCOLS.SWITCH) {
    device.power = sub(packet, 3).get(2) === 1;
    return;
  }
  if (device.protocol === PROTOCOLS.WHITE_BULB) {
    const set = sub(packet, 3);
    const values = sub(set, 2);
    device.power = set.get(3) === 1;
    device.brightness = values.get(1);
    if (values.has(2)) {
      device.temperature = values.get(2);
    }
    return;
  }
  const control = sub(packet, 3);
  device.power = control.get(5) === 1;
  if (control.get(2) === 1) {
    const colors = sub(control, 4);
    device.color = { red: colors.get(1), green: colors.get(2), blue: colors.get(3) };
    device.brightness = colors.get(4);
  } else {
    const values = sub(control, 3);
    device.color = null;
    device.brightness = values.get(1);
    device.temperature = values.get(2);
  }
}

/**
 * Start a fake device. `state`: `{ protocol, code, power, brightness?,
 * temperature?, color? }`. Resolves `{ port, device, history, close }`;
 * `history` lists the states applied by set requests.
 */
export async function startFakeDevice(state) {
  const device = { sequence: 1000, silent: false, ...state };
  const history = [];
  const sockets = new Set();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('data', (chunk) => {
      if (device.silent) {
        return;
      }
      const request = decodeMessage(decodeRequest(chunk));
      if (request.get(2)?.toString() !== device.code) {
        socket.destroy();
        return;
      }
      if (request.has(3)) {
        socket.write(
          encodeResponse(
            encodeMessage([
              [1, device.sequence],
              [2, device.code],
              [3, [[1, 0]]],
            ]),
          ),
        );
        return;
      }
      if (request.get(1) !== device.sequence + 1) {
        socket.destroy();
        return;
      }
      device.sequence += 7;
      const payload = sub(request, 5);
      if (payload.get(1) === 1) {
        socket.write(
          encodeResponse(
            encodeMessage([
              [1, device.sequence],
              [2, device.code],
              [5, statusPayload(device)],
            ]),
          ),
        );
        return;
      }
      applySet(device, payload);
      history.push({
        power: device.power,
        brightness: device.brightness,
        temperature: device.temperature,
        color: device.color,
      });
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: server.address().port,
    device,
    history,
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) {
          socket.destroy();
        }
        server.close(resolve);
      }),
  };
}
