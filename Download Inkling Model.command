#!/bin/zsh -f
set -eu
umask 077
cd "${0:A:h}"
/bin/zsh setup/prepare-sections.zsh
./engine/desk-web-mac-arm64 -quality download-inkling
