const quizzes = {};

function select_exercise(id) {
    document.querySelectorAll('nav [data-exercise]').forEach(function(b) {
	b.setAttribute('aria-selected', b.dataset.exercise === id);
    });
    document.querySelectorAll('.exercise').forEach(function(root) {
	root.hidden = root.dataset.exercise !== id;
    });
    quizzes[id].activate();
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

select_exercise('kanji');
