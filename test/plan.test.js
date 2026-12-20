import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCalendar } from '../src/calendar.js';
import { buildDayPlan } from '../src/plan.js';

const messages = {
  sunday: {
    it: 'Tempo di adorare!',
    en: 'Time to Worship!'
  },
  missing: {
    it: 'Nessuna lettura prevista per oggi.',
    en: 'No reading scheduled for today.'
  }
};

const calendar = parseCalendar(JSON.stringify([
  { date: '2027-01-01', it: 'Salmi 1–2', en: 'Psalms 1–2' },
  { date: '2027-01-02', it: 'Salmo 3', en: 'Psalm 3' },
  { date: '2027-01-04', it: 'Salmi 4–5', en: 'Psalms 4–5' },
  { date: '2027-01-05', it: 'Salmo 6', en: 'Psalm 6' }
]));

test('buildDayPlan returns the Italian reading on a normal day', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-01',
    language: 'it',
    messages,
    label: 'Oggi'
  });

  assert.equal(plan.status, 'reading');
  assert.equal(plan.text, 'Salmi 1–2');
  assert.equal(plan.markdown, '**Oggi, 1 gennaio 2027**\nSalmi 1–2');
});

test('buildDayPlan returns the English reading on a normal day', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-01',
    language: 'en',
    messages,
    label: 'Today'
  });

  assert.equal(plan.status, 'reading');
  assert.equal(plan.text, 'Psalms 1–2');
  assert.equal(plan.markdown, '**Today, January 1, 2027**\nPsalms 1–2');
});

test('buildDayPlan overrides a Sunday with the Italian worship message', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-03',
    language: 'it',
    messages,
    label: 'Oggi'
  });

  assert.equal(plan.sunday, true);
  assert.equal(plan.status, 'sunday');
  assert.equal(plan.text, 'Tempo di adorare!');
  assert.equal(plan.calendarEntry, null);
});

test('buildDayPlan overrides a Sunday even when the calendar contains an entry', () => {
  const withSunday = parseCalendar(JSON.stringify([
    { date: '2027-01-03', it: 'Tempo di adorare!', en: 'Time to Worship!' }
  ]));

  const plan = buildDayPlan({
    calendar: withSunday,
    date: '2027-01-03',
    language: 'it',
    messages,
    label: 'Oggi'
  });

  assert.equal(plan.status, 'sunday');
  assert.equal(plan.text, 'Tempo di adorare!');
  assert.ok(plan.calendarEntry);
});

test('buildDayPlan returns the English worship message on a Sunday', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-03',
    language: 'en',
    messages,
    label: 'Today'
  });

  assert.equal(plan.status, 'sunday');
  assert.equal(plan.text, 'Time to Worship!');
});

test('buildDayPlan returns the Italian fallback for a missing date', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-06',
    language: 'it',
    messages,
    label: 'Oggi'
  });

  assert.equal(plan.status, 'missing');
  assert.equal(plan.text, 'Nessuna lettura prevista per oggi.');
  assert.equal(plan.calendarEntry, null);
});

test('buildDayPlan returns the English fallback for a missing date', () => {
  const plan = buildDayPlan({
    calendar,
    date: '2027-01-06',
    language: 'en',
    messages,
    label: 'Today'
  });

  assert.equal(plan.status, 'missing');
  assert.equal(plan.text, 'No reading scheduled for today.');
});

test('buildDayPlan rejects an invalid date or language', () => {
  assert.throws(
    () => buildDayPlan({ calendar, date: '2027-02-30', language: 'it', messages, label: 'Oggi' }),
    /Invalid date/
  );

  assert.throws(
    () => buildDayPlan({ calendar, date: '2027-01-01', language: 'fr', messages, label: 'Aujourd’hui' }),
    /Unsupported language/
  );
});
