// How dates and lists read in a sentence, the same way on every screen.
const dateText = (date, options) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(date + 'T00:00:00Z'));

export const longDate = (date) => dateText(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const fullDate = (date) => dateText(date, { month: 'long', day: 'numeric', year: 'numeric' });
export const monthDay = (date) => dateText(date, { month: 'long', day: 'numeric' });
export const shortDate = (date) => dateText(date, { month: 'short', day: 'numeric' });
export const weekdayDate = (date) => dateText(date, { weekday: 'short', month: 'short', day: 'numeric' });
export const list = (words) => new Intl.ListFormat('en-US').format(words);
export const sentences = (...parts) => parts.filter(Boolean).join(' ');
export const plural = (count, one, many = one + 's') => `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

// "1st", "22nd", "31st"
export function ordinal(day) {
  const ending = { one: 'st', two: 'nd', few: 'rd', other: 'th' }[new Intl.PluralRules('en-US', { type: 'ordinal' }).select(day)];
  return day + ending;
}
