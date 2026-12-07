# Keep the source refresher available while the main Desk window is closed.
td_install_refresher() {
  local service="com.td.deskbook.refresh" support="$HOME/Library/Application Support/TD Desk"
  local reloaded=0 current_job
  local agents="$HOME/Library/LaunchAgents" plist tmp target domain="gui/$(id -u)"
  plist="$agents/$service.plist"; target="$support/Reference Updater"; tmp="$plist.pending.$$"
  mkdir -p "$support" "$agents" || return 1
  if ! /usr/bin/cmp -s engine/desk-web-mac-arm64 "$target"; then
    /bin/cp engine/desk-web-mac-arm64 "$target.pending.$$" && /bin/chmod 700 "$target.pending.$$" && /bin/mv -f "$target.pending.$$" "$target" || return 1
    reloaded=1
  fi
  if [[ ! -f "$plist" || "$(/usr/bin/plutil -extract ProgramArguments.1 raw -o - "$plist" 2>/dev/null)" != "-refresh-only" || "$(/usr/bin/plutil -extract StartCalendarInterval.Hour raw -o - "$plist" 2>/dev/null)" != 12 || "$(/usr/bin/plutil -extract StartCalendarInterval.Minute raw -o - "$plist" 2>/dev/null)" != 0 ]] || /usr/bin/plutil -extract StartInterval raw -o - "$plist" >/dev/null 2>&1; then
    /usr/bin/plutil -create xml1 "$tmp" &&
    /usr/bin/plutil -insert Label -string "$service" "$tmp" &&
    /usr/bin/plutil -insert ProgramArguments -xml '<array/>' "$tmp" &&
    /usr/bin/plutil -insert ProgramArguments.0 -string "$target" "$tmp" &&
    /usr/bin/plutil -insert ProgramArguments.1 -string '-refresh-only' "$tmp" &&
    /usr/bin/plutil -insert RunAtLoad -bool true "$tmp" &&
    /usr/bin/plutil -insert StartCalendarInterval -xml '<dict><key>Hour</key><integer>12</integer><key>Minute</key><integer>0</integer></dict>' "$tmp" &&
    /usr/bin/plutil -insert ProcessType -string Background "$tmp" &&
    /usr/bin/plutil -insert LowPriorityIO -bool true "$tmp" &&
    /bin/mv -f "$tmp" "$plist" || { /bin/rm -f "$tmp"; return 1; }
    reloaded=1
  fi
  if current_job=$(/bin/launchctl print "$domain/$service" 2>/dev/null); then
    if [[ $reloaded == 0 && "$current_job" == *-refresh-only* ]]; then return 0; fi
    /bin/launchctl bootout "$domain/$service" >/dev/null 2>&1 || return 1
  fi
  /bin/launchctl bootstrap "$domain" "$plist" || return 1
}
