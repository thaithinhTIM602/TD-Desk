# The router must accept the same arguments as the launcher. Older Homebrew
# builds can print a version even when they do not implement the model router.
td_engine_compatible() {
  local executable="$1" logs="$2" option
  [[ -x "$executable" ]] || return 1
  "$executable" --version > "$logs/version.log" 2>&1 || return 1
  "$executable" --help > "$logs/engine-help.log" 2>&1 || return 1
  for option in --offline --api-key-file --cors-origins --models-dir --models-preset --models-max --no-agent --no-ui --no-ui-mcp-proxy --slots --embeddings --reranking --pooling --sleep-idle-seconds; do
    /usr/bin/grep -Eq -- "(^|[ ,])${option}([ ,=]|$)" "$logs/engine-help.log" || return 1
  done
}
td_choose_chat_engine() {
  local homebrew="$1" kit_tool="$2" kit="$3" logs="$4" bundled
  if td_engine_compatible "$homebrew" "$logs"; then
    print -u2 'Using the Homebrew AI engine.'
    print -r -- "$homebrew"
    return 0
  fi
  if [[ -x "$homebrew" ]]; then
    print -u2 'The installed Homebrew engine could not start with the required features. Checking the bundled engine.'
  fi
  bundled=$("$kit_tool" -kit "$kit" -prepare-mac-runtime) || return 1
  if ! td_engine_compatible "$bundled" "$logs"; then
    print -u2 'The bundled engine could not start with the required features.'
    [[ ! -s "$logs/version.log" ]] || tail -4 "$logs/version.log" >&2
    return 1
  fi
  print -r -- "$bundled"
}

# Leave notes_port on the shared router whenever a private indexing worker
# cannot serve its own authenticated model. Both kits include that fallback.
td_start_notes_worker() {
  local candidate="$1" threads="$2" idle="$3" attempt
  notes_port="$port"
  # Use the two retrieval presets in a separate, one-model CPU router.
  # Switching to the cross-encoder leaves the larger chat model resident.
  {
    print 'version = 1'
    print '[*]'
    print 'parallel = 1'
    print 'no-warmup = true'
    print 'n-gpu-layers = 0'
    print "threads = $threads"
    print "threads-batch = $threads"
    if (( idle > 0 )); then print "sleep-idle-seconds = $idle"; fi
    awk '/^\[/ { keep = ($0 == "[td-notes]" || $0 == "[td-rerank]") }
         keep && !/^(n-gpu-layers|gpu-layers) *=/' "$temp_dir/models.ini"
  } > "$temp_dir/retrieval.ini"
  "$server" --offline --host 127.0.0.1 --port "$candidate" --cors-origins localhost --api-key-file "$temp_dir/key" \
    --models-dir "$LLAMA_CACHE" --models-preset "$temp_dir/retrieval.ini" --models-max 1 \
    --no-ui --no-agent --no-ui-mcp-proxy --no-slots --log-verbosity 2 > "$temp_dir/notes.log" 2>&1 &
  notes_pid=$!
  for attempt in {1..40}; do
    if ! kill -0 "$notes_pid" 2>/dev/null; then break; fi
    if /usr/bin/curl --noproxy '*' -fsS --max-time 1 -H "Authorization: Bearer $key" "http://127.0.0.1:$candidate/v1/models" 2>/dev/null | /usr/bin/grep -q '"td-notes"'; then
      notes_port="$candidate"
      return 0
    fi
    sleep 0.25
  done
  kill "$notes_pid" 2>/dev/null || true
  wait "$notes_pid" 2>/dev/null || true
  notes_pid=''
  print -u2 'Source search will use the main local engine.'
}

td_prepare_video() {
  video_cli=""
  [[ "${TD_SAFE:-0}" != 1 ]] || return 0
  local archive="engine/ffmpeg-mac-arm64.gz" target="$temp_dir/ffmpeg"
  if [[ -f "$archive" && "$(td_sha "$archive")" == 8923876afa8db5585022d7860ec7e589af192f441c56793971276d450ed3bbfa ]] &&
     /usr/bin/gunzip -c "$archive" > "$target" && /bin/chmod 700 "$target"; then
    video_cli="$target"
  else
    /bin/rm -f "$target"
    print -u2 'Video export is unavailable because the bundled video engine could not be verified or opened.'
  fi
}


# A long-lived chat may outlive an optional worker. A reused process ID can
# belong to another app by the time this launcher exits.
td_stop_owned_child() {
  local child="${1:-}" parent
  [[ "$child" == <1-> ]] || return 0
  parent=$(/bin/ps -p "$child" -o ppid= 2>/dev/null) || return 0
  if (( parent == $$ )); then
    kill "$child" 2>/dev/null || true
    wait "$child" 2>/dev/null || true
  fi
}
