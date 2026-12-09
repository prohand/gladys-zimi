// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`).
//
// Each handler receives the RESOLVED fields (scene variables substituted,
// defaults applied, validated by the core) and resolves the declared
// `outputs`. Throwing fails this action only: the scene logs it and goes on.
// None of them fires a scene event, so a scene cannot loop through Zimi.
//
// The scene TRIGGERS are fired by the service (src/service.js), where the
// Cloud Connect events arrive.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'scenes' });

export const SCENE_ACTIONS = {
  // "Turn off every light of the Kitchen", "Close all the blinds".
  async switch_group(service, fields) {
    logger.info(`Scene action switch_group <- ${fields.target} ${fields.state}`);
    const count = await service.switchGroup({
      target: fields.target,
      state: fields.state,
      room: fields.room,
    });
    return { count };
  },

  // The Zimi dimmers fade by themselves: one command, no ramp to drive.
  async fade_light(service, fields) {
    logger.info(`Scene action fade_light <- ${fields.device}`);
    const brightness = await service.fade(fields.device, fields.brightness, fields.duration);
    return { brightness };
  },

  async refresh_states(service) {
    logger.info('Scene action refresh_states');
    await service.refreshStates();
    const { devices, offline } = service.summary();
    return { devices, offline };
  },
};
