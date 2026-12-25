// Finds the purchases in a bank's PDF statement. A PDF only says where each word
// sits on the page, so this rebuilds the lines, then works out which amounts went
// out from the headings, the columns, the signs and the running balance.
import { addDays } from './money.js';
import { amountOf, iso, MONTHS } from './spending.js';

// ---------- Opening the file ----------

const LOCKED = 'That PDF is locked with a password. Save a copy without one, or use a CSV file.';
const PICTURE = 'That PDF is a picture of a page, so there’s no text to read. Download the statement from your bank’s website instead.';

export async function readPdf(bytes, today) {
  let reader;
  try { reader = await import('./pdf/pdf.js'); } catch { throw new Error('The PDF reader didn’t load. Check your connection and try again.'); }
  reader.GlobalWorkerOptions.workerSrc = new URL('./pdf/pdf.worker.js', import.meta.url).href;
  const task = reader.getDocument({ data: bytes, isEvalSupported: false, verbosity: 0 });
  try {
    const pdf = await task.promise;
    const lines = [];
    for (let n = 1; n <= Math.min(pdf.numPages, 60); n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      lines.push(...linesFrom(items.map((item) => ({ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width }))));
    }
    if (!lines.length) throw new Error(PICTURE);
    return readLines(lines, today);
  } catch (error) {
    if (error.name === 'PasswordException') throw new Error(LOCKED);
    if (error.name === 'InvalidPDFException') throw new Error('That PDF won’t open. Try downloading it from your bank again.');
    throw error;
  } finally { task.destroy(); }
}

// Words that sit at one height are one line. Each letter keeps its place across
// the page, because the column an amount is in can say whether it went out.
export function linesFrom(items) {
  const rows = [];
  for (const item of items.filter(({ text }) => text.trim()).sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && row.y - item.y < 3) row.items.push(item); else rows.push({ y: item.y, items: [item] });
  }
  return rows.map(({ items: words }) => {
    let text = '', end = null;
    const at = [];
    for (const word of words.sort((a, b) => a.x - b.x)) {
      if (end !== null && word.x - end > 0.8 && !/\s$/.test(text) && !/^\s/.test(word.text)) { text += ' '; at.push(end); }
      const each = word.width / word.text.length;
      for (let i = 0; i < word.text.length; i++) at.push(word.x + each * i);
      text += word.text;
      end = word.x + word.width;
    }
    return { text, at: [...at, end] };
  });
}

// ---------- Reading the lines ----------

const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DAY = `(?:\\d{1,2}[/-]\\d{1,2}(?:[/-](?:\\d{4}|\\d{2}))?|\\d{4}-\\d{2}-\\d{2}|${MONTH} \\d{1,2}(?:,? \\d{4})?)(?![\\d/.])`;
const MONEY = '(?:[-−–+(] ?)?\\$? ?[-−–]?(?:\\d{1,3}(?:,\\d{3})+|\\d+)?\\.\\d{2}\\)?(?: ?(?:-|−|CR|DR)(?![A-Za-z]))?';
const STARTS = new RegExp(`^\\s*(${DAY})(?:\\s+${DAY})?\\s*`, 'i');
const LAST = new RegExp(`(?:^|\\s)(${MONEY})\\s*$`, 'i');
const FULL = new RegExp(`(?:\\d{1,2}[/-]\\d{1,2}[/-](?:\\d{4}|\\d{2})|\\d{4}-\\d{2}-\\d{2}|${MONTH} \\d{1,2},? \\d{4})`, 'gi');

function dayParts(text) {
  let m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text);
  if (m) return [+m[1], +m[2], +m[3]];
  m = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d+))?$/.exec(text);
  if (m) return [m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : null, +m[1], +m[2]];
  m = /^([a-z]{3})[a-z]*\.? (\d{1,2})(?:,? (\d{4}))?$/i.exec(text);
  return [m[3] ? +m[3] : null, MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]];
}
const full = (text) => iso(...dayParts(text));

// The last day the statement covers. Most dates in it leave out the year.
function endOf(lines, today) {
  const dates = lines.map(({ text }) => (text.match(FULL) ?? []).map(full).filter((day) => day && day <= addDays(today, 5)));
  return dates.find((found) => found.length === 2 && found[0] < found[1])?.[1] ?? dates.find((found) => found.length)?.[0] ?? today;
}

