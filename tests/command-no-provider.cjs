const {appendFileSync} = require('node:fs');

function local(input) {
  try {
    const host = typeof input === 'string' || input instanceof URL ? new URL(input).hostname
      : input?.url ? new URL(input.url).hostname : input?.hostname ?? input?.host;
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(host);
  } catch { return false; }
}

function guard(original) {
  return function (input, ...args) {
    if (local(input)) return original.call(this, input, ...args);
    appendFileSync(process.env.SPOOL_PROVIDER_ATTEMPTS, 'attempt\n');
    throw Error('Provider transport forbidden during offline deploy');
  };
}

globalThis.fetch = guard(globalThis.fetch);
for (const module of [require('node:http'), require('node:https')]) {
  for (const method of ['request', 'get']) module[method] = guard(module[method]);
}
