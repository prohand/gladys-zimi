// -----------------------------------------------------------------------------
// Zimi switches: Multi-Purpose Switch outputs (`switch`) and Power Point
// outlets (`outlet`), on/off only. Like in Home Assistant, a generic switch is
// a switch, not a light: Gladys lets the user pick the room and the icon.
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { ACTIONS, CONTROL_POINT_TYPES, isOn } from '../zimi/protocol.js';
import { baseDevice, idsOf } from './common.js';

export const FEATURE = { ON_OFF: 'on-off' };

export const switchDevice = {
  key: 'switch',
  controlPointTypes: [CONTROL_POINT_TYPES.SWITCH, CONTROL_POINT_TYPES.OUTLET],
  group: 'switches',

  buildDevice(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    return baseDevice(gladys, this, controlPoint, [
      {
        name: 'On/Off',
        external_id: ids.feature(FEATURE.ON_OFF),
        category: DEVICE_FEATURE_CATEGORIES.SWITCH,
        type: DEVICE_FEATURE_TYPES.SWITCH.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ]);
  },

  states(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    return [
      {
        device_feature_external_id: ids.feature(FEATURE.ON_OFF),
        state: isOn(controlPoint) ? 1 : 0,
      },
    ];
  },

  command(controlPoint, featureKey, value) {
    if (featureKey === FEATURE.ON_OFF) {
      return [{ action: Number(value) === 1 ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
    }
    return null;
  },

  power(controlPoint, on) {
    return [{ action: on ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
  },
};
