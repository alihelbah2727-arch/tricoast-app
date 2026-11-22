// Stub for npm:stripe. Any resource method call (stripe.a.b.c(...)) is recorded on
// Stripe.calls and resolves to { id: 'fake_<path>', ...args[0] }. Tests can set
// Stripe.responses['checkout.sessions.create'] = value | fn(args).
const calls = [];
const responses = {};
function resource(pathParts) {
  return new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      return resource([...pathParts, prop]);
    },
    apply(_t, _this, args) {
      const key = pathParts.join('.');
      calls.push({ method: key, args });
      const r = responses[key];
      const value = typeof r === 'function' ? r(...args) : r ?? { id: `fake_${key.replace(/\./g, '_')}`, ...(args[0] && typeof args[0] === 'object' ? args[0] : {}) };
      return Promise.resolve(value);
    },
  });
}
export default function Stripe(key, config) {
  if (!new.target) return new Stripe(key, config);
  return new Proxy({ key }, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      return resource([prop]);
    },
  });
}
Stripe.calls = calls;
Stripe.responses = responses;
