import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, coverOf, get, libraryImage, type Character, type LibraryItem, type StoryView } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { SectionLayout } from "../components/Shell";
import { StoryImage } from "../components/StoryImage";
import { AssetStatus, Badge, Button, cx, Empty, ErrorNote, Input, Label, Textarea } from "../components/ui";

/**
 * Sezione Personaggi: griglia dei personaggi della storia; clic su un
 * personaggio per la sua scheda. La chat in fondo lavora su ciò che si vede.
 */

const ROLE_LABEL: Record<Character["role"], string> = { protagonist: "protagonista", main: "principale", secondary: "secondario", extra: "comparsa" };

export function Characters() {
  const { pid, sid, cid } = useParams() as { pid: string; sid: string; cid?: string };
  const qc = useQueryClient();
  const story = useQuery({ queryKey: ["story", sid], queryFn: () => get<StoryView>(`/stories/${sid}`) });
  const s = story.data?.story;
  const selected = s?.characters.find((c) => c.id === cid);
  const refresh = () => qc.invalidateQueries({ queryKey: ["story", sid] });

  const generateMissing = useMutation({ mutationFn: () => api("POST", `/stories/${sid}/design`, {}), onSuccess: refresh });
  const [adding, setAdding] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  const chat = (
    <ChatPanel
      ctx={{ projectId: pid, storyId: sid, section: "characters", entityKind: selected ? "character" : undefined, entityId: selected?.id }}
      variant="dock"
      title={selected ? `Chat · ${selected.name}` : "Chat · Personaggi"}
    />
  );

  if (story.error) return <SectionLayout title="Personaggi" chat={null}><ErrorNote error={story.error} /></SectionLayout>;
  if (!s) return <SectionLayout title="Personaggi" chat={null}><p className="text-sm text-zinc-500">Carico…</p></SectionLayout>;

  if (selected) {
    return (
      <SectionLayout
        title={selected.name}
        actions={
          <Link to={`/p/${pid}/s/${sid}/characters`} className="text-sm text-zinc-500 hover:text-ink">
            ← tutti i personaggi
          </Link>
        }
        chat={chat}
      >
        <CharacterDetail storyId={sid} c={selected} styleMissing={!s.style} onChanged={refresh} />
      </SectionLayout>
    );
  }

  const missing = s.characters.filter((c) => c.role !== "extra" && c.sheet.candidates.length === 0).length;
  return (
    <SectionLayout
      title={`Personaggi · ${s.title}`}
      actions={
        <>
          <Button size="sm" onClick={() => setLibraryOpen(true)}>
            Dalla libreria
          </Button>
          <Button size="sm" disabled={!missing || !s.style || generateMissing.isPending} onClick={() => generateMissing.mutate()} title={!s.style ? "Serve prima lo stile grafico" : undefined}>
            Disegna i mancanti{missing ? ` (${missing})` : ""}
          </Button>
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            Nuovo personaggio
          </Button>
        </>
      }
      chat={chat}
    >
      {!s.style && <StyleBanner storyId={sid} pid={pid} onSaved={refresh} />}
      <ErrorNote error={generateMissing.error} />
      {libraryOpen && <LibraryPicker storyId={sid} onClose={() => setLibraryOpen(false)} onUsed={refresh} />}
      {s.characters.length === 0 && !adding ? (
        <Empty title="Nessun personaggio">Aggiungine uno, oppure chiedi alla chat qui sotto: «crea i personaggi della storia».</Empty>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
          {s.characters.map((c) => (
            <CharacterCard key={c.id} storyId={sid} c={c} to={`/p/${pid}/s/${sid}/characters/${c.id}`} />
          ))}
          {adding && <NewCharacter storyId={sid} onDone={() => (setAdding(false), void refresh())} />}
        </div>
      )}
    </SectionLayout>
  );
}

