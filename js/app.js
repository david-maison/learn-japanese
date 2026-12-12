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
let failed = [];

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
	.replace(/ī/g, 'ii').replace(/ē/g, 'ei').replace(/oo/g, 'ou').replace(/[\s'’]/g, '').replace(/[-_]/g, '.');
}

// Result of an answer against one reading, e.g. "tano.shii" (stem "tano"):
// "tano.shii" and "tano" are 'good', "tanoshii" is 'partial', the rest is null.
function match(answer, reading) {
    const r = norm(reading);
    if (answer === r || answer === r.split('.')[0])
	return 'good';
    if (r.includes('.') && answer === r.replace(/\./g, ''))
	return 'partial';
    return null;
}

// Result of an answer for a kanji: 'good', 'partial' or 'bad'.
function grade(answer, k) {
    let res = 'bad';
    for (const r of readings(k)) {
	const m = match(answer, r);
	if (m === 'good')
	    return 'good';
	if (m === 'partial')
	    res = 'partial';
    }
    return res;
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
    const list = [...pool.values()].map(function(k) {
	return { k, r: overdue(k) * (.8 + Math.random() * .4) };
    }).sort(function(a, b) { return b.r - a.r; }).slice(0, n).map(function(x) { return x.k; });
    begin(list);
}

// Start a quiz with the given kanji.
function begin(list) {
    if (!list.length)
	return;
    S = { queue: list.map(function(k) { return { k }; }), total: list.length, done: 0, good: 0, bad: 0, partial: 0, log: new Map(), cur: null, answered: false };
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
    const res = dontKnow ? 'bad' : grade(v, S.cur.k);
    $('#answer').readOnly = true;
    S.prev = get(S.cur.k.character).s;
    $('#submit').textContent = 'Next';
    apply(res);
    $('#submit').focus();
}

// Apply (or re-apply, after a manual flip) the result of the current kanji:
// 'good' (+1), 'bad' (-3) or 'partial' (score unchanged, counted neither way).
function apply(res) {
    const k = S.cur.k;
    const c = k.character;
    const p = get(c);
    if (S.res === null)
	S.done++;
    else if (S.res === 'good') {
	p.c--;
	S.good--;
    }
    else if (S.res === 'bad') {
	p.w--;
	S.bad--;
    }
    else
	S.partial--;
    if (res === 'good') {
	p.s = Math.min(10, S.prev + 1);
	p.c++;
	S.good++;
    }
    else if (res === 'bad') {
	p.s = Math.max(0, S.prev - 3);
	p.w++;
	S.bad++;
    }
    else {
	p.s = S.prev;
	S.partial++;
    }
    if (res !== 'partial') {
	p.t = Date.now();
	progress[c] = p;
	store(KEY, progress);
    }
    S.log.set(c, { k, prev: S.prev, res, now: p.s });
    S.res = res;
    $('#idk').textContent = res === 'good' ? 'Mark as incorrect' : 'Mark as correct';
    const classes = { good: 'ok', bad: 'ko', partial: 'partial' };
    const titles = { good: 'Correct', bad: 'Incorrect', partial: 'Almost' };
    const colors = { good: 'good', bad: 'bad', partial: 'warn' };
    const dotted = readings(k).filter(function(r) { return r.includes('.'); });
    let note = `Score ${p.s} / 10`;
    if (res === 'partial')
	note = `Not counted, score unchanged. Separate the okurigana with a dot (${dotted.join(', ')}) or answer with the part before the dot only.`;
    function list(a) {
	return (a || []).join(', ') || '–';
    }
    $('#kanji').className = classes[res];
    $('#info').innerHTML = `<h3 class="${colors[res]}">${titles[res]}</h3>`
	+ `<p>${note}</p>`
	+ `<dl><dt>On'yomi</dt><dd>${list(k.onyomi)}</dd><dt>Kun'yomi</dt><dd>${list(k.kunyomi)}</dd>`
	+ `<dt>Meaning</dt><dd>${list(k.meanings)}</dd></dl>`;
    stats();
}

function finish() {
    const L = [...S.log.values()];
    const wrong = L.filter(function(x) { return x.res === 'bad'; });
    const partial = L.filter(function(x) { return x.res === 'partial'; });
    const mastered = L.filter(function(x) { return x.now === 10 && x.prev < 10; });
    let text = `${S.good} correct, ${S.bad} incorrect`;
    if (S.partial)
	text += `, ${S.partial} not counted`;
    $('#score').textContent = `${text} out of ${S.total} (${Math.round(100 * S.good / S.total)}%).`;
    function item(x) {
	return `<li><span class="jp">${x.k.character}</span> ${readings(x.k).join(', ')} (${x.k.meanings.join(', ')})</li>`;
    }
    function section(title, a) {
	return a.length ? `<h3>${title}</h3><ul>${a.map(item).join('')}</ul>` : '';
    }
    $('#details').innerHTML = section('To review', wrong)
	+ section('Almost (not counted)', partial)
	+ section('Newly mastered', mastered);
    failed = wrong.map(function(x) { return x.k; });
    $('#replay').hidden = !failed.length;
    $('#replay').textContent = `Replay failed kanji (${failed.length})`;
    $('#again').className = failed.length ? '' : 'primary';
    show('summary');
}

$('#start').onclick = start;

$('#again').onclick = function() {
    renderSetup();
    show('setup');
};

$('#replay').onclick = function() {
    begin(failed.slice().sort(function() { return Math.random() - .5; }));
};

$('#submit').onclick = function() {
    if (S.answered) ask()
    else submit(false);
}

$('#idk').onclick = function() {
    if (S.answered) {
	apply(S.res === 'good' ? 'bad' : 'good');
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
