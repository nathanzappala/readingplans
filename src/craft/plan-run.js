import { readFileSync } from 'node:fs';
import { loadEnv } from '../env.js';
import { parseCalendar } from '../calendar.js';
import { getRomeDate, isValidIsoDate } from '../dates.js';
import { createCraftClient } from './client.js';
import { asPage } from './pages.js';
import { planDocument, summarizeOperations } from './plan.js';

loadEnv();

const config = JSON.parse(
  readFileSync(new URL('../../config.json', import.meta.url), 'utf8')
);
const calendar = parseCalendar(
  readFileSync(new URL('../../calendar/readings.json', import.meta.url), 'utf8')
);

function getDateArg(argv) {
  const inline = argv.find((argument) => argument.startsWith('--date='));
  if (inline) return inline.slice('--date='.length);

  const index = argv.indexOf('--date');
  if (index !== -1) return argv[index + 1];

  return null;
}

const requestedDate = getDateArg(process.argv.slice(2));

if (requestedDate !== null && !isValidIsoDate(requestedDate)) {
  console.error(`Error: --date must be a real calendar date in YYYY-MM-DD format: ${requestedDate}`);
  process.exit(2);
}

const date = requestedDate ?? getRomeDate();
const apiKey = process.env.CRAFT_API_KEY;
const baseUrl = process.env.CRAFT_API_BASE_URL ?? config.apiBaseUrl;

if (!apiKey) {
  console.error('Error: CRAFT_API_KEY is not set. Add it to .env or the environment.');
  process.exit(2);
}

if (!baseUrl) {
  console.error('Error: CRAFT_API_BASE_URL is not set.');
  process.exit(2);
}

if (!config.documents?.it?.id || !config.documents?.en?.id) {
  console.error('Error: config.json documents.it.id and documents.en.id must be set.');
  process.exit(2);
}

const client = createCraftClient({ apiKey, baseUrl });
const labels = {
  it: config.block.labelIt,
  en: config.block.labelEn
};

const documents = [
  { key: 'it', ...config.documents.it },
  { key: 'en', ...config.documents.en }
];

async function main() {
  const allOperations = [];

  console.log('Craft dry run — no writes will be made');
  console.log(`Date: ${date}`);
  console.log(`Calendar entries: ${calendar.length}`);
  console.log('');

  for (const document of documents) {
    const tree = await client.getBlocks({ id: document.id, maxDepth: -1 });
    const root = asPage(tree);

    if (!root) {
      console.error(`Could not read the root page for ${document.title} [${document.id}].`);
      process.exitCode = 2;
      continue;
    }

    const operations = planDocument({
      root,
      calendar,
      date,
      messages: config.messages,
      labels,
      language: document.language
    });

    allOperations.push(...operations);

    console.log(`Document: ${document.title} [${document.id}] (${document.language})`);
    console.log(`Pages: ${operations.length}`);

    for (const operation of operations) {
      const marker = operation.action === 'insert'
        ? '+'
        : operation.action === 'update'
          ? '~'
          : operation.action === 'skip'
            ? '='
            : '!';

      console.log(`${marker} ${operation.action.toUpperCase()} ${operation.pagePath}`);

      if (operation.action !== 'skip') {
        console.log(`   block: ${operation.blockId ?? '(new)'}`);
        console.log(`   status: ${operation.status}`);
        console.log('   content:');
        console.log(operation.desired.split('\n').map((line) => `   ${line}`).join('\n'));
      }
    }

    console.log('');
  }

  const summary = summarizeOperations(allOperations);

  console.log('Summary:');
  console.log(`  pages: ${summary.pages}`);
  console.log(`  insert: ${summary.insert}`);
  console.log(`  update: ${summary.update}`);
  console.log(`  deduplicate: ${summary.deduplicate}`);
  console.log(`  cleanup: ${summary.cleanup}`);
  console.log(`  skip: ${summary.skip}`);
  console.log(`  errors: ${summary['error-multiple-matches']}`);
  console.log('');
  console.log('Dry run complete. No Craft blocks were created, updated, or deleted.');

  if (summary['error-multiple-matches'] > 0) {
    process.exitCode = 2;
  }
}

await main();
