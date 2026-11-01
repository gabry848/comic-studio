import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import Markdown, { type Components } from "react-markdown";
import { Link } from "react-router";
import remarkGfm from "remark-gfm";
import { api, get, type ChatMeta, type ChatSection, type ChatView, type ModelsResponse, type UiMessage, type UiToolCall } from "../api";
import { onChatEvent } from "../events";
import { askConfirm } from "./ConfirmDialog";
import { ChatChips } from "./section";
import { cx } from "./ui";

/** Domande sì/no dell'agent già mostrate: un dialogo solo per domanda, anche con più pannelli aperti. */
const askedConfirms = new Set<string>();

/**
 * Chat con l'agent. "float" = input fluttuante in fondo a una sezione, con la
 * risposta sopra e lo storico a richiesta; "page" = conversazione a tutta
 * colonna (chat generale del progetto). L'agent esegue le modifiche da solo.
 */

export interface ChatContext {
  projectId: string;
  storyId?: string;
  section: ChatSection;
  entityKind?: "character" | "location" | "panel" | "page" | "pitch";
  entityId?: string;
}

/** Stato della corsa in corso: testo in arrivo e stato dei tool (per id), anche dei sub-agent. */
interface Live {
  stream: string;
  tools: Record<string, UiToolCall>;
  error?: string;
}

const EMPTY_LIVE: Live = { stream: "", tools: {} };

/** Immagine in attesa di essere inviata con il prossimo messaggio. */
interface Pending {
  key: string;
  url: string;
  name: string;
  id?: string;
  error?: string;
}

const PLACEHOLDER: Partial<Record<ChatSection, string>> = {
  projects: "Es. «nuovo progetto: un faro che si riaccende»",
  general: "Dimmi cosa vuoi fare: «un fumetto di 4 tavole su un faro che si riaccende»",
  characters: "Es. «crea i personaggi della storia» o «Lia ha i capelli lunghi»",
  locations: "Es. «aggiungi il porto al tramonto»",
  style: "Es. «ligne claire, colori pastello»",
  narrative: "Es. «voce narrante ironica in prima persona»",
};

/** Cosa sta facendo l'agent, detto in modo umano. */
const ACTIVITY: Record<string, string> = {
  story_get: "Leggo la storia",
  story_list: "Guardo le storie",
  story_update: "Aggiorno la storia",
  story_create: "Creo la storia",
  project_list: "Guardo i progetti",
  project_create: "Creo il progetto",
  project_update: "Aggiorno il progetto",
  project_trash: "Sposto nel cestino",
  trash_list: "Guardo il cestino",
  trash_restore: "Ripristino dal cestino",
  cast_upsert: "Aggiorno i personaggi",
  cast_remove: "Tolgo dal cast",
  design_generate: "Preparo le immagini",
  design_approve: "Scelgo l'immagine",
  upload_use: "Uso la tua immagine",
  style_samples_generate: "Disegno una prova di stile",
  style_sample_approve: "Fisso lo stile",
  narrative_style_set: "Aggiorno lo stile narrativo",
  narrative_image_generate: "Disegno l'immagine dello stile",
  narrative_test_save: "Scrivo una prova",
  narrative_test_analysis: "Analizzo la prova",
  pitches_add: "Scrivo i soggetti",
  pitches_review: "Valuto i soggetti",
  pitch_select: "Scelgo il soggetto",
  script_save: "Scrivo la sceneggiatura",
  panel_update: "Modifico la vignetta",
  layout_templates: "Guardo le impaginazioni",
  layout_apply: "Impagino",
  thumbnails_generate: "Disegno le bozze",
  production_start: "Avvio la produzione",
  production_status: "Seguo la produzione",
  production_cancel: "Fermo la produzione",
  panel_regenerate: "Ridisegno la vignetta",
  panel_review: "Controllo la vignetta",
  image_view: "Guardo l'immagine",
  page_sheet_generate: "Disegno la tavola intera",
  page_sheet_use: "Imposto la tavola",
  pages_render: "Compongo le tavole",
  story_export: "Esporto il fumetto",
  budget_status: "Controllo il budget",
  library_list: "Guardo la libreria",
  library_publish: "Pubblico nella libreria",
  library_use: "Prendo dalla libreria",
  library_update: "Aggiorno dal template",
  gate: "Ti chiedo una decisione",
  delegate: "Passo il lavoro a un collaboratore",
  reference_add: "Salvo le immagini di riferimento",
  outfit_upsert: "Aggiorno il guardaroba",
  outfit_remove: "Tolgo un vestito",
  outfit_generate: "Disegno i vestiti",
  outfit_make_default: "Cambio il vestito principale",
};

