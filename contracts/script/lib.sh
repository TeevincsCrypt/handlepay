#!/usr/bin/env bash
# Shared helpers for deploy.sh / demo-split.sh. Works in Linux, macOS, WSL and Git Bash (Windows).

# Load contracts/.env, tolerating Windows (CRLF) line endings and a UTF-8 BOM.
load_env() {
  [ -f .env ] || return 0
  set -a
  # shellcheck disable=SC1090
  source <(sed -e 's/\r$//' -e '1s/^\xEF\xBB\xBF//' .env)
  set +a
}

# Make sure the command-line tools exist, with install hints.
require_tools() {
  local missing=0
  for t in "$@"; do
    if ! command -v "$t" >/dev/null 2>&1; then
      missing=1
      case "$t" in
        forge|cast) echo "Missing '$t' — install Foundry: curl -L https://foundry.paradigm.xyz | bash, then foundryup" ;;
        jq) echo "Missing 'jq' — Windows (Git Bash): winget install jqlang.jq, then restart Git Bash.  Linux/WSL: sudo apt install jq.  macOS: brew install jq" ;;
        *) echo "Missing '$t'" ;;
      esac
    fi
  done
  [ "$missing" = 0 ] || exit 1
}

# Validate and normalize a private-key variable in place (adds 0x, strips quotes/spaces).
# Never prints the key itself.
normalize_key() {
  local name=$1 raw v
  raw="${!name:-}"
  raw="${raw//$'\r'/}"
  if [[ "$raw" =~ [A-Za-z]+[[:space:]]+[A-Za-z]+ ]]; then
    echo "$name looks like a recovery phrase (several words). Use the account's PRIVATE KEY instead:"
    echo "  MetaMask → account → ⋮ → Account details → Show private key"
    exit 1
  fi
  v="${raw//[[:space:]]/}"
  v="${v#\"}"; v="${v%\"}"; v="${v#\'}"; v="${v%\'}"
  [[ "$v" =~ ^[0-9a-fA-F]{64}$ ]] && v="0x$v"
  if [[ ! "$v" =~ ^0x[0-9a-fA-F]{64}$ ]]; then
    local hint="a private key is 64 hexadecimal characters (0-9, a-f), optionally starting with 0x"
    [ -z "$v" ] && hint="it is empty — paste the key right after the = sign in contracts/.env"
    [[ "$v" =~ ^0x[0-9a-fA-F]{40}$ ]] && hint="this is a wallet ADDRESS (42 characters). Use the account's PRIVATE KEY instead"
    echo "$name in contracts/.env is not a valid private key: $hint. (Current length: ${#v} characters.)"
    exit 1
  fi
  printf -v "$name" '%s' "$v"
}

# Validate a 0x address variable (strips spaces/quotes).
normalize_address() {
  local name=$1 v="${!1:-}"
  v="${v//[[:space:]]/}"; v="${v#\"}"; v="${v%\"}"; v="${v#\'}"; v="${v%\'}"
  if [[ ! "$v" =~ ^0x[0-9a-fA-F]{40}$ ]]; then
    echo "$name in contracts/.env must be a 0x address (42 characters). Current length: ${#v}."
    exit 1
  fi
  printf -v "$name" '%s' "$v"
}
