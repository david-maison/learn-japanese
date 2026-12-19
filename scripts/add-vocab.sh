#! /bin/bash
#
# Adds a word to a JSON file of ../data/vocab/, searched on jisho.org
# (unofficial API). The romaji is not stored: the app computes it from the kana.
#
# Usage: ./add-vocab.sh [-n NUMBER] [-m MEANINGS] [-f FILE] [-k KANJI_FILE] [<word>]
#        ./add-vocab.sh --fill-types [-f FILE]
#   <word>  romaji, kana or kanji (anything you can search on jisho.org); the
#           script asks for it first if it is missing
#   -n      pick this search result without asking
#   -m      your meanings, separated by commas, instead of asking for them
#   -f      the file: a path, or the name of a file of ../data/vocab/ (N5 or
#           N5.json). Without it, the script asks for it, among the existing
#           files or a new one
#   -k      the file of ../data/kanji/ for the new kanji (see below)
#   --fill-types  add the type of the words of the file that have none
#   e.g. ./add-vocab.sh taberu
#        ./add-vocab.sh -f N5 -m "vélo" jitensha
#
# Jisho only gives English meanings: the script shows them and asks for yours
# (Enter keeps the English ones). If the word (same kanji and kana) is already
# in the file, the meanings are added to the existing entry.
# The type of verbs and adjectives (JMdict code, e.g. v1, v5r, adj-i) is added too.
# Then, for each kanji of the word that is in no file of ../data/kanji/, the
# script runs add-kanji.sh, which shows the kanji with its JLPT level and asks
# for its file and meanings (-k gives this file, so that no terminal is needed).
#
# Requires: curl and jq. A new file is added to the manifests automatically.

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly SCRIPT_DIR
source "$SCRIPT_DIR/lib.sh"

readonly API="${JISHO_API:-https://jisho.org/api/v1/search/words}"

CHOICE=""
FILL_TYPES=""
MEANINGS_ARG=""
FILE=""
KANJI_FILE=""
POSITIONAL=()

function exit_usage {
  echo "Usage: $0 [-n NUMBER] [-m MEANINGS] [-f FILE] [-k KANJI_FILE] [<word>]"
  echo "       $0 --fill-types [-f FILE]"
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
    -f)
      check_arg_exist "$1" "${2:-}"
      FILE="$2"
      shift
      ;;
    -k)
      check_arg_exist "$1" "${2:-}"
      KANJI_FILE="$2"
      shift
      ;;
    --fill-types)
      FILL_TYPES=1
      ;;
    *)
      POSITIONAL+=("$1")
  esac
  shift
done

# The file can also be given as the last argument (<word> <file.json>). With
# --fill-types, the only argument is the file.
WORD=""
if [[ -n "$FILL_TYPES" ]]; then
  MAX_ARGS=1
else
  MAX_ARGS=2
  WORD="${POSITIONAL[0]:-}"
fi
if (( ${#POSITIONAL[@]} > MAX_ARGS )) || { [[ -n "$FILE" ]] && (( ${#POSITIONAL[@]} == MAX_ARGS )); }; then
  echo "Error: Too many arguments"
  exit_usage
fi
if (( ${#POSITIONAL[@]} == MAX_ARGS )); then
  FILE="${POSITIONAL[MAX_ARGS - 1]}"
fi
if [[ -n "$FILE" ]]; then
  FILE="$(data_file "$VOCAB_DIR" "$FILE")"
fi
if [[ -n "$KANJI_FILE" ]]; then
  KANJI_FILE="$(data_file "$KANJI_DIR" "$KANJI_FILE")"
fi

readonly MEANINGS_ARG
readonly FILL_TYPES

for cmd in curl jq; do
  if ! command -v "$cmd" > /dev/null; then
    echo "Error: $cmd is required."
    exit 1
  fi
done

if [[ -z "$FILE" && ! -t 0 && -z "$FILL_TYPES" ]]; then
  echo "Error: no file given (-f) and no terminal to ask for it."
  exit 1
fi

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
  if [[ -z "$FILE" ]]; then
    FILE="$(choose_file "$VOCAB_DIR")" || exit 1
  fi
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

if [[ -z "$WORD" ]]; then
  if [[ ! -t 0 ]]; then
    echo "Error: missing word argument"
    exit_usage
  fi
  read -r -p "Word (romaji, kana or kanji): " WORD || true
  if [[ -z "$WORD" ]]; then
    echo "Cancelled."
    exit 1
  fi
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

if [[ -z "$FILE" ]]; then
  FILE="$(choose_file "$VOCAB_DIR")" || exit 1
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

ensure_file "$FILE" "$VOCAB_DIR"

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

# The kanji of the word that are in no file of ../data/kanji/ are added with
# add-kanji.sh, which shows them with their JLPT level and asks what it needs.
MISSING=""
while IFS= read -r KANJI_CHAR; do
  if ! kanji_known "$KANJI_CHAR"; then
    MISSING+="$KANJI_CHAR"
  fi
done < <(kanji_chars "$(jq -r '.kanji // ""' <<< "$ENTRY")")

if [[ -n "$MISSING" ]]; then
  echo "Kanji of the word not yet in data/kanji: $MISSING"
  KANJI_ARGS=()
  if [[ -n "$KANJI_FILE" ]]; then
    KANJI_ARGS=(-f "$KANJI_FILE")
  fi
  if [[ -t 0 || -n "$KANJI_FILE" ]]; then
    "$SCRIPT_DIR/add-kanji.sh" ${KANJI_ARGS[@]+"${KANJI_ARGS[@]}"} "$MISSING" || true
  else
    echo "Add them with ./add-kanji.sh $MISSING"
  fi
fi
