# Comic Studio Web

Local web app for Comic Studio with an integrated agent. It reuses the Comic Studio core (`../src/core.ts`), so stories, generation queue, layout, lettering and export behave exactly like the MCP server, but it runs as a separate service with its own data.

## Run

```bash
cd ~/Documents/AiAgents/work_dir/comic-studio/web
npm install
npm run dev          # API on http://127.0.0.1:3838, UI on http://127.0.0.1:5180
```

Free trial run, with no image API calls: `IMAGE_ENGINE=mock npm run dev`.

Production-like: `npm run build && npm start` serves the built UI from the API server on port 3838.

## Configuration

- **Chat models**: the agent uses [Pi](https://github.com/badlogic/pi-mono) (`@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`). Keys come from the environment or from `.env` in `comic-studio/` or its parent folder: `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `XAI_API_KEY`, `OPENROUTER_API_KEY`. Providers without a key are listed but disabled.
- **Image engines**: same as the MCP server (`IMAGE_ENGINE`, `OPENAI_*`, ...). They can be overridden from the Settings page.
- **Data**: `web/data/` (override with `COMIC_WEB_DATA_DIR`): stories, projects, template library, chats, `settings.json` and a separate spending ledger. The MCP server's `data/` is never written; stories are copied from it by the importer.
- **Ports**: `WEB_PORT` (API, default 3838) and `WEB_CLIENT_PORT` (Vite, default 5180). Both bind to 127.0.0.1 only.

## Agent

- **General chat** (project dashboard): the director, with every tool. In guided mode it stops at the gates (pitch, cast, storyboard, costly production). In autonomous mode it decides on its own and is blocked before any paid generation that would exceed the per-run cap (Settings → budget).
- **Projects chat** (home screen): creates a project from an idea (name and brief) and manages the others: status of projects and stories, rename, change the idea, trash and restore. Replies link to projects and stories, which open inside the app.
- **Section chats**: a smaller tool set focused on what is on screen. Every message carries a `<contesto>` block with the project, the story, the section and the selected item.
- **Sub-agents**: the `delegate` tool runs the existing role skills (`../skills/*`).

## Tests

```bash
npm test         # REST + agent flows with pi-ai's faux provider and the mock engine (no network, no cost)
npm run typecheck
```
