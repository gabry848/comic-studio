import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Agent, type AgentEvent, type AgentMessage } from "@earendil-works/pi-agent-core";
import type { ImageContent } from "@earendil-works/pi-ai";
import sharp from "sharp";
import type { ThinkingLevel } from "@earendil-works/pi-agent-core";
import { publish } from "../bus.js";
import { budgetStatus, getConfig, loadProject, newId, withLock, writeAtomic, z } from "../core.js";
import { getSettings } from "../settings.js";
import { recordChatUsage, usageOf } from "../usage.js";
import { chatClaim, chatRelease, WorkConflict } from "../work.js";
import { clampEffort, defaultModelRef, models, resolveModel } from "./models.js";
import { contextBlock, ROLE_TOOLS, rolePrompt, SECTION_TOOLS, SECTIONS, sectionPrompt, stripContext, type ChatView } from "./prompts.js";
import { buildTools, GATE_TYPES, TOOL_DEFS, toolDef, type DelegateRole, type GateType, type ToolContext } from "./tools.js";
import { writesOf } from "./writes.js";

/**
 * Sessioni di chat con l'agent Pi. Una sessione = un Agent con la sua
 * conversazione, salvata in <dataDir>/chats/<id>.json. La chat generale del
 * progetto è il regista con tutti i tool; le chat di sezione hanno un set ridotto.
 */

export const ChatMeta = z.object({
  id: z.string(),
  title: z.string(),
  projectId: z.string().optional(),
  storyId: z.string().optional(),
  section: z.enum(SECTIONS),
  autonomous: z.boolean().default(false),
  model: z.string(),
  effort: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  pendingGate: z.object({ type: z.enum(GATE_TYPES), storyId: z.string(), message: z.string(), at: z.string() }).optional(),
  /** Domanda sì/no a cui l'agent sta aspettando risposta (es. spostare una storia nel cestino) */
  pendingConfirm: z.object({ id: z.string(), title: z.string(), message: z.string(), confirmLabel: z.string(), at: z.string() }).optional(),
  /** Corsa dell'agent in corso: se il server si riavvia a metà, all'avvio la si riprende */
  runStartedAt: z.string().optional(),
  /** Immagini allegate ai messaggi: file in <dataDir>/chats/<id>/<attId>.png */
  attachments: z.array(z.object({ id: z.string(), name: z.string(), at: z.string() })).default([]),
});
export type ChatMeta = z.infer<typeof ChatMeta>;

/** Evento verso l'interfaccia, semplificato rispetto a quelli di pi-agent-core. */
export type ChatEvent =
  | { kind: "start" }
  | { kind: "delta"; text: string }
  | { kind: "tool_start"; id: string; name: string; label: string; role?: string }
  | { kind: "tool_end"; id: string; name: string; isError: boolean; text: string; role?: string }
  | { kind: "message"; message: UiMessage }
  | { kind: "gate"; gate: NonNullable<ChatMeta["pendingGate"]> }
  | { kind: "confirm"; confirm: NonNullable<ChatMeta["pendingConfirm"]> }
  | { kind: "error"; message: string }
  | { kind: "retry"; attempt: number; reason: string }
  | { kind: "idle" }
  | { kind: "meta"; meta: ChatMeta };

export interface UiToolCall {
  id: string;
  name: string;
  label: string;
  isError?: boolean;
  text?: string;
}
export interface UiMessage {
  role: "user" | "assistant";
  text: string;
  tools: UiToolCall[];
  at: number;
  error?: string;
  attachments?: string[];
}

const chatsDir = () => path.join(getConfig().dataDir, "chats");
const chatFile = (id: string) => {
  if (!/^chat_[a-f0-9]{8}$/.test(id)) throw new Error(`chatId non valido: ${id}`);
  return path.join(chatsDir(), `${id}.json`);
};

const ATT_ID = /^att_[a-f0-9]{8}$/;
const attachmentFile = (chatId: string, attId: string) => {
  if (!ATT_ID.test(attId)) throw new Error(`Allegato non valido: ${attId}`);
  return path.join(chatsDir(), chatId.replace(/[^a-z0-9_]/g, ""), `${attId}.png`);
};

/** Id degli allegati citati nel blocco <allegati> di un messaggio utente. */
const attachmentIds = (text: string) => [...(text.match(/<allegati>[\s\S]*?<\/allegati>/)?.[0].matchAll(/att_[a-f0-9]{8}/g) ?? [])].map((m) => m[0]);

