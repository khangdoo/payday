// Reads a bank's download, sorts the spending, and finds bills that repeat.
// It all happens on this device. Money in is left out: this is about where it goes.
import { addDays, daysBetween } from './money.js';

export const CATEGORIES = {
  groceries: 'Groceries', eating: 'Eating out', gas: 'Gas and rides', home: 'Home and utilities', phone: 'Phone and internet',
  insurance: 'Insurance', health: 'Health', shopping: 'Shopping', fun: 'Subscriptions and fun', loans: 'Cards and loans',
  cash: 'Cash and people', fees: 'Bank fees', other: 'Everything else', moved: 'Not spending',
};

// Checked in order, so the more exact ones come first.
const KNOWN = [
  ['moved', /\b(PAID TO MY CARD|TRANSFER TO (SAV|CHK|CHECKING)|TO SAVINGS|SAVINGS TRANSFER|ONLINE TRANSFER|INTERNAL TRANSFER|ACORNS|ROBINHOOD|VANGUARD|FIDELITY INV|SCHWAB)/],
  ['fees', /\b(OVERDRAFT|MAINTENANCE FEE|SERVICE (FEE|CHARGE)|MONTHLY FEE|NSF|ATM FEE|NON-?SUFFICIENT|LATE FEE|FOREIGN TRANSACTION)/],
  ['cash', /\b(ATM|CASH WITHDRAWAL|ZELLE|VENMO|CASH APP|CASHAPP|APPLE CASH|WESTERN UNION|MONEYGRAM)\b/],
  ['eating', /\b(UBER ?\*? ?EATS|DOORDASH|GRUBHUB|POSTMATES|MCDONALD|BURGER KING|WENDY'?S|TACO BELL|CHIPOTLE|STARBUCKS|DUNKIN|SUBWAY|CHICK-?FIL|POPEYES|KFC|DOMINO'?S|PIZZA|PANDA EXPRESS|SONIC DRIVE|ARBY|IN-N-OUT|FIVE GUYS|JACK IN THE BOX|IHOP|DENNY|WAFFLE HOUSE|PANERA|RESTAURANT|CAFE|COFFEE|GRILL|DINER|BAKERY|TAQUERIA|SUSHI|PHO|BBQ|DELI|TST\*)/],
  ['groceries', /\b(GROCER|SUPERMARKET|KROGER|SAFEWAY|ALBERTSONS|PUBLIX|ALDI|TRADER JOE|WHOLE ?FOODS|WHOLEFDS|H-?E-?B|FOOD LION|WEGMANS|SPROUTS|WINCO|RALPHS|VONS|MEIJER|STOP & SHOP|SHOPRITE|GIANT|FOOD 4 LESS|SAVE A LOT|LIDL|INSTACART|COSTCO WHSE|SAMS ?CLUB|SAM'?S CLUB|99 RANCH|H MART|WAL-?MART|WM SUPERCENTER)/],
  ['gas', /\b(SHELL|CHEVRON|EXXON|MOBIL|ARCO|VALERO|TEXACO|MARATHON|SUNOCO|CITGO|PHILLIPS 66|CIRCLE K|7-ELEVEN|SPEEDWAY|WAWA|QUIKTRIP|QT \d|BUC-EE|RACETRAC|SHEETZ|FUEL|GAS STATION|COSTCO GAS|UBER|LYFT|PARKING|TOLL|E-?ZPASS|METRO|TRANSIT|MTA|AMTRAK|GREYHOUND|AUTOZONE|O'?REILLY|JIFFY LUBE|CAR WASH)/],
  ['insurance', /\b(GEICO|PROGRESSIVE|STATE FARM|ALLSTATE|USAA (P&C|INS)|LIBERTY MUTUAL|FARMERS INS|NATIONWIDE|LEMONADE|INSURANCE|INSUR)/],
  ['phone', /\b(VERIZON|VZWRLSS|AT&T|ATT\*|ATT BILL|T-?MOBILE|TMOBILE|CRICKET|METRO BY|BOOST MOBILE|MINT MOBILE|VISIBLE|XFINITY|COMCAST|SPECTRUM|COX COMM|FRONTIER COMM|CENTURYLINK|GOOGLE FI|INTERNET|WIRELESS)/],
  ['fun', /\b(NETFLIX|HULU|SPOTIFY|DISNEY ?PLUS|DISNEY\+|HBO|MAX\.COM|PARAMOUNT|PEACOCK|YOUTUBE|APPLE\.COM\/BILL|GOOGLE \*|AUDIBLE|PATREON|TWITCH|STEAM|PLAYSTATION|XBOX|NINTENDO|CINEMA|THEATRE|AMC |REGAL|TICKETMASTER|GYM|FITNESS|OPENAI|PRIME VIDEO|AMAZON PRIME|LOTTERY)/],
  ['home', /\b(RENT|APARTMENT|PROPERTY MGMT|PROPERTY MANAGEMENT|REALTY|MORTGAGE|HOA|ELECTRIC|ENERGY|POWER|PG&E|PGE|CON ?ED|EDISON|DUKE|WATER|SEWER|UTILITY|UTILITIES|NATURAL GAS|WASTE|HOME DEPOT|LOWE'?S|IKEA|STORAGE|LAUNDR)/],
  ['health', /\b(PHARMACY|CVS|WALGREENS|RITE AID|MEDICAL|HOSPITAL|CLINIC|DENTAL|DENTIST|DOCTOR|HEALTH|KAISER|QUEST DIAG|LABCORP|OPTOMETR|VISION)/],
  ['loans', /\b(CREDIT CARD|CARD PAYMENT|CRCARDPMT|CARD ONLINE|EPAYMENT|AUTOPAY PYMT|LOAN|LENDING|NAVIENT|NELNET|MOHELA|AFFIRM|KLARNA|AFTERPAY|AUTO FINANCE|CAPITAL ONE|DISCOVER|AMEX|SYNCHRONY|CITI CARD|BARCLAYCARD|FINANCIAL)/],
  ['shopping', /\b(AMAZON|AMZN|TARGET|BEST BUY|ROSS|MARSHALLS|TJ ?MAXX|T\.J\. MAXX|BURLINGTON|OLD NAVY|KOHL|MACY|NIKE|FOOT LOCKER|DOLLAR (TREE|GENERAL)|FAMILY DOLLAR|FIVE BELOW|EBAY|ETSY|WALMART\.COM|SHEIN|TEMU|SEPHORA|ULTA|GOODWILL|PETSMART|PETCO|CHEWY|COSTCO)/],
];

const NICE = [[/^(AMZN|AMAZON)/, 'Amazon'], [/^(WAL-?MART|WM SUPERCENTER)/, 'Walmart'], [/^(VZWRLSS|VERIZON)/, 'Verizon'], [/^(TMOBILE|T-MOBILE)/, 'T-Mobile'], [/^(ATT|AT&T)/, 'AT&T'], [/^UBER ?\*? ?EATS/, 'Uber Eats'], [/^MCDONALD/, 'McDonald’s'], [/^APPLE\.COM/, 'Apple'], [/^(WHOLEFDS|WHOLE ?FOODS)/, 'Whole Foods'], [/^PG&E|^PGE/, 'PG&E'], [/^GEICO/, 'Geico'], [/^CVS/, 'CVS'], [/^KFC/, 'KFC'], [/^H-?E-?B/, 'H-E-B'], [/^USAA/, 'USAA'], [/^IKEA/, 'IKEA'], [/^CHECK\b/, 'Check'], [/^ATM\b/, 'Cash from an ATM']];

// ---------- Reading the file ----------

export const amountOf = (text) => {
  const plain = String(text ?? '').replace(/[$\s,"+]/g, '').replace(/[−–]/g, '-');
  const parts = /^(\(|-)?(\d*)(?:\.(\d{1,2}))?(\)|-)?$/.exec(plain);
  if (!parts || (!parts[2] && !parts[3])) return null;
  const cents = Number(parts[2] || 0) * 100 + Number((parts[3] ?? '').padEnd(2, '0') || 0);
  return Number.isSafeInteger(cents) ? (parts[1] || parts[4] ? -cents : cents) : null;
};

export const iso = (year, month, day) => {
  const text = `${year < 100 ? 2000 + year : year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const date = new Date(`${text}T00:00Z`);
  return !Number.isNaN(+date) && date.toISOString().startsWith(text) ? text : null;
};
export const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
function dateOf(text, dayFirst) {
  const plain = String(text ?? '').trim();
  let parts = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?!\d{3}$)/.exec(plain);
  if (parts) return iso(+parts[1], +parts[2], +parts[3]);
  parts = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/.exec(plain);
  if (parts) return dayFirst ? iso(+parts[3], +parts[2], +parts[1]) : iso(+parts[3], +parts[1], +parts[2]);
  parts = /^([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})/i.exec(plain) ?? null;
  return parts && MONTHS.includes(parts[1].toLowerCase()) ? iso(+parts[3], MONTHS.indexOf(parts[1].toLowerCase()) + 1, +parts[2]) : null;
}

function cellsOf(text) {
  const start = text.slice(0, 2000);
  const between = [',', '\t', ';'].sort((a, b) => start.split(b).length - start.split(a).length)[0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; }
    else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === between || c === '\n') { rows.at(-1).push(cell.trim()); cell = ''; if (c === '\n') rows.push([]); }
    else if (c !== '\r') cell += c;
  }
  rows.at(-1).push(cell.trim());
  return rows.filter((row) => row.some(Boolean));
}

function fromCsv(text) {
  const rows = cellsOf(text);
  const find = (head, ...patterns) => { for (const p of patterns) { const i = head.findIndex((cell) => p.test(cell)); if (i >= 0) return i; } return -1; };
  let at = rows.slice(0, 25).findIndex((row) => row.some((c) => /\bdate\b/i.test(c)) && row.some((c) => /amount|debit|withdraw|money out|paid out/i.test(c)));
  let col, body;
  if (at >= 0) {
    const head = rows[at];
    col = {
      date: find(head, /^(transaction|trans\.?) date/i, /^date/i, /date/i),
      out: find(head, /debit|withdraw|money out|paid out/i),
      amount: find(head, /amount/i),
      name: find(head, /description/i, /^(name|payee|merchant)/i, /memo|details|transaction$/i),
      kind: find(head, /^(transaction )?type$/i, /credit.*debit|debit.*credit|dr.*cr/i, /^details$/i),
    };
    if (col.kind === col.out) col.out = -1;
    body = rows.slice(at + 1);
  } else {
    // Some banks send no headings. The columns can be told apart by what's in them.
    body = rows.filter((row) => dateOf(row[0]) && row.length > 2);
    const wide = Math.max(0, ...body.map((row) => row.length));
    const every = (test) => [...Array(wide).keys()].find((i) => i && body.every((row) => test(row[i] ?? '')));
    const longest = [...Array(wide).keys()].slice(1).map((i) => [body.filter((row) => /[a-z]{3}/i.test(row[i] ?? '')).reduce((sum, row) => sum + row[i].length, 0), i]).sort((a, b) => b[0] - a[0])[0];
    col = { date: 0, out: -1, amount: every((cell) => amountOf(cell) !== null) ?? -1, name: longest?.[0] ? longest[1] : -1, kind: -1 };
  }
  if (col.date < 0 || col.name < 0 || (col.out < 0 && col.amount < 0)) return [];
  const dayFirst = body.some((row) => /^(1[3-9]|2\d|3[01])[-/.]\d{1,2}[-/.]\d/.test(row[col.date] ?? ''));
  const found = body.map((row) => {
    const kind = col.kind >= 0 ? row[col.kind] ?? '' : '';
    const paid = col.out >= 0 ? amountOf(row[col.out]) : amountOf(row[col.amount]);
    return { date: dateOf(row[col.date], dayFirst), name: row[col.name], amount: paid, kind: /debit|^dr\b|withdraw|sale|purchase|check/i.test(kind) ? 'out' : /credit|^cr\b|deposit/i.test(kind) ? 'in' : '' };
  }).filter((row) => row.date && row.amount);
  if (col.out >= 0) return found.map((row) => ({ ...row, cents: Math.abs(row.amount) }));
  // Most banks write money out as a minus. If none do, the type column says which way it went.
  const minus = found.some((row) => row.amount < 0);
  return found.filter((row) => (minus ? row.amount < 0 : row.kind !== 'in')).map((row) => ({ ...row, cents: Math.abs(row.amount) }));
}

// The format money apps use (.ofx, .qfx, .qbo).
function fromOfx(text) {
  return text.split(/<STMTTRN>/i).slice(1).map((part) => {
    const get = (tag) => new RegExp(`<${tag}>([^<\r\n]*)`, 'i').exec(part)?.[1].trim().replace(/&amp;/g, '&') ?? '';
    const amount = amountOf(get('TRNAMT'));
    return { date: dateOf(get('DTPOSTED').slice(0, 8)), name: get('NAME') || get('MEMO'), amount, cents: Math.abs(amount ?? 0) };
  }).filter((row) => row.date && row.amount < 0);
}

// Returns the money that went out, or throws with words that say what to do.
export function readStatement(text) {
  if (text.startsWith('PK')) throw new Error('That’s an Excel file. Look for a CSV or PDF download at your bank instead.');
  const plain = text.replace(/^\uFEFF/, '');
  const rows = (/<STMTTRN>/i.test(plain) ? fromOfx(plain) : fromCsv(plain)).filter((row) => row.name).map(({ date, name, cents }) => ({ date, name: name.replace(/\s+/g, ' ').slice(0, 120), cents }));
  if (!rows.length) throw new Error('There’s no spending in that file that this can read. Try a CSV file of your checking activity.');
  return rows;
}

// ---------- Sorting it ----------

// "POS DEBIT 0412 SHELL OIL 57444 LOS ANGELES CA" is just Shell Oil.
export function merchant(raw) {
  let text = raw.toUpperCase().replace(/\s+/g, ' ').trim();
  const check = /^CHECK\s*#?\s*\d*$/.test(text);
  if (check) return 'Check';
  const front = /^(PURCHASE AUTHORIZED ON|(RECURRING )?CARD PURCHASE( WITH PIN)?|RECURRING PAYMENT AUTHORIZED ON|BILL PAYMENT|BILL PAY|ONLINE PAYMENT|DEBIT CARD|CHECK ?CARD|POINT OF SALE|POS|DEBIT|VISA|MASTERCARD|PURCHASE|RECURRING|PAYMENT TO|PAYMENT|WITHDRAWAL( FROM)?|ACH|PREAUTHORIZED|EXTERNAL|SQ ?\*|TST ?\*|PAYPAL ?\*|PP ?\*|SP |\d{1,2}[/-]\d{1,2}([/-]\d{2,4})?|\d{4,})[\s:*-]*/;
  while (front.test(text) && text.replace(front, '').length > 2) text = text.replace(front, '');
  const nice = NICE.find(([pattern]) => pattern.test(text));
  if (nice) return nice[1];
  text = text.replace(/(\w{3})\.(COM|NET|ORG)\b.*$/, '$1').replace(/\s(DES|INDN|PPD|WEB|CO|TEL|CCD|TRN|REF|CONF)\s?(ID)?\s?[:#].*$/, '').replace(/(.{3})\*.*$/, '$1').replace(/\s+(#|NO\.? ?|STORE ?)?\d[\d-]{2,}.*$/, '').replace(/\s*#.*$/, '').replace(/[^A-Z0-9&'’.\- ]/g, ' ').replace(/\s+/g, ' ').trim();
  const short = text.split(' ').slice(0, 3).join(' ') || raw.trim();
  return short.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
}

export const categoryOf = (raw, rules = {}) => rules[merchant(raw)] ?? KNOWN.find(([, pattern]) => pattern.test(raw.toUpperCase()))?.[0] ?? 'other';

const KEEP_DAYS = 400;
const keyOf = (row) => row.bank ?? `${row.date}|${row.cents}|${row.name}`;
const source = (row) => (row.bank ? 'bank' : row.pdf ? 'pdf' : 'file');

// Adds a newer file to what's here. Files often overlap, so a purchase in both counts once,
// but two equal purchases on one day in the same file are two.
export function addRows(old, fresh) {
  const count = (rows) => rows.reduce((all, row) => all.set(keyOf(row), (all.get(keyOf(row)) ?? 0) + 1), new Map());
  const have = count(old), extra = [];
  const missing = fresh.filter((row) => {
    const left = have.get(keyOf(row)) ?? 0;
    if (left) have.set(keyOf(row), left - 1);
    return !left;
  });
  // A PDF or a connected bank words a purchase differently than a CSV does, and may date it a few days
  // apart, so between them only the amount and the rough date can match.
  const spare = old.filter((row) => { const left = have.get(keyOf(row)); if (left) have.set(keyOf(row), left - 1); return left; });
  for (const row of missing) {
    const same = spare.findIndex((each) => source(each) !== source(row) && each.cents === row.cents && Math.abs(daysBetween(each.date, row.date)) <= 3);
    if (same >= 0) spare.splice(same, 1); else extra.push(row);
  }
  const rows = [...old, ...extra].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return { rows: rows.filter((row) => row.date > addDays(rows[0].date, -KEEP_DAYS)), added: extra.length };
}

// Whole dollars that still add up to the whole-dollar total.
function wholeDollars(parts) {
  const total = Math.round(parts.reduce((sum, part) => sum + part.cents, 0) / 100);
  let missing = total - parts.reduce((sum, part) => sum + Math.floor(part.cents / 100), 0);
  const order = [...parts].sort((a, b) => (b.cents % 100) - (a.cents % 100));
  const up = new Set(order.filter(() => missing-- > 0));
  return { total: total * 100, parts: parts.map((part) => ({ ...part, shown: (Math.floor(part.cents / 100) + (up.has(part) ? 1 : 0)) * 100 })) };
}

// The first day of the month that ends on this date. A whole month holds every
// monthly bill exactly once, which 30 days doesn't.
function monthTo(date) {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0)); // the end of the month before
  return addDays(iso(last.getUTCFullYear(), last.getUTCMonth() + 1, Math.min(day, last.getUTCDate())), 1);
}

// The last month in the file, by category, biggest first.
export function byCategory({ rows, rules }) {
  const to = rows[0].date, oldest = rows.at(-1).date;
  const from = monthTo(to) < oldest ? oldest : monthTo(to);
  const sorted = rows.map((row) => ({ ...row, who: merchant(row.name), category: categoryOf(row.name, rules) }));
  const recent = sorted.filter((row) => row.date >= from);
  const groups = Object.keys(CATEGORIES).map((key) => {
    const mine = recent.filter((row) => row.category === key);
    const places = [...new Set(mine.map((row) => row.who))].map((who) => {
      const times = mine.filter((row) => row.who === who);
      return { who, times: times.length, cents: times.reduce((sum, row) => sum + row.cents, 0) };
    }).sort((a, b) => b.cents - a.cents);
    return { key, places, cents: mine.reduce((sum, row) => sum + row.cents, 0) };
  }).filter((group) => group.cents);
  const { total, parts } = wholeDollars(groups.filter((group) => group.key !== 'moved').sort((a, b) => b.cents - a.cents));
  const before = monthTo(addDays(from, -1));
  const last = oldest <= before && from === monthTo(to)
    ? sorted.filter((row) => row.date >= before && row.date < from && row.category !== 'moved').reduce((sum, row) => sum + row.cents, 0) : null;
  return { from, to, total, groups: parts, moved: groups.find((group) => group.key === 'moved') ?? null, last };
}

// ---------- Bills that repeat ----------

const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
const NOT_BILLS = new Set(['groceries', 'eating', 'gas', 'fees', 'moved', 'shopping']);

// The usual day. Banks post late on weekends, so between two days it's the earlier
// one, which is never short. The 31st and the 1st are neighbors, not a month apart.
function usualDay(dates) {
  const days = dates.map((date) => Number(date.slice(8)));
  const wraps = Math.max(...days) - Math.min(...days) > 15;
  const line = days.map((day) => (wraps && day < 15 ? day + 31 : day)).sort((a, b) => a - b);
  const day = line[Math.floor((line.length - 1) / 2)];
  return day > 31 ? day - 31 : day;
}

function monthly(rows, newest) {
  if (rows.length < 2 || daysBetween(rows[0].date, newest) > 40) return null;
  const gaps = rows.slice(1).map((row, i) => daysBetween(row.date, rows[i].date));
  if (!gaps.every((gap) => gap >= 25 && gap <= 36)) return null;
  const usual = middle(rows.map((row) => row.cents));
  if (!rows.every((row) => Math.abs(row.cents - usual) <= usual * 0.35)) return null;
  const last = rows.slice(0, 3).map((row) => row.cents);
  const varies = Math.max(...last) - Math.min(...last) > usual * 0.02;
  // A bill that changes uses the highest of the last three, so it isn't short.
  return { amount: varies ? Math.max(...last) : last[0], varies, dueDay: usualDay(rows.map((row) => row.date)), paid: rows[0].date, times: rows.length };
}

// Rows are newest first. A place can hold more than one bill, like two
// subscriptions through Apple, so equal amounts are also tried on their own.
export function repeating({ rows, rules, no = [] }) {
  const places = new Map();
  for (const row of rows) {
    const who = merchant(row.name);
    if (!NOT_BILLS.has(categoryOf(row.name, rules)) && !no.includes(who)) places.set(who, [...(places.get(who) ?? []), row]);
  }
  return [...places].flatMap(([who, mine]) => {
    const whole = monthly(mine, rows[0].date);
    if (whole) return [{ name: who, who, ...whole }];
    const amounts = [...new Set(mine.map((row) => row.cents))];
    return amounts.map((cents) => monthly(mine.filter((row) => row.cents === cents), rows[0].date)).filter(Boolean).map((bill) => ({ name: who, who, ...bill }));
  }).sort((a, b) => b.amount - a.amount);
}

// The ones that aren't on the list yet, by name, or by amount and day.
export function newBills(found, bills) {
  const near = (a, b) => Math.min(Math.abs(a - b), 31 - Math.abs(a - b)) <= 4;
  const on = (bill) => bills.some((b) => {
    if (b.guess || b.date) return false;
    if (b.who === bill.who && Math.abs(b.amount - bill.amount) <= bill.amount * 0.35) return true;
    const [x, y] = [b.name.toLowerCase(), bill.name.toLowerCase()];
    return x === y || (Math.min(x.length, y.length) > 3 && (x.includes(y) || y.includes(x))) || (Math.abs(b.amount - bill.amount) <= bill.amount * 0.15 && near(b.dueDay, bill.dueDay));
  });
  return found.filter((bill) => !on(bill));
}

// What a found bill looks like on the list. `who` ties it to the bank's name for it,
// even after it's renamed. `auto` means nobody has changed it by hand, so a newer
// file may keep its amount and day up to date.
export const asBill = ({ name, who, amount, dueDay }, id) => ({ id, name, amount, dueDay, who, auto: true });

// Puts every bill that repeats on the list, and updates the ones that came from here.
export function setBills(bills, spending, newId) {
  const found = repeating(spending);
  const changed = [];
  const left = [...found];
  const kept = bills.map((bill) => {
    if (!bill.who) return bill;
    const closest = left.filter((each) => each.who === bill.who).sort((a, b) => Math.abs(a.amount - bill.amount) - Math.abs(b.amount - bill.amount))[0];
    if (!closest) return bill;
    left.splice(left.indexOf(closest), 1);
    if (!bill.auto) return bill;
    if (closest.amount === bill.amount && closest.dueDay === bill.dueDay) return bill;
    changed.push({ id: bill.id, was: bill.amount, day: bill.dueDay });
    return { ...bill, amount: closest.amount, dueDay: closest.dueDay };
  });
  const fresh = newBills(left, kept);
  const added = fresh.map((bill) => ({ ...asBill(bill, newId()), paid: bill.paid }));
  return { bills: [...kept, ...added.map(({ paid, ...bill }) => bill)], added, changed };
}
