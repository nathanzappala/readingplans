import { isSunday, isValidIsoDate } from './dates.js';

const LANGUAGES = new Set(['it', 'en']);
const INTRODUCTIONS = {
  it: {
    reading: 'leggiamo:',
    review: 'ripasso:',
    reflection: 'riflettiamo:',
    sharing: null
  },
  en: {
    reading: "we're reading:",
    review: 'review:',
    reflection: "let's reflect:",
    sharing: null
  }
};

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

  const dateValue = new Date(`${date}T12:00:00Z`);
  const dateParts = new Intl.DateTimeFormat(language === 'it' ? 'it-IT' : 'en-US', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC'
  }).formatToParts(dateValue);
  const datePart = (type) => dateParts.find((part) => part.type === type)?.value;
  const formattedDate = language === 'it'
    ? `${datePart('day')} ${datePart('month')}`
    : `${datePart('month')} ${datePart('day')}`;
  const intro = INTRODUCTIONS[language][calendarEntry?.kind ?? 'reading'];
  const markdown = sunday || intro === null
    ? `**${label}, ${formattedDate}:**\n${text}`
    : `**${label}, ${formattedDate}, ${intro}**\n${text}`;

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
