# 🙏 VRHub — All India Platform

**Founder:** Piyush Kumat, Shrirampur
**Vision:** *From Shrirampur to the entire Jain community across India — one platform for Vihar Seva.*

One common platform where Vihar Sevaks, Sanghs, coordinators and Jain communities across India can connect and coordinate Vihar Seva: updates • routes • registration • messages • seva history.

## Shared pilot

VRHub uses Expo SDK 58 and a local Node API. Use Node 22.13 or newer. Start one API process for all pilot clients. In a terminal in this repository run

```sh
npm ci
npm run api
```

For an Android emulator connected over ADB, run the following in another terminal. Use the correct serial if more than one device is connected.

```sh
adb -s emulator-5554 reverse tcp:8097 tcp:8097
npm start
```

The app defaults to the forwarded API at `http://127.0.0.1:8097`. The API listens only on loopback. For separate physical devices use a trusted HTTPS endpoint pointing to the same service and set `EXPO_PUBLIC_VRHUB_API` to its base URL without a trailing slash before starting Expo. No public endpoint is provisioned.

### Accounts and permissions

- First startup creates a local pilot database in `~/.vrhub/pilot.json` and the initial admin mobile number and PIN in `~/.vrhub/admin.txt`. Keep both private. Set `VRHUB_DATA` to use a separate directory for another pilot. The previous phone-only demo store is left untouched and is not imported.
- Sign in as admin and open **Profile → Admin panel → Add Vihar**. Enter the name, Sangh, dates, assembly details, destinations, distances and notes. Publishing opens registration immediately. The Vihars list shows registrations and distinct participants who checked in.
- **Admin panel → People** shows member profiles, last sign-in date, Vihars joined and check-ins. There is no sample data: the only seeded account is the admin, and every member appears after creating their own account.
- **Create a user account** always creates a Sevak. Members can register once per Vihar and check in once per day during the event. Member lists show names and cities. Contact numbers and last sign-in dates are restricted to the account owner and admins.
- The app refreshes every five seconds in the foreground and on return. Sessions last 30 days unless signed out. The app stores the session token in Expo SecureStore. Schedules use India time.
- The interface is available in English, Hindi (हिन्दी) and Marathi (मराठी). Pick a language on the sign-in screen or in **Profile** (admins: **Admin → Admin account**); the choice is saved on the device and applies immediately, including dates. All strings live in `src/i18n.js`.
- Run `npm test` to exercise account separation, publishing, registration and persistence with temporary data.

This is a single-process pilot starting with no Vihars or member records beyond the admin account. Mobile numbers are self-reported. Production use needs verified account enrollment, recovery, backups and a hosted HTTPS service.

## ✅ Participant features

- [x] Beautiful splash screen + app identity (VRHub)
- [x] Mobile number and PIN sign-in
- [x] Home dashboard — active Vihar and upcoming seva
- [x] Vihar details & distance records (route segments, day-wise km, cumulative total)
- [x] Sevak registration (unique per Sevak + Vihar, duplicate-proof)
- [x] Notifications — in-app announcements now, Firebase push in Phase 2

**Also included from Phase 2:** Daily verified attendance, Seva History, Top 3 recognition by verified attendance days, Sadhu-Sadhviji approved profiles, Sangh list.

## 🧭 App navigation

| # | Module | Where in the app |
|---|---|---|
| 1 | Home | Home tab |
| 2 | Published routes | Vihar tab |
| 3 | Vihar Route | Vihar details → Route by day |
| 4 | Sadhu-Sadhviji | Profile → Sadhu-Sadhviji (approved profiles + Sanghs) |
| 5 | Sevak Registration | Vihar details → Register for this Vihar |
| 6 | Attendance | Profile → Attendance |
| 7 | Notifications | Home → Alerts or Profile → Notifications |
| 8 | Seva History | Profile → My Seva History |
| 9 | Top 3 Sevaks | Top 3 tab → This Month or This Year |

## 🗓️ Roadmap

1. **Now:** Test the shared pilot with the admin account and newly created member accounts.
2. **Phase 2:** Firebase phone login, live Firestore data, push notifications.
3. **Phase 3:** Google Maps route display, certificates (PDF), monthly/annual recognition automation.
4. **Phase 4:** Expand city-by-city across Maharashtra → All India, with State Admins per state.

---

*VRHub — Connecting Jain Vihar Sevaks Across India • One Common Platform* 🙏 जय जिनेंद्र!
