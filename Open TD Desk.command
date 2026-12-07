#!/bin/zsh -f
set -eu
setopt pipefail
umask 077
cd "${0:A:h}"
if [[ "$(/usr/bin/uname -s)" != Darwin || "$(/usr/sbin/sysctl -n hw.optional.arm64 2>/dev/null || true)" != 1 ]]; then
  print -u2 'This edition needs a Mac with an Apple M-series chip.'
  exit 1
fi
support="$HOME/Library/Application Support/TD Desk"
mkdir -p "$support"
td_open_session() {
  /usr/bin/open "$1" || print -r -- "Open this address in Safari: $1"
}
select_release=0
if [[ -z "${TD_BOOTSTRAP_DONE:-}" && -z "${1:-}" ]]; then
 if [[ -s "$support/current-session" && -s "$support/current-pid" ]]; then
  existing="$(<"$support/current-pid")"; if [[ "$existing" == <1-> ]] && kill -0 "$existing" 2>/dev/null && [[ "$(/bin/ps -p "$existing" -o command= 2>/dev/null)" == *'Open TD Desk.command'* ]]; then
   if [[ -s "$support/current-build" && "$(<"$support/current-build")" == "$existing 6.8.5" ]]; then
    td_open_session "$(<"$support/current-session")"
   else
    print -u2 'An earlier TD Desk is still running. Finish your reply, press Control-C in its Terminal window, then reopen this 6.8.5 launcher.'
   fi
   exit 0
  fi
 fi
 select_release=1
fi
if [[ "${1:-}" != --speech-only ]]; then
  /bin/zsh setup/prepare-sections.zsh || exit 1
fi
if (( select_release )); then
 export TD_DESK_ROOT="$PWD" TD_BOOTSTRAP_DONE=1
 chosen=$(./engine/desk-web-mac-arm64 -kit "$PWD" -release launch) || chosen=''
 if [[ -n "$chosen" && "$chosen" != "$PWD" && -x "$chosen/Open TD Desk.command" ]]; then exec "$chosen/Open TD Desk.command"; fi
fi
source setup/assets.zsh
source setup/chat-engine.zsh
if [[ "${1:-}" == --speech-only ]]; then
 mkdir -p models
 export TD_OPTIONAL=1
 td_asset "$PWD/models/ggml-small.bin" 'https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-small.bin' 487601967 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b
 print 'Speech model ready. Reopen TD Desk.';exit 0
fi
lock="$PWD/.td-session"
# A second launch opens the existing session instead of loading another copy.
if ! mkdir "$lock" 2>/dev/null; then
  previous=$(cat "$lock/pid" 2>/dev/null || true)
  if [[ "$previous" == <1-> ]] && kill -0 "$previous" 2>/dev/null && [[ "$(/bin/ps -p "$previous" -o command= 2>/dev/null)" == *'Open TD Desk.command'* ]]; then
    if [[ -s "$lock/url" ]]; then td_open_session "$(<"$lock/url")"; else print 'TD Desk is already preparing the models in its other window.'; fi
    exit 0
  fi
  # A newly created lock may not have written its PID yet.
  if [[ -z "$previous" ]]; then
    age=$(( $(date +%s) - $(stat -f %m "$lock") ))
    if (( age < 10 )); then print 'TD Desk is starting in another window.'; exit 0; fi
  fi
  mv "$lock" "$lock.stale.$$" && mkdir "$lock" || { print -u2 'Please reopen TD Desk.'; exit 1; }
  rm -f "$lock.stale.$$/pid" "$lock.stale.$$/url"
  rmdir "$lock.stale.$$" 2>/dev/null || true
