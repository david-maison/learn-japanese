# Kanji practice

Private static web app (HTML/CSS/JS). Progress is stored in the browser (localStorage).

## Run locally

`python3 -m http.server` in this folder, then open http://localhost:8000

## Add kanji

1. Add a file in `data/kanji/` (e.g. `N3.json`) with entries like
   `{"character":"日","onyomi":["nichi"],"kunyomi":["hi"],"meanings":["day"]}`
   (readings in romaji).

2. Run `./scripts/make-manifest.sh` to update `data/kanji/index.json`.

## Scoring

Correct +1, incorrect −3 (score 0–10). Kanji are picked by how overdue
they are: time since last seen ÷ target interval for their score
(0,0,1,1,2,4,7,14,30,60,120 days).

## Credit

Created with the help of Claude Sonnet 5.5
