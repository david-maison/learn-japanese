$('#start').onclick = start;

$('#again').onclick = function() {
    renderSetup();
    show('setup');
};

$('#replay').onclick = function() {
    begin(failed.slice().sort(function() { return Math.random() - .5; }));
};

$('#submit').onclick = function() {
    if (S.answered) ask()
    else submit(false);
}

$('#idk').onclick = function() {
    if (S.answered) {
	apply(S.res === 'good' ? 'bad' : 'good');
	$('#submit').focus();
    }
    else
	submit(true);
};

$('#answer').onkeydown = function(e) {
    if (e.key !== 'Enter')
	return;
    e.preventDefault();
    if (!e.repeat)
	submit(false);
};

$('#count').oninput = function() {
    const n = parseInt($('#count').value);
    if (n >= 1)
	store(storage_key('count'), n);
    syncPresets(n);
};

document.querySelectorAll('.preset').forEach(function(b) {
    b.onclick = function() {
	syncPresets(b.dataset.n);
    };
});

document.querySelectorAll('nav [data-exercise]').forEach(function(b) {
    b.onclick = function() {
	select_exercise(b.dataset.exercise);
    };
});

select_exercise('kanji');
