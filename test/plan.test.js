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
    it: 'Nessuna lettura prevista',
    en: 'No reading scheduled'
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
  assert.equal(plan.markdown, '**Oggi, 1 gennaio, leggiamo:**\nSalmi 1–2');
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
  assert.equal(plan.markdown, "**Today, January 1, we're reading:**\nPsalms 1–2");
});

test('buildDayPlan uses activity-specific introductions on special days', () => {
  const specialCalendar = parseCalendar(JSON.stringify([
    { date: '2027-02-22', kind: 'review', it: 'Salmi', en: 'Psalms' },
    { date: '2027-02-26', kind: 'reflection', it: 'Medita sul brano che più ti ha colpito', en: 'Meditate on the passage that stood out to you most' },
    { date: '2027-02-27', kind: 'sharing', it: 'Condividi con il tuo compagno', en: 'Share with your reading partner' }
  ]));
  const cases = [
    {
      date: '2027-02-22',
      it: '**Oggi, 22 febbraio, ripasso:**\nSalmi',
      en: '**Today, February 22, review:**\nPsalms'
    },
    {
      date: '2027-02-26',
      it: '**Oggi, 26 febbraio, riflettiamo:**\nMedita sul brano che più ti ha colpito',
      en: "**Today, February 26, let's reflect:**\nMeditate on the passage that stood out to you most"
    },
    {
      date: '2027-02-27',
      it: '**Oggi, 27 febbraio:**\nCondividi con il tuo compagno',
      en: '**Today, February 27:**\nShare with your reading partner'
    }
  ];

  for (const { date, it, en } of cases) {
    assert.equal(buildDayPlan({
      calendar: specialCalendar,
      date,
      language: 'it',
      messages,
      label: 'Oggi'
    }).markdown, it);

    assert.equal(buildDayPlan({
      calendar: specialCalendar,
      date,
      language: 'en',
      messages,
      label: 'Today'
    }).markdown, en);
  }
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
  assert.equal(plan.markdown, '**Oggi, 3 gennaio:**\nTempo di adorare!');
});

test('buildDayPlan always uses the worship message on Sunday, even when the calendar contains an entry', () => {
  const withSunday = parseCalendar(JSON.stringify([
    { date: '2027-01-03', kind: 'review', it: 'Il Vangelo di Matteo', en: 'The Gospel of Matthew' }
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
  assert.equal(plan.markdown, '**Oggi, 3 gennaio:**\nTempo di adorare!');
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
  assert.equal(plan.markdown, '**Today, January 3:**\nTime to Worship!');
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
  assert.equal(plan.text, 'Nessuna lettura prevista');
  assert.equal(plan.calendarEntry, null);
  assert.equal(plan.markdown, '**Oggi, 6 gennaio, leggiamo:**\nNessuna lettura prevista');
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
  assert.equal(plan.text, 'No reading scheduled');
  assert.equal(plan.markdown, "**Today, January 6, we're reading:**\nNo reading scheduled");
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