const label = (name: string) => toolDef(name)?.label ?? name;

/** Errori del provider che vale la pena ritentare: risposta interrotta, rete, sovraccarico. */
const TRANSIENT = /stream ended|terminated|ECONNRESET|ETIMEDOUT|EPIPE|socket hang up|fetch failed|network|overloaded|rate limit|temporarily|timed? ?out|\b5\d\d\b/i;
const MAX_RETRIES = 2;
const textOf = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .filter((b) => b?.type === "text")
          .map((b) => b.text)
          .join("\n")
      : "";

/** Conversazione per l'interfaccia: messaggi utente e risposte con i tool usati. */
export function transcriptForUi(messages: AgentMessage[]): UiMessage[] {
  const out: UiMessage[] = [];
  const byCall = new Map<string, UiToolCall>();
  for (const m of messages as { role: string; content: unknown; timestamp?: number; toolCallId?: string; isError?: boolean; errorMessage?: string }[]) {
    if (m.role === "user") {
      const raw = textOf(m.content);
      const atts = attachmentIds(raw);
      out.push({ role: "user", text: stripContext(raw), tools: [], at: m.timestamp ?? 0, ...(atts.length ? { attachments: atts } : {}) });
    } else if (m.role === "assistant") {
      const blocks = (m.content as { type: string; text?: string; id?: string; name?: string }[]) ?? [];
      const tools = blocks.filter((b) => b.type === "toolCall").map((b) => ({ id: b.id!, name: b.name!, label: label(b.name!) }));
      for (const t of tools) byCall.set(t.id, t);
      const text = textOf(blocks);
      const last = out.at(-1);
      if (last?.role === "assistant" && !last.text && !last.error) {
        last.text = text;
        last.tools.push(...tools);
      } else {
        out.push({ role: "assistant", text, tools, at: m.timestamp ?? 0, error: m.errorMessage });
      }
    } else if (m.role === "toolResult" && m.toolCallId) {
      const t = byCall.get(m.toolCallId);
      if (t) {
        t.isError = m.isError;
        t.text = textOf(m.content).slice(0, 400);
      }
    }
  }
  return out;
}

export class ChatSession {
  private agent!: Agent;
  private runStartSpent = 0;
  /** true per tutta la corsa, comprese le pause tra un tentativo e l'altro */
  private busy = false;
  /** l'utente ha premuto Ferma: una corsa interrotta così non si riprende */
  private stopped = false;

  private constructor(public meta: ChatMeta) {}

  private emit(event: ChatEvent) {
    publish({ type: "chat", chatId: this.meta.id, event });
  }

  get running(): boolean {
    return this.busy || this.agent.state.isStreaming;
  }

  private toolNames(): string[] {
    return this.meta.section === "general" ? TOOL_DEFS.map((d) => d.name) : SECTION_TOOLS[this.meta.section];
  }

  private context(): ToolContext {
    return {
      projectId: this.meta.projectId,
      gate: (type: GateType, storyId: string, message: string) => {
        if (this.meta.autonomous) return { wait: false };
        this.meta.pendingGate = { type, storyId, message, at: new Date().toISOString() };
        this.emit({ kind: "gate", gate: this.meta.pendingGate });
        return { wait: true };
      },
      delegate: (role, task, signal) => this.delegate(role, task, signal),
      attachment: (attId) => this.attachment(attId),
      confirm: (q) => this.confirm(q),
    };
  }

  /** Risposta in sospeso dell'utente a una domanda sì/no dell'agent. */
  private confirmWaiter?: { id: string; resolve: (ok: boolean) => void };

