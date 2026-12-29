# Vihar Hub · Jain Vihar Seva

Vihar Hub helps the Shrirampur Sangh publish Vihar routes, register participants and record daily check-ins. The pilot supports English, Hindi and Marathi.

## Cloudflare service

Expo defaults to https://vihar-hub-api.vihar-hub.workers.dev. Run `npm ci` and `npx expo start --go --lan`. The Worker uses the existing jain-vihar-seva D1 database. GET /health reads its revision row. Cloudflare credentials stay outside the mobile app.

In backend, run `npm ci`, `npm test` and `npm run build`. Review migrations with `npx cf d1 migrations list 5948b054-6884-44ed-a9fe-e81b45b03f31 --dir migrations`. Deploy using the authorized account with `npx cf deploy --profile vihar-hub`.

### Accounts and permissions

- Create an account with an Indian mobile number and a 6–128 character password. Mobile numbers are self-reported. New accounts are members. No operator or pilot credentials are copied. An authorized Cloudflare administrator assigns the initial operator role after confirming the intended account ID.
- Sign in as admin and open **Add** in the admin tab bar. Enter the name, Sangh, dates, assembly details, destinations, distances and notes. Publishing opens registration immediately. The Vihars list shows registrations and distinct participants who checked in.
- **People** shows member profiles, last sign-in date, Vihars joined and check-ins. Members appear after creating their own account.
- **Create a user account** always creates a Sevak. Members can register once per Vihar and check in once per day during the event. Member lists show names and cities. Contact numbers and last sign-in dates are restricted to the account owner and admins.
- The app refreshes every five seconds in the foreground while connected, with longer retry intervals during outages and on return. Sessions last 30 days unless signed out. The app stores the session token in Expo SecureStore. Schedules use India time.
- The interface is available in English, Hindi (हिन्दी) and Marathi (मराठी). Pick a language on the sign-in screen or in **Profile** (admins: **Admin → Admin account**); the choice is saved on the device and applies immediately, including dates. All strings live in `src/i18n.js`.
- Run `npm test` to exercise account separation, publishing, registration and persistence with temporary data.

Walking distances are estimates from the FOSSGIS public pedestrian routing service. Photon receives place searches. FOSSGIS receives coordinates for route previews. The map loads OpenStreetMap tiles. Keep usage light and provide a dedicated routing service before scaling.

## Admin and participant workflows

Admins land on Dashboard. Use Add to review the route and publish. Publishers register separately if they are walking. In the roster, select a date to mark or undo attendance, including after completion. History retains registrations and daily check-ins. Each Vihar with verified attendance counts once on the profile. Open Vihars to manage the roster or People to review a member’s activity.

Members open Vihar to register, then check in during the event. Profile contains attendance, history and notifications. Admins open **Vihars → Manage Vihar** to edit details and mark registered participants present during an active Vihar. Undo removes today’s attendance. Only a Super Admin can delete a Vihar, including its roster and attendance.

Top 3 counts distinct days confirmed by admins in the selected month or year. Ties share rank and skip the next position. Self check-ins await confirmation. Admins add approved profiles from **Admin → Community → Sadhu-Sadhviji**.

Distances are read from the walking map, not typed: pick both places for a day and the kilometres fill in and total at the bottom of the step. If the map service cannot answer, that day falls back to a typed distance so publishing is never blocked.

After the event, **Vihars → Manage Vihar** has two sharing tools:

- **Group photo** — add one photo from the phone's gallery; it is downscaled before upload and stored with the Vihar, and every registered member can open the Vihar and save the same photo from their own phone.
- **Share poster** — builds a 1080×1350 commemorative Vihar card in three styles (Sunrise, Royal, Classic) with route, distance, attendance stats, sevak roster and optional group photo, ready to download or share to WhatsApp or Instagram.

Photos are served by the API behind the session check, never from a public URL, and are stored in D1 because R2 is not enabled on the account. A photo must fit in one D1 row (the app downscales to roughly 1280 px before upload).

See [Better Auth rollout](backend/AUTH.md) before deploying the API. The separate [web console](web/README.md) supports listing and deleting Vihars.

## Local pilot recovery

For isolated development, run `npm run api` and set `EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8097` in the simulator environment. This optional JSON pilot has separate accounts and does not sync with Cloudflare. The following commands apply only to that pilot.

Run one API process per data directory on a local disk. The launcher holds an exclusive SQLite lock for that directory. Records still live in JSON. Before startup repairs, the API saves a private copy beside the database. Keep copies outside the repository and limit access because they contain account and session data.

```sh
node server/backup.mjs backup "$HOME/.vrhub/pilot.json" "$HOME/vrhub-backups/pilot-$(date +%s).json"
node server/backup.mjs validate "$BACKUP_FILE"
node server/backup.mjs restore "$BACKUP_FILE" "$NEW_DIRECTORY/pilot.json"
```

Set BACKUP_FILE to a saved copy and NEW_DIRECTORY to a fresh directory. Stop the original API before switching to the restored data with VRHUB_DATA. Keep the initial admin login separate. Restoring a snapshot also restores its session state.

## Release checks

Run `npm test`, `npx expo install --check` and `npx expo-doctor`. The checks workflow also exports both mobile bundles. Run `VRHUB_RELEASE=1 npx expo config --type public` with the intended EXPO_PUBLIC_VRHUB_API. The production build refuses a missing or local origin. This check validates configuration only.

Before public rollout, test recovery, monitoring, traffic limits and signed devices. Mobile ownership and automated password recovery are not verified by this version.

## Local development against the Worker

`backend/dev-server.mjs` runs the real Worker code and migrations over plain Node HTTP with a throwaway SQLite file (`/tmp/vihar-hub-dev.db`), so you can test admin flows without touching the deployed database:

```sh
cd backend && npm run dev:api          # http://127.0.0.1:8099
adb reverse tcp:8099 tcp:8099
EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8099 npx expo start
```

Sign up in the app, then promote that account with the `UPDATE users SET role='super_admin'` one-liner the server prints on startup.

If the emulator or CI machine cannot reach the public map services, `backend/dev-map-stub.mjs` answers in the Photon and OSRM shapes on port 8098 and the app accepts two optional overrides:

```sh
cd backend && npm run dev:map
adb reverse tcp:8098 tcp:8098
EXPO_PUBLIC_PHOTON_API=http://127.0.0.1:8098/api/ \
EXPO_PUBLIC_ROUTING_API=http://127.0.0.1:8098/routed-foot/route/v1/driving/ \
EXPO_PUBLIC_VRHUB_API=http://127.0.0.1:8099 npx expo start
```

Both variables are inert unless set; store builds use the public services and the deployed API.
