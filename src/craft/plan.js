import { buildDayPlan } from '../plan.js';
import { walkPages } from './pages.js';

const LABEL_PREFIX = {
  it: '**Oggi — ',
  en: '**Today — '
};

function normalizeMarkdown(value) {
  return typeof value === 'string' ? value.trim() : value;
}

export function findMatchingBlocks(blocks, language) {
  const prefix = LABEL_PREFIX[language];

  return blocks.filter(
    (block) => block && typeof block.markdown === 'string'
      && block.markdown.trim().startsWith(prefix)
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

  return walkPages(root).map((entry) => {
    const children = Array.isArray(entry.page.content) ? entry.page.content : [];
    const matches = findMatchingBlocks(children, language);

    let action;

    if (matches.length > 1) {
      action = 'error-multiple-matches';
    } else if (matches.length === 1) {
      action = normalizeMarkdown(matches[0].markdown) === normalizeMarkdown(desired.markdown)
        ? 'skip'
        : 'update';
    } else {
      action = 'insert';
    }

    return {
      pageId: entry.page.id,
      pagePath: entry.path.join(' > '),
      language,
      action,
      blockId: matches.length === 1 ? matches[0].id : null,
      matchCount: matches.length,
      status: desired.status,
      desired: desired.markdown
    };
  });
}

export function summarizeOperations(operations) {
  const summary = {
    pages: operations.length,
    insert: 0,
    update: 0,
    skip: 0,
    'error-multiple-matches': 0
  };

  for (const operation of operations) {
    summary[operation.action] = (summary[operation.action] ?? 0) + 1;
  }

  return summary;
}
