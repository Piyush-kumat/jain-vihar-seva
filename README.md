# 🙏 Jain Vihar Seva — All India Platform

**Founder:** Piyush Kumat, Shrirampur
**Vision:** *From Shrirampur to the entire Jain community across India — one platform for Vihar Seva.*

One common platform where Vihar Sevaks, Sanghs, coordinators and Jain communities across India can connect and coordinate Vihar Seva: updates • routes • registration • messages • seva history.

The Expo SDK 58 app runs in two modes. Without `EXPO_PUBLIC_API_URL` it opens the local pilot as a demo Super Admin. With the URL configured it opens a read-only feed from a Cloudflare Worker backed by D1.

## Cloudflare D1

Use a recent Node release supported by the pinned Cloudflare CLI. Run these commands from `backend/` to install dependencies, run the SQLite integration tests and build the Worker.

```sh
npm ci
npm test
npx cf build
```

The APAC database `jain-vihar-seva` is already provisioned. The account and D1 UUID are pinned in `cloudflare.config.ts`. Check `npx cf auth whoami` before applying future migrations.

```sh
npx cf d1 migrations apply 5948b054-6884-44ed-a9fe-e81b45b03f31 --dir migrations
```

The Worker uses the `DB` binding. Deploy with `npx cf deploy` when ready to make the feed public. Verify `GET /api/public` on the Worker origin. An empty database returns `{"vihars":[],"notifications":[]}`. Only approved Vihars and notifications marked `is_public = 1` appear. Exact route segments, phone numbers and attendance stay private.

Set `EXPO_PUBLIC_API_URL=https://your-worker-host` in the app root's local `.env`, then restart Expo or rebuild. The URL is public. Keep all credentials out of the bundle. The demo has no access to remote writes. Registration, attendance and admin actions require server-side identity and role checks before they can go live.

> **Run on phone:** `npx expo start` → scan QR with **Expo Go for SDK 58** (current Play Store version). Same Wi-Fi required for LAN mode.

---

## ▶️ Run the app (first time on your Lenovo laptop)

You need **Node.js LTS** installed once. Everything else is in this folder.

1. Install Node.js LTS from https://nodejs.org (or run: `winget install OpenJS.NodeJS.LTS`)
2. Open this folder `jain-vihar-seva` in **VS Code**
3. Open the VS Code terminal and run:

```powershell
npm install
npx expo start
```

4. Scan the QR code with the **Expo Go** app on your Android phone — the app opens instantly, no Play Store needed.
5. Press `a` in the terminal to open in an Android emulator (if Android Studio is installed), or `w` for web preview.

### Demo mode

The pilot opens directly as the demo administrator. Local changes do not sync to D1. Leave the API URL unset to explore the pilot screens.

## Pilot features

- [x] Beautiful splash screen + app identity (॥ विहार सेवा ॥)
- [ ] Verified mobile login and remote Sevak registration
- [x] Home dashboard — latest updates, active Vihar, upcoming seva, all 12 module shortcuts
- [x] Create & publish Vihar updates (coordinator-only, admin approval workflow)
- [x] Search or pin Indian route locations on OpenStreetMap; get an estimated walking distance and open approved routes in Google Maps
- [x] Vihar details & distance records (route segments, day-wise km, cumulative total)
- [x] Sevak registration (unique per Sevak + Vihar, duplicate-proof)
- [x] Admin approval system (Vihars + Sevaks, role-based access, audit log)
- [x] Notifications — in-app announcements now, push delivery planned

**Also included from Phase 2:** Digital Sevak ID with QR verification, daily verified attendance, Seva History, Top 3 recognition with transparent scoring, Gallery, Sadhu-Sadhviji approved profiles, Sangh list.

## 🧭 The 12 modules

| # | Module | Where in the app |
|---|---|---|
| 1 | Home | Home tab |
| 2 | Vihar Management | Vihar tab → Create Vihar |
| 3 | Vihar Route | Vihar Detail → Authorized Route & Distance |
| 4 | Sadhu-Sadhviji | Home → Sadhu-Sadhviji (approved profiles + Sanghs) |
| 5 | Sevak Registration | Home → Sevaks (directory) |
| 6 | Digital ID | My ID tab (QR card) |
| 7 | Attendance | Home → Attendance |
| 8 | Notifications | Bell icon / Home → Notifications |
| 9 | Seva History | Profile → My Seva History |
| 10 | Top 3 Sevaks | Top 3 tab (podium + leaderboard) |
| 11 | Gallery | Home → Gallery |
| 12 | Admin Panel | Home → Admin Panel (admins only) |

## 👥 User roles & permissions (enforced in the app)

| Role | Permissions |
|---|---|
| Super Admin | Full management, approvals |
| State Admin | State-level management, approvals |
| City Coordinator | City Vihars, approvals, announcements |
| Sangh Coordinator | Submit Sangh/Vihar details (pending approval) |
| Vihar Sevak | Register, check in, view updates, Digital ID |
| General User | View publicly approved updates |

**Business rules implemented:** only authorized coordinators create Vihar updates → admin verifies before publishing • only verified attendance counts • one registration per Sevak per Vihar • one check-in per day • Top 3 from transparent points (verified day = 10, punctuality +2, consistency = total days) • unique Sevak IDs with QR • private numbers hidden publicly • exact routes restricted to registered Sevaks • audit log of admin actions.

## 📁 Project structure

```
jain-vihar-seva/
├── App.js                  # Entry: splash → auth → main app + bottom tabs
├── app.json                # Expo config (name, package id, splash colour)
├── package.json
└── src/
    ├── theme.js            # Colours (maroon/saffron/cream), roles, scoring
    ├── data/seed.js        # Shrirampur pilot seed data (Firestore-shaped)
    ├── store/AppContext.js # App state, actions, AsyncStorage persistence
    ├── services/publicFeed.js # Read-only Worker client
    ├── components/ui.js    # Buttons, badges, cards, fields
    └── screens/
        ├── PublicFeedScreen.js     # Live feed
        ├── HomeScreen.js           # Dashboard + 12 modules
        ├── ViharScreens.js         # List, Detail/Route, Create
        ├── SevaScreens.js          # Digital ID (QR), Attendance,
        │                           # Notifications, Saints, Sevaks
        ├── RecognitionScreens.js   # Top 3, Seva History, Gallery
        └── AdminProfileScreens.js  # Admin Panel, Profile
```

## 🗓️ Roadmap

1. **Now:** Test MVP 1.0 with real Shrirampur Vihar Sevaks & coordinators; collect feedback.
2. **Phase 2:** Verified phone login, authorized D1 writes, push notifications, photo uploads.
3. **Phase 3:** Embedded Google Maps (requires restricted Google Maps Platform API keys and a billing-enabled Cloud project), certificates (PDF), monthly/annual recognition automation.
4. **Phase 4:** Expand city-by-city across Maharashtra → All India, with State Admins per state.

---

*॥ विहार सेवा ॥ — Connecting Jain Vihar Sevaks Across India • One Common Platform* 🙏 जय जिनेंद्र!

### Map notes

The pilot uses OpenStreetMap tiles and Photon place search, with a public OpenStreetMap walking-routing service for distance estimates. These public endpoints are best-effort, not a production SLA; coordinators can enter or correct the distance manually. Map tiles and place-search results are attributed to OpenStreetMap. Approved routes can open in Google Maps without embedding the Google Maps SDK. An embedded Google map and Places search need restricted platform API keys and billing configuration.
