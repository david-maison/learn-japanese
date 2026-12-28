#! /bin/bash
#
# Adds one or more kanji to a JSON file of ../data/kanji/, with their readings
# (converted to romaji) and meanings fetched from kanjiapi.dev.
#
# Usage: ./add-kanji.sh [-f FILE] [-m MEANINGS] [<kanji>]
#   <kanji>  the kanji to add, several can be given at once (日月火)
#   -f       the file: a path, or the name of a file of ../data/kanji/ (N5 or
#            N5.json). Without it, the script asks for it for each kanji, among the existing
#            files or a new one
#   -m       your meanings, separated by commas (for a single kanji). Without
#            it, the script asks for them (Enter keeps the English ones)
#   e.g. ./add-kanji.sh 猫
#        ./add-kanji.sh -f N3 -m "chat" 猫
#        ./add-kanji.sh -f N5 日月火
#
# Whenever the script has to ask something, it first shows what it knows about
# the kanji: readings, meanings and JLPT level (old scale of KANJIDIC: 4 is about
# N5, 3 N4, 2 N3/N2 and 1 N1; "–" means that the kanji is in no JLPT list).
#
# Requires: curl and jq. A new file is added to the manifests automatically.

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly SCRIPT_DIR
source "$SCRIPT_DIR/lib.sh"

readonly API="${KANJI_API:-https://kanjiapi.dev/v1/kanji}"

FILE=""
MEANINGS_ARG=""
POSITIONAL=()

function exit_usage {
  echo "Usage: $0 [-f FILE] [-m MEANINGS] [<kanji>]"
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
    -f)
      check_arg_exist "$1" "${2:-}"
      FILE="$2"
      shift
      ;;
    -m)
      check_arg_exist "$1" "${2:-}"
      MEANINGS_ARG="$2"
      shift
      ;;
    *)
      POSITIONAL+=("$1")
  esac
  shift
done

