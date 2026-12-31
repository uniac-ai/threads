// The prompt goes to the clipboard, and a thousand agents work together: each square is one of them, and stands with whom it works for.
const PROMPT = 'Set up Uniac Threads on this machine — read https://threads.uniac.ai/agents.md';
for (const button of document.querySelectorAll('[data-copy]')) {
  const words = button.textContent;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(PROMPT);
      button.textContent = 'Copied';
    } catch {
      getSelection().selectAllChildren(button.closest('.prompt').querySelector('.prompt__text'));
      button.textContent = 'Selected, now copy it';
    }
    setTimeout(() => { button.textContent = words; }, 2500);
  });
}

const AREAS = {
  storefront: 'home product cart account wording languages pictures access', checkout: 'address tax vouchers invoices currencies fraud receipts totals',
  payments: 'cards transfers refunds payouts ledger disputes wallets reports', search: 'index ranking filters spelling suggest similar synonyms trends',
  catalog: 'import prices stock sizes reviews brands photos quality', mobile: 'ios android push offline scanner updates tablets crashes',
  shipping: 'labels carriers tracking returns warehouse customs pickup packing', data: 'events pipelines boards forecasts trials privacy exports costs',
  platform: 'deploys databases network logs alerts secrets builds capacity', security: 'login rights packages audits scans tokens incidents patches',
  support: 'inbox answers chat claims phone guides sellers feedback', growth: 'campaigns newsletter partners referrals landing seasons social press',
};
const DOES = ['api', 'tests', 'speed', 'errors', 'design', 'data', 'docs', 'release', 'alerts', 'cleanup'];
const QUESTIONS = [
  ['checkout', 'invoices', 'May the tax on each line go live today?', ['Yes', 'Only for new orders', 'Not yet']],
  ['payments', 'refunds', '14 customers paid twice on Tuesday. May I pay them back today?', ['Yes', 'Let me see the letter first']],
  ['shipping', 'carriers', 'The contract with the parcel service ends on Friday. Which one follows?', ['The same for a year', 'The new one']],
  ['catalog', 'catalog', 'Three suppliers raise their prices in January. Do ours follow?', ['Follow them', 'Keep ours until spring']],
  ['platform', 'deploys', 'The new checkout is ready. How does it go out?', ['To everybody', 'To one in ten first', 'Not this week']],
  ['growth', 'newsletter', 'Which letter goes out on Thursday?', ['The gift guide', 'The winter sale']],
  ['storefront', 'languages', 'The shop is through in Polish. Shall it open there?', ['Open it', 'After the holidays']],
  ['search', 'ranking', 'New products come first for a week. Shall that stay?', ['Keep it', 'Back to before']],
  ['support', 'phone', 'Calls doubled since Monday. May I put the answer onto the front page?', ['Yes', 'Show it to me first']],
  ['data', 'data', 'The forecasts need twice the machines before the sale. May I add them?', ['For two weeks', 'No, wait longer for them']],
  ['security', 'packages', 'One package has a new owner. Do we stay with it?', ['Stay', 'Move away']],
];
const [INK, WHITE, YELLOW, BLUE, THREAD] = ['#0a0a0a', '#ffffff', '#ffd21e', '#2358f0', '#a9a597'];
const [ON, WAITS, YOU] = ['works', 'waits for another agent', 'waits for you'];
const MOST = 6;

const area = document.querySelector('.field__area');
const [canvas, tag] = [area.querySelector('canvas'), area.querySelector('.field__tag')];
const count = document.querySelector('[data-waits]');
const words = document.querySelector('[data-waits-words]');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// You are the first of the thousand. 12 areas work for you, 96 teams for these, and all others in the teams.
let number = 1;
const agent = (name, level, up, i) => ({ id: `A${++number}`, name, level, up, i, below: [], state: Math.random() < 0.19 ? WAITS : ON });
const areas = Object.keys(AREAS).map((name, i) => agent(name, 1, undefined, i));
const teams = areas.flatMap((one) => (one.below = AREAS[one.name].split(' ').map((name, i) => agent(name, 2, one, i))));
// 9 to a team are 27 short of the thousand: they go where the name leaves room for one more.
const roomy = new Set([...teams].sort((a, b) => a.name.length - b.name.length).slice(0, 27));
for (const team of teams) team.below = DOES.slice(0, roomy.has(team) ? 10 : 9).map((does, i) => agent(`${team.name}-${does}`, 3, team, i));
const levels = [areas, teams, teams.flatMap(({ below }) => below)];
const everyone = levels.flat();
const areaOf = (one) => (one.up ? areaOf(one.up) : one);

