# Vihar Hub · Admin companion

A small browser console for the existing Vihar Hub API. It signs in with the same
mobile number and password as the mobile app, lists Vihars from `GET /state`, and
lets a Super Admin delete one through `POST /vihars/delete` with `{ viharId }`.

The session token is kept in React state only. There is no local storage, so a
reload or a closed tab signs you out.

## Commands

```sh
npm install
npm run dev        # http://localhost:5174, proxies /api to the hosted API
npm test           # Vitest: client contract, list helpers, Worker proxy
npm run build      # type-check + production assets in dist/
npm run worker:check  # bundle the Worker with Wrangler (no deployment)
```

Point the dev proxy at the local pilot API when needed:

```sh
VRHUB_API=http://127.0.0.1:8097 npm run dev
```

## How it fits together

- `src/` — React 19 + Vite + TypeScript + Tailwind + TanStack Query + Zod.
  `src/api/client.ts` is the only place that talks to `/api`.
- `worker/index.ts` — Hono Worker. It proxies `/api/*` to `API_ORIGIN` (default:
  the hosted Vihar Hub API) and serves the built SPA through the `ASSETS` binding.
- `wrangler.jsonc` — static assets config. `npm run worker:dev` runs the Worker
  locally; this change does not deploy it.

Deletion requires a Super Admin account. The API enforces that rule; the UI
disables the action for other roles. The confirmation dialog requires typing
`DELETE` before the request is sent.
