#! /bin/bash
#
# Regenerates data/kanji/index.json and data/vocab/index.json from the .json
# files in these directories.
#

set -Eeuo pipefail
shopt -s nullglob

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly SCRIPT_DIR

for dir in kanji vocab; do
  if ! cd "$SCRIPT_DIR"/../data/"$dir"; then
    echo "Error: Fail to locate $dir directory."
    exit 1
  fi

  OUT=""
  SEP=""

  for f in *.json; do
    if [[ "$f" != "index.json" ]]; then
       OUT+="$SEP\"$f\""
       SEP=","
    fi
  done
  echo "[$OUT]" > index.json

  echo "$dir: [$OUT]"
done

echo "Done."
