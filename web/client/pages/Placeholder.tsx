import { useLocation, useParams } from "react-router";
import { ChatPanel } from "../components/ChatPanel";
import { SectionLayout, STORY_SECTIONS } from "../components/Shell";
import { Empty } from "../components/ui";
import type { ChatSection } from "../api";

/** Sezioni non ancora disegnate nel prototipo: la chat contestuale funziona già. */
export function Placeholder() {
  const { pid, sid, section } = useParams();
  const { pathname } = useLocation();
  const label = STORY_SECTIONS.flatMap((g) => g.items).find((i) => i.id === section)?.label ?? pathname.slice(1);
  return (
    <SectionLayout
      title={label.charAt(0).toUpperCase() + label.slice(1)}
      chat={pid && sid && section ? <ChatPanel ctx={{ projectId: pid, storyId: sid, section: section as ChatSection }} variant="dock" title={`Chat · ${label}`} /> : null}
    >
      <Empty title="Questa schermata arriva dopo la revisione del prototipo">
        Per ora c'è la schermata Personaggi. {pid && sid ? "La chat qui sotto lavora già su questa sezione." : ""}
      </Empty>
    </SectionLayout>
  );
}