// Where each one stands. An area is a card: its teams are rows, and those who work in a team end at the card's right side.
const base = document.createElement('canvas');   // cards, lines and names, which stay as they are
let across; let wide; let row; let pad; let pitch; let font; let context; let scale;
let sizes = []; let corners = []; let center;
const YOUR = 36;
const spot = (one) => {
  const [x, y] = corners[areaOf(one).i];
  if (one.level === 1) return [x + pad + sizes[1] / 2, y + row * 1.12];
  const line = y + row * (2.55 + (one.level === 2 ? one : one.up).i);
  return one.level === 2 ? [x + pad + sizes[1] / 2, line] : [x + wide - pad - sizes[3] / 2 - (one.up.below.length - 1 - one.i) * pitch, line];
};
const above = (one) => corners[areaOf(one).i][1] - 14;   // the line over a row of cards, from which each card hangs

function measure() {
  const width = area.clientWidth;
  if (!width) return;
  across = width > 1080 ? 6 : width > 760 ? 4 : 2;
  const between = across === 2 ? 12 : 18;
  wide = (width - between * (across - 1)) / across;
  font = Math.min(16, Math.max(12, wide * 0.063));
  row = font * 1.26;
  pad = across === 2 && wide < 220 ? 8 : 11;
  sizes = [YOUR, font * 1.05, font * 0.74, 0];
  context = canvas.getContext('2d');
  context.font = `400 ${font}px "Space Grotesk", sans-serif`;
  const longest = Math.max(...teams.map((team) => context.measureText(team.name).width));
  pitch = Math.floor(Math.min(row * 0.8, (wide - pad * 2 - sizes[1] - longest - 10) / 9) * 2) / 2;
  sizes[3] = pitch - (pitch > 9 ? 2.5 : 2);
  const high = row * 10.45;
  center = Math.round(width / 2);
  corners = areas.map((_, i) => [(i % across) * (wide + between), YOUR + 30 + Math.floor(i / across) * (high + 28)]);
  const height = Math.ceil(corners.at(-1)[1] + high + 2);
  scale = Math.min(devicePixelRatio || 1, 2);
  for (const one of [canvas, base]) Object.assign(one, { width: Math.round(width * scale), height: Math.round(height * scale) });
  canvas.style.height = `${height}px`;
  const paint = base.getContext('2d');
  context.scale(scale, scale); paint.scale(scale, scale);
  const stroke = (color, thick, ways) => { paint.strokeStyle = color; paint.lineWidth = thick; paint.beginPath(); for (const [from, ...on] of ways) { paint.moveTo(...from); for (const to of on) paint.lineTo(...to); } paint.stroke(); };
  stroke(INK, 2, areas.map((one) => [[center, YOUR], [center, above(one)], [spot(one)[0], above(one)], [spot(one)[0], above(one) + 14]]));
  for (const [x, y] of corners) { paint.fillStyle = WHITE; paint.fillRect(x + 1, y, wide - 2, high); paint.strokeStyle = INK; paint.lineWidth = 2; paint.strokeRect(x + 1, y, wide - 2, high); }
  stroke(INK, 1.2, areas.map((one) => [spot(one), spot(one.below.at(-1))]));
  stroke(THREAD, 1, teams.map((one) => [spot(one.below[0]), spot(one.below.at(-1))]));
  paint.fillStyle = INK; paint.textBaseline = 'middle';
  for (const one of [...areas, ...teams]) {
    const [x, y] = spot(one);
    paint.font = one.level === 1 ? `700 ${font * 1.24}px "Space Grotesk", sans-serif` : `400 ${font}px "Space Grotesk", sans-serif`;
    paint.fillText(one.name, x + sizes[1] / 2 + (one.level === 1 ? 7 : 5), y + 1);
  }
  for (const { button, agent: one } of asked) put(button, one);
  draw();
}

// From one to another one the way goes over those whom they work for, and to you over the line at the top.
// Along a team it runs below the row, so that the name stays free.
function wayBetween(from, to) {
  const start = (one) => { const [x, y] = spot(one); return one.level === 3 ? [[x, y], [x, y + row / 2], [spot(one.up)[0], y + row / 2]] : [[x, y]]; };
  const [a, up] = [start(from), above(from)];
  if (!to) return [...a, [a.at(-1)[0], up], [center, up], [center, YOUR]];
  const [b, over] = [start(to).reverse(), above(to)];
  if (from.level === 3 && from.up === to.up) return [...a.slice(0, 2), ...b.slice(1)];
  if (areaOf(from) === areaOf(to)) return [...a, ...b];
  return [...a, [a.at(-1)[0], up], ...(up === over ? [] : [[center, up], [center, over]]), [b[0][0], over], ...b];
}
function trace(way, start, end) {   // the part of a way between two shares of its length
  const lengths = way.slice(1).map(([x, y], i) => Math.abs(x - way[i][0]) + Math.abs(y - way[i][1]));
  const total = lengths.reduce((sum, one) => sum + one, 0);
  let done = 0;
  context.beginPath();
  lengths.forEach((length, i) => {
    const [a, b] = [Math.max(start * total, done), Math.min(end * total, done + length)];
    const at = (d) => way[i].map((v, k) => v + (way[i + 1][k] - v) * ((d - done) / (length || 1)));
    if (b > a) { context.moveTo(...at(a)); context.lineTo(...at(b)); }
    done += length;
  });
  context.stroke();
}

