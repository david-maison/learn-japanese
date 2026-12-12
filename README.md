# Kanji practice

Private static web app (HTML/CSS/JS). Progress is stored in the browser (localStorage).

## Run locally

`python3 -m http.server` in this folder, then open http://localhost:8000

## Add kanji

Add kanji one by one with the script (readings are converted to
romaji, requires `curl` and `jq`):

```
./scripts/add-kanji.sh 猫 data/kanji/N3.json
./scripts/add-kanji.sh 日月火 data/kanji/N5.json   # several at once
```

Kanji already in the file are skipped. You can still edit the JSON by hand,
entries look like:

```
{"character":"日","onyomi":["nichi"],"kunyomi":["hi"],"meanings":["day"]}
{"character":"楽","onyomi":["gaku","raku"],"kunyomi":["tano.shii"],"meanings":["fun"]}
```

For verbs and adjectives, the kun'yomi has a dot between the part read from the
kanji and the okurigana (`tano.shii`); the script does it for you.

If you create a new file in `data/kanji/` (e.g. `N3.json`), run
`./scripts/make-manifest.sh` to update `data/kanji/index.json`.

## Scoring

Correct +1, incorrect −3 (score 0–10). Kanji are picked by how overdue
they are: time since last seen ÷ target interval for their score
(0,0,1,1,2,4,7,14,30,60,120 days).

For a reading like `tano.shii`, `tano` and `tano.shii` (also with `-` or `_`
instead of the dot) are correct. `tanoshii` is accepted but not counted
(yellow, score unchanged). Anything else, like `tanoshi.i`, is incorrect.

At the end of a quiz, the failed kanji can be replayed in a new quiz.

## Data

Kanji are added one by one as they are learned in class, by hand or with
`scripts/add-kanji.sh`; no complete dataset is imported. The script fetches
readings and meanings from [kanjiapi.dev](https://kanjiapi.dev) (MIT), whose
data comes from KANJIDIC2, property of the Electronic Dictionary Research and
Development Group (EDRDG), used under their
[licence](https://www.edrdg.org/edrdg/licence.html).

## Code

- `js/quiz.js`: the quiz engine shared by all exercises (setup screen,
  selection, scoring, summary, replay).
- `js/kanji.js`: the Kanji exercise (answer matching, answer panel). A new
  exercise registers itself in `EXERCISES` like this one does.
- `js/romaji.js`: normalization of romaji answers.
- `js/main.js`: event handlers and startup.

## Credit

Created with the help of Claude Sonnet 5.5
