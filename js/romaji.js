
// Normalizes a romaji answer or reading before comparing: lower case, long
// vowels written the same way (ō = ou = oo), no spaces or apostrophes.
function norm(s) {
    return s.toLowerCase().replace(/ō/g, 'ou').replace(/ū/g, 'uu').replace(/ā/g, 'aa')
	.replace(/ī/g, 'ii').replace(/ē/g, 'ei').replace(/oo/g, 'ou').replace(/[\s'’]/g, '');
}
