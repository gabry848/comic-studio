import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Navigate, RouterProvider } from "react-router";
import "./app.css";
import { Shell } from "./components/Shell";
import { Characters } from "./pages/Characters";
import { Placeholder } from "./pages/Placeholder";
import { StylePage } from "./pages/Style";
import { ProjectHome } from "./pages/ProjectHome";
import { Projects } from "./pages/Projects";

const queryClient = new QueryClient({ defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } } });

const router = createBrowserRouter([
  {
    element: <Shell />,
    children: [
      { path: "/", element: <Projects /> },
      { path: "/p/:pid", element: <ProjectHome /> },
      { path: "/p/:pid/s/:sid", element: <Navigate to="characters" replace /> },
      { path: "/p/:pid/s/:sid/characters", element: <Characters /> },
      { path: "/p/:pid/s/:sid/characters/:cid", element: <Characters /> },
      { path: "/p/:pid/s/:sid/style", element: <StylePage /> },
      { path: "/p/:pid/s/:sid/:section", element: <Placeholder /> },
      { path: "/library", element: <Placeholder /> },
      { path: "/import", element: <Placeholder /> },
      { path: "/settings", element: <Placeholder /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
