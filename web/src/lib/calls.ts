"use client";

import { readContract } from "wagmi/actions";
import type { Config } from "wagmi";
import { config } from "./config";
import { erc20Abi, handlePayAutomationAbi, handlePayRouterAbi } from "./abi";
import { toUnits } from "./handles";
import type { ProposedAction } from "./actions";

/**
 * Turns a validated ProposedAction into the exact contract calls the user will sign.
 * Allowances are always capped: an exact amount for one-off payments, and for automations
 * the sum of the remaining caps of all your rules (HandlePayAutomation.requiredAllowance).
 */
export function callsFor(action: ProposedAction, owner: `0x${string}`, wagmi: Config) {
  const router = config.router!;
  const automation = config.automation!;
  const usdc = config.usdc;

  const automationAllowanceStep = {
    label: "Set capped USDC allowance for automations",
    call: async () => {
      const [required, current] = await Promise.all([
        readContract(wagmi, { address: automation, abi: handlePayAutomationAbi, functionName: "requiredAllowance", args: [owner, usdc] }),
        readContract(wagmi, { address: usdc, abi: erc20Abi, functionName: "allowance", args: [owner, automation] }),
      ]);
      if (current === required) return null;
      return { address: usdc, abi: erc20Abi, functionName: "approve", args: [automation, required] } as const;
    },
  };

  switch (action.type) {
    case "payment": {
      const amount = toUnits(action.amount);
      return [
        {
          label: `Allow HandlePay to send ${action.amount} USDC`,
          call: async () => {
            const current = await readContract(wagmi, { address: usdc, abi: erc20Abi, functionName: "allowance", args: [owner, router] });
            return current >= amount ? null : ({ address: usdc, abi: erc20Abi, functionName: "approve", args: [router, amount] } as const);
          },
        },
        {
          label: `Send ${action.amount} USDC to ${action.recipient.display}`,
          call: { address: router, abi: handlePayRouterAbi, functionName: "pay", args: [usdc, action.recipient.address, amount, action.recipient.identityId, action.note] } as const,
        },
      ];
    }
    case "split_rule": {
      const legs = action.legs.map((l) => ({
        recipient: l.recipient.address,
        bps: l.percent ? Math.round(l.percent * 100) : 0,
        fixedAmount: l.fixedAmount ? toUnits(l.fixedAmount) : 0n,
        identityId: l.recipient.identityId,
      }));
      return [
        {
          label: "Create split automation on-chain",
          call: {
            address: automation,
            abi: handlePayAutomationAbi,
            functionName: "createSplitRule",
            args: [action.name, usdc, toUnits(action.minTrigger), toUnits(action.maxPerExecution), toUnits(action.maxTotal), action.maxExecutions, legs],
          } as const,
        },
        automationAllowanceStep,
      ];
    }
    case "scheduled":
      return [
        {
          label: "Create scheduled payment on-chain",
          call: {
            address: automation,
            abi: handlePayAutomationAbi,
            functionName: "createScheduledRule",
            args: [
              action.name,
              usdc,
              action.recipient.address,
              action.recipient.identityId,
              toUnits(action.amount),
              BigInt(action.intervalSeconds),
              BigInt(action.firstExecution),
              action.maxExecutions,
              toUnits(action.maxTotal),
            ],
          } as const,
        },
        automationAllowanceStep,
      ];
    case "manage": {
      const fn = action.operation === "pause" ? "pauseRule" : action.operation === "resume" ? "resumeRule" : "cancelRule";
      return [
        {
          label: `${action.operation[0].toUpperCase()}${action.operation.slice(1)} “${action.ruleName}”`,
          call: { address: automation, abi: handlePayAutomationAbi, functionName: fn, args: [BigInt(action.ruleId)] } as const,
        },
        ...(action.operation === "cancel" ? [automationAllowanceStep] : []),
      ];
    }
    default:
      return [];
  }
}
