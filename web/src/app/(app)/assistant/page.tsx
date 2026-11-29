"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowUp, Braces, CircleAlert, MessageCircleQuestion, Sparkles } from "lucide-react";
import { RequireSession } from "@/components/app-shell";
import { ActionPreview } from "@/components/action-preview";
import { Badge, Card, Notice, Spinner, cx } from "@/components/ui";
import { api } from "@/lib/api";
import type { AssistantResult } from "@/lib/actions";
import { useStatus } from "@/hooks/use-chain-data";

type Turn = { id: string; prompt: string; result?: AssistantResult; error?: string; loading?: boolean };

const SUGGESTIONS = [
  "Pay @alice 10 USDC.",
  "Whenever I receive 100 USDC, send 20 USDC to @alice and keep the rest.",
  "Split every payment I receive into 70% spending, 20% savings and 10% investments.",
  "Send 20 USDC to savings every Friday.",
  "Pay farcaster:@designer 50 USDC every month.",
];

function Assistant() {
  const params = useSearchParams();
  const status = useStatus();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const aiReady = status.data?.integrations.ai !== false;

  // Instruction created from Telegram → re-validate and show it here for signing.
  useEffect(() => {
    const id = params.get("instruction");
    if (!id) return;
    setTurns([{ id, prompt: "…", loading: true }]);
    api<AssistantResult & { prompt: string }>(`/api/ai/instructions/${id}`)
      .then((r) => setTurns([{ id, prompt: r.prompt, result: r }]))
      .catch((e) => setTurns([{ id, prompt: "Instruction from Telegram", error: (e as Error).message }]));
  }, [params]);

  useEffect(() => {
    // Block body: newer browsers return a Promise from scrollIntoView, which must not leak out of an effect.
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt) return;
    const id = crypto.randomUUID();
    setInput("");
    setTurns((t) => [...t, { id, prompt, loading: true }]);
    try {
      const result = await api<AssistantResult>("/api/ai/parse", { method: "POST", json: { prompt } });
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, loading: false, result } : x)));
    } catch (e) {
      setTurns((t) => t.map((x) => (x.id === id ? { ...x, loading: false, error: (e as Error).message } : x)));
    }
  };

  return (
    <div className="mx-auto flex max-w-2xl flex-col">
      <div className="mb-6">
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight md:text-[28px]">
          Assistant <Badge tone="accent">Claude</Badge>
        </h1>
        <p className="mt-1 text-[15px] text-muted">Describe a payment or an automation. You&apos;ll always see a preview — nothing moves until you sign.</p>
      </div>

      {!aiReady && (
        <div className="mb-4">
          <Notice tone="warn" title="AI not configured">
            Set <code className="font-mono">ANTHROPIC_API_KEY</code> on the server to enable the assistant. You can still use Send and Automations directly.
          </Notice>
        </div>
      )}

      {turns.length === 0 && (
        <Card className="p-5">
          <p className="mb-3 text-sm font-medium text-ink-2">Try one of these</p>
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} disabled={!aiReady} className="rounded-full border border-line bg-canvas px-3 py-1.5 text-left text-sm text-ink-2 transition hover:border-line-strong hover:text-ink disabled:opacity-50">
                {s}
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs text-muted">
            Labels like <i>savings</i> or <i>investments</i> refer to wallets you save in Settings → Wallets.
          </p>
        </Card>
      )}

      <div className="space-y-6">
        {turns.map((t) => (
          <div key={t.id} className="animate-in space-y-3">
            <div className="flex justify-end">
              <p className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] text-white">{t.prompt}</p>
            </div>
            <div className="flex gap-3">
              <div className="mt-1 grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-strong">
                <Sparkles className="size-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                {t.loading && (
                  <p className="flex items-center gap-2 pt-1.5 text-sm text-muted">
                    <Spinner /> Understanding your instruction…
                  </p>
                )}
                {t.error && <Notice tone="danger">{t.error}</Notice>}
                {t.result && <AssistantReply result={t.result} />}
              </div>
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      <form
        className="sticky bottom-20 mt-8 lg:bottom-6"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <div className="flex items-end gap-2 rounded-2xl border border-line bg-surface p-2 shadow-[var(--shadow-pop)]">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send(input);
              }
            }}
            rows={1}
            maxLength={1000}
            placeholder={aiReady ? "e.g. Send 5 USDC to @teevincs" : "Assistant unavailable"}
            disabled={!aiReady}
            className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-[15px] outline-none placeholder:text-faint"
          />
          <button type="submit" disabled={!input.trim() || !aiReady} className="grid size-10 shrink-0 place-items-center rounded-xl bg-ink text-white disabled:opacity-30" aria-label="Send">
            <ArrowUp className="size-4" />
          </button>
        </div>
      </form>
    </div>
  );
}

function AssistantReply({ result }: { result: AssistantResult }) {
  const [showJson, setShowJson] = useState(false);
  return (
    <div className="space-y-3">
      <p className="pt-1 text-[15px] leading-relaxed">{result.explanation}</p>
      {result.clarification && (
        <Notice tone="neutral" title={<span className="inline-flex items-center gap-1.5"><MessageCircleQuestion className="size-4" /> I need a detail</span>}>
          {result.clarification}
        </Notice>
      )}
      {result.errors.length > 0 && (
        <Notice tone="warn" title={<span className="inline-flex items-center gap-1.5"><CircleAlert className="size-4" /> Can&apos;t do this yet</span>}>
          <ul className="list-disc space-y-0.5 pl-4">
            {result.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      {result.action && result.action.type !== "info" && (
        <Card className="p-4">
          <ActionPreview
            action={result.action}
            onExecuted={(hashes) => {
              const last = hashes[hashes.length - 1];
              if (result.instructionId && last) {
                void api(`/api/ai/instructions/${result.instructionId}`, { method: "PATCH", json: { approval_status: "approved", transaction_hash: last } }).catch(() => {});
              }
            }}
          />
        </Card>
      )}
      <button onClick={() => setShowJson((s) => !s)} className={cx("inline-flex items-center gap-1.5 text-xs text-muted hover:text-ink")}>
        <Braces className="size-3.5" /> {showJson ? "Hide" : "Show"} structured instruction
      </button>
      {showJson && <pre className="max-h-80 overflow-auto rounded-xl bg-night p-4 font-mono text-[12px] leading-relaxed text-white/85">{JSON.stringify(result.parsed, null, 2)}</pre>}
    </div>
  );
}

export default function AssistantPage() {
  return (
    <RequireSession reason="The assistant prepares actions for your wallet.">
      <Suspense>
        <Assistant />
      </Suspense>
    </RequireSession>
  );
}
