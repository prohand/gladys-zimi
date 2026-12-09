// -----------------------------------------------------------------------------
// Zimi Cloud Connect (ZCC) local protocol: message builders and state readers.
//
// The Cloud Connect exposes a JSON API over a plain TCP socket on the LAN
// (port 5003 by default), one JSON document per line. This mirrors what the
// open-source `zcc-helper` Python library (used by Home Assistant) speaks:
//
//   1. `auth_app`        -> `auth_app_success { accessToken }`
//   2. `start_session`   -> `start_session_success`
//   3. GET gateway/properties, then GET controlpoint/{manufacture_info,
//      properties, actions, states} to build the device table
//   4. POST subscribe/controlpoint/states -> `controlpoint_states_events`
//      pushed on every change (wall switch, Zimi app, Gladys...)
//   5. POST controlpoint/actions to act (TurnOn, SetBrightness...)
//
// Discovery is a UDP broadcast of the ASCII string "ZIMI" on port 5001; the
// controllers answer a JSON description (brand, product, mac, tcp port).
// -----------------------------------------------------------------------------

// Application identity the Cloud Connect expects from a local client. These
// are the public values of the open-source zcc-helper library, not user
// secrets: never log them all the same, like any token.
const APP_ID = 'ZvWqWJQB';
const APP_TOKEN = '3422ecbb-cf6a-404c-b3dc-2023dd213535';

export const DEFAULT_TCP_PORT = 5003;
export const DISCOVERY_SEND_PORT = 5001;
export const DISCOVERY_RECV_PORT = 5002;
export const DISCOVERY_PAYLOAD = 'ZIMI';

// Keys of the `response` objects sent by the Cloud Connect.
export const RESPONSE = {
  AUTH_FAILED: 'auth_app_failed',
  AUTH_SUCCESS: 'auth_app_success',
  SESSION_FAILED: 'start_session_failed',
  SESSION_SUCCESS: 'start_session_success',
  GATEWAY_PROPERTIES: 'gateway_properties',
  MANUFACTURE_INFO: 'controlpoint_manufacture_info',
  PROPERTIES: 'controlpoint_properties',
  ACTIONS: 'controlpoint_actions',
  STATES: 'controlpoint_states',
  STATES_EVENTS: 'controlpoint_states_events',
  ZCC_STATUS: 'zcc_status',
};

// Actions the Cloud Connect accepts, with or without parameters.
export const ACTIONS = {
  TURN_ON: 'TurnOn',
  TURN_OFF: 'TurnOff',
  OPEN_DOOR: 'OpenDoor',
  CLOSE_DOOR: 'CloseDoor',
  SET_BRIGHTNESS: 'SetBrightness',
  SET_FAN_SPEED: 'SetFanSpeed',
  OPEN_TO_PERCENTAGE: 'OpenToPercentage',
};
const ACTIONS_WITHOUT_PARAMS = new Set([
  ACTIONS.TURN_ON,
  ACTIONS.TURN_OFF,
  ACTIONS.OPEN_DOOR,
  ACTIONS.CLOSE_DOOR,
]);
const ACTIONS_WITH_PARAMS = new Set([
  ACTIONS.SET_BRIGHTNESS,
  ACTIONS.SET_FAN_SPEED,
  ACTIONS.OPEN_TO_PERCENTAGE,
]);

// `controlPointType` values of the device table.
export const CONTROL_POINT_TYPES = {
  LIGHT: 'light',
  DIMMER: 'dimmer',
  SWITCH: 'switch',
  OUTLET: 'outlet',
  FAN: 'fan',
  BLIND: 'blind',
  GARAGE_DOOR: 'garagedoor',
};

// Fan speeds of the Fan and Light Controller.
export const FAN_SPEED_MAX = 7;

// The Cloud Connect reports a cover as open/closed within 5 % of the end.
export const OPEN_CLOSE_TOLERANCE = 5;

const line = (payload) => `${JSON.stringify(payload)}\r\n`;

export function authoriseMessage(clientMac) {
  return line({
    request: {
      type: 'auth_app',
      params: { appId: APP_ID, appToken: APP_TOKEN, deviceMac: clientMac },
    },
  });
}

export function startSessionMessage(clientMac, accessToken) {
  return line({
    request: {
      type: 'start_session',
      params: { appId: APP_ID, deviceMac: clientMac, accessToken },
    },
  });
}

export function gatewayPropertiesMessage() {
  return line({ request: { path: 'api/v1/gateway/properties', method: 'GET' } });
}

