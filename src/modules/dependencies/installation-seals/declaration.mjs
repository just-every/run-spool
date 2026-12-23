import { sealDomain } from './envelope.mjs';

const identifier = value => typeof value === 'string' && /^[a-z][a-z0-9_]{0,62}$/.test(value);
export function installationSeals(stores = []) {
 if (!Array.isArray(stores)) throw new Error('invalid-installation-seals');
 const columns = new Set(), domains = new Set();
 for (const store of stores) {
  if (!store || Object.keys(store).sort().join() !== 'column,domain,id,table' ||
      ![store.table, store.id, store.column].every(identifier) || store.id === store.column ||
      /^(?:sqlite_|_cf_|rer_)/.test(store.table) || !sealDomain(store.domain) ||
      columns.has(store.table + '.' + store.column) || domains.has(store.domain)) throw new Error('invalid-installation-seals');
  columns.add(store.table + '.' + store.column);
  domains.add(store.domain);
 }
 return stores;
}

// Fields are validated identifiers. Include the row identity and crypto domain
// so a changed declaration with the same number of stores cannot retire a key.
export function sealInventory(stores) {
 return installationSeals(stores).map(s => [s.table,s.column,s.id,s.domain].join(':')).sort();
}
