// Vocabulary exercise: type the reading of a word in romaji. A word has a
// "kana" reading (hiragana or katakana), an optional "kanji" spelling, a list of
// "meanings", an optional "note" and an optional "romaji": the pronounced romaji
// when it differs from the kana spelling, e.g. "konnichiwa" for こんにちは.

// Romaji displayed for a word.
function vocab_romaji(w) {
    return w.romaji || kana_to_romaji(w.kana);
}

// Romaji accepted as an answer: the one computed from the kana ("konnichiha")
// and the "romaji" field if any ("konnichiwa").
function vocab_accepted(w) {
    return [kana_to_romaji(w.kana), w.romaji].filter(Boolean).map(vocab_norm);
}

// Dots and hyphens are ignored in answers.
function vocab_norm(s) {
    return norm(s).replace(/[-_.]/g, '');
}

// The kanji of a word, each once.
function vocab_kanji(w) {
    return [...new Set([...(w.kanji || '')].filter(function(c) { return /[\u3400-\u4dbf\u4e00-\u9fff]/.test(c); }))];
}

EXERCISES.vocab = {
    id: 'vocab',
    label: 'Vocabulary',
    plural: 'words',
    dir: 'data/vocab',
    placeholder: 'Word in romaji',
    max_score: 10,
    points: { good: 1, bad: 3 },
    progress_version: 3,
    size: '3rem',

    key: function(w) {
	return `${w.kanji || ''}|${w.kana}`;
    },

    prompt: function(w) {
	return w.kanji || w.kana;
    },

    // Words with the same kanji and different readings (町: まち, ちょう) are asked
    // together, with a field for each reading.
    group: function(w) {
	return w.kanji || w.kana;
    },

    // The kanji of a word are scored with it: +1 for each of them if the word is
    // correct, -2 if it is wrong (they are registered if they are not saved yet).
    related: function(w, res) {
	return vocab_kanji(w).map(function(c) {
	    return { exercise: 'kanji', key: c, delta: res === 'good' ? 1 : -2 };
	});
    },

    grade: function(answer, w) {
	return vocab_accepted(w).includes(vocab_norm(answer)) ? 'good' : 'bad';
    },

    info: function(w) {
	let html = `<div class="word-reading"><span class="kana" lang="ja">${w.kana}</span>`
	    + `<span class="romaji">${vocab_romaji(w)}</span>`
	    + (w.type ? `<span class="tag" title="Part of speech (JMdict code)">${w.type}</span>` : '') + '</div>'
	    + `<div class="sense">${list(w.meanings)}</div>`;
	if (w.note)
	    html += `<div class="note"><h3>Note</h3><p>${w.note}</p></div>`;
	return html;
    },

    summary: function(w) {
	return `<span class="jp">${w.kanji || w.kana}</span> ${vocab_romaji(w)} (${list(w.meanings)})`;
    },

    columns: ['Word', 'Reading', 'Type', 'Meaning', 'Note'],

    cells: function(w) {
        return [`<span class="jp">${w.kanji || w.kana}</span>`, `${w.kana} (${vocab_romaji(w)})`, w.type || '–', list(w.meanings), w.note || '–'];
    }
};