function CharacterCard({ storyId, c, to }: { storyId: string; c: Character; to: string }) {
  const cover = coverOf(c.sheet) ?? c.uploads.at(-1);
  return (
    <Link to={to} className="group overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200 transition hover:ring-accent dark:bg-zinc-900 dark:ring-zinc-800">
      <StoryImage storyId={storyId} file={cover?.file} alt={c.name} className="aspect-[3/2] w-full bg-zinc-50 dark:bg-zinc-950" />
      <div className="space-y-1.5 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate font-medium">{c.name}</p>
          {c.templateRef && <Badge tone="accent">template</Badge>}
        </div>
        <div className="flex flex-wrap gap-1">
          <Badge>{ROLE_LABEL[c.role]}</Badge>
          {c.role !== "extra" && <AssetStatus status={c.sheet.status} />}
        </div>
        {c.visual && <p className="line-clamp-2 text-xs text-zinc-500">{c.visual}</p>}
      </div>
    </Link>
  );
}

function NewCharacter({ storyId, onDone }: { storyId: string; onDone: () => void }) {
  const [name, setName] = useState("");
  const [visual, setVisual] = useState("");
  const save = useMutation({ mutationFn: () => api("POST", `/stories/${storyId}/cast`, { characters: [{ name: name.trim(), visual: visual.trim() || undefined }] }), onSuccess: onDone });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) save.mutate();
      }}
      className="space-y-2 rounded-xl bg-white p-3 ring-2 ring-accent dark:bg-zinc-900"
    >
      <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" />
      <Textarea rows={3} value={visual} onChange={(e) => setVisual(e.target.value)} placeholder="Aspetto: età, corporatura, viso, capelli, segni particolari" />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={!name.trim() || save.isPending}>
          Aggiungi
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          Annulla
        </Button>
      </div>
      <ErrorNote error={save.error} />
    </form>
  );
}

function StyleBanner({ storyId, pid, onSaved }: { storyId: string; pid: string; onSaved: () => void }) {
  const [name, setName] = useState("");
  const [basePrompt, setBasePrompt] = useState("");
  const save = useMutation({
    mutationFn: () => api("PATCH", `/stories/${storyId}`, { style: { name: name.trim() || "Stile", kind: "comic", basePrompt: basePrompt.trim() } }),
    onSuccess: onSaved,
  });
  return (
    <div className="mb-5 rounded-xl bg-accent-soft p-4 text-sm dark:bg-orange-950">
      <p className="font-medium">Per disegnare i personaggi serve lo stile grafico.</p>
      <p className="mt-1 text-zinc-600 dark:text-zinc-400">
        Scrivilo qui in breve, chiedilo alla chat, oppure apri la sezione{" "}
        <Link to={`/p/${pid}/s/${storyId}/style`} className="underline">
          Stile grafico
        </Link>
        .
      </p>
      <form
        className="mt-3 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (basePrompt.trim()) save.mutate();
        }}
      >
        <Input className="w-48" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (es. Ligne claire)" />
        <Input className="min-w-64 flex-1" value={basePrompt} onChange={(e) => setBasePrompt(e.target.value)} placeholder="Prompt in inglese: clean ligne claire lines, flat pastel colors…" />
        <Button type="submit" size="md" variant="primary" disabled={!basePrompt.trim() || save.isPending}>
          Salva stile
        </Button>
      </form>
      <ErrorNote error={save.error} />
    </div>
  );
}

