#!/bin/zsh -f
set -eu
cd "${0:A:h}"
/bin/zsh setup/prepare-sections.zsh
print 'Preparing the optional local image model (5.21 GB for a fresh installation).'
exec ./engine/desk-web-mac-arm64 -kit "$PWD" -utility illustration
