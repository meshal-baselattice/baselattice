/* Rodo opt-out deletes a registry row inside a transaction. Check the actual
   DynamoDB command shape without using an AWS account or making a network call. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dynamoKV } from '../server/kv.js';

async function recordingDb() {
  const commands = [];
  const db = await dynamoKV('rodo-synthetic-table', { documentClient: { send: async command => { commands.push(command.input); return { Attributes: { revision: 2 } }; } } });
  return { db, commands };
}

test('unconditional transaction deletion omits empty DynamoDB expression maps', async () => {
  const { db, commands } = await recordingDb();
  await db.transact([
    { pk: 'S#business-a', sk: 'W#PROFILE', set: { rodoWatchEnabled: false } },
    { pk: 'RODO_WATCH', sk: 'business-a', delete: true },
    { pk: 'SESSION', sk: 'business-a', set: { id: 'business-a' }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] },
  ]);
  const deletion = commands[0].TransactItems[1].Delete;
  assert.deepEqual(deletion, { TableName: 'rodo-synthetic-table', Key: { pk: 'RODO_WATCH', sk: 'business-a' } });
  assert.ok(commands[0].TransactItems[0].Update.UpdateExpression);
  assert.ok(commands[0].TransactItems[2].Update.ConditionExpression);
});

test('conditional transaction deletion preserves names and values needed by its condition', async () => {
  const { db, commands } = await recordingDb();
  await db.transact([{ pk: 'S#business-a', sk: 'A#JOB_LOCK', delete: true, cond: [{ exists: true }, { attr: 'job_id', eq: 'job-a' }] }]);
  const deletion = commands[0].TransactItems[0].Delete;
  assert.match(deletion.ConditionExpression, /attribute_exists/);
  assert.deepEqual(new Set(Object.values(deletion.ExpressionAttributeNames)), new Set(['pk', 'job_id']));
  assert.deepEqual(Object.values(deletion.ExpressionAttributeValues), ['job-a']);
  assert.ok(!Object.hasOwn(deletion, 'UpdateExpression'));
});

test('existence-only deletes keep their names but omit an unused value map', async () => {
  const { db, commands } = await recordingDb();
  await db.transact([{ pk: 'S#business-a', sk: 'A#JOB_LOCK', delete: true, cond: [{ exists: true }] }]);
  const deletion = commands[0].TransactItems[0].Delete;
  assert.deepEqual(Object.values(deletion.ExpressionAttributeNames), ['pk']);
  assert.ok(!Object.hasOwn(deletion, 'ExpressionAttributeValues'));
});

test('ordinary conditional updates retain set, add and remove expressions', async () => {
  const { db, commands } = await recordingDb();
  const updated = await db.update('S#business-a', 'A#CREDITS', { set: { revision: 2 }, add: { left: 1 }, remove: ['requested_at'] }, [{ exists: true }, { attr: 'revision', eq: 1 }]);
  assert.equal(updated.revision, 2);
  const command = commands[0];
  assert.match(command.UpdateExpression, /SET .* ADD .* REMOVE /);
  assert.match(command.ConditionExpression, /attribute_exists/);
  assert.deepEqual(new Set(Object.values(command.ExpressionAttributeNames)), new Set(['revision', 'left', 'requested_at', 'pk']));
  assert.deepEqual(Object.values(command.ExpressionAttributeValues), [2, 1, 1]);
  assert.equal(command.ReturnValues, 'ALL_NEW');
});
