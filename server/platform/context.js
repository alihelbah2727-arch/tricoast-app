// The "current test context": which fake Base44 env the stubbed SDK, the Deno
// shim and the base44:runtime stub talk to. Stored on globalThis (not in module
// state) because loadFunction resets the module registry, which re-instantiates
// sdkStub / base44RuntimeStub; globalThis survives that.

const KEY = Symbol.for('tricoast.fakeBase44.current');
const ORIGINALS = Symbol.for('tricoast.fakeBase44.originals');

export function currentEnv() {
  const env = globalThis[KEY];
  if (!env) {
    throw new Error('fakeBase44: no active env. Create one with createFakeBase44() and pass it to loadFunction() (or call activate(env)).');
  }
  return env;
}

export function hasActiveEnv() {
  return Boolean(globalThis[KEY]);
}

/** Make `env` the active one: installs the Deno shim and the network guard. */
export function activate(env) {
  if (!globalThis[ORIGINALS]) {
    globalThis[ORIGINALS] = { fetch: globalThis.fetch, Deno: globalThis.Deno, hadDeno: 'Deno' in globalThis };
  }
  globalThis[KEY] = env;
  globalThis.fetch = env.fetch;
  globalThis.Deno = createDenoShim();
  return env;
}

/** Restore the real fetch / Deno globals. */
export function deactivate() {
  const o = globalThis[ORIGINALS];
  if (o) {
    globalThis.fetch = o.fetch;
    if (o.hadDeno) globalThis.Deno = o.Deno;
    else delete globalThis.Deno;
    delete globalThis[ORIGINALS];
  }
  delete globalThis[KEY];
}

// ---- Deno shim -------------------------------------------------------------
const SERVE = Symbol.for('tricoast.fakeBase44.serve');

export function takeServedHandler() {
  const h = globalThis[SERVE] || null;
  globalThis[SERVE] = null;
  return h;
}
export function clearServedHandler() {
  globalThis[SERVE] = null;
}

function createDenoShim() {
  const envApi = {
    get: (k) => {
      const e = currentEnv();
      if (Object.prototype.hasOwnProperty.call(e.envVars, k)) return e.envVars[k];
      if (Object.prototype.hasOwnProperty.call(e.secrets, k)) return e.secrets[k];
      return undefined;
    },
    set: (k, v) => { currentEnv().envVars[k] = String(v); },
    has: (k) => envApi.get(k) !== undefined,
    delete: (k) => { delete currentEnv().envVars[k]; delete currentEnv().secrets[k]; },
    toObject: () => ({ ...currentEnv().secrets, ...currentEnv().envVars }),
  };
  return {
    // Deno.serve(handler) | Deno.serve(options, handler) | Deno.serve({ handler, ... })
    serve(a, b) {
      const handler = typeof a === 'function' ? a : typeof b === 'function' ? b : a?.handler;
      if (typeof handler !== 'function') throw new Error('fakeBase44 Deno.serve: no handler');
      globalThis[SERVE] = handler;
      return { finished: Promise.resolve(), shutdown: async () => {}, ref() {}, unref() {}, addr: { hostname: 'localhost', port: 0 } };
    },
    env: envApi,
    // Deno-ish helpers functions occasionally reach for.
    cwd: () => process.cwd(),
    build: { os: 'linux' },
    version: { deno: 'fake' },
    exit: (code) => { throw new Error(`fakeBase44: Deno.exit(${code}) called`); },
  };
}
