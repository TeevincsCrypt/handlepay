#!/usr/bin/env bash
# Owner actions for a deployed HandlePay (reads deployments/<NETWORK>.json and contracts/.env).
#
#   ./script/admin.sh status            show links, cron, pause state, cap, balances
#   ./script/admin.sh cron-off          stop Cron ticks (saves REACT when no schedules exist)
#   ./script/admin.sh cron-on           resume Cron ticks (needed for scheduled payments)
#   ./script/admin.sh pause             emergency stop: router + automation
#   ./script/admin.sh unpause           resume router + automation
#   ./script/admin.sh set-cap <USDC>    beta cap per automation run, e.g. 100 (0 = off)
#   ./script/admin.sh topup-callbacks <ETH>   e.g. 0.0002 — callback credit on the origin chain
#   ./script/admin.sh topup-reactive <REACT>  e.g. 1 — reactive credit on Reactive Network
set -euo pipefail
cd "$(dirname "$0")/.."
. script/lib.sh
load_env
require_tools cast jq

NETWORK="${NETWORK:-sepolia}"
D="deployments/${NETWORK}.json"
[ -f "$D" ] || { echo "No $D — deploy first."; exit 1; }
ORIGIN_RPC_URL="${ORIGIN_RPC_URL:-${SEPOLIA_RPC_URL:-}}"
REACTIVE_RPC_URL="${REACTIVE_RPC_URL:-$( [ "$NETWORK" = sepolia ] && echo https://lasna-rpc.rnk.dev/ || echo https://mainnet-rpc.rnk.dev/ )}"
normalize_key DEPLOYER_PRIVATE_KEY

ROUTER=$(jq -r .contracts.HandlePayRouter.address "$D")
AUTOMATION=$(jq -r .contracts.HandlePayAutomation.address "$D")
REACTIVE=$(jq -r .contracts.HandlePayReactive.address "$D")
PROXY=$(jq -r .callbackProxy "$D")
SYSTEM=0x8888888888888888888888888888888888888888

o() { cast send --rpc-url "$ORIGIN_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" "$@" --json | jq -r '"tx " + .transactionHash'; }
r() { cast send --rpc-url "$REACTIVE_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" "$@" --json | jq -r '"tx " + .transactionHash'; }

case "${1:-status}" in
  status)
    echo "network:            $NETWORK"
    echo "automation trusts:  $(cast call "$AUTOMATION" '_CALLBACK_SENDER()(address)' --rpc-url "$ORIGIN_RPC_URL") (reactive $REACTIVE)"
    echo "reactive → target:  $(cast call "$REACTIVE" 'automation()(address)' --rpc-url "$REACTIVE_RPC_URL")"
    echo "cron enabled:       $(cast call "$REACTIVE" 'cronEnabled()(bool)' --rpc-url "$REACTIVE_RPC_URL")"
    echo "router paused:      $(cast call "$ROUTER" 'paused()(bool)' --rpc-url "$ORIGIN_RPC_URL")"
    echo "automation paused:  $(cast call "$AUTOMATION" 'paused()(bool)' --rpc-url "$ORIGIN_RPC_URL")"
    echo "platform cap:       $(cast call "$AUTOMATION" 'platformMaxPerExecution()(uint256)' --rpc-url "$ORIGIN_RPC_URL") (USDC base units)"
    echo "automation balance: $(cast balance "$AUTOMATION" --ether --rpc-url "$ORIGIN_RPC_URL") ETH, debt $(cast call "$PROXY" 'debt(address)(uint256)' "$AUTOMATION" --rpc-url "$ORIGIN_RPC_URL" 2>/dev/null || echo n/a)"
    echo "reactive balance:   $(cast balance "$REACTIVE" --ether --rpc-url "$REACTIVE_RPC_URL") REACT, debt $(cast call "$SYSTEM" 'debt(address)(uint256)' "$REACTIVE" --rpc-url "$REACTIVE_RPC_URL" 2>/dev/null || echo n/a)"
    ;;
  cron-off) r "$REACTIVE" 'setCronSubscription(bool)' false ;;
  cron-on)  r "$REACTIVE" 'setCronSubscription(bool)' true ;;
  pause)    o "$ROUTER" 'pause()'; o "$AUTOMATION" 'pause()' ;;
  unpause)  o "$ROUTER" 'unpause()'; o "$AUTOMATION" 'unpause()' ;;
  set-cap)  [ -n "${2:-}" ] || { echo "usage: set-cap <USDC>"; exit 1; }
            o "$AUTOMATION" 'setPlatformMaxPerExecution(uint256)' "$(awk -v v="$2" 'BEGIN{printf "%.0f", v*1e6}')" ;;
  topup-callbacks) [ -n "${2:-}" ] || { echo "usage: topup-callbacks <ETH>"; exit 1; }
            o "$PROXY" 'depositTo(address)' "$AUTOMATION" --value "${2}ether" ;;
  topup-reactive)  [ -n "${2:-}" ] || { echo "usage: topup-reactive <REACT>"; exit 1; }
            r "$SYSTEM" 'depositTo(address)' "$REACTIVE" --value "${2}ether" ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
