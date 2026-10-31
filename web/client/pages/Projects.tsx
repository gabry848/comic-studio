import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { api, get, type ProjectSummary } from "../api";
import { Button, Empty, ErrorNote, Input, Label, Textarea } from "../components/ui";

/** Elenco dei progetti e creazione: si parte da un'idea, dai personaggi o dallo stile. */
export function Projects() {
  const nav = useNavigate();
  const projects = useQuery({ queryKey: ["projects"], queryFn: () => get<ProjectSummary[]>("/projects") });
  const [name, setName] = useState("");
  const [brief, setBrief] = useState("");

  const create = useMutation({
    mutationFn: async (start: "idea" | "characters" | "style") => {
      const p = await api<{ id: string }>("POST", "/projects", { name: name.trim() || "Nuovo progetto", brief });
      if (start === "idea") return { to: `/p/${p.id}`, state: brief.trim() ? { prompt: brief.trim() } : undefined };
      const s = await api<{ id: string }>("POST", `/projects/${p.id}/stories`, { request: brief.trim() || name.trim() || "Nuova storia", title: name.trim() || undefined });
      return { to: `/p/${p.id}/s/${s.id}/${start}` };
    },
    onSuccess: (r) => nav(r.to, { state: r.state }),
  });

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto grid max-w-6xl gap-8 px-6 py-8 lg:grid-cols-[1fr_24rem]">
        <section>
          <h1 className="mb-4 text-xl font-semibold">Progetti</h1>
          {projects.data?.length === 0 && <Empty title="Ancora nessun progetto">Creane uno a destra.</Empty>}
          <div className="grid gap-3 sm:grid-cols-2">
            {projects.data?.map((p) => (
              <Link key={p.id} to={`/p/${p.id}`} className="rounded-xl bg-white p-4 ring-1 ring-zinc-200 transition hover:ring-accent dark:bg-zinc-900 dark:ring-zinc-800">
                <p className="font-medium">{p.name}</p>
                {p.brief && <p className="mt-1 line-clamp-2 text-sm text-zinc-500">{p.brief}</p>}
                <p className="mt-3 text-xs text-zinc-400">
                  {p.stories} {p.stories === 1 ? "storia" : "storie"} · {new Date(p.updatedAt).toLocaleDateString("it-IT")}
                </p>
              </Link>
            ))}
          </div>
        </section>
        <section className="h-fit rounded-xl bg-white p-5 ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <h2 className="mb-4 font-semibold">Nuovo progetto</h2>
          <label className="mb-3 block">
            <Label>Nome</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Es. Le storie del faro" />
          </label>
          <label className="mb-4 block">
            <Label hint="facoltativo">Cosa vuoi fare?</Label>
            <Textarea rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} placeholder="Un fumetto di 4 tavole su un faro abbandonato che si riaccende, stile ligne claire…" />
          </label>
          <div className="grid gap-2">
            <Button variant="primary" disabled={create.isPending} onClick={() => create.mutate("idea")}>
              Crea e parla con l'agent
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button disabled={create.isPending} onClick={() => create.mutate("characters")}>
                Parti dai personaggi
              </Button>
              <Button disabled={create.isPending} onClick={() => create.mutate("style")}>
                Parti dallo stile
              </Button>
            </div>
          </div>
          <div className="mt-3">
            <ErrorNote error={create.error} />
          </div>
        </section>
      </div>
    </div>
  );
}
