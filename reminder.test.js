import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reminderFile } from './reminder.js';

const lines = (schedule, nextPayday = null) => reminderFile({ schedule, nextPayday, usualPaycheck: 123_400 }, '2027-01-10').split('\r\n');
const only = (all, key) => all.filter((line) => line.startsWith(key)).map((line) => line.slice(key.length));

test('every 2 weeks starts on the next payday', () => {
  const all = lines({ everyDays: 14 }, '2027-01-15');
  assert.deepEqual(only(all, 'DTSTART:'), ['20270115T090000']);
  assert.deepEqual(only(all, 'RRULE:'), ['FREQ=DAILY;INTERVAL=14']);
});

test('twice a month is two reminders, and 31 means the last day', () => {
  const all = lines({ monthDays: [15, 31] });
  assert.deepEqual(only(all, 'DTSTART:'), ['20270115T090000', '20270131T090000']);
  assert.deepEqual(only(all, 'RRULE:'), ['FREQ=MONTHLY;BYMONTHDAY=15', 'FREQ=MONTHLY;BYMONTHDAY=-1']);
});

test('the 30th uses the last day February has', () => {
  assert.deepEqual(only(lines({ monthDays: [30] }), 'RRULE:'), ['FREQ=MONTHLY;BYMONTHDAY=28,29,30;BYSETPOS=-1']);
});

test('it never includes an amount', () => {
  assert.ok(!lines({ everyDays: 7 }, '2027-01-15').join().includes('1234'));
});
