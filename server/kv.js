/* A tiny key-value layer with two backends:
   - DynamoDB (one table, keys pk + sk) when TABLE_NAME is set: used on AWS.
   - In memory otherwise: used for local runs and tests. Data is lost on restart.

   Operations: get, put, query (by pk, optional sk prefix), del, update (set / add / remove
   with conditions) and transact (several conditional updates, all or nothing).

   Conditions are a list of clauses, all of which must hold:
     { exists: true }               the item exists
     { attr, eq: value }            exact value (used for single-use links/revisions)
     { attr, gt: value }            value is greater (used for link expiry)
     { attr, missingOrLte: v }      attr is missing or <= v
     { attr, missingOrLt: v }       attr is missing or <  v
     { attr, ne: v }                attr is missing or != v
     { attr, ltAttr: other }        attr < other (both present)
   del optionally takes the same conditions; get optionally requests a consistent read. */

export class ConditionFailed extends Error {
  constructor(index = 0) { super('Condition failed'); this.index = index; }
}

/* ---------- in memory ---------- */
function holds(item, cond = []) {
  return cond.every(c => {
    if (c.exists) return !!item;
    const v = item?.[c.attr];
    if ('eq' in c) return v === c.eq;
    if ('gt' in c) return v !== undefined && v > c.gt;
    if ('missingOrLte' in c) return v === undefined || v <= c.missingOrLte;
    if ('missingOrLt' in c) return v === undefined || v < c.missingOrLt;
    if ('ne' in c) return v === undefined || v !== c.ne;
    if ('ltAttr' in c) return v !== undefined && item[c.ltAttr] !== undefined && v < item[c.ltAttr];
    throw new Error('Unknown condition');
  });
}
function apply(item, pk, sk, { set = {}, add = {}, remove = [] }) {
  const next = { ...(item || { pk, sk }) };
  for (const [k, v] of Object.entries(set)) if (v !== undefined) next[k] = v;
  for (const [k, v] of Object.entries(add)) next[k] = (next[k] || 0) + v;
  for (const k of remove) delete next[k];
  return next;
}

/* DynamoDB refuses a key that is empty or not a string; the laptop store does the same, so tests
   catch a lookup with a missing value (for example an onboarding begun with no invitation code). */
function key(pk, sk) {
  if (typeof pk !== 'string' || !pk || typeof sk !== 'string' || !sk) {
    throw Object.assign(new Error('ValidationException: The provided key element does not match the schema'), { name: 'ValidationException' });
  }
}

export function memoryKV() {
  const t = new Map();
  const part = pk => { if (!t.has(pk)) t.set(pk, new Map()); return t.get(pk); };
  const copy = x => (x ? structuredClone(x) : null);
  return {
    kind: 'memory',
    async get(pk, sk) { key(pk, sk); return copy(t.get(pk)?.get(sk)); },
    async put(item, { ifNotExists } = {}) {
      key(item.pk, item.sk);
      const p = part(item.pk);
      if (ifNotExists && p.has(item.sk)) throw new ConditionFailed();
      p.set(item.sk, copy(Object.fromEntries(Object.entries(item).filter(([, v]) => v !== undefined))));
    },
    async query(pk, { begins = '', desc = false, limit } = {}) {
      let items = [...(t.get(pk)?.values() || [])].filter(i => i.sk.startsWith(begins)).sort((a, b) => (a.sk < b.sk ? -1 : a.sk > b.sk ? 1 : 0));
      if (desc) items.reverse();
      if (limit) items = items.slice(0, limit);
      return items.map(copy);
    },
    async del(pk, sk, cond = []) {
      if (!holds(t.get(pk)?.get(sk), cond)) throw new ConditionFailed();
      t.get(pk)?.delete(sk);
    },
    async update(pk, sk, ops, cond) {
      const cur = t.get(pk)?.get(sk);
      if (!holds(cur, cond)) throw new ConditionFailed();
      const next = apply(cur, pk, sk, ops);
      part(pk).set(sk, next);
      return copy(next);
    },
    async transact(list) {
      list.forEach((u, i) => { if (!holds(t.get(u.pk)?.get(u.sk), u.cond)) throw new ConditionFailed(i); });
      for (const u of list) {
        if (u.delete) t.get(u.pk)?.delete(u.sk);
        else part(u.pk).set(u.sk, apply(t.get(u.pk)?.get(u.sk), u.pk, u.sk, u));
      }
    },
  };
}

