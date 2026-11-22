// Mongo-style query / sort / update semantics used by Base44 entity calls.
//
// Kept separate from the store so every store implementation (the in-memory one
// now, a Postgres one later) shares a single definition of what a filter means.
// A SQL store can use `matchesQuery` as its reference implementation in tests
// (run the same query both ways and compare) while compiling queries to SQL.
//
// Supported (everything the functions under base44/ use, plus the obvious
// neighbours): equality, `null` (matches missing or null), array shorthand
// (`{status: ['A','B']}` = $in), array-field containment (`{ids: 'x'}` matches a
// record whose `ids` array contains 'x'), dotted paths, $eq $ne $in $nin $gt $gte
// $lt $lte $exists $regex/$options $all $size $not $elemMatch, root $and $or $nor.

const OPS = new Set(['$eq', '$ne', '$in', '$nin', '$gt', '$gte', '$lt', '$lte', '$exists', '$regex', '$options', '$all', '$size', '$not', '$elemMatch']);

export function getPath(record, path) {
  if (record == null) return undefined;
  if (!path.includes('.')) return record[path];
  let cur = record;
  for (const part of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[part];
  }
  return cur;
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a == b; // null == undefined
  if (typeof a !== typeof b) return false;
  if (Array.isArray(a)) {
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => deepEqual(a[k], b[k]));
  }
  return false;
}

