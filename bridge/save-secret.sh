#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
dir="${XDG_CONFIG_HOME:-$HOME/.config}/feishudot-private"
mkdir -p "$dir"
file="$dir/feishu"
if [[ -e "$file" || -e .env ]]; then echo 'Existing secret or .env. Verify and reuse it.' >&2; exit 1; fi
set -C
read -rsp 'Feishu App Secret (hidden): ' secret
echo
[[ -n "$secret" ]]
printf %s "$secret" > "$file"
unset secret
printf 'BRIDGE_UID=%s\nBRIDGE_GID=%s\nFEISHU_SECRET_FILE="%s"\n' "$(id -u)" "$(id -g)" "$file" >.env
echo 'Saved private file outside project. Use the same shell user for pairing.'
