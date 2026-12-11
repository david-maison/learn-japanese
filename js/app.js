const DAY = 864e5;
const INTERVALS = [0, 0, 1, 1, 2, 4, 7, 14, 30, 60, 120];
const KEY = 'kanji-progress-v1';
const SEL = 'kanji-selected-v1';
const CNT = 'kanji-count-v1';

function $(s) { return document.querySelector(s); };

function load(k, d) {
    try { return JSON.parse(localStorage.getItem(k)) ?? d; }
    catch { return d; }
};

function store(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch {}
};

let cats = {}
let progress = load(KEY, {});
let S = null;
let total_count = 20;

function get(c) {
    return (progress[c] || { s: 0, t: 0, c: 0, w: 0 });
}

// How overdue a kanji is: time since last seen / target interval for its score.
function overdue(k) {
    const p = get(k.character)
    const elapsed = p.t ? Date.now() - p.t : 365 * DAY;
    return elapsed / Math.max(INTERVALS[p.s] * DAY, .01 * DAY);
};

function show(id) {
    ['setup', 'session', 'summary'].forEach(i => $('#' + i).hidden = i !== id);
};

function readings(k) {
    return [...(k.onyomi || []), ...(k.kunyomi || [])]
};

function norm(s) {
    return s.toLowerCase().replace(/ō/g, 'ou').replace(/ū/g, 'uu').replace(/ā/g, 'aa')
	.replace(/ī/g, 'ii').replace(/ē/g, 'ei').replace(/oo/g, 'ou').replace(/[\s.\-'’]/g, '');
}

async function init() {
    try {
	const names = await (await fetch('data/kanji/index.json')).json();
	for (const n of names)
            cats[n.replace(/\.json$/, '')] = await (await fetch('data/kanji/' + n)).json();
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
    const custom_count = load(CNT, 20);
    $('#count').value = custom_count
    syncPresets(custom_count);
}

function syncPresets(n) {
    const v = String(n);
    const presets = [...document.querySelectorAll('.preset')];
    total_count = n;
    presets.forEach(b => b.setAttribute('aria-pressed', b.dataset.n === v));
    $('#count').classList.toggle('active', !presets.some(b => b.dataset.n === v));
};

function start() {
    const names = [...document.querySelectorAll('#cats input:checked')].map(i => i.value);
    store(SEL, names);
    const pool = new Map();
    names.forEach(n => cats[n].forEach(k => pool.set(k.character, k)));
    const n = Math.max(1, total_count);
    const queue = [...pool.values()].map(k => ({ k, r: overdue(k) * (.8 + Math.random() * .4) }))
	  .sort((a, b) => b.r - a.r).slice(0, n).map(x => ({ k: x.k, retry: false }));
    if (!queue.length)
	return;
    S = { queue, total: queue.length, done: 0, good: 0, bad: 0, log: new Map(), cur: null, answered: false };
    show('session');
    ask();
}

function ask() {
    if (!S.queue.length)
	return finish();
    S.cur = S.queue.shift();
    S.answered = false;
    S.res = null;
    $('#kanji').textContent = S.cur.k.character;
    $('#kanji').className = '';
    Object.assign($('#answer'), { value: '', readOnly: false });
    $('#submit').textContent = 'Submit';
    Object.assign($('#idk'), { textContent: "I don't know", hidden: false });
    $('#info').innerHTML = '';
    stats();
    $('#answer').focus();
}

function stats() {
    $('#pos').textContent = `${Math.min(S.done + 1, S.total)} / ${S.total}`;
    $('#good').textContent = `✓ ${S.good}`;
    $('#bad').textContent = `✗ ${S.bad}`;
    Object.assign($('#bar'), { max: S.total, value: S.done });
}

function submit(dontKnow) {
    if (S.answered)
	return;
    const v = norm($('#answer').value);
    if (!dontKnow && !v) return;
    S.answered = true;
    const ok = !dontKnow && readings(S.cur.k).some(r => norm(r) === v);
    $('#answer').readOnly = true;
    if (!S.cur.retry)
	S.prev = get(S.cur.k.character).s;
    $('#submit').textContent = 'Next';
    $('#idk').hidden = S.cur.retry;
    apply(ok);
    $('#submit').focus();
}

// Apply (or re-apply, after a manual flip) the result of the current kanji.
function apply(ok) {
    const k = S.cur.k;
    const c = k.character;
    if (!S.cur.retry) {
	const p = get(c);
	if (S.res !== null) {
	    if ( S.res ) {
		p.c--;
		S.good--;
	    }
	    else {
		p.w--;
		S.bad--;
	    }
	}
	else
	    S.done++;
	p.s = ok ? Math.min(10, S.prev + 1) : Math.max(0, S.prev - 3);
	p.t = Date.now();
	if (ok) {
	    p.c++;
	    S.good++;
	}
	else {
	    p.w++;
	    S.bad++;
	}
	progress[c] = p;
	store(KEY, progress);
	S.log.set(c, { k, prev: S.prev, ok, now: p.s });
	S.queue = S.queue.filter(q => !(q.retry && q.k.character === c));
	if (!ok)
	    S.queue.splice(Math.min(3, S.queue.length), 0, { k, retry: true });
	S.res = ok;
	$('#idk').textContent = ok ? 'Mark as incorrect' : 'Mark as correct';
    }
    $('#kanji').className = ok ? 'ok' : 'ko';
    const p = get(c);
    const list = a => (a || []).join(', ') || '–';
    $('#info').innerHTML = `<h3 class="${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Incorrect'}</h3>`
	+ `<p>${S.cur.retry ? 'Practice, score unchanged.' : `Score ${p.s} / 10`}</p>`
	+ `<dl><dt>On'yomi</dt><dd>${list(k.onyomi)}</dd><dt>Kun'yomi</dt><dd>${list(k.kunyomi)}</dd>`
	+ `<dt>Meaning</dt><dd>${list(k.meanings)}</dd></dl>`;
    stats();
}

function finish() {
    const L = [...S.log.values()];
    const wrong = L.filter(x => !x.ok);
    const mastered = L.filter(x => x.now === 10 && x.prev < 10);
    $('#score').textContent = `${S.good} correct, ${S.bad} incorrect out of ${S.total} (${Math.round(100 * S.good / S.total)}%).`;
    const item = x => `<li><span class="jp">${x.k.character}</span> ${readings(x.k).join(', ')} (${x.k.meanings.join(', ')})</li>`;
    $('#details').innerHTML = (wrong.length ? `<h3>To review</h3><ul>${wrong.map(item).join('')}</ul>` : '')
	+ (mastered.length ? `<h3>Newly mastered</h3><ul>${mastered.map(item).join('')}</ul>` : '');
    show('summary');
}

$('#start').onclick = start;

$('#again').onclick = function() {
    renderSetup();
    show('setup');
};

$('#submit').onclick = function() {
    if (S.answered) ask()
    else submit(false);
}

$('#idk').onclick = function() {
    if (S.answered) {
	apply(!S.res);
	$('#submit').focus();
    }
    else
	submit(true);
};

$('#answer').onkeydown = function(e) {
    if (e.key !== 'Enter')
	return;
    e.preventDefault();
    if (!e.repeat)
	submit(false);
};

$('#count').oninput = function() {
    const n = parseInt($('#count').value);
    if (n >= 1)
	store(CNT, n);
    syncPresets(n);
};

document.querySelectorAll('.preset').forEach(b => b.onclick = function() {
    syncPresets(b.dataset.n);
});

init();
