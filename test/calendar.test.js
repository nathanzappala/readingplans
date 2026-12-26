import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCalendar,
  CalendarValidationError,
  findEntry
} from '../src/calendar.js';

const valid = [
  { date: '2027-01-02', it: 'Salmo 3', en: 'Psalm 3' },
  { date: '2027-01-01', it: 'Salmi 1–2', en: 'Psalms 1–2' }
];

test('parseCalendar accepts valid entries and sorts them by date', () => {
  const entries = parseCalendar(JSON.stringify(valid));

  assert.deepEqual(entries, [
    { date: '2027-01-01', it: 'Salmi 1–2', en: 'Psalms 1–2' },
    { date: '2027-01-02', it: 'Salmo 3', en: 'Psalm 3' }
  ]);
});

test('parseCalendar trims surrounding whitespace', () => {
  const entries = parseCalendar(JSON.stringify([
    { date: '2027-01-01', it: ' Salmi 1–2 ', en: ' Psalms 1–2 ' }
  ]));

  assert.deepEqual(entries, [
    { date: '2027-01-01', it: 'Salmi 1–2', en: 'Psalms 1–2' }
  ]);
});

test('parseCalendar preserves a recognized special-day kind', () => {
  const entries = parseCalendar(JSON.stringify([
    { date: '2027-02-22', kind: 'review', it: 'Ripasso', en: 'Review' }
  ]));

  assert.deepEqual(entries, [
    { date: '2027-02-22', kind: 'review', it: 'Ripasso', en: 'Review' }
  ]);
});

test('parseCalendar rejects an unsupported special-day kind', () => {
  assert.throws(
    () => parseCalendar(JSON.stringify([
      { date: '2027-02-22', kind: 'holiday', it: 'Festività', en: 'Holiday' }
    ])),
    /"kind" must be one of: review, reflection, sharing/
  );
});

test('parseCalendar rejects invalid JSON', () => {
  assert.throws(() => parseCalendar('{'), CalendarValidationError);
});

test('parseCalendar rejects a non-array root', () => {
  assert.throws(() => parseCalendar('{}'), /root must be a JSON array/);
});

test('parseCalendar rejects missing or empty language text', () => {
  assert.throws(
    () => parseCalendar(JSON.stringify([{ date: '2027-01-01', it: '', en: 'Psalm 1' }])),
    /"it" must be a non-empty string/
  );

  assert.throws(
    () => parseCalendar(JSON.stringify([{ date: '2027-01-01', it: 'Salmi 1' }])),
    /"en" must be a non-empty string/
  );
});

test('parseCalendar rejects invalid dates', () => {
  assert.throws(
    () => parseCalendar(JSON.stringify([{ date: '2027-02-30', it: 'x', en: 'y' }])),
    /real calendar date/
  );
});

test('parseCalendar rejects duplicate dates', () => {
  const source = JSON.stringify([
    { date: '2027-01-01', it: 'a', en: 'b' },
    { date: '2027-01-01', it: 'c', en: 'd' }
  ]);

  assert.throws(() => parseCalendar(source), /Duplicate date: 2027-01-01/);
});

test('parseCalendar allows an empty calendar', () => {
  assert.deepEqual(parseCalendar('[]'), []);
});

test('findEntry returns the matching entry or null', () => {
  const entries = parseCalendar(JSON.stringify(valid));

  assert.equal(findEntry(entries, '2027-01-01').it, 'Salmi 1–2');
  assert.equal(findEntry(entries, '2027-01-03'), null);
});