fi
print -r -- "$$" > "$lock/pid"
temp_dir=''
server_pid=''
web_pid=''
notes_pid=''
td_cleanup() {
  if [[ -s "$support/current-pid" && "$(<"$support/current-pid")" == "$$" ]]; then rm -f "$support/current-session" "$support/current-pid" "$support/current-build"; fi
  td_stop_owned_child "$web_pid"
  td_stop_owned_child "$notes_pid"
  td_stop_owned_child "$server_pid"
  if [[ -n "$temp_dir" && -d "$temp_dir" ]]; then rm -rf "$temp_dir"; fi
  if [[ -f "$lock/pid" && "$(<"$lock/pid")" == "$$" ]]; then rm -f "$lock/pid" "$lock/url"; rmdir "$lock" || true; fi
}
trap td_cleanup EXIT
trap 'exit 130' INT HUP
trap 'exit 143' TERM
print 'TD Desk 6.8.5 • Preparing the local AI engine…'
temp_dir=$(/usr/bin/mktemp -d "${TMPDIR:-/tmp}/td-desk.XXXXXXXX")
brew_server='/opt/homebrew/opt/llama.cpp/bin/llama-server'
server=$(td_choose_chat_engine "$brew_server" "$PWD/engine/desk-web-mac-arm64" "$PWD" "$temp_dir") || exit 1
td_engine_failure() {
  local engine_exit="$1" log_file="$2"
  tail -12 "$log_file" >&2
  if /usr/bin/grep -Eiq "couldn.t bind HTTP server socket|address already in use" "$log_file"; then
    print -u2 'The engine could not bind its local port. Reopen TD Desk for a different port.'
  else
    print -u2 "The AI engine stopped before chat opened (exit $engine_exit)."
    if [[ "$server" == "$brew_server" ]]; then
      print -u2 'The Homebrew engine failed to start. Check the error above and the Homebrew version with /opt/homebrew/opt/llama.cpp/bin/llama-server --version.'
    else
      print -u2 'If macOS blocks the bundled engine, TD Desk can use the Homebrew edition. Install it with /opt/homebrew/bin/brew install llama.cpp and reopen this launcher.'
    fi
    print -u2 "Engine location: $server"
  fi
}
if [[ "${TD_TRIAL:-0}" != 1 ]]; then
 source setup/background.zsh
 td_install_refresher || print -u2 'Background updates are unavailable. TD Desk will check while open.'
fi
print 'TD Desk • Checking local model files…'
# A normal offline launch can search saved text while new weights are missing.
td_allow_keyword=0
[[ -n "${1:-}" || "${TD_TRIAL:-0}" == 1 ]] || td_allow_keyword=1
td_prepare
image_cli=""
if [[ "${TD_SAFE:-0}" != 1 ]] && ./engine/desk-web-mac-arm64 -kit "$PWD" -utility illustration-ready >/dev/null 2>&1; then
  source setup/illustrator.zsh
  if td_open_illustrator "$temp_dir/illustrator"; then image_cli="$temp_dir/illustrator/sd-cli"; fi
