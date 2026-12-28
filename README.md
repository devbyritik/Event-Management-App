# HeckFest – Event Management App

HeckFest is a mobile app for running college and organisation events from start to finish. Organisers create and approve events. Participants register, form teams, get a QR entry ticket, and receive certificates. Everyone can chat in the app.

It is built with **Expo (React Native)** and **Firebase**, and it targets **Android**.

---

## Features

**Events**
- Create events with a poster, date and time, venue (map pin) and registration settings
- Approval flow: organisation events are approved by that organisation's admin
- Featured events, event search and filters
- Event Co-ordinators: add co-ordinators and teachers to an event's crew

**Participants**
- Register for events individually or as a team (create and join teams)
- QR entry tickets, plus a camera scanner for organisers at the gate
- Participant lists, exportable to a sheet
- Results and a leaderboard

**ID cards and certificates**
- ID cards with 6 designs (3 vertical, 3 horizontal) and 8 colour themes per event
- The organisation's logo, the person's photo and a QR code are printed on each card
- Export print-ready A4 PDFs of all cards
- Upload a certificate (PNG / JPG): the app reads it on the phone with Google ML Kit and fills in the name, team, position and date by itself
- One design for all, or separate ones for winners, participants and co-ordinators; everyone sees theirs under *My Certificates*
- Reading certificates needs a development or release build (`npm run dev`), not Expo Go

**Organisations**
- Organisations with departments and an uploadable logo
- Users can join an organisation

**Messages**
- One-to-one chat with ticks: sent (single tick), delivered (double tick), and *Seen 2m ago / Seen yesterday / …*
- Reply, copy, edit (within 5 minutes), delete for me, and unsend
- Pin, mute, mark as unread, and delete whole chats

**Other**
- Announcements and push notifications
- Profile photos, account settings, and email verification

### Roles

| Role | What they can do |
|---|---|
| **Super Admin** | Manages the whole platform: all organisations, users and events |
| **Organisation Manager** | Manages their own organisation, its departments and logo, and approves its events |
| **Department Lead** | Creates and manages events |
| **Normal User** | Browses and registers for events, joins teams, chats |

---

## Tech stack

| Area | Used |
|---|---|
| App | Expo SDK 58, React Native 0.88, React 19, Expo Router (file-based routing), React Compiler |
| Backend | Firebase Authentication, Cloud Firestore, Firebase Storage |
| PDFs | `expo-print` (ID cards, certificates), `react-native-qrcode-svg` |
| Device | `expo-camera` (QR scanning), `expo-location` + Leaflet maps, `expo-image-picker`, `expo-notifications` |
| Build and deploy | EAS Build, EAS Update, EAS Workflows |

---

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) (LTS) and npm
- A [Firebase](https://console.firebase.google.com/) project with **Authentication** (Email/Password), **Cloud Firestore** and **Storage** turned on
- The **Expo Go** app on an Android phone, or an Android emulator

### 1. Clone and install

```bash
git clone https://github.com/devbyritik/Event-Management-App.git
cd Event-Management-App
npm install
```

### 2. Add your Firebase config

Copy the example file and fill in the values from **Firebase console → Project settings → Your apps → Web app**:

```bash
cp .env.example .env
```

```env
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID=
```

`.env` is git-ignored, so never commit it.

### 3. Set up the security rules

The Firestore and Storage security rules (`firestore.rules`, `storage.rules`) are **not** included in this repository. Write rules for your own Firebase project, paste them into **Firestore → Rules** and **Storage → Rules** in the Firebase console, and click **Publish**. Without them, reads and writes will fail.

### 4. Run the app

```bash
npm start          # start the dev server
npm run android    # open on an Android emulator or connected device
npm run tunnel     # use this if your phone and computer are on different networks
```

Scan the QR code shown in the terminal with **Expo Go**.

> The first account you create is a normal **User**. To get a **System Admin**, open the user's document in the `users` collection in the Firebase console and set `role` to `sysadmin`.

---

## Contributing

1. Fork the repo and create a branch: `git checkout -b feature/my-change`
2. Make your changes and run `npm run lint`
3. Commit and open a pull request

---

## Author

**Ritik Kamwal** – [@devbyritik](https://github.com/devbyritik)
