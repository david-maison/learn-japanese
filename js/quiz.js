const DAY = 864e5;
const MAX_SCORE = 20;
// Points won for a correct answer and lost for a wrong one (see `points` below).
const DEFAULT_POINTS = { good: 2, bad: 6 };
// Target interval in days for each score from 0 to MAX_SCORE (the scores of an
// exercise with another maximum are scaled to this table).
const INTERVALS = [0, 0, 0, .5, 1, 1, 1, 1.5, 2, 3, 4, 5.5, 7, 10.5, 14, 22, 30, 45, 60, 90, 120];

// Exercises register themselves here (see kanji.js). An exercise has:
//   id, label, plural, dir (data folder), placeholder,
//   size (font size of the prompt),
//   max_score (optional): score of a mastered item, MAX_SCORE by default,
//   points (optional): { good, bad } score change of an answer, DEFAULT_POINTS by default,
//   progress_version (optional): version of the saved progress, 2 by default (see load_progress),
//   progress_key(item) (optional): where the score of an item is saved, if it is shared
//   by several items (a conjugation rule); `key` by default,
//   score_label (optional): name of the score in the list, 'Score' by default,
//   units (optional): what is scored, shown in the overview ('rules'), `plural` by default,
//   count_label (optional): what the number of the setup screen counts, `plural` by default,
//   pick(q, S) (optional): picks the next question when it is asked (an item), among the
//   items S.pool of the selected categories and with the quiz state S, instead of
//   choosing all the questions in advance, so that an item can be asked several times,
//   related(item, res) (optional): the scores of other exercises that an answer changes,
//   a list of { exercise, key, delta, label } for the result 'good' or 'bad' of the item,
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
//   hint(item) (optional): explains a 'partial' result,
//   group(item) (optional): items with the same group are asked together in one
//   question, with one field for each of them (see make_questions).
const EXERCISES = {};

// The quizzes by exercise id, to score an item in another exercise (see `related`).
const QUIZZES = {};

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

// The score of a mastered item of the exercise.
function max_score(q) {
    return q.E.max_score || MAX_SCORE;
}

