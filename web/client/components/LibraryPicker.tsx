import { useMutation, useQuery } from "@tanstack/react-query";
import { api, get, libraryImage, type LibraryItem } from "../api";
import { ImportDialog } from "./ImportDialog";

const LABEL = {
  character: {
    title: "Personaggi dalla libreria",
    subtitle: "Scegli quali copiare in questa storia. Sono copie: le modifiche fatte qui non toccano la libreria.",
    empty: "La libreria non ha ancora personaggi: pubblicane uno dalla sua pagina (Altro… → Pubblica nella libreria).",
    aspect: "aspect-[4/5]",
  },
  location: {
    title: "Ambienti dalla libreria",
    subtitle: "Scegli quali copiare in questa storia. Sono copie: le modifiche fatte qui non toccano la libreria.",
    empty: "La libreria non ha ancora ambienti: pubblicane uno dalla sua pagina (Altro… → Pubblica nella libreria).",
    aspect: "aspect-[3/2]",
  },
  style: {
    title: "Stili grafici dalla libreria",
    subtitle: "Sostituisce lo stile grafico di questa storia.",
    empty: "La libreria non ha ancora stili grafici: pubblicane uno dalla sezione Stile grafico (Altro… → Pubblica nella libreria).",
    aspect: "aspect-[4/5]",
  },
  narrative: {
    title: "Stili narrativi dalla libreria",
    subtitle: "Sostituisce lo stile narrativo di questa storia.",
    empty: "La libreria non ha ancora stili narrativi: pubblica quello in uso dalla sua scheda (Altro… → Pubblica nella libreria).",
    aspect: "aspect-[4/3]",
  },
};

/**
 * Finestra "Dalla libreria": personaggi e ambienti se ne copiano anche più di
 * uno, gli stili uno solo (sostituisce quello della storia).
 */
export function LibraryPicker({ kind, storyId, onClose, onUsed }: { kind: LibraryItem["kind"]; storyId: string; onClose: () => void; onUsed: () => void }) {
  const items = useQuery({ queryKey: ["library", kind], queryFn: () => get<LibraryItem[]>(`/library?kind=${kind}`) });
  const use = useMutation({
    mutationFn: async (ids: string[]) => {
      for (const tid of ids) await api("POST", `/library/${tid}/use`, { storyId });
    },
    onSuccess: onClose,
    onSettled: onUsed,
  });
  const l = LABEL[kind];
  const multiple = kind === "character" || kind === "location";
  return (
    <ImportDialog
      title={l.title}
      subtitle={l.subtitle}
      items={(items.data ?? []).map((t) => ({
        id: t.id,
        name: t.name,
        hint: `v${t.version}`,
        art: t.cover ? <img src={libraryImage(t.id, t.cover, 500)} alt={t.name} className="size-full object-cover" /> : undefined,
      }))}
      multiple={multiple}
      aspect={l.aspect}
      loading={items.isLoading}
      empty={l.empty}
      confirmLabel={(n) => (multiple ? (n ? `Importa ${n}` : "Importa") : "Usa questo")}
      pending={use.isPending}
      error={items.error ?? use.error}
      onClose={onClose}
      onImport={(ids) => use.mutate(ids)}
    />
  );
}
