import { readFile } from 'node:fs/promises';
import { isValidIsoDate } from './dates.js';

const CALENDAR_KINDS = new Set(['review', 'reflection', 'sharing']);

export class CalendarValidationError extends Error {
  constructor(errors) {
    super(`Calendar validation failed:\n- ${errors.join('\n- ')}`);
    this.name = 'CalendarValidationError';
    this.errors = errors;
  }
}

export function parseCalendar(source) {
  let data;

  try {
    data = JSON.parse(source);
  } catch (error) {
    throw new CalendarValidationError([`Invalid JSON: ${error.message}`]);
  }

  if (!Array.isArray(data)) {
    throw new CalendarValidationError(['The calendar root must be a JSON array of entries.']);
  }

  const errors = [];
  const entries = [];
  const seenDates = new Map();

  data.forEach((entry, index) => {
    const position = `entry ${index + 1}`;

    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      errors.push(`${position}: expected an object with "date", "it", and "en".`);
      return;
    }

    const { date, it, en, kind } = entry;

    if (typeof date !== 'string' || !isValidIsoDate(date)) {
      const shown = typeof date === 'string' ? date : '(missing)';
      errors.push(`${position}: "date" must be a real calendar date in YYYY-MM-DD format: ${shown}.`);
    }

    if (typeof it !== 'string' || it.trim() === '') {
      errors.push(`${position}: "it" must be a non-empty string.`);
    }

    if (typeof en !== 'string' || en.trim() === '') {
      errors.push(`${position}: "en" must be a non-empty string.`);
    }

    if (kind !== undefined && !CALENDAR_KINDS.has(kind)) {
      errors.push(`${position}: "kind" must be one of: ${[...CALENDAR_KINDS].join(', ')}.`);
    }

    if (typeof date === 'string' && isValidIsoDate(date)) {
      if (seenDates.has(date)) {
        errors.push(`Duplicate date: ${date} (entries ${seenDates.get(date)} and ${index + 1}).`);
      } else {
        seenDates.set(date, index + 1);
      }
    }

    if (typeof date === 'string' && isValidIsoDate(date) && typeof it === 'string' && typeof en === 'string') {
      entries.push({
        date,
        it: it.trim(),
        en: en.trim(),
        ...(kind === undefined ? {} : { kind })
      });
    }
  });

  if (errors.length > 0) {
    throw new CalendarValidationError(errors);
  }

  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export async function loadCalendar(filePath) {
  const source = await readFile(filePath, 'utf8');
  return parseCalendar(source);
}

export function findEntry(entries, date) {
  return entries.find((entry) => entry.date === date) ?? null;
}
