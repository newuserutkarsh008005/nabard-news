# BFSI Intelligence Frontend

Private React dashboard for the BFSI Intelligence System. The interface uses React, Vite, Tailwind CSS, TanStack Query and Zustand. Shared UI primitives are kept local in `src/components/ui.jsx` and follow the project’s shadcn-style composition approach without adding a second component runtime.

## Run locally

Requires Node.js 22.12+ and npm.

```sh
cp .env.example .env
npm ci
npm run dev
```

The Vite development server proxies `/api` to `http://127.0.0.1:3000`. Set `VITE_API_PROXY_TARGET` when the Fastify API runs elsewhere. Start the backend separately and configure its database and private access token. The key is entered on the access screen, kept in browser memory only, and cleared when the workspace is locked or the tab is refreshed.

## Production build

```sh
npm run build
npm run preview
```

Set `VITE_API_URL` to the API origin at build time when the API is hosted on another origin. That API must permit the frontend origin through CORS. Do not put `PRIVATE_ACCESS_TOKEN`, database credentials, AI keys or SMTP credentials in any `VITE_*` variable. Vite embeds `VITE_*` values into the browser bundle.

## Screens

- Overview: recent article, development, fact, regulatory, job and published report views.
- Newsroom: article search, processing-state filters, source attribution and publisher links.
- Developments: ranked event clusters and their source coverage.
- Regulatory watch: lifecycle records and an official-source-backed capture form.
- Fact desk: evidence attachment, explicit conflict resolution and review decisions.
- Reports: published immutable revisions, snapshot reading, PDF download and daily/weekly preparation and publication.
- Sources: publisher permission/status visibility and activation controls.
- Job activity: recent job state and attempt summaries.
- Preferences: separate daily/weekly delivery switches and ranking weights/threshold.

All API requests use the approved `/api/v1` envelope and bearer token. No credentials are stored in localStorage or sessionStorage. API error request IDs are shown when returned.

## API coverage and limits

The backend currently caps list responses at 100 records and does not expose aggregate counts or cursor pagination in several dashboard routes. The UI labels these as recent/latest views and does not fabricate totals. Manual job enqueue, source registration/configuration, and detailed job attempt views are not exposed as frontend actions. Regulatory capture and lifecycle transitions are available from the regulatory screen; each requires a captured official article version and the backend validates allowed transitions. Publishing is a deliberate manual action after a draft is prepared; the current backend does not expose an unpublished draft read endpoint, so the preparation summary displays the included development/article counts and content digest before publication.

The application has not been deployed or tested against a live API, Neon database, Vercel, or a browser automation environment. Production CORS and hosting rewrites must be configured for the chosen frontend/API origins.
