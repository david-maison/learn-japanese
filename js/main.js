const quizzes = {};

function select_exercise(id) {
    store('learn-japanese-tab-v1', id);
    document.querySelectorAll('nav [data-exercise]').forEach(function(b) {
	b.setAttribute('aria-selected', b.dataset.exercise === id);
    });
    document.querySelectorAll('.exercise').forEach(function(root) {
	root.hidden = root.dataset.exercise !== id;
    });
    activate(quizzes[id]);
}

// One quiz per exercise, each with its own copy of the template: the tabs only
// hide and show them.
Object.keys(EXERCISES).forEach(function(id) {
    const root = document.createElement('div');
    root.className = 'exercise';
    root.dataset.exercise = id;
    root.hidden = true;
    root.append(document.querySelector('#exercise-template').content.cloneNode(true));
    document.querySelector('main').append(root);
    quizzes[id] = create_quiz(EXERCISES[id], root);
});

document.querySelectorAll('nav [data-exercise]').forEach(function(b) {
    b.onclick = function() {
	select_exercise(b.dataset.exercise);
    };
});

document.querySelector('#export-scores').onclick = function() {
    export_scores(quizzes);
};

document.querySelector('#import-scores').onclick = function() {
    document.querySelector('#import-file').click();
};

document.querySelector('#import-file').onchange = function(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (file)
	import_scores(quizzes, file);
};

// Back to the tab of the last visit.
const last_tab = load('learn-japanese-tab-v1', 'kanji');
select_exercise(EXERCISES[last_tab] ? last_tab : 'kanji');
