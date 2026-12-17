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
//   columns, cells(item): header and cells (HTML) of an item in the list,
//   caption(item) (optional): small text under the prompt,
//   categories() (optional): async, returns { category: items } instead of the
//   JSON files of `dir`; `source` then names where the data comes from,
//   help(category) (optional): { title, html } shown by the ? button of a category,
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

// A small bar for a score from 0 to 10, red to green.
function score_bar(s) {
    return `<span class="sbar" title="${s} / 10"><i style="--s:${s}"></i></span>`;
}

// The state of a quiz is an object `q` created by create_quiz() and passed to
// the functions below:
//   E: the exercise, root: its DOM, cats: its categories (loaded when the tab is
//   first shown), progress: the progress by item key, S: the running quiz (or
//   null), total_count: the chosen number of items, failed: items to replay,
//   list_shown / list_built: the list of items is shown / its DOM is up to date.

function $(q, s) {
    return q.root.querySelector(s);
}

// Storage keys are per exercise, e.g. 'kanji-progress-v1'.
function storage_key(q, name) {
    return `${q.E.id}-${name}-v1`;
}

function get_progress(q, key) {
    return (q.progress[key] || { s: 0, t: 0, c: 0, w: 0 });
}

// How overdue an item is: time since last seen / target interval for its score.
function overdue(q, item) {
    const p = get_progress(q, q.E.key(item));
    const elapsed = p.t ? Date.now() - p.t : 365 * DAY;
    return elapsed / Math.max(INTERVALS[p.s] * DAY, .01 * DAY);
}

function show(q, id) {
    ['setup', 'session', 'summary'].forEach(function(i) { $(q, '.' + i).hidden = i !== id; });
}

// The categories of a folder of JSON files: { file name without .json: items }.
async function load_dir(dir) {
    const names = await (await fetch(dir + '/index.json')).json();
    const c = {};
    for (const n of names)
	c[n.replace(/\.json$/, '')] = await (await fetch(dir + '/' + n)).json();
    return c;
}

async function load_cats(q) {
    try {
	q.cats = q.E.categories ? await q.E.categories() : await load_dir(q.E.dir);
    } catch (e) {
	q.cats = {};
	$(q, '.error').hidden = false;
	$(q, '.error').textContent = q.E.categories
	    ? `Could not load ${q.E.source}. Check that the files exist, and serve the folder over http (not file://).`
	    : `Could not load ${q.E.dir}/index.json. Run scripts/make-manifest.sh, and serve the folder over http (not file://).`;
    }
}

// Opens the help of a category in a dialog.
function open_help(q, name) {
    const h = q.E.help(name);
    $(q, '.dialog-title').textContent = h.title;
    $(q, '.dialog-body').innerHTML = h.html;
    $(q, '.help-dialog').showModal();
}

// Called each time the tab is shown. The first time it loads the data, then the
// quiz is left as it was and only the focus is put back.
async function activate(q) {
    if (!q.loaded) {
	q.loaded = true;
	await load_cats(q);
	renderSetup(q);
	show(q, 'setup');
    }
    if (q.S && !$(q, '.session').hidden)
	$(q, q.S.answered ? '.submit' : '.answer').focus();
}

function renderSetup(q) {
    const sel = load(storage_key(q, 'selected'), Object.keys(q.cats));
    $(q, '.cats').innerHTML = Object.keys(q.cats).map(function(n) {
	const due = q.cats[n].filter(function(item) { return overdue(q, item) >= 1; }).length;
	const help = q.E.help ? `<button class="help" data-cat="${n}" aria-label="Rules: ${n}" title="Rules">?</button>` : '';
	return `<div class="cat"><label><input type="checkbox" value="${n}" ${sel.includes(n) ? 'checked' : ''}> ${n} (${q.cats[n].length} ${q.E.plural}, ${due} due)</label>${help}</div>`;
    }).join('');
    const custom_count = load(storage_key(q, 'count'), 20);
    $(q, '.count').value = custom_count
    syncPresets(q, custom_count);
    invalidate_list(q);
}

function syncPresets(q, n) {
    const v = String(n);
    const presets = [...q.root.querySelectorAll('.preset')];
    q.total_count = n;
    presets.forEach(function(b) { b.setAttribute('aria-pressed', b.dataset.n === v); });
    $(q, '.count').classList.toggle('active', !presets.some(function(b) { return b.dataset.n === v; }));
};

// Names of the checked categories.
function selected_names(q) {
    return [...q.root.querySelectorAll('.cats input:checked')].map(function(i) { return i.value; });
}

// The items of the given categories, each once, with the names of its categories.
function selected_items(q, names) {
    const pool = new Map();
    names.forEach(function(n) {
	q.cats[n].forEach(function(item) {
	    const key = q.E.key(item);
	    if (!pool.has(key))
		pool.set(key, { item, cats: [] });
	    pool.get(key).cats.push(n);
	});
    });
    return [...pool.values()];
}

