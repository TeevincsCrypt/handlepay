#!/usr/bin/env bash
# Deploy HandlePay: Sepolia (origin + destination) and Reactive Lasna (reactive contract).
#
# Usage:  cp .env.example .env  &&  edit  &&  ./script/deploy.sh
#
# The SAME deployer key must deploy HandlePayAutomation (Sepolia) and HandlePayReactive
# (Lasna): Reactive replaces the first callback argument with the ReVM ID — the reactive
# contract's deployer — and HandlePayAutomation only accepts its own deployer as ReVM ID.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && set -a && . ./.env && set +a

: "${DEPLOYER_PRIVATE_KEY:?set DEPLOYER_PRIVATE_KEY}"
: "${SEPOLIA_RPC_URL:?set SEPOLIA_RPC_URL}"
: "${REACTIVE_RPC_URL:?set REACTIVE_RPC_URL}"
: "${USDC_ADDRESS:?set USDC_ADDRESS}"
: "${SEPOLIA_CALLBACK_PROXY:?set SEPOLIA_CALLBACK_PROXY}"
: "${VERIFIER_ADDRESS:?set VERIFIER_ADDRESS (public address of the backend attestation key)}"
: "${CRON_TOPIC:?set CRON_TOPIC}"
AUTOMATION_FUNDING="${AUTOMATION_FUNDING:-0.02ether}"
REACTIVE_FUNDING="${REACTIVE_FUNDING:-1ether}"

ORIGIN_CHAIN_ID=11155111
REACTIVE_CHAIN_ID=5318007
DEPLOYER=$(cast wallet address --private-key "$DEPLOYER_PRIVATE_KEY")
OUT=deployments/sepolia-lasna.json

echo "== Preflight"
[ "$(cast chain-id --rpc-url "$SEPOLIA_RPC_URL")" = "$ORIGIN_CHAIN_ID" ] || { echo "SEPOLIA_RPC_URL is not chain $ORIGIN_CHAIN_ID"; exit 1; }
[ "$(cast chain-id --rpc-url "$REACTIVE_RPC_URL")" = "$REACTIVE_CHAIN_ID" ] || { echo "REACTIVE_RPC_URL is not Lasna ($REACTIVE_CHAIN_ID)"; exit 1; }
[ "$(cast code "$SEPOLIA_CALLBACK_PROXY" --rpc-url "$SEPOLIA_RPC_URL")" != "0x" ] || { echo "No contract at SEPOLIA_CALLBACK_PROXY — check https://dev.reactive.network/origins-and-destinations"; exit 1; }
SYMBOL=$(cast call "$USDC_ADDRESS" "symbol()(string)" --rpc-url "$SEPOLIA_RPC_URL")
DECIMALS=$(cast call "$USDC_ADDRESS" "decimals()(uint8)" --rpc-url "$SEPOLIA_RPC_URL")
echo "token $USDC_ADDRESS symbol=$SYMBOL decimals=$DECIMALS"
[ "$DECIMALS" = "6" ] || { echo "Expected a 6-decimal USDC"; exit 1; }
echo "deployer $DEPLOYER"
echo "  sepolia balance: $(cast balance "$DEPLOYER" --ether --rpc-url "$SEPOLIA_RPC_URL") ETH"
echo "  lasna balance:   $(cast balance "$DEPLOYER" --ether --rpc-url "$REACTIVE_RPC_URL") REACT"

create() { # rpc contract value args...
  local rpc=$1 c=$2 v=$3; shift 3
  forge create --broadcast --json --rpc-url "$rpc" --private-key "$DEPLOYER_PRIVATE_KEY" --value "$v" "$c" --constructor-args "$@"
}

echo "== Sepolia: HandleRegistry"
R=$(create "$SEPOLIA_RPC_URL" src/HandleRegistry.sol:HandleRegistry 0 "$DEPLOYER" "$VERIFIER_ADDRESS")
REGISTRY=$(echo "$R" | jq -r .deployedTo); REGISTRY_TX=$(echo "$R" | jq -r .transactionHash)
echo "$REGISTRY ($REGISTRY_TX)"

