// -----------------------------------------------------------------------------
// Zimi lights: Light Dimmer Switch, Multi Dimmer Switch (`dimmer`: on/off and
// brightness) and the light outputs of the other switches (`light`: on/off).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import {
  ACTIONS,
  CONTROL_POINT_TYPES,
  brightness,
  controlPointType,
  isOn,
} from '../zimi/protocol.js';
import { baseDevice, clampPercent, idsOf } from './common.js';

export const FEATURE = { ON_OFF: 'on-off', BRIGHTNESS: 'brightness' };

const isDimmer = (controlPoint) => controlPointType(controlPoint) === CONTROL_POINT_TYPES.DIMMER;

export const light = {
  key: 'light',
  controlPointTypes: [CONTROL_POINT_TYPES.LIGHT, CONTROL_POINT_TYPES.DIMMER],
  // Group of the `switch_group` scene action and widget shortcut.
  group: 'lights',

  buildDevice(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    const features = [
      {
        name: 'On/Off',
        external_id: ids.feature(FEATURE.ON_OFF),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.BINARY,
        min: 0,
        max: 1,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
    if (isDimmer(controlPoint)) {
      features.push({
        name: 'Brightness',
        external_id: ids.feature(FEATURE.BRIGHTNESS),
        category: DEVICE_FEATURE_CATEGORIES.LIGHT,
        type: DEVICE_FEATURE_TYPES.LIGHT.BRIGHTNESS,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      });
    }
    return baseDevice(gladys, this, controlPoint, features);
  },

  states(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    const states = [
      {
        device_feature_external_id: ids.feature(FEATURE.ON_OFF),
        state: isOn(controlPoint) ? 1 : 0,
      },
    ];
    const level = brightness(controlPoint);
    if (isDimmer(controlPoint) && level !== null) {
      states.push({
        device_feature_external_id: ids.feature(FEATURE.BRIGHTNESS),
        state: clampPercent(level),
      });
    }
    return states;
  },

  /** Zimi actions for a Gladys command on one of the features. */
  command(controlPoint, featureKey, value) {
    if (featureKey === FEATURE.ON_OFF) {
      return [{ action: Number(value) === 1 ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
    }
    if (featureKey === FEATURE.BRIGHTNESS && isDimmer(controlPoint)) {
      const level = clampPercent(value);
      if (level === 0) {
        return [{ action: ACTIONS.TURN_OFF }];
      }
      return [{ action: ACTIONS.SET_BRIGHTNESS, params: { brightness: level } }];
    }
    return null;
  },

  /** Zimi actions to switch the whole device on or off (scene action). */
  power(controlPoint, on) {
    return [{ action: on ? ACTIONS.TURN_ON : ACTIONS.TURN_OFF }];
  },
};
