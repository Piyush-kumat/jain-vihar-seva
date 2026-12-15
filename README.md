# 🙏 Jain Vihar Seva — All India Platform

**Founder:** Piyush Kumat, Shrirampur
**Vision:** *From Shrirampur to the entire Jain community across India — one platform for Vihar Seva.*

One common platform where Vihar Sevaks, Sanghs, coordinators and Jain communities across India can connect and coordinate Vihar Seva: updates • routes • registration • messages • seva history.

> **Stack:** React Native with **Expo SDK 58** (the Flutter roadmap converted to Expo, as requested) + Firebase-ready architecture. MVP 1.0 runs in offline **Demo Mode** so the Shrirampur pilot can be tested instantly — connect Firebase in Phase 2 (see below).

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

### Demo login (no setup needed)

| Screen action | Value |
| --- | --- |
| OTP (demo) | `1234` |
| Super Admin — Piyush Kumat | `9876543210` (or tap the demo account row) |
| City Coordinator — Shrirampur | `9000000002` |
| Vihar Sevak — Aarav Jain | `9000000003` |

Or tap **Register as Sevak**, fill name/city/role → Send OTP → enter `1234` → you get a Digital Sevak ID instantly.

> Try the full flow: login as **Coordinator** → Create Vihar (goes to *Pending Approval*) → logout → login as **Super Admin** → Admin Panel → **Approve** → login as **Sevak** → Vihar → Register → Attendance → Check In (+12 pts) → Top 3 leaderboard updates live.

---

## ✅ MVP 1.0 checklist (all 8 done)

- [x] Beautiful splash screen + app identity (॥ विहार सेवा ॥)
- [x] Mobile login + Sevak registration (OTP flow; demo OTP, Firebase Phone Auth ready)
- [x] Home dashboard — latest updates, active Vihar, upcoming seva, all 12 module shortcuts
- [x] Create & publish Vihar updates (coordinator-only, admin approval workflow)
- [x] Vihar details & distance records (route segments, day-wise km, cumulative total)
- [x] Sevak registration (unique per Sevak + Vihar, duplicate-proof)
- [x] Admin approval system (Vihars + Sevaks, role-based access, audit log)
- [x] Notifications — in-app announcements now, Firebase push in Phase 2

**Also included from Phase 2:** Digital Sevak ID with QR verification, daily verified attendance, Seva History, Top 3 recognition with transparent scoring, Gallery, Sadhu-Sadhviji approved profiles, Sangh list.

## 🧭 The 12 modules

| # | Module | Where in the app |
|---|---|---|
| 1 | Home | Home tab |
| 2 | Vihar Management | Vihar tab → Create Vihar |
| 3 | Vihar Route | Vihar Detail → Authorized Route & Distance |
| 4 | Sadhu-Sadhviji | Home → Sadhu-Sadhviji (approved profiles + Sanghs) |
| 5 | Sevak Registration | Login → Register as Sevak; Home → Sevaks |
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
    ├── services/firebase.js# Firebase config point (Phase 2)
    ├── components/ui.js    # Buttons, badges, cards, fields
    └── screens/
        ├── SplashScreen.js
        ├── AuthScreen.js           # Login/OTP + Registration
        ├── HomeScreen.js           # Dashboard + 12 modules
        ├── ViharScreens.js         # List, Detail/Route, Create
        ├── SevaScreens.js          # Digital ID (QR), Attendance,
        │                           # Notifications, Saints, Sevaks
        ├── RecognitionScreens.js   # Top 3, Seva History, Gallery
        └── AdminProfileScreens.js  # Admin Panel, Profile
```

Data survives app restarts (AsyncStorage). **Profile → Reset demo data** restores the pilot seed — ≥ use it before every official pilot demo.

## 🔥 Phase 2 — Go live with Firebase (next step)

The app is already shaped for Firestore. When ready:

1. Create a project at https://console.firebase.google.com
2. Enable **Authentication (Phone)**, **Cloud Firestore**, **Storage**, **Cloud Messaging**
3. Register the Android app with package `com.piyushkumat.jainviharseva`
4. Paste your config into `src/services/firebase.js` (`firebaseConfig`)
5. Run `npx expo install firebase`, then swap the local store calls for Firestore queries on these collections:

`users` • `sanghs` • `saints` • `vihars` • `routes` • `seva_events` • `registrations` • `attendance` • `announcements` • `notifications` • `seva_records` • `recognitions` • `gallery` • `id_cards`

6. Move **approvals, role changes and Top-3 calculation into Cloud Functions** — never trust the phone for sensitive actions. Add Firestore security rules per role.
7. Build release: `npx eas build --platform android` (Expo Application Services), then Play Store. iOS build requires a Mac/Xcode or EAS cloud build.

## 🗓️ Roadmap

1. **Now:** Test MVP 1.0 with real Shrirampur Vihar Sevaks & coordinators; collect feedback.
2. **Phase 2:** Firebase phone login, live Firestore data, push notifications, photo uploads.
3. **Phase 3:** Google Maps route display, certificates (PDF), monthly/annual recognition automation.
4. **Phase 4:** Expand city-by-city across Maharashtra → All India, with State Admins per state.

---

*॥ विहार सेवा ॥ — Connecting Jain Vihar Sevaks Across India • One Common Platform* 🙏 जय जिनेंद्र!