/* ---------- DynamoDB ---------- */
export async function dynamoKV(table, { documentClient } = {}) {
  const { DynamoDBClient } = await import('@aws-sdk/client-dynamodb');
  const D = await import('@aws-sdk/lib-dynamodb');
  const doc = documentClient || D.DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });

  function expr({ set = {}, add = {}, remove = [] } = {}, cond = []) {
    const names = {}, values = {};
    let n = 0;
    const nm = k => { const p = `#n${n++}`; names[p] = k; return p; };
    const vl = v => { const p = `:v${n++}`; values[p] = v; return p; };
    const sets = Object.entries(set).filter(([, v]) => v !== undefined).map(([k, v]) => `${nm(k)} = ${vl(v)}`);
    const adds = Object.entries(add).map(([k, v]) => `${nm(k)} ${vl(v)}`);
    const rems = remove.map(nm);
    const update = [sets.length && `SET ${sets.join(', ')}`, adds.length && `ADD ${adds.join(', ')}`, rems.length && `REMOVE ${rems.join(', ')}`].filter(Boolean).join(' ');
    const condition = cond.map(c => {
      if (c.exists) return `attribute_exists(${nm('pk')})`;
      const a = nm(c.attr);
      if ('eq' in c) return `${a} = ${vl(c.eq)}`;
      if ('gt' in c) return `${a} > ${vl(c.gt)}`;
      if ('missingOrLte' in c) return `(attribute_not_exists(${a}) OR ${a} <= ${vl(c.missingOrLte)})`;
      if ('missingOrLt' in c) return `(attribute_not_exists(${a}) OR ${a} < ${vl(c.missingOrLt)})`;
      if ('ne' in c) return `(attribute_not_exists(${a}) OR ${a} <> ${vl(c.ne)})`;
      if ('ltAttr' in c) return `${a} < ${nm(c.ltAttr)}`;
      throw new Error('Unknown condition');
    }).join(' AND ');
    return {
      ...(update && { UpdateExpression: update }),
      ...(condition && { ConditionExpression: condition }),
      ...(Object.keys(names).length && { ExpressionAttributeNames: names }),
      ...(Object.keys(values).length && { ExpressionAttributeValues: values }),
    };
  }

  return {
    kind: 'dynamodb',
    async get(pk, sk, { consistent = false } = {}) { return (await doc.send(new D.GetCommand({ TableName: table, Key: { pk, sk }, ConsistentRead: consistent }))).Item || null; },
    async put(item, { ifNotExists } = {}) {
      try {
        await doc.send(new D.PutCommand({ TableName: table, Item: item, ...(ifNotExists && { ConditionExpression: 'attribute_not_exists(pk)' }) }));
      } catch (e) { if (e.name === 'ConditionalCheckFailedException') throw new ConditionFailed(); throw e; }
    },
    async query(pk, { begins = '', desc = false, limit, consistent = false } = {}) {
      const out = [];
      let start;
      do {
        const r = await doc.send(new D.QueryCommand({
          TableName: table,
          KeyConditionExpression: begins ? 'pk = :pk AND begins_with(sk, :b)' : 'pk = :pk',
          ExpressionAttributeValues: { ':pk': pk, ...(begins && { ':b': begins }) },
          ScanIndexForward: !desc,
          ConsistentRead: consistent,
          ...(limit && { Limit: limit - out.length }),
          ExclusiveStartKey: start,
        }));
        out.push(...r.Items);
        start = r.LastEvaluatedKey;
      } while (start && (!limit || out.length < limit));
      return out;
    },
    async del(pk, sk, cond = []) {
      try { await doc.send(new D.DeleteCommand({ TableName: table, Key: { pk, sk }, ...(cond.length && expr({}, cond)) })); }
      catch (e) { if (e.name === 'ConditionalCheckFailedException') throw new ConditionFailed(); throw e; }
    },
    async update(pk, sk, ops, cond) {
      try {
        return (await doc.send(new D.UpdateCommand({ TableName: table, Key: { pk, sk }, ReturnValues: 'ALL_NEW', ...expr(ops, cond) }))).Attributes;
      } catch (e) { if (e.name === 'ConditionalCheckFailedException') throw new ConditionFailed(); throw e; }
    },
    async transact(list) {
      try {
        await doc.send(new D.TransactWriteCommand({ TransactItems: list.map(u => u.delete
          ? { Delete: { TableName: table, Key: { pk: u.pk, sk: u.sk }, ...expr({}, u.cond) } }
          : { Update: { TableName: table, Key: { pk: u.pk, sk: u.sk }, ...expr(u, u.cond) } }) }));
      } catch (e) {
        if (e.name === 'TransactionCanceledException') {
          const i = (e.CancellationReasons || []).findIndex(r => r.Code === 'ConditionalCheckFailed');
          if (i >= 0) throw new ConditionFailed(i);
          // Two saves on the same item at the same moment: neither is wrong, so it is read and tried again (index -1).
          if ((e.CancellationReasons || []).some(r => r.Code === 'TransactionConflict')) throw new ConditionFailed(-1);
        }
        throw e;
      }
    },
  };
}
