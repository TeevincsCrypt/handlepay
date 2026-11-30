#!/usr/bin/env bash
# Deploy HandlePay.
#   NETWORK=sepolia   → Ethereum Sepolia (origin+destination) + Reactive Lasna testnet
#   NETWORK=base      → Base mainnet      (origin+destination) + Reactive mainnet
#   NETWORK=ethereum  → Ethereum mainnet  (origin+destination) + Reactive mainnet
#
# Usage:  cp .env.example .env  &&  edit  &&  ./script/deploy.sh
#
# Reactive Omni order: HandlePayReactive is deployed first, then HandlePayAutomation with the
# reactive contract's address as its immutable callback sender (Reactive injects that address as
# the first callback argument), then HandlePayReactive.setAutomation() links them.
set -euo pipefail
cd "$(dirname "$0")/.."
. script/lib.sh
load_env
require_tools forge cast jq

NETWORK="${NETWORK:-sepolia}"
# Backwards-compatible names from the testnet-only version.
ORIGIN_RPC_URL="${ORIGIN_RPC_URL:-${SEPOLIA_RPC_URL:-}}"
CALLBACK_PROXY="${CALLBACK_PROXY:-${SEPOLIA_CALLBACK_PROXY:-}}"

# Callback proxies and RPCs from https://dev.reactive.network (Origins & Destinations, Reactive Mainnet).
case "$NETWORK" in
  sepolia)  ORIGIN_CHAIN_ID=11155111; REACTIVE_CHAIN_ID=5318007; MAINNET=0
            DEF_PROXY=0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4; DEF_REACTIVE_RPC=https://lasna-rpc.rnk.dev/ ;;
  base)     ORIGIN_CHAIN_ID=8453;     REACTIVE_CHAIN_ID=1597;    MAINNET=1
            DEF_PROXY=0xCc780DdE33f56f55dE778D42c930959374a4a068; DEF_REACTIVE_RPC=https://mainnet-rpc.rnk.dev/ ;;
  ethereum) ORIGIN_CHAIN_ID=1;        REACTIVE_CHAIN_ID=1597;    MAINNET=1
            DEF_PROXY=0xFCE1F192F489c988392aBC16E91e359d540d94Fe; DEF_REACTIVE_RPC=https://mainnet-rpc.rnk.dev/ ;;
  *) echo "Unknown NETWORK '$NETWORK' (use sepolia | base | ethereum)"; exit 1 ;;
esac
CALLBACK_PROXY="${CALLBACK_PROXY:-$DEF_PROXY}"
REACTIVE_RPC_URL="${REACTIVE_RPC_URL:-$DEF_REACTIVE_RPC}"
CRON_TOPIC="${CRON_TOPIC:-0xb49937fb8970e19fd46d48f7e3fb00d659deac0347f79cd7cb542f0fc1503c70}" # Cron100 ≈ every 100 s

: "${DEPLOYER_PRIVATE_KEY:?set DEPLOYER_PRIVATE_KEY}"
: "${ORIGIN_RPC_URL:?set ORIGIN_RPC_URL}"
: "${REACTIVE_RPC_URL:?set REACTIVE_RPC_URL}"
: "${USDC_ADDRESS:?set USDC_ADDRESS (copy it from https://developers.circle.com/stablecoins/usdc-contract-addresses)}"
: "${VERIFIER_ADDRESS:?set VERIFIER_ADDRESS (public address of the backend attestation key)}"
normalize_key DEPLOYER_PRIVATE_KEY
normalize_address USDC_ADDRESS
normalize_address VERIFIER_ADDRESS
normalize_address CALLBACK_PROXY
AUTOMATION_FUNDING="${AUTOMATION_FUNDING:-0.0005ether}"
REACTIVE_FUNDING="${REACTIVE_FUNDING:-1ether}"
PLATFORM_MAX_PER_EXECUTION="${PLATFORM_MAX_PER_EXECUTION:-0}" # USDC base units, 0 = off

DEPLOYER=$(cast wallet address --private-key "$DEPLOYER_PRIVATE_KEY")
OUT="deployments/${NETWORK}.json"

