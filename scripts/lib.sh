#! /bin/bash
#
# Functions shared by add-kanji.sh and add-vocab.sh (this file is sourced).
#

LIB_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" &> /dev/null && pwd)"
readonly LIB_DIR
readonly KANJI_DIR="$LIB_DIR/../data/kanji"
readonly VOCAB_DIR="$LIB_DIR/../data/vocab"

# Succeeds if the two directories are the same one.
function same_dir {
  [[ "$(cd "$1" 2> /dev/null && pwd)" == "$(cd "$2" 2> /dev/null && pwd)" ]]
}

# Prints the path of a file given with -f: either a path (when it has a "/"),
# or the name of a file of DIR, with or without .json (N5 or N5.json).
function data_file {
  local dir="$1"
  local value="$2"
  if [[ "$value" == */* ]]; then
    echo "$value"
  else
    echo "$dir/${value%.json}.json"
  fi
}

# Creates the file (an empty list) if it does not exist. When it is in DIR, the
# manifests are updated too.
function ensure_file {
  local file="$1"
  local dir="$2"
  if [[ -f "$file" ]]; then
    return 0
  fi
  echo "[]" > "$file"
  echo "Created $file" >&2
  if same_dir "$(dirname "$file")" "$dir"; then
    "$LIB_DIR/make-manifest.sh" > /dev/null
    echo "Manifests updated" >&2
  fi
}

# Asks which file of DIR to use, or a new one, and prints its path. The
# questions go to the terminal (stderr), so the result can be captured.
function choose_file {
  local dir="$1"
  local files=()
  local f n choice name

  if [[ ! -t 0 ]]; then
    echo "Error: no file given (-f) and no terminal to ask for it." >&2
    return 1
  fi
  for f in "$dir"/*.json; do
    if [[ -f "$f" && "$(basename "$f")" != "index.json" ]]; then
      files+=("$f")
    fi
  done

  echo "Files of $(basename "$dir"):" >&2
  n=0
  if (( ${#files[@]} > 0 )); then
    for f in "${files[@]}"; do
      n=$((n + 1))
      echo "  $n) $(basename "$f") ($(jq length "$f" 2> /dev/null || echo "?"))" >&2
    done
  fi
  echo "  n) a new file" >&2
  read -r -p "File (Enter to cancel): " choice || true

  if [[ "$choice" =~ ^[0-9]+$ ]] && (( choice >= 1 && choice <= n )); then
    echo "${files[$((choice - 1))]}"
  elif [[ "$choice" == "n" ]]; then
    read -r -p "Name of the new file (e.g. N3): " name || true
    if ! [[ "$name" =~ ^[A-Za-z0-9_-]+(\.json)?$ ]]; then
      echo "Invalid name, cancelled." >&2
      return 1
    fi
    echo "$dir/${name%.json}.json"
  else
    echo "Cancelled." >&2
    return 1
  fi
}

# Prints the kanji of a text, each once, one per line.
function kanji_chars {
  jq -Rr 'explode
    | map(select(. >= 13312 and . <= 19903 or . >= 19968 and . <= 40959) | [.] | implode)
    | reduce .[] as $c ([]; if any(.[]; . == $c) then . else . + [$c] end) | .[]' <<< "$1"
}

# Succeeds if the kanji is in the file.
function kanji_in_file {
  [[ -f "$2" ]] && jq -e --arg k "$1" 'any(.[]; .character == $k)' "$2" > /dev/null
}

# Succeeds if the kanji is in one of the files of data/kanji.
function kanji_known {
  local f
  for f in "$KANJI_DIR"/*.json; do
    if [[ "$(basename "$f")" != "index.json" ]] && kanji_in_file "$1" "$f"; then
      return 0
    fi
  done
  return 1
}
