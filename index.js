// -----------------------------------------------------------------------------
// Entry point of the EufyHome integration for Gladys.
//
// Role of this file: wire the SDK to the EufyHome runtime (src/devices/). It
// holds NO protocol logic. It only:
//   1. instantiates the SDK (connection, auth, reconnection: handled for you);
//   2. registers the event handlers BEFORE connect();
//   3. connects, loads the inventory and publishes the devices.
//
// Environment variables provided by the Gladys supervisor to the container:
//   - GLADYS_HOST_API_URL         (host API URL)
//   - GLADYS_INTEGRATION_TOKEN    (integration-scoped JWT)
//   - GLADYS_INTEGRATION_SELECTOR (integration identifier)
// The SDK reads them automatically: `new GladysIntegration()` is enough.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { normalizeConfig } from './src/config.js';
import { EufyHome, createPoller } from './src/devices/index.js';
import { ACTIONS, noDeviceMessage } from './src/actions.js';
import { SCENE_ACTIONS } from './src/scenes.js';
import { WIDGETS, refreshWidgets } from './src/widgets.js';

const gladys = new GladysIntegration();

// /data is the only writable volume of the container: the devices read from
// the EufyHome account are cached there.
const eufy = new EufyHome(gladys, { dataDir: '/data', onChange: () => refreshWidgets(gladys) });

// Current configuration (hot-reloaded via onConfigUpdated).
let config = normalizeConfig();

// Load the inventory, publish it and report the outcome in the Configuration
// screen. A cloud failure with cached or manual devices is not a failure:
// the devices are driven locally.
async function synchronize({ refreshCloud = true } = {}) {
  const { count, cloudError } = await eufy.load(config, { refreshCloud });
  await gladys.publishDiscoveredDevices(eufy.buildDiscoveredDevices());
  if (count === 0) {
    await gladys.setConnectionStatus(false, noDeviceMessage(cloudError));
  } else {
    await gladys.setConnectionStatus(true);
  }
  refreshWidgets(gladys);
}

// --- Discovery: Gladys asks for the list of devices --------------------------
gladys.onScanRequest(async () => {
  logger.info('onScanRequest -> reloading the EufyHome devices');
  await synchronize();
});

// --- Command: the user acts on a controllable feature ------------------------
// Throwing (device unreachable...) acks the command as failed in Gladys.
gladys.onSetValue(async (device, feature, value) => {
  logger.info(`onSetValue <- ${feature.external_id} = ${value}`);
  await eufy.setValue(device, feature, value);
});

// --- Polling: Gladys asks to refresh a device --------------------------------
const pollDevice = createPoller(eufy);
gladys.onPoll(async (device) => {
  if (!(await pollDevice(device, config))) {
    logger.debug(`onPoll skipped (not due) for ${device.external_id}`);
  }
});

// --- Manifest actions: buttons in the Configuration screen -------------------
for (const [actionKey, handler] of Object.entries(ACTIONS)) {
  gladys.onAction(actionKey, (fields) => handler(eufy, { fields, config }));
}

// --- Scene actions ------------------------------------------------------------
// Scene TRIGGERS need no handler: the polls fire them (src/devices/index.js).
for (const [actionKey, handler] of Object.entries(SCENE_ACTIONS)) {
  gladys.onSceneAction(actionKey, (fields) => handler(eufy, { fields, config }));
}

// --- Dashboard widgets --------------------------------------------------------
for (const [widgetKey, widget] of Object.entries(WIDGETS)) {
  gladys.onWidgetGet(widgetKey, (request) => widget.get(eufy, { ...request, config }));
  gladys.onWidgetAction(widgetKey, (actionKey, params, { settings }) =>
    widget.action(eufy, { actionKey, params, settings, config }),
  );
}

// --- Configuration updated by the user ---------------------------------------
gladys.onConfigUpdated(async (newConfig) => {
  logger.info('onConfigUpdated -> new configuration received');
  config = normalizeConfig(newConfig);
  await synchronize();
});

// --- Connection lifecycle ----------------------------------------------------
// The SDK logs the WebSocket lifecycle itself; this only (re)initializes.
gladys.on('connected', async () => {
  try {
    config = normalizeConfig(await gladys.getConfig());
    await synchronize();
  } catch (err) {
    logger.error('Post-connection initialization failed', err);
    await gladys
      .setConnectionStatus(false, {
        en: 'Initialization failed, check the integration logs.',
        fr: "L'initialisation a échoué, consultez les logs de l'intégration.",
        de: 'Initialisierung fehlgeschlagen, Protokolle der Integration prüfen.',
        es: 'La inicialización falló, revise los registros de la integración.',
      })
      .catch(() => {});
  }
});

// --- Graceful shutdown -------------------------------------------------------
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> graceful shutdown`);
});

// --- Startup -----------------------------------------------------------------
logger.info('Starting the EufyHome integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
