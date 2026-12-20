import { planDocument } from './plan.js';

export function collectOperations(documents) {
  const operations = [];

  for (const document of documents) {
    const pageOperations = planDocument({
      root: document.root,
      calendar: document.calendar,
      date: document.date,
      messages: document.messages,
      labels: document.labels,
      language: document.language
    });

    for (const operation of pageOperations) {
      operations.push({
        ...operation,
        documentId: document.id,
        documentTitle: document.title,
        documentLanguage: document.language
      });
    }
  }

  return operations;
}

export async function applyOperations(client, operations, { dryRun = false, concurrency = 1 } = {}) {
  if (dryRun) {
    const results = operations.map((operation, index) => ({
      ...operation,
      index,
      status: operation.action === 'skip' ? 'skipped' : 'planned'
    }));

    return {
      results,
      planned: results,
      applied: [],
      failed: []
    };
  }

  const indexed = operations.map((operation, index) => ({ ...operation, index }));
  const results = [];
  let nextIndex = 0;

  async function worker() {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= indexed.length) return;

      const operation = indexed[current];

      if (operation.action === 'skip') {
        results.push({ ...operation, status: 'skipped' });
        continue;
      }

      try {
        if (operation.action === 'cleanup') {
          await client.deleteBlocks({ blockIds: operation.cleanupBlockIds });
          results.push({ ...operation, status: 'cleaned', blockId: null });
          continue;
        }

        if (operation.action === 'deduplicate') {
          await client.updateBlock({ id: operation.keepBlockId, markdown: operation.desired, textAlignment: 'center' });
          const blockIds = [...operation.duplicateBlockIds, ...operation.cleanupBlockIds];
          if (blockIds.length > 0) {
            await client.deleteBlocks({ blockIds });
          }
          results.push({ ...operation, status: 'deduplicated', blockId: operation.keepBlockId });
          continue;
        }

        if (operation.action === 'update') {
          await client.updateBlock({ id: operation.blockId, markdown: operation.desired, textAlignment: 'center' });
          results.push({ ...operation, status: 'updated' });
          continue;
        }

        if (operation.action === 'insert') {
          const response = await client.createBlock({
            pageId: operation.pageId,
            markdown: operation.desired,
            textAlignment: 'center'
          });
          const inserted = Array.isArray(response?.items) ? response.items : [];
          results.push({ ...operation, status: 'inserted', blockId: inserted[0]?.id ?? null });
          continue;
        }

        throw new Error(`Unsupported action: ${operation.action}`);
      } catch (error) {
        results.push({ ...operation, status: 'failed', error });
      }
    }
  }

  const workerCount = Math.max(1, Math.min(concurrency, indexed.length));
  await Promise.all(Array.from({ length: workerCount }, worker));

  results.sort((a, b) => a.index - b.index);

  return {
    results,
    planned: [],
    applied: results.filter((result) => result.status === 'inserted' || result.status === 'updated'),
    failed: results.filter((result) => result.status === 'failed')
  };
}