fi
td_prepare_video
speech_cli=""
if [[ "${TD_SAFE:-0}" != 1 && -f models/ggml-small.bin ]] && td_valid models/ggml-small.bin 487601967 1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b; then
 if [[ "$(td_sha engine/whisper-mac-arm64.tar.gz)" != 905b23ee2026e9887db8e5f69d39b7e2d3b6b4104c79eb430d59a0bba442dee8 ]]; then print -u2 'Speech engine verification failed.';exit 1;fi
 /usr/bin/tar -xzf engine/whisper-mac-arm64.tar.gz -C "$temp_dir"
 # Re-sign the bundled, relocated Homebrew Mach-O binaries using the macOS ad hoc signer.
 for binary in "$temp_dir"/speech/lib/* "$temp_dir"/speech/bin/*; do /usr/bin/codesign --force --sign - --timestamp=none "$binary" 2>>"$temp_dir/speech-sign.log" || { print -u2 'The bundled speech engine could not be prepared.';exit 1; }; done
 speech_cli="$temp_dir/speech/bin/whisper-cli"
fi
key=$(/usr/bin/uuidgen)
print -r -- "$key" > "$temp_dir/key"
# An isolated cache keeps this installation separate from other local AI tools.
export LLAMA_CACHE="$temp_dir/cache"
mkdir "$LLAMA_CACHE"
export HF_HUB_OFFLINE=1
port=$(( 20000 + RANDOM % 26000 ))
origin="http://127.0.0.1:$port"
cp engine/models.ini "$temp_dir/models.ini"
if [[ "${TD_SAFE:-0}" != 1 ]]; then
 ./engine/desk-web-mac-arm64 -kit "$PWD" -utility adopt
 ./engine/desk-web-mac-arm64 -quality preset >> "$temp_dir/models.ini"
fi
if [[ "${td_allow_keyword:-0}" == 1 && ( ! -f models/bge-m3-q8_0.gguf || ! -f models/bge-reranker-base-q8_0.gguf ) ]]; then
  awk -v notes="$([[ -f models/bge-m3-q8_0.gguf ]] && echo yes)" -v rank="$([[ -f models/bge-reranker-base-q8_0.gguf ]] && echo yes)" '
    /^\[/ { skip = ($0 == "[td-notes]" && !notes) || ($0 == "[td-rerank]" && !rank) }
    !skip' "$temp_dir/models.ini" > "$temp_dir/search-ready.ini"
  mv "$temp_dir/search-ready.ini" "$temp_dir/models.ini"
fi
notes_policy=$(./engine/desk-web-mac-arm64 -kit "$PWD" -study-preset "$temp_dir/models.ini" -engine-exe "$server")
"$server" --offline --host 127.0.0.1 --port "$port" --cors-origins localhost --api-key-file "$temp_dir/key" \
  --models-dir "$LLAMA_CACHE" --models-preset "$temp_dir/models.ini" --models-max 1 --no-ui \
  --no-agent --no-ui-mcp-proxy --slots --log-verbosity 3 > "$temp_dir/runtime.log" 2>&1 &
server_pid=$!
notes_port="$port"
if [[ "$notes_policy" == dedicated && -f models/bge-m3-q8_0.gguf ]]; then
  td_start_notes_worker "$(( 46500 + RANDOM % 12000 ))" 2 120
fi
for attempt in {1..75}; do
  if ! kill -0 "$server_pid" 2>/dev/null; then
    engine_exit=0
    wait "$server_pid" 2>/dev/null || engine_exit=$?
    server_pid=''
    td_engine_failure "$engine_exit" "$temp_dir/runtime.log"
    exit 1
  fi
  if /usr/bin/curl --noproxy '*' -fsS --max-time 2 -H "Authorization: Bearer $key" "$origin/v1/models" 2>/dev/null | /usr/bin/grep -q '"td-desk"'; then
    TD_CHAT_LOG="$temp_dir/runtime.log" "$PWD/engine/desk-web-mac-arm64" -study-session "$temp_dir/study-session.json" -engine-port "$port" -engine-pids "$server_pid,${notes_pid:-0}" -notes-port "$notes_port" -url-file "$temp_dir/origin" -key-file "$temp_dir/key" -ui "$PWD/ui" -ffmpeg "$video_cli" -speech-cli "$speech_cli" -image-cli "$image_cli" -image-models "$PWD/models" -kit "$PWD" > "$temp_dir/web.log" 2>&1 &
    web_pid=$!
    for web_attempt in {1..40}; do
      [[ -s "$temp_dir/origin" ]] && break
      if ! kill -0 "$web_pid" 2>/dev/null; then cat "$temp_dir/web.log" >&2; exit 1; fi
      sleep 0.25
    done
    [[ -s "$temp_dir/origin" ]] || { print -u2 'The chat window failed to start.';exit 1; }
    url="$(<"$temp_dir/origin")/#key=$key"
    if [[ "${TD_SAFE:-0}" == 1 ]]; then url="$(<"$temp_dir/origin")/safe.html#key=$key"; fi
    if [[ "${1:-}" == --self-test ]]; then
      /usr/bin/curl --noproxy '*' -fsS --max-time 780 -H "Authorization: Bearer $key" -X POST "$(<"$temp_dir/origin")/desk/lab/trial" || exit 1
      exit 0
    fi
    if [[ -z "${1:-}" ]]; then
     source setup/app-shortcut.zsh
     td_install_shortcut "TD Desk" "Open TD Desk.command" || print -u2 'The launcher is ready. The optional Applications shortcut could not be installed.'
    fi
    print -r -- "$$" > "$support/current-pid"
    print -r -- "$$ 6.8.5" > "$support/current-build"
    print -r -- "$url" > "$support/current-session"
    print -r -- "$url" > "$lock/url"
    print 'TD Desk is running on your Mac. Leave this window open. Press Control-C here to quit.'
    td_open_session "$url"
    while kill -0 "$web_pid" 2>/dev/null && kill -0 "$server_pid" 2>/dev/null; do sleep 2; done
    print -u2 'TD Desk closed. Reopen its launcher to start another session.'
    exit 0
  fi
  sleep 1
done
tail -20 "$temp_dir/runtime.log" >&2
print -u2 'The local engine did not become ready. Reopen TD Desk to retry.'
exit 1
