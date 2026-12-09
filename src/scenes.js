// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`), registered by index.js with
// `gladys.onSceneAction(key, ...)`.
//
//   - `fields` arrive RESOLVED (scene variables substituted, defaults applied,
//     validated by the core); a `"source": "devices"` field is the chosen
//     device external_id;
//   - the handler resolves the declared `outputs` (scalars only);
//   - throwing fails THIS action only, the scene continues;
//   - an action never fires a scene event (see EufyHome.readDevice): a scene
//     bound to that event would loop through the integration.
//
// The standard "control a device" action of Gladys already turns a bulb on,
// sets its brightness or color: these are the commands it has no card for.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

// Colors offered by the `flash_light` action (manifest options).
export const FLASH_COLORS = {
  red: { red: 255, green: 0, blue: 0 },
  orange: { red: 255, green: 120, blue: 0 },
  green: { red: 0, green: 255, blue: 0 },
  blue: { red: 0, green: 0, blue: 255 },
  purple: { red: 160, green: 0, blue: 255 },
  white: { red: 255, green: 255, blue: 255 },
};

// Values of the `kind` field of `turn_all_off` -> inventory kinds.
const KINDS = { all: 'all', lights: 'light', plugs: 'plug' };

export const SCENE_ACTIONS = {
  // Visual alert: blink a bulb, then restore it as it was.
  async flash_light(eufy, { fields }) {
    logger.info(`Scene action flash_light <- ${fields.device}`);
    const times = Math.min(5, Math.max(1, Math.round(Number(fields.times ?? 3))));
    const flashed = await eufy.flash(fields.device, {
      times,
      color: FLASH_COLORS[fields.color] ?? null,
    });
    return { flashed };
  },

  async turn_all_off(eufy, { fields }) {
    const kind = KINDS[fields.kind] ?? KINDS.all;
    logger.info(`Scene action turn_all_off <- ${kind}`);
    const { turnedOff, failed } = await eufy.turnAllOff(kind);
    return { turned_off: turnedOff, failed };
  },

  async refresh_devices(eufy) {
    logger.info('Scene action refresh_devices');
    return eufy.refreshAll();
  },
};
