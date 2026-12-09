# Security policy

## Supported versions

Only the latest release of the EufyHome integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-eufyhome/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## What the integration handles

- The EufyHome account password (optional) is only sent to the EufyHome API
  (`home-api.eufylife.com`), over HTTPS, to read the device list.
- The local code of each device is kept in the integration (configuration and
  `/data/eufyhome-devices.json`, readable by the container only); Gladys only
  receives a digest of it as the device identifier.
- None of them is ever written to the logs. The local protocol of the devices
  is encrypted with a key shared by every EufyHome device: treat your Wi-Fi
  network as the security boundary.

## Scope

In scope: the code of this repository and the Docker image it publishes.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
the third-party services and APIs this integration talks to.
