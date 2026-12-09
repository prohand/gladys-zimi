// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen.
// Each handler resolves the message shown under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { discoverControllers } from './zimi/discovery.js';

const logger = createLogger({ name: 'actions' });

export const ACTION_HANDLERS = {
  // List the Cloud Connect controllers answering on the LAN, so the user can
  // copy the address of the one to use.
  async discover(service) {
    const found = await (service.discover ?? discoverControllers)(service.gladys);
    logger.info(`Action discover -> ${found.length} controller(s)`);
    if (found.length === 0) {
      return {
        en: 'No Cloud Connect answered. Enter its IP address (see your router).',
        fr: "Aucun Cloud Connect n'a répondu. Saisissez son adresse IP (voir votre box).",
        de: 'Kein Cloud Connect hat geantwortet. IP-Adresse eingeben (siehe Router).',
        es: 'Ningún Cloud Connect respondió. Introduzca su IP (vea su router).',
      };
    }
    const list = found.map((c) => `${c.host}:${c.port} (${c.mac})`).join(', ');
    return {
      en: `Found: ${list}`,
      fr: `Trouvé : ${list}`,
      de: `Gefunden: ${list}`,
      es: `Encontrado: ${list}`,
    };
  },

  // Connect now (skipping the retry wait) and report the result.
  async test_connection(service) {
    await service.retryNow();
    const summary = service.summary();
    if (summary.connected) {
      const target = `${summary.host}:${summary.port}`;
      return {
        en: `Connected to ${target}: ${summary.devices} device(s).`,
        fr: `Connecté à ${target} : ${summary.devices} appareil(s).`,
        de: `Verbunden mit ${target}: ${summary.devices} Gerät(e).`,
        es: `Conectado a ${target}: ${summary.devices} dispositivo(s).`,
      };
    }
    // Throwing shows the message as an error under the button.
    throw new Error(`Not connected to the Cloud Connect (${summary.lastError ?? 'unknown error'})`);
  },
};
