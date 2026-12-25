// Moves the slip. One number, `p`, says how far along it is: 0 is the whole
// paycheck, each bill is one step, and the last step turns what's left into the
// instruction. Everything is drawn from `p`, so it can stop, go back or be caught
// at any point. The words and amounts come from payday-flow.js.
import { formatMoney } from './money.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x));
const part = (x, from, to) => clamp((x - from) / (to - from));

const BILL = 84;           // finger travel, in pixels, that takes out one bill
const LET_GO = 9;          // how far a finger moves before a tap becomes a drag
const FLICK = 5;           // bills per second that count as "all the way"
const READ_FIRST = 0.5;    // seconds the whole paycheck stays still before it plays
const SPRING = 0.55;       // seconds. No bounce.
const DOUBLE_TAP = 400;    // a second tap this soon was meant for the last screen

// `screen` holds the drawn step. `play` runs the slip; without it, the finished
// answer shows at once. `onReady` runs each time the answer can be used.
// Returns a function that stops it.
export function startSlip(screen, slip, { play, onReady }) {
  const $ = (selector) => screen.querySelector(selector);
  const tear = $('.tear'), sheet = $('.sheet'), first = $('.bit.first'), answer = $('.last');
  const count = $('.count'), digits = $('.count .big'), guide = $('.guide');
  const [whatsLeft, move] = $('.lead').children;
  const bits = [...sheet.querySelectorAll('li')];
  const inside = [...answer.querySelectorAll('h1 > .words:last-child, .result, .why, .rest, .bottom')];
  const { bills, total, left, to } = slip;
  const n = bills.length;
  const end = n + 1;
  const rests = [...bills.keys(), end];

  let p = play && !still.matches ? 0 : end;
  let speed = 0, target = null, playing = false, last = 0, frame = 0, wait = 0;

  // ---------- Size ----------

  let topHeight = 0, small = 1, far = 1, fits = true;
  const startText = formatMoney(total);
  const endText = formatMoney(to ?? left);
  const fontSize = (text) => {
    digits.style.setProperty('--digits', text.length);
    return parseFloat(getComputedStyle(digits).fontSize);
  };

  function measure() {
    small = fontSize(startText) / fontSize(endText);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const all = sheet.offsetHeight;
    const head = count.offsetHeight + 4;
    const room = all - head;
    // Height is the bill's share of the paycheck. One too thin for its name gets a line.
    const line = 1.5 * rem;
    const heights = bills.map((bill) => bill.amount / total * room);
    const add = heights.reduce((sum, h) => sum + Math.max(0, line - h), 0);
    const spare = heights.reduce((sum, h) => sum + Math.max(0, h - line), 0) + left / total * room;
    const shrink = 1 - add / spare;
    let y = all;
    bits.forEach((bit, i) => {
      const h = heights[i] <= line ? line : line + (heights[i] - line) * shrink;
      const bottom = Math.round(y);
      y -= h;
      Object.assign(bit.style, { top: `${Math.round(y)}px`, height: `${bottom - Math.round(y)}px`, zIndex: n - i });
    });
    topHeight = Math.round(y);
    first.style.height = `${topHeight}px`;
    far = innerHeight;
    // With very large text the bills can't fit on one sheet, so the answer shows
    // right away. "Show bills" lists them at any size.
    const scrolls = document.documentElement.scrollHeight > innerHeight + 1;
    fits = room > 0 && add < spare && !scrolls
      && bits.every((bit) => bit.querySelector('.name').offsetHeight <= bit.offsetHeight + 1);
    if (!fits) { hold(); p = end; }
    answer.style.touchAction = fits ? 'none' : '';
  }

  // ---------- Draw everything from p ----------

  // A bill follows the finger at first, then its own weight takes over.
  const fall = (t, i) => `translate3d(0, ${t * BILL + t ** 3 * far}px, 0) rotate(${(i % 2 ? -7 : 7) * t * t}deg)`;

  function draw() {
    const at = clamp(p, 0, end);
    let sum = total;
    bits.forEach((bit, i) => {
      const t = clamp(at - i);
      sum -= bills[i].amount * clamp(t * 1.25);
      // Past the start the paper gives a little, then springs back.
      bit.style.transform = i === 0 && p < 0 ? `translate3d(0, ${p * 14}px, 0)` : fall(t, i);
      bit.style.visibility = t === 1 ? 'hidden' : '';
    });

    const grow = clamp(at - n);
    const done = grow === 1;
    if (grow && to !== null) sum = left + (to - left) * grow;
    digits.textContent = done ? endText : at === n ? formatMoney(left) : formatMoney(Math.round(sum / 100) * 100);
    digits.style.transform = `scale(${small + (1 - small) * grow})`;
    count.style.color = grow > 0.15 ? 'var(--copy-ink)' : '';
    // On an ending without an amount to move, the number makes way for the words.
    count.style.opacity = to === null ? 1 - part(grow, 0, 0.35) : 1;
    whatsLeft.style.opacity = 1 - part(grow, 0, 0.3);
    move.style.opacity = to === null ? 0 : part(grow, 0.3, 0.7);
    guide.style.opacity = 1 - part(grow, 0, 0.3);

    answer.style.visibility = grow ? '' : 'hidden';
    answer.style.opacity = part(grow, 0, 0.3);
    answer.style.clipPath = done ? '' : `inset(0 0 ${(answer.offsetHeight - topHeight) * (1 - grow)}px 0 round 6px)`;
    inside.forEach((el, i) => {
      el.style.opacity = done ? '' : part(grow, 0.35 + i * 0.08, 0.7 + i * 0.08);
      el.style.transform = done ? '' : `translateY(${(1 - grow) * 14}px)`;
    });
    // The moving number and the real, tappable one are the same size in the same
    // place, so they trade places once everything is still.
    screen.toggleAttribute('data-moving', !done);
  }

  let ready = null;
  function show() {
    draw();
    // The answer works as soon as it can be read, not when the motion ends.
    const now = p > n + 0.6;
    if (now === ready) return;
    ready = now;
    answer.inert = !now;
    sheet.inert = guide.inert = now;
    screen.toggleAttribute('data-ready', now);
    if (now) onReady();
  }

  // ---------- Motion ----------

  function tick(time) {
    const dt = Math.min(0.032, Math.max(0, time - last) / 1000);
    last = time;
    if (playing && wait > 0) wait -= dt;
    else if (playing) {
      // Bigger bills take a little longer to go.
      const bill = bills[Math.floor(p)];
      if (bill) speed = 1 / (0.4 + 0.35 * bill.amount / total);
      p += speed * dt;
      if (p >= n) { playing = false; target = end; }
    } else if (target !== null) {
      // It starts from wherever the paper is, at the speed it's already moving.
      const w = 2 * Math.PI / SPRING;
      for (let i = 0; i < 4; i++) {
        speed += (w * w * (target - p) - 2 * w * speed) * dt / 4;
        p += speed * dt / 4;
      }
      if (Math.abs(target - p) < 0.003 && Math.abs(speed) < 0.05) { p = target; target = null; speed = 0; }
    }
    show();
    frame = playing || target !== null ? requestAnimationFrame(tick) : 0;
  }
  function run() { if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  function hold() { playing = false; target = null; cancelAnimationFrame(frame); frame = 0; }
  function go(place) {
    playing = false;
    if (still.matches || !fits) { hold(); p = place; speed = 0; return show(); }
    target = place;
    run();
  }

  // ---------- Fingers ----------

  let touch = null, dragged = false;
  const startedAt = performance.now();
  const nearest = (x) => rests.reduce((best, rest) => (Math.abs(rest - x) < Math.abs(best - x) ? rest : best));

  const TAP = 250; // held longer than this, it's a pause to read, not a tap

  function down(event) {
    dragged = false;
    if (event.button || touch || !fits || still.matches || event.target.closest('.guide')) return;
    if (screen.hasAttribute('data-bills')) return;
    touch = { id: event.pointerId, time: event.timeStamp, x: event.clientX, y: event.clientY, from: p, trail: [], was: { playing, target, speed } };
    hold(); // caught, wherever it is
  }

  function drag(event) {
    if (event.pointerId !== touch?.id) return;
    const pull = event.clientY - touch.y;
    if (!dragged) {
      if (Math.hypot(event.clientX - touch.x, pull) < LET_GO) return;
      dragged = true;
      touch.start = pull; // so the paper doesn't jump when the drag begins
      tear.setPointerCapture(touch.id);
      $('.hint').textContent = 'Drag up or down';
    }
    p = Math.min(end, touch.from + (pull - touch.start) / BILL);
    if (p < 0) p /= 1 - p; // resists past the start
    touch.trail = [...touch.trail.filter((dot) => event.timeStamp - dot.time < 90), { time: event.timeStamp, p }];
    show();
  }

  function up(event) {
    if (event.pointerId !== touch?.id) return;
    const { trail, was, time: began } = touch;
    touch = null;
    if (!dragged) {
      // A tap skips to the answer. One left over from the last screen doesn't.
      if (event.type === 'pointerup' && performance.now() - startedAt > DOUBLE_TAP) return go(event.timeStamp - began < TAP ? end : nearest(p));
      ({ playing, target, speed } = was);
      return playing || target !== null ? run() : undefined;
    }
    const time = event.timeStamp - (trail[0]?.time ?? 0);
    speed = trail.length > 1 ? (trail.at(-1).p - trail[0].p) / time * 1000 : 0;
    go(speed > FLICK ? end : speed < -FLICK ? 0 : nearest(p + speed * 0.12));
  }

  // Letting go of a drag over a button must not press it.
  function click(event) {
    if (dragged && event.detail) { dragged = false; event.stopPropagation(); event.preventDefault(); }
    else if (event.target.closest('[data-finish]')) go(end);
  }

  const events = { pointerdown: down, pointermove: drag, pointerup: up, pointercancel: up };
  for (const [type, act] of Object.entries(events)) tear.addEventListener(type, act);
  tear.addEventListener('click', click, true);
  const watcher = new ResizeObserver(() => { measure(); show(); });

  measure();
  show();
  watcher.observe(screen);
  if (p === 0) { playing = true; wait = READ_FIRST; run(); }
  return () => { hold(); watcher.disconnect(); };
}

// The piece just moved drops away like the bills did, showing what's under it.
export function dropAway(piece, over) {
  if (still.matches) return;
  piece.classList.add('gone');
  piece.inert = true;
  piece.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  over.append(piece);
  piece.animate(
    Array.from({ length: 13 }, (_, i) => i / 12).map((t) => ({ transform: `translateY(${t * BILL + t ** 3 * innerHeight}px) rotate(${5 * t * t}deg)` })),
    { duration: 420, fill: 'forwards' },
  ).finished.then(() => piece.remove(), () => {});
}
