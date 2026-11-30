// Pure wireless-security model for the Security+ configurator. Unit tested.
// WPA3 (SAE, Enterprise) and Enhanced Open (OWE) require Protected Management Frames (802.11w).

export const SECURITY = {
  open: 'Open (no encryption)',
  wep: 'WEP',
  wpa2psk: 'WPA2-Personal (PSK, AES-CCMP)',
  wpa3transition: 'WPA2/WPA3-Personal transition mode',
  wpa3sae: 'WPA3-Personal (SAE)',
  owe: 'Enhanced Open (OWE)',
  wpa2ent: 'WPA2-Enterprise (802.1X)',
  wpa3ent: 'WPA3-Enterprise (802.1X)',
};
export const EAP = { eaptls: 'EAP-TLS (client certificates)', peap: 'PEAP-MSCHAPv2 (username + password)', ttls: 'EAP-TTLS (username + password)' };
export const VLANS = { corp: 'Corporate VLAN', guest: 'Guest VLAN (internet only)', iot: 'IoT VLAN (restricted)' };

export const isEnterprise = (s) => s === 'wpa2ent' || s === 'wpa3ent';
export const pmfMandatory = (s) => s === 'wpa3sae' || s === 'wpa3ent' || s === 'owe';
export const effectivePmf = (c) => (pmfMandatory(c.security) ? 'required' : c.pmf);

const WEAK = ['password', 'welcome', 'sensor', 'northwind', 'qwerty', '123456', 'letmein', 'wireless'];
export function passphraseStrong(p = '') {
  const lower = p.toLowerCase();
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  return p.length >= 20 && classes >= 3 && !WEAK.some((w) => lower.includes(w));
}

export const NETWORKS = {
  corp: { ssid: 'Northwind-Corp', who: 'Employees on company laptops and phones enrolled in MDM (which can install device certificates).' },
  guest: { ssid: 'Northwind-Guest', who: 'Visitors in the lobby. No shared password to manage; they must accept the acceptable-use policy; internet access only.' },
  sensors: { ssid: 'Northwind-Sensors', who: 'Twenty legacy temperature sensors whose firmware supports only WPA2-Personal and doesn’t support protected management frames.' },
};

export function defaultWifiCfg() {
  const base = { security: 'wpa2psk', eap: 'peap', certValidation: false, pmf: 'optional', vlan: 'corp', isolation: false, captive: false, wps: true, hidden: false, macFilter: false, passphrase: 'Northwind2024!' };
  return { corp: { ...base }, guest: { ...base, security: 'open' }, sensors: { ...base } };
}

/** Requirement checks per network. */
export function checkNetwork(id, c) {
  const out = [];
  const add = (name, pass, detail) => out.push({ name, pass, detail });
  const pmf = effectivePmf(c);
  add('WPS disabled', !c.wps, c.wps ? 'WPS PIN mode can be brute-forced to recover the network key.' : 'WPS is off.');
  if (id === 'corp') {
    add('Each user/device authenticates individually (802.1X with RADIUS)', isEnterprise(c.security), isEnterprise(c.security) ? 'Enterprise mode: RADIUS authenticates every device and can revoke one without changing a shared key.' : 'A shared key means everyone has the same secret, and removing one person means re-keying everyone.');
    add('Strongest mode: WPA3-Enterprise', c.security === 'wpa3ent', c.security === 'wpa3ent' ? 'WPA3-Enterprise, with PMF required.' : 'Use WPA3-Enterprise rather than WPA2-Enterprise.');
    add('No passwords to phish: certificate-based EAP-TLS', isEnterprise(c.security) && c.eap === 'eaptls', c.eap === 'eaptls' ? 'MDM installs a device certificate; nothing to type or steal.' : 'Password-based EAP methods expose credentials to rogue access points and phishing.');
    add('Clients validate the RADIUS server certificate', isEnterprise(c.security) && c.certValidation, c.certValidation ? 'Clients only talk to your authentication server, defeating evil-twin access points.' : 'Without server validation, an evil twin can impersonate the network.');
    add('Placed on the corporate VLAN', c.vlan === 'corp', `Mapped to: ${VLANS[c.vlan]}.`);
  }
  if (id === 'guest') {
    add('Encrypted over the air without a shared password (Enhanced Open)', c.security === 'owe', c.security === 'owe' ? 'OWE gives every guest an individually encrypted session with no password.' : c.security === 'open' ? 'Open Wi-Fi sends guest traffic in clear text.' : 'A posted or shared password is something to manage and leak; OWE needs none.');
    add('Client isolation on', c.isolation, c.isolation ? 'Guests can’t reach each other’s devices.' : 'Guests can attack each other’s laptops and phones.');
    add('Guest VLAN with internet-only access', c.vlan === 'guest', `Mapped to: ${VLANS[c.vlan]}.`);
    add('Captive portal for acceptable-use terms', c.captive, c.captive ? 'Visitors accept the AUP before getting access.' : 'No acceptance of terms.');
  }
  if (id === 'sensors') {
    const legacyOk = c.security === 'wpa2psk';
    add('Legacy sensors can connect (WPA2-Personal only)', legacyOk && pmf !== 'required', !legacyOk ? `The firmware supports only WPA2-Personal; ${SECURITY[c.security]} locks the sensors out${c.security === 'wpa3transition' ? ' — and transition mode would also allow downgrade attacks' : ''}.` : pmf === 'required' ? 'The sensors don’t support PMF, so “required” prevents them associating.' : 'Sensors associate with WPA2-Personal.');
    add('Long, random passphrase (≥ 20 characters, mixed, no dictionary words)', passphraseStrong(c.passphrase), passphraseStrong(c.passphrase) ? 'Resists offline dictionary attacks against a captured handshake.' : 'A captured WPA2 handshake can be cracked offline if the passphrase is short or guessable.');
    add('Compensating control: isolated IoT VLAN', c.vlan === 'iot', `Mapped to: ${VLANS[c.vlan]}. Weaker devices belong on a segment that can’t reach corporate systems.`);
  }
  return out;
}

