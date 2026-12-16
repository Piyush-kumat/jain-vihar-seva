# Vihar Hub - Android Build

## 📦 Release Build Complete

**Build Date:** December 16, 2026  
**Version:** 1.0.0  
**Package:** com.piyushkumat.jainviharseva

## 📱 Installation Files

### APK (Direct Install)
- **File:** `vihar-hub.apk`
- **Size:** 75 MB
- **Format:** Universal APK (works on all Android devices)
- **SHA256:** `190616549f8699bc51f154ebb1bfef3f55026b0f260690b5516e8d65e82e25ff`

### AAB Bundle (Play Store)
- **File:** `android/app/build/outputs/bundle/release/app-release.aab`
- **Size:** 51 MB (32% smaller than APK)
- **Format:** Android App Bundle (requires Google Play Console)

## 🚀 Installation Instructions

### Direct Install (APK)
1. Transfer `vihar-hub.apk` to your Android device
2. Enable "Install from Unknown Sources" in Settings
3. Tap the APK file and install
4. Open "Vihar Hub" app

### Via ADB
```bash
adb install jain-vihar-seva/vihar-hub.apk
```

## ✨ App Features

✅ **Connected to Cloudflare D1 Database**  
✅ **Authentication with Phone & Password**  
✅ **Custom Logo & Splash Screen**  
✅ **Vihar Creation with Map & Place Search**  
✅ **Meeting Time Selector** (Morning/Afternoon/Evening)  
✅ **Walking Route with Distance Estimate**  
✅ **Multi-language Support** (English, Hindi, Marathi)  
✅ **Custom Typography** (Plus Jakarta Sans, Manrope, Mukta)  
✅ **Admin Dashboard** (Piyush Kumat pre-configured)  
✅ **Attendance Tracking & Rankings**

## 🔐 Admin Account

- **Name:** Piyush Kumat
- **Phone:** 9112180050
- **Role:** Super Admin (pre-approved in Cloudflare D1)

## 🌐 Backend

- **Database:** Cloudflare D1
- **API:** `https://vihar-hub-api.vihar-hub.workers.dev`
- **Health Check:** `https://vihar-hub-api.vihar-hub.workers.dev/health`

## 📊 Build Optimization

- ✅ ProGuard minification enabled
- ✅ Resource shrinking enabled
- ✅ R8 full mode optimization
- ✅ Compressed native libraries
- ✅ Optimized PNG assets

## 🎨 Design

- **Primary Color:** Orange (#FF6B35)
- **Background:** Cream (#FFF8F0)
- **Text:** Charcoal (#2C2C2C)
- **Fonts:** 
  - Headings: Plus Jakarta Sans Bold
  - Body: Manrope
  - Indian Languages: Mukta

## 📝 Notes

- APK is signed with debug keystore (suitable for testing)
- For production release, generate a proper release keystore
- The app requires Android 5.0 (API 21) or higher
- Internet connection required for backend features
