#! /bin/bash
#
# Adds a word to a JSON file of ../data/vocab/, searched on jisho.org
# (unofficial API). The romaji is not stored: the app computes it from the kana.
#
# Usage: ./add-vocab.sh [-n NUMBER] [-m MEANINGS] <word> <file.json>
#   <word>  romaji, kana or kanji (anything you can search on jisho.org)
#   -n      pick this search result without asking
#   -m      your meanings, separated by commas, instead of asking for them
#   e.g. ./add-vocab.sh taberu ../data/vocab/N5.json
#        ./add-vocab.sh -m "vélo" jitensha ../data/vocab/N5.json
#
# Jisho only gives English meanings: the script shows them and asks for yours
# (Enter keeps the English ones). If the word (same kanji and kana) is already
# in the file, the meanings are added to the existing entry.
#
# Requires: curl and jq. Then run ./make-manifest.sh if you created a new file.

set -Eeuo pipefail

readonly API="${JISHO_API:-https://jisho.org/api/v1/search/words}"

CHOICE=""
MEANINGS_ARG=""
WORD=""
FILE=""

function exit_usage {
  echo "Usage: $0 [-n NUMBER] [-m MEANINGS] <word> <file.json>"
  exit 1
}

function check_arg_exist {
  if [[ -z "$2" ]]; then
    echo "Error: Missing argument for $1"
    exit_usage
  fi
}

while (( $# > 0 )); do
  case "$1" in
    -n)
      check_arg_exist "$1" "${2:-}"
      CHOICE="$2"
      shift
      ;;
    -m)
      check_arg_exist "$1" "${2:-}"
      MEANINGS_ARG="$2"
      shift
      ;;
    *)
      if [[ -z "$WORD" ]]; then
        WORD="$1"
      elif [[ -z "$FILE" ]]; then
        FILE="$1"
      else
        echo "Error: Too many arguments"
        exit_usage
      fi
  esac
  shift
done

readonly MEANINGS_ARG
readonly WORD
readonly FILE

if [[ -z "$WORD" ]]; then
  echo "Error: missing word argument"
  exit 1
fi

if [[ -z "$FILE" ]]; then
  echo "Error: missing file argument"
  exit 1
fi

for cmd in curl jq; do
  if ! command -v "$cmd" > /dev/null; then
    echo "Error: $cmd is required."
    exit 1
  fi
done

# The first form of a result: kanji (unless the word is usually written in kana
# or is already kana, e.g. katakana words) and kana. Wikipedia senses are ignored.
readonly JQ_DEFS='
def kana_only: any(.senses[]; (.tags // []) | index("Usually written using kana alone"));
def form: .japanese[0] as $j
  | ($j.reading // $j.word) as $kana
  | {kanji: (if ($j.word // "") == "" or $j.word == $kana or kana_only then null else $j.word end), kana: $kana};
def meanings: [.senses[] | select((.parts_of_speech // []) | index("Wikipedia definition") | not)][:3]
  | map(.english_definitions[:3] | join(", "));
'

if ! RESPONSE="$(curl -fsS -G -A "learn-japanese add-vocab.sh" --data-urlencode "keyword=$WORD" "$API")"; then
  echo "Error: could not get an answer from jisho.org."
  exit 1
fi

COUNT="$(jq "$JQ_DEFS"' (.data // [])[:8] | length' <<< "$RESPONSE")"
if [[ "$COUNT" -eq 0 ]]; then
  echo "No result for \"$WORD\"."
  exit 1
fi

if [[ -z "$CHOICE" ]]; then
  jq -r "$JQ_DEFS"' .data[:8] | to_entries[] | .key as $i | .value | form as $f
    | ([if .is_common then "common" else empty end] + (.jlpt // []) | join(", ")) as $tags
    | "\($i + 1)) \($f.kanji // $f.kana)" + (if $f.kanji then " (\($f.kana))" else "" end)
      + (if $tags != "" then "  [\($tags)]" else "" end)
      + "\n     " + (meanings | join("; "))' <<< "$RESPONSE"
  read -r -p "Number (Enter to cancel): " CHOICE || true
fi
if ! [[ "$CHOICE" =~ ^[0-9]+$ ]] || ((CHOICE < 1 || CHOICE > COUNT)); then
  echo "No valid choice, nothing added."
  exit 1
fi

INDEX=$((CHOICE - 1))
FORM="$(jq -c --argjson i "$INDEX" "$JQ_DEFS"' .data[$i] | form | if .kanji == null then del(.kanji) else . end' <<< "$RESPONSE")"
MEANINGS="$(jq -c --argjson i "$INDEX" "$JQ_DEFS"' .data[$i] | meanings' <<< "$RESPONSE")"

ANSWER="$MEANINGS_ARG"

if [[ -z "$ANSWER" && -t 0 ]]; then
  echo "Jisho meanings: $(jq -r 'join("; ")' <<< "$MEANINGS")"
  read -r -p "Your meanings, separated by commas (Enter to keep these): " ANSWER || true
fi

if [[ -n "$ANSWER" ]]; then
  MEANINGS="$(jq -nc --arg m "$ANSWER" '$m | split(",") | map(gsub("^\\s+|\\s+$"; "")) | map(select(length > 0))')"
fi

if [[ "$MEANINGS" == "[]" ]]; then
  echo "No meaning, nothing added."
  exit 1
fi

ENTRY="$(jq -c --argjson m "$MEANINGS" '. + {meanings: $m}' <<< "$FORM")"

if [[ ! -f "$FILE" ]]; then
  echo "[]" > "$FILE"
fi

readonly JQ_KEY='def key: "\(.kanji // "")|\(.kana)";'

if jq -e --argjson e "$ENTRY" "$JQ_KEY"' any(.[]; key == ($e | key))' "$FILE" > /dev/null; then
  ACTION="Merged into the existing entry:"
else
  ACTION="Added:"
fi

jq -r --argjson e "$ENTRY" "$JQ_KEY"'
  ($e | key) as $k
  | (if any(.[]; key == $k)
     then map(if key == $k
              then .meanings = (reduce $e.meanings[] as $m (.meanings; if any(.[]; . == $m) then . else . + [$m] end))
              else . end)
     else . + [$e] end)
  | "[\n  " + (map(tojson) | join(",\n  ")) + "\n]"' "$FILE" > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"

echo "$ACTION $(jq -c --argjson e "$ENTRY" "$JQ_KEY"' .[] | select(key == ($e | key))' "$FILE")"
