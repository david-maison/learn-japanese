// Kanji exercise: type a reading of the kanji in romaji. The readings of verbs
// and adjectives have a dot before the okurigana, e.g. "tano.shii" for 楽.

function kanji_readings(k) {
    return [...(k.onyomi || []), ...(k.kunyomi || [])];
}

// "-" and "_" are accepted instead of the dot.
function kanji_norm(s) {
    return norm(s).replace(/[-_]/g, '.');
}

// Result of an answer against one reading, e.g. "tano.shii" (stem "tano"):
// "tano.shii" and "tano" are 'good', "tanoshii" is 'partial', the rest is null.
function kanji_match(answer, reading) {
    const r = kanji_norm(reading);
    if (answer === r || answer === r.split('.')[0])
	return 'good';
    if (r.includes('.') && answer === r.replace(/\./g, ''))
	return 'partial';
    return null;
}

EXERCISES.kanji = {
    id: 'kanji',
    label: 'Kanji',
    plural: 'kanji',
    dir: 'data/kanji',
    placeholder: 'Reading in romaji',
    size: '9rem',

    key: function(k) {
	return k.character;
    },

    prompt: function(k) {
	return k.character;
    },

    // 'good', 'partial' or 'bad'.
    grade: function(answer, k) {
	const a = kanji_norm(answer);
	let res = 'bad';
	for (const r of kanji_readings(k)) {
	    const m = kanji_match(a, r);
	    if (m === 'good')
		return 'good';
	    if (m === 'partial')
		res = 'partial';
	}
	return res;
    },

    hint: function(k) {
	const dotted = kanji_readings(k).filter(function(r) { return r.includes('.'); });
	return `Not counted, score unchanged. Separate the okurigana with a dot (${dotted.join(', ')}) or answer with the part before the dot only.`;
    },

    // The readings with their badge (訓 kun'yomi, 音 on'yomi) and the meaning.
    // The okurigana of a kun'yomi (after the dot) is displayed lighter.
    info: function(k) {
	function row(cls, label, readings) {
	    if (!readings || !readings.length)
		return '';
	    const vals = readings.map(function(r) {
		return `<span class="romaji">${r.replace(/\.(.*)$/, '<span class="oku">.$1</span>')}</span>`;
	    }).join('');
	    return `<div class="reading"><span class="rlabel ${cls}" lang="ja">${label}</span><div class="rvals">${vals}</div></div>`;
	}
	return `<div class="readings">${row('k', '訓', k.kunyomi)}${row('o', '音', k.onyomi)}</div>`
	    + `<div class="sense">${list(k.meanings)}</div>`;
    },

    summary: function(k) {
	return `<span class="jp">${k.character}</span> ${kanji_readings(k).join(', ')} (${k.meanings.join(', ')})`;
    },

    columns: ['Kanji', "On'yomi", "Kun'yomi", 'Meaning'],

    cells: function(k) {
        return [`<span class="jp">${k.character}</span>`, list(k.onyomi), list(k.kunyomi), list(k.meanings)];
    }
};
