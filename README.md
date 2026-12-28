# Kanji practice

Private static web app (HTML/CSS/JS). Progress is stored in the browser (localStorage).

## Run locally

`python3 -m http.server` in this folder, then open http://localhost:8000

## Data

Kanji are added one by one as they are learned in class, by hand or with
`scripts/add-kanji.sh`; no complete dataset is imported. The script fetches
readings and meanings from [kanjiapi.dev](https://kanjiapi.dev) (MIT), whose
data comes from KANJIDIC2, property of the Electronic Dictionary Research and
Development Group (EDRDG), used under their
[licence](https://www.edrdg.org/edrdg/licence.html).

Words added with `scripts/add-vocab.sh` come from [Jisho](https://jisho.org),
whose entries are mostly taken from JMdict (also EDRDG, same licence).

## Add kanji

Add kanji one by one with the script (readings are converted to
romaji, requires `curl` and `jq`):

```
./scripts/add-kanji.sh 猫                  # asks for the file and the meanings
./scripts/add-kanji.sh -f N3 -m "chat" 猫  # nothing to ask
./scripts/add-kanji.sh -f N5 日月火        # several at once
```

`-f` is a path or the name of a file of `data/kanji/` (`N3` or `N3.json`), and
`-m` your meanings, separated by commas (for a single kanji). Without them, the
script asks. First it shows the kanji: readings, English meanings and JLPT level
(the old four-level scale of KANJIDIC: 4 is about N5, 3 N4, 2 N3/N2 and 1 N1;
`–` means that the kanji is in no JLPT list). Then it asks for the file, among
the existing ones or a new one, and for the meanings (Enter keeps the English
ones).

Kanji already in the file are skipped. You can still edit the JSON by hand,
entries look like:

```
{"character":"日","onyomi":["nichi"],"kunyomi":["hi"],"meanings":["day"]}
{"character":"楽","onyomi":["gaku","raku"],"kunyomi":["tano.shii"],"meanings":["fun"]}
```

For verbs and adjectives, the kun'yomi has a dot between the part read from the
kanji and the okurigana (`tano.shii`); the script does it for you.

If you create a new file in `data/kanji/` by hand (e.g. `N3.json`), run
`./scripts/make-manifest.sh` to update `data/kanji/index.json` (the scripts do
it themselves when they create a file).

## Scoring

| Exercise    | Score | Correct | Incorrect |
| ----------- | ----- | ------- | --------- |
| Kanji       | 0–20  | +2      | −6        |
| Vocabulary  | 0–10  | +1      | −3        |
| Conjugation | 0–20  | +1      | −3        |

An item is mastered at the maximum score. Items are picked by how overdue they
are: time since last seen ÷ target interval for their score (0, 0, 0, ½, 1, 1,
1, 1½, 2, 3, 4, 5½, 7, 10½, 14, 22, 30, 45, 60, 90, 120 days for the scores 0 to
20; a word with the score n uses the interval of 2n). The scores saved with a
previous scale are converted automatically.

In the Vocabulary exercise, the kanji of a word are scored too, in the Kanji
exercise: +1 for each of them when the word is correct, −2 when it is wrong (a
kanji that is not saved yet is registered with this score, and it is still asked
as a new kanji). The panel of the answer shows these changes.

In the Conjugation exercise, the score is the one of the rule, not of the verb:
all the verbs that follow the same rule in the same form (the ます form of the
ichidan verbs, the て form of the godan verbs in む, ぶ, ぬ...) share it, with a
maximum of 20, +1 for a correct answer and −3 for a wrong one.

The setup screen of each exercise starts with an overview: how many of its
kanji, words or conjugation rules are mastered (maximum score) out of the total,
and the points (the sum of the scores) out of the maximum points. It
counts all the categories, not only the ticked ones.

For a reading like `tano.shii`, `tano` and `tano.shii` (also with `-` or `_`
instead of the dot) are correct. `tanoshii` is accepted but not counted
(yellow, score unchanged). Anything else, like `tanoshi.i`, is incorrect.

At the end of a quiz, the failed kanji can be replayed in a new quiz. The
"Give up" button leaves a running quiz and goes back to the setup screen: the
answers already given keep their score.

## Conjugation

The Conjugation exercise asks for a verb in a given form, typed in romaji
(`食べる` + ます form: `tabemasu`). What is practised is a rule of a form (the ます
form of the ichidan verbs, the て form of the godan verbs in む, ぶ, ぬ...): the
rule is chosen first, like the other exercises choose their items (the most
overdue first), then a random verb that follows it, preferably one that was not
asked yet in the session. A rule may come several times in a session, the
weakest ones more often, and a rule that no verb follows is skipped. The
categories of the setup screen are the forms, with their number of rules; the
`?` button next to each form opens its rules for each kind of verb. "Show list"
lists the rules with their score and the number of verbs that follow them. The
forms are: ます, ましょう, た, て, ない.

The verbs come from the files listed in `data/conjug.json`:

```
{ "verbs": ["data/vocab/verbs.json"] }
```

Only words with a verb `type` (`v1`, `v5k`, `vs`, `vk`...) are used: the others
are skipped, with a warning in the browser console. A noun with the type `vs`
is asked with する (`勉強する`). To add a form, add an entry to `CONJUG_FORMS` in
`js/conjug.js`: its label, the function that conjugates, and its rules.

## List

The "Show list" button of the setup screen lists the items of the selected
categories, weakest first, with their category and their score (`–` if never
answered). It is built when first shown, kept when hidden, and rebuilt when the
categories or the scores change.

## Save the scores

The two icons at the top right of the page export all the scores (every
exercise) to a JSON file, and import such a file back, e.g. to move your
progress to another browser or device (the scores of a file from a previous
version are converted when imported). Importing replaces the scores of the
exercises found in the file and stops the running quizzes. Otherwise the scores
are only stored in the browser (localStorage), like the last tab, the number of
questions of each exercise (a preset or a custom number) and the ticked
categories of the last quiz.

## Code

- `js/quiz.js`: the quiz engine shared by all exercises (setup screen,
  selection, scoring, summary, replay). `create_quiz()` makes the state of an
  independent quiz (own DOM and progress) for an exercise, which the other
  functions take as their first argument `q`.
- `js/kanji.js`: the Kanji exercise (answer matching, answer panel). A new
  exercise registers itself in `EXERCISES` like this one does.
- `js/romaji.js`: normalization of romaji answers.
- `js/conjug.js`: the Conjugation exercise (forms and their rules).
- `js/save.js`: export and import of the scores.
- `js/main.js`: creates one quiz per exercise and switches between them with
  the tabs (a running quiz is kept, the tabs only hide and show them).

## Vocabulary

Words are in `data/vocab/*.json` (one file per category, like the kanji),
written by hand or added with `scripts/add-vocab.sh` (see below). Run
`./scripts/make-manifest.sh` after creating a file: it updates the `index.json`
of both `data/kanji/` and `data/vocab/`.

```
{"kanji":"食べる","kana":"たべる","meanings":["eat"]}
{"kana":"ありがとう","meanings":["thanks"],"note":"informal"}
{"kana":"コーヒー","meanings":["coffee"]}
{"kana":"こんにちは","romaji":"konnichiwa","meanings":["hello"]}
```

- `kana` (hiragana or katakana) and `meanings` are required, `kanji` and `note`
  are optional.
- The quiz shows the kanji if any, otherwise the kana. You type the romaji,
  which is computed from `kana` (`taberu`). The optional `romaji` field gives the
  pronounced romaji when it differs from the kana spelling: こんにちは is
  spelled `konnichiha` but read `konnichiwa`. It is the one displayed in the
  answer panel, and both are accepted as an answer.
- `type` (optional) is the part of speech of a verb or an adjective, as a
  [JMdict](https://www.edrdg.org/jmdict/j_jmdict.html) code. It is meant for a
  conjugation exercise, and the kana alone cannot tell it (食べる is `v1`, 帰る
  is `v5r`). It is added by `add-vocab.sh`, and can be written by hand:
  - `v1`: ichidan verb;
  - `v5u`, `v5k`, `v5g`, `v5s`, `v5t`, `v5n`, `v5b`, `v5m`, `v5r`: godan verb
    ending in う, く, ぐ, す, つ, ぬ, ぶ, む, る;
  - `vs`: noun that takes する, `vk`: 来る;
  - `adj-i`: i-adjective, `adj-na`: na-adjective;
  - special classes: `v5r-i` (ある), `v5k-s` (行く), `v5u-s`, `v5aru`, `vs-i`,
    `vs-s`, `v1-s`, `vz`, `adj-ix` (いい).
- A word is identified by its kanji and kana together. Two meanings of the same
  word go in the same entry (`"meanings": ["a", "b"]`).
- Alternative spellings are accepted (`si`/`shi`, `tu`/`tsu`, `hu`/`fu`,
  `zi`/`ji`, `sya`/`sha`...), as well as `oo`/`ou` and spaces or apostrophes.
  This also applies to the kanji quiz.
- Words with the same kanji and different readings (町: まち and ちょう)
  are asked together as one question, with one field for each
  reading, one below the other. The order of the answers does not
  matter, "I don't know" counts all its words wrong, and "Mark as…"
  applies to all.

### Add words

```
cd scripts
./add-vocab.sh                       # asks for the word, then the file
./add-vocab.sh taberu                # asks for the file
./add-vocab.sh -f N5 taberu          # a file of data/vocab/ (or a path)
```

Requires `curl` and `jq`.

The script searches [Jisho](https://jisho.org) for the word, given in romaji,
kana or kanji (it asks for it first if you did not give it), and lists the
results to choose from. Then it asks for the file, among the existing ones or a
new one (the manifests are updated automatically), and for the meanings: Jisho
only gives English ones, so you can type yours (Enter keeps the English ones).

Options: `-f` is the file (a path, or the name of a file of `data/vocab/`),
`-n 1` picks a result without asking, and `-m "manger"` gives the meanings
directly. If the word (same kanji and kana) is already in the file, the
meanings are added to the existing entry. The results list shows the type found
by Jisho (`v1`, `adj-na`...), which is stored with the word.

Then, for each kanji of the word that is in no file of `data/kanji/`, the script
runs `add-kanji.sh`: it shows the kanji with its readings and JLPT level, and
asks for its file and meanings (see "Add kanji"). `-k N5` gives the kanji file
in advance. Without a terminal and without `-k`, the script only prints the
kanji to add.

To add the type to the words already in a file (one request per word, one
second apart), use `./add-vocab.sh --fill-types -f N5`. Words for which Jisho
finds no verb or adjective (nouns...) are left unchanged, so they are asked
again at the next run.

## Thanks

Thanks to [Wagotabi](https://www.wagotabi.com), a game to learn Japanese: the
vocabulary files were filled in by hand while playing it.

## Credit

Created with the help of Claude Sonnet 5.5
