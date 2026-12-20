#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.js';
import { loadCalendar, CalendarValidationError } from './calendar.js';
import { buildDayPlan } from './plan.js';
import { getRomeDate, isValidIsoDate } from './dates.js';

const defaultConfig = fileURLToPath(new URL('../config.json', import.meta.url));
const defaultCalendar = fileURLToPath(new URL('../calendar/readings.json', import.meta.url));

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const STATUS_LABELS = {
  reading: 'reading',
  sunday: 'Sunday (automatic worship message)',
  missing: 'missing calendar entry (fallback message)'
};

function usage() {
  return `Usage: node src/cli.js [options]

Options:
  --date YYYY-MM-DD   Override the Europe/Rome date (default: today in Europe/Rome)
  --calendar <path>   Calendar JSON file (default: calendar/readings.json)
  --config <path>     Config JSON file (default: config.json)
  --dry-run           Print intended blocks without writing (default; Craft writes are not implemented yet)
  --apply             Not implemented in this phase; exits with an error
  --verbose           Print extra details
  -h, --help          Show this help
`;
}

function parseArgs(argv) {
  const options = {
    date: null,
    calendar: defaultCalendar,
    config: defaultConfig,
    dryRun: true,
    apply: false,
    verbose: false,
    help: false
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    switch (argument) {
      case '--date':
        options.date = argv[index + 1];
        index += 1;
        break;
      case '--calendar':
        options.calendar = argv[index + 1];
        index += 1;
        break;
      case '--config':
        options.config = argv[index + 1];
        index += 1;
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--apply':
        options.apply = true;
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${argument}`);
    }
  }

  if (options.help) return options;

  if (options.date !== null && !isValidIsoDate(options.date)) {
    throw new Error(`--date must be a real calendar date in YYYY-MM-DD format: ${options.date}`);
  }

  if (options.apply) {
    throw new Error('--apply is not implemented in this phase. Use --dry-run (the default) to preview the plan.');
  }

  return options;
}

function printPlan(plan, verbose) {
  const weekday = WEEKDAY_NAMES[new Date(`${plan.date}T00:00:00Z`).getUTCDay()];

  console.log(`${plan.language.toUpperCase()} — ${STATUS_LABELS[plan.status]}`);
  console.log(plan.markdown);
  console.log('');

  if (verbose) {
    console.log(`date=${plan.date} weekday=${weekday} sunday=${plan.sunday} calendarEntry=${plan.calendarEntry ? 'yes' : 'no'}`);
  }
}

async function main() {
  let options;

  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.error('');
    console.error(usage());
    process.exitCode = 2;
    return;
  }

  if (options.help) {
    console.log(usage());
    return;
  }

  const date = options.date ?? getRomeDate();

  try {
    const [config, calendar] = await Promise.all([
      loadConfig(options.config),
      loadCalendar(options.calendar)
    ]);

    console.log('Bible reading plan — dry run');
    console.log(`Date: ${date} (${WEEKDAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()]})`);
    console.log(`Calendar: ${options.calendar} (${calendar.length} entries)`);
    console.log('');

    for (const language of ['it', 'en']) {
      const plan = buildDayPlan({
        calendar,
        date,
        language,
        messages: config.messages,
        label: language === 'it' ? config.block.labelIt : config.block.labelEn
      });

      if (plan.sunday && plan.calendarEntry) {
        console.log(`Warning: ${date} is a Sunday. The calendar entry is ignored and the worship message is used.`);
        console.log('');
      }

      printPlan(plan, options.verbose);
    }
  } catch (error) {
    if (error instanceof CalendarValidationError) {
      console.error(error.message);
    } else {
      console.error(`Error: ${error.message}`);
    }
    process.exitCode = 2;
  }
}

await main();
