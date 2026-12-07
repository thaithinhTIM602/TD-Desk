# Install a clickable Mac app once and update its pointer when the active kit changes.
td_install_shortcut() {
  local title="$1" target="$2" directory="$HOME/Applications" stage script
  local result=1
  print -r -- "$PWD/$target" > "$support/active-launcher.$$.new" &&
    mv -f "$support/active-launcher.$$.new" "$support/active-launcher" || return 1
  [[ -d "$directory/$title.app" ]] && return 0

  mkdir -p "$directory" || return 1
  stage=$(/usr/bin/mktemp -d "$directory/.td-install.XXXXXX") || return 1
  script="$stage/launcher.applescript"
  if /usr/bin/sed "s/TD_DESK_EDITION/$title/g" "$PWD/setup/shortcut.applescript" > "$script" &&
      /usr/bin/osacompile -o "$stage/$title.app" "$script" &&
      /bin/mv -n "$stage/$title.app" "$directory/"; then
    if [[ -d "$directory/$title.app" ]]; then
      result=0
      /usr/bin/osascript -l JavaScript -e 'function run(a){ObjC.import("AppKit");const icon=$.NSImage.alloc.initWithContentsOfFile(a[0]);if(icon)$.NSWorkspace.sharedWorkspace.setIconForFileOptions(icon,a[1],0)}' "$PWD/ui/sky/mark.png" "$directory/$title.app" >/dev/null 2>&1 || true
    fi
  fi
  /bin/rm -rf "$stage"
  return "$result"
}
