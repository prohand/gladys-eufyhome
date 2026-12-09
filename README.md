# EufyHome

Control EufyHome (Anker) Lumos bulbs and smart plugs from Gladys, on the local network: on/off, brightness, color temperature, color. A port of Home Assistant's [`eufy` integration](https://www.home-assistant.io/integrations/eufy/) and its local protocol.

_Pilotez les ampoules Lumos et prises EufyHome depuis Gladys, en local._

Supported models: T1011, T1012, T1013 (bulbs), T1201, T1202, T1203, T1211 (plugs and switches). Scene triggers (device offline / back online, switched outside Gladys), scene actions (flash a bulb, turn everything off, refresh) and an overview dashboard widget.

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

> Status: in development. Follow the progress in the [issues](https://github.com/prohand/gladys-eufyhome/issues).

## Install

From Gladys: **Integrations** → external integrations store → **EufyHome** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Architecture

```
index.js                SDK wiring only
src/eufy/protocol.js    local protocol: protobuf + AES-128-CBC, TCP 55556 (lakeside)
src/eufy/client.js      LAN client: one short session per operation, queued per device
src/eufy/cloud.js       optional EufyHome account: reads the device list and local codes
src/eufy/models.js      supported product codes
src/inventory.js        account + manual list, cached under /data
src/devices/            Gladys devices (light.js, plug.js) and the runtime (index.js)
src/actions.js          Configuration screen actions
src/scenes.js           scene actions
src/widgets.js          dashboard widget
```

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-eufyhome · Open in a codespace: https://codespaces.new/prohand/gladys-eufyhome

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-eufyhome:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
