#! /bin/bash
#
# Regenerates data/kanji/index.json from the .json files in data/kanji/.
#

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly SCRIPT_DIR

if ! cd "$SCRIPT_DIR"/../data/kanji; then
  echo "Error: Fail to locate kanji directory."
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

echo "Done."
