import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, get, type ChatMeta, type ChatSection, type ChatView, type ModelsResponse, type UiMessage, type UiToolCall } from "../api";
import { onChatEvent } from "../events";
import { Button, cx, Spinner } from "./ui";

/**
 * Chat con l'agent. "dock" = pannello in fondo a una sezione (chat contestuale),
 * "full" = colonna intera (chat generale del progetto).
 */

export interface ChatContext {
  projectId: string;
  storyId?: string;
  section: ChatSection;
  entityKind?: "character" | "location" | "panel" | "page";
  entityId?: string;
}

/** Stato della corsa in corso: testo in arrivo e stato dei tool (per id), anche dei sub-agent. */
interface Live {
  stream: string;
  tools: Record<string, UiToolCall>;
  error?: string;
}

const EMPTY_LIVE: Live = { stream: "", tools: {} };

const PLACEHOLDER: Partial<Record<ChatSection, string>> = {
  general: "Scrivi cosa vuoi fare: «un fumetto di 4 tavole su un faro che si riaccende»…",
  characters: "Es. «crea i personaggi della storia» oppure «rendi Lia più grande di età»",
  locations: "Es. «crea il porto e il faro come luoghi ricorrenti»",
  style: "Es. «stile ligne claire, colori pastello, prova con una scena al porto»",
  narrative: "Es. «voce narrante in prima persona, ironica; scrivi una prova»",
};

