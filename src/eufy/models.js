// -----------------------------------------------------------------------------
// EufyHome product codes supported by the local protocol (the list Home
// Assistant's `eufy` integration accepts), and what each one can do.
// -----------------------------------------------------------------------------

import { PROTOCOLS } from './protocol.js';

export const DEVICE_KINDS = { LIGHT: 'light', PLUG: 'plug' };

export const MODELS = {
  T1011: {
    kind: DEVICE_KINDS.LIGHT,
    protocol: PROTOCOLS.WHITE_BULB,
    label: 'Lumos white bulb',
    temperature: false,
    color: false,
  },
  T1012: {
    kind: DEVICE_KINDS.LIGHT,
    protocol: PROTOCOLS.WHITE_BULB,
    label: 'Lumos tunable white bulb',
    temperature: true,
    color: false,
  },
  T1013: {
    kind: DEVICE_KINDS.LIGHT,
    protocol: PROTOCOLS.COLOR_BULB,
    label: 'Lumos color bulb',
    temperature: true,
    color: true,
  },
  T1201: { kind: DEVICE_KINDS.PLUG, protocol: PROTOCOLS.SWITCH, label: 'Smart plug' },
  T1202: { kind: DEVICE_KINDS.PLUG, protocol: PROTOCOLS.SWITCH, label: 'Smart plug mini' },
  T1203: { kind: DEVICE_KINDS.PLUG, protocol: PROTOCOLS.SWITCH, label: 'Smart plug' },
  T1211: { kind: DEVICE_KINDS.PLUG, protocol: PROTOCOLS.SWITCH, label: 'Smart light switch' },
};

/** The model of a product code (case-insensitive), or undefined. */
export function findModel(type) {
  return MODELS[
    String(type ?? '')
      .trim()
      .toUpperCase()
  ];
}
