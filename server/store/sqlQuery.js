// Compile Mongo-style entity queries (query.js semantics) to SQL over
// records.data (jsonb). compileWhere / compileSort return null when a query uses
// something not translated here; the Postgres store then loads the entity's rows
// and filters them with query.js, so results are identical either way.
//
// Translated: equality (incl. null = missing-or-null, array-field contains,
// array shorthand = any-of, object equality), $eq $ne $in $nin $gt $gte $lt $lte
// $exists, root $and $or $nor, dotted paths; sort on any path.
// Falls back: $regex/$options $all $size $not $elemMatch, RegExp values, unknown
// operators, range comparisons against non-number/non-string targets.
//
// Known (documented) differences from the JS reference, all on mixed-type data:
//   * range operators ($gt ...) never match object/nested-array values (JS
//     compares their String() form, e.g. "[object Object]");
//   * sorting a field holding both numbers and strings puts numbers first (JS
//     compares such pairs as strings).
//   * numbers are compared/printed with Postgres numeric formatting; JS String()
//     can differ for exotic values (1e21, 1.5e-7) when compared to a string.

class Params {
  constructor(start = []) { this.values = [...start]; }
  add(value) { this.values.push(value); return `$${this.values.length}`; }
  json(value) { return `${this.add(JSON.stringify(value === undefined ? null : value))}::jsonb`; }
}

const FALLBACK = Symbol('fallback');
const fail = () => { throw FALLBACK; };

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof RegExp) && !(v instanceof Date);
const isOperatorObject = (v) => {
  if (!isPlainObject(v)) return false;
  const keys = Object.keys(v);
  return keys.length > 0 && keys.every((k) => k.startsWith('$'));
};

// Values that cannot round-trip through JSON the way JS compares them.
function assertJsonSafe(v) {
  if (v === undefined || v === null) return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) fail(); return; }
  if (typeof v === 'string' || typeof v === 'boolean') return;
  if (v instanceof RegExp || v instanceof Date || typeof v === 'function' || typeof v === 'bigint') fail();
  if (Array.isArray(v)) { v.forEach(assertJsonSafe); return; }
  if (typeof v === 'object') { Object.values(v).forEach(assertJsonSafe); return; }
  fail();
}

function pathExpr(field, p) {
  if (!field.includes('.')) return `(data -> ${p.add(field)})`;
  return `(data #> ${p.add(field.split('.'))}::text[])`;
}

const isNullish = (v) => `(${v} IS NULL OR ${v} = 'null'::jsonb)`;
// Constant results still reference the path parameter, or the bind count is off.
const always = (v, value) => (value ? `(true OR ${v} IS NULL)` : `(false AND ${v} IS NULL)`);

// query.js eq(): null target = missing or null; array field contains a non-array
// target; otherwise deep equality (jsonb equality is deep and numeric-aware).
function eqExpr(v, target, p) {
  if (target === null || target === undefined) return isNullish(v);
  assertJsonSafe(target);
  const t = p.json(target);
  if (Array.isArray(target)) return `COALESCE(${v} = ${t}, false)`;
  return `(COALESCE(${v} = ${t}, false) OR (CASE WHEN jsonb_typeof(${v}) = 'array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(${v}) AS el(x) WHERE el.x = ${t}) ELSE false END))`;
}

