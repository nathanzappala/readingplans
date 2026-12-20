import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadEnv } from '../env.js';
import { parseCalendar } from '../calendar.js';
import { getRomeDate, isValidIsoDate } from '../dates.js';
import { createCraftClient } from './client.js';
import { asPage } from './pages.js';
import { planDocument, summarizeOperations } from './plan.js';
import { applyOperations, collectOperations } from './apply.js';

loadEnv();

const USAGE = `Usage: npm run craft:write -- [options]

Writes the daily reading or worship message to the top of every page in
the Italian and English 2027 Craft documents.

Options:
  --date YYYY-MM-DD   Date to write (default: today in Europe/Rome)
  --apply             Write changes to Craft (requires --yes)
  --yes               Confirm the write when combined with --apply
  --concurrency N     Number of parallel writes (default: 1, max: 4)
  --help              Show this help

Without --apply this is a read-only dry run.`;

const config = JSON.parse(
  readFileSync(new URL('../../config.json', import.meta.url), 'utf8')
);
const calendar = parseCalendar(
  readFileSync(new URL('../../calendar/readings.json', import.meta.url), 'utf8')
);

function getArg(argv, name) {
  const inline = argv.find((argument) => argument.startsWith(`--${name}=`));
  if (inline) return inline.slice(`--${name}=`.length);

  const index = argv.indexOf(`--${name}`);
  if (index === -1) return null;

  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) return null;

  return value;
}

const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE);
  process.exit(0);
}

const dateFlag = args.includes('--date');
const dateArg = getArg(args, 'date');

if (dateFlag && dateArg === null) {
  console.error('Error: --date requires a value in YYYY-MM-DD format.');
  process.exit(2);
}

if (dateArg !== null && !isValidIsoDate(dateArg)) {
  console.error(`Error: --date must be a real calendar date in YYYY-MM-DD format: ${dateArg}`);
  process.exit(2);
}

const date = dateArg ?? getRomeDate();
const apply = args.includes('--apply');
const yes = args.includes('--yes');

const concurrencyValue = Number(getArg(args, 'concurrency') ?? 1);
const concurrency = Number.isFinite(concurrencyValue) && concurrencyValue > 0
  ? Math.min(Math.floor(concurrencyValue), 4)
  : 1;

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

function prepareDocuments(loaded) {
  return loaded.map((document) => ({
    id: document.id,
    title: document.title,
    language: document.language,
    root: document.root,
    calendar,
    date,
    messages: config.messages,
    labels
  }));
}

function backupDocuments(loaded, date, directory) {
  mkdirSync(directory, { recursive: true });

  for (const document of loaded) {
    writeFileSync(
      new URL(`${document.id}.json`, directory),
      JSON.stringify({
        date,
        documentId: document.id,
        language: document.language,
        title: document.title,
        pageTree: document.root
      }, null, 2)
    );
  }

  writeFileSync(
    new URL('manifest.json', directory),
    JSON.stringify({
      date,
      createdAt: new Date().toISOString(),
      documents: loaded.map((document) => ({
        id: document.id,
        language: document.language,
        title: document.title
      }))
    }, null, 2)
  );
}

function printOperations(operations) {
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
      console.log('   content:');
      console.log(operation.desired.split('\n').map((line) => `   ${line}`).join('\n'));
    }
  }
}

async function loadDocument(document) {
  const tree = await client.getBlocks({ id: document.id, maxDepth: -1 });
  const root = asPage(tree);

  if (!root) {
    throw new Error(`Could not read the root page for ${document.title} [${document.id}].`);
  }

  return { ...document, root };
}

async function main() {
  const loaded = [];

  for (const document of documents) {
    loaded.push(await loadDocument(document));
  }

  const operations = collectOperations(prepareDocuments(loaded));
  const summary = summarizeOperations(operations);

  console.log(`Craft ${apply ? 'write' : 'dry run'} — date ${date}`);
  console.log(`Calendar entries: ${calendar.length}`);
  console.log('');

  for (const document of loaded) {
    const documentOperations = operations.filter((operation) => operation.documentId === document.id);

    console.log(`Document: ${document.title} [${document.id}] (${document.language})`);
    console.log(`Pages: ${documentOperations.length}`);
    printOperations(documentOperations);
    console.log('');
  }

  console.log('Summary:');
  console.log(`  pages: ${summary.pages}`);
  console.log(`  insert: ${summary.insert}`);
  console.log(`  update: ${summary.update}`);
  console.log(`  deduplicate: ${summary.deduplicate}`);
  console.log(`  cleanup: ${summary.cleanup}`);
  console.log(`  skip: ${summary.skip}`);
  console.log(`  errors: ${summary['error-multiple-matches']}`);
  console.log('');

  if (summary['error-multiple-matches'] > 0) {
    console.error('Error: one or more pages have multiple matching header blocks.');
    process.exitCode = 2;
    return;
  }

  if (
    summary.insert === 0
    && summary.update === 0
    && summary.deduplicate === 0
    && summary.cleanup === 0
  ) {
    console.log('All pages already match the planned content. Nothing to do.');
    return;
  }

  if (!apply) {
    console.log('Dry run complete. No Craft blocks were created, updated, or deleted.');
    console.log('Use --apply --yes to write these changes.');
    return;
  }

  if (!yes) {
    console.error('Refusing to write without --yes. Re-run with --apply --yes.');
    process.exitCode = 2;
    return;
  }

  const backupDirectory = new URL(`../../backups/${date}/`, import.meta.url);

  try {
    backupDocuments(loaded, date, backupDirectory);
  } catch (error) {
    console.error(`Error: could not create backup: ${error.message}`);
    process.exitCode = 2;
    return;
  }

  console.log(`Backup written to backups/${date}/`);

  const result = await applyOperations(client, operations, { concurrency });

  for (const operation of result.results) {
    if (operation.status === 'skipped') {
      console.log(`= SKIP ${operation.pagePath}`);
    } else if (operation.status === 'inserted') {
      console.log(`+ INSERT ${operation.pagePath} (block ${operation.blockId ?? 'unknown'})`);
    } else if (operation.status === 'updated') {
      console.log(`~ UPDATE ${operation.pagePath} (block ${operation.blockId})`);
    } else if (operation.status === 'deduplicated') {
      console.log(`- DEDUPLICATE ${operation.pagePath}`);
    } else if (operation.status === 'cleaned') {
      console.log(`- CLEANUP ${operation.pagePath}`);
    } else {
      console.error(`! ERROR ${operation.pagePath}: ${operation.error?.message ?? 'unknown error'}`);
    }
  }

  if (result.failed.length > 0) {
    console.error(`Error: ${result.failed.length} write(s) failed.`);
    process.exitCode = 1;
  }

  const verified = [];

  for (const document of loaded) {
    const tree = await client.getBlocks({ id: document.id, maxDepth: -1 });
    const root = asPage(tree);

    if (!root) {
      throw new Error(`Could not re-read the root page for ${document.title} [${document.id}].`);
    }

    verified.push({ ...document, root });
  }

  const remaining = collectOperations(prepareDocuments(verified));
  const remainingSummary = summarizeOperations(remaining);

  if (remainingSummary.insert > 0 || remainingSummary.update > 0 || remainingSummary['error-multiple-matches'] > 0) {
    console.error('Verification failed: some pages still differ from the plan.');
    printOperations(remaining);
    process.exitCode = 1;
    return;
  }

  console.log('Verification complete: all pages match the planned content.');

  if (result.failed.length === 0) {
    console.log('Done.');
  }
}

try {
  await main();
} catch (error) {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
}
