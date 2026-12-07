#!/bin/zsh -f
set -eu
cd "${0:A:h}"
choice=$(/usr/bin/osascript -e 'button returned of (display dialog "Use the included verification data for the main chat model and file search, or select your offline pack for other installed models." buttons {"Cancel","Offline pack","Included data"} default button "Included data")')
if [[ "$choice" == "Included data" ]]; then manifest="$PWD/setup/core-chunks.json";else manifest=$(/usr/bin/osascript -e 'POSIX path of (choose file with prompt "Select model-chunks.json from your verified offline pack")');fi
model=$(/usr/bin/osascript -e 'text returned of (display dialog "Enter the model filename to repair" default answer "")')
exec ./engine/desk-web-mac-arm64 -kit "$PWD" -utility repair -- "$model" "$manifest"