echo "== Preflight ($NETWORK)"
[ "$(cast chain-id --rpc-url "$ORIGIN_RPC_URL")" = "$ORIGIN_CHAIN_ID" ] || { echo "ORIGIN_RPC_URL is not chain $ORIGIN_CHAIN_ID"; exit 1; }
[ "$(cast chain-id --rpc-url "$REACTIVE_RPC_URL")" = "$REACTIVE_CHAIN_ID" ] || { echo "REACTIVE_RPC_URL is not Reactive chain $REACTIVE_CHAIN_ID"; exit 1; }
[ "$(cast code "$CALLBACK_PROXY" --rpc-url "$ORIGIN_RPC_URL")" != "0x" ] || { echo "No contract at CALLBACK_PROXY on chain $ORIGIN_CHAIN_ID — check the Reactive docs"; exit 1; }
SYMBOL=$(cast call "$USDC_ADDRESS" "symbol()(string)" --rpc-url "$ORIGIN_RPC_URL")
DECIMALS=$(cast call "$USDC_ADDRESS" "decimals()(uint8)" --rpc-url "$ORIGIN_RPC_URL")
echo "token $USDC_ADDRESS symbol=$SYMBOL decimals=$DECIMALS"
[ "$DECIMALS" = "6" ] || { echo "Expected a 6-decimal USDC"; exit 1; }
[[ "$SYMBOL" == *USDC* ]] || { echo "Token symbol is not USDC — double-check USDC_ADDRESS"; exit 1; }
echo "deployer $DEPLOYER"
ORIGIN_BAL=$(cast balance "$DEPLOYER" --rpc-url "$ORIGIN_RPC_URL")
REACTIVE_BAL=$(cast balance "$DEPLOYER" --rpc-url "$REACTIVE_RPC_URL")
echo "  origin balance:   $(cast from-wei "$ORIGIN_BAL") ETH"
echo "  reactive balance: $(cast from-wei "$REACTIVE_BAL") REACT"

# Make sure the whole run is affordable BEFORE anything is deployed (no half-finished deploys).
# Gas estimate: ~8M gas on the origin chain, ~4M on Reactive, at 2x the current gas price,
# plus a flat allowance for L2 data fees on the origin chain.
ORIGIN_GP=$(cast gas-price --rpc-url "$ORIGIN_RPC_URL")
REACTIVE_GP=$(cast gas-price --rpc-url "$REACTIVE_RPC_URL")
AUTO_WEI=$(cast to-wei "${AUTOMATION_FUNDING%ether}")
REACT_WEI=$(cast to-wei "${REACTIVE_FUNDING%ether}")
NEED_ORIGIN=$(awk -v f="$AUTO_WEI" -v gp="$ORIGIN_GP" 'BEGIN { printf "%.0f", f + 8000000*2*gp + 1e14 }')
NEED_REACTIVE=$(awk -v f="$REACT_WEI" -v gp="$REACTIVE_GP" 'BEGIN { printf "%.0f", f + 4000000*2*gp }')
echo "  needed (approx):  $(cast from-wei "$NEED_ORIGIN") ETH  /  $(cast from-wei "$NEED_REACTIVE") REACT"
if ! awk -v b="$ORIGIN_BAL" -v n="$NEED_ORIGIN" 'BEGIN { exit !(b >= n) }'; then
  echo "Not enough ETH on the origin chain for the full deploy. Add funds or lower AUTOMATION_FUNDING in .env."; exit 1
fi
if ! awk -v b="$REACTIVE_BAL" -v n="$NEED_REACTIVE" 'BEGIN { exit !(b >= n) }'; then
  echo "Not enough REACT on Reactive Network for the full deploy. Add REACT or lower REACTIVE_FUNDING in .env."; exit 1
fi

if [ "$MAINNET" = "1" ]; then
  echo
  echo "You are deploying to MAINNET ($NETWORK + Reactive mainnet). This spends real funds and the"
  echo "contracts are unaudited hackathon code. Platform cap per execution: $PLATFORM_MAX_PER_EXECUTION (base units, 0 = off)."
  read -r -p "Type 'mainnet' to continue: " CONFIRM
  [ "$CONFIRM" = "mainnet" ] || { echo "Aborted."; exit 1; }
fi

create() { # rpc contract value args...
  local rpc=$1 c=$2 v=$3; shift 3
  forge create --broadcast --json --rpc-url "$rpc" --private-key "$DEPLOYER_PRIVATE_KEY" --value "$v" "$c" --constructor-args "$@"
}

echo "== Origin: HandleRegistry"
R=$(create "$ORIGIN_RPC_URL" src/HandleRegistry.sol:HandleRegistry 0 "$DEPLOYER" "$VERIFIER_ADDRESS")
REGISTRY=$(echo "$R" | jq -r .deployedTo); REGISTRY_TX=$(echo "$R" | jq -r .transactionHash)
echo "$REGISTRY ($REGISTRY_TX)"

