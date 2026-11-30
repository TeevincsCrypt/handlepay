#!/usr/bin/env bash
# Deploy HandlePay.
#   NETWORK=sepolia   → Ethereum Sepolia (origin+destination) + Reactive Lasna testnet
#   NETWORK=base      → Base mainnet      (origin+destination) + Reactive mainnet
#   NETWORK=ethereum  → Ethereum mainnet  (origin+destination) + Reactive mainnet
#
# Usage:  cp .env.example .env  &&  edit  &&  ./script/deploy.sh
#
# The SAME deployer key must deploy HandlePayAutomation (origin chain) and HandlePayReactive
# (Reactive): Reactive replaces the first callback argument with the ReVM ID — the reactive
# contract's deployer — and HandlePayAutomation only accepts its own deployer as ReVM ID.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a

NETWORK="${NETWORK:-sepolia}"
# Backwards-compatible names from the testnet-only version.
ORIGIN_RPC_URL="${ORIGIN_RPC_URL:-${SEPOLIA_RPC_URL:-}}"
CALLBACK_PROXY="${CALLBACK_PROXY:-${SEPOLIA_CALLBACK_PROXY:-}}"

case "$NETWORK" in
  sepolia)  ORIGIN_CHAIN_ID=11155111; REACTIVE_CHAIN_ID=5318007; MAINNET=0 ;;
  base)     ORIGIN_CHAIN_ID=8453;     REACTIVE_CHAIN_ID=1597;    MAINNET=1 ;;
  ethereum) ORIGIN_CHAIN_ID=1;        REACTIVE_CHAIN_ID=1597;    MAINNET=1 ;;
  *) echo "Unknown NETWORK '$NETWORK' (use sepolia | base | ethereum)"; exit 1 ;;
esac

: "${DEPLOYER_PRIVATE_KEY:?set DEPLOYER_PRIVATE_KEY}"
: "${ORIGIN_RPC_URL:?set ORIGIN_RPC_URL}"
: "${REACTIVE_RPC_URL:?set REACTIVE_RPC_URL}"
: "${USDC_ADDRESS:?set USDC_ADDRESS (copy it from https://developers.circle.com/stablecoins/usdc-contract-addresses)}"
: "${CALLBACK_PROXY:?set CALLBACK_PROXY (Reactive docs → Origins & Destinations → your chain → Callback Proxy)}"
: "${VERIFIER_ADDRESS:?set VERIFIER_ADDRESS (public address of the backend attestation key)}"
: "${CRON_TOPIC:?set CRON_TOPIC}"
AUTOMATION_FUNDING="${AUTOMATION_FUNDING:-0.02ether}"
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
echo "  origin balance:   $(cast balance "$DEPLOYER" --ether --rpc-url "$ORIGIN_RPC_URL") ETH"
echo "  reactive balance: $(cast balance "$DEPLOYER" --ether --rpc-url "$REACTIVE_RPC_URL") REACT"

if [ "$MAINNET" = "1" ]; then
  if grep -q '"reactive-lib/=src/reactive-lib/"' foundry.toml; then
    echo
    echo "WARNING: reactive-lib is the vendored copy (src/reactive-lib). For mainnet, install upstream:"
    echo "  forge install Reactive-Network/reactive-lib   and set   reactive-lib/=lib/reactive-lib/src/   in foundry.toml"
  fi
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

echo "== Origin: HandlePayAutomation (callback contract, funded with $AUTOMATION_FUNDING for callback gas)"
R=$(create "$ORIGIN_RPC_URL" src/HandlePayAutomation.sol:HandlePayAutomation "$AUTOMATION_FUNDING" "$CALLBACK_PROXY" "$DEPLOYER" "$ROUTER" "$USDC_ADDRESS")
AUTOMATION=$(echo "$R" | jq -r .deployedTo); AUTOMATION_TX=$(echo "$R" | jq -r .transactionHash)
echo "$AUTOMATION ($AUTOMATION_TX)"

if [ "$PLATFORM_MAX_PER_EXECUTION" != "0" ]; then
  echo "== Setting platform cap per execution: $PLATFORM_MAX_PER_EXECUTION"
  cast send -q --rpc-url "$ORIGIN_RPC_URL" --private-key "$DEPLOYER_PRIVATE_KEY" "$AUTOMATION" "setPlatformMaxPerExecution(uint256)" "$PLATFORM_MAX_PER_EXECUTION"
fi

echo "== Reactive: HandlePayReactive (funded with $REACTIVE_FUNDING)"
R=$(create "$REACTIVE_RPC_URL" src/HandlePayReactive.sol:HandlePayReactive "$REACTIVE_FUNDING" "$ORIGIN_CHAIN_ID" "$ORIGIN_CHAIN_ID" "$ROUTER" "$AUTOMATION" "$CRON_TOPIC")
REACTIVE=$(echo "$R" | jq -r .deployedTo); REACTIVE_TX=$(echo "$R" | jq -r .transactionHash)
echo "$REACTIVE ($REACTIVE_TX)"

ORIGIN_BLOCK=$(cast block-number --rpc-url "$ORIGIN_RPC_URL")
jq -n \
  --arg network "$NETWORK" --argjson origin "$ORIGIN_CHAIN_ID" --argjson reactiveChain "$REACTIVE_CHAIN_ID" \
  --arg deployer "$DEPLOYER" --arg usdc "$USDC_ADDRESS" --arg proxy "$CALLBACK_PROXY" \
  --arg verifier "$VERIFIER_ADDRESS" --arg cron "$CRON_TOPIC" --arg block "$ORIGIN_BLOCK" \
  --arg registry "$REGISTRY" --arg registryTx "$REGISTRY_TX" \
  --arg router "$ROUTER" --arg routerTx "$ROUTER_TX" \
  --arg automation "$AUTOMATION" --arg automationTx "$AUTOMATION_TX" \
  --arg reactive "$REACTIVE" --arg reactiveTx "$REACTIVE_TX" \
  '{network: $network, originChainId: $origin, reactiveChainId: $reactiveChain, deployer: $deployer, usdc: $usdc,
    callbackProxy: $proxy, verifier: $verifier, cronTopic: $cron, deployBlock: ($block|tonumber),
    contracts: {
      HandleRegistry: {address: $registry, tx: $registryTx, chainId: $origin},
      HandlePayRouter: {address: $router, tx: $routerTx, chainId: $origin},
      HandlePayAutomation: {address: $automation, tx: $automationTx, chainId: $origin},
      HandlePayReactive: {address: $reactive, tx: $reactiveTx, chainId: $reactiveChain}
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
