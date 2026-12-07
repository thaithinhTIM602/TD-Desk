#!/bin/zsh -f
set -eu
cd "${0:A:h}"
export TD_SAFE=1
if [[ -s ".td-session/url" && -s ".td-session/pid" ]] && kill -0 "$(<.td-session/pid)" 2>/dev/null; then
 url="$(<.td-session/url)";exec /usr/bin/open "${url%%/#*}/safe.html#${url#*#}"
fi
exec "./Open TD Desk.command"