const ROLE: Record<string, string> = {
  "pitch-writer": "Soggettista",
  "pitch-critic": "Critico",
  screenwriter: "Sceneggiatore",
  "page-director": "Impaginatore",
  "character-designer": "Character designer",
  "panel-qa": "Controllo qualità",
};

/** Comandi della chat: si scrivono nell'input e non arrivano all'agent. */
const SLASH_COMMANDS = [{ cmd: "/new", aliases: ["/nuova", "/clear", "/pulisci"], label: "Nuova conversazione: la chat riparte pulita" }];
const isNewChatCommand = (text: string) => SLASH_COMMANDS[0]!.aliases.concat(SLASH_COMMANDS[0]!.cmd).includes(text.trim().toLowerCase());

const activity = (t: UiToolCall) => `${t.role ? `${ROLE[t.role] ?? t.role}: ` : ""}${ACTIVITY[t.name] ?? t.label}`;

/**
 * Una chat per progetto, storia e sezione: cambiando pagina il pannello può
 * restare montato con un altro contesto, e senza la key si porterebbe dietro
 * testo, risposta a metà e stato "sta lavorando" della chat di prima.
 * `suggestions` = suggerimenti sopra l'input, finché la conversazione è vuota.
 */
export function ChatPanel(props: { ctx: ChatContext; variant: "float" | "page"; initialPrompt?: string; suggestions?: string[] }) {
  const { ctx } = props;
  const key = [ctx.projectId, ctx.section === "general" ? "" : (ctx.storyId ?? ""), ctx.section].join("|");
  return <ChatPanelFor key={key} {...props} />;
}

