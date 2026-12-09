// -----------------------------------------------------------------------------
// Integration configuration.
//
// The configuration is filled in by the user in Gladys, from the `config_schema`
// declared in `gladys-assistant-integration.json`. The SDK fetches it for you
// (`gladys.getConfig()`) and notifies you of every change through
// `gladys.onConfigUpdated()`.
//
// This module only provides defaults and normalizes the received object, so the
// rest of the code never has to deal with `undefined`.
// -----------------------------------------------------------------------------

import { DEFAULT_TCP_PORT } from './zimi/protocol.js';

// Defaults: they MUST stay consistent with the `default` values declared in the
// `config_schema` of the manifest.
export const DEFAULT_CONFIG = {
  // IP address of the Cloud Connect. Empty: found by discovery on the LAN.
  host: '',
  // TCP port of the Cloud Connect local API.
  port: DEFAULT_TCP_PORT,
};

/**
 * Merge the user config with the defaults.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const port = Number(raw.port);
  return {
    ...DEFAULT_CONFIG,
    ...raw,
    host: String(raw.host ?? DEFAULT_CONFIG.host).trim(),
    // Config may arrive as strings from a form; a blank or invalid port means
    // the default, like in the Home Assistant integration.
    port:
      raw.port !== undefined &&
      raw.port !== null &&
      raw.port !== '' &&
      Number.isInteger(port) &&
      port > 0 &&
      port <= 65535
        ? port
        : DEFAULT_CONFIG.port,
  };
}
