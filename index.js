// -----------------------------------------------------------------------------
// Entry point of the Zimi integration for Gladys.
//
// The SDK reads GLADYS_HOST_API_URL, GLADYS_INTEGRATION_TOKEN and
// GLADYS_INTEGRATION_SELECTOR from the container environment. The handlers
// are registered by src/app.js; the Cloud Connect logic lives in
// src/service.js, the protocol in src/zimi/, the device mapping in src/devices/.
// -----------------------------------------------------------------------------

import { GladysIntegration, logger } from '@gladysassistant/integration-sdk';
import { createApp } from './src/app.js';

const gladys = new GladysIntegration();
const service = createApp(gladys);

// SIGTERM/SIGINT: close the Cloud Connect session, then disconnect cleanly.
gladys.handleShutdown((signal) => {
  logger.info(`Received ${signal} -> closing the Cloud Connect session`);
  service.stop();
});

logger.info('Starting the Zimi integration...');
gladys.connect().catch((err) => {
  logger.error('Initial connection failed', err);
  process.exit(1);
});