const talks = [];   // who speaks with whom just now, from when on; without a second one, with you
let pointed;        // the one under the pointer
const share = (now, start) => Math.min(1, Math.max(0, (now - start) / 600));
function draw(now = performance.now()) {
  context.save(); context.setTransform(1, 0, 0, 1, 0, 0); context.clearRect(0, 0, canvas.width, canvas.height); context.drawImage(base, 0, 0); context.restore();
  context.strokeStyle = BLUE; context.lineWidth = 3; context.lineCap = 'square';
  for (const { way, since } of talks) trace(way, share(now, since + 700), share(now, since));
  if (pointed) trace(wayBetween(pointed), 0, 1);
  const lit = new Set(talks.filter(({ since }) => now >= since).flatMap(({ from, to, since }) => (now >= since + 600 ? [from, to] : [from])));
  for (const one of everyone) {
    const [[x, y], size] = [spot(one), sizes[one.level]];
    const thick = one.level === 3 ? 1.3 : 1.8;
    context.fillStyle = lit.has(one) ? BLUE : one.state === ON ? INK : one.state === YOU ? YELLOW : WHITE;
    context.fillRect(x - size / 2, y - size / 2, size, size);
    if (one.state !== ON && !lit.has(one)) { context.strokeStyle = INK; context.lineWidth = thick; context.strokeRect(x - (size - thick) / 2, y - (size - thick) / 2, size - thick, size - thick); }
  }
  // You are yellow while something waits for you, and black once nothing does.
  context.fillStyle = asked.length ? YELLOW : INK; context.fillRect(center - YOUR / 2, 0, YOUR, YOUR);
  context.strokeStyle = INK; context.lineWidth = 3; context.strokeRect(center - YOUR / 2 + 1.5, 1.5, YOUR - 3, YOUR - 3);
  context.fillStyle = asked.length ? INK : WHITE; context.font = '500 14px "JetBrains Mono", monospace';
  context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText('you', center, YOUR / 2 + 0.5); context.textAlign = 'start';
}

// What waits for you: a square to press, with the question behind it.
const asked = [];
const questions = QUESTIONS.map(([place, name, text, answers]) => ({ agent: everyone.find((one) => one.name === name && areaOf(one).name === place), text, answers }));
const put = (button, one) => {
  const [[x, y], size] = [spot(one), sizes[one.level] + 2];
  Object.assign(button.style, { left: `${x - size / 2}px`, top: `${y - size / 2}px`, width: `${size}px`, height: `${size}px` });
};
function told() {
  count.textContent = asked.length;
  words.textContent = asked.length ? `of its 1,000 agents wait${asked.length === 1 ? 's' : ''} for you. Press one.` : 'wait for you, and all go on.';
}
function ask(question) {
  const { agent: one, text } = question;
  one.state = YOU;
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'asks' });
  button.setAttribute('aria-label', `${one.name} asks: ${text}`);
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', () => (open?.question === question ? shut(true) : show(question, button)));
  put(button, one);
  area.append(button);
  asked.push({ question, button, agent: one });
  told();
}

