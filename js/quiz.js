const DAY = 864e5;
const INTERVALS = [0, 0, 1, 1, 2, 4, 7, 14, 30, 60, 120];

// Exercises register themselves here (see kanji.js). An exercise has:
//   id, label, plural, dir (data folder), placeholder,
//   size (font size of the prompt),
//   key(item): unique identifier of an item, used to store its progress,
//   prompt(item): text displayed to the user,
//   grade(answer, item): 'good', 'partial' or 'bad',
//   info(item): HTML of the answer panel,
//   summary(item): HTML of an item in the summary,
//   hint(item) (optional): explains a 'partial' result.
const EXERCISES = {};

function load(k, d) {
    try { return JSON.parse(localStorage.getItem(k)) ?? d; }
    catch { return d; }
};

function store(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch {}
};

function list(a) {
    return (a || []).join(', ') || '–';
}

// Creates the quiz of an exercise inside `root`. Each exercise has its own DOM,
// state and progress, so a running quiz is kept when switching to another tab.
function create_quiz(E, root) {
    let cats = {};              // categories of the exercise
    let loaded = false;         // categories are loaded when the tab is first shown
    let progress = load(storage_key('progress'), {});  // by item key
    let S = null;               // current quiz
    let total_count = 20;
    let failed = [];

    function $(s) {
	return root.querySelector(s);
    }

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
    }

    function show(id) {
	['setup', 'session', 'summary'].forEach(function(i) { $('.' + i).hidden = i !== id; });
    }

    async function load_cats() {
	try {
	    const names = await (await fetch(E.dir + '/index.json')).json();
	    const c = {};
	    for (const n of names)
		c[n.replace(/\.json$/, '')] = await (await fetch(E.dir + '/' + n)).json();
	    cats = c;
	} catch (e) {
	    cats = {};
	    $('.error').hidden = false;
	    $('.error').textContent = `Could not load ${E.dir}/index.json. Run scripts/make-manifest.sh, and serve the folder over http (not file://).`;
	}
    }

    // Called each time the tab is shown. The first time it loads the data, then the
    // quiz is left as it was and only the focus is put back.
    async function activate() {
	if (!loaded) {
	    loaded = true;
	    await load_cats();
	    renderSetup();
	    show('setup');
	}
	if (S && !$('.session').hidden)
	    $(S.answered ? '.submit' : '.answer').focus();
    }

    function renderSetup() {
	const sel = load(storage_key('selected'), Object.keys(cats));
	$('.cats').innerHTML = Object.keys(cats).map(function(n) {
	    const due = cats[n].filter(function(item) { return overdue(item) >= 1; }).length;
	    return `<label><input type="checkbox" value="${n}" ${sel.includes(n) ? 'checked' : ''}> ${n} (${cats[n].length} ${E.plural}, ${due} due)</label>`;
	}).join('');
	const custom_count = load(storage_key('count'), 20);
	$('.count').value = custom_count
	syncPresets(custom_count);
    }

    function syncPresets(n) {
	const v = String(n);
	const presets = [...root.querySelectorAll('.preset')];
	total_count = n;
	presets.forEach(function(b) { b.setAttribute('aria-pressed', b.dataset.n === v); });
	$('.count').classList.toggle('active', !presets.some(function(b) { return b.dataset.n === v; }));
    };

    function start() {
	const names = [...root.querySelectorAll('.cats input:checked')].map(function(i) { return i.value; });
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
	$('.prompt').textContent = E.prompt(S.cur);
	$('.prompt').style.fontSize = E.size;
	$('.prompt').className = 'prompt';
	Object.assign($('.answer'), { value: '', readOnly: false });
	$('.submit').textContent = 'Submit';
	Object.assign($('.idk'), { textContent: "I don't know", hidden: false });
	$('.info').innerHTML = '';
	stats();
	$('.answer').focus();
    }

    function stats() {
	$('.pos').textContent = `${Math.min(S.done + 1, S.total)} / ${S.total}`;
	$('.stats .good').textContent = `✓ ${S.good}`;
	$('.stats .bad').textContent = `✗ ${S.bad}`;
	Object.assign($('.bar'), { max: S.total, value: S.done });
    }

    function submit(dont_know) {
	if (S.answered)
	    return;
	const v = $('.answer').value.trim();
	if (!dont_know && !v)
	    return;
	S.answered = true;
	const res = dont_know ? 'bad' : E.grade(v, S.cur);
	$('.answer').readOnly = true;
	S.prev = get(E.key(S.cur)).s;
	$('.submit').textContent = 'Next';
	apply(res);
	$('.submit').focus();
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
	$('.idk').textContent = res === 'good' ? 'Mark as incorrect' : 'Mark as correct';
	const classes = { good: 'ok', bad: 'ko', partial: 'partial' };
	const titles = { good: 'Correct', bad: 'Incorrect', partial: 'Almost' };
	const colors = { good: 'good', bad: 'bad', partial: 'warn' };
	let note = `Score ${p.s} / 10`;
	if (res === 'partial' && E.hint)
	    note = E.hint(item);
	$('.prompt').className = 'prompt ' + classes[res];
	$('.info').innerHTML = `<h3 class="${colors[res]}">${titles[res]}</h3>`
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
	$('.score').textContent = `${text} out of ${S.total} (${Math.round(100 * S.good / S.total)}%).`;
	function line(x) {
	    return `<li>${E.summary(x.item)}</li>`;
	}
	function section(title, a) {
	    return a.length ? `<h3>${title}</h3><ul>${a.map(line).join('')}</ul>` : '';
	}
	$('.details').innerHTML = section('To review', wrong)
	    + section('Almost (not counted)', partial)
	    + section('Newly mastered', mastered);
	failed = wrong.map(function(x) { return x.item; });
	$('.replay').hidden = !failed.length;
	$('.replay').textContent = `Replay failed ${E.plural} (${failed.length})`;
	$('.again').className = failed.length ? 'again' : 'again primary';
	show('summary');
    }

    $('.answer').placeholder = E.placeholder;
    $('.count-title').textContent = `Number of ${E.plural}`;

    $('.start').onclick = start;

    $('.give-up').onclick = function() {
	S = null;
	renderSetup();
	show('setup');
    };

    $('.again').onclick = function() {
	renderSetup();
	show('setup');
    };

    $('.replay').onclick = function() {
	begin(failed.slice().sort(function() { return Math.random() - .5; }));
    };

    $('.submit').onclick = function() {
	if (S.answered)
	    ask();
	else
	    submit(false);
    };

    $('.idk').onclick = function() {
	if (S.answered) {
	    apply(S.res === 'good' ? 'bad' : 'good');
	    $('.submit').focus();
	}
	else
	    submit(true);
    };

    $('.answer').onkeydown = function(e) {
	if (e.key !== 'Enter')
	    return;
	e.preventDefault();
	if (!e.repeat)
	    submit(false);
    };

    $('.count').oninput = function() {
	const n = parseInt($('.count').value);
	if (n >= 1)
	    store(storage_key('count'), n);
	syncPresets(n);
    };

    root.querySelectorAll('.preset').forEach(function(b) {
	b.onclick = function() {
	    syncPresets(b.dataset.n);
	};
    });

    return { activate: activate };
}