const GET_TARGETS = new Set(['actions', 'manufacture_info', 'properties', 'states']);

export function getMessage(target) {
  if (!GET_TARGETS.has(target)) {
    throw new Error(`Unknown control point target: ${target}`);
  }
  return line({ request: { path: `api/v1/controlpoint/${target}`, method: 'GET' } });
}

export function subscribeMessage() {
  return line({ request: { path: 'api/v1/subscribe/controlpoint/states', method: 'POST' } });
}

/**
 * Build the command sent to a control point. `params` is mandatory for the
 * actions that take one (SetBrightness...), refused for the others.
 */
export function actionMessage(id, action, params) {
  const entry = { id, action };
  if (ACTIONS_WITH_PARAMS.has(action)) {
    if (!params || typeof params !== 'object') {
      throw new Error(`${action} needs parameters`);
    }
    entry.actionParams = params;
  } else if (!ACTIONS_WITHOUT_PARAMS.has(action)) {
    throw new Error(`Unsupported Zimi action: ${action}`);
  }
  return line({
    request: {
      path: 'api/v1/controlpoint/actions',
      method: 'POST',
      body: { actions: [entry] },
    },
  });
}

/**
 * Parse the reply of a Cloud Connect to the "ZIMI" discovery broadcast.
 * Resolves null for anything that is not a controller description.
 */
export function parseDiscoveryReply(payload, sourceIp) {
  const text = Buffer.isBuffer(payload) ? payload.toString('utf8') : String(payload);
  for (const candidate of text.split('\n')) {
    let reply;
    try {
      reply = JSON.parse(candidate);
    } catch {
      continue;
    }
    if (reply && typeof reply === 'object' && reply.mac && reply.tcp) {
      return {
        host: sourceIp,
        port: Number(reply.tcp),
        mac: normalizeMac(reply.mac),
        brand: reply.brand ?? null,
        product: reply.product ?? null,
        apiVersion: reply.apiVersion ?? null,
        firmwareVersion: reply.firmwareVersion ?? null,
      };
    }
  }
  return null;
}

export function normalizeMac(mac) {
  const hex = String(mac ?? '')
    .toLowerCase()
    .replace(/[^0-9a-f]/g, '');
  if (hex.length !== 12) {
    return String(mac ?? '').toLowerCase();
  }
  return hex.match(/../g).join(':');
}

// --- State readers ------------------------------------------------------------
// A control point carries `states: { isConnected, controlState: { <kind>: {
// isOn, brightness, fanspeed, openpercentage }, sensor?: {...} } }`. The kind
// key varies with the product; the garage door adds a `sensor` entry.

/** The main control state of a control point (not the attached sensor). */
export function mainControlState(controlPoint) {
  const controlState = controlPoint?.states?.controlState;
  if (!controlState || typeof controlState !== 'object') {
    return {};
  }
  const key = Object.keys(controlState).find((k) => k !== 'sensor') ?? Object.keys(controlState)[0];
  return key ? (controlState[key] ?? {}) : {};
}

export function sensorState(controlPoint) {
  return controlPoint?.states?.controlState?.sensor ?? null;
}

export function isConnected(controlPoint) {
  return controlPoint?.states?.isConnected === true;
}

export function isOn(controlPoint) {
  return mainControlState(controlPoint).isOn === true;
}

export function brightness(controlPoint) {
  const value = Number(mainControlState(controlPoint).brightness);
  return Number.isFinite(value) ? value : null;
}

export function fanSpeed(controlPoint) {
  const value = Number(mainControlState(controlPoint).fanspeed);
  return Number.isFinite(value) ? value : null;
}

export function openPercentage(controlPoint) {
  const value = Number(mainControlState(controlPoint).openpercentage);
  return Number.isFinite(value) ? value : null;
}

/** Whether the control point declares an action (from GET actions). */
export function supportsAction(controlPoint, action) {
  return Boolean(controlPoint?.actions?.actions?.[action]);
}

export function controlPointType(controlPoint) {
  return controlPoint?.properties?.controlPointType ?? null;
}

export function controlPointName(controlPoint) {
  const name = String(controlPoint?.properties?.name ?? '').trim();
  return name || controlPoint?.manufactureInfo?.model || controlPoint?.id || 'Zimi';
}

export function controlPointRoom(controlPoint) {
  const room = String(controlPoint?.properties?.roomName ?? '').trim();
  return room || null;
}
