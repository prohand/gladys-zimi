// -----------------------------------------------------------------------------
// Device registry.
//
// One blueprint per family of Zimi control points. Each blueprint exposes:
//   - key                        : device type, part of the external ids (forever)
//   - controlPointTypes          : the Zimi `controlPointType` values it handles
//   - group                      : 'lights' | 'switches' | 'fans' | 'covers', the
//                                  target of the `switch_group` scene action
//   - buildDevice(gladys, cp)    : the discovery payload. Every feature carries
//                                  `name`, `min`, `max`, `read_only`, `has_feedback`
//   - states(gladys, cp)         : the feature states of a control point
//   - command(cp, featureKey, v) : the Zimi actions of a Gladys command, or null
//   - power(cp, on)              : the Zimi actions switching it on/off (open/close)
//
// A Zimi control point is one output of a physical product: a 4-button Multi
// Dimmer Switch is two `dimmer` control points, a Power Point two `outlet`s,
// a Fan and Light Controller one `fan` and one `light`/`switch`.
// -----------------------------------------------------------------------------

import { controlPointType } from '../zimi/protocol.js';
import { idsOf } from './common.js';
import { light } from './light.js';
import { switchDevice } from './switchDevice.js';
import { fan } from './fan.js';
import { cover } from './cover.js';

export const DEVICE_BLUEPRINTS = [light, switchDevice, fan, cover];

export const GROUPS = ['lights', 'switches', 'fans', 'covers'];

/** The blueprint handling a control point, or undefined (unsupported type). */
export function blueprintOf(controlPoint) {
  const type = controlPointType(controlPoint);
  return DEVICE_BLUEPRINTS.find((bp) => bp.controlPointTypes.includes(type));
}

/** Control points Gladys can handle, in a stable order. */
export function supportedControlPoints(controlPoints) {
  return [...controlPoints]
    .filter((controlPoint) => blueprintOf(controlPoint))
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

export function deviceExternalIdOf(gladys, controlPoint) {
  return idsOf(gladys, blueprintOf(controlPoint), controlPoint).device;
}

/** Build the discovery payload for Gladys (every supported control point). */
export function buildDiscoveredDevices(gladys, controlPoints) {
  return supportedControlPoints(controlPoints).map((controlPoint) =>
    blueprintOf(controlPoint).buildDevice(gladys, controlPoint),
  );
}

export function statesOf(gladys, controlPoint) {
  const blueprint = blueprintOf(controlPoint);
  return blueprint ? blueprint.states(gladys, controlPoint) : [];
}
