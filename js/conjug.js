// Conjugation exercise: type the romaji of a verb in a given form. The verbs come
// from the files listed in data/conjug.json, the categories are the forms. What is
// practised and scored is a rule of a form (the ます form of the ichidan verbs):
// the rule is chosen first, then a random verb that follows it.

// The last kana of a godan verb -> the same row in い (stem of the ます form).
const CONJUG_I_ROW = {
    'う': 'い',
    'く': 'き',
    'ぐ': 'ぎ',
    'す': 'し',
    'つ': 'ち',
    'ぬ': 'に',
    'ぶ': 'び',
    'む': 'み',
    'る': 'り'
};

// The last kana of a godan verb -> the same row in あ (stem of the ない form).
const CONJUG_A_ROW = {
    'う': 'わ',
    'く': 'か',
    'ぐ': 'が',
    'す': 'さ',
    'つ': 'た',
    'ぬ': 'な',
    'ぶ': 'ば',
    'む': 'ま',
    'る': 'ら'
};

// The verb types (JMdict codes, see the `type` of a word) that can be conjugated.
const CONJUG_TYPES = ['v1', 'v1-s', 'v5u', 'v5k', 'v5g', 'v5s', 'v5t', 'v5n', 'v5b', 'v5m', 'v5r',
    'v5r-i', 'v5k-s', 'v5u-s', 'v5aru', 'vs', 'vs-i', 'vs-s', 'vk', 'vz'];

// The polite forms (ます, ましょう): the stem of the ます form and an ending.
function conjug_polite(kana, type, ending) {
    const stem = kana.slice(0, -1);
    const last = kana.slice(-1);
    if (type.startsWith('v1'))
	return last === 'る' ? stem + ending : null;
    if (type === 'v5aru')
	return last === 'る' ? stem + 'い' + ending : null;
    if (type.startsWith('v5'))
	return CONJUG_I_ROW[last] ? stem + CONJUG_I_ROW[last] + ending : null;
    if (type === 'vk')
	return kana.endsWith('くる') ? kana.slice(0, -2) + 'き' + ending : null;
    if (type === 'vz')
	return kana.endsWith('ずる') ? kana.slice(0, -2) + 'じ' + ending : null;
    if (type.startsWith('vs'))
	return kana.endsWith('する') ? kana.slice(0, -2) + 'し' + ending : null;
    return null;
}

function conjug_polite_rules(ending) {
    return [
	{ who: 'Ichidan verbs', types: ['v1', 'v1-s'], rule: `drop る, add ${ending}.`, ex: ['たべる', 'たべ' + ending] },
	{ who: 'Godan verbs', types: ['v5u', 'v5k', 'v5g', 'v5s', 'v5t', 'v5n', 'v5b', 'v5m', 'v5r', 'v5r-i', 'v5k-s', 'v5u-s'],
	  rule: `change the last kana to its い sound (う→い, く→き, ぐ→ぎ, す→し, つ→ち, ぬ→に, ぶ→び, む→み, る→り), add ${ending}.`,
	  ex: ['のむ', 'のみ' + ending] },
	{ who: 'Godan verbs in -aru (いらっしゃる, くださる, なさる...)', types: ['v5aru'], rule: `る becomes い, add ${ending}.`,
	  ex: ['くださる', 'ください' + ending] },
	{ who: 'する, and nouns + する', types: ['vs', 'vs-i', 'vs-s'], rule: `する becomes し${ending}.`,
	  ex: ['べんきょうする', 'べんきょうし' + ending] },
	{ who: 'くる (来る)', types: ['vk'], rule: `くる becomes き${ending}.`, ex: ['くる', 'き' + ending] },
	{ who: 'ずる verbs', types: ['vz'], rule: `ずる becomes じ${ending}.`, ex: ['しんずる', 'しんじ' + ending] }
    ];
}

