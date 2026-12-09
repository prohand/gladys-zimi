// -----------------------------------------------------------------------------
// Identity of this client towards the Cloud Connect.
//
// The Cloud Connect authorizes a client by a MAC-like identifier (zcc-helper
// sends the host MAC). A container's MAC changes when it is recreated, so a
// random, locally administered one is generated once and kept in /data, the
// only writable volume: the controller keeps seeing the same client.
// -----------------------------------------------------------------------------

import { randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'zimi-client-id' });

const FILE_NAME = 'zimi-client-id';
const MAC_PATTERN = /^[0-9a-f]{12}$/;

export function generateClientMac(random = randomBytes) {
  const bytes = Buffer.from(random(6));
  // Locally administered (bit 1) unicast (bit 0 cleared) address.
  bytes[0] = (bytes[0] | 0x02) & 0xfe;
  return bytes.toString('hex');
}

/** Read the client identifier from `dataDir`, creating it the first time. */
export async function loadClientMac(dataDir = process.env.DATA_DIR ?? '/data') {
  const path = join(dataDir, FILE_NAME);
  try {
    const stored = (await readFile(path, 'utf8')).trim().toLowerCase();
    if (MAC_PATTERN.test(stored)) {
      return stored;
    }
  } catch (err) {
    if (err.code !== 'ENOENT') {
      logger.warn(`Cannot read ${path}: ${err.message}`);
    }
  }
  const mac = generateClientMac();
  try {
    await mkdir(dataDir, { recursive: true });
    await writeFile(path, `${mac}\n`, 'utf8');
  } catch (err) {
    // Still usable for this run; the controller will see a new client after
    // a restart, which it accepts too.
    logger.warn(`Cannot store the client identifier in ${dataDir}: ${err.message}`);
  }
  return mac;
}
