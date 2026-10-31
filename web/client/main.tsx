import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import "./app.css";
import { Shell } from "./components/Shell";
import { Characters } from "./pages/Characters";
import { ComicBookPage } from "./pages/ComicBook";
import { ImportPage } from "./pages/Import";
import { LibraryPage } from "./pages/Library";
import { Locations } from "./pages/Locations";
import { NarrativePage } from "./pages/Narrative";
import { PlotPage } from "./pages/Plot";
import { ProductionPage } from "./pages/Production";
import { ReaderPage } from "./pages/Reader";
import { SettingsPage } from "./pages/Settings";
import { StoryboardPage } from "./pages/Storyboard";
import { Placeholder } from "./pages/Placeholder";
import { StylePage } from "./pages/Style";
import { TrashPage } from "./pages/Trash";
import { OverviewPage } from "./pages/Overview";
import { ProjectHome } from "./pages/ProjectHome";
import { Projects } from "./pages/Projects";

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/", element: <Projects /> },
      { path: "/p/:pid", element: <ProjectHome /> },
      { path: "/p/:pid/s/:sid", element: <Navigate to="overview" replace /> },
      { path: "/p/:pid/s/:sid/overview", element: <OverviewPage /> },
      { path: "/p/:pid/s/:sid/characters", element: <Characters /> },
      { path: "/p/:pid/s/:sid/characters/:cid", element: <Characters /> },
      { path: "/p/:pid/s/:sid/locations", element: <Locations /> },
      { path: "/p/:pid/s/:sid/locations/:lid", element: <Locations /> },
      { path: "/p/:pid/s/:sid/style", element: <StylePage /> },
      { path: "/p/:pid/s/:sid/narrative", element: <NarrativePage /> },
      { path: "/p/:pid/s/:sid/plot", element: <PlotPage /> },
      { path: "/p/:pid/s/:sid/plot/:pitchId", element: <PlotPage /> },
      { path: "/p/:pid/s/:sid/storyboard", element: <StoryboardPage /> },
      { path: "/p/:pid/s/:sid/production", element: <ProductionPage /> },
      { path: "/p/:pid/s/:sid/reader", element: <ReaderPage /> },
      { path: "/p/:pid/s/:sid/:section", element: <Placeholder /> },
      { path: "/library", element: <LibraryPage /> },
      { path: "/import", element: <ImportPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "/settings/:section", element: <SettingsPage /> },
      { path: "/trash", element: <TrashPage /> },
    ],
  },
  // l'albo aperto a tutto schermo: fuori dalla barra laterale, come una sezione a sé
  { path: "/p/:pid/s/:sid/reader/read", element: <ComicBookPage /> },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