// The plain past (た) and the て form only differ by their ending (た/て, だ/で).
function conjug_ta_te(kana, type, te) {
    const t = te ? 'て' : 'た';
    const d = te ? 'で' : 'だ';
    const stem = kana.slice(0, -1);
    const last = kana.slice(-1);
    if (type.startsWith('v1'))
	return last === 'る' ? stem + t : null;
    if (type === 'v5k-s')
	return last === 'く' ? stem + 'っ' + t : null;
    if (type === 'v5u-s')
	return last === 'う' ? stem + 'う' + t : null;
    if (type.startsWith('v5')) {
	const ends = {
	    'う': 'っ' + t,
	    'つ': 'っ' + t,
	    'る': 'っ' + t,
	    'む': 'ん' + d,
	    'ぶ': 'ん' + d,
	    'ぬ': 'ん' + d,
	    'く': 'い' + t,
	    'ぐ': 'い' + d,
	    'す': 'し' + t
	};
	return ends[last] ? stem + ends[last] : null;
    }
    if (type === 'vk')
	return kana.endsWith('くる') ? kana.slice(0, -2) + 'き' + t : null;
    if (type === 'vz')
	return kana.endsWith('ずる') ? kana.slice(0, -2) + 'じ' + t : null;
    if (type.startsWith('vs'))
	return kana.endsWith('する') ? kana.slice(0, -2) + 'し' + t : null;
    return null;
}

function conjug_ta_te_rules(te) {
    const t = te ? 'て' : 'た';
    const d = te ? 'で' : 'だ';
    return [
	{ who: 'Ichidan verbs', types: ['v1', 'v1-s'], rule: `drop る, add ${t}.`, ex: ['たべる', 'たべ' + t] },
	{ who: 'Godan verbs in う, つ, る', types: ['v5u', 'v5t', 'v5r', 'v5r-i', 'v5aru'], rule: `change the last kana to っ, add ${t}.`,
	  ex: ['かう', 'かっ' + t] },
	{ who: 'Godan verbs in む, ぶ, ぬ', types: ['v5m', 'v5b', 'v5n'], rule: `change the last kana to ん, add ${d}.`,
	  ex: ['のむ', 'のん' + d] },
	{ who: 'Godan verbs in く', types: ['v5k'], rule: `change く to い, add ${t}.`, ex: ['かく', 'かい' + t] },
	{ who: 'Godan verbs in ぐ', types: ['v5g'], rule: `change ぐ to い, add ${d}.`, ex: ['およぐ', 'およい' + d] },
	{ who: 'Godan verbs in す', types: ['v5s'], rule: `change す to し, add ${t}.`, ex: ['はなす', 'はなし' + t] },
	{ who: '行く (and its compounds)', types: ['v5k-s'], rule: `exception: く becomes っ, add ${t}.`, ex: ['いく', 'いっ' + t] },
	{ who: 'Godan verbs in う, special class (問う...)', types: ['v5u-s'], rule: `exception: う is kept, add ${t}.`,
	  ex: ['とう', 'とう' + t] },
	{ who: 'する, and nouns + する', types: ['vs', 'vs-i', 'vs-s'], rule: `する becomes し${t}.`,
	  ex: ['べんきょうする', 'べんきょうし' + t] },
	{ who: 'くる (来る)', types: ['vk'], rule: `くる becomes き${t}.`, ex: ['くる', 'き' + t] },
	{ who: 'ずる verbs', types: ['vz'], rule: `ずる becomes じ${t}.`, ex: ['しんずる', 'しんじ' + t] }
    ];
}

// The plain negative.
function conjug_nai(kana, type) {
    const stem = kana.slice(0, -1);
    const last = kana.slice(-1);
    if (type.startsWith('v1'))
	return last === 'る' ? stem + 'ない' : null;
    if (type === 'v5r-i')
	return kana.endsWith('ある') ? kana.slice(0, -2) + 'ない' : null;
    if (type.startsWith('v5'))
	return CONJUG_A_ROW[last] ? stem + CONJUG_A_ROW[last] + 'ない' : null;
    if (type === 'vk')
	return kana.endsWith('くる') ? kana.slice(0, -2) + 'こない' : null;
    if (type === 'vz')
	return kana.endsWith('ずる') ? kana.slice(0, -2) + 'じない' : null;
    if (type.startsWith('vs'))
	return kana.endsWith('する') ? kana.slice(0, -2) + 'しない' : null;
    return null;
}

