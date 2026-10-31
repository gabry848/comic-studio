import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { api, get, type Project, type StorySummary } from "../api";
import { ChatPanel } from "../components/ChatPanel";
import { Badge, Button, ErrorNote, Input } from "../components/ui";

const PHASE: Record<string, string> = {
  pitching: "soggetti",
  scripting: "sceneggiatura",
  design: "design",
  storyboard: "storyboard",
  production: "produzione",
  lettering: "lettering",
  done: "finita",
};

/** Dashboard del progetto: storie a sinistra, chat generale (il regista) a destra. */
export function ProjectHome() {
  const { pid } = useParams() as { pid: string };
  const nav = useNavigate();
  const location = useLocation();
  const data = useQuery({ queryKey: ["project", pid], queryFn: () => get<{ project: Project; stories: StorySummary[] }>(`/projects/${pid}`) });
  const [title, setTitle] = useState("");
  const create = useMutation({
    mutationFn: () => api<{ id: string }>("POST", `/projects/${pid}/stories`, { request: title.trim(), title: title.trim() }),
    onSuccess: (s) => nav(`/p/${pid}/s/${s.id}/characters`),
  });
  const firstPrompt = useRef((location.state as { prompt?: string } | null)?.prompt);
  useEffect(() => {
    if (firstPrompt.current) window.history.replaceState({}, "");
  }, []);

  return (
    <div className="grid h-full min-h-0 gap-5 p-5 lg:grid-cols-[20rem_1fr]">
      <section className="min-h-0 space-y-4 overflow-y-auto">
        <div>
          <h1 className="text-xl font-semibold">{data.data?.project.name ?? "…"}</h1>
          {data.data?.project.brief && <p className="mt-1 text-sm text-zinc-500">{data.data.project.brief}</p>}
        </div>
        <div className="space-y-2">
          {data.data?.stories.map((s) => (
            <Link key={s.id} to={`/p/${pid}/s/${s.id}/characters`} className="block rounded-xl bg-white p-3 ring-1 ring-zinc-200 hover:ring-accent dark:bg-zinc-900 dark:ring-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium">{s.title}</p>
                <Badge>{PHASE[s.phase] ?? s.phase}</Badge>
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                {s.pages} tavole · {s.panels} vignette
              </p>
            </Link>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim()) create.mutate();
          }}
          className="flex gap-2"
        >
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nuova storia: titolo o idea" />
          <Button type="submit" disabled={!title.trim() || create.isPending}>
            Crea
          </Button>
        </form>
        <ErrorNote error={create.error} />
      </section>
      <div className="min-h-0">
        <div className="h-full rounded-2xl bg-white ring-1 ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800">
          <ChatPanel ctx={{ projectId: pid, section: "general" }} variant="page" initialPrompt={firstPrompt.current} />
        </div>
      </div>
    </div>
  );
}
