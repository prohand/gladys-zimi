// -----------------------------------------------------------------------------
// Discovery of the Zimi Cloud Connect controllers on the LAN.
//
// The controllers answer a UDP broadcast of "ZIMI" on port 5001. The
// integration container sits on a bridge network that broadcasts never cross,
// so the Gladys core sends it for us (mediated discovery, `scanNetwork`) and
// relays the replies. zcc-helper listens for them on port 5002, so the core is
// asked to capture that port too: depending on the firmware the reply goes
// back to the sender or to port 5002.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DISCOVERY_PAYLOAD, DISCOVERY_SEND_PORT, parseDiscoveryReply } from './protocol.js';

const logger = createLogger({ name: 'zimi-discovery' });

export const DISCOVERY_TIMEOUT_SECONDS = 5;

/**
 * Broadcast the discovery request and resolve the controllers that answered,
 * one entry per MAC address: `[{ host, port, mac, brand, product, ... }]`.
 */
export async function discoverControllers(
  gladys,
  { timeoutSeconds = DISCOVERY_TIMEOUT_SECONDS } = {},
) {
  const [active, passive] = await Promise.allSettled([
    gladys.scanNetwork('udp-active-broadcast', {
      port: DISCOVERY_SEND_PORT,
      payload: Buffer.from(DISCOVERY_PAYLOAD, 'ascii'),
      timeoutSeconds,
    }),
    gladys.scanNetwork('udp-broadcast', { timeoutSeconds }),
  ]);
  for (const [label, outcome] of [
    ['active', active],
    ['passive', passive],
  ]) {
    if (outcome.status === 'rejected') {
      logger.warn(`The ${label} discovery scan failed: ${outcome.reason?.message}`);
    }
  }
  if (active.status === 'rejected' && passive.status === 'rejected') {
    throw active.reason;
  }
  const datagrams = [
    ...(active.status === 'fulfilled' ? active.value : []),
    ...(passive.status === 'fulfilled' ? passive.value : []),
  ];
  const controllers = new Map();
  for (const { source_ip: sourceIp, payload_base64: payload } of datagrams) {
    // Anything but a JSON controller description (another broadcast heard on
    // the port) parses to null and is skipped.
    const controller = parseDiscoveryReply(Buffer.from(payload ?? '', 'base64'), sourceIp);
    if (controller && !controllers.has(controller.mac)) {
      controllers.set(controller.mac, controller);
    }
  }
  return [...controllers.values()];
}