echo "== Origin: HandlePayRouter"
R=$(create "$ORIGIN_RPC_URL" src/HandlePayRouter.sol:HandlePayRouter 0 "$DEPLOYER" "$REGISTRY" "$USDC_ADDRESS")
ROUTER=$(echo "$R" | jq -r .deployedTo); ROUTER_TX=$(echo "$R" | jq -r .transactionHash)
echo "$ROUTER ($ROUTER_TX)"

echo "== Reactive: HandlePayReactive (funded with $REACTIVE_FUNDING)"
R=$(create "$REACTIVE_RPC_URL" src/HandlePayReactive.sol:HandlePayReactive "$REACTIVE_FUNDING" "$ORIGIN_CHAIN_ID" "$ORIGIN_CHAIN_ID" "$ROUTER" "$CRON_TOPIC")
REACTIVE=$(echo "$R" | jq -r .deployedTo); REACTIVE_TX=$(echo "$R" | jq -r .transactionHash)
echo "$REACTIVE ($REACTIVE_TX)"

echo "== Origin: HandlePayAutomation (callback contract, funded with $AUTOMATION_FUNDING for callback gas)"
R=$(create "$ORIGIN_RPC_URL" src/HandlePayAutomation.sol:HandlePayAutomation "$AUTOMATION_FUNDING" "$CALLBACK_PROXY" "$REACTIVE" "$DEPLOYER" "$ROUTER" "$USDC_ADDRESS")
AUTOMATION=$(echo "$R" | jq -r .deployedTo); AUTOMATION_TX=$(echo "$R" | jq -r .transactionHash)
echo "$AUTOMATION ($AUTOMATION_TX)"

echo "== Reactive: link HandlePayReactive → HandlePayAutomation (subscribes RuleSync + Cron)"
LINK_TX=$(cast send --json --rpc-url "$REACTIVE_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" "$REACTIVE" "setAutomation(address)" "$AUTOMATION" | jq -r .transactionHash)
echo "setAutomation tx $LINK_TX"

if [ "$PLATFORM_MAX_PER_EXECUTION" != "0" ]; then
  echo "== Setting platform cap per execution: $PLATFORM_MAX_PER_EXECUTION"
  cast send -q --rpc-url "$ORIGIN_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" "$AUTOMATION" "setPlatformMaxPerExecution(uint256)" "$PLATFORM_MAX_PER_EXECUTION"
fi

ORIGIN_BLOCK=$(cast block-number --rpc-url "$ORIGIN_RPC_URL")
jq -n \
  --arg network "$NETWORK" --argjson origin "$ORIGIN_CHAIN_ID" --argjson reactiveChain "$REACTIVE_CHAIN_ID" \
  --arg deployer "$DEPLOYER" --arg usdc "$USDC_ADDRESS" --arg proxy "$CALLBACK_PROXY" \
  --arg verifier "$VERIFIER_ADDRESS" --arg cron "$CRON_TOPIC" --arg block "$ORIGIN_BLOCK" \
  --arg registry "$REGISTRY" --arg registryTx "$REGISTRY_TX" \
  --arg router "$ROUTER" --arg routerTx "$ROUTER_TX" \
  --arg automation "$AUTOMATION" --arg automationTx "$AUTOMATION_TX" \
  --arg reactive "$REACTIVE" --arg reactiveTx "$REACTIVE_TX" --arg linkTx "$LINK_TX" \
  '{network: $network, originChainId: $origin, reactiveChainId: $reactiveChain, deployer: $deployer, usdc: $usdc,
    callbackProxy: $proxy, verifier: $verifier, cronTopic: $cron, deployBlock: ($block|tonumber),
    contracts: {
      HandleRegistry: {address: $registry, tx: $registryTx, chainId: $origin},
      HandlePayRouter: {address: $router, tx: $routerTx, chainId: $origin},
      HandlePayAutomation: {address: $automation, tx: $automationTx, chainId: $origin},
      HandlePayReactive: {address: $reactive, tx: $reactiveTx, chainId: $reactiveChain, setAutomationTx: $linkTx}
    }}' > "$OUT"
echo "== Wrote $OUT"
cat <<EOF

Add to Vercel (Settings → Environment Variables), then redeploy:
NEXT_PUBLIC_NETWORK=$NETWORK
NEXT_PUBLIC_USDC_ADDRESS=$USDC_ADDRESS
NEXT_PUBLIC_REGISTRY_ADDRESS=$REGISTRY
NEXT_PUBLIC_ROUTER_ADDRESS=$ROUTER
NEXT_PUBLIC_AUTOMATION_ADDRESS=$AUTOMATION
NEXT_PUBLIC_REACTIVE_ADDRESS=$REACTIVE
NEXT_PUBLIC_DEPLOY_BLOCK=$ORIGIN_BLOCK
EOF