function CharacterDetail({ storyId, c, styleMissing, onChanged }: { storyId: string; c: Character; styleMissing: boolean; onChanged: () => void }) {
  const nav = useNavigate();
  const [form, setForm] = useState({ name: c.name, role: c.role, visual: c.visual, outfit: c.outfit, personality: c.personality, voice: c.voice });
  const [variants, setVariants] = useState(2);
  useEffect(() => setForm({ name: c.name, role: c.role, visual: c.visual, outfit: c.outfit, personality: c.personality, voice: c.voice }), [c.id, c.name, c.role, c.visual, c.outfit, c.personality, c.voice]);
  const dirty = JSON.stringify(form) !== JSON.stringify({ name: c.name, role: c.role, visual: c.visual, outfit: c.outfit, personality: c.personality, voice: c.voice });

  const run = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: onChanged });
  const save = () => run.mutate(() => api("POST", `/stories/${storyId}/cast`, { characters: [{ id: c.id, ...form }] }));
  const busy = c.sheet.status === "queued" || c.sheet.status === "generating";
  const main = coverOf(c.sheet);

  async function upload(files: FileList | null) {
    for (const f of Array.from(files ?? [])) {
      const fd = new FormData();
      fd.append("file", f);
      await api("POST", `/stories/${storyId}/cast/character/${c.id}/uploads`, fd);
    }
    onChanged();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-5">
        <div className="overflow-hidden rounded-xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <StoryImage storyId={storyId} file={main?.file} max={1400} alt={`Model sheet di ${c.name}`} className="aspect-[3/2] w-full bg-zinc-50 dark:bg-zinc-950" />
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
            <AssetStatus status={c.sheet.status} />
            {c.sheet.error && <span className="text-xs text-red-600">{c.sheet.error}</span>}
            <span className="ml-auto flex items-center gap-2 text-xs text-zinc-500">
              proposte
              <select value={variants} onChange={(e) => setVariants(Number(e.target.value))} className="h-7 rounded-md bg-white px-1 ring-1 ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-700">
                {[1, 2, 3, 4].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </span>
            <Button
              size="sm"
              variant="primary"
              disabled={busy || styleMissing || !c.visual || run.isPending}
              title={styleMissing ? "Serve prima lo stile grafico" : !c.visual ? "Serve la descrizione dell'aspetto" : undefined}
              onClick={() => run.mutate(() => api("POST", `/stories/${storyId}/design`, { characterIds: [c.id], variants }))}
            >
              {c.sheet.candidates.length ? "Nuove proposte" : "Disegna model sheet"}
            </Button>
          </div>
        </div>

        <Strip title="Proposte" empty="Ancora nessuna proposta.">
          {c.sheet.candidates.map((v) => (
            <Thumb key={v.id} storyId={storyId} file={v.file} active={v.id === c.sheet.approvedId}>
              {v.id === c.sheet.approvedId ? (
                <Badge tone="ok">approvata</Badge>
              ) : (
                <Button size="sm" onClick={() => run.mutate(() => api("POST", `/stories/${storyId}/design/approve`, { kind: "character", id: c.id, imageId: v.id }))}>
                  Approva
                </Button>
              )}
            </Thumb>
          ))}
        </Strip>

        <Strip
          title="Immagini tue"
          hint="Riferimenti per le prossime proposte"
          empty="Carica foto o disegni del personaggio: verranno usati come riferimento."
          action={
            <label className="inline-flex h-7 cursor-pointer items-center rounded-lg px-2.5 text-xs font-medium ring-1 ring-zinc-300 hover:bg-zinc-50 dark:ring-zinc-700 dark:hover:bg-zinc-800">
              Carica
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => void upload(e.target.files).catch((err) => alert(err.message))} />
            </label>
          }
        >
          {c.uploads.map((u) => (
            <Thumb key={u.id} storyId={storyId} file={u.file} active={u.id === c.sheet.approvedId}>
              <Button size="sm" onClick={() => run.mutate(() => api("POST", `/stories/${storyId}/cast/character/${c.id}/uploads/${u.id}/use`))}>
                Usa come sheet
              </Button>
              <Button size="sm" variant="ghost" onClick={() => run.mutate(() => api("DELETE", `/stories/${storyId}/cast/character/${c.id}/uploads/${u.id}`))}>
                Togli
              </Button>
            </Thumb>
          ))}
        </Strip>
      </div>

      <aside className="space-y-4">
        <div className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <label className="block">
            <Label>Nome</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="block">
            <Label>Ruolo</Label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as Character["role"] })}
              className="h-9 w-full rounded-lg bg-white px-2 text-sm ring-1 ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-700"
            >
              {Object.entries(ROLE_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {(
            [
              ["visual", "Aspetto", 4],
              ["outfit", "Abiti", 2],
              ["personality", "Carattere", 2],
              ["voice", "Come parla", 2],
            ] as const
          ).map(([k, l, rows]) => (
            <label key={k} className="block">
              <Label>{l}</Label>
              <Textarea rows={rows} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />
            </label>
          ))}
          <Button variant="primary" className="w-full" disabled={!dirty || run.isPending} onClick={save}>
            Salva modifiche
          </Button>
          {dirty && c.sheet.approvedId && (form.visual !== c.visual || form.outfit !== c.outfit) && (
            <p className="text-xs text-amber-700 dark:text-amber-400">Cambiando l'aspetto la model sheet approvata potrebbe non corrispondere più.</p>
          )}
        </div>
        <div className="space-y-2 rounded-xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <p className="text-sm font-medium">Libreria</p>
          <p className="text-xs text-zinc-500">
            {c.templateRef ? `Viene dal template ${c.templateRef.id} (v${c.templateRef.version}).` : "Pubblicalo per riusarlo in tutti i progetti."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={run.isPending} onClick={() => run.mutate(() => api("POST", "/library/publish", { storyId, kind: "character", entityId: c.id }))}>
              {c.templateRef ? "Pubblica nuova versione" : "Pubblica come template"}
            </Button>
            {c.templateRef && (
              <Button
                size="sm"
                variant="ghost"
                disabled={run.isPending}
                onClick={() => confirm("Sovrascrivere i campi con l'ultima versione del template?") && run.mutate(() => api("POST", "/library/update", { storyId, kind: "character", entityId: c.id }))}
              >
                Aggiorna dal template
              </Button>
            )}
          </div>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={() =>
            confirm(`Togliere ${c.name} dalla storia? Le immagini restano su disco.`) &&
            run.mutate(async () => {
              await api("DELETE", `/stories/${storyId}/cast/character/${c.id}`);
              nav("..", { relative: "path" });
            })
          }
        >
          Togli dalla storia
        </Button>
        <ErrorNote error={run.error} />
      </aside>
    </div>
  );
}

function Strip({ title, hint, empty, action, children }: { title: string; hint?: string; empty: string; action?: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <section>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-sm font-medium">{title}</h3>
        {hint && <span className="text-xs text-zinc-400">{hint}</span>}
        <span className="ml-auto">{action}</span>
      </div>
      {children.length === 0 ? <p className="text-xs text-zinc-500">{empty}</p> : <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{children}</div>}
    </section>
  );
}

function Thumb({ storyId, file, active, children }: { storyId: string; file: string; active?: boolean; children: React.ReactNode }) {
  return (
    <div className={cx("overflow-hidden rounded-lg bg-white ring-1 dark:bg-zinc-900", active ? "ring-2 ring-emerald-500" : "ring-zinc-200 dark:ring-zinc-800")}>
      <StoryImage storyId={storyId} file={file} max={400} alt="" className="aspect-[3/2] w-full bg-zinc-50 dark:bg-zinc-950" />
      <div className="flex flex-wrap gap-1 p-2">{children}</div>
    </div>
  );
}

function LibraryPicker({ storyId, onClose, onUsed }: { storyId: string; onClose: () => void; onUsed: () => void }) {
  const items = useQuery({ queryKey: ["library", "character"], queryFn: () => get<LibraryItem[]>("/library?kind=character") });
  const use = useMutation({ mutationFn: (tid: string) => api("POST", `/library/${tid}/use`, { storyId }), onSuccess: () => (onUsed(), onClose()) });
  return (
    <div className="mb-5 rounded-xl bg-white p-4 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
      <div className="mb-3 flex items-center">
        <p className="mr-auto font-medium">Personaggi dalla libreria</p>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Chiudi
        </Button>
      </div>
      {items.data?.length === 0 && <p className="text-sm text-zinc-500">La libreria è vuota: pubblica un personaggio dalla sua scheda.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {items.data?.map((t) => (
          <button key={t.id} type="button" disabled={use.isPending} onClick={() => use.mutate(t.id)} className="overflow-hidden rounded-lg text-left ring-1 ring-zinc-200 hover:ring-accent dark:ring-zinc-800">
            {t.cover ? <img src={libraryImage(t.id, t.cover, 300)} alt="" className="aspect-[3/2] w-full object-contain" /> : <div className="aspect-[3/2] bg-zinc-50" />}
            <p className="p-2 text-sm font-medium">
              {t.name} <span className="text-xs font-normal text-zinc-400">v{t.version}</span>
            </p>
          </button>
        ))}
      </div>
      <ErrorNote error={use.error} />
    </div>
  );
}