export function ChatPanel({ ctx, variant, title, initialPrompt }: { ctx: ChatContext; variant: "dock" | "full"; title: string; initialPrompt?: string }) {
  const qc = useQueryClient();
  const key = ["chat", ctx.projectId, ctx.section === "general" ? "" : (ctx.storyId ?? ""), ctx.section];
  const chat = useQuery({
    queryKey: key,
    queryFn: () => api<ChatView>("POST", "/chats", { projectId: ctx.projectId, storyId: ctx.storyId, section: ctx.section, reuse: true }),
    staleTime: Infinity,
  });
  const models = useQuery({ queryKey: ["models"], queryFn: () => get<ModelsResponse>("/chats/models"), staleTime: 60_000 });
  const [open, setOpen] = useState(variant === "full");
  const [live, setLive] = useState<Live>(EMPTY_LIVE);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState("");
  const [sendError, setSendError] = useState<string>();
  const listRef = useRef<HTMLDivElement>(null);
  const view = chat.data;
  const chatId = view?.meta.id;

  useEffect(() => setRunning(Boolean(view?.running)), [view?.running]);

  // primo messaggio scritto alla creazione del progetto: parte da solo, una volta
  const sentInitial = useRef(false);
  useEffect(() => {
    if (!initialPrompt || sentInitial.current || !view || view.transcript.length > 0 || view.running) return;
    sentInitial.current = true;
    void send(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, view]);

  const patchView = (fn: (v: ChatView) => ChatView) => qc.setQueryData<ChatView>(key, (v) => (v ? fn(v) : v));

  useEffect(() => {
    if (!chatId) return;
    return onChatEvent(chatId, (e) => {
      switch (e.kind) {
        case "start":
          setRunning(true);
          setLive(EMPTY_LIVE);
          break;
        case "delta":
          setLive((l) => ({ ...l, stream: l.stream + (e.text as string) }));
          break;
        case "tool_start": {
          const t: UiToolCall = { id: e.id as string, name: e.name as string, label: e.label as string, role: e.role as string | undefined, running: true };
          setLive((l) => ({ ...l, tools: { ...l.tools, [t.id]: t } }));
          break;
        }
        case "tool_end":
          setLive((l) => {
            const t = l.tools[e.id as string];
            if (!t) return l;
            return { ...l, tools: { ...l.tools, [t.id]: { ...t, running: false, isError: e.isError as boolean, text: e.text as string } } };
          });
          break;
        case "message":
          patchView((v) => ({ ...v, transcript: [...v.transcript, e.message as UiMessage] }));
          setLive((l) => ({ ...l, stream: "" }));
          break;
        case "gate":
          patchView((v) => ({ ...v, meta: { ...v.meta, pendingGate: e.gate as ChatMeta["pendingGate"] } }));
          break;
        case "meta":
          patchView((v) => ({ ...v, meta: e.meta as ChatMeta }));
          break;
        case "error":
          setLive((l) => ({ ...l, error: e.message as string }));
          break;
        case "idle":
          setRunning(false);
          void get<ChatView>(`/chats/${chatId}`).then((v) => {
            qc.setQueryData(key, v);
            setLive(EMPTY_LIVE);
          });
          break;
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [view?.transcript.length, live.stream, Object.keys(live.tools).length, open]);

  async function send(preset?: string) {
    const t = (preset ?? text).trim();
    if (!t || !chatId) return;
    setSendError(undefined);
    if (!preset) setText("");
    try {
      if (running) {
        await api("POST", `/chats/${chatId}/steer`, { text: t });
      } else {
        patchView((v) => ({ ...v, meta: { ...v.meta, pendingGate: undefined }, transcript: [...v.transcript, { role: "user", text: t, tools: [], at: Date.now() }] }));
        setRunning(true);
        await api("POST", `/chats/${chatId}/messages`, {
          text: t,
          view: { storyId: ctx.storyId, section: ctx.section, entityKind: ctx.entityKind, entityId: ctx.entityId },
        });
      }
    } catch (e) {
      setSendError((e as Error).message);
      setRunning(false);
      if (!preset) setText(t);
    }
  }

  async function patch(p: Partial<Pick<ChatMeta, "autonomous" | "model" | "effort">>) {
    if (!chatId) return;
    const meta = await api<ChatMeta>("PATCH", `/chats/${chatId}`, p);
    patchView((v) => ({ ...v, meta }));
  }

  async function newChat() {
    const v = await api<ChatView>("POST", "/chats", { projectId: ctx.projectId, storyId: ctx.storyId, section: ctx.section, model: view?.meta.model, effort: view?.meta.effort });
    qc.setQueryData(key, v);
    setLive(EMPTY_LIVE);
  }

  // tool non ancora in un messaggio della conversazione: quelli dei sub-agent
  const inTranscript = new Set(view?.transcript.flatMap((m) => m.tools.map((t) => t.id)) ?? []);
  const orphanTools = Object.values(live.tools).filter((t) => !inTranscript.has(t.id));

  const modelInfo = useMemo(
    () => models.data?.providers.flatMap((p) => p.models).find((m) => m.ref === view?.meta.model),
    [models.data, view?.meta.model],
  );

  const header = (
    <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <button type="button" onClick={() => variant === "dock" && setOpen((o) => !o)} className="mr-auto flex items-center gap-2 text-sm font-semibold">
        {variant === "dock" && <span className={cx("transition", open ? "rotate-90" : "")}>▸</span>}
        {title}
        {running && <Spinner className="text-accent" />}
        {view?.meta.pendingGate && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium text-white">aspetta te</span>}
      </button>
      {view && (open || variant === "full") && (
        <>
          <ModeSwitch autonomous={view.meta.autonomous} onChange={(autonomous) => void patch({ autonomous })} />
          <select
            aria-label="Modello"
            value={view.meta.model}
            onChange={(e) => void patch({ model: e.target.value })}
            className="h-7 max-w-52 rounded-md bg-white px-1.5 text-xs ring-1 ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-700"
          >
            {models.data?.providers.map((p) => (
              <optgroup key={p.provider} label={p.configured ? p.provider : `${p.provider} (manca la chiave)`}>
                {p.configured && p.models.map((m) => <option key={m.ref} value={m.ref}>{m.name}</option>)}
              </optgroup>
            ))}
            {!models.data && <option value={view.meta.model}>{view.meta.model}</option>}
          </select>
          <select
            aria-label="Effort"
            value={view.meta.effort}
            onChange={(e) => void patch({ effort: e.target.value })}
            disabled={!modelInfo?.reasoning}
            className="h-7 rounded-md bg-white px-1.5 text-xs ring-1 ring-zinc-300 disabled:opacity-50 dark:bg-zinc-900 dark:ring-zinc-700"
          >
            {(modelInfo?.thinkingLevels ?? [view.meta.effort]).map((l) => (
              <option key={l} value={l}>
                effort {l}
              </option>
            ))}
          </select>
          <Button size="sm" variant="ghost" onClick={() => void newChat()} title="Nuova conversazione">
            Nuova
          </Button>
          {running && (
            <Button size="sm" variant="danger" onClick={() => chatId && void api("POST", `/chats/${chatId}/abort`)}>
              Ferma
            </Button>
          )}
        </>
      )}
    </div>
  );

  const body = (
    <>
      <div ref={listRef} className={cx("flex-1 space-y-3 overflow-y-auto px-3 py-3", variant === "dock" && "max-h-[38vh] min-h-40")}>
        {chat.isLoading && <p className="text-sm text-zinc-500">Apro la chat…</p>}
        {chat.error && <p className="text-sm text-red-600">{(chat.error as Error).message}</p>}
        {view?.transcript.length === 0 && !running && <p className="text-sm text-zinc-500">{PLACEHOLDER[ctx.section] ?? "Chiedi all'agent di lavorare su questa sezione."}</p>}
        {view?.transcript.map((m, i) => <Message key={i} m={m} live={live.tools} />)}
        {running && (live.stream || orphanTools.length > 0) && (
          <Message m={{ role: "assistant", text: live.stream, tools: orphanTools, at: Date.now() }} live={live.tools} streaming />
        )}
        {running && !live.stream && !Object.values(live.tools).some((t) => t.running) && (
          <p className="flex items-center gap-2 text-xs text-zinc-500">
            <Spinner /> sta pensando…
          </p>
        )}
        {live.error && <p className="text-sm text-red-600">{live.error}</p>}
        {view?.meta.pendingGate && !running && (
          <div className="rounded-xl bg-accent-soft p-3 text-sm dark:bg-orange-950">
            <p className="font-medium text-accent">L'agent aspetta la tua decisione</p>
            <p className="mt-1">{view.meta.pendingGate.message}</p>
            <p className="mt-1 text-xs text-zinc-500">Decidi nella sezione o rispondi qui sotto.</p>
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
        className="flex items-end gap-2 border-t border-zinc-200 p-2 dark:border-zinc-800"
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={variant === "full" ? 3 : 2}
          placeholder={running ? "Scrivi per correggerlo mentre lavora…" : (PLACEHOLDER[ctx.section] ?? "Scrivi all'agent…")}
          className="min-h-10 flex-1 resize-none rounded-lg bg-white px-3 py-2 text-sm ring-1 ring-zinc-300 outline-none focus:ring-2 focus:ring-accent dark:bg-zinc-900 dark:ring-zinc-700"
        />
        <Button type="submit" variant="primary" disabled={!text.trim() || !chatId}>
          {running ? "Correggi" : "Invia"}
        </Button>
      </form>
      {sendError && <p className="px-3 pb-2 text-xs text-red-600">{sendError}</p>}
    </>
  );

  if (variant === "full") {
    return (
      <section className="flex h-full min-h-0 flex-col rounded-xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
        {header}
        {body}
      </section>
    );
  }
  return (
    <section className="border-t border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
      {header}
      {open && <div className="flex flex-col">{body}</div>}
    </section>
  );
}

function ModeSwitch({ autonomous, onChange }: { autonomous: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex h-7 items-center rounded-md bg-zinc-100 p-0.5 text-xs dark:bg-zinc-800" role="group" aria-label="Modalità">
      {[
        { v: false, label: "Per parti" },
        { v: true, label: "Autonoma" },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          onClick={() => onChange(o.v)}
          className={cx("h-6 rounded px-2", autonomous === o.v ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Message({ m, live, streaming }: { m: UiMessage; live: Record<string, UiToolCall>; streaming?: boolean }) {
  if (m.role === "user") {
    return (
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-3 py-2 text-sm whitespace-pre-wrap text-white dark:bg-zinc-700">{m.text}</div>
    );
  }
  return (
    <div className="max-w-[92%] space-y-1.5">
      {m.tools.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {m.tools.map((base) => ({ ...base, ...live[base.id] })).map((t) => (
            <span
              key={t.id}
              title={t.text}
              className={cx(
                "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px]",
                t.isError ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300",
              )}
            >
              {t.running ? <Spinner /> : t.isError ? "✕" : "✓"}
              {t.role && <span className="text-zinc-400">{t.role} ·</span>}
              {t.label}
            </span>
          ))}
        </div>
      )}
      {m.text && (
        <div className={cx("rounded-2xl rounded-bl-sm bg-zinc-100 px-3 py-2 text-sm whitespace-pre-wrap dark:bg-zinc-800", streaming && "opacity-90")}>{m.text}</div>
      )}
      {m.error && <p className="text-xs text-red-600">{m.error}</p>}
    </div>
  );
}
