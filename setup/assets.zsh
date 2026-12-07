# The Applications shortcut records the last kit that successfully opened.
# It may live in Downloads or on a different volume. Its files still go
# through the same size and hash validation as any neighboring install.
td_previous_models() {
  local pointer="$1/active-launcher" launcher
  [[ -r "$pointer" ]] || return 1
  IFS= read -r launcher < "$pointer" || return 1
  [[ "$launcher" == /* && -d "${launcher:h}/models" ]] || return 1
  print -r -- "${launcher:h}/models"
}
# Sourced inside the kit directory. The launcher holds the session lock during setup.
td_vision_digest='f70dc3509053962b0d0d3ee8a7eacebf5d60aa560cad78254ae8698516ae029f'
td_notes_digest='aa473d51f451a22f0fcf39ba3330c14bed38a385712b1113440f69df4047a173'
td_rank_digest='4bf3f9269c55954a5ad4d9e0e7fb05b448cb1053818170f497242ff760fd46bb'
td_sha() {
  /usr/bin/shasum -a 256 "$1" | /usr/bin/cut -c 1-64
}

# Preserve a partial transfer across restarts. Only a checksum-verified file becomes ready.
td_valid() {
  [[ -f "$1" ]] || return 1
  ./engine/desk-web-mac-arm64 -check-model "$1" -model-bytes "$2" -model-digest "$3"
}

td_fetch() {
  local url="$1" destination="$2" bytes="$3" upstream_sha="$4"
  local partial="${destination}.partial" current=0
  if [[ -f "$partial" ]]; then current=$(wc -c < "$partial"); fi
  if (( current > bytes )); then mv "$partial" "${partial}.invalid.$$"; current=0; fi
  if (( current < bytes )); then
    if [[ "${TD_TRIAL:-0}" == 1 ]]; then print -u2 "A required candidate model is unavailable."; return 1; fi
    if [[ "${TD_OPTIONAL:-0}" == 1 ]]; then ./engine/desk-web-mac-arm64 -utility budget -- "$((bytes-current))" || return 1; fi
    print "Downloading ${destination:t} (you can close this window and resume later)."
    /usr/bin/curl --fail --location --proto '=https' --proto-redir '=https' --retry 3 --connect-timeout 25 \
      --continue-at - --progress-bar --output "$partial" "$url" || {
        print -u2 "Download interrupted. Reopen TD Desk with Wi-Fi on to resume."; return 1
      }
  fi
  if ! td_valid "$partial" "$bytes" "$upstream_sha"; then
    mv "$partial" "${partial}.invalid.$$"
    print -u2 "This download did not match its published checksum. Reopen TD Desk to fetch a fresh copy."
    return 1
  fi
  mv "$partial" "$destination"
}

td_asset() {
  local destination="$1" url="$2" bytes="$3" digest="$4"
  if [[ "${td_defer_downloads:-0}" == 1 && "${destination:t}" == bge-* && ! -f "$destination" ]]; then return 1; fi
  if [[ -f "$destination" ]]; then
    td_valid "$destination" "$bytes" "$digest" && return 0
    print -u2 "Checksum mismatch for $destination. Move that file out of the models folder and reopen TD Desk to restore it."
    return 1
  fi
  td_fetch "$url" "$destination" "$bytes" "$digest"
}

# A completed GGUF can be hard-linked. A resumed transfer needs a private working copy.
td_copy_working() {
  local from="$1" to="$2" temp="${2}.import.$$"
  if { /bin/cp -c "$from" "$temp" 2>/dev/null || /bin/cp "$from" "$temp"; } && /bin/mv "$temp" "$to"; then
    return 0
  fi
  /bin/rm -f "$temp"
  return 1
}

td_reuse_neighbor() {
  local destination="$1" stage="$2" bytes="$3" digest="$4"
  local neighbor candidate partial pid count
  [[ -f "$destination" ]] && return 0
  local -a neighbors
  neighbors=(../TD-Desk-[0-9]*-MacBook*/models(N/) ../TD-Desk/models ../TD-Desk\ <->/models(N/))
  local saved
  if saved=$(td_previous_models "$HOME/Library/Application Support/TD Desk"); then
    neighbors=("$saved" "${neighbors[@]}")
  fi
  for neighbor in "${neighbors[@]}"; do
    [[ -d "$neighbor" && ! "$neighbor" -ef models ]] || continue
    candidate="$neighbor/${destination:t}"
    if td_valid "$candidate" "$bytes" "$digest"; then
      if /bin/ln "$candidate" "$destination" 2>/dev/null || td_copy_working "$candidate" "$destination"; then
        print -r -- "Reused ${destination:t}."
        return 0
      fi
    fi
  done
  [[ ! -f "$stage" && ! -f "${stage}.partial" ]] || return 0
  for neighbor in "${neighbors[@]}"; do
    [[ -d "$neighbor" && ! "$neighbor" -ef models ]] || continue
    pid=$(cat "$neighbor/../.td-session/pid" 2>/dev/null || true)
    if [[ "$pid" == <1-> ]] && kill -0 "$pid" 2>/dev/null; then continue; fi
    if [[ "$stage" != "$destination" && -f "$neighbor/${stage:t}" ]]; then
      candidate="$neighbor/${stage:t}"
      local stage_sha=$(td_sha "$candidate")
      if [[ "$stage_sha" == "$digest" || "$stage_sha" == "03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8" ]]; then
        td_copy_working "$candidate" "$stage" && return 0
      fi
    fi
    partial="$neighbor/${stage:t}.partial"
    [[ -f "$partial" ]] || continue
    count=$(wc -c < "$partial")
    if (( count > 0 && count <= bytes )) && td_copy_working "$partial" "${stage}.partial"; then
      print -r -- "Resuming ${destination:t} from the earlier download."
      return 0
    fi
  done
  return 0
}

td_prepare_storage() {
  local missing=0 search_missing=0 current=0 i
  local -a files stages sizes digests
  files=(models/TD-Desk-9B-Q4_K_M.gguf models/mmproj-F16.gguf models/bge-m3-q8_0.gguf models/bge-reranker-base-q8_0.gguf)
  sizes=(5680522464 918166080 634553760 303770720)
  stages=(models/.qwen-verified models/mmproj-F16.gguf models/bge-m3-q8_0.gguf models/bge-reranker-base-q8_0.gguf)
  digests=("$(<setup/model.sha256)" "$td_vision_digest" "$td_notes_digest" "$td_rank_digest")
  for (( i=1; i<=${#files}; i++ )); do
    td_reuse_neighbor "${files[$i]}" "${stages[$i]}" "${sizes[$i]}" "${digests[$i]}"
    [[ -f "${files[$i]}" || -f "${stages[$i]}" ]] && continue
    current=0
    [[ ! -f "${stages[$i]}.partial" ]] || current=$(wc -c < "${stages[$i]}.partial")
    if (( current > sizes[i] )); then current=0; fi
    if [[ "${files[$i]:t}" == bge-* ]]; then (( search_missing += sizes[i] - current )) || true; fi
    (( missing = missing + sizes[i] - current )) || true
  done
  if (( missing > 0 )); then
    local avail=$(df -Pk . | awk 'END {print $4}')
    printf 'One-time model download: %.2f GB remaining.\n' "$(( missing / 1000000000.0 ))"
    if [[ "$avail" == <-> ]] && (( missing > avail * 1024 )); then
      if [[ "${td_allow_keyword:-0}" == 1 ]] && (( missing - search_missing <= avail * 1024 )); then td_defer_downloads=1; return 0; fi
      print -u2 'There is not enough free space for the remaining model files. Move the whole kit to a disk with more space and reopen it.'
      return 1
    fi
  fi
}

td_prepare() {
  local qwen='https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5'
  local notes='https://huggingface.co/ggml-org/bge-m3-Q8_0-GGUF/resolve/9eba04c5d75ba5a1595e45de734d36bef4e5cb98'
  local rank='https://huggingface.co/xinming0111/bge-reranker-base-Q8_0-GGUF/resolve/887e593c938598a3ba4aabc14c1a98118776e976'
  local model='models/TD-Desk-9B-Q4_K_M.gguf' stage='models/.qwen-verified' digest
  digest=$(<setup/model.sha256)
  mkdir -p models
  td_prepare_storage || return 1
  if [[ -f "$model" ]]; then
    if ! td_valid "$model" 5680522464 "$digest"; then
      print -u2 "Checksum mismatch for $model. Move that file out of the models folder and reopen TD Desk to restore it."
      return 1
    fi
  else
    if [[ ! -f "$stage" ]]; then
      print 'Preparing the 5.68 GB chat model.'
      td_fetch "$qwen/Qwen3.5-9B-Q4_K_M.gguf" "$stage" 5680522464 03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8 || return 1
    fi
    # Only fixed-length metadata fields change. Applying these writes twice is safe.
    /bin/dd if=setup/name.patch of="$stage" bs=1 seek=139 conv=notrunc 2>/dev/null || return 1
    /bin/dd if=setup/chat-template.patch of="$stage" bs=1 seek=10934942 conv=notrunc 2>/dev/null || return 1
    if ! td_valid "$stage" 5680522464 "$digest"; then
      mv "$stage" "${stage}.invalid.$$"
      print -u2 'The personalized model did not verify. Reopen TD Desk to rebuild it.'
      return 1
    fi
    mv "$stage" "$model"
  fi
  td_asset models/mmproj-F16.gguf "$qwen/mmproj-F16.gguf" 918166080 "$td_vision_digest" || return 1
  td_asset models/bge-m3-q8_0.gguf "$notes/bge-m3-q8_0.gguf" 634553760 "$td_notes_digest" || td_defer_search models/bge-m3-q8_0.gguf || return 1
  td_asset models/bge-reranker-base-q8_0.gguf "$rank/bge-reranker-base-q8_0.gguf" 303770720 "$td_rank_digest" || td_defer_search models/bge-reranker-base-q8_0.gguf || return 1
}

# Never load a model that failed verification. Only missing retrieval files may be deferred.
td_defer_search() {
  [[ "${td_allow_keyword:-0}" == 1 && ! -e "$1" ]] || return 1
  case "${1:t}" in
    bge-m3-q8_0.gguf|bge-reranker-base-q8_0.gguf)
      print -u2 "Continuing without ${1:t}. Offline keyword search is available."
      ;;
    *) return 1 ;;
  esac
}
