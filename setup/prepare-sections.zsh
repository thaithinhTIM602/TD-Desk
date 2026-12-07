#!/bin/zsh -f
# Build the native helper once per extracted kit. Only publish a tested binary.
set -eu
setopt pipefail
umask 077
cd "${0:A:h:h}"
edition=MacBook
[[ ! -f 'Open TD Desk Mini.command' ]] || edition=Mini
target="$PWD/engine/desk-web-mac-arm64"
identity="6.8.5 $edition"
if [[ "${1:-}" != --test && "$("$target" -sections-build 2>/dev/null || true)" == "$identity" ]]; then exit 0; fi
[[ "$(uname -sm)" == 'Darwin arm64' ]] || { print -u2 'Run this command on an Apple Silicon Mac.'; exit 1; }
# macOS zsh locks this file descriptor until this shell exits, including on interruption.
# Keep the lock file so every concurrent launcher uses the same inode.
lock_path="$PWD/engine/.native-build.lock"
: >> "$lock_path"
zmodload zsh/system
print 'Preparing the native helper. The browser opens after setup when launching TD Desk.'
zsystem flock -f build_lock_fd "$lock_path" || { print -u2 'Could not lock this folder for the native build.'; exit 1; }
if [[ "${1:-}" != --test && "$("$target" -sections-build 2>/dev/null || true)" == "$identity" ]]; then exit 0; fi
tmp=$(mktemp -d "$PWD/engine/build.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
export GO111MODULE=off CGO_ENABLED=0 GOTOOLCHAIN=local GOFLAGS='' GOMAXPROCS=2
compiler=$(command -v go || true)
version_info=''
[[ -z "$compiler" ]] || version_info=$("$compiler" version 2>/dev/null || true)
if [[ ! "$version_info" =~ 'go1\.([0-9]+)' ]] || (( match[1] < 25 )); then
  print 'Preparing the Go compiler for the first native build (about 55 MB).'
  archive="$tmp/go.tar.gz"
  curl -fL --retry 2 --connect-timeout 20 --speed-limit 1024 --speed-time 90 -o "$archive" https://go.dev/dl/go1.25.4.darwin-arm64.tar.gz
  print -r -- "c1b04e74251fe1dfbc5382e73d0c6d96f49642d8aebb7ee10a7ecd4cae36ebd2  $archive" | shasum -a 256 -c -
  tar xzf "$archive" -C "$tmp"
  compiler="$tmp/go/bin/go"
fi
print "Testing the native helper for $edition. Keep this Terminal window open…"
cd engine
flags="-X main.edition=$edition"
"$compiler" test -p 1 -count=1 -ldflags "$flags" .
print "Tests passed. Compiling the native helper for $edition…"
"$compiler" build -p 1 -trimpath -ldflags "$flags" -o "$tmp/desk-web" .
[[ "$("$tmp/desk-web" -sections-build)" == "$identity" ]]
/usr/bin/codesign --verify "$tmp/desk-web"
mv -f "$tmp/desk-web" "$target"
print "Verified native helper for $edition."
