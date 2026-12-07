#!/bin/zsh
set -eu
cd "${0:A:h}/.."
app='TD Desk'
[[ -f 'Open TD Desk Mini.command' ]] && app='TD Desk Mini'
session="$HOME/Library/Application Support/$app/current-session"
[[ -s "$session" ]] || { print -u2 "Open $app first."; exit 1; }
url="$(<"$session")"
[[ "$url" == http://127.0.0.1:<->/*'#key='* ]] || { print -u2 "Reopen the TD Desk launcher."; exit 1; }
/usr/bin/open "http://127.0.0.1:${${url#http://127.0.0.1:}%%/*}/retrieval-check.html#${url##*#}"