/** Attack simulation for one network: [{ attack, result: 'blocked'|'succeeds'|'n/a', detail }] */
export function attacks(id, c) {
  const pmf = effectivePmf(c);
  const r = [];
  const add = (attack, ok, detail, na = false) => r.push({ attack, result: na ? 'n/a' : ok ? 'blocked' : 'succeeds', detail });
  if (c.security === 'open') add('Eavesdropping on traffic', false, 'No encryption — anyone nearby can read unencrypted traffic.');
  else if (c.security === 'wep') add('Eavesdropping on traffic', false, 'WEP keys can be recovered in minutes.');
  else add('Eavesdropping on traffic', true, c.security === 'owe' ? 'OWE encrypts each client’s session.' : 'Traffic is encrypted with AES.');
  if (['wpa2psk', 'wpa3transition'].includes(c.security)) add('Offline dictionary attack on a captured handshake', passphraseStrong(c.passphrase), passphraseStrong(c.passphrase) ? 'Passphrase is too long and random to crack.' : 'A weak passphrase falls to a wordlist within hours.');
  else if (c.security === 'wpa3sae') add('Offline dictionary attack on a captured handshake', true, 'SAE’s handshake doesn’t expose material for offline guessing.');
  else add('Offline dictionary attack on a captured handshake', true, '', true);
  add('Deauthentication flood', pmf === 'required', pmf === 'required' ? 'Protected management frames reject forged deauth frames.' : 'Forged deauth frames kick clients off (and force reconnections an attacker can capture).');
  add('WPS PIN brute force', !c.wps, c.wps ? 'The 8-digit PIN is checked in two halves and can be brute-forced.' : 'WPS is disabled.');
  if (isEnterprise(c.security)) add('Evil twin harvesting credentials', c.certValidation && c.eap === 'eaptls' ? true : c.certValidation, c.certValidation ? (c.eap === 'eaptls' ? 'Mutual certificate authentication: no password to steal and the fake AP fails server validation.' : 'Server validation stops the fake AP — but users still have passwords that can be phished elsewhere.') : 'Clients accept any server certificate, so a fake AP collects credentials.');
  else if (c.security === 'owe' || c.security === 'open') add('Evil twin access point (residual risk)', false, 'Open and OWE networks don’t authenticate the access point, so a rogue AP with the same SSID can still lure clients. Detect it with wireless intrusion detection and site surveys.');
  else if (c.security === 'wpa3transition') add('Downgrade to WPA2', false, 'Transition mode accepts WPA2, so an attacker can force clients onto the weaker handshake.');
  if (id !== 'corp') add('Lateral movement to corporate systems', c.vlan !== 'corp' && (id !== 'guest' || c.isolation), c.vlan === 'corp' ? 'This network is bridged onto the corporate VLAN.' : id === 'guest' && !c.isolation ? 'Segmented from corporate, but guests can still attack each other.' : `Segmented on the ${VLANS[c.vlan]}.`);
  return r;
}

export function warnings(c) {
  const w = [];
  if (c.hidden) w.push('Hiding the SSID adds no real security: clients broadcast its name when probing, and tools reveal it immediately.');
  if (c.macFilter) w.push('MAC filtering is easy to bypass — attackers copy an allowed MAC address seen over the air.');
  return w;
}
