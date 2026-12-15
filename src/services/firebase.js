// Firebase integration point (Phase 2).
//
// MVP 1.0 runs fully offline in Demo Mode (local state + AsyncStorage) so the
// Shrirampur pilot can be tested without any backend account.
//
// To go live with Firebase:
//  1. Create a project at https://console.firebase.google.com
//  2. Enable Authentication (Phone), Cloud Firestore, Storage, Cloud Messaging
//  3. Register this app (Android package: com.piyushkumat.jainviharseva)
//  4. Paste your config below and set isFirebaseConfigured = true
//  5. Install:  npx expo install firebase
//  6. Replace the local store (src/store/AppContext.js) calls with Firestore
//     queries on the collections listed in README.md. Keep approval / role /
//     Top-3 scoring in Cloud Functions - never trust the phone for those.

export const firebaseConfig = {
  apiKey: 'YOUR_API_KEY',
  authDomain: 'YOUR_PROJECT.firebaseapp.com',
  projectId: 'YOUR_PROJECT_ID',
  storageBucket: 'YOUR_PROJECT.appspot.com',
  messagingSenderId: 'YOUR_SENDER_ID',
  appId: 'YOUR_APP_ID',
};

export const isFirebaseConfigured =
  firebaseConfig.apiKey !== 'YOUR_API_KEY' && firebaseConfig.projectId !== 'YOUR_PROJECT_ID';

export const FIREBASE_COLLECTIONS = [
  'users', 'sanghs', 'saints', 'vihars', 'routes', 'seva_events',
  'registrations', 'attendance', 'announcements', 'notifications',
  'seva_records', 'recognitions', 'gallery', 'id_cards',
];
