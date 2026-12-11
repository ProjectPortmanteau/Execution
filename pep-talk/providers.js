// pep-talk/providers.js
// The model behind a PEP Talk is pluggable. A provider is any object with
//   name: string
//   generate({ system, messages }) -> Promise<string>
// which is the same shape Boolean's runtime uses (boolean/runtime/models.js),
// so one adapter serves both.
//
// Which provider runs is set by env, PEP_TALK_PROVIDER. No provider is chosen
// here by default: with nothing configured, PEP Talk reports "no_provider"
// and surfaces nothing, rather than guessing. Adapters are registered by name.

'use strict';

const registry = new Map();

/**
 * Register a provider factory under a name. The factory gets the env object
 * and returns a provider. Registering the same name twice replaces it.
 */
const registerProvider = (name, factory) => {
  if (typeof name !== 'string' || !name) throw new TypeError('provider name must be a non-empty string');
  if (typeof factory !== 'function') throw new TypeError(`provider "${name}" needs a factory function`);
  registry.set(name, factory);
};

const listProviders = () => [...registry.keys()];

const assertProvider = (provider, label) => {
  if (!provider || typeof provider.generate !== 'function') {
    throw new TypeError(`${label} must expose generate({ system, messages })`);
  }
  return provider;
};

/**
 * Build the provider named by env.PEP_TALK_PROVIDER. Returns null when the
 * variable is unset, empty or "none", so callers can degrade cleanly.
 * Throws on a name nobody registered, so a typo in config fails loudly.
 */
const createProvider = (env = process.env) => {
  const name = String(env.PEP_TALK_PROVIDER || '').trim();
  if (!name || name === 'none') return null;
  const factory = registry.get(name);
  if (!factory) {
    const known = listProviders();
    throw new Error(`PEP_TALK_PROVIDER="${name}" is not registered. Known: ${known.length ? known.join(', ') : '(none)'}`);
  }
  return assertProvider(factory(env), `provider "${name}"`);
};

module.exports = { registerProvider, listProviders, createProvider, assertProvider };
