# Prepare the optional renderer separately so a failed image startup leaves chat available.
td_open_illustrator() {
  local target="$1"
  if [[ "$(td_sha engine/sd-metal.zip)" != 5a68c9d8b5158d5089fc99b2cd989431ecf3d67b9fa6659d716c6d7abd946c95 ]]; then
    print -u2 'The bundled image engine did not verify.'
    return 1
  fi
  mkdir "$target" && /usr/bin/unzip -qo engine/sd-metal.zip sd-cli libstable-diffusion.dylib -d "$target" && /bin/chmod 700 "$target/sd-cli" || return 1
  if "$target/sd-cli" --version > "$target/startup.log" 2>&1; then return 0; fi
  print -u2 'The local image engine needs macOS 26 or newer. Its startup message follows.'
  /usr/bin/tail -4 "$target/startup.log" >&2
  return 1
}
