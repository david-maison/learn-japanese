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

EXERCISES.vocab = {
    id: 'vocab',
    label: 'Vocabulary',
    plural: 'words',
    dir: 'data/vocab',
    placeholder: 'Word in romaji',
    size: '3rem',

    key: function(w) {
	return `${w.kanji || ''}|${w.kana}`;
    },

    prompt: function(w) {
	return w.kanji || w.kana;
    },

    grade: function(answer, w) {
	return vocab_accepted(w).includes(vocab_norm(answer)) ? 'good' : 'bad';
    },

    info: function(w) {
	let html = `<dl><dt>Reading</dt><dd>${w.kana} (${vocab_romaji(w)})</dd>`
	    + `<dt>Meaning</dt><dd>${list(w.meanings)}</dd>`;
	if (w.note)
	    html += `<dt>Note</dt><dd>${w.note}</dd>`;
	return html + '</dl>';
    },

    summary: function(w) {
	return `<span class="jp">${w.kanji || w.kana}</span> ${vocab_romaji(w)} (${list(w.meanings)})`;
    },

    columns: ['Word', 'Reading', 'Type', 'Meaning', 'Note'],

    cells: function(w) {
        return [`<span class="jp">${w.kanji || w.kana}</span>`, `${w.kana} (${vocab_romaji(w)})`, w.type || '–', list(w.meanings), w.note || '–'];
    }
};
