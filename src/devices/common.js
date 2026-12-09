// -----------------------------------------------------------------------------
// Helpers shared by the device blueprints.
// -----------------------------------------------------------------------------

import { controlPointName, controlPointRoom, controlPointType } from '../zimi/protocol.js';

/**
 * Platform id of a control point: the id the Cloud Connect gives it, unique
 * and stable (`<device id>_<index>`). Only the characters that would break the
 * `:`-separated external ids are replaced.
 */
export function platformId(controlPoint) {
  return String(controlPoint.id).replace(/[^A-Za-z0-9_.-]/g, '-');
}

export function idsOf(gladys, blueprint, controlPoint) {
  return gladys.externalIds(blueprint.key, platformId(controlPoint));
}

/** "Kitchen light (Kitchen)" style name: Zimi names repeat across rooms. */
export function deviceName(controlPoint) {
  const name = controlPointName(controlPoint);
  const room = controlPointRoom(controlPoint);
  return room && !name.toLowerCase().includes(room.toLowerCase()) ? `${name} (${room})` : name;
}

/** The discovered device envelope common to every blueprint. */
export function baseDevice(gladys, blueprint, controlPoint, features) {
  const info = controlPoint.manufactureInfo ?? {};
  const params = [
    { name: 'ZIMI_ID', value: String(controlPoint.id) },
    { name: 'ZIMI_TYPE', value: String(controlPointType(controlPoint)) },
  ];
  if (controlPointRoom(controlPoint)) {
    params.push({ name: 'ZIMI_ROOM', value: controlPointRoom(controlPoint) });
  }
  if (info.model) {
    params.push({ name: 'ZIMI_MODEL', value: String(info.model) });
  }
  if (info.firmwareVersion) {
    params.push({ name: 'ZIMI_FIRMWARE', value: String(info.firmwareVersion) });
  }
  return {
    name: deviceName(controlPoint),
    external_id: idsOf(gladys, blueprint, controlPoint).device,
    // Fed by the Cloud Connect events: no polling.
    should_poll: false,
    params,
    features,
  };
}

export function clampPercent(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) {
    throw new Error(`Invalid value: ${value}`);
  }
  return Math.max(0, Math.min(100, number));
}
