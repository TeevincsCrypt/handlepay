#!/usr/bin/env bash
# Live end-to-end proof of Workflow A on the configured NETWORK, using only real transactions:
#   recipient creates a 70/20/10 split → payer pays recipient 1 USDC via HandlePayRouter
#   → Reactive sees PaymentSent → callback → HandlePayAutomation.executeSplit distributes.
# Prints and records every transaction hash in deployments/demo-transactions.json.
set -euo pipefail
cd "$(dirname "$0")/.."
. script/lib.sh
load_env
require_tools cast jq
normalize_key DEMO_PAYER_PRIVATE_KEY
normalize_key DEMO_RECIPIENT_PRIVATE_KEY
NETWORK="${NETWORK:-sepolia}"
D=deployments/${NETWORK}.json
case "$NETWORK" in
  sepolia)  EXPLORER=https://sepolia.etherscan.io; REACTSCAN=https://lasna.reactscan.net ;;
  base)     EXPLORER=https://basescan.org;         REACTSCAN=https://reactscan.net ;;
  ethereum) EXPLORER=https://etherscan.io;         REACTSCAN=https://reactscan.net ;;
esac
ROUTER=$(jq -r .contracts.HandlePayRouter.address $D)
AUTOMATION=$(jq -r .contracts.HandlePayAutomation.address $D)
REACTIVE=$(jq -r .contracts.HandlePayReactive.address $D)
USDC=$(jq -r .usdc $D)
RPC="${ORIGIN_RPC_URL:-${SEPOLIA_RPC_URL:-}}"
RECIPIENT=$(cast wallet address --private-key "$DEMO_RECIPIENT_PRIVATE_KEY")
PAYER=$(cast wallet address --private-key "$DEMO_PAYER_PRIVATE_KEY")
AMOUNT=${DEMO_AMOUNT:-1000000} # 1 USDC

send() { cast send --json --rpc-url "$RPC" --private-key "$1" "${@:2}" | jq -r .transactionHash; }

echo "== 1. Recipient $RECIPIENT creates 70/20/10 split (trigger ≥ 1 USDC, cap 10 USDC)"
RULE_TX=$(send "$DEMO_RECIPIENT_PRIVATE_KEY" "$AUTOMATION" \
  "createSplitRule(string,address,uint128,uint128,uint128,uint32,(address,uint16,uint128,bytes32)[])" \
  "Demo 70/20/10" "$USDC" 1000000 10000000 10000000 0 \
  "[($DEMO_SPLIT_SPENDING,7000,0,0x0000000000000000000000000000000000000000000000000000000000000000),($DEMO_SPLIT_SAVINGS,2000,0,0x0000000000000000000000000000000000000000000000000000000000000000),($DEMO_SPLIT_INVEST,1000,0,0x0000000000000000000000000000000000000000000000000000000000000000)]")
RULE_ID=$(cast call "$AUTOMATION" "ruleCount()(uint256)" --rpc-url "$RPC")
echo "   rule $RULE_ID tx $RULE_TX"
APPROVE1=$(send "$DEMO_RECIPIENT_PRIVATE_KEY" "$USDC" "approve(address,uint256)" "$AUTOMATION" 10000000)
echo "   capped allowance tx $APPROVE1"

echo "== waiting 60s for Reactive to mirror the rule (RuleSync)"
sleep 60

echo "== 2. Payer $PAYER pays recipient $AMOUNT via HandlePayRouter"
APPROVE2=$(send "$DEMO_PAYER_PRIVATE_KEY" "$USDC" "approve(address,uint256)" "$ROUTER" "$AMOUNT")
PAY_TX=$(send "$DEMO_PAYER_PRIVATE_KEY" "$ROUTER" "pay(address,address,uint256,bytes32,string)" "$USDC" "$RECIPIENT" "$AMOUNT" 0x0000000000000000000000000000000000000000000000000000000000000000 "demo split")
PAY_ID=$(cast call "$ROUTER" "paymentCount()(uint256)" --rpc-url "$RPC")
echo "   payment $PAY_ID origin tx $PAY_TX"

echo "== 3. Waiting for Reactive callback → SplitExecuted (up to 5 min)"
TOPIC=$(cast keccak "SplitExecuted(uint256,uint256,address,uint256,uint256)")
FROM=$(cast receipt "$PAY_TX" blockNumber --rpc-url "$RPC")
CB_TX=""
for i in $(seq 1 30); do
  CB_TX=$(cast logs --json --rpc-url "$RPC" --from-block "$FROM" --address "$AUTOMATION" "$TOPIC" "$(cast to-uint256 "$RULE_ID")" "$(cast to-uint256 "$PAY_ID")" | jq -r '.[0].transactionHash // empty')
  [ -n "$CB_TX" ] && break
  sleep 10
done
[ -n "$CB_TX" ] || { echo "No callback yet. Check $REACTSCAN/address/$REACTIVE"; exit 1; }
echo "   callback tx $CB_TX"
for a in "$DEMO_SPLIT_SPENDING" "$DEMO_SPLIT_SAVINGS" "$DEMO_SPLIT_INVEST"; do
  echo "   $a USDC balance: $(cast call "$USDC" "balanceOf(address)(uint256)" "$a" --rpc-url "$RPC")"
done
jq -n --arg rule "$RULE_TX" --arg a1 "$APPROVE1" --arg a2 "$APPROVE2" --arg pay "$PAY_TX" --arg cb "$CB_TX" \
  --arg ruleId "$RULE_ID" --arg payId "$PAY_ID" --arg reactive "$REACTIVE" --arg ex "$EXPLORER" --arg rs "$REACTSCAN" --arg network "$NETWORK" \
  '{workflow: "A: automatic split", network: $network, ruleId: $ruleId, paymentId: $payId,
    createRuleTx: $rule, allowanceTx: $a1, payerApproveTx: $a2,
    originPaymentTx: $pay, reactiveContract: $reactive, destinationCallbackTx: $cb,
    explorer: {origin: ($ex + "/tx/" + $pay), callback: ($ex + "/tx/" + $cb),
               reactive: ($rs + "/address/" + $reactive)}}' > deployments/demo-transactions-${NETWORK}.json
echo "== Recorded deployments/demo-transactions-${NETWORK}.json"
