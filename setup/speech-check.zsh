#!/bin/zsh -f
# Exercise the actual speech-only launcher in an empty kit, then transcribe a known phrase.
set -eu
setopt pipefail
umask 077
cd "${0:A:h:h}"
root="$PWD"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/td-speech-check.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
kit="$tmp/kit"
mkdir -p "$kit/engine" "$kit/setup"
launcher='Open TD Desk.command'
[[ ! -f 'Open TD Desk Mini.command' ]] || launcher='Open TD Desk Mini.command'
cp "$launcher" "$kit/"
cp setup/{assets,chat-engine}.zsh "$kit/setup/"
cp engine/desk-web-mac-arm64 "$kit/engine/"
cp setup/model.sha256 "$kit/setup/"
# The downloader uses the user's normal bandwidth budget and may adopt an already
# verified Small file on the mini. The initially empty kit must acquire only Small.
(cd "$kit" && /bin/zsh "./$launcher" --speech-only)
models=("$kit"/models/*(ND.))
(( ${#models} == 1 )) && [[ "${models[1]:t}" == ggml-small.bin ]] || { print -u2 'Unexpected speech-only asset set'; exit 1; }
model="$models[1]"
[[ "$(/usr/bin/stat -f %z "$model")" == 487601967 ]]
sum=$(/usr/bin/shasum -a 256 "$model")
[[ "${sum%% *}" == 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b ]]
sum=$(/usr/bin/shasum -a 256 engine/whisper-mac-arm64.tar.gz)
[[ "${sum%% *}" == 905b23ee2026e9887db8e5f69d39b7e2d3b6b4104c79eb430d59a0bba442dee8 ]]
tar xzf engine/whisper-mac-arm64.tar.gz -C "$tmp"
for exe in "$tmp"/speech/{lib,bin}/*; do /usr/bin/codesign --force --sign - --timestamp=none "$exe"; done
"$tmp/speech/bin/whisper-cli" -m "$model" -f "$root/setup/speech-check.wav" -l auto -otxt -of "$tmp/result" -np
/usr/bin/grep -Eiq 'hotel has a blue door' "$tmp/result.txt"
print 'PASS speech-only assets and automatic-language transcription.'