// The forms. conjugate(kana, type) is the conjugated form of a verb given its
// dictionary form in kana, or null if it does not fit its type. `rules` are shown
// by the help button, for each kind of verb (`types`).
const CONJUG_FORMS = [
    {
	id: 'masu',
	label: 'ます form',
	intro: 'The polite form (present, affirmative) is made from the dictionary form.',
	conjugate: function(kana, type) {
	    return conjug_polite(kana, type, 'ます');
	},
	rules: conjug_polite_rules('ます')
    },
    {
	id: 'mashou',
	label: 'ましょう form',
	intro: 'The polite volitional form ("let\'s...", "shall we...") is made like the ます form, with ましょう instead of ます.',
	conjugate: function(kana, type) {
	    return conjug_polite(kana, type, 'ましょう');
	},
	rules: conjug_polite_rules('ましょう')
    },
    {
	id: 'ta',
	label: 'た form',
	intro: 'The plain past (affirmative).',
	conjugate: function(kana, type) {
	    return conjug_ta_te(kana, type, false);
	},
	rules: conjug_ta_te_rules(false)
    },
    {
	id: 'te',
	label: 'て form',
	intro: 'The て form links verbs and is used in many patterns (〜てください "please", 〜ている "is doing"...). It is made like the た form, with て/で instead of た/だ.',
	conjugate: function(kana, type) {
	    return conjug_ta_te(kana, type, true);
	},
	rules: conjug_ta_te_rules(true)
    },
    {
	id: 'nai',
	label: 'ない form',
	intro: 'The plain negative (present).',
	conjugate: conjug_nai,
	rules: [
	    { who: 'Ichidan verbs', types: ['v1', 'v1-s'], rule: 'drop る, add ない.', ex: ['たべる', 'たべない'] },
	    { who: 'Godan verbs', types: ['v5u', 'v5k', 'v5g', 'v5s', 'v5t', 'v5n', 'v5b', 'v5m', 'v5r', 'v5k-s', 'v5u-s', 'v5aru'],
	      rule: 'change the last kana to its あ sound (う→わ, く→か, ぐ→が, す→さ, つ→た, ぬ→な, ぶ→ば, む→ま, る→ら), add ない. Careful: う becomes わ, not あ.',
	      ex: ['のむ', 'のまない'] },
	    { who: 'ある', types: ['v5r-i'], rule: 'the negative of ある is simply ない.', ex: ['ある', 'ない'] },
	    { who: 'する, and nouns + する', types: ['vs', 'vs-i', 'vs-s'], rule: 'する becomes しない.',
	      ex: ['べんきょうする', 'べんきょうしない'] },
	    { who: 'くる (来る)', types: ['vk'], rule: 'くる becomes こない.', ex: ['くる', 'こない'] },
	    { who: 'ずる verbs', types: ['vz'], rule: 'ずる becomes じない.', ex: ['しんずる', 'しんじない'] }
	]
    }
];

function conjug_form(id) {
    return CONJUG_FORMS.find(function(f) { return f.id === id; });
}

// The key of a rule of a form, under which its score is saved. The rules (the
// items of the categories) and the questions both have a `form` and a `rule`.
function conjug_rule_key(x) {
    return `${x.form}#${x.rule.types[0]}`;
}

// A question for a word and a form, or null if the word is not a verb that can
// be conjugated. A noun that takes する is asked with する.
function conjug_item(w, form) {
    if (!CONJUG_TYPES.includes(w.type))
	return null;
    const suffix = w.type === 'vs' ? 'する' : '';
    const kana = w.kana + suffix;
    const answer = form.conjugate(kana, w.type);
    if (!answer)
	return null;
    return { word: w, form: form.id, rule: conjug_rule(form, w.type), text: (w.kanji || w.kana) + suffix, kana, answer };
}

async function conjug_categories() {
    const settings = await load_json('data/conjug.json', function(s) { return Array.isArray(s.verbs); });
    const words = new Map();
    for (const file of settings.verbs)
	(await load_json(file)).forEach(function(w) { words.set((w.kanji || '') + '|' + w.kana, w); });
    const skipped = [...words.values()].filter(function(w) { return !CONJUG_TYPES.includes(w.type); });
    if (skipped.length)
	console.warn(`${skipped.length} word(s) skipped, no verb type: ${skipped.map(function(w) { return w.kanji || w.kana; }).join(' ')}`);
    // The items of a category are the rules of the form that at least one verb
    // follows, with these verbs. A rule without verb is skipped.
    const cats = {};
    CONJUG_FORMS.forEach(function(form) {
	cats[form.label] = form.rules.map(function(rule) {
	    const verbs = [...words.values()].filter(function(w) {
		return rule.types.includes(w.type) && conjug_item(w, form);
	    });
	    return { form: form.id, rule, verbs };
	}).filter(function(r) { return r.verbs.length; });
    });
    return cats;
}

