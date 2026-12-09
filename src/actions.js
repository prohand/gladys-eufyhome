// -----------------------------------------------------------------------------
// Manifest actions: the buttons of the Configuration screen, registered by
// index.js with `gladys.onAction(key, ...)`. The resolved message is shown
// under the button.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'actions' });

export const ACTIONS = {
  // `fields.device` comes from a `"source": "devices"` select: the external_id
  // of one of the integration's created devices.
  async identify(eufy, { fields }) {
    logger.info(`Action identify <- ${fields.device}`);
    if (!(await eufy.flash(fields.device, { times: 3 }))) {
      return {
        en: 'A plug cannot signal itself: only the bulbs blink.',
        fr: 'Une prise ne peut pas se signaler : seules les ampoules clignotent.',
        de: 'Eine Steckdose kann sich nicht melden: nur die Lampen blinken.',
        es: 'Un enchufe no puede señalarse: solo las bombillas parpadean.',
      };
    }
    return {
      en: 'Look around: the bulb is blinking.',
      fr: "Regardez autour de vous : l'ampoule clignote.",
      de: 'Schauen Sie sich um: die Lampe blinkt.',
      es: 'Mire a su alrededor: la bombilla parpadea.',
    };
  },

  // Reload the inventory (account + manual list) and read every device.
  async check_devices(eufy, { config }) {
    logger.info('Action check_devices');
    const { count, cloudError, manualErrors } = await eufy.load(config);
    if (count === 0) {
      return noDeviceMessage(cloudError);
    }
    const { reachable } = await eufy.refreshAll();
    const notes = [];
    if (cloudError) {
      notes.push({
        en: ' EufyHome account unavailable: cached devices used.',
        fr: ' Compte EufyHome indisponible : appareils en cache utilisés.',
        de: ' EufyHome-Konto nicht verfügbar: zwischengespeicherte Geräte genutzt.',
        es: ' Cuenta EufyHome no disponible: se usan los dispositivos en caché.',
      });
    }
    if (manualErrors.length > 0) {
      const list = manualErrors.join(', ');
      notes.push({
        en: ` Invalid manual entries: #${list}.`,
        fr: ` Entrées manuelles invalides : n°${list}.`,
        de: ` Ungültige manuelle Einträge: Nr. ${list}.`,
        es: ` Entradas manuales no válidas: n.º ${list}.`,
      });
    }
    const suffix = (lang) => notes.map((note) => note[lang]).join('');
    return {
      en: `${reachable} of ${count} devices answered on the local network.${suffix('en')}`,
      fr: `${reachable} appareil(s) sur ${count} ont répondu sur le réseau local.${suffix('fr')}`,
      de: `${reachable} von ${count} Geräten haben im lokalen Netz geantwortet.${suffix('de')}`,
      es: `${reachable} de ${count} dispositivos respondieron en la red local.${suffix('es')}`,
    };
  },
};

/** Message (and connection status text) when the inventory is empty. */
export function noDeviceMessage(cloudError) {
  if (cloudError) {
    return {
      en: 'EufyHome account unreadable: check the email, the password and the Internet access.',
      fr: "Compte EufyHome illisible : vérifiez l'e-mail, le mot de passe et l'accès à Internet.",
      de: 'EufyHome-Konto nicht lesbar: E-Mail, Passwort und Internetzugang prüfen.',
      es: 'Cuenta EufyHome ilegible: revise el correo, la contraseña y el acceso a Internet.',
    };
  }
  return {
    en: 'No device: fill in your EufyHome account or the manual list.',
    fr: 'Aucun appareil : renseignez votre compte EufyHome ou la liste manuelle.',
    de: 'Kein Gerät: EufyHome-Konto oder manuelle Liste ausfüllen.',
    es: 'Ningún dispositivo: complete su cuenta EufyHome o la lista manual.',
  };
}
