// Normalizes a romaji answer or reading before comparing: lower case, long
// vowels written the same way (ō = ou = oo), no spaces or apostrophes, and
// the other spellings of a sound (si = shi, tu = tsu, hu = fu, zi = ji...).
function norm(s) {
    return s.toLowerCase().replace(/ō/g, 'ou').replace(/ū/g, 'uu').replace(/ā/g, 'aa')
	.replace(/ī/g, 'ii').replace(/ē/g, 'ei').replace(/oo/g, 'ou').replace(/[\s'’]/g, '')
	.replace(/(?<![cs])hu/g, 'fu').replace(/si/g, 'shi').replace(/ti/g, 'chi')
	.replace(/tu/g, 'tsu').replace(/zi/g, 'ji')
	.replace(/sy([aou])/g, 'sh$1').replace(/ty([aou])/g, 'ch$1').replace(/[zj]y([aou])/g, 'j$1');
}

// kana -> romaji (Hepburn); katakana is converted to hiragana first.
const KANA_SINGLE = 'あ=a い=i う=u え=e お=o か=ka き=ki く=ku け=ke こ=ko さ=sa し=shi す=su せ=se そ=so た=ta ち=chi つ=tsu て=te と=to な=na に=ni ぬ=nu ね=ne の=no は=ha ひ=hi ふ=fu へ=he ほ=ho ま=ma み=mi む=mu め=me も=mo や=ya ゆ=yu よ=yo ら=ra り=ri る=ru れ=re ろ=ro わ=wa を=o ん=n が=ga ぎ=gi ぐ=gu げ=ge ご=go ざ=za じ=ji ず=zu ぜ=ze ぞ=zo だ=da ぢ=ji づ=zu で=de ど=do ば=ba び=bi ぶ=bu べ=be ぼ=bo ぱ=pa ぴ=pi ぷ=pu ぺ=pe ぽ=po ぁ=a ぃ=i ぅ=u ぇ=e ぉ=o';
const KANA_DIGRAPH = 'き=ky し=sh ち=ch に=ny ひ=hy み=my り=ry ぎ=gy じ=j ぢ=j び=by ぴ=py';
const KANA = {};

KANA_SINGLE.split(' ').forEach(function(p) {
    KANA[p.split('=')[0]] = p.split('=')[1];
});

KANA_DIGRAPH.split(' ').forEach(function(p) {
    [['ゃ', 'a'], ['ゅ', 'u'], ['ょ', 'o']].forEach(function(s) {
	KANA[p.split('=')[0] + s[0]] = p.split('=')[1] + s[1];
    });
});

// Longest keys first, so that "きゃ" is read before "き".
const KANA_RE = new RegExp(Object.keys(KANA).sort(function(a, b) { return b.length - a.length; }).join('|'), 'g');

function kana_to_romaji(kana) {
    return kana.replace(/[ァ-ヶ]/g, function(c) { return String.fromCharCode(c.charCodeAt(0) - 96); })
	.replace(KANA_RE, function(m) { return KANA[m]; })
	.replace(/っ$/, '').replace(/っch/g, 'tch').replace(/っ([a-z])/g, '$1$1')
	.replace(/([aiueo])ー/g, '$1$1');
}