// query.js compareAny(): some element (or the value itself) compares, numbers
// numerically when both sides are numbers, everything else as strings.
function rangeExpr(v, op, target, p) {
  if (target === null || target === undefined) return always(v, false);
  const sqlOp = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' }[op];
  let num = null;
  if (typeof target === 'number') {
    if (!Number.isFinite(target)) fail();
    num = p.add(String(target));
  } else if (typeof target !== 'string') {
    fail();
  }
  const str = p.add(String(target));
  const one = (e) => `(CASE jsonb_typeof(${e})
      WHEN 'number' THEN ${num ? `((${e})::numeric ${sqlOp} ${num}::numeric)` : `(((${e}) #>> '{}') COLLATE "C" ${sqlOp} ${str}::text)`}
      WHEN 'string' THEN (((${e}) #>> '{}') COLLATE "C" ${sqlOp} ${str}::text)
      WHEN 'boolean' THEN (((${e}) #>> '{}') COLLATE "C" ${sqlOp} ${str}::text)
      ELSE false END)`;
  return `(CASE WHEN jsonb_typeof(${v}) = 'array' THEN EXISTS (SELECT 1 FROM jsonb_array_elements(${v}) AS el(x) WHERE ${one('el.x')}) ELSE COALESCE(${one(v)}, false) END)`;
}

function operatorsExpr(v, ops, p) {
  const parts = [];
  for (const [op, arg] of Object.entries(ops)) {
    switch (op) {
      case '$eq': parts.push(eqExpr(v, arg, p)); break;
      case '$ne': parts.push(`NOT ${eqExpr(v, arg, p)}`); break;
      case '$in':
        if (!Array.isArray(arg)) fail();
        parts.push(arg.length ? `(${arg.map((t) => eqExpr(v, t, p)).join(' OR ')})` : always(v, false));
        break;
      case '$nin':
        if (!Array.isArray(arg)) fail();
        parts.push(arg.length ? `NOT (${arg.map((t) => eqExpr(v, t, p)).join(' OR ')})` : always(v, true));
        break;
      case '$gt': case '$gte': case '$lt': case '$lte':
        parts.push(rangeExpr(v, op, arg, p));
        break;
      case '$exists':
        parts.push(arg ? `(${v} IS NOT NULL)` : `(${v} IS NULL)`);
        break;
      default:
        fail(); // $regex $options $all $size $not $elemMatch, unknown operators
    }
  }
  return parts.length ? `(${parts.join(' AND ')})` : always(v, true);
}

// query.js matchCondition()
function conditionExpr(field, condition, p) {
  if (condition instanceof RegExp) fail();
  const v = pathExpr(field, p);
  if (isOperatorObject(condition)) return operatorsExpr(v, condition, p);
  if (Array.isArray(condition)) {
    assertJsonSafe(condition);
    // field is an array -> whole-array equality; otherwise any-of.
    const anyOf = condition.length
      ? condition.map((t) => (t === null || t === undefined ? isNullish(v) : `COALESCE(${v} = ${p.json(t)}, false)`)).join(' OR ')
      : 'false';
    return `(CASE WHEN jsonb_typeof(${v}) = 'array' THEN COALESCE(${v} = ${p.json(condition)}, false) ELSE (${anyOf}) END)`;
  }
  return eqExpr(v, condition, p);
}

function queryExpr(query, p) {
  if (!query || typeof query !== 'object') return 'true';
  const parts = [];
  for (const [key, condition] of Object.entries(query)) {
    if (key === '$and' || key === '$or' || key === '$nor') {
      if (!Array.isArray(condition)) fail();
      const subs = condition.map((q) => queryExpr(q, p));
      if (key === '$and') parts.push(subs.length ? `(${subs.join(' AND ')})` : 'true');
      if (key === '$or') parts.push(subs.length ? `(${subs.join(' OR ')})` : 'false');
      if (key === '$nor') parts.push(subs.length ? `NOT (${subs.join(' OR ')})` : 'true');
    } else if (key.startsWith('$')) {
      fail(); // query.js throws for unknown root operators; let it.
    } else {
      parts.push(conditionExpr(key, condition, p));
    }
  }
  return parts.length ? `(${parts.join(' AND ')})` : 'true';
}

/**
 * @returns {{ sql: string } | null}  WHERE fragment using `p`, or null to fall back.
 */
export function compileWhere(query, p) {
  const mark = p.values.length;
  try {
    return { sql: queryExpr(query, p) };
  } catch (err) {
    if (err !== FALLBACK) throw err;
    p.values.length = mark;
    return null;
  }
}

/** ORDER BY fragment matching query.js sortRecords (nulls lowest), insertion order tie-break. */
export function compileSort(sort, p) {
  const keys = String(sort || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => (
    s.startsWith('-') ? { field: s.slice(1), dir: -1 } : { field: s.replace(/^\+/, ''), dir: 1 }
  ));
  const parts = [];
  for (const { field, dir } of keys) {
    const v = pathExpr(field, p);
    const d = dir === 1 ? 'ASC' : 'DESC';
    parts.push(`${isNullish(v)} ${dir === 1 ? 'DESC' : 'ASC'}`);
    parts.push(`(CASE WHEN jsonb_typeof(${v}) = 'number' THEN (${v})::numeric END) ${d} NULLS LAST`);
    parts.push(`(CASE WHEN jsonb_typeof(${v}) <> 'number' THEN (${v}) #>> '{}' END) COLLATE "C" ${d} NULLS LAST`);
  }
  parts.push('seq ASC');
  return parts.join(', ');
}

export { Params };