// A small bar for a score from 0 to max, red to green.
function score_bar(s, max) {
    return `<span class="sbar" title="${s} / ${max}"><i style="--s:${s * 10 / max}"></i></span>`;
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

// Storage keys are per exercise, e.g. 'kanji-progress-v2'.
function storage_key(q, name) {
    return `${q.E.id}-${name}-v${name === 'progress' ? q.E.progress_version || 2 : 1}`;
}

// The scales of the previous versions of the saved progress, the latest first.
const OLD_PROGRESS = [{ version: 2, max: 20 }, { version: 1, max: 10 }];

// The saved progress of the exercise. A progress of a previous version is
// converted to the scale of the exercise, which keeps its meaning.
function load_progress(q) {
    const saved = load(storage_key(q, 'progress'), null);
    // A progress per rule has no word keys (kanji|kana#form): drop those of a
    // previous version, which cannot be converted.
    if (q.E.progress_key) {
	const p = saved || {};
	Object.keys(p).forEach(function(key) {
	    if (key.includes('|'))
		delete p[key];
	});
	return p;
    }
    if (saved)
	return saved;
    for (const o of OLD_PROGRESS) {
	if (o.version >= (q.E.progress_version || 2))
	    continue;
	const old = load(`${q.E.id}-progress-v${o.version}`, null);
	if (old) {
	    Object.keys(old).forEach(function(key) {
		old[key].s = Math.round(Math.min(o.max, old[key].s) * max_score(q) / o.max);
	    });
	    return old;
	}
    }
    return {};
}

// The key under which the score of an item is saved: its own key, unless the
// exercise has a `progress_key`.
function progress_key(q, item) {
    return q.E.progress_key ? q.E.progress_key(item) : q.E.key(item);
}

function get_progress(q, key) {
    return (q.progress[key] || { s: 0, t: 0, c: 0, w: 0 });
}

// How overdue an item is: time since last seen / target interval for its score.
function overdue(q, item) {
    const p = get_progress(q, progress_key(q, item));
    const elapsed = p.t ? Date.now() - p.t : 365 * DAY;
    const score = Math.round(Math.min(p.s, max_score(q)) * MAX_SCORE / max_score(q));
    return elapsed / Math.max(INTERVALS[score] * DAY, .01 * DAY);
}

function show(q, id) {
    ['setup', 'session', 'summary'].forEach(function(i) { $(q, '.' + i).hidden = i !== id; });
}

// Position of the first character that makes a text invalid JSON (its end if the
// text is cut). The messages of the browsers do not always give it.
function json_error_position(text) {
    const token = /\s*(?:("(?:[^"\\\u0000-\u001f]|\\(?:["\\\/bfnrt]|u[0-9a-fA-F]{4}))*")|(-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)|([{}\[\],:]))/y;
    const open = [];    // closing characters of the open objects and lists
    let expect = 'value';
    let pos = 0;
    for (;;) {
	token.lastIndex = pos;
	const m = token.exec(text);
	if (!m)
	    break;
	const string = m[1];
	const sign = m[3];
	const value = expect === 'value' || expect === 'first value';
	if (sign === '{' || sign === '[') {
	    if (!value)
		break;
	    open.push(sign === '{' ? '}' : ']');
	    expect = sign === '{' ? 'first key' : 'first value';
	}
	else if (sign === '}' || sign === ']') {
	    const empty = sign === '}' ? 'first key' : 'first value';
	    if (sign !== open[open.length - 1] || (expect !== 'next' && expect !== empty))
		break;
	    open.pop();
	    expect = 'next';
	}
	else if (sign === ',') {
	    if (expect !== 'next' || !open.length)
		break;
	    expect = open[open.length - 1] === '}' ? 'key' : 'value';
	}
	else if (sign === ':') {
	    if (expect !== ':')
		break;
	    expect = 'value';
	}
	else if (string && (expect === 'key' || expect === 'first key'))
	    expect = ':';
	else if (value)
	    expect = 'next';
	else
	    break;
	pos = token.lastIndex;
    }
    return pos + text.slice(pos).match(/^\s*/)[0].length;
}

// Reads a JSON file that holds a list (or, with `is_valid`, something else). The
// error tells which file failed and why, with the line of a syntax error.
async function load_json(url, is_valid) {
    let text;
    try {
	const response = await fetch(url);
	if (!response.ok)
	    throw new Error(`HTTP ${response.status}`);
	text = await response.text();
    } catch (e) {
	throw new Error(`Could not read ${url} (${e.message}).\n`
	    + 'Check that the file exists, and serve the folder over http (not file://).');
    }
    let data;
    try {
	data = JSON.parse(text);
    } catch (e) {
	const before = text.slice(0, json_error_position(text)).split('\n');
	const line = before.length;
	const column = before[line - 1].length + 1;
	const source = text.split('\n')[line - 1].slice(Math.max(0, column - 60), column + 60).trim();
	throw new Error(`Invalid JSON in ${url}, line ${line}, column ${column}:\n${source}\n`
	    + `Look for a missing or extra comma, quote or bracket there or just before. (${e.message})`);
    }
    if (!(is_valid || Array.isArray)(data))
	throw new Error(`Unexpected content in ${url}: it does not have the expected structure${is_valid ? '' : ' (a list [ ... ])'}.`);
    return data;
}

// The categories of a folder of JSON files: { file name without .json: items }.
async function load_dir(dir) {
    let names;
    try {
	names = await load_json(dir + '/index.json');
    } catch (e) {
	throw new Error(`${e.message}\nRun scripts/make-manifest.sh to create it again.`);
    }
    const c = {};
    for (const n of names)
	c[n.replace(/\.json$/, '')] = await load_json(dir + '/' + n);
    return c;
}

async function load_cats(q) {
    try {
	q.cats = q.E.categories ? await q.E.categories() : await load_dir(q.E.dir);
    } catch (e) {
	q.cats = {};
	$(q, '.error').hidden = false;
	$(q, '.error').textContent = e.message;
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

// How far the exercise is mastered: the items at the maximum score, and the points
// (sum of the scores) over the maximum points (sum of the maximum scores). The
// items of the ticked categories count once, and those that share a score (the verbs
// of a conjugation rule) count as one.
function overview(q) {
    const seen = new Set();
    let mastered = 0;
    let points = 0;
    selected_items(q, selected_names(q)).forEach(function(x) {
	const key = progress_key(q, x.item);
	if (seen.has(key))
	    return;
	seen.add(key);
	const p = q.progress[key];
	points += p ? p.s : 0;
	if (p && p.s >= max_score(q))
	    mastered++;
    });
    return { total: seen.size, mastered, points, max: seen.size * max_score(q) };
}

function render_overview(q) {
    const o = overview(q);
    function stat(label, value, of, unit) {
	const width = of ? Math.round(100 * value / of) : 0;
	return `<div class="stat"><span class="stat-label">${label}</span>`
	    + `<span class="stat-line"><span class="stat-value"><b>${value.toLocaleString()}</b> / ${of.toLocaleString()}${unit}</span>`
	    + `<span class="stat-percent">${of ? Math.floor(100 * value / of) : 0}%</span></span>`
	    + `<span class="pbar"><i style="width:${width}%"></i></span></div>`;
    }
    $(q, '.overview').innerHTML = stat('Mastered', o.mastered, o.total, ' ' + (q.E.units || q.E.plural))
	+ stat('Points', o.points, o.max, '');
}

function renderSetup(q) {
    const sel = load(storage_key(q, 'selected'), Object.keys(q.cats));
    $(q, '.cats').innerHTML = Object.keys(q.cats).map(function(n) {
	const due = q.cats[n].filter(function(item) { return overdue(q, item) >= 1; }).length;
	const help = q.E.help ? `<button class="help" data-cat="${n}" aria-label="Rules: ${n}" title="Rules">?</button>` : '';
	return `<div class="cat"><label><input type="checkbox" value="${n}" ${sel.includes(n) ? 'checked' : ''}> ${n} (${q.cats[n].length} ${q.E.plural}, ${due} due)</label>${help}</div>`;
    }).join('');
    // The last custom number, and the last choice (a preset or the custom number).
    const custom_count = load(storage_key(q, 'count'), 20);
    $(q, '.count').value = custom_count;
    syncPresets(q, load(storage_key(q, 'total'), custom_count));
    render_overview(q);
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
	const p = q.progress[progress_key(q, x.item)];
	return { x, score: p ? p.s : null };
    });
    // An item never answered counts as 0.
    rows.sort(function(a, b) { return (a.score || 0) - (b.score || 0); });
    let html = '<p>No category selected.</p>';
    if (rows.length)
	html = `<p>${rows.length} ${E.plural}, weakest first.</p><table><thead><tr>`
	    + E.columns.concat(['Category', E.score_label || 'Score']).map(function(c) { return `<th>${c}</th>`; }).join('')
	    + '</tr></thead><tbody>'
	    + rows.map(function(r) {
		const score = r.score === null ? '–' : `<span class="meter">${score_bar(r.score, max_score(q))}<span>${r.score} / ${max_score(q)}</span></span>`;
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

// The result of a question from the results of its items: wrong if one item is
// wrong, partial if one is partial, else correct.
function question_res(res) {
    if (res.includes('bad'))
	return 'bad';
    if (res.includes('partial'))
	return 'partial';
    return 'good';
}

// The questions of a pool of { item, cats }: each item alone, or, if the exercise
// has a `group` function, all the items of a group together.
function make_questions(q, pool) {
    if (!q.E.group)
	return pool.map(function(x) { return [x.item]; });
    const groups = new Map();
    pool.forEach(function(x) {
	const g = q.E.group(x.item);
	if (!groups.has(g))
	    groups.set(g, []);
	groups.get(g).push(x.item);
    });
    return [...groups.values()];
}

// How overdue a question is: the most overdue of its items.
function question_ratio(q, question) {
    return Math.max.apply(null, question.map(function(item) { return overdue(q, item); }));
}

// Shuffles the list in place (Fisher-Yates) and returns it.
function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
	const j = Math.floor(Math.random() * (i + 1));
	[a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function start(q) {
    const names = selected_names(q);
    store(storage_key(q, 'selected'), names);
    const n = Math.max(1, parseInt(q.total_count) || 20);
    const pool = selected_items(q, names);
    if (q.E.pick) {
	begin_picking(q, pool.map(function(x) { return x.item; }), n);
	return;
    }
    const questions = make_questions(q, pool).map(function(question) {
	return { question, r: question_ratio(q, question) * (.8 + Math.random() * .4) };
    }).sort(function(a, b) { return b.r - a.r; }).slice(0, n).map(function(x) { return x.question; });
    // Chosen by priority, but asked in a random order.
    begin(q, shuffle(questions));
}

// Start a quiz with the given questions: lists of items answered together.
function begin(q, questions) {
    if (!questions.length)
	return;
    q.S = { queue: questions.slice(), total: questions.length, done: 0, good: 0, bad: 0, partial: 0, log: new Map(), cur: null, answered: false };
    show(q, 'session');
    ask(q);
}

// Start a quiz of n questions that are not chosen in advance: each one is picked
// by the exercise when it is asked, among the items of the pool.
function begin_picking(q, pool, n) {
    if (!pool.length)
	return;
    q.S = { queue: [], total: n, asked: 0, pool, used: new Set(), done: 0, good: 0, bad: 0, partial: 0, log: new Map(), cur: null, answered: false };
    show(q, 'session');
    ask(q);
}

function ask(q) {
    const S = q.S;
    if (S.pool) {
	const item = S.asked < S.total ? q.E.pick(q, S) : null;
	if (!item)
	    return finish(q);
	S.asked++;
	S.cur = [item];
    }
    else if (!S.queue.length)
	return finish(q);
    else
	S.cur = S.queue.shift();
    S.answered = false;
    S.res = null;
    S.related_prev = new Map();
    $(q, '.prompt').textContent = q.E.prompt(S.cur[0]);
    $(q, '.prompt').style.fontSize = q.E.size;
    $(q, '.prompt').className = 'prompt';
    $(q, '.caption').textContent = q.E.caption ? q.E.caption(S.cur[0]) : '';
    // One input for each item of the question: Enter goes to the next one, and
    // validates the answer on the last one.
    const box = $(q, '.answers');
    box.innerHTML = '';
    S.cur.forEach(function(item, i) {
	const input = document.createElement('input');
	input.className = 'answer';
	input.placeholder = S.cur.length > 1 ? `${q.E.placeholder} (${i + 1}/${S.cur.length})` : q.E.placeholder;
	input.autocomplete = 'off';
	input.autocapitalize = 'off';
	input.spellcheck = false;
	input.onkeydown = function(e) {
	    if (e.key !== 'Enter')
		return;
	    e.preventDefault();
	    if (e.repeat)
		return;
	    if (i < S.cur.length - 1)
		box.children[i + 1].focus();
	    else
		submit(q, false);
	};
	box.append(input);
    });
    $(q, '.submit').textContent = 'Submit';
    Object.assign($(q, '.idk'), { textContent: "I don't know", hidden: false });
    $(q, '.info').innerHTML = '';
    stats(q);
    box.children[0].focus();
}

function stats(q) {
    const S = q.S;
    $(q, '.pos').textContent = `${Math.min(S.done + 1, S.total)} / ${S.total}`;
    $(q, '.stats .good').textContent = `✓ ${S.good}`;
    $(q, '.stats .bad').textContent = `✗ ${S.bad}`;
    Object.assign($(q, '.bar'), { max: S.total, value: S.done });
}

// The changes of score of the other exercises caused by the results of the
// current question, added up by target: Map of 'exercise|key' -> { exercise, key, delta, label }.
function related_deltas(q, res) {
    const deltas = new Map();
    if (!q.E.related)
	return deltas;
    q.S.cur.forEach(function(item, i) {
	if (res[i] === 'partial')
	    return;
	q.E.related(item, res[i]).forEach(function(r) {
	    const id = r.exercise + '|' + r.key;
	    if (!deltas.has(id))
		deltas.set(id, { exercise: r.exercise, key: r.key, label: r.label || r.key, delta: 0 });
	    deltas.get(id).delta += r.delta;
	});
    });
    return deltas;
}

// Applies them from the score the targets had before the question, so that
// answering again (after a "Mark as...") does not add the changes twice. A target
// that is not saved yet is registered.
function apply_related(q, deltas) {
    const S = q.S;
    const changed = new Set();
    deltas.forEach(function(d, id) {
	const target = QUIZZES[d.exercise];
	if (!target)
	    return;
	const p = target.progress[d.key];
	if (!S.related_prev.has(id))
	    S.related_prev.set(id, p ? p.s : 0);
	const s = Math.max(0, Math.min(max_score(target), S.related_prev.get(id) + d.delta));
	target.progress[d.key] = Object.assign(p || { s: 0, t: 0, c: 0, w: 0 }, { s });
	changed.add(target);
    });
    changed.forEach(function(target) {
	store(storage_key(target, 'progress'), target.progress);
	if (target.loaded && !target.S)
	    renderSetup(target);
	else if (target.loaded)
	    invalidate_list(target);
    });
}

// The result of each item of the current question for the typed answers. A
// single item is graded as such. With several items, each answer is matched with
// a different item, in any order, and an item without answer is wrong.
function grade_question(q, answers) {
    const items = q.S.cur;
    if (items.length === 1)
	return [q.E.grade(answers[0], items[0])];
    const ok = items.map(function(item) {
	return answers.map(function(a) { return a !== '' && q.E.grade(a, item) === 'good'; });
    });
    let best = [];
    (function match(i, used, res) {
	if (i === items.length) {
	    if (res.filter(Boolean).length > best.filter(Boolean).length)
		best = res;
	    return;
	}
	for (let j = 0; j < answers.length; j++) {
	    if (ok[i][j] && !used.includes(j))
		match(i + 1, used.concat(j), res.concat(true));
	}
	match(i + 1, used, res.concat(false));
    })(0, [], []);
    return items.map(function(item, i) { return best[i] ? 'good' : 'bad'; });
}

function submit(q, dont_know) {
    const S = q.S;
    if (S.answered)
	return;
    const inputs = [...q.root.querySelectorAll('.answer')];
    const answers = inputs.map(function(i) { return i.value.trim(); });
    if (!dont_know && answers.every(function(a) { return !a; }))
	return;
    S.answered = true;
    const res = dont_know ? S.cur.map(function() { return 'bad'; }) : grade_question(q, answers);
    inputs.forEach(function(i) { i.readOnly = true; });
    S.prev = S.cur.map(function(item) { return get_progress(q, progress_key(q, item)).s; });
    $(q, '.submit').textContent = 'Next';
    apply(q, res);
    $(q, '.submit').focus();
}

// Apply (or re-apply, after a manual flip) the results of the current question,
// one for each item: 'good' (+1), 'bad' (-3) or 'partial' (score unchanged).
function apply(q, res) {
    const S = q.S;
    const total = question_res(res);
    const pts = q.E.points || DEFAULT_POINTS;
    if (S.res === null)
	S.done++;
    else
	S[question_res(S.res)]--;
    S[total]++;
    const now = S.cur.map(function(item, i) {
	const key = progress_key(q, item);
	const p = get_progress(q, key);
	if (S.res !== null && S.res[i] === 'good')
	    p.c--;
	else if (S.res !== null && S.res[i] === 'bad')
	    p.w--;
	if (res[i] === 'good') {
	    p.s = Math.min(max_score(q), S.prev[i] + pts.good);
	    p.c++;
	}
	else if (res[i] === 'bad') {
	    p.s = Math.max(0, S.prev[i] - pts.bad);
	    p.w++;
	}
	else
	    p.s = S.prev[i];
	if (res[i] !== 'partial') {
	    p.t = Date.now();
	    q.progress[key] = p;
	}
	return p.s;
    });
    store(storage_key(q, 'progress'), q.progress);
    const related = related_deltas(q, res);
    apply_related(q, related);
    S.log.set(S.cur.map(q.E.key).join('+'), { items: S.cur, prev: S.prev, res, now });
    S.res = res;
    $(q, '.idk').textContent = total === 'good' ? 'Mark as incorrect' : 'Mark as correct';
    const classes = { good: 'ok', bad: 'ko', partial: 'partial' };
    const titles = { good: 'Correct', bad: 'Incorrect', partial: 'Almost' };
    const marks = { good: '〇', bad: '✕', partial: '△' };
    let note = '';
    if (total === 'partial' && q.E.hint)
	note = `<em>${q.E.hint(S.cur[0])}</em>`;
    $(q, '.prompt').className = 'prompt ' + classes[total];
    const related_line = related.size ? '<p class="related">Also scored: ' + [...related.values()].map(function(d) {
        return `<span class="jp">${d.label}</span> ${d.delta > 0 ? '+' : d.delta < 0 ? '−' : '±'}${Math.abs(d.delta)}`;
    }).join(' · ') + '</p>' : '';
    function meter(i) {
	return `<span class="meter" title="${q.E.score_label || 'Score'}">${score_bar(now[i], max_score(q))}<span>${now[i]} / ${max_score(q)}</span></span>`;
    }
    // A single item has the score in the banner, a group has one block per item.
    const single = S.cur.length === 1;
    $(q, '.info').innerHTML = `<div class="banner ${classes[total]}"><span class="mark" lang="ja">${marks[total]}</span>`
	+ `<span class="txt">${titles[total]}${note}</span>${single ? meter(0) : ''}</div>`
        + related_line
	+ (single ? q.E.info(S.cur[0]) : S.cur.map(function(item, i) {
	    return `<div class="group-item ${classes[res[i]]}"><div class="group-head">`
		+ `<span class="mark" lang="ja">${marks[res[i]]}</span>${meter(i)}</div>${q.E.info(item)}</div>`;
	}).join(''));
    stats(q);
}

function finish(q) {
    const S = q.S;
    const L = [...S.log.values()];
    // The items of all the questions, with their results.
    const rows = [];
    L.forEach(function(x) {
	x.items.forEach(function(item, i) {
	    rows.push({ item, prev: x.prev[i], res: x.res[i], now: x.now[i] });
	});
    });
    const wrong = rows.filter(function(x) { return x.res === 'bad'; });
    const partial = rows.filter(function(x) { return x.res === 'partial'; });
    const mastered = rows.filter(function(x) { return x.now === max_score(q) && x.prev < max_score(q); });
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
    // A question with a wrong item is replayed whole.
    q.failed = L.filter(function(x) { return x.res.includes('bad'); }).map(function(x) { return x.items; });
    $(q, '.replay').hidden = !q.failed.length;
    $(q, '.replay').textContent = `Replay failed ${q.E.count_label || q.E.plural} (${q.failed.length})`;
    $(q, '.again').className = q.failed.length ? 'again' : 'again primary';
    show(q, 'summary');
}

// Creates the quiz of an exercise inside `root`. Each exercise has its own DOM,
// state and progress, so a running quiz is kept when switching to another tab.
function create_quiz(E, root) {
    const q = { E, root, cats: {}, loaded: false, progress: {}, S: null, total_count: 20, failed: [], list_shown: false, list_built: false };
    QUIZZES[E.id] = q;
    q.progress = load_progress(q);
    $(q, '.count-title').textContent = `Number of ${E.count_label || E.plural}`;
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
	render_overview(q);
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
	begin(q, shuffle(q.failed.slice()));
    };
    $(q, '.submit').onclick = function() {
	if (q.S.answered)
	    ask(q);
	else
	    submit(q, false);
    };
    $(q, '.idk').onclick = function() {
	if (q.S.answered) {
	    apply(q, q.S.cur.map(function() { return question_res(q.S.res) === 'good' ? 'bad' : 'good'; }));
	    $(q, '.submit').focus();
	}
	else
	    submit(q, true);
    };
    $(q, '.count').oninput = function() {
	const n = parseInt($(q, '.count').value);
	if (n >= 1) {
	    store(storage_key(q, 'count'), n);
	    store(storage_key(q, 'total'), n);
	}
	syncPresets(q, n);
    };
    q.root.querySelectorAll('.preset').forEach(function(b) {
	b.onclick = function() {
	    store(storage_key(q, 'total'), Number(b.dataset.n));
	    syncPresets(q, b.dataset.n);
	};
    });
    return q;
}
