import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendar } from '../src/calendar.js';
import { collectOperations, applyOperations } from '../src/craft/apply.js';
import { summarizeOperations } from '../src/craft/plan.js';

const calendar = parseCalendar(JSON.stringify([
  { date: '2027-01-01', it: 'Salmi 1–2', en: 'Psalms 1–2' }
]));

const messages = {
  sunday: {
    it: 'Tempo di adorare!',
    en: 'Time to Worship!'
  },
  missing: {
    it: 'Nessuna lettura prevista per oggi.',
    en: 'No reading scheduled for today.'
  }
};

const labels = { it: 'Oggi', en: 'Today' };

function page(id, markdown, content = []) {
  return { id, type: 'page', markdown, content };
}

function text(id, markdown) {
  return { id, type: 'text', markdown };
}

function buildTree({ existing = [] } = {}) {
  return page('root', '<page>Root</page>', [
    page('card', '<page>January</page>', existing)
  ]);
}

function documentFor(root) {
  return {
    id: 'doc-1',
    title: 'Test document',
    language: 'it',
    root,
    calendar,
    date: '2027-01-01',
    messages,
    labels
  };
}

function fakeClient() {
  const calls = { createBlock: [], updateBlock: [], deleteBlocks: [] };

  return {
    calls,
    async createBlock({ pageId, markdown, textAlignment }) {
      calls.createBlock.push({ pageId, markdown, textAlignment });
      return { items: [{ id: `new-${calls.createBlock.length}` }] };
    },
    async updateBlock({ id, markdown, textAlignment }) {
      calls.updateBlock.push({ id, markdown, textAlignment });
      return { items: [{ id, markdown }] };
    },
    async deleteBlocks({ blockIds }) {
      calls.deleteBlocks.push(blockIds);
      return { items: blockIds.map((id) => ({ id })) };
    }
  };
}

test('applyOperations inserts missing headers on every page', async () => {
  const client = fakeClient();
  const operations = collectOperations([documentFor(buildTree())]);
  assert.equal(summarizeOperations(operations).insert, 2);

  const result = await applyOperations(client, operations, { concurrency: 1 });

  assert.equal(result.failed.length, 0);
  assert.equal(result.applied.length, 2);
  assert.equal(client.calls.createBlock.length, 2);
  assert.equal(client.calls.updateBlock.length, 0);
  assert.ok(client.calls.createBlock.every((call) => call.textAlignment === 'center'));
});

test('applyOperations updates an existing header instead of inserting', async () => {
  const client = fakeClient();
  const tree = buildTree({
    existing: [text('old', '**Oggi, 1 gennaio 2027**\nOld reading')]
  });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).update, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 1);
  assert.equal(client.calls.updateBlock[0].id, 'old');
  assert.match(client.calls.updateBlock[0].markdown, /\*\*Oggi, 1 gennaio 2027\*\*/);
  assert.equal(client.calls.updateBlock[0].textAlignment, 'center');
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations skips pages whose header is already correct', async () => {
  const client = fakeClient();
  const desired = '<callout><highlight color="gradient-yellow">**Oggi, 1 gennaio 2027**</highlight>\n<highlight color="gradient-yellow">Salmi 1–2</highlight></callout>';
  const tree = buildTree({ existing: [text('correct', desired)] });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).skip, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations skips matching callout blocks', async () => {
  const desired = '<callout><highlight color="gradient-yellow">**Oggi, 20 dicembre 2026**</highlight>\n<highlight color="gradient-yellow">Tempo di adorare!</highlight></callout>';
  const tree = buildTree({
    existing: [text('correct', desired)]
  });
  const document = {
    id: 'doc-1',
    title: 'Test document',
    language: 'it',
    root: tree,
    calendar,
    date: '2026-12-20',
    messages,
    labels
  };
  const operations = collectOperations([document]);

  assert.equal(summarizeOperations(operations).skip, 1);
});

test('applyOperations skips pages that differ only by surrounding whitespace', async () => {
  const client = fakeClient();
  const desired = '<callout><highlight color="gradient-yellow">**Oggi, 1 gennaio 2027**</highlight>\n<highlight color="gradient-yellow">Salmi 1–2</highlight></callout>';
  const tree = buildTree({ existing: [text('correct', `  ${desired}\n\n`)] });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).skip, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations keeps one matching block and deletes duplicates', async () => {
  const client = fakeClient();
  const tree = buildTree({
    existing: [
      text('old', '**Oggi, 20 dicembre 2026**\nOld message'),
      text('duplicate', '**Oggi, 20 dicembre 2026**\nDuplicate message')
    ]
  });
  const calendar = parseCalendar(JSON.stringify([
    { date: '2026-12-20', it: 'Reading', en: 'Reading' }
  ]));
  const document = {
    id: 'doc-1',
    title: 'Test document',
    language: 'it',
    root: tree,
    calendar,
    date: '2026-12-20',
    messages: {
      sunday: { it: 'Tempo di adorare!', en: 'Time to Worship!' },
      missing: { it: 'Nessuna lettura prevista per oggi.', en: 'No reading scheduled for today.' }
    },
    labels
  };
  const operations = collectOperations([document]);
  const deduplicate = operations.find((operation) => operation.action === 'deduplicate');

  assert.ok(deduplicate);
  const result = await applyOperations(client, [deduplicate]);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock[0].id, 'old');
  assert.match(client.calls.updateBlock[0].markdown, /^<callout>/);
  assert.deepEqual(client.calls.deleteBlocks, [['duplicate']]);
});

test('applyOperations removes legacy plain worship duplicates', async () => {
  const client = fakeClient();
  const desired = '<callout><highlight color="gradient-yellow">**Today, December 20, 2026**</highlight>\n<highlight color="gradient-yellow">Time to Worship!</highlight></callout>';
  const tree = buildTree({
    existing: [
      text('callout', desired),
      text('legacy', 'Now is the time to worship!')
    ]
  });
  const document = {
    id: 'doc-1',
    title: 'Test document',
    language: 'en',
    root: tree,
    calendar,
    date: '2026-12-20',
    messages,
    labels
  };
  const operations = collectOperations([document]);
  const cleanup = operations.find((operation) => operation.action === 'cleanup');

  assert.ok(cleanup);
  const result = await applyOperations(client, [cleanup]);

  assert.equal(result.failed.length, 0);
  assert.deepEqual(client.calls.deleteBlocks, [['legacy']]);
});

test('applyOperations dry run plans without writing', async () => {
  const client = fakeClient();
  const operations = collectOperations([documentFor(buildTree())]);
  const result = await applyOperations(client, operations, { dryRun: true });

  assert.equal(result.applied.length, 0);
  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.createBlock.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
});

test('applyOperations reports failed writes', async () => {
  const client = fakeClient();
  client.updateBlock = async () => {
    throw new Error('boom');
  };

  const tree = buildTree({
    existing: [text('old', '**Oggi, 1 gennaio 2027**\nOld reading')]
  });
  const operations = collectOperations([documentFor(tree)]);
  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 1);
  assert.match(result.failed[0].error.message, /boom/);
});
