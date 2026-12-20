import { isSunday, isValidIsoDate } from './dates.js';

const LANGUAGES = new Set(['it', 'en']);

export function buildDayPlan({ calendar, date, language, messages, label }) {
  if (!isValidIsoDate(date)) {
    throw new Error(`Invalid date (expected YYYY-MM-DD): ${date}`);
  }

  if (!LANGUAGES.has(language)) {
    throw new Error(`Unsupported language: ${language}`);
  }

  if (typeof label !== 'string' || label.trim() === '') {
    throw new Error('A non-empty label is required.');
  }

  if (typeof messages?.sunday?.[language] !== 'string' || messages.sunday[language].trim() === '') {
    throw new Error(`Missing Sunday message for language: ${language}`);
  }

  if (typeof messages?.missing?.[language] !== 'string' || messages.missing[language].trim() === '') {
    throw new Error(`Missing fallback message for language: ${language}`);
  }

  const calendarEntry = calendar.find((entry) => entry.date === date) ?? null;
  const sunday = isSunday(date);

  let status;
  let text;

  if (sunday) {
    status = 'sunday';
    text = messages.sunday[language];
  } else if (calendarEntry) {
    status = 'reading';
    text = calendarEntry[language];
  } else {
    status = 'missing';
    text = messages.missing[language];
  }

  const [year, month, day] = date.split('-');
  const formattedDate = language === 'it'
    ? `${day}-${month}-${year}`
    : `${month}-${day}-${year}`;
  const markdown = `**${label}, ${formattedDate}**\n${text}`;

  return {
    date,
    language,
    status,
    text,
    markdown,
    label,
    sunday,
    calendarEntry
  };
}
