# EufyHome

Control your EufyHome (Anker) Lumos bulbs and smart plugs from Gladys, **on your local network**: on/off, brightness, color temperature and color. The same devices as Home Assistant's `eufy` integration, with the same local protocol.

## Supported devices

| Model | Device                   | Features in Gladys                           |
| ----- | ------------------------ | -------------------------------------------- |
| T1011 | Lumos white bulb         | On/off, brightness                           |
| T1012 | Lumos tunable white bulb | On/off, brightness, color temperature        |
| T1013 | Lumos color bulb         | On/off, brightness, color temperature, color |
| T1201 | Smart plug               | On/off                                       |
| T1202 | Smart plug mini          | On/off                                       |
| T1203 | Smart plug               | On/off                                       |
| T1211 | Smart light switch       | On/off                                       |

Newer Eufy devices that only work through the cloud (and Eufy security cameras) are not supported.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **EufyHome** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

Every device is driven directly on your network (TCP port 55556) with its **local code**, a per-device access token that the EufyHome app does not display. Two ways to give it to the integration, which can be combined:

- **EufyHome account** (simplest): fill in the email and password of your EufyHome app. The integration reads the list of your devices once (name, model, IP address, local code) and keeps it under `/data`, so it keeps working if the Eufy cloud is down. Bulbs and plugs are never controlled through the cloud.
- **Manual device list**: one entry per device, entries separated by `;`, in the form `model,IP address,local code,name`. For example: `T1013,192.168.1.20,0123456789abcdef,Living room;T1201,192.168.1.30,fedcba9876543210,Coffee machine`. A manual entry wins over the account one of the same device (useful to force an address).

Then:

1. Give your devices a **fixed IP address** (DHCP reservation) in your router: the integration reaches them by address.
2. Save the configuration, then use **Check the devices**: the message tells how many devices answered.
3. Open the **Discover** tab and add your devices.

The **refresh interval** (30 seconds by default) sets how often each device is read, to follow the changes made from the EufyHome app or a wall switch.

## Usage

The bulbs show up as lights (on/off, brightness slider, color temperature and color picker according to the model), the plugs as switches. A device that stops answering is shown as **unreachable** on its card.

**Identify a bulb** (Configuration tab) makes the chosen bulb blink three times, then puts it back as it was.

## Scenes and dashboards

### Scene triggers

- **EufyHome device offline**: a bulb or plug stopped answering on the local network (unplugged, Wi-Fi lost, power cut). Filter: the device. Variables: `device_name`, `address`.
- **EufyHome device back online**: the device answers again. Same filter and variables.
- **Switched outside Gladys**: a bulb or plug was turned on or off from the EufyHome app, a voice assistant or a wall switch, not from Gladys. Filters: the device, the new state (on/off). Variables: `device_name`, `power` (`on` or `off`).

These events are detected by the periodic reads, so they arrive within the refresh interval.

### Scene actions

- **Flash a EufyHome bulb**: visual alert. Blinks a bulb 1 to 5 times, in a color on the T1013 (red, orange, green, blue, purple, white or its current color), then restores it. Output: `flashed` (false for a plug).
- **Turn off all EufyHome devices**: all devices, the bulbs only or the plugs only. Outputs: `turned_off`, `failed` (devices that did not answer).
- **Refresh the EufyHome devices**: reads every device now. Outputs: `reachable`, `unreachable`.

Turning a single bulb on, changing its brightness or color is done with the standard Gladys "Control a device" action.

### Dashboard widget

**EufyHome overview**: how many lights are on, how many devices answer, the state of each device (on with its brightness, off, unreachable), and two buttons: **Refresh** and **All lights off** (with a confirmation).

## Troubleshooting

- **No device**: fill in the account or the manual list, then click **Check the devices**.
- **EufyHome account unreadable**: check the email and password of the app. The devices already read stay usable.
- **Device unreachable**: check that it is powered and on the same network as Gladys, and that its IP address has not changed (fix it in your router, then run a scan again).
- **Invalid manual entries**: the message gives their position in the list; check the model, the address and the code.

## Privacy

The account password and the local codes are never logged. The local codes stay inside the integration: Gladys only stores a digest of them as the device identifier.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/prohand/gladys-eufyhome/issues).
