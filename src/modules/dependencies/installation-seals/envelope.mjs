// The legacy AES-GCM envelope is base64(iv).base64(ciphertext), with the
// physical row ID as AAD. The third field selects the key on new writes.
import { installationKeyId } from '../sealing.mjs';

const utf8 = new TextEncoder();
const invalid = () => new Error('installation-seal-unavailable');
export const sealDomain = domain => typeof domain === 'string' && /^[a-z][a-z0-9-]{0,62}$/.test(domain);
const base64 = bytes => btoa(Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join(''));
const decode = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

async function key(secret, domain) {
 if (!sealDomain(domain) || typeof secret !== 'string' || !/^[a-f0-9]{64}$/.test(secret)) throw invalid();
 const raw = await crypto.subtle.digest('SHA-256', utf8.encode(domain + ':' + secret));
 return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt','decrypt']);
}

async function sealBytes(secret, domain, id, bytes) {
 const iv = crypto.getRandomValues(new Uint8Array(12));
 const encrypted = await crypto.subtle.encrypt({name:'AES-GCM', iv, additionalData:utf8.encode(id)}, await key(secret, domain), bytes);
 return [base64(iv), base64(encrypted), await installationKeyId(secret)].join('.');
}

async function openBytes(secrets, domain, id, envelope) {
 const fields = envelope.split('.');
 if (![2,3].includes(fields.length) || !fields[0] || !fields[1]) throw invalid();
 const iv = decode(fields[0]), ciphertext = decode(fields[1]);
 if (iv.length !== 12 || ciphertext.length < 16) throw invalid();
 for (const secret of secrets) {
  const kid = await installationKeyId(secret);
  if (fields.length === 3 && fields[2] !== kid) continue;
  try {
   const bytes = await crypto.subtle.decrypt({name:'AES-GCM', iv, additionalData:utf8.encode(id)}, await key(secret, domain), ciphertext);
   return { bytes, current: secret === secrets[0] && fields[2] === kid };
  } catch { /* Untagged legacy values must authenticate under a supplied key. */ }
 }
 throw invalid();
}

export function sealInstallationValue(config, domain, id, value) {
 return sealBytes(config.INSTALLATION_KEY, domain, id, utf8.encode(value));
}
export async function openInstallationValue(config, domain, id, envelope) {
 const secrets = [config.INSTALLATION_KEY];
 if (config.INSTALLATION_KEY_PREVIOUS) secrets.push(config.INSTALLATION_KEY_PREVIOUS);
 return new TextDecoder('utf-8', {fatal:true}).decode((await openBytes(secrets, domain, id, envelope)).bytes);
}
export async function resealedValue(secrets, domain, id, envelope) {
 const value = await openBytes(secrets, domain, id, envelope);
 return value.current ? envelope : sealBytes(secrets[0], domain, id, value.bytes);
}
export async function verifyInstallationValue(secret, domain, id, envelope) {
 if (!(await openBytes([secret], domain, id, envelope)).current) throw invalid();
}
