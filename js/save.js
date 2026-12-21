// Export and import of all the scores (the progress of every exercise) in a
// single JSON file:
//   { "app": "learn-japanese", "version": 2, "exported": "2026-12-14T10:00:00.000Z",
//     "progress": { "kanji": { "日": { "s": 5, "t": 1797194018524, "c": 5, "w": 0 } },
//                   "vocab": { ... } } }
// where s is the score (0-20), t the last time the item was answered (ms), and
// c and w the numbers of correct and wrong answers. The version 1 had scores
// from 0 to 10: they are doubled when such a file is imported.

function export_scores(quizzes) {
    const data = { app: 'learn-japanese', version: 2, exported: new Date().toISOString(), progress: {} };
    Object.keys(quizzes).forEach(function(id) {
	data.progress[id] = quizzes[id].progress;
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = `learn-japanese-scores-${data.exported.slice(0, 10)}.json`;
    a.click();
    setTimeout(function() { URL.revokeObjectURL(a.href); }, 1000);
}

// The valid scores of an exercise in an imported file (of the given version), or null.
function clean_progress(p, version, quiz) {
    if (!p || typeof p !== 'object')
	return null;
    const out = {};
    Object.keys(p).forEach(function(key) {
	const x = p[key];
	if (quiz.E.progress_key && key.includes('|'))
	    return;
	const s = x && Number.isInteger(x.s) ? x.s * (version >= 2 ? 1 : 2) : -1;
	if (s >= 0 && s <= MAX_SCORE)
	    out[key] = { s, t: Number(x.t) || 0, c: Number(x.c) || 0, w: Number(x.w) || 0 };
    });
    return out;
}

// Replaces the scores of the exercises found in the file and stops the running
// quizzes (their screens are reset to the setup screen).
async function import_scores(quizzes, file) {
    let data;
    try {
	data = JSON.parse(await file.text());
    }
    catch (e) {
	alert('This file is not valid JSON.');
	return;
    }
    if (!data || data.app !== 'learn-japanese' || typeof data.progress !== 'object' || !data.progress) {
	alert('This is not a scores file exported by this application.');
	return;
    }
    const scores = {};
    Object.keys(quizzes).forEach(function(id) {
	const p = clean_progress(data.progress[id], data.version, quizzes[id]);
	if (p)
	    scores[id] = p;
    });
    const summary = Object.keys(scores).map(function(id) {
	const n = Object.keys(scores[id]).length;
	return `${id}: ${n} item${n === 1 ? '' : 's'}`;
    }).join(', ');
    if (!summary) {
	alert('This file contains no scores.');
	return;
    }
    if (!confirm(`Replace the current scores with the ones of this file (${summary})?${data.version >= 2 ? '' : ' Its scores are from 0 to 10, they will be doubled.'} Running quizzes will be stopped.`))
	return;
    Object.keys(scores).forEach(function(id) {
	const q = quizzes[id];
	q.progress = scores[id];
	store(storage_key(q, 'progress'), q.progress);
	q.S = null;
	q.failed = [];
	if (q.loaded)
	    renderSetup(q);
	show(q, 'setup');
    });
    alert(`Scores imported (${summary}).`);
}
