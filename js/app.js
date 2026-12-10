const DAY = 864e5, INTERVALS = [0, 0, 1, 1, 2, 4, 7, 14, 30, 60, 120];
const KEY = 'kanji-progress-v1', SEL = 'kanji-selected-v1';
const $ = s => document.querySelector(s);
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let cats = {}, progress = load(KEY, {}), S = null;

const get = c => progress[c] || { s: 0, t: 0, c: 0, w: 0 };
// How overdue a kanji is: time since last seen / target interval for its score.
const overdue = k => {
  const p = get(k.character), elapsed = p.t ? Date.now() - p.t : 365 * DAY;
  return elapsed / Math.max(INTERVALS[p.s] * DAY, .01 * DAY);
};
const show = id => ['setup', 'session', 'summary'].forEach(i => $('#' + i).hidden = i !== id);
const readings = k => [...(k.onyomi || []), ...(k.kunyomi || [])];
const norm = s => s.toLowerCase().replace(/ō/g, 'ou').replace(/ū/g, 'uu').replace(/ā/g, 'aa')
  .replace(/ī/g, 'ii').replace(/ē/g, 'ei').replace(/oo/g, 'ou').replace(/[\s.\-'’]/g, '');

async function init() {
  try {
    const names = await (await fetch('data/kanji/index.json')).json();
    for (const n of names) cats[n.replace(/\.json$/, '')] = await (await fetch('data/kanji/' + n)).json();
    renderSetup();
  } catch (e) {
    $('#error').hidden = false;
    $('#error').textContent = 'Could not load data/kanji/index.json. Run scripts/make-manifest.sh, and serve the folder over http (not file://).';
  }
}

function renderSetup() {
  const sel = load(SEL, Object.keys(cats));
  $('#cats').innerHTML = Object.entries(cats).map(([n, list]) =>
    `<label><input type="checkbox" value="${n}" ${sel.includes(n) ? 'checked' : ''}> ${n} (${list.length} kanji, ${list.filter(k => overdue(k) >= 1).length} due)</label>`).join('');
}

function start() {
  const names = [...document.querySelectorAll('#cats input:checked')].map(i => i.value);
  store(SEL, names);
  const pool = new Map();
  names.forEach(n => cats[n].forEach(k => pool.set(k.character, k)));
  const n = Math.max(1, parseInt($('#count').value) || 20);
  const queue = [...pool.values()].map(k => ({ k, r: overdue(k) * (.8 + Math.random() * .4) }))
    .sort((a, b) => b.r - a.r).slice(0, n).map(x => ({ k: x.k, retry: false }));
  if (!queue.length) return;
  S = { queue, total: queue.length, done: 0, good: 0, bad: 0, log: new Map(), cur: null, answered: false };
  show('session');
  ask();
}

function ask() {
  if (!S.queue.length) return finish();
  S.cur = S.queue.shift(); S.answered = false; S.res = null;
  $('#kanji').textContent = S.cur.k.character;
  Object.assign($('#answer'), { value: '', readOnly: false, className: '' });
  $('#feedback').innerHTML = ''; $('#after').hidden = true;
  stats(); $('#answer').focus();
}

function stats() {
  $('#pos').textContent = `${Math.min(S.done + 1, S.total)} / ${S.total}`;
  $('#good').textContent = `✓ ${S.good}`; $('#bad').textContent = `✗ ${S.bad}`;
}

function submit() {
  if (S.answered) return;
  const v = norm($('#answer').value); if (!v) return;
  S.answered = true;
  const ok = readings(S.cur.k).some(r => norm(r) === v);
  $('#answer').readOnly = true;
  if (!S.cur.retry) S.prev = get(S.cur.k.character).s;
  apply(ok);
  $('#after').hidden = false;
  $('#flip').hidden = S.cur.retry;
  $('#next').focus();
}

// Apply (or re-apply, after a manual flip) the result of the current kanji.
function apply(ok) {
  const k = S.cur.k, c = k.character;
  if (!S.cur.retry) {
    const p = get(c);
    if (S.res !== null) { S.res ? p.c-- : p.w--; S.res ? S.good-- : S.bad--; }
    else S.done++;
    p.s = ok ? Math.min(10, S.prev + 1) : Math.max(0, S.prev - 3);
    p.t = Date.now(); ok ? p.c++ : p.w++; ok ? S.good++ : S.bad++;
    progress[c] = p; store(KEY, progress);
    S.log.set(c, { k, prev: S.prev, ok, now: p.s });
    S.queue = S.queue.filter(q => !(q.retry && q.k.character === c));
    if (!ok) S.queue.splice(Math.min(3, S.queue.length), 0, { k, retry: true });
    S.res = ok;
    $('#flip').textContent = ok ? 'Mark as incorrect' : 'Mark as correct';
  }
  $('#answer').className = ok ? 'ok' : 'ko';
  const p = get(c);
  $('#feedback').innerHTML = `<strong class="${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Incorrect'}</strong>`
    + (S.cur.retry ? ' (practice, score unchanged)' : ` · score ${p.s}/10`)
    + `<br>On: ${(k.onyomi || []).join(', ') || '–'} · Kun: ${(k.kunyomi || []).join(', ') || '–'}`
    + `<br>${(k.meanings || []).join(', ')}`;
  stats();
}

function finish() {
  const L = [...S.log.values()], wrong = L.filter(x => !x.ok), mastered = L.filter(x => x.now === 10 && x.prev < 10);
  $('#score').textContent = `${S.good} correct, ${S.bad} incorrect out of ${S.total} (${Math.round(100 * S.good / S.total)}%).`;
  const item = x => `<li><span class="jp">${x.k.character}</span> ${readings(x.k).join(', ')} (${x.k.meanings.join(', ')})</li>`;
  $('#details').innerHTML = (wrong.length ? `<h3>To review</h3><ul>${wrong.map(item).join('')}</ul>` : '')
    + (mastered.length ? `<h3>Newly mastered</h3><ul>${mastered.map(item).join('')}</ul>` : '');
  show('summary');
}

$('#start').onclick = start;
$('#again').onclick = () => { renderSetup(); show('setup'); };
$('#next').onclick = () => { ask(); };
$('#flip').onclick = () => { apply(!S.res); $('#next').focus(); };
$('#answer').onkeydown = e => { if (e.key === 'Enter') submit(); };
document.querySelectorAll('.preset').forEach(b => b.onclick = () => $('#count').value = b.dataset.n);
init();
