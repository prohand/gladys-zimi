# Zimi

Control [Zimi](https://zimi.life/) switches, dimmers, power points, fans, blinds and garage doors from Gladys, **locally** through the Zimi Cloud Connect.

_Pilotez en local vos interrupteurs, variateurs, prises, ventilateurs, volets et portes de garage Zimi depuis Gladys, via le Zimi Cloud Connect._

An external integration for [Gladys Assistant](https://gladysassistant.com), built with the official SDK [`@gladysassistant/integration-sdk`](https://github.com/GladysAssistant/integration-sdk-js) (`^0.16.1`), from the [official JavaScript template](https://github.com/GladysAssistant/integration-template-js).

The integration speaks the local JSON API of the Cloud Connect (TCP port 5003), the protocol of the open-source [`zcc-helper`](https://pypi.org/project/zcc-helper/) library behind the [Home Assistant Zimi integration](https://www.home-assistant.io/integrations/zimi/). It needs no cloud account.

| Code             | Role                                                                       |
| ---------------- | -------------------------------------------------------------------------- |
| `src/zimi/`      | Cloud Connect protocol, TCP client, discovery, client identifier           |
| `src/devices/`   | Zimi control points → Gladys devices (light, switch, fan, cover)           |
| `src/service.js` | Connection, reconnection, states, scene triggers                           |
| `src/app.js`     | SDK handlers (commands, actions, scenes, widget)                           |
| `test/`          | `node --test` against the SDK's fake Gladys and an in-memory Cloud Connect |

## Install

From Gladys: **Integrations** → external integrations store → **Zimi** → **Install**.

User documentation: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

## Develop

```bash
npm install
npm test
npm run lint
npm run format:check
```

Edit in the browser: https://github.dev/prohand/gladys-zimi · Open in a codespace: https://codespaces.new/prohand/gladys-zimi

The Docker image is published by the **Release** workflow as `ghcr.io/prohand/gladys-zimi:1.0.0`. SDK reference: [SDK README](https://github.com/GladysAssistant/integration-sdk-js#readme). Manifest and release process: [template README](https://github.com/GladysAssistant/integration-template-js#readme).

## License

[Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0)
