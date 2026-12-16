#! /bin/bash
#
# Adds a word to a JSON file of ../data/vocab/, searched on jisho.org
# (unofficial API). The romaji is not stored: the app computes it from the kana.
#
# Usage: ./add-vocab.sh [-n NUMBER] [-m MEANINGS] <word> <file.json>
#        ./add-vocab.sh --fill-types <file.json>
#   <word>  romaji, kana or kanji (anything you can search on jisho.org)
#   -n      pick this search result without asking
#   -m      your meanings, separated by commas, instead of asking for them
#   --fill-types  add the type of the words of the file that have none
#   e.g. ./add-vocab.sh taberu ../data/vocab/N5.json
#        ./add-vocab.sh -m "vélo" jitensha ../data/vocab/N5.json
#
# Jisho only gives English meanings: the script shows them and asks for yours
# (Enter keeps the English ones). If the word (same kanji and kana) is already
# in the file, the meanings are added to the existing entry.
# The type of verbs and adjectives (JMdict code, e.g. v1, v5r, adj-i) is added too.
# Then the kanji of the word are listed, one per line, with their JLPT level.
#
# Requires: curl and jq. Then run ./make-manifest.sh if you created a new file.

set -Eeuo pipefail

readonly API="${JISHO_API:-https://jisho.org/api/v1/search/words}"
readonly KANJI_API="${KANJI_API:-https://kanjiapi.dev/v1/kanji}"

CHOICE=""
FILL_TYPES=""
MEANINGS_ARG=""
WORD=""
FILE=""

function exit_usage {
  echo "Usage: $0 [-n NUMBER] [-m MEANINGS] <word> <file.json>"
  echo "       $0 --fill-types <file.json>"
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
    --fill-types)
      FILL_TYPES=1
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

# With --fill-types, the only argument is the file.
if [[ -n "$FILL_TYPES" ]]; then
  if [[ -n "$FILE" ]]; then
    echo "Error: Too many arguments"
    exit_usage
  fi
  FILE="$WORD"
  WORD=""
fi

readonly MEANINGS_ARG
readonly WORD
readonly FILE
readonly FILL_TYPES