function ChatPanelFor({ ctx, variant, initialPrompt, suggestions }: { ctx: ChatContext; variant: "float" | "page"; initialPrompt?: string; suggestions?: string[] }) {
  const qc = useQueryClient();
  const key = ["chat", ctx.projectId, ctx.section === "general" ? "" : (ctx.storyId ?? ""), ctx.section];
  const chat = useQuery({
    queryKey: key,
    queryFn: () => api<ChatView>("POST", "/chats", { projectId: ctx.projectId, storyId: ctx.storyId, section: ctx.section, reuse: true }),
    staleTime: Infinity,
    // l'agent lavora sul server anche quando si cambia sezione: tornando qui la
    // copia in cache è vecchia (risposte e stato "sta lavorando" persi), si ricarica
    refetchOnMount: "always",
  });
  const [live, setLive] = useState<Live>(EMPTY_LIVE);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState("");
  const [sendError, setSendError] = useState<string>();
  const [history, setHistory] = useState(variant === "page");
  const [pending, setPending] = useState<Pending[]>([]);
  const [hiddenReplyAt, setHiddenReplyAt] = useState(0);
  const view = chat.data;
  const chatId = view?.meta.id;

  useEffect(() => {
    setRunning(Boolean(view?.running));
    if (view && !view.running) setLive(EMPTY_LIVE);
  }, [view?.running]);

  // rete di sicurezza: se gli eventi live si perdono, mentre lavora si controlla lo stato ogni 4 s
  useEffect(() => {
    if (!running || !chatId) return;
    const t = setInterval(() => {
      void get<ChatView>(`/chats/${chatId}`)
        .then((v) => {
          if (v.running) return;
          qc.setQueryData(key, v);
          setRunning(false);
          setLive(EMPTY_LIVE);
        })
        .catch(() => undefined);
    }, 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, chatId]);

  const patchView = (fn: (v: ChatView) => ChatView) => qc.setQueryData<ChatView>(key, (v) => (v ? fn(v) : v));

  // l'agent chiede sì o no (es. spostare una storia nel cestino): dialogo, poi la risposta torna all'agent
  const pendingConfirm = view?.meta.pendingConfirm;
  useEffect(() => {
    if (!chatId || !pendingConfirm || askedConfirms.has(pendingConfirm.id)) return;
    askedConfirms.add(pendingConfirm.id);
    void askConfirm({ title: pendingConfirm.title, message: pendingConfirm.message, confirmLabel: pendingConfirm.confirmLabel, cancelLabel: "No", danger: true }).then((ok) =>
      api("POST", `/chats/${chatId}/confirm`, { id: pendingConfirm.id, ok }),
    );
  }, [chatId, pendingConfirm?.id]);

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
        case "confirm":
          patchView((v) => ({ ...v, meta: { ...v.meta, pendingConfirm: e.confirm as ChatMeta["pendingConfirm"] } }));
          break;
        case "meta":
          patchView((v) => ({ ...v, meta: e.meta as ChatMeta }));
          break;
        case "error":
          setLive((l) => ({ ...l, error: e.message as string }));
          break;
        case "retry":
          // risposta interrotta: la sessione riprende da sola, qui basta togliere il testo a metà
          setLive((l) => ({ ...l, stream: "" }));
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

  // immagini trascinate, incollate o scelte: si caricano subito e partono col prossimo messaggio
  async function attach(files: File[]) {
    if (!chatId) return;
    for (const file of files.filter((f) => f.type.startsWith("image/"))) {
      const item: Pending = { key: crypto.randomUUID(), url: URL.createObjectURL(file), name: file.name };
      setPending((p) => [...p, item]);
      const fd = new FormData();
      fd.append("file", file);
      try {
        const { id } = await api<{ id: string }>("POST", `/chats/${chatId}/attachments`, fd);
        setPending((p) => p.map((x) => (x.key === item.key ? { ...x, id } : x)));
      } catch (e) {
        setPending((p) => p.map((x) => (x.key === item.key ? { ...x, error: (e as Error).message } : x)));
      }
    }
  }
  const attachRef = useRef(attach);
  attachRef.current = attach;
  useEffect(() => {
    const onAttach = (e: Event) => void attachRef.current((e as CustomEvent<File[]>).detail);
    window.addEventListener("chat:attach", onAttach);
    return () => window.removeEventListener("chat:attach", onAttach);
  }, []);

  // messaggi inviati da un pulsante della sezione (es. "Consigliami uno stile")
  const sendRef = useRef<(t: string) => Promise<void>>(undefined);
  useEffect(() => {
    const onSend = (e: Event) => void sendRef.current?.((e as CustomEvent<string>).detail);
    window.addEventListener("chat:send", onSend);
    return () => window.removeEventListener("chat:send", onSend);
  }, []);

  // primo messaggio scritto alla creazione del progetto: parte da solo, una volta
  const sentInitial = useRef(false);
  useEffect(() => {
    if (!initialPrompt || sentInitial.current || !view || view.transcript.length > 0 || view.running) return;
    sentInitial.current = true;
    void send(initialPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPrompt, view]);

  const ready = pending.filter((p) => p.id).map((p) => p.id!);
  const uploading = pending.some((p) => !p.id && !p.error);

  async function send(preset?: string) {
    if (!preset && isNewChatCommand(text)) {
      setText("");
      await newChat();
      return;
    }
    const attachments = preset ? [] : ready;
    const t = (preset ?? text).trim() || (attachments.length ? "Guarda le immagini allegate." : "");
    if (!t || !chatId || (!preset && uploading)) return;
    setSendError(undefined);
    if (!preset) {
      setText("");
      setPending([]);
    }
    try {
      if (running) {
        await api("POST", `/chats/${chatId}/steer`, { text: t });
      } else {
        patchView((v) => ({
          ...v,
          meta: { ...v.meta, pendingGate: undefined },
          transcript: [...v.transcript, { role: "user", text: t, tools: [], at: Date.now(), ...(attachments.length ? { attachments } : {}) }],
        }));
        setRunning(true);
        setHiddenReplyAt(0);
        await api("POST", `/chats/${chatId}/messages`, {
          text: t,
          attachments,
          view: { storyId: ctx.storyId, section: ctx.section, entityKind: ctx.entityKind, entityId: ctx.entityId },
        });
      }
    } catch (e) {
      setSendError((e as Error).message);
      setRunning(false);
      if (!preset) setText(t);
    }
  }

  sendRef.current = send;

  async function patch(p: Partial<Pick<ChatMeta, "autonomous" | "model" | "effort">>) {
    if (!chatId) return;
    const meta = await api<ChatMeta>("PATCH", `/chats/${chatId}`, p);
    patchView((v) => ({ ...v, meta }));
  }

  /** Conversazione nuova e vuota, con lo stesso modello, effort e modalità; quella vecchia resta salvata. */
  async function newChat() {
    try {
      const v = await api<ChatView>("POST", "/chats", {
        projectId: ctx.projectId,
        storyId: ctx.storyId,
        section: ctx.section,
        model: view?.meta.model,
        effort: view?.meta.effort,
        autonomous: view?.meta.autonomous,
      });
      qc.setQueryData(key, v);
      setLive(EMPTY_LIVE);
      setRunning(false);
      setPending([]);
      setSendError(undefined);
      setHiddenReplyAt(0);
    } catch (e) {
      setSendError((e as Error).message);
    }
  }

  const inTranscript = new Set(view?.transcript.flatMap((m) => m.tools.map((t) => t.id)) ?? []);
  const liveTools = Object.values(live.tools);
  const current = [...liveTools].reverse().find((t) => t.running);
  const status = running ? (current ? activity(current) : live.stream ? "Scrivo la risposta" : "Ci penso") : undefined;
  const transcript = view?.transcript ?? [];
  const lastUser = [...transcript].reverse().find((m) => m.role === "user");
  const lastReply = transcript.at(-1)?.role === "assistant" ? transcript.at(-1) : undefined;
  const subTools = liveTools.filter((t) => !inTranscript.has(t.id));

  const composer = (
    <Composer
      text={text}
      setText={setText}
      onSend={() => void send()}
      running={running}
      status={status}
      placeholder={running ? "Aggiungi un'indicazione mentre lavora…" : (PLACEHOLDER[ctx.section] ?? "Dimmi cosa cambiare")}
      onStop={() => chatId && void api("POST", `/chats/${chatId}/abort`)}
      historyCount={variant === "float" ? transcript.length : undefined}
      historyOpen={history}
      onToggleHistory={() => setHistory((h) => !h)}
      meta={view?.meta}
      onPatch={patch}
      onNewChat={() => void newChat()}
      disabled={!chatId || uploading}
      pending={running ? [] : pending}
      onRemovePending={(key) => setPending((p) => p.filter((x) => x.key !== key))}
      onPick={(files) => void attach(files)}
    />
  );

  const notes = (
    <>
      {chat.error && <Note tone="bad">{(chat.error as Error).message}</Note>}
      {live.error && <Note tone="bad">{live.error}</Note>}
      {sendError && <Note tone="bad">{sendError}</Note>}
      {view?.meta.pendingGate && !running && (
        <Note tone="accent">
          <span className="font-medium">Aspetto la tua decisione.</span> {view.meta.pendingGate.message}
        </Note>
      )}
    </>
  );

  if (variant === "page") {
    return (
      <section className="flex h-full min-h-0 flex-col">
        <Conversation chatId={chatId} messages={transcript} live={live} running={running} subTools={subTools} empty={PLACEHOLDER.general!} className="flex-1" />
        <div className="mx-auto w-full max-w-3xl space-y-2 px-4 pt-2 pb-4">
          {notes}
          {composer}
        </div>
      </section>
    );
  }

  const showReply = !history && (running ? Boolean(live.stream) : Boolean(lastReply && lastReply.at > hiddenReplyAt));
  const showSuggestions = Boolean(suggestions?.length && view && transcript.length === 0 && !running);
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4">
      <div className="pointer-events-auto w-full max-w-2xl space-y-2">
        {history && (
          <div className="rounded-2xl bg-white/95 shadow-xl ring-1 ring-zinc-200 backdrop-blur dark:bg-zinc-900/95 dark:ring-zinc-800">
            <Conversation chatId={chatId} messages={transcript} live={live} running={running} subTools={subTools} empty="Ancora nessun messaggio." className="max-h-[50vh]" />
          </div>
        )}
        {showReply && (
          <div className="relative rounded-2xl bg-white/95 px-4 py-3 shadow-xl ring-1 ring-zinc-200 backdrop-blur dark:bg-zinc-900/95 dark:ring-zinc-800">
            {lastUser && <p className="mb-1 truncate pr-6 text-xs text-zinc-400">Tu: {lastUser.text}</p>}
            <div className="max-h-44 overflow-y-auto pr-6 text-sm">
              <Prose text={running ? live.stream : (lastReply?.text ?? "")} />
            </div>
            {!running && (
              <button type="button" aria-label="Nascondi" onClick={() => setHiddenReplyAt(Date.now())} className="absolute top-2 right-2 rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
                <Icon d="M6 6l12 12M18 6L6 18" />
              </button>
            )}
          </div>
        )}
        {notes}
        {showSuggestions && <ChatChips items={suggestions!} />}
        {composer}
      </div>
    </div>
  );
}

function Composer(p: {
  text: string;
  setText: (t: string) => void;
  onSend: () => void;
  running: boolean;
  status?: string;
  placeholder: string;
  onStop: () => void;
  historyCount?: number;
  historyOpen: boolean;
  onToggleHistory: () => void;
  meta?: ChatMeta;
  onPatch: (p: Partial<Pick<ChatMeta, "autonomous" | "model" | "effort">>) => void;
  onNewChat: () => void;
  disabled: boolean;
  pending: Pending[];
  onRemovePending: (key: string) => void;
  onPick: (files: File[]) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const { setText } = p;
  useEffect(() => {
    const onPrefill = (e: Event) => {
      setText((e as CustomEvent<string>).detail);
      requestAnimationFrame(() => {
        const el = ref.current;
        el?.focus();
        el?.setSelectionRange(el.value.length, el.value.length);
      });
    };
    window.addEventListener("chat:prefill", onPrefill);
    return () => window.removeEventListener("chat:prefill", onPrefill);
  }, [setText]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [p.text]);

  return (
    <div className="relative rounded-2xl bg-white shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
      {p.status && (
        <div className="flex items-center gap-2 border-b border-zinc-100 px-4 py-2 text-xs text-zinc-500 dark:border-zinc-800">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-accent opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          <span className="truncate">{p.status}…</span>
          <button type="button" onClick={p.onStop} className="ml-auto rounded-md px-2 py-0.5 font-medium text-zinc-500 hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800">
            Ferma
          </button>
        </div>
      )}
      {p.text.startsWith("/") && !p.text.includes(" ") && (
        <div className="border-b border-zinc-100 p-1 dark:border-zinc-800">
          {SLASH_COMMANDS.filter((c) => [c.cmd, ...c.aliases].some((x) => x.startsWith(p.text.toLowerCase()))).map((c) => (
            <button
              key={c.cmd}
              type="button"
              onClick={() => {
                p.setText("");
                p.onNewChat();
              }}
              className="flex w-full items-baseline gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <span className="font-mono font-medium">{c.cmd}</span>
              <span className="text-xs text-zinc-500">{c.label}</span>
            </button>
          ))}
        </div>
      )}
      {p.pending.length > 0 && (
        <div className="flex flex-wrap gap-2 px-3 pt-3">
          {p.pending.map((a) => (
            <div key={a.key} title={a.error ?? a.name} className={cx("group relative size-14 overflow-hidden rounded-lg ring-1", a.error ? "ring-red-400" : "ring-zinc-200 dark:ring-zinc-700")}>
              <img src={a.url} alt={a.name} className={cx("size-full object-cover", !a.id && !a.error && "opacity-50")} />
              {!a.id && !a.error && (
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="size-4 animate-spin rounded-full border-2 border-accent border-r-transparent" />
                </span>
              )}
              <button
                type="button"
                aria-label="Togli l'immagine"
                onClick={() => p.onRemovePending(a.key)}
                className="absolute top-0.5 right-0.5 flex size-5 items-center justify-center rounded-full bg-black/60 text-xs text-white opacity-0 group-hover:opacity-100"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          p.onSend();
        }}
        className="flex items-end gap-1 p-2"
      >
        {p.historyCount !== undefined && (
          <IconButton label={p.historyOpen ? "Nascondi la conversazione" : "Mostra la conversazione"} active={p.historyOpen} onClick={p.onToggleHistory}>
            <Icon d="M4 5h16v11H8l-4 4z" />
          </IconButton>
        )}
        <textarea
          ref={ref}
          rows={1}
          value={p.text}
          onChange={(e) => p.setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              p.onSend();
            } else if (e.key === "Tab" && p.text.startsWith("/") && !p.text.includes(" ")) {
              const match = SLASH_COMMANDS.find((c) => [c.cmd, ...c.aliases].some((x) => x.startsWith(p.text.toLowerCase())));
              if (match) {
                e.preventDefault();
                p.setText(match.cmd);
              }
            }
          }}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
            if (!files.length) return;
            e.preventDefault();
            e.stopPropagation();
            p.onPick(files);
          }}
          placeholder={p.placeholder}
          className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-2 py-2 text-sm outline-none placeholder:text-zinc-400"
        />
        <IconButton label="Allega immagini" onClick={() => fileRef.current?.click()}>
          <Icon d="M21 12.5l-8.5 8.5a5 5 0 01-7-7L14 5.5a3.5 3.5 0 015 5L10.5 19a2 2 0 01-3-3L15 8.5" />
        </IconButton>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            p.onPick(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
        <IconButton label="Impostazioni della chat" active={menu} onClick={() => setMenu((m) => !m)}>
          <Icon d="M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6" />
        </IconButton>
        <button
          type="submit"
          aria-label={p.running ? "Invia l'indicazione" : "Invia"}
          disabled={(!p.text.trim() && !p.pending.some((a) => a.id)) || p.disabled}
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-white transition hover:brightness-110 disabled:bg-zinc-200 disabled:text-zinc-400 dark:disabled:bg-zinc-800"
        >
          <Icon d="M12 19V5M5 12l7-7 7 7" />
        </button>
      </form>
      {menu && p.meta && <ChatMenu meta={p.meta} onPatch={p.onPatch} onNewChat={() => (p.onNewChat(), setMenu(false))} onClose={() => setMenu(false)} />}
    </div>
  );
}

function ChatMenu({ meta, onPatch, onNewChat, onClose }: { meta: ChatMeta; onPatch: (p: Partial<Pick<ChatMeta, "autonomous" | "model" | "effort">>) => void; onNewChat: () => void; onClose: () => void }) {
  const models = useQuery({ queryKey: ["models"], queryFn: () => get<ModelsResponse>("/chats/models"), staleTime: 60_000 });
  const info = useMemo(() => models.data?.providers.flatMap((p) => p.models).find((m) => m.ref === meta.model), [models.data, meta.model]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const select = "h-8 w-full rounded-lg bg-zinc-50 px-2 text-sm ring-1 ring-zinc-200 dark:bg-zinc-800 dark:ring-zinc-700";
  return (
    <div className="absolute right-2 bottom-full mb-2 w-72 space-y-3 rounded-xl bg-white p-3 text-sm shadow-xl ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-700">
      <div>
        <p className="mb-1 text-xs text-zinc-500">Come lavora</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800">
          {[
            { v: false, label: "Per parti", hint: "si ferma ai passaggi chiave" },
            { v: true, label: "Da solo", hint: "fa tutto senza chiedere" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              title={o.hint}
              onClick={() => onPatch({ autonomous: o.v })}
              className={cx("rounded-md px-2 py-1 text-xs", meta.autonomous === o.v ? "bg-white font-medium shadow-sm dark:bg-zinc-700" : "text-zinc-500")}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs text-zinc-500">Modello</span>
        <select value={meta.model} onChange={(e) => onPatch({ model: e.target.value })} className={select}>
          {models.data?.providers
            .filter((p) => p.configured)
            .map((p) => (
              <optgroup key={p.provider} label={p.provider}>
                {p.models.map((m) => (
                  <option key={m.ref} value={m.ref}>
                    {m.name}
                  </option>
                ))}
              </optgroup>
            ))}
          {!models.data && <option value={meta.model}>{meta.model}</option>}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs text-zinc-500">Ragionamento</span>
        <select value={meta.effort} disabled={!info?.reasoning} onChange={(e) => onPatch({ effort: e.target.value })} className={cx(select, "disabled:opacity-50")}>
          {(info?.thinkingLevels ?? [meta.effort]).map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <button type="button" onClick={onNewChat} className="w-full rounded-lg px-2 py-1.5 text-left text-xs text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800">
        Nuova conversazione
      </button>
    </div>
  );
}

function Conversation({
  chatId,
  messages,
  live,
  running,
  subTools,
  empty,
  className,
}: {
  chatId?: string;
  messages: UiMessage[];
  live: Live;
  running: boolean;
  subTools: UiToolCall[];
  empty: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [messages.length, live.stream, subTools.length]);
  return (
    <div ref={ref} className={cx("overflow-y-auto", className)}>
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
        {messages.length === 0 && !running && <p className="py-8 text-center text-sm text-zinc-400">{empty}</p>}
        {messages.map((m, i) => (
          <Message key={i} m={m} live={live.tools} chatId={chatId} />
        ))}
        {running && live.stream && <Prose text={live.stream} />}
        {running && subTools.length > 0 && <p className="text-xs text-zinc-400">{subTools.map(activity).join(" · ")}</p>}
      </div>
    </div>
  );
}

function Message({ m, live, chatId }: { m: UiMessage; live: Record<string, UiToolCall>; chatId?: string }) {
  if (m.role === "user") {
    return (
      <div className="ml-auto flex w-fit max-w-[85%] flex-col items-end gap-1.5">
        {m.attachments && chatId && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {m.attachments.map((id) => (
              <img key={id} src={`/api/chats/${chatId}/attachments/${id}?max=240`} alt="" className="size-20 rounded-xl object-cover ring-1 ring-zinc-200 dark:ring-zinc-700" />
            ))}
          </div>
        )}
        <div className="rounded-2xl bg-zinc-100 px-3.5 py-2 text-sm whitespace-pre-wrap dark:bg-zinc-800">{m.text}</div>
      </div>
    );
  }
  const tools = m.tools.map((t) => ({ ...t, ...live[t.id] }));
  const failed = tools.filter((t) => t.isError);
  return (
    <div className="space-y-1">
      {m.text && <Prose text={m.text} />}
      {tools.length > 0 && (
        <p className="text-xs text-zinc-400" title={tools.map((t) => `${activity(t)}${t.text ? `: ${t.text}` : ""}`).join("\n")}>
          {[...new Set(tools.map((t) => ACTIVITY[t.name] ?? t.label))].join(" · ")}
          {failed.length > 0 && <span className="text-red-500"> · {failed.length === 1 ? "un'azione non è riuscita" : `${failed.length} azioni non riuscite`}</span>}
        </p>
      )}
      {m.error && <p className="text-xs text-red-600">{m.error}</p>}
    </div>
  );
}

/** I link dell'agent a progetti e storie (/p/...) si aprono dentro l'app, senza ricaricare la pagina. */
const PROSE_COMPONENTS: Components = {
  a: ({ node: _node, href, ...rest }) => (href?.startsWith("/") ? <Link to={href} {...rest} /> : <a href={href} {...rest} />),
};

function Prose({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed [&_a]:underline [&_code]:rounded [&_code]:bg-zinc-100 [&_code]:px-1 dark:[&_code]:bg-zinc-800 [&_li]:ml-4 [&_ol]:list-decimal [&_strong]:font-semibold [&_ul]:list-disc">
      <Markdown remarkPlugins={[remarkGfm]} components={PROSE_COMPONENTS}>
        {text}
      </Markdown>
    </div>
  );
}

function Note({ tone, children }: { tone: "bad" | "accent"; children: React.ReactNode }) {
  return (
    <div
      className={cx(
        "rounded-xl px-3 py-2 text-sm shadow-sm",
        tone === "bad" ? "bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-300" : "bg-accent-soft text-ink dark:bg-orange-950 dark:text-orange-100",
      )}
    >
      {children}
    </div>
  );
}

function IconButton({ label, active, onClick, children }: { label: string; active?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx("flex size-9 shrink-0 items-center justify-center rounded-xl text-zinc-500 transition hover:bg-zinc-100 hover:text-ink dark:hover:bg-zinc-800", active && "bg-zinc-100 text-ink dark:bg-zinc-800")}
    >
      {children}
    </button>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}