  /** Chiede all'utente sì o no con un dialogo nell'interfaccia; l'agent resta in attesa. */
  private confirm(q: { title: string; message: string; confirmLabel: string }): Promise<boolean> {
    this.confirmWaiter?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const id = newId("cf");
      this.confirmWaiter = { id, resolve };
      this.meta.pendingConfirm = { id, ...q, at: new Date().toISOString() };
      this.emit({ kind: "confirm", confirm: this.meta.pendingConfirm });
    });
  }

  /** Risposta dall'interfaccia. Senza attesa attiva (es. dopo un riavvio) toglie solo la domanda. */
  answerConfirm(id: string, ok: boolean): boolean {
    const waiter = this.confirmWaiter?.id === id ? this.confirmWaiter : undefined;
    this.confirmWaiter = waiter ? undefined : this.confirmWaiter;
    if (this.meta.pendingConfirm?.id === id) this.meta.pendingConfirm = undefined;
    this.emit({ kind: "meta", meta: this.meta });
    waiter?.resolve(ok);
    return Boolean(waiter);
  }

  private attachment(attId: string): { file: string; name: string } {
    const a = this.meta.attachments.find((x) => x.id === attId);
    if (!a) throw new Error(`Allegato ${attId} non trovato in questa chat`);
    return { file: attachmentFile(this.meta.id, attId), name: a.name };
  }

  /** Salva un'immagine allegata dall'utente (normalizzata in PNG, lato lungo ≤ 2048). */
  async addAttachment(data: Buffer, name: string): Promise<{ id: string; name: string }> {
    const id = newId("att");
    const png = await sharp(data).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).png().toBuffer();
    await writeAtomic(attachmentFile(this.meta.id, id), png);
    this.meta.attachments.push({ id, name, at: new Date().toISOString() });
    await this.save();
    return { id, name };
  }

  attachmentPath(attId: string): string {
    return this.attachment(attId).file;
  }

  private async init(messages: AgentMessage[]) {
    const model = resolveModel(this.meta.model);
    const systemPrompt = await sectionPrompt(this.meta.section);
    // il primo messaggio di sistema (prompt + tool) si ricostruisce sempre: prompt e tool possono essere cambiati
    const rest = messages[0]?.role === "system" ? messages.slice(1) : messages;
    this.agent = new Agent({
      initialState: {
        systemPrompt,
        model,
        thinkingLevel: clampEffort(model, this.meta.effort) as ThinkingLevel,
        tools: buildTools(this.toolNames(), this.context()),
        messages: rest,
      },
      streamFn: models.streamSimple.bind(models),
      sessionId: this.meta.id,
      beforeToolCall: async ({ toolCall, args }) => (await this.checkBudget(toolCall.name, args)) ?? (await this.checkWork(toolCall.name, args)),
    });
    this.agent.subscribe((e) => this.onEvent(e));
  }

  /**
   * Prima di un tool che scrive: prende le sezioni per questa risposta (le lascia
   * alla fine, in run) o si ferma se le sta usando qualcun altro, per esempio
   * Claude Desktop attraverso la porta MCP.
   */
  private async checkWork(name: string, args: unknown) {
    let targets: ReturnType<typeof writesOf>;
    try {
      targets = writesOf(name, args, { projectId: this.meta.projectId });
    } catch (e) {
      // tool nuovo non ancora classificato in writes.ts: lo segnala il test, intanto niente lock
      console.warn(`[work] ${(e as Error).message}`);
      return undefined;
    }
    if (!targets?.length) return undefined;
    try {
      await chatClaim({ id: this.meta.id, title: this.meta.title, projectId: this.meta.projectId, storyId: this.meta.storyId }, targets);
      return undefined;
    } catch (e) {
      if (!(e instanceof WorkConflict)) throw e;
      return {
        block: true,
        reason: `Bloccato: ${e.message} Non riprovare: dillo all'utente, che può aspettare che finisca o togliere quella sessione dalla web app.`,
      };
    }
  }

  /** A chi va il costo delle risposte del modello, nel registro della spesa. */
  private usageScope() {
    return { chatId: this.meta.id, projectId: this.meta.projectId, storyId: this.meta.storyId };
  }

  /** In modalità autonoma blocca i tool che sforerebbero il tetto di spesa della corsa. */
  private async checkBudget(name: string, args: unknown) {
    if (!this.meta.autonomous) return undefined;
    const d = toolDef(name);
    if (!d?.estimate) return undefined;
    const estimate = await d.estimate(d.schema.parse(args));
    if (estimate <= 0) return undefined;
    const cap = (await getSettings()).budget.autopilotRunUsd;
    const b = await budgetStatus();
    const spent = b.spentUsd + b.inFlightUsd - this.runStartSpent;
    if (spent + estimate <= cap) return undefined;
    return {
      block: true,
      reason: `Bloccato: in modalità autonoma il tetto di questa corsa è ${cap.toFixed(2)} $ (già spesi ${spent.toFixed(2)} $, questa azione ne costerebbe circa ${estimate.toFixed(2)}). Fermati e chiedi all'utente se alzare il tetto nelle Impostazioni o proseguire per parti.`,
    };
  }

  private onEvent(e: AgentEvent) {
    switch (e.type) {
      case "agent_start":
        this.emit({ kind: "start" });
        break;
      case "message_update":
        if (e.assistantMessageEvent.type === "text_delta") this.emit({ kind: "delta", text: e.assistantMessageEvent.delta });
        break;
      case "tool_execution_start":
        this.emit({ kind: "tool_start", id: e.toolCallId, name: e.toolName, label: label(e.toolName) });
        break;
      case "tool_execution_end":
        this.emit({ kind: "tool_end", id: e.toolCallId, name: e.toolName, isError: e.isError, text: textOf(e.result?.content).slice(0, 400) });
        break;
      case "message_end": {
        const ui = transcriptForUi([e.message]);
        const msg = ui[0];
        if (msg?.role === "assistant") this.emit({ kind: "message", message: msg });
        void recordChatUsage(usageOf(e.message, this.usageScope()));
        // messaggio dell'utente e risultati dei tool si salvano subito: un riavvio non li perde
        if (e.message.role === "user" || e.message.role === "toolResult") return this.save();
        break;
      }

      case "turn_end":
      case "agent_end":
        // salvataggio a ogni turno: un riavvio del server non cancella il lavoro già fatto
        return this.save();
    }
  }

  /**
   * Esegue una corsa dell'agent. Se la risposta del modello si interrompe per un
   * errore temporaneo (rete, stream chiuso, sovraccarico) toglie il messaggio
   * fallito e riprende dallo stesso punto, al massimo MAX_RETRIES volte.
   */
  private async run(start: () => Promise<void>): Promise<void> {
    this.busy = true;
    this.stopped = false;
    this.meta.runStartedAt = new Date().toISOString();
    await this.save().catch(() => undefined);
    try {
      await start();
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const last = this.agent.state.messages.at(-1) as { role?: string; stopReason?: string; errorMessage?: string } | undefined;
        // uno stream chiuso dal provider arriva anche come "aborted": si riprende, se non l'ha fermato l'utente
        const broken = last?.stopReason === "error" || (last?.stopReason === "aborted" && !this.stopped);
        if (last?.role !== "assistant" || !broken || !TRANSIENT.test(last.errorMessage ?? "")) break;
        this.agent.state.messages = this.agent.state.messages.slice(0, -1);
        this.emit({ kind: "retry", attempt, reason: last.errorMessage ?? "" });
        await new Promise((r) => setTimeout(r, 1500 * attempt));
        await this.agent.continue();
      }
    } catch (e) {
      this.emit({ kind: "error", message: (e as Error).message });
    } finally {
      chatRelease(this.meta.id);
      this.busy = false;
      this.meta.runStartedAt = undefined;
      await this.save().catch(() => undefined);
      this.emit({ kind: "idle" });
    }
  }

  private async delegate(role: DelegateRole, task: string, signal?: AbortSignal): Promise<string> {
    const childCtx: ToolContext = {
      projectId: this.meta.projectId,
      attachment: (attId) => this.attachment(attId),
      gate: () => ({ wait: false }),
      delegate: async () => {
        throw new Error("Un sub-agent non può delegare");
      },
      confirm: async () => false,
    };
    const child = new Agent({
      initialState: {
        systemPrompt: await rolePrompt(role),
        model: this.agent.state.model,
        thinkingLevel: this.agent.state.thinkingLevel,
        tools: buildTools(ROLE_TOOLS[role], childCtx),
      },
      streamFn: models.streamSimple.bind(models),
      // le scritture del sub-agent valgono come quelle della chat che l'ha lanciato
      beforeToolCall: async ({ toolCall, args }) => this.checkWork(toolCall.name, args),
    });
    child.subscribe((e) => {
      if (e.type === "message_end") void recordChatUsage(usageOf(e.message, { ...this.usageScope(), role }));
      if (e.type === "tool_execution_start") this.emit({ kind: "tool_start", id: e.toolCallId, name: e.toolName, label: label(e.toolName), role });
      if (e.type === "tool_execution_end")
        this.emit({ kind: "tool_end", id: e.toolCallId, name: e.toolName, isError: e.isError, text: textOf(e.result?.content).slice(0, 400), role });
    });
    const onAbort = () => child.abort();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      await child.prompt(task);
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
    const last = [...child.state.messages].reverse().find((m) => m.role === "assistant") as { content: unknown; stopReason?: string; errorMessage?: string } | undefined;
    if (!last) throw new Error(`Il sub-agent ${role} non ha risposto`);
    if (last.stopReason === "error" || last.stopReason === "aborted") throw new Error(`Il sub-agent ${role} si è fermato: ${last.errorMessage ?? last.stopReason}`);
    return textOf(last.content) || `${role}: lavoro completato.`;
  }

  /** Invia un messaggio dell'utente (con eventuali immagini allegate); la risposta arriva come eventi SSE. */
  async send(text: string, view: ChatView, attachments: string[] = []): Promise<void> {
    if (this.running) throw new Error("L'agent sta già lavorando: usa Interrompi per correggerlo o Ferma per fermarlo");
    const atts = attachments.map((id) => ({ id, ...this.attachment(id) }));
    const images: ImageContent[] = await Promise.all(
      atts.map(async (a) => ({
        type: "image" as const,
        mimeType: "image/jpeg",
        data: (await sharp(a.file).resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString("base64"),
      })),
    );
    const attBlock = atts.length
      ? `<allegati>\nImmagini allegate a questo messaggio, nell'ordine (usa questi id con reference_add):\n${atts.map((a) => `${a.id} · ${a.name}`).join("\n")}\n</allegati>\n\n`
      : "";
    this.meta.pendingGate = undefined;
    const b = await budgetStatus();
    this.runStartSpent = b.spentUsd + b.inFlightUsd;
    const ctx = await contextBlock(this.meta.projectId, { storyId: view.storyId ?? this.meta.storyId, ...view, section: view.section ?? this.meta.section }, this.meta.autonomous);
    if (view.storyId) this.meta.storyId = view.storyId;
    if (this.meta.title === "Nuova chat") this.meta.title = text.slice(0, 60);
    await this.save();
    void this.run(() => this.agent.prompt(`${ctx}\n\n${attBlock}${text}`, images.length ? images : undefined));
  }

  /**
   * Riprende una corsa interrotta da un riavvio del server. I tool rimasti senza
   * risultato (interrotti a metà) ricevono un errore che lo spiega; poi l'agent
   * continua dallo stesso punto della conversazione. false = niente da riprendere.
   */
  async resumeInterrupted(): Promise<boolean> {
    if (this.running) return false;
    type Block = { type: string; id?: string; name?: string };
    const msgs = this.agent.state.messages as { role: string; content?: unknown; stopReason?: string; toolCallId?: string }[];
    const lastAssistant = msgs.findLastIndex((m) => m.role === "assistant");
    const calls = lastAssistant >= 0 ? ((msgs[lastAssistant]!.content as Block[]) ?? []).filter((b) => b.type === "toolCall") : [];
    const answered = new Set(msgs.slice(lastAssistant + 1).map((m) => m.toolCallId));
    const missing = calls.filter((c) => !answered.has(c.id));
    for (const c of missing) {
      this.agent.state.messages = [
        ...this.agent.state.messages,
        {
          role: "toolResult",
          toolCallId: c.id!,
          toolName: c.name!,
          content: [
            {
              type: "text",
              text: "Interrotto: il server si è riavviato mentre questo tool lavorava. Quello che aveva già fatto è salvato nella storia: ricontrolla lo stato con story_get e riprendi da dove eri, senza rifare il lavoro già fatto.",
            },
          ],
          isError: true,
          timestamp: Date.now(),
        } as AgentMessage,
      ];
    }
    const last = this.agent.state.messages.at(-1) as { role?: string } | undefined;
    if (last?.role !== "user" && last?.role !== "toolResult") {
      // l'ultima risposta era già completa: la corsa era finita, mancava solo il salvataggio
      this.meta.runStartedAt = undefined;
      await this.save();
      return false;
    }
    const b = await budgetStatus();
    this.runStartSpent = b.spentUsd + b.inFlightUsd;
    void this.run(() => this.agent.continue());
    return true;
  }

  /** All'avvio del server: riprende le corse rimaste a metà. Restituisce quante. */
  static async resumeAll(): Promise<number> {
    let n = 0;
    for (const meta of await ChatSession.list()) {
      if (!meta.runStartedAt) continue;
      try {
        if (await (await ChatSession.get(meta.id)).resumeInterrupted()) n++;
      } catch (e) {
        console.error(`Chat ${meta.id} non ripresa: ${(e as Error).message}`);
      }
    }
    return n;
  }

  /** Correzione mentre lavora: arriva all'agent dopo i tool in corso. */
  steer(text: string): void {
    if (!this.running) throw new Error("L'agent non sta lavorando");
    this.agent.steer({ role: "user", content: text, timestamp: Date.now() });
  }

  abort(): void {
    this.stopped = true;
    if (this.confirmWaiter) this.answerConfirm(this.confirmWaiter.id, false);
    this.agent.abort();
  }

  async update(patch: { autonomous?: boolean; model?: string; effort?: string; title?: string }): Promise<ChatMeta> {
    if (patch.model) {
      const m = resolveModel(patch.model);
      this.meta.model = patch.model;
      this.agent.state.model = m;
      this.agent.state.thinkingLevel = clampEffort(m, this.meta.effort) as ThinkingLevel;
    }
    if (patch.effort) {
      this.meta.effort = patch.effort;
      this.agent.state.thinkingLevel = clampEffort(this.agent.state.model, patch.effort) as ThinkingLevel;
    }
    if (patch.autonomous !== undefined) this.meta.autonomous = patch.autonomous;
    if (patch.title) this.meta.title = patch.title;
    await this.save();
    this.emit({ kind: "meta", meta: this.meta });
    return this.meta;
  }

  view() {
    return { meta: this.meta, transcript: transcriptForUi(this.agent.state.messages), running: this.running };
  }

  async save(): Promise<void> {
    this.meta.updatedAt = new Date().toISOString();
    await withLock(`chat:${this.meta.id}`, () =>
      writeAtomic(chatFile(this.meta.id), JSON.stringify({ meta: this.meta, messages: this.agent.state.messages }, null, 1)),
    );
  }

  // --- registro delle sessioni aperte

  private static open = new Map<string, ChatSession>();

  static async create(input: { projectId?: string; storyId?: string; section: ChatMeta["section"]; title?: string; autonomous?: boolean; model?: string; effort?: string }) {
    const settings = await getSettings();
    const project = input.projectId ? await loadProject(input.projectId) : undefined;
    const now = new Date().toISOString();
    const meta = ChatMeta.parse({
      id: newId("chat"),
      title: input.title ?? "Nuova chat",
      projectId: input.projectId,
      storyId: input.storyId,
      section: input.section,
      autonomous: input.autonomous ?? project?.defaults.autonomous ?? false,
      model: await defaultModelRef(input.model ?? project?.defaults.chatModel ?? settings.chat.model),
      effort: input.effort ?? project?.defaults.effort ?? settings.chat.effort,
      createdAt: now,
      updatedAt: now,
    });
    const s = new ChatSession(meta);
    await s.init([]);
    await s.save();
    ChatSession.open.set(meta.id, s);
    return s;
  }

  static async get(id: string): Promise<ChatSession> {
    const cached = ChatSession.open.get(id);
    if (cached) return cached;
    const file = chatFile(id);
    if (!existsSync(file)) throw new Error(`Chat non trovata: ${id}`);
    const raw = JSON.parse(await fs.readFile(file, "utf8")) as { meta: unknown; messages: AgentMessage[] };
    const s = new ChatSession(ChatMeta.parse(raw.meta));
    await s.init(raw.messages ?? []);
    ChatSession.open.set(id, s);
    return s;
  }

  static async list(filter: { projectId?: string; storyId?: string; section?: string } = {}): Promise<ChatMeta[]> {
    if (!existsSync(chatsDir())) return [];
    const out: ChatMeta[] = [];
    for (const f of await fs.readdir(chatsDir())) {
      if (!f.endsWith(".json")) continue;
      try {
        const cached = ChatSession.open.get(f.slice(0, -5));
        const meta = cached?.meta ?? ChatMeta.parse(JSON.parse(await fs.readFile(path.join(chatsDir(), f), "utf8")).meta);
        if (filter.projectId && meta.projectId !== filter.projectId) continue;
        if (filter.storyId && meta.storyId !== filter.storyId) continue;
        if (filter.section && meta.section !== filter.section) continue;
        out.push(meta);
      } catch {
        // file rovinato: lo saltiamo
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
}