// The rule of a form that applies to a verb type.
function conjug_rule(form, type) {
    return form.rules.find(function(r) { return r.types.includes(type); });
}

EXERCISES.conj = {
    id: 'conj',
    label: 'Conjugation',
    plural: 'rules',
    count_label: 'questions',
    source: 'data/conjug.json',
    placeholder: 'Conjugated verb in romaji',
    size: '3rem',
    categories: conjug_categories,

    // The score is the one of the rule applied to the verb, shared by all the verbs
    // of this rule in this form, not the one of the verb.
    points: { good: 1, bad: 3 },
    score_label: 'Rule score',
    progress_key: conjug_rule_key,

    // Rules have the key of their score, the questions (a verb and a rule) add the verb.
    key: function(x) {
	return x.word ? `${conjug_rule_key(x)}|${x.word.kanji || ''}|${x.word.kana}` : conjug_rule_key(x);
    },

    // Picks a rule like the other exercises pick their items (the most overdue first, a
    // bit at random), then a random verb that follows it, one not asked yet if possible.
    pick: function(q, S) {
	let best = null;
	let best_r = -1;
	S.pool.forEach(function(r) {
	    const ratio = overdue(q, r) * (.8 + Math.random() * .4);
	    if (ratio > best_r) {
		best = r;
		best_r = ratio;
	    }
	});
	const asked = function(w) { return S.used.has(`${conjug_rule_key(best)}|${w.kanji || ''}|${w.kana}`); };
	const fresh = best.verbs.filter(function(w) { return !asked(w); });
	const verbs = fresh.length ? fresh : best.verbs;
	const w = verbs[Math.floor(Math.random() * verbs.length)];
	S.used.add(`${conjug_rule_key(best)}|${w.kanji || ''}|${w.kana}`);
	return conjug_item(w, conjug_form(best.form));
    },

    prompt: function(c) {
	return c.text;
    },

    caption: function(c) {
	return '→ ' + conjug_form(c.form).label;
    },

    grade: function(answer, c) {
	return vocab_norm(answer) === vocab_norm(kana_to_romaji(c.answer)) ? 'good' : 'bad';
    },

    info: function(c) {
	const r = c.rule;
	return `<div class="word-reading"><span class="kana" lang="ja">${c.answer}</span>`
	    + `<span class="romaji">${kana_to_romaji(c.answer)}</span></div>`
	    + `<div class="sense">${list(c.word.meanings)}</div>`
	    + `<div class="note"><h3>Rule</h3><p>${r.who}: ${r.rule}</p>`
	    + `<p><span class="jp">${c.kana} → ${c.answer}</span></p></div>`;
    },

    summary: function(c) {
	return `<span class="jp">${c.text}</span> ${c.answer} (${kana_to_romaji(c.answer)})`;
    },

    // The list shows the rules, with the number of verbs that follow each of them.
    columns: ['Rule', 'What to do', 'Example', 'Verbs'],

    cells: function(r) {
	return [`${r.rule.who}<br><small>${r.rule.types.join(', ')}</small>`, r.rule.rule,
	    `<span class="jp">${r.rule.ex[0]} → ${r.rule.ex[1]}</span>`, r.verbs.length];
    },

    // The rules of a form (the category is its label) for each kind of verb.
    help: function(label) {
	const form = CONJUG_FORMS.find(function(f) { return f.label === label; });
	const rows = form.rules.map(function(r) {
	    return `<tr><td>${r.who}<br><small>${r.types.join(', ')}</small></td><td>${r.rule}</td>`
		+ `<td><span class="jp">${r.ex[0]}</span> → <span class="jp">${r.ex[1]}</span>`
		+ `<span class="rom">${kana_to_romaji(r.ex[0])} → ${kana_to_romaji(r.ex[1])}</span></td></tr>`;
	}).join('');
	return {
	    title: label,
	    html: `<p>${form.intro}</p><table><thead><tr><th>Verb</th><th>Rule</th><th>Example</th></tr></thead><tbody>${rows}</tbody></table>`
	};
    }
};
