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
    it: 'Ora è il tempo di adorare!',
    en: 'Now is the time to worship!'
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
  const calls = { createBlock: [], updateBlock: [] };

  return {
    calls,
    async createBlock({ pageId, markdown }) {
      calls.createBlock.push({ pageId, markdown });
      return { items: [{ id: `new-${calls.createBlock.length}` }] };
    },
    async updateBlock({ id, markdown }) {
      calls.updateBlock.push({ id, markdown });
      return { items: [{ id, markdown }] };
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
});

test('applyOperations updates an existing header instead of inserting', async () => {
  const client = fakeClient();
  const tree = buildTree({
    existing: [text('old', '**Oggi — 2027-01-01**\nOld reading')]
  });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).update, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 1);
  assert.equal(client.calls.updateBlock[0].id, 'old');
  assert.match(client.calls.updateBlock[0].markdown, /\*\*Oggi — 2027-01-01\*\*/);
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations skips pages whose header is already correct', async () => {
  const client = fakeClient();
  const desired = '**Oggi — 2027-01-01**\nSalmi 1–2';
  const tree = buildTree({ existing: [text('correct', desired)] });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).skip, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations skips pages that differ only by surrounding whitespace', async () => {
  const client = fakeClient();
  const desired = '**Oggi — 2027-01-01**\nSalmi 1–2';
  const tree = buildTree({ existing: [text('correct', `  ${desired}\n\n`)] });
  const operations = collectOperations([documentFor(tree)]);

  assert.equal(summarizeOperations(operations).skip, 1);
  assert.equal(summarizeOperations(operations).insert, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
  assert.equal(client.calls.createBlock.length, 1);
});

test('applyOperations refuses ambiguous pages without writing', async () => {
  const client = fakeClient();
  const tree = buildTree({
    existing: [
      text('a', '**Oggi — 2027-01-01**\nOne'),
      text('b', '**Oggi — 2027-01-01**\nTwo')
    ]
  });
  const operations = collectOperations([documentFor(tree)])
    .filter((operation) => operation.action === 'error-multiple-matches');

  assert.equal(operations.length, 1);

  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 1);
  assert.equal(client.calls.createBlock.length, 0);
  assert.equal(client.calls.updateBlock.length, 0);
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
    existing: [text('old', '**Oggi — 2027-01-01**\nOld reading')]
  });
  const operations = collectOperations([documentFor(tree)]);
  const result = await applyOperations(client, operations);

  assert.equal(result.failed.length, 1);
  assert.match(result.failed[0].error.message, /boom/);
});
