// -----------------------------------------------------------------------------
// Zimi covers: Blind Controller (`blind`) and Garage Door Controller
// (`garagedoor`). Open/close/stop and position, plus the sensors of the
// garage door kit (garage temperature and humidity, outside temperature,
// battery of the door sensor).
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import {
  ACTIONS,
  CONTROL_POINT_TYPES,
  OPEN_CLOSE_TOLERANCE,
  controlPointType,
  openPercentage,
  sensorState,
  supportsAction,
} from '../zimi/protocol.js';
import { baseDevice, clampPercent, idsOf } from './common.js';

export const FEATURE = {
  STATE: 'state',
  POSITION: 'position',
  GARAGE_TEMPERATURE: 'garage-temperature',
  GARAGE_HUMIDITY: 'garage-humidity',
  OUTSIDE_TEMPERATURE: 'outside-temperature',
  BATTERY: 'battery',
};

// Values of a Gladys shutter `state` feature (the core's COVER_STATE).
export const COVER_STATE = { OPEN: 1, STOP: 0, CLOSE: -1 };

const isGarageDoor = (controlPoint) =>
  controlPointType(controlPoint) === CONTROL_POINT_TYPES.GARAGE_DOOR;

// Garage door kit sensors: feature key -> sensor state key, Gladys feature.
const GARAGE_SENSORS = [
  {
    key: FEATURE.GARAGE_TEMPERATURE,
    source: 'garagetemp',
    name: 'Garage temperature',
    category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.CELSIUS,
    min: -40,
    max: 80,
  },
  {
    key: FEATURE.GARAGE_HUMIDITY,
    source: 'garagehumidity',
    name: 'Garage humidity',
    category: DEVICE_FEATURE_CATEGORIES.HUMIDITY_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.PERCENT,
    min: 0,
    max: 100,
  },
  {
    key: FEATURE.OUTSIDE_TEMPERATURE,
    source: 'doortemp',
    name: 'Outside temperature',
    category: DEVICE_FEATURE_CATEGORIES.TEMPERATURE_SENSOR,
    type: DEVICE_FEATURE_TYPES.SENSOR.DECIMAL,
    unit: DEVICE_FEATURE_UNITS.CELSIUS,
    min: -40,
    max: 80,
  },
  {
    key: FEATURE.BATTERY,
    source: 'batterylevel',
    name: 'Door sensor battery',
    category: DEVICE_FEATURE_CATEGORIES.BATTERY,
    type: DEVICE_FEATURE_TYPES.BATTERY.INTEGER,
    unit: DEVICE_FEATURE_UNITS.PERCENT,
    min: 0,
    max: 100,
  },
];

/** Gladys shutter state of an open percentage. */
export function coverState(percentage) {
  if (percentage >= 100 - OPEN_CLOSE_TOLERANCE) return COVER_STATE.OPEN;
  if (percentage <= OPEN_CLOSE_TOLERANCE) return COVER_STATE.CLOSE;
  // Stopped part-way.
  return COVER_STATE.STOP;
}

function openTo(percentage) {
  return [{ action: ACTIONS.OPEN_TO_PERCENTAGE, params: { openpercentage: percentage } }];
}

function openFully(controlPoint, open) {
  // The blind controllers ignore OpenDoor/CloseDoor (a known Cloud Connect
  // quirk, worked around the same way by zcc-helper): they get a position.
  if (isGarageDoor(controlPoint)) {
    const action = open ? ACTIONS.OPEN_DOOR : ACTIONS.CLOSE_DOOR;
    if (supportsAction(controlPoint, action)) {
      return [{ action }];
    }
  }
  return openTo(open ? 100 : 0);
}

export const cover = {
  key: 'cover',
  controlPointTypes: [CONTROL_POINT_TYPES.BLIND, CONTROL_POINT_TYPES.GARAGE_DOOR],
  group: 'covers',

  buildDevice(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    const features = [
      {
        name: 'Open/Close',
        external_id: ids.feature(FEATURE.STATE),
        category: DEVICE_FEATURE_CATEGORIES.SHUTTER,
        type: DEVICE_FEATURE_TYPES.SHUTTER.STATE,
        min: COVER_STATE.CLOSE,
        max: COVER_STATE.OPEN,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
      {
        name: 'Position',
        external_id: ids.feature(FEATURE.POSITION),
        category: DEVICE_FEATURE_CATEGORIES.SHUTTER,
        type: DEVICE_FEATURE_TYPES.SHUTTER.POSITION,
        unit: DEVICE_FEATURE_UNITS.PERCENT,
        min: 0,
        max: 100,
        read_only: false,
        has_feedback: true,
        keep_history: true,
      },
    ];
    if (isGarageDoor(controlPoint)) {
      for (const sensor of GARAGE_SENSORS) {
        features.push({
          name: sensor.name,
          external_id: ids.feature(sensor.key),
          category: sensor.category,
          type: sensor.type,
          unit: sensor.unit,
          min: sensor.min,
          max: sensor.max,
          read_only: true,
          has_feedback: false,
          keep_history: true,
        });
      }
    }
    return baseDevice(gladys, this, controlPoint, features);
  },

  states(gladys, controlPoint) {
    const ids = idsOf(gladys, this, controlPoint);
    const states = [];
    const percentage = openPercentage(controlPoint);
    if (percentage !== null) {
      const position = clampPercent(percentage);
      states.push(
        { device_feature_external_id: ids.feature(FEATURE.STATE), state: coverState(position) },
        { device_feature_external_id: ids.feature(FEATURE.POSITION), state: position },
      );
    }
    const sensor = sensorState(controlPoint);
    if (isGarageDoor(controlPoint) && sensor) {
      for (const { key, source } of GARAGE_SENSORS) {
        const value = Number(sensor[source]);
        if (sensor[source] !== undefined && sensor[source] !== null && Number.isFinite(value)) {
          states.push({ device_feature_external_id: ids.feature(key), state: value });
        }
      }
    }
    return states;
  },

  command(controlPoint, featureKey, value) {
    if (featureKey === FEATURE.POSITION) {
      return openTo(clampPercent(value));
    }
    if (featureKey === FEATURE.STATE) {
      const state = Number(value);
      if (state === COVER_STATE.OPEN) return openFully(controlPoint, true);
      if (state === COVER_STATE.CLOSE) return openFully(controlPoint, false);
      if (state === COVER_STATE.STOP) {
        // No stop action on the Cloud Connect: ask for the current position,
        // like Home Assistant does.
        const percentage = openPercentage(controlPoint);
        if (percentage === null) {
          throw new Error('The current position of the cover is unknown');
        }
        return openTo(clampPercent(percentage));
      }
      throw new Error(`Invalid cover state: ${value}`);
    }
    return null;
  },

  power(controlPoint, open) {
    return openFully(controlPoint, open);
  },
};