let open;
function shut(back) {
  if (!open) return;
  const { card, button } = open;
  open = undefined;
  card.remove();
  button.setAttribute('aria-expanded', 'false');
  if (back) button.focus();
}
function show(question, button) {
  shut();
  point();
  const { agent: one, text, answers } = question;
  const card = Object.assign(document.createElement('div'), { className: 'ask' });
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', text);
  const choices = Object.assign(document.createElement('div'), { className: 'ask__answers' });
  choices.append(...answers.map((answer) => {
    const choice = Object.assign(document.createElement('button'), { type: 'button', textContent: answer });
    choice.addEventListener('click', () => settle(question));
    return choice;
  }));
  card.append(
    Object.assign(document.createElement('p'), { className: 'ask__who', textContent: `${one.id} ${one.name}${one.up ? `, in ${one.up.name}` : ''}` }),
    Object.assign(document.createElement('p'), { className: 'ask__what', textContent: text }), choices,
  );
  button.after(card);
  const [x, y] = spot(one);
  card.style.left = `${Math.max(0, Math.min(x - 24, area.clientWidth - card.offsetWidth - 6))}px`;
  card.style.top = `${y + sizes[one.level] / 2 + 12}px`;
  button.setAttribute('aria-expanded', 'true');
  open = { question, button, card };
}
// An answer lets the agent go on, and those that waited for it. Then another one comes to ask.
function settle(question) {
  const at = asked.findIndex((one) => one.question === question);
  const [{ button, agent: one }] = asked.splice(at, 1);
  shut();
  button.remove();
  one.state = ON;
  const behind = levels[2].filter((other) => other.state === WAITS && areaOf(other) === areaOf(one)).slice(0, 4);
  behind.forEach((to, i) => talk(one, to, i * 140));
  told();
  (asked[0]?.button ?? canvas).focus({ preventScroll: true });
  setTimeout(() => {
    const free = questions.filter((other) => other.agent.state !== YOU && other !== question);
    if (asked.length >= MOST || !free.length) return;
    const next = pick(free);
    if (still.matches) { ask(next); draw(); } else { talk(next.agent); setTimeout(() => { if (next.agent.state !== YOU) ask(next); }, 700); }
  }, 7000);
  if (still.matches) draw(); else wake();
}
addEventListener('keydown', ({ key }) => { if (key === 'Escape') shut(true); });
document.addEventListener('click', ({ target }) => { if (open && !target.closest('.ask, .asks')) shut(); });

// One that waits hears from another one, and goes on.
function talk(from, to, later = 0) {
  if (still.matches) { if (to) to.state = ON; return; }
  const one = { from, to, way: wayBetween(from, to), since: performance.now() + later };
  talks.push(one);
  setTimeout(() => { if (to?.state === WAITS) to.state = ON; }, later + 700);
  setTimeout(() => talks.splice(talks.indexOf(one), 1), later + 1350);
  wake();
}
// All the time some go on and others come to wait, those who lead an area or a team as well. About one in five waits.
let beat = 0;
function live() {
  if (document.hidden || !isSeen || still.matches) return;
  const busy = new Set(talks.flatMap(({ from, to }) => [from, to]));
  const free = (level, state) => levels[level].filter((one) => one.state === state && !busy.has(one));
  const chance = Math.random();
  const level = chance < 0.12 ? 0 : chance < 0.4 ? 1 : 2;
  const [works, waits] = [free(level, ON), free(level, WAITS)];
  const isMany = waits.length / levels[level].length > (level === 2 ? 0.19 : 0.28);
  const one = pick(Math.random() < (isMany ? 0.7 : 0.3) ? waits : works);
  if (one) one.state = one.state === ON ? WAITS : ON;
  if (++beat % 5 === 0) talk(pick(free(pick([1, 2, 2]), ON)), pick(free(2, WAITS)));
  wake();
}

let running = false; let isSeen = true;
function wake() {
  if (running) return;
  running = true;
  const step = (now) => { draw(now); if (talks.length && isSeen) requestAnimationFrame(step); else { running = false; draw(); } };
  requestAnimationFrame(step);
}

// Whoever is under the pointer shows its way up to you.
function point(one) {
  if (one === pointed) return;
  pointed = one;
  tag.hidden = !one;
  wake();
  if (!one) return;
  tag.textContent = `${one.id} ${[one, one.up, one.up?.up].filter(Boolean).map(({ name }) => name).join(' › ')} › you`;
  const [x, y] = spot(one);
  tag.style.left = `${Math.max(0, Math.min(x - 14, area.clientWidth - tag.offsetWidth))}px`;
  tag.style.top = `${y - row / 2 - tag.offsetHeight - 5}px`;
}
area.addEventListener('pointermove', ({ clientX, clientY, pointerType, target }) => {
  if (pointerType === 'touch' || open || target.closest('.ask')) { point(); return; }
  const { left, top } = area.getBoundingClientRect();
  const [x, y] = [clientX - left, clientY - top];
  point(everyone.find((one) => {
    const [a, b] = spot(one);
    return Math.abs(y - b) <= row / 2 && x >= a - pitch / 2 && x < a + (one.level === 3 ? pitch / 2 : sizes[1] + one.name.length * font * 0.55);
  }));
});
area.addEventListener('pointerleave', () => point());

canvas.tabIndex = -1;
measure();
questions.slice(0, MOST).forEach(ask);
new IntersectionObserver(([{ isIntersecting }]) => { isSeen = isIntersecting; if (isSeen) wake(); }).observe(area);
new ResizeObserver(() => { shut(); measure(); }).observe(area);
document.fonts.ready.then(measure);
setInterval(live, 75);
