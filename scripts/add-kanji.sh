#! /bin/bash
#
# Adds one or more kanji to a JSON file of ../data/kanji/, with their readings
# (converted to romaji) and meanings fetched from kanjiapi.dev.
#
# Usage: ./add-kanji.sh <kanji> <file.json>
#   e.g. ./add-kanji.sh 猫 ../data/kanji/N3.json
#        ./add-kanji.sh 日月火 ../data/kanji/N5.json   (several at once)
#
# Requires: curl and jq. Then run ./make-manifest.sh if you created
# a new file.

set -Eeuo pipefail

readonly API="${KANJI_API:-https://kanjiapi.dev/v1/kanji}"

if [[ $# -ne 2 ]]; then
  echo "Usage: $0 <kanji> <file.json>"
  exit 1
fi

for cmd in curl jq; do
  if ! command -v "$cmd" > /dev/null; then
    echo "Error: $cmd is required."
    exit 1
  fi
done

readonly KANJI_LIST="$1"
readonly FILE="$2"

# Create the file if it does not exist.
if [[ ! -f "$FILE" ]]; then
  echo "[]" > "$FILE"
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
  kunyomi: ([(.kun_readings // [])[] | split(".")[0] | gsub("-"; "") | select(length > 0) | romaji] | dedupe),
  meanings: ((.meanings // [])[:5])
}'

for k in $(jq -Rr 'split("")[]' <<< "$KANJI_LIST"); do
  if jq -e --arg k "$k" 'any(.[]; .character == $k)' "$FILE" > /dev/null; then
    echo "$k: already in $FILE, skipped."
    continue
  fi

  if ! data="$(curl -fsS "$API/$(printf %s "$k" | jq -sRr @uri)" 2> /dev/null)"; then
    echo "$k: not found (or network error), skipped."
    continue
  fi

  entry="$(jq -c --arg dig "$DIGRAPH" --arg single "$SINGLE" "$JQ_ENTRY" <<< "$data")"
  jq -r --argjson e "$entry" '(. + [$e]) | "[\n  " + (map(tojson) | join(",\n  ")) + "\n]"' \
    "$FILE" > "$FILE.tmp"
  mv "$FILE.tmp" "$FILE"
  echo "$k: added $entry"
done