# The file can also be given as the last argument (<kanji> <file.json>).
if (( ${#POSITIONAL[@]} > 2 )) || { (( ${#POSITIONAL[@]} == 2 )) && [[ -n "$FILE" ]]; }; then
  echo "Error: Too many arguments"
  exit_usage
fi
KANJI_LIST="${POSITIONAL[0]:-}"
if (( ${#POSITIONAL[@]} == 2 )); then
  FILE="${POSITIONAL[1]}"
fi
if [[ -n "$FILE" ]]; then
  FILE="$(data_file "$KANJI_DIR" "$FILE")"
fi

for cmd in curl jq; do
  if ! command -v "$cmd" > /dev/null; then
    echo "Error: $cmd is required."
    exit 1
  fi
done

if [[ -z "$KANJI_LIST" ]]; then
  if [[ ! -t 0 ]]; then
    echo "Error: missing kanji argument"
    exit_usage
  fi
  read -r -p "Kanji to add: " KANJI_LIST || true
fi
KANJIS="$(kanji_chars "$KANJI_LIST")"
if [[ -z "$KANJIS" ]]; then
  echo "Error: no kanji in \"$KANJI_LIST\""
  exit 1
fi
if [[ -n "$MEANINGS_ARG" && "$(wc -l <<< "$KANJIS")" -gt 1 ]]; then
  echo "Error: -m can only be used with a single kanji"
  exit 1
fi
if [[ -z "$FILE" && ! -t 0 ]]; then
  echo "Error: no file given (-f) and no terminal to ask for it."
  exit 1
fi

# kana -> romaji (Hepburn); katakana is converted to hiragana first.
readonly SINGLE="あ=a い=i う=u え=e お=o か=ka き=ki く=ku け=ke こ=ko さ=sa し=shi す=su せ=se そ=so た=ta ち=chi つ=tsu て=te と=to な=na に=ni ぬ=nu ね=ne の=no は=ha ひ=hi ふ=fu へ=he ほ=ho ま=ma み=mi む=mu め=me も=mo や=ya ゆ=yu よ=yo ら=ra り=ri る=ru れ=re ろ=ro わ=wa を=o ん=n が=ga ぎ=gi ぐ=gu げ=ge ご=go ざ=za じ=ji ず=zu ぜ=ze ぞ=zo だ=da ぢ=ji づ=zu で=de ど=do ば=ba び=bi ぶ=bu べ=be ぼ=bo ぱ=pa ぴ=pi ぷ=pu ぺ=pe ぽ=po ぁ=a ぃ=i ぅ=u ぇ=e ぉ=o"
readonly DIGRAPH="き=ky し=sh ち=ch に=ny ひ=hy み=my り=ry ぎ=gy じ=j ぢ=j び=by ぴ=py"

readonly JQ_ENTRY='
def pairs($s): $s | split(" ") | map(split("=") | {k: .[0], v: .[1]});
def hira: explode | map(if . >= 12449 and . <= 12534 then . - 96 else . end) | implode;
def romaji:
  hira
  | reduce ((pairs($dig)[] as $d | pairs("ゃ=a ゅ=u ょ=o")[] as $s
             | {k: ($d.k + $s.k), v: ($d.v + $s.v)}), pairs($single)[]) as $x (.; gsub($x.k; $x.v))
  | gsub("っ$"; "") | gsub("っch"; "tch") | gsub("っ(?<c>[a-z])"; "\(.c)\(.c)")
  | gsub("(?<v>[aiueo])ー"; "\(.v)\(.v)");
def dedupe: reduce .[] as $x ([]; if any(.[]; . == $x) then . else . + [$x] end);
{
  character: .kanji,
  onyomi: ([(.on_readings // [])[] | romaji] | dedupe),
  kunyomi: ([(.kun_readings // [])[] | gsub("-"; "") | select(length > 0) | romaji] | dedupe),
  meanings: ((.meanings // [])[:5])
}'

# What the script knows about a kanji (its entry and its JLPT level).
function show_info {
  echo "$1  JLPT $3"
  echo "  on'yomi:  $(jq -r '.onyomi | if length == 0 then "–" else join(", ") end' <<< "$2")"
  echo "  kun'yomi: $(jq -r '.kunyomi | if length == 0 then "–" else join(", ") end' <<< "$2")"
  echo "  meanings: $(jq -r '.meanings | if length == 0 then "–" else join(", ") end' <<< "$2")"
}

while IFS= read -r -u 3 K; do
  # Without -f, the file is asked for each kanji (their levels may differ).
  TARGET="$FILE"
  if kanji_in_file "$K" "$TARGET"; then
    echo "$K: already in $TARGET, skipped."
    continue
  fi

  if ! INFO="$(curl -fsS -A "learn-japanese add-kanji.sh" "$API/$(printf %s "$K" | jq -sRr @uri)" 2> /dev/null)"; then
    echo "$K: not found (or network error), skipped."
    continue
  fi
  BASE="$(jq -c --arg dig "$DIGRAPH" --arg single "$SINGLE" "$JQ_ENTRY" <<< "$INFO")"
  LEVEL="$(jq -r '{"4": "N5", "3": "N4", "2": "N3/N2", "1": "N1"}[(.jlpt // 0 | tostring)] // "–"' <<< "$INFO")"

  # Asking something: show the kanji first.
  if [[ -t 0 && ( -z "$FILE" || -z "$MEANINGS_ARG" ) ]]; then
    show_info "$K" "$BASE" "$LEVEL"
  fi
  if [[ -z "$TARGET" ]]; then
    if ! TARGET="$(choose_file "$KANJI_DIR")"; then
      echo "$K: skipped."
      continue
    fi
    if kanji_in_file "$K" "$TARGET"; then
      echo "$K: already in $TARGET, skipped."
      continue
    fi
  fi

  MEANINGS="$(jq -c '.meanings' <<< "$BASE")"
  ANSWER="$MEANINGS_ARG"
  if [[ -z "$ANSWER" && -t 0 ]]; then
    read -r -p "Your meanings, separated by commas (Enter to keep the English ones): " ANSWER || true
  fi
  if [[ -n "$ANSWER" ]]; then
    MEANINGS="$(jq -nc --arg m "$ANSWER" '$m | split(",") | map(gsub("^\\s+|\\s+$"; "")) | map(select(length > 0))')"
  fi
  if [[ "$MEANINGS" == "[]" ]]; then
    echo "$K: no meaning, skipped."
    continue
  fi
  ENTRY="$(jq -c --argjson m "$MEANINGS" '.meanings = $m' <<< "$BASE")"

  ensure_file "$TARGET" "$KANJI_DIR"
  jq -r --argjson e "$ENTRY" '(. + [$e]) | "[\n  " + (map(tojson) | join(",\n  ")) + "\n]"' \
    "$TARGET" > "$TARGET.tmp"
  mv "$TARGET.tmp" "$TARGET"
  echo "$K: added $ENTRY"
done 3<<< "$KANJIS"
