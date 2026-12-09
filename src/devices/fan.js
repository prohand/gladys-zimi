// -----------------------------------------------------------------------------
// Zimi fans: the fan output of the Fan and Light Controller. On/off plus the
// 7 speeds of the controller (0 = off).
// -----------------------------------------------------------------------------

import { DEVICE_FEATURE_CATEGORIES, DEVICE_FEATURE_TYPES } from '@gladysassistant/integration-sdk';
import { ACTIONS, CONTROL_POINT_TYPES, FAN_SPEED_MAX, fanSpeed, isOn } from '../zimi/protocol.js';
import { baseDevice, idsOf } from './common.js';

export const FEATURE = { ON_OFF: 'on-off', SPEED: 'speed' };

export const fan = {
  key: 'fan',
  controlPointTypes: [CONTROL_POINT_TYPES.FAN],
  group: 'fans',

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
      {
        name: 'Speed',
        external_id: ids.feature(FEATURE.SPEED),
        category: DEVICE_FEATURE_CATEGORIES.FAN,
        type: DEVICE_FEATURE_TYPES.FAN.SPEED,
        min: 0,
        max: FAN_SPEED_MAX,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ]);
  },

  states(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    const on = isOn(controlPoint);
    // The controller keeps the last speed while off: a stopped fan reads 0.
    const speed = on ? Math.max(0, Math.min(FAN_SPEED_MAX, fanSpeed(controlPoint) ?? 0)) : 0;
    return [
      { device_feature_external_id: ids.feature(FEATURE.ON_OFF), state: on ? 1 : 0 },
      { device_feature_external_id: ids.feature(FEATURE.SPEED), state: speed },
    ];
  },

  command(controlPoint, featureKey, value) {
    if (featureKey === FEATURE.ON_OFF) {
      return [{ action: Number(value) === 1 ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
    }
    if (featureKey === FEATURE.SPEED) {
      const speed = Math.round(Number(value));
      if (!Number.isFinite(speed)) {
        throw new Error(`Invalid fan speed: ${value}`);
      }
      const bounded = Math.max(0, Math.min(FAN_SPEED_MAX, speed));
      if (bounded === 0) {
        return [{ action: ACTIONS.TURN_OFF }];
      }
      return [{ action: ACTIONS.SET_FAN_SPEED, params: { fanspeed: bounded } }];
    }
    return null;
  },

  power(controlPoint, on) {
    return [{ action: on ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
  },
};