function isOperatorObject(v) {
  if (v == null || typeof v !== 'object' || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  return keys.length > 0 && keys.every((k) => k.startsWith('$'));
}

// Scalar equality, with Mongo's "array field contains value" rule.
function eq(fieldValue, target) {
  if (target === null || target === undefined) return fieldValue === null || fieldValue === undefined;
  if (Array.isArray(fieldValue) && !Array.isArray(target)) return fieldValue.some((v) => deepEqual(v, target));
  return deepEqual(fieldValue, target);
}

function cmp(a, b) {
  if (a == null || b == null) return NaN;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  // ISO dates and other strings compare lexically, matching how Base44 stores them.
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

function compareAny(fieldValue, target, test) {
  const values = Array.isArray(fieldValue) ? fieldValue : [fieldValue];
  return values.some((v) => {
    const c = cmp(v, target);
    return !Number.isNaN(c) && test(c);
  });
}

function matchOperators(fieldValue, ops) {
  for (const [op, arg] of Object.entries(ops)) {
    if (!OPS.has(op)) throw new Error(`fakeBase44 query: unsupported operator ${op}`);
    switch (op) {
      case '$eq': if (!eq(fieldValue, arg)) return false; break;
      case '$ne': if (eq(fieldValue, arg)) return false; break;
      case '$in':
        if (!Array.isArray(arg)) throw new Error('fakeBase44 query: $in needs an array');
        if (!arg.some((t) => eq(fieldValue, t))) return false;
        break;
      case '$nin':
        if (!Array.isArray(arg)) throw new Error('fakeBase44 query: $nin needs an array');
        if (arg.some((t) => eq(fieldValue, t))) return false;
        break;
      case '$gt': if (!compareAny(fieldValue, arg, (c) => c > 0)) return false; break;
      case '$gte': if (!compareAny(fieldValue, arg, (c) => c >= 0)) return false; break;
      case '$lt': if (!compareAny(fieldValue, arg, (c) => c < 0)) return false; break;
      case '$lte': if (!compareAny(fieldValue, arg, (c) => c <= 0)) return false; break;
      case '$exists': {
        const exists = fieldValue !== undefined;
        if (Boolean(arg) !== exists) return false;
        break;
      }
      case '$regex': {
        const re = arg instanceof RegExp ? arg : new RegExp(arg, ops.$options || '');
        const values = Array.isArray(fieldValue) ? fieldValue : [fieldValue];
        if (!values.some((v) => typeof v === 'string' && re.test(v))) return false;
        break;
      }
      case '$options': break;
      case '$all':
        if (!Array.isArray(fieldValue) || !arg.every((t) => fieldValue.some((v) => deepEqual(v, t)))) return false;
        break;
      case '$size':
        if (!Array.isArray(fieldValue) || fieldValue.length !== arg) return false;
        break;
      case '$not':
        if (matchCondition(fieldValue, arg)) return false;
        break;
      case '$elemMatch':
        if (!Array.isArray(fieldValue) || !fieldValue.some((el) => (
          isOperatorObject(arg) ? matchOperators(el, arg) : matchesQuery(el, arg)
        ))) return false;
        break;
      default: break;
    }
  }
  return true;
}

function matchCondition(fieldValue, condition) {
  if (condition instanceof RegExp) return matchOperators(fieldValue, { $regex: condition });
  if (isOperatorObject(condition)) return matchOperators(fieldValue, condition);
  // Array shorthand: `{ status: ['A', 'B'] }` means "any of these" (SDK docs).
  if (Array.isArray(condition) && !Array.isArray(fieldValue)) return condition.some((t) => eq(fieldValue, t));
  return eq(fieldValue, condition);
}

export function matchesQuery(record, query) {
  if (!query || typeof query !== 'object') return true;
  for (const [key, condition] of Object.entries(query)) {
    if (key === '$and') {
      if (!condition.every((q) => matchesQuery(record, q))) return false;
    } else if (key === '$or') {
      if (!condition.some((q) => matchesQuery(record, q))) return false;
    } else if (key === '$nor') {
      if (condition.some((q) => matchesQuery(record, q))) return false;
    } else if (key.startsWith('$')) {
      throw new Error(`fakeBase44 query: unsupported root operator ${key}`);
    } else if (!matchCondition(getPath(record, key), condition)) {
      return false;
    }
  }
  return true;
}

// Sort spec: 'field', '-field', or comma-separated 'a,-b'. Missing values sort
// first ascending (Mongo puts null/missing lowest).
export function parseSort(sort) {
  if (!sort) return [];
  return String(sort).split(',').map((s) => s.trim()).filter(Boolean).map((s) => (
    s.startsWith('-') ? { field: s.slice(1), dir: -1 } : { field: s.replace(/^\+/, ''), dir: 1 }
  ));
}

export function sortRecords(records, sort) {
  const keys = parseSort(sort);
  if (!keys.length) return records;
  return [...records].sort((a, b) => {
    for (const { field, dir } of keys) {
      const va = getPath(a, field);
      const vb = getPath(b, field);
      if (va == null && vb == null) continue;
      if (va == null) return -1 * dir;
      if (vb == null) return 1 * dir;
      const c = cmp(va, vb);
      if (c !== 0) return c * dir;
    }
    return 0;
  });
}

export function project(record, fields) {
  if (!fields) return record;
  const list = Array.isArray(fields) ? fields : String(fields).split(',').map((f) => f.trim());
  const out = { id: record.id };
  for (const f of list) if (f in record) out[f] = record[f];
  return out;
}

// Mongo update operators, as accepted by entities.X.updateMany(query, data).
export function applyUpdate(record, update) {
  const next = { ...record };
  const keys = Object.keys(update || {});
  if (!keys.every((k) => k.startsWith('$'))) {
    throw new Error('fakeBase44 updateMany: data must use update operators ($set, $inc, ...)');
  }
  for (const [op, fields] of Object.entries(update)) {
    for (const [field, value] of Object.entries(fields)) {
      switch (op) {
        case '$set': next[field] = value; break;
        case '$unset': delete next[field]; break;
        case '$inc': next[field] = (Number(next[field]) || 0) + value; break;
        case '$mul': next[field] = (Number(next[field]) || 0) * value; break;
        case '$min': if (next[field] == null || cmp(value, next[field]) < 0) next[field] = value; break;
        case '$max': if (next[field] == null || cmp(value, next[field]) > 0) next[field] = value; break;
        case '$currentDate': next[field] = new Date().toISOString(); break;
        case '$rename': next[value] = next[field]; delete next[field]; break;
        case '$push': next[field] = [...(next[field] || []), ...(value?.$each || [value])]; break;
        case '$addToSet': {
          const arr = [...(next[field] || [])];
          for (const v of value?.$each || [value]) if (!arr.some((x) => deepEqual(x, v))) arr.push(v);
          next[field] = arr;
          break;
        }
        case '$pull': next[field] = (next[field] || []).filter((x) => !matchCondition(x, value)); break;
        default: throw new Error(`fakeBase44 updateMany: unsupported operator ${op}`);
      }
    }
  }
  return next;
}
