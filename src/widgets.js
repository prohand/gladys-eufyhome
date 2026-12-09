// -----------------------------------------------------------------------------
// Dashboard widgets (manifest `widgets`), registered by index.js with
// `gladys.onWidgetGet` / `gladys.onWidgetAction`.
//
// `eufy_overview`: how many lights are on, how many devices answer, the state
// of each device, and two shortcuts (read everything now, turn every light
// off). Declarative content in the core vocabulary: no HTML, no CSS.
// -----------------------------------------------------------------------------

import { createLogger, WIDGET_COLORS } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'widgets' });

// Widget key, as declared in the manifest `widgets` field.
export const OVERVIEW_WIDGET = 'eufy_overview';

// Keys of the `button` actions the content declares.
export const OVERVIEW_ACTIONS = { REFRESH: 'refresh', LIGHTS_OFF: 'lights_off' };

// The `status` component lists 10 rows at most.
const MAX_ROWS = 10;

const TEXT = {
  lightsOn: { en: 'Lights on', fr: 'Lampes allumées', de: 'Lampen an', es: 'Luces encendidas' },
  online: { en: 'Answering', fr: 'Joignables', de: 'Erreichbar', es: 'Accesibles' },
  on: { en: 'On', fr: 'Allumé', de: 'An', es: 'Encendido' },
  off: { en: 'Off', fr: 'Éteint', de: 'Aus', es: 'Apagado' },
  unreachable: { en: 'Unreachable', fr: 'Injoignable', de: 'Nicht erreichbar', es: 'Inaccesible' },
  unknown: {
    en: 'Not read yet',
    fr: 'Pas encore lu',
    de: 'Noch nicht gelesen',
    es: 'Aún no leído',
  },
  empty: {
    en: 'No EufyHome device yet: fill in the configuration, then scan.',
    fr: 'Aucun appareil EufyHome : remplissez la configuration, puis lancez une recherche.',
    de: 'Noch kein EufyHome-Gerät: Konfiguration ausfüllen, dann suchen.',
    es: 'Ningún dispositivo EufyHome: complete la configuración y busque.',
  },
  refresh: { en: 'Refresh', fr: 'Actualiser', de: 'Aktualisieren', es: 'Actualizar' },
  lightsOff: {
    en: 'All lights off',
    fr: 'Tout éteindre',
    de: 'Alle Lampen aus',
    es: 'Apagar luces',
  },
};

// Same text in every language, with the brightness appended (`On · 80 %`).
function withBrightness(text, brightness) {
  return Object.fromEntries(
    Object.entries(text).map(([lang, value]) => [lang, `${value} · ${brightness} %`]),
  );
}

function deviceRow({ entry, state, reachable }) {
  const row = {
    label: entry.name.slice(0, 40),
    icon: entry.kind === 'light' ? 'sun' : 'power',
  };
  if (reachable === false) {
    return { ...row, value: TEXT.unreachable, color: WIDGET_COLORS.DANGER };
  }
  if (!state) {
    return { ...row, value: TEXT.unknown, color: WIDGET_COLORS.NEUTRAL };
  }
  if (!state.power) {
    return { ...row, value: TEXT.off, color: WIDGET_COLORS.NEUTRAL };
  }
  const value =
    entry.kind === 'light' && state.brightness !== undefined
      ? withBrightness(TEXT.on, state.brightness)
      : TEXT.on;
  return { ...row, value, color: WIDGET_COLORS.SUCCESS };
}

export const WIDGETS = {
  [OVERVIEW_WIDGET]: {
    async get(eufy) {
      logger.debug(`onWidgetGet <- ${OVERVIEW_WIDGET}`);
      const summary = eufy.summary();
      if (summary.length === 0) {
        return { ttl_seconds: 300, components: [{ type: 'text', text: TEXT.empty }] };
      }
      const lights = summary.filter(({ entry }) => entry.kind === 'light');
      const lightsOn = lights.filter(({ state }) => state?.power).length;
      const answering = summary.filter(({ reachable }) => reachable !== false).length;
      return {
        // The states move with the polls and the commands, which nudge the
        // widget (refreshWidgets): the TTL is only a safety net.
        ttl_seconds: 120,
        components: [
          {
            type: 'value',
            label: TEXT.lightsOn,
            icon: 'sun',
            value: `${lightsOn}/${lights.length}`,
            color: lightsOn > 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.NEUTRAL,
          },
          {
            type: 'value',
            label: TEXT.online,
            icon: 'wifi',
            value: `${answering}/${summary.length}`,
            color: answering === summary.length ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.DANGER,
          },
          { type: 'status', items: summary.slice(0, MAX_ROWS).map(deviceRow) },
          {
            type: 'button',
            label: TEXT.refresh,
            icon: 'refresh-cw',
            style: 'secondary',
            action: { key: OVERVIEW_ACTIONS.REFRESH },
          },
          {
            type: 'button',
            label: TEXT.lightsOff,
            icon: 'moon',
            style: 'primary',
            action: { key: OVERVIEW_ACTIONS.LIGHTS_OFF, confirm: true },
          },
        ],
      };
    },

    // Resolves the toast. The core then drops the cached content and every
    // open dashboard refetches it.
    async action(eufy, { actionKey }) {
      logger.info(`onWidgetAction <- ${OVERVIEW_WIDGET}.${actionKey}`);
      if (actionKey === OVERVIEW_ACTIONS.REFRESH) {
        const { reachable, unreachable } = await eufy.refreshAll();
        const total = reachable + unreachable;
        return {
          en: `${reachable} of ${total} devices answered.`,
          fr: `${reachable} appareil(s) sur ${total} ont répondu.`,
          de: `${reachable} von ${total} Geräten haben geantwortet.`,
          es: `${reachable} de ${total} dispositivos respondieron.`,
        };
      }
      if (actionKey === OVERVIEW_ACTIONS.LIGHTS_OFF) {
        const { turnedOff, failed } = await eufy.turnAllOff('light');
        if (failed > 0) {
          return {
            en: `${turnedOff} light(s) off, ${failed} did not answer.`,
            fr: `${turnedOff} lampe(s) éteinte(s), ${failed} sans réponse.`,
            de: `${turnedOff} Lampe(n) aus, ${failed} ohne Antwort.`,
            es: `${turnedOff} luz/luces apagada(s), ${failed} sin respuesta.`,
          };
        }
        return {
          en: `${turnedOff} light(s) off.`,
          fr: `${turnedOff} lampe(s) éteinte(s).`,
          de: `${turnedOff} Lampe(n) aus.`,
          es: `${turnedOff} luz/luces apagada(s).`,
        };
      }
      // Throwing acks the action as failed: the message reaches the user.
      throw new Error(`Unknown widget action: ${actionKey}`);
    },
  },
};

/**
 * Freshness nudge: ask the core to re-pull every widget now. Fire-and-forget,
 * rate-limited core-side (1 per 10 s per widget), dropped while disconnected.
 */
export function refreshWidgets(gladys) {
  for (const key of Object.keys(WIDGETS)) {
    gladys.requestWidgetRefresh(key);
  }
}