echo "== Sepolia: HandlePayRouter"
R=$(create "$SEPOLIA_RPC_URL" src/HandlePayRouter.sol:HandlePayRouter 0 "$DEPLOYER" "$REGISTRY" "$USDC_ADDRESS")
ROUTER=$(echo "$R" | jq -r .deployedTo); ROUTER_TX=$(echo "$R" | jq -r .transactionHash)
echo "$ROUTER ($ROUTER_TX)"

echo "== Sepolia: HandlePayAutomation (callback contract, funded with $AUTOMATION_FUNDING for callback gas)"
R=$(create "$SEPOLIA_RPC_URL" src/HandlePayAutomation.sol:HandlePayAutomation "$AUTOMATION_FUNDING" "$SEPOLIA_CALLBACK_PROXY" "$DEPLOYER" "$ROUTER" "$USDC_ADDRESS")
AUTOMATION=$(echo "$R" | jq -r .deployedTo); AUTOMATION_TX=$(echo "$R" | jq -r .transactionHash)
echo "$AUTOMATION ($AUTOMATION_TX)"

echo "== Lasna: HandlePayReactive (funded with $REACTIVE_FUNDING)"
R=$(create "$REACTIVE_RPC_URL" src/HandlePayReactive.sol:HandlePayReactive "$REACTIVE_FUNDING" "$ORIGIN_CHAIN_ID" "$ORIGIN_CHAIN_ID" "$ROUTER" "$AUTOMATION" "$CRON_TOPIC")
REACTIVE=$(echo "$R" | jq -r .deployedTo); REACTIVE_TX=$(echo "$R" | jq -r .transactionHash)
echo "$REACTIVE ($REACTIVE_TX)"

SEPOLIA_BLOCK=$(cast block-number --rpc-url "$SEPOLIA_RPC_URL")
jq -n \
  --arg deployer "$DEPLOYER" --arg usdc "$USDC_ADDRESS" --arg proxy "$SEPOLIA_CALLBACK_PROXY" \
  --arg verifier "$VERIFIER_ADDRESS" --arg cron "$CRON_TOPIC" --arg block "$SEPOLIA_BLOCK" \
  --arg registry "$REGISTRY" --arg registryTx "$REGISTRY_TX" \
  --arg router "$ROUTER" --arg routerTx "$ROUTER_TX" \
  --arg automation "$AUTOMATION" --arg automationTx "$AUTOMATION_TX" \
  --arg reactive "$REACTIVE" --arg reactiveTx "$REACTIVE_TX" \
  '{originChainId: 11155111, reactiveChainId: 5318007, deployer: $deployer, usdc: $usdc,
    callbackProxy: $proxy, verifier: $verifier, cronTopic: $cron, deployBlock: ($block|tonumber),
    contracts: {
      HandleRegistry: {address: $registry, tx: $registryTx, chainId: 11155111},
      HandlePayRouter: {address: $router, tx: $routerTx, chainId: 11155111},
      HandlePayAutomation: {address: $automation, tx: $automationTx, chainId: 11155111},
      HandlePayReactive: {address: $reactive, tx: $reactiveTx, chainId: 5318007}
    }}' > "$OUT"
echo "== Wrote $OUT"
cat <<EOF

Add to web/.env.local:
NEXT_PUBLIC_REGISTRY_ADDRESS=$REGISTRY
NEXT_PUBLIC_ROUTER_ADDRESS=$ROUTER
NEXT_PUBLIC_AUTOMATION_ADDRESS=$AUTOMATION
NEXT_PUBLIC_REACTIVE_ADDRESS=$REACTIVE
NEXT_PUBLIC_DEPLOY_BLOCK=$SEPOLIA_BLOCK
EOF
