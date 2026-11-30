"use client";

import { useCallback, useState } from "react";
import { useAccount, useConfig, useSwitchChain } from "wagmi";
import { writeContract, waitForTransactionReceipt, simulateContract } from "wagmi/actions";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, type Abi } from "viem";
import { chain, config } from "@/lib/config";

export type TxStep = { label: string; status: "idle" | "signing" | "pending" | "done" | "error"; hash?: `0x${string}`; error?: string };

/** Turn viem/wallet errors into sentences an ordinary user understands. */
export function friendlyError(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled the request in your wallet.";
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (revert) {
      const name = revert.data?.errorName;
      const map: Record<string, string> = {
        IdentityNotRegistered: "That handle isn't registered on HandlePay.",
        IdentityWalletMismatch: "That handle now points to a different wallet. Re-check the recipient.",
        InvalidRecipient: "That recipient isn't allowed (empty, yourself or the contract).",
        InvalidAmount: "Enter an amount greater than zero.",
        UnsupportedToken: "Only USDC is supported.",
        InvalidLegs: "The split is invalid — check the percentages (≤ 100%) and fixed amounts.",
        InvalidCaps: "Spending caps are invalid — the total must cover at least one execution.",
        InvalidInterval: "Payments must repeat at least every 60 seconds.",
        TooManyRules: "You've reached the maximum number of automations.",
        NotRuleOwner: "Only the owner of this automation can change it.",
        InvalidStatusTransition: "This automation can't change to that state.",
        AttestationExpired: "The verification expired. Please try again.",
        NonceAlreadyUsed: "This verification was already used. Please try again.",
        InvalidAttestationSignature: "The identity verification signature was rejected.",
        InvalidWallet: "Switch to the wallet you verified this identity with.",
        InvalidHandle: "That handle format isn't supported.",
        ERC20InsufficientBalance: "Your wallet doesn't hold enough USDC.",
        ERC20InsufficientAllowance: "HandlePay needs permission to move this USDC first.",
        ExceedsPlatformLimit: "That is above HandlePay's beta limit for a single automation run.",
        EnforcedPause: "HandlePay is temporarily paused for maintenance. Your funds are safe in your wallet.",
      };
      if (name && map[name]) return map[name];
      if (revert.reason) return revert.reason;
    }
    if (/insufficient funds/i.test(e.message)) return `Your wallet needs a little ETH on ${config.networkName} to pay for gas.`;
    return e.shortMessage;
  }
  return (e as Error)?.message ?? "Something went wrong.";
}

/** A contract write, loosely typed so heterogeneous steps can share one flow. */
export type Call = { address: `0x${string}`; abi: Abi; functionName: string; args?: readonly unknown[] };

/** Runs a sequence of contract writes, one wallet signature each, tracking every step. */
export function useTxFlow() {
  const wagmiConfig = useConfig();
  const { chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const [steps, setSteps] = useState<TxStep[]>([]);
  const [running, setRunning] = useState(false);

  const run = useCallback(
    async (calls: { label: string; call: Call | (() => Promise<Call | null>) }[]) => {
      setRunning(true);
      setSteps(calls.map((c) => ({ label: c.label, status: "idle" })));
      const hashes: `0x${string}`[] = [];
      try {
        if (chainId !== chain.id) await switchChainAsync({ chainId: chain.id });
        for (let i = 0; i < calls.length; i++) {
          const update = (s: Partial<TxStep>) => setSteps((prev) => prev.map((p, j) => (j === i ? { ...p, ...s } : p)));
          const c = typeof calls[i].call === "function" ? await (calls[i].call as () => Promise<Call | null>)() : (calls[i].call as Call);
          if (!c) {
            update({ status: "done" }); // step not needed (e.g. allowance already sufficient)
            continue;
          }
          update({ status: "signing" });
          try {
            const { request } = await simulateContract(wagmiConfig, c as never);
            const hash = await writeContract(wagmiConfig, request as never);
            update({ status: "pending", hash });
            const receipt = await waitForTransactionReceipt(wagmiConfig, { hash });
            if (receipt.status !== "success") throw new Error("The transaction reverted on-chain.");
            update({ status: "done" });
            hashes.push(hash);
          } catch (e) {
            update({ status: "error", error: friendlyError(e) });
            throw e;
          }
        }
        return hashes;
      } finally {
        setRunning(false);
      }
    },
    [wagmiConfig, chainId, switchChainAsync],
  );

  return { steps, running, run, reset: () => setSteps([]) };
}
