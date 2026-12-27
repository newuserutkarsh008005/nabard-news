# First Cup reader app

This folder is the standalone user-facing First Cup app. It contains no admin pages.

## Local development

```sh
npm ci
npm run dev
```

The dev server proxies `/api` to `http://127.0.0.1:3000` by default. Set `VITE_API_PROXY_TARGET` to use a different local API.

## Vercel deployment

- Import this repository as a separate Vercel project.
- Set **Root Directory** to `reader-app`.
- Use **Build Command** `npm run build` and **Output Directory** `dist`.
- The included `vercel.json` forwards `/api` to the Render API and serves the reader app for deep links.
- Do not add database or AI credentials to this frontend project.

The reader starts at `/reader/`. Its installable PWA manifest and service worker are included in `public/`.
