import { test } from 'node:test';
import assert from 'node:assert/strict';
import { memoryKV, dynamoKV, ConditionFailed } from '../server/kv.js';

test('conditional transaction deletes roll back together with failed record updates', async () => {
  const db = memoryKV();
  await db.put({ pk: 'business', sk: 'task', revision: 1, title: 'Keep this task' });
  await db.put({ pk: 'business', sk: 'pilot', revision: 2, completed: 0 });
  await assert.rejects(db.transact([
    { pk: 'business', sk: 'task', delete: true, cond: [{ exists: true }, { attr: 'revision', eq: 1 }] },
    { pk: 'business', sk: 'pilot', set: { revision: 3, completed: 1 }, cond: [{ attr: 'revision', eq: 1 }] },
  ]), err => err instanceof ConditionFailed && err.index === 1);
  assert.equal((await db.get('business', 'task')).title, 'Keep this task');
  assert.equal((await db.get('business', 'pilot')).revision, 2);
  await db.transact([
    { pk: 'business', sk: 'task', delete: true, cond: [{ exists: true }, { attr: 'revision', eq: 1 }] },
    { pk: 'business', sk: 'pilot', set: { revision: 3, completed: 1 }, cond: [{ attr: 'revision', eq: 2 }] },
  ]);
  assert.equal(await db.get('business', 'task'), null);
  assert.equal((await db.get('business', 'pilot')).completed, 1);
});

test('Dynamo transactions encode conditional deletes and updates in one command without network', async () => {
  const commands = [];
  const db = await dynamoKV('synthetic-table', { documentClient: { send: async command => { commands.push(command.input); return {}; } } });
  await db.transact([
    { pk: 'business', sk: 'task', delete: true, cond: [{ exists: true }, { attr: 'revision', eq: 1 }] },
    { pk: 'business', sk: 'pilot', set: { revision: 2 }, cond: [{ attr: 'revision', eq: 1 }] },
  ]);
  assert.equal(commands.length, 1);
  const [deletion, update] = commands[0].TransactItems;
  assert.deepEqual(deletion.Delete.Key, { pk: 'business', sk: 'task' });
  assert.equal(deletion.Delete.TableName, 'synthetic-table');
  assert.match(deletion.Delete.ConditionExpression, /attribute_exists/);
  assert.ok(Object.values(deletion.Delete.ExpressionAttributeValues).includes(1));
  assert.equal(deletion.Delete.UpdateExpression, undefined);
  assert.match(update.Update.UpdateExpression, /^SET /);
  assert.ok(update.Update.ConditionExpression);
  const failed = await dynamoKV('synthetic-table', { documentClient: { send: async () => {
    const error = new Error('Synthetic conflict'); error.name = 'TransactionCanceledException';
    error.CancellationReasons = [{ Code: 'None' }, { Code: 'ConditionalCheckFailed' }]; throw error;
  } } });
  await assert.rejects(failed.transact([{ pk: 'a', sk: 'b', delete: true }]), err => err instanceof ConditionFailed && err.index === 1);
});