// The list of items of the selected categories, weakest first. It is built when
// first shown and kept in the DOM, so hiding it costs nothing.
function build_list(q) {
    const E = q.E;
    const rows = selected_items(q, selected_names(q)).map(function(x) {
	const p = q.progress[E.key(x.item)];
	return { x, score: p ? p.s : null };
    });
    // An item never answered counts as 0.
    rows.sort(function(a, b) { return (a.score || 0) - (b.score || 0); });
    let html = '<p>No category selected.</p>';
    if (rows.length)
	html = `<p>${rows.length} ${E.plural}, weakest first.</p><table><thead><tr>`
	    + E.columns.concat(['Category', 'Score']).map(function(c) { return `<th>${c}</th>`; }).join('')
	    + '</tr></thead><tbody>'
	    + rows.map(function(r) {
		const score = r.score === null ? '–' : `<span class="meter">${score_bar(r.score)}<span>${r.score} / 10</span></span>`;
		const cells = E.cells(r.x.item).concat([r.x.cats.join(', '), score]);
		return '<tr>' + cells.map(function(c) { return `<td>${c}</td>`; }).join('') + '</tr>';
	    }).join('')
	    + '</tbody></table>';
    $(q, '.list').innerHTML = html;
    q.list_built = true;
}

function show_list(q) {
    if (!q.list_built)
	build_list(q);
    $(q, '.list').hidden = false;
    $(q, '.show-list').textContent = 'Hide list';
    q.list_shown = true;
}

function hide_list(q) {
    $(q, '.list').hidden = true;
    $(q, '.show-list').textContent = 'Show list';
    q.list_shown = false;
}

function toggle_list(q) {
    if (q.list_shown)
	hide_list(q);
    else
	show_list(q);
}

// The categories or the scores changed: rebuild the list if it is shown,
// otherwise forget its DOM so that it is rebuilt when shown again.
function invalidate_list(q) {
    if (q.list_shown)
	build_list(q);
    else {
	$(q, '.list').innerHTML = '';
	q.list_built = false;
    }
}

function start(q) {
    const names = selected_names(q);
    store(storage_key(q, 'selected'), names);
    const pool = selected_items(q, names);
    const n = Math.max(1, parseInt(q.total_count) || 20);
    const items = pool.map(function(x) {
	return { item: x.item, r: overdue(q, x.item) * (.8 + Math.random() * .4) };
    }).sort(function(a, b) { return b.r - a.r; }).slice(0, n).map(function(x) { return x.item; });
    begin(q, items);
}

// Start a quiz with the given items.
function begin(q, items) {
    if (!items.length)
	return;
    q.S = { queue: items.slice(), total: items.length, done: 0, good: 0, bad: 0, partial: 0, log: new Map(), cur: null, answered: false };
    show(q, 'session');
    ask(q);
}

function ask(q) {
    const S = q.S;
    if (!S.queue.length)
	return finish(q);
    S.cur = S.queue.shift();
    S.answered = false;
    S.res = null;
    $(q, '.prompt').textContent = q.E.prompt(S.cur);
    $(q, '.prompt').style.fontSize = q.E.size;
    $(q, '.prompt').className = 'prompt';
    $(q, '.caption').textContent = q.E.caption ? q.E.caption(S.cur) : '';
    Object.assign($(q, '.answer'), { value: '', readOnly: false });
    $(q, '.submit').textContent = 'Submit';
    Object.assign($(q, '.idk'), { textContent: "I don't know", hidden: false });
    $(q, '.info').innerHTML = '';
    stats(q);
    $(q, '.answer').focus();
}

function stats(q) {
    const S = q.S;
    $(q, '.pos').textContent = `${Math.min(S.done + 1, S.total)} / ${S.total}`;
    $(q, '.stats .good').textContent = `✓ ${S.good}`;
    $(q, '.stats .bad').textContent = `✗ ${S.bad}`;
    Object.assign($(q, '.bar'), { max: S.total, value: S.done });
}

function submit(q, dont_know) {
    const S = q.S;
    if (S.answered)
	return;
    const v = $(q, '.answer').value.trim();
    if (!dont_know && !v)
	return;
    S.answered = true;
    const res = dont_know ? 'bad' : q.E.grade(v, S.cur);
    $(q, '.answer').readOnly = true;
    S.prev = get_progress(q, q.E.key(S.cur)).s;
    $(q, '.submit').textContent = 'Next';
    apply(q, res);
    $(q, '.submit').focus();
}

