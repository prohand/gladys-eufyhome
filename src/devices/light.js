// -----------------------------------------------------------------------------
// Device type: LUMOS BULB (T1011 white, T1012 tunable white, T1013 color).
//
// Gladys scales, from the Home Assistant integration:
//   - brightness: 0-100 % on both sides;
//   - color temperature: the bulb speaks 0 (2700 K, warm) to 100 (6500 K,
//     cold); Gladys light temperatures are mireds, 154 (cold) to 370 (warm);
//   - color: Gladys stores an RGB integer, the bulb red/green/blue bytes.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';

export const LIGHT_FEATURES = {
  POWER: 'power',
  BRIGHTNESS: 'brightness',
  TEMPERATURE: 'temperature',
  COLOR: 'color',
};

const MIN_KELVIN = 2700;
const MAX_KELVIN = 6500;
export const MIN_MIRED = Math.round(1e6 / MAX_KELVIN); // 154, cold
export const MAX_MIRED = Math.round(1e6 / MIN_KELVIN); // 370, warm
const MAX_RGB = 0xffffff;

/** Bulb temperature (0 warm - 100 cold) -> mireds. */
export function toMired(temperature) {
  const kelvin = MIN_KELVIN + (temperature * (MAX_KELVIN - MIN_KELVIN)) / 100;
  return Math.round(1e6 / kelvin);
}

/** Mireds -> bulb temperature (0 warm - 100 cold). */
export function fromMired(mired) {
  const kelvin = Math.min(MAX_KELVIN, Math.max(MIN_KELVIN, 1e6 / Math.max(1, mired)));
  return Math.round(((kelvin - MIN_KELVIN) * 100) / (MAX_KELVIN - MIN_KELVIN));
}

export function rgbToInt({ red, green, blue }) {
  return (red << 16) + (green << 8) + blue;
}

export function intToRgb(value) {
  const color = Math.max(0, Math.min(MAX_RGB, Math.round(Number(value) || 0)));
  return { red: (color >> 16) & 0xff, green: (color >> 8) & 0xff, blue: color & 0xff };
}

export const light = {
  kind: 'light',

  buildFeatures(ids, entry) {
    const features = [
      {
        name: 'Power',
        external_id: ids.feature(LIGHT_FEATURES.POWER),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'Brightness',
        external_id: ids.feature(LIGHT_FEATURES.BRIGHTNESS),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.BRIGHTNESS,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
    if (entry.model.temperature) {
      features.push({
        name: 'Color temperature',
        external_id: ids.feature(LIGHT_FEATURES.TEMPERATURE),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.TEMPERATURE,
        min: MIN_MIRED,
        max: MAX_MIRED,
        read_only: false,
        has_feedback: true,
        keep_history: false,
      });
    }
    if (entry.model.color) {
      features.push({
        name: 'Color',
        external_id: ids.feature(LIGHT_FEATURES.COLOR),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.COLOR,
        min: 0,
        max: MAX_RGB,
        read_only: false,
        has_feedback: true,
        keep_history: false,
      });
    }
    return features;
  },

  /** Gladys states of a bulb state (`publishStates` format). */
  states(ids, entry, state) {
    const states = [
      { device_feature_external_id: ids.feature(LIGHT_FEATURES.POWER), state: state.power ? 1 : 0 },
      {
        device_feature_external_id: ids.feature(LIGHT_FEATURES.BRIGHTNESS),
        state: state.brightness,
      },
    ];
    // In color mode the bulb reports no white temperature, and in white mode
    // no color: publish only what the current mode tells.
    if (entry.model.temperature && !state.color) {
      states.push({
        device_feature_external_id: ids.feature(LIGHT_FEATURES.TEMPERATURE),
        state: toMired(state.temperature),
      });
    }
    if (entry.model.color && state.color) {
      states.push({
        device_feature_external_id: ids.feature(LIGHT_FEATURES.COLOR),
        state: rgbToInt(state.color),
      });
    }
    return states;
  },

  /** The partial state a Gladys command asks for (undefined: not supported). */
  change(featureKey, value, entry) {
    const number = Number(value);
    switch (featureKey) {
      case LIGHT_FEATURES.POWER:
        return { power: number === 1 };
      case LIGHT_FEATURES.BRIGHTNESS:
        // 0 % is "off" in Gladys: keep the last brightness for the next "on".
        return number <= 0
          ? { power: false }
          : { power: true, brightness: Math.min(100, Math.round(number)) };
      case LIGHT_FEATURES.TEMPERATURE:
        if (!entry.model.temperature) {
          return undefined;
        }
        // A white temperature leaves the color mode (T1013).
        return { power: true, temperature: fromMired(number), color: null };
      case LIGHT_FEATURES.COLOR:
        if (!entry.model.color) {
          return undefined;
        }
        return { power: true, color: intToRgb(number) };
      default:
        return undefined;
    }
  },
};