// The amounts at the end of a line, and what's before them.
function split(line) {
  let { text } = line;
  const amounts = [];
  for (let m; amounts.length < 3 && (m = LAST.exec(text)); ) {
    const raw = m[1].trim();
    const cents = amountOf(raw.replace(/\s|CR|DR/gi, '').replace(/^\((.*)\)$/, '-$1').replace(/^(.*)[-−]$/, '-$1'));
    const start = m.index + m[0].indexOf(m[1]);
    if (cents === null) break;
    amounts.unshift({ cents: Math.abs(cents), minus: cents < 0 || /^\(/.test(raw), plus: /^\+/.test(raw), credit: /CR$/i.test(raw), left: line.at[start], right: line.at[start + m[1].length] });
    text = text.slice(0, start).trimEnd();
  }
  return { text: text.trim(), amounts };
}

const IN = /deposit|credit|addition|money in|payments? received|interest (paid|earned)/i;
const OUT = /withdrawal|debit|purchase|check|\bfees?\b|subtraction|money out|cash advance|electronic payment|interest charge|payments? made/i;
const COLUMNS = [['out', /withdrawals?|debits?|subtractions?|money out|payments?(?! and)|charges/i], ['in', /deposits?|credits?|additions?|money in/i], ['balance', /balance/i], ['amount', /amount/i]];

// A line of column names, like "Date Description Withdrawals Deposits Balance".
function columnsOf({ text, at }) {
  if (/\d/.test(text) || text.length > 140) return null;
  const found = COLUMNS.flatMap(([kind, words]) => { const m = words.exec(text); return m ? [{ kind, left: at[m.index], right: at[m.index + m[0].length] }] : []; });
  const kinds = found.map(({ kind }) => kind);
  if (kinds.includes('amount')) return /date|description/i.test(text) ? found.filter(({ kind }) => kind === 'amount' || kind === 'balance') : null;
  if (kinds.includes('out') && kinds.includes('in') && (kinds.includes('balance') || /\b(date|description)\b/i.test(text))) return found;
  return null;
}

// A heading, like "ATM and debit card withdrawals (continued)".
function headingOf(text) {
  const words = text.replace(/\(?continued.*$/i, '').replace(/[\s\d$,.()−-]+$/, '').trim();
  if (!words || words.length > 60 || words.split(/\s+/).length > 8 || /^total|[.:;?!]$/i.test(words)) return undefined;
  if (/daily.*balance|balance summary|balances? by/i.test(words)) return 'skip';
  const [goesIn, goesOut] = [IN.test(words), OUT.test(words)];
  if (goesIn && !/withdrawal|purchase|debits|debit card/i.test(words)) return 'in';
  if (goesOut) return goesIn ? null : 'out';
  return /^(account |transaction )?(activity|transactions?|details?|history)( details?| history)?$/i.test(words) ? null : undefined;
}

const near = (amount, column) => Math.min(Math.abs(amount.right - column.right), Math.abs(amount.left - column.left), Math.abs(amount.left + amount.right - column.left - column.right) / 2);
const SOUNDS_IN = /\b(deposit|payroll|direct dep|dir dep|refund|interest (paid|payment|earned)|(transfer|zelle|payment) from|credit (?!card))\b/i;
const EDGE = /^(beginning|starting|opening|previous|ending|closing|new|current)\s+(daily |statement )?balance|balance (forward|brought|last)/i;

// "Purchase authorized on 12/04" says nothing yet: the place is on the next line.
const bare = (text) => !/[a-z]{3}/i.test(text.replace(/\b(purchase|authorized|on|recurring|payment|card|debit|credit|check|checkcard|pos|visa|with|pin|ach|withdrawal|electronic|online|transaction|point|of|sale)\b/gi, ''));

// Returns the purchases, and whether they add up to the statement's own balances:
// true, false, or null when it doesn't give balances to check with.
export function readLines(lines, today) {
  const end = endOf(lines, today);
  const card = lines.some(({ text }) => /minimum payment|credit limit|available credit/i.test(text));
  const dated = (text) => {
    const [year, month, day] = dayParts(text);
    if (year) return iso(year, month, day);
    const date = iso(+end.slice(0, 4), month, day);
    return date && date > addDays(end, 5) ? iso(+end.slice(0, 4) - 1, month, day) : date;
  };

  const found = [];
  let heading = null, columns = null, balance = null, open = null, start = null, finish = null;
  const keep = (date, text, amounts) => {
    let amount = amounts[0], after = null, way = null;
    if (columns?.length) {
      const placed = amounts.map((each) => ({ ...each, kind: [...columns].sort((a, b) => near(each, a) - near(each, b))[0].kind }));
      const main = placed.find(({ kind }) => kind !== 'balance');
      after = placed.find(({ kind }) => kind === 'balance') ?? null;
      if (!main) return;
      amount = main;
      if (main.kind !== 'amount') way = main.kind;
    } else if (amounts.length > 1) after = amounts.at(-1);
    if (!amount.cents) return;
    const now = after && (after.minus ? -after.cents : after.cents);
    if (card) way = amount.minus || amount.credit ? 'in' : 'out';
    else {
      if (!way && now !== null && balance !== null && Math.abs(now - balance) === amount.cents) way = now < balance ? 'out' : 'in';
      way ??= heading ?? (amount.minus ? 'out' : amount.plus || amount.credit ? 'in' : null);
    }
    if (now !== null) balance = now;
    found.push({ date, text, cents: amount.cents, way, bare: bare(text) });
  };

  for (const line of lines) {
    const begins = STARTS.exec(line.text);
    const { text, amounts } = split(line);
    if (EDGE.test(text.replace(STARTS, ''))) {
      open = null;
      if (amounts.length) {
        const cents = amounts.at(-1).minus ? -amounts.at(-1).cents : amounts.at(-1).cents;
        if (/ending|closing|new|current/i.test(text)) finish ??= cents; else { start ??= cents; balance = cents; }
      }
      continue;
    }
    if (heading === 'skip' && begins) continue;

    // Checks are often listed several across: "1042 12/02 $700.00  1043 12/09 $50.00".
    const checks = [...line.text.matchAll(new RegExp(`(?:(\\d{3,6}) ?[*^]? +[*^]? ?(${DAY})|(${DAY}) +(\\d{3,6}) ?[*^]?) +(${MONEY})(?!\\S)`, 'gi'))];
    if (checks.length && !line.text.replace(new RegExp(checks.map((m) => m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'), '').replace(/[\s*^]/g, '')) {
      for (const m of checks) {
        const date = dated((m[2] ?? m[3]).trim()), cents = Math.abs(amountOf(m[5].replace(/[\s()]/g, '')) ?? 0);
        if (date && cents) found.push({ date, text: `CHECK ${m[1] ?? m[4]}`, cents, way: 'out' });
      }
      open = null;
      continue;
    }

    if (!begins && !amounts.length && found.at(-1)?.bare) {
      const last = found.at(-1);
      Object.assign(last, { text: `${last.text} ${text}`, bare: false });
      continue;
    }

    if (begins) {
      const date = dated(begins[1].trim());
      const words = text.slice(Math.min(begins[0].length, text.length)).trim();
      open = null;
      if (!date || !/[a-z]{2}/i.test(words)) continue;
      if (amounts.length) keep(date, words, amounts); else open = { date, words, more: 3 };
      continue;
    }
    const names = columnsOf(line);
    if (names) { columns = names; open = null; continue; }
    // Some banks put the amount a line or two under the date.
    if (open && amounts.length) { keep(open.date, `${open.words} ${text}`.trim(), amounts); open = null; continue; }
    const next = headingOf(line.text);
    if (next !== undefined && !/^total/i.test(text)) { heading = next; columns = null; open = null; continue; }
    if (open && --open.more) open.words += ` ${text}`; else open = null;
  }

  let unsure = false;
  for (const row of found) {
    if (row.way) continue;
    // Nothing on the page said which way it went, so the words have to.
    row.way = SOUNDS_IN.test(row.text) ? 'in' : 'out';
    unsure = true;
  }
  const total = (way) => found.reduce((sum, row) => sum + (row.way === way ? row.cents : 0), 0);
  const moved = card ? total('out') - total('in') : total('in') - total('out');
  const sure = start !== null && finish !== null ? start + moved === finish : unsure ? false : null;
  const rows = found.filter(({ way }) => way === 'out').map(({ date, text, cents }) => ({ date, name: text.replace(/\s+(debit|withdrawal)$/i, '').replace(/\s+/g, ' ').slice(0, 120), cents, pdf: true }));
  if (!rows.length) throw new Error('No purchases were found in that PDF. Try the CSV file from your bank instead.');
  return { rows, sure };
}
