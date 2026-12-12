const DAY = 864e5;
const INTERVALS = [0, 0, 1, 1, 2, 4, 7, 14, 30, 60, 120];

// Exercises register themselves here (see kanji.js). An exercise has:
//   id, label, plural, dir (data folder), placeholder,
//   key(item): unique identifier of an item, used to store its progress,
//   prompt(item): text displayed to the user,
//   grade(answer, item): 'good', 'partial' or 'bad',
//   info(item): HTML of the answer panel,
//   summary(item): HTML of an item in the summary,
//   hint(item) (optional): explains a 'partial' result.
const EXERCISES = {};

function $(s) { return document.querySelector(s); };

function load(k, d) {
    try { return JSON.parse(localStorage.getItem(k)) ?? d; }
    catch { return d; }
};

function store(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch {}
};

let E = null;               // current exercise
let loaded = {};            // categories already loaded, by exercise id
let cats = {};              // categories of the current exercise
let progress = {};          // progress of the current exercise, by item key
let S = null;               // current quiz
let total_count = 20;
let failed = [];

// Storage keys are per exercise, e.g. 'kanji-progress-v1'.
function storage_key(name) {
    return `${E.id}-${name}-v1`;
}

function get(key) {
    return (progress[key] || { s: 0, t: 0, c: 0, w: 0 });
}

// How overdue an item is: time since last seen / target interval for its score.
function overdue(item) {
    const p = get(E.key(item));
    const elapsed = p.t ? Date.now() - p.t : 365 * DAY;
    return elapsed / Math.max(INTERVALS[p.s] * DAY, .01 * DAY);
};

function show(id) {
    ['setup', 'session', 'summary'].forEach(function(i) { $('#' + i).hidden = i !== id; });
};

function list(a) {
    return (a || []).join(', ') || '–';
}

// Switch to an exercise: load its data and progress and show its setup screen.
async function select_exercise(id) {
    E = EXERCISES[id];
    S = null;
    progress = load(storage_key('progress'), {});
    document.querySelectorAll('nav [data-exercise]').forEach(function(b) {
	b.setAttribute('aria-selected', b.dataset.exercise === id);
    });
    $('#answer').placeholder = E.placeholder;
    $('#count-title').textContent = `Number of ${E.plural}`;
    $('#error').hidden = true;
    try {
	if (!loaded[id]) {
	    const names = await (await fetch(E.dir + '/index.json')).json();
	    const c = {};
	    for (const n of names)
		c[n.replace(/\.json$/, '')] = await (await fetch(E.dir + '/' + n)).json();
	    loaded[id] = c;
	}
	cats = loaded[id];
    } catch (e) {
	cats = {};
	$('#error').hidden = false;
	$('#error').textContent = `Could not load ${E.dir}/index.json. Run scripts/make-manifest.sh, and serve the folder over http (not file://).`;
    }
    renderSetup();
    show('setup');
}

function renderSetup() {
    const sel = load(storage_key('selected'), Object.keys(cats));
    $('#cats').innerHTML = Object.keys(cats).map(function(n) {
	const due = cats[n].filter(function(item) { return overdue(item) >= 1; }).length;
	return `<label><input type="checkbox" value="${n}" ${sel.includes(n) ? 'checked' : ''}> ${n} (${cats[n].length} ${E.plural}, ${due} due)</label>`;
    }).join('');
    const custom_count = load(storage_key('count'), 20);
    $('#count').value = custom_count
    syncPresets(custom_count);
}

function syncPresets(n) {
    const v = String(n);
    const presets = [...document.querySelectorAll('.preset')];
    total_count = n;
    presets.forEach(function(b) { b.setAttribute('aria-pressed', b.dataset.n === v); });
    $('#count').classList.toggle('active', !presets.some(function(b) { return b.dataset.n === v; }));
};

function start() {
    const names = [...document.querySelectorAll('#cats input:checked')].map(function(i) { return i.value; });
    store(storage_key('selected'), names);
    const pool = new Map();
    names.forEach(function(n) {
	cats[n].forEach(function(item) { pool.set(E.key(item), item); });
    });
    const n = Math.max(1, parseInt(total_count) || 20);
    const items = [...pool.values()].map(function(item) {
	return { item, r: overdue(item) * (.8 + Math.random() * .4) };
    }).sort(function(a, b) { return b.r - a.r; }).slice(0, n).map(function(x) { return x.item; });
    begin(items);
}

// Start a quiz with the given items.
function begin(items) {
    if (!items.length)
	return;
    S = { queue: items.slice(), total: items.length, done: 0, good: 0, bad: 0, partial: 0, log: new Map(), cur: null, answered: false };
    show('session');
    ask();
}

function ask() {
    if (!S.queue.length)
	return finish();
    S.cur = S.queue.shift();
    S.answered = false;
    S.res = null;
    $('#prompt').textContent = E.prompt(S.cur);
    // Long words get a smaller font (a single kanji keeps the full size).
    $('#prompt').style.fontSize = Math.max(2.2, Math.min(9, 22 / [...E.prompt(S.cur)].length)) + 'rem';
    $('#prompt').className = '';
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

function submit(dont_know) {
    if (S.answered)
	return;
    const v = $('#answer').value.trim();
    if (!dont_know && !v)
	return;
    S.answered = true;
    const res = dont_know ? 'bad' : E.grade(v, S.cur);
    $('#answer').readOnly = true;
    S.prev = get(E.key(S.cur)).s;
    $('#submit').textContent = 'Next';
    apply(res);
    $('#submit').focus();
}

// Apply (or re-apply, after a manual flip) the result of the current item:
// 'good' (+1), 'bad' (-3) or 'partial' (score unchanged, counted neither way).
function apply(res) {
    const item = S.cur;
    const key = E.key(item);
    const p = get(key);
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
	progress[key] = p;
	store(storage_key('progress'), progress);
    }
    S.log.set(key, { item, prev: S.prev, res, now: p.s });
    S.res = res;
    $('#idk').textContent = res === 'good' ? 'Mark as incorrect' : 'Mark as correct';
    const classes = { good: 'ok', bad: 'ko', partial: 'partial' };
    const titles = { good: 'Correct', bad: 'Incorrect', partial: 'Almost' };
    const colors = { good: 'good', bad: 'bad', partial: 'warn' };
    let note = `Score ${p.s} / 10`;
    if (res === 'partial' && E.hint)
	note = E.hint(item);
    $('#prompt').className = classes[res];
    $('#info').innerHTML = `<h3 class="${colors[res]}">${titles[res]}</h3>`
	+ `<p>${note}</p>`
	+ E.info(item);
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
    function line(x) {
	return `<li>${E.summary(x.item)}</li>`;
    }
    function section(title, a) {
	return a.length ? `<h3>${title}</h3><ul>${a.map(line).join('')}</ul>` : '';
    }
    $('#details').innerHTML = section('To review', wrong)
	+ section('Almost (not counted)', partial)
	+ section('Newly mastered', mastered);
    failed = wrong.map(function(x) { return x.item; });
    $('#replay').hidden = !failed.length;
    $('#replay').textContent = `Replay failed ${E.plural} (${failed.length})`;
    $('#again').className = failed.length ? '' : 'primary';
    show('summary');
}