if [[ -z "$WORD" && -z "$FILL_TYPES" ]]; then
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
# The type of a verb or adjective is the JMdict code of its first such label.
readonly JQ_DEFS='
def kana_only: any(.senses[]; (.tags // []) | index("Usually written using kana alone"));
def form: .japanese[0] as $j
  | ($j.reading // $j.word) as $kana
  | {kanji: (if ($j.word // "") == "" or $j.word == $kana or kana_only then null else $j.word end), kana: $kana};
def meanings: [.senses[] | select((.parts_of_speech // []) | index("Wikipedia definition") | not)][:3]
  | map(.english_definitions[:3] | join(", "));
def pos_code:
  if test("^Ichidan verb - kureru") then "v1-s"
  elif test("^Ichidan verb - zuru") then "vz"
  elif test("^Ichidan verb") then "v1"
  elif test("^Godan verb with \u0027(ku|gu|su|tsu|nu|bu|mu|ru|u)\u0027 ending") then
    ({"u": "u", "ku": "k", "gu": "g", "su": "s", "tsu": "t", "nu": "n", "bu": "b", "mu": "m", "ru": "r"}
      [capture("^Godan verb with \u0027(?<e>[a-z]+)\u0027 ending").e]) as $c
    | "v5" + $c + (if test("irregular") then "-i" elif test("special class") then "-s" else "" end)
  elif test("^Godan verb - Iku/Yuku") then "v5k-s"
  elif test("^Godan verb - -aru") then "v5aru"
  elif test("^Suru verb - included") then "vs-i"
  elif test("^Suru verb - special") then "vs-s"
  elif test("^Suru verb") then "vs"
  elif test("^Kuru verb") then "vk"
  elif test("^I-adjective.*yoi/ii") then "adj-ix"
  elif test("^I-adjective") then "adj-i"
  elif test("^Na-adjective") then "adj-na"
  else null end;
def type_of: [.senses[] | (.parts_of_speech // []) | map(pos_code) | map(select(. != null)) | select(length > 0)]
  | (.[0] // []) | .[0];
'

# Prints the answer of Jisho for a keyword.
function search {
  curl -fsS -G -A "learn-japanese add-vocab.sh" --data-urlencode "keyword=$1" "$API"
}

# Adds the type of the words of FILE that have none. For each of them, the
# results of Jisho are searched for the same kanji and kana.
if [[ -n "$FILL_TYPES" ]]; then
  if [[ ! -f "$FILE" ]]; then
    echo "Error: $FILE does not exist."
    exit 1
  fi
  ADDED=0
  NO_TYPE=0
  NOT_FOUND=0
  while IFS= read -r ENTRY; do
    KANJI="$(jq -r '.kanji // ""' <<< "$ENTRY")"
    KANA="$(jq -r '.kana' <<< "$ENTRY")"
    if ! RESPONSE="$(search "${KANJI:-$KANA}")"; then
      echo "${KANJI:-$KANA}: no answer from jisho.org, skipped."
      NOT_FOUND=$((NOT_FOUND + 1))
      continue
    fi
    RESULT="$(jq -c --arg kanji "$KANJI" --arg kana "$KANA" "$JQ_DEFS"'
      [(.data // [])[] | select(any(.japanese[]; (.reading // .word) == $kana and ($kanji == "" or .word == $kanji)))] as $m
      | {found: ($m | length), type: ([$m[] | type_of | select(. != null)][0])}' <<< "$RESPONSE")"
    TYPE="$(jq -r '.type // ""' <<< "$RESULT")"
    if [[ "$(jq -r '.found' <<< "$RESULT")" -eq 0 ]]; then
      echo "${KANJI:-$KANA}: not found on Jisho, skipped."
      NOT_FOUND=$((NOT_FOUND + 1))
    elif [[ -z "$TYPE" ]]; then
      echo "${KANJI:-$KANA}: no verb or adjective type (noun?)."
      NO_TYPE=$((NO_TYPE + 1))
    else
      jq -r --arg kanji "$KANJI" --arg kana "$KANA" --arg t "$TYPE" '
        map(if (.kanji // "") == $kanji and .kana == $kana
            then (if .kanji then {kanji} else {} end) + {kana, type: $t} + del(.kanji, .kana)
            else . end)
        | "[\n  " + (map(tojson) | join(",\n  ")) + "\n]"' "$FILE" > "$FILE.tmp"
      mv "$FILE.tmp" "$FILE"
      echo "${KANJI:-$KANA}: $TYPE"
      ADDED=$((ADDED + 1))
    fi
    sleep 1
  done < <(jq -c '.[] | select(.type == null)' "$FILE")
  echo "Types added: $ADDED, no verb or adjective type: $NO_TYPE, not found: $NOT_FOUND."
  exit 0
fi

if ! RESPONSE="$(search "$WORD")"; then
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
      + (type_of as $t | if $t then "  \($t)" else "" end)
      + "\n     " + (meanings | join("; "))' <<< "$RESPONSE"
  read -r -p "Number (Enter to cancel): " CHOICE || true
fi
if ! [[ "$CHOICE" =~ ^[0-9]+$ ]] || ((CHOICE < 1 || CHOICE > COUNT)); then
  echo "No valid choice, nothing added."
  exit 1
fi

INDEX=$((CHOICE - 1))
FORM="$(jq -c --argjson i "$INDEX" "$JQ_DEFS"' .data[$i] | (form | if .kanji == null then del(.kanji) else . end)
  + (type_of as $t | if $t then {type: $t} else {} end)' <<< "$RESPONSE")"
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
                | (if .type == null and $e.type != null then .type = $e.type else . end)
              else . end)
     else . + [$e] end)
  | "[\n  " + (map(tojson) | join(",\n  ")) + "\n]"' "$FILE" > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"

echo "$ACTION $(jq -c --argjson e "$ENTRY" "$JQ_KEY"' .[] | select(key == ($e | key))' "$FILE")"

# The kanji of the word (each once) with their JLPT level, according to
# kanjiapi.dev. It uses the old scale of KANJIDIC: 4 is about N5, 3 N4, 2 N3/N2
# and 1 N1. "–" means that the kanji is in no JLPT list, "?" that it could not
# be fetched.
while IFS= read -r KANJI_CHAR; do
  LEVEL="?"
  if INFO="$(curl -fsS -A "learn-japanese add-vocab.sh" "$KANJI_API/$(printf %s "$KANJI_CHAR" | jq -sRr @uri)" 2> /dev/null)"; then
    LEVEL="$(jq -r '{"4": "N5", "3": "N4", "2": "N3/N2", "1": "N1"}[(.jlpt // 0 | tostring)] // "–"' <<< "$INFO")"
  fi
  echo "$KANJI_CHAR $LEVEL"
done < <(jq -r '(.kanji // "") | explode
  | map(select(. >= 13312 and . <= 19903 or . >= 19968 and . <= 40959) | [.] | implode)
  | reduce .[] as $c ([]; if any(.[]; . == $c) then . else . + [$c] end) | .[]' <<< "$ENTRY")
