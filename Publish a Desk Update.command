#!/bin/zsh -f
set -eu
cd "${0:A:h}"
folder=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "Choose the private synced releases folder shared with your other Mac.")')
/bin/zsh setup/prepare-sections.zsh
./engine/desk-web-mac-arm64 -kit "$PWD" -release publish -- "$folder"
