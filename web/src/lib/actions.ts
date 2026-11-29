/**
 * Validated, executable actions produced by the server from an AI instruction (or a form).
 * The client turns these into wallet transactions; the user signs every one of them, and
 * the contracts re-check every limit. Amounts are decimal USDC strings.
 */

export type ResolvedRecipient = {
  display: string; // "farcaster:@alice" | "savings" | "0x12…ab"
  address: `0x${string}`;
  identityId: `0x${string}`; // bytes32, zero for raw wallets
  platform: "farcaster" | "telegram" | null;
  handle: string | null;
  source: "registry" | "saved_wallet" | "address";
};

export type PaymentAction = {
  type: "payment";
  recipient: ResolvedRecipient;
  amount: string;
  note: string;
};

export type SplitLeg = { recipient: ResolvedRecipient; percent: number | null; fixedAmount: string | null };

export type SplitRuleAction = {
  type: "split_rule";
  name: string;
  minTrigger: string;
  maxPerExecution: string;
  maxTotal: string;
  maxExecutions: number;
  legs: SplitLeg[];
  keptNote: string | null;
};

export type ScheduledAction = {
  type: "scheduled";
  name: string;
  recipient: ResolvedRecipient;
  amount: string;
  intervalSeconds: number;
  frequencyLabel: string;
  firstExecution: number; // unix seconds
  maxExecutions: number;
  maxTotal: string;
};

export type ManageAction = {
  type: "manage";
  operation: "pause" | "resume" | "cancel";
  ruleId: string;
  ruleName: string;
};

export type InfoAction = { type: "info"; text: string };

export type ProposedAction = PaymentAction | SplitRuleAction | ScheduledAction | ManageAction | InfoAction;

export type AssistantResult = {
  instructionId: string | null;
  explanation: string;
  parsed: unknown; // raw structured output from the model (shown in the "structured instruction" panel)
  action: ProposedAction | null;
  errors: string[];
  clarification: string | null;
};

export const ZERO_BYTES32 = "0x0000000000000000000000000000000000000000000000000000000000000000" as const;
