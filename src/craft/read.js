import { readFileSync } from 'node:fs';
import { loadEnv } from '../env.js';
import { createCraftClient } from './client.js';
import { getDocumentItems, identifyReadingDocuments } from './documents.js';
import { asPage, walkPages } from './pages.js';

loadEnv();

const config = JSON.parse(
  readFileSync(new URL('../../config.json', import.meta.url), 'utf8')
);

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

const client = createCraftClient({ apiKey, baseUrl });

async function main() {
  try {
    const documentsResponse = await client.getDocuments({ fetchMetadata: true });
    const documents = getDocumentItems(documentsResponse);
    const active = documents.filter((document) => document.isDeleted !== true);

    console.log('Craft read-only check');
    console.log(`Base URL: ${baseUrl}`);
    console.log(`Documents returned: ${documents.length} (active: ${active.length})`);
    console.log('');
    console.log('All documents:');

    active.forEach((document, index) => {
      console.log(`  ${index + 1}. [${document.id}] ${document.title ?? '(no title)'}`);
    });

    const { italian, english } = identifyReadingDocuments(documents);

    if (italian.length !== 1 || english.length !== 1) {
      console.error('');
      console.error('Could not uniquely identify the Italian and English 2027 reading documents.');
      console.error(`Italian 2027 candidates: ${italian.length}; English 2027 candidates: ${english.length}.`);
      console.error('Review the list above and adjust the title matching in src/craft/documents.js.');
      process.exitCode = 2;
      return;
    }

    const italianDocument = italian[0];
    const englishDocument = english[0];

    console.log('');
    console.log('Identified documents:');
    console.log(`  IT: ${italianDocument.title} [${italianDocument.id}]`);
    console.log(`  EN: ${englishDocument.title} [${englishDocument.id}]`);

    for (const document of [italianDocument, englishDocument]) {
      const tree = await client.getBlocks({ id: document.id, maxDepth: -1 });
      const root = asPage(tree);

      if (!root) {
        console.error(`Could not read the root page for ${document.title} [${document.id}].`);
        process.exitCode = 2;
        continue;
      }

      const pages = walkPages(root);

      console.log('');
      console.log(`Document: ${document.title} [${document.id}]`);
      console.log(`Root page: ${pages[0]?.title ?? '(untitled)'}`);
      console.log(`Pages found: ${pages.length}`);
      console.log('Page tree:');

      for (const entry of pages) {
        console.log(`  - ${entry.path.join(' > ')} [${entry.page.id}]`);
      }
    }

    console.log('');
    console.log('Read-only check complete. No Craft blocks were created, updated, or deleted.');
  } catch (error) {
    console.error(`Error: ${error.message}`);
    if (error.body) console.error(`Response: ${error.body}`);
    process.exitCode = 2;
  }
}

await main();
