import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getRomeDate,
  isValidIsoDate,
  getIsoWeekday,
  isSunday
} from '../src/dates.js';

test('getRomeDate uses Europe/Rome instead of UTC', () => {
  assert.equal(getRomeDate(new Date('2026-12-20T23:30:00Z')), '2026-12-21');
  assert.equal(getRomeDate(new Date('2026-12-20T22:30:00Z')), '2026-12-20');
});

test('getRomeDate handles winter and summer offsets', () => {
  assert.equal(getRomeDate(new Date('2026-01-01T23:30:00Z')), '2026-01-02');
  assert.equal(getRomeDate(new Date('2026-07-01T22:30:00Z')), '2026-07-02');
});

test('isValidIsoDate accepts real dates and rejects invalid ones', () => {
  assert.equal(isValidIsoDate('2027-01-01'), true);
  assert.equal(isValidIsoDate('2027-02-28'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2027-02-29'), false);
  assert.equal(isValidIsoDate('2027-02-30'), false);
  assert.equal(isValidIsoDate('2027-13-01'), false);
  assert.equal(isValidIsoDate('2027-1-01'), false);
  assert.equal(isValidIsoDate(''), false);
  assert.equal(isValidIsoDate(null), false);
});

test('getIsoWeekday and isSunday use the calendar date', () => {
  assert.equal(getIsoWeekday('2027-01-03'), 0);
  assert.equal(isSunday('2027-01-03'), true);
  assert.equal(getIsoWeekday('2027-01-04'), 1);
  assert.equal(isSunday('2027-01-04'), false);
});
