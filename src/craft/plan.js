import { buildDayPlan } from '../plan.js';
import { walkPages } from './pages.js';

const LABEL_PREFIX = {
  it: '**Oggi — ',
  en: '**Today — '
};

const LABEL_CURRENT_PREFIX = {
  it: '**Oggi, ',
  en: '**Today, '
};

function wrapInCallout(desired) {
  const lines = desired.markdown.split('\n');
  const header = lines.shift();
  const text = lines.join('\n');

  return `<callout><highlight color="gradient-yellow">${header}</highlight>\n<highlight color="gradient-yellow">${text}</highlight></callout>`;
}

const LEGACY_WORSHIP_MESSAGES = new Set([
  'Ora è il tempo di adorare!',
  'Now is the time to worship!',
  'Tempo di adorare!',
  'Time to Worship!'
]);

function normalizeMarkdown(value) {
  return typeof value === 'string' ? value.trim() : value;
}

export function findMatchingBlocks(blocks, language) {
  const prefix = LABEL_PREFIX[language];
  const currentPrefix = LABEL_CURRENT_PREFIX[language];

  return blocks.filter(
    (block) => block && typeof block.markdown === 'string'
      && (
        block.markdown.trim().startsWith(prefix)
        || block.markdown.trim().startsWith(currentPrefix)
        || block.markdown.includes(`<highlight color="gradient-yellow">${prefix}`)
        || block.markdown.includes(`<highlight color="gradient-yellow">${currentPrefix}`)
      )
  );
}

export function planDocument({ root, calendar, date, messages, labels, language }) {
  const desired = buildDayPlan({
    calendar,
    date,
    language,
    messages,
    label: labels[language]
  });
  const calloutMarkdown = wrapInCallout(desired);

  return walkPages(root).map((entry) => {
    const children = Array.isArray(entry.page.content) ? entry.page.content : [];
    const matches = findMatchingBlocks(children, language);
    const legacyMessageIds = children
      .filter((block) => block
        && typeof block.markdown === 'string'
        && LEGACY_WORSHIP_MESSAGES.has(block.markdown.trim()))
      .map((block) => block.id);

    let action;

    if (matches.length > 1) {
      action = 'deduplicate';
    } else if (matches.length === 1 && legacyMessageIds.length > 0) {
      action = 'cleanup';
    } else if (matches.length === 1) {
      action = normalizeMarkdown(matches[0].markdown) === normalizeMarkdown(calloutMarkdown)
        ? 'skip'
        : 'update';
    } else if (legacyMessageIds.length > 0) {
      action = 'cleanup';
    } else {
      action = 'insert';
    }

    return {
      pageId: entry.page.id,
      pagePath: entry.path.join(' > '),
      language,
      action,
      blockId: matches.length === 1 ? matches[0].id : null,
      keepBlockId: matches.length > 0 ? matches[0].id : null,
      duplicateBlockIds: matches.length > 1 ? matches.slice(1).map((block) => block.id) : [],
      cleanupBlockIds: legacyMessageIds,
      matchCount: matches.length,
      status: desired.status,
      desired: calloutMarkdown
    };
  });
}

export function summarizeOperations(operations) {
  const summary = {
    pages: operations.length,
    insert: 0,
    update: 0,
    deduplicate: 0,
    cleanup: 0,
    skip: 0,
    'error-multiple-matches': 0
  };

  for (const operation of operations) {
    summary[operation.action] = (summary[operation.action] ?? 0) + 1;
  }

  return summary;
}