// Apply (or re-apply, after a manual flip) the result of the current item:
// 'good' (+1), 'bad' (-3) or 'partial' (score unchanged, counted neither way).
function apply(q, res) {
    const S = q.S;
    const item = S.cur;
    const key = q.E.key(item);
    const p = get_progress(q, key);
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
	q.progress[key] = p;
	store(storage_key(q, 'progress'), q.progress);
    }
    S.log.set(key, { item, prev: S.prev, res, now: p.s });
    S.res = res;
    $(q, '.idk').textContent = res === 'good' ? 'Mark as incorrect' : 'Mark as correct';
    const classes = { good: 'ok', bad: 'ko', partial: 'partial' };
    const titles = { good: 'Correct', bad: 'Incorrect', partial: 'Almost' };
    const marks = { good: '〇', bad: '✕', partial: '△' };
    let note = '';
    if (res === 'partial' && q.E.hint)
	note = `<em>${q.E.hint(item)}</em>`;
    $(q, '.prompt').className = 'prompt ' + classes[res];
    $(q, '.info').innerHTML = `<div class="banner ${classes[res]}"><span class="mark" lang="ja">${marks[res]}</span>`
	+ `<span class="txt">${titles[res]}${note}</span>`
	+ `<span class="meter">${score_bar(p.s)}<span>${p.s} / 10</span></span></div>`
	+ q.E.info(item);
    stats(q);
}

function finish(q) {
    const S = q.S;
    const L = [...S.log.values()];
    const wrong = L.filter(function(x) { return x.res === 'bad'; });
    const partial = L.filter(function(x) { return x.res === 'partial'; });
    const mastered = L.filter(function(x) { return x.now === 10 && x.prev < 10; });
    let text = `${S.good} correct, ${S.bad} incorrect`;
    if (S.partial)
	text += `, ${S.partial} not counted`;
    $(q, '.score').textContent = `${text} out of ${S.total} (${Math.round(100 * S.good / S.total)}%).`;
    function line(x) {
	return `<li>${q.E.summary(x.item)}</li>`;
    }
    function section(title, a) {
	return a.length ? `<h3>${title}</h3><ul>${a.map(line).join('')}</ul>` : '';
    }
    $(q, '.details').innerHTML = section('To review', wrong)
	+ section('Almost (not counted)', partial)
	+ section('Newly mastered', mastered);
    q.failed = wrong.map(function(x) { return x.item; });
    $(q, '.replay').hidden = !q.failed.length;
    $(q, '.replay').textContent = `Replay failed ${q.E.plural} (${q.failed.length})`;
    $(q, '.again').className = q.failed.length ? 'again' : 'again primary';
    show(q, 'summary');
}

// Creates the quiz of an exercise inside `root`. Each exercise has its own DOM,
// state and progress, so a running quiz is kept when switching to another tab.
function create_quiz(E, root) {
    const q = { E, root, cats: {}, loaded: false, progress: {}, S: null, total_count: 20, failed: [], list_shown: false, list_built: false };
    q.progress = load(storage_key(q, 'progress'), {});
    $(q, '.answer').placeholder = E.placeholder;
    $(q, '.count-title').textContent = `Number of ${E.plural}`;
    $(q, '.start').onclick = function() {
	start(q);
    };
    $(q, '.cats').onclick = function(e) {
	const b = e.target.closest('.help');
	if (b)
	    open_help(q, b.dataset.cat);
    };
    $(q, '.dialog-close').onclick = function() {
	$(q, '.help-dialog').close();
    };
    $(q, '.help-dialog').onclick = function(e) {
	if (e.target === e.currentTarget)
	    e.currentTarget.close();
    };
    $(q, '.show-list').onclick = function() {
	toggle_list(q);
    };
    $(q, '.cats').onchange = function() {
	invalidate_list(q);
    };
    $(q, '.give-up').onclick = function() {
	q.S = null;
	renderSetup(q);
	show(q, 'setup');
    };
    $(q, '.again').onclick = function() {
	renderSetup(q);
	show(q, 'setup');
    };
    $(q, '.replay').onclick = function() {
	begin(q, q.failed.slice().sort(function() { return Math.random() - .5; }));
    };
    $(q, '.submit').onclick = function() {
	if (q.S.answered)
	    ask(q);
	else
	    submit(q, false);
    };
    $(q, '.idk').onclick = function() {
	if (q.S.answered) {
	    apply(q, q.S.res === 'good' ? 'bad' : 'good');
	    $(q, '.submit').focus();
	}
	else
	    submit(q, true);
    };
    $(q, '.answer').onkeydown = function(e) {
	if (e.key !== 'Enter')
	    return;
	e.preventDefault();
	if (!e.repeat)
	    submit(q, false);
    };
    $(q, '.count').oninput = function() {
	const n = parseInt($(q, '.count').value);
	if (n >= 1)
	    store(storage_key(q, 'count'), n);
	syncPresets(q, n);
    };
    q.root.querySelectorAll('.preset').forEach(function(b) {
	b.onclick = function() {
	    syncPresets(q, b.dataset.n);
	};
    });
    return q;
}
