#!/bin/zsh -f
set -eu
cd "${0:A:h}"
dest=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "Choose your USB drive or destination folder")')
choice=$(/usr/bin/osascript -e 'button returned of (display dialog "Which installed models should be included?" buttons {"Cancel","Core only","All installed"} default button "Core only")')
mode=core
[[ "$choice" != "All installed" ]] || mode=installed
exec ./engine/desk-web-mac-arm64 -kit "$PWD" -utility usb -- "$dest" "$mode"
