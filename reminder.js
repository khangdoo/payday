// A repeating payday reminder for the phone's own calendar. The file is made here
// on the device, and it only says to open the app: no amounts, no bills.
import { comingPayday } from './money.js';

const stamp = (date) => date.replaceAll('-', '');

// How a calendar says "every 2 weeks" or "the 15th". Short months have no 30th,
// so those use the last day they have, the same as the app does.
const onDay = (day) => (day === 31 ? 'BYMONTHDAY=-1' : day <= 28 ? `BYMONTHDAY=${day}`
  : `BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1`);

export function reminderFile(state, today) {
  const { everyDays, monthDays } = state.schedule;
  const times = everyDays
    ? [{ start: comingPayday(state, today), rule: `FREQ=DAILY;INTERVAL=${everyDays}` }]
    : monthDays.map((day) => ({ start: comingPayday({ schedule: { monthDays: [day] }, nextPayday: null }, today), rule: `FREQ=MONTHLY;${onDay(day)}` }));
  // No time zone, so it's 9 in the morning wherever the phone is.
  const events = times.flatMap(({ start, rule }, i) => [
    'BEGIN:VEVENT', `UID:payday-reminder-${i + 1}`, `DTSTAMP:${stamp(today)}T000000Z`,
    `DTSTART:${stamp(start)}T090000`, 'DURATION:PT5M', `RRULE:${rule}`, 'SUMMARY:Payday: open Next Dollar',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Payday: open Next Dollar', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT',
  ]);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Next Dollar//EN', ...events, 'END:VCALENDAR', ''].join('\r\n');
}

// iPhones show "Add to Calendar" when the file opens. Others save it first.
export function remind(app, pressed) {
  const file = new Blob([reminderFile(app.data.state, app.today)], { type: 'text/calendar' });
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file) });
  if (!/iPhone|iPad/.test(navigator.userAgent)) link.download = 'payday-reminder.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  app.change({ reminded: true }, null);
  const said = Object.assign(document.createElement('p'), { className: 'why', tabIndex: -1, textContent: 'Open the reminder and add it to your calendar. It repeats every payday.' });
  said.setAttribute('role', 'status');
  pressed.replaceWith(said);
  said.focus({ preventScroll: true });
}
