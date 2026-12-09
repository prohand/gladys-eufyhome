// -----------------------------------------------------------------------------
// Device type: SMART PLUG / LIGHT SWITCH (T1201, T1202, T1203, T1211).
// A relay: on/off, nothing else on the local protocol.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';

export const PLUG_FEATURES = { POWER: 'power' };

export const plug = {
  kind: 'plug',

  buildFeatures(ids) {
    return [
      {
        name: 'Power',
        external_id: ids.feature(PLUG_FEATURES.POWER),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
  },

  states(ids, entry, state) {
    return [
      { device_feature_external_id: ids.feature(PLUG_FEATURES.POWER), state: state.power ? 1 : 0 },
    ];
  },

  change(featureKey, value) {
    if (featureKey !== PLUG_FEATURES.POWER) {
      return undefined;
    }
    return { power: Number(value) === 1 };
  },
};
