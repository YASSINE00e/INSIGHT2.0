# Step 3: Expo client app

The [README](../README.md) starts Firebase and FastAPI first, then Expo. Expo SDK
58 supports the browser preview, Expo Go, and native development builds. The app accepts
only users with the trusted `client` role. Demo sign-in uses the Firebase Auth
emulator; do not reuse those fixture credentials in a real Firebase project.

## Test on a phone with Expo Go

Install Expo Go with SDK 58 support and connect the phone and dev machine to
the same Wi-Fi. The phone needs access to FastAPI, Firebase Auth and Firestore
on the dev machine; its `127.0.0.1` refers to the phone itself. With the demo
services running, make those demo endpoints reachable on your local network
and use the dev machine's LAN IP in `mobile/.env` for `EXPO_PUBLIC_API_URL`,
`EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_URL`, and `EXPO_PUBLIC_FIRESTORE_EMULATOR_HOST`.
Keep the project ID and endpoint ports matched to the running demo.

From `mobile/`, run `npm start -- --lan` and scan the QR code with Expo Go
on Android or the Camera app on iOS. Allow local network access if prompted.
Expo Go uses links starting with `exp://`. If you see `exp+insight-client://`,
the server is targeting the installed Flowy development build. Restart it with
`npm start`; use `npm run start:dev` when you want the development build instead.
Use **Continue as Lina Ben Salem** to test capturing or uploading a receipt and
sending an encrypted entry. In-app notifications work in Expo Go.
Automatic Android SMS capture and OS push require the Flowy development build.

## Present the SMS simulation

`npm run demo` enables the simulator. To enable it on a manual Expo Go launch
against the demo services, run this from `mobile/`:

```sh
EXPO_PUBLIC_SMS_SIMULATION=1 npm start -- --lan
```

Open **Inbox → Presentation tools → SMS simulation**. Choose one of the three
sample bank alerts in TND, USD, or EUR, or paste a test message. Press
**Parse SMS** to animate a simulated incoming notification with the same text,
then **Open for review**. This screen is only available when the flag is enabled
on a demo project.

## Walk through the screens

1. **Sign in** as `client@insight.test` using `insight-local-demo`, or select
   **Continue as Lina Ben Salem**. The accountant account is redirected to a sign-in
   message explaining that it belongs in the accountant web app.
2. **Upload:** take a photo, select an image from the gallery, or browse for a
   PDF or image. Press **Process receipt** and review the OCR warnings. On a
   desktop browser the camera picker depends on browser and hardware support;
   use the file picker to demo document processing there.
3. **Inbox and validation:** open an entry to inspect the fields. Confidence
   under 78% is highlighted. You can save an incomplete draft, confirm a
   complete entry and send it securely, or reject it. If sending fails, the
   confirmed draft stays private until you retry delivery.
4. **Feedback and summaries:** open an accountant's correction and confirm your
   change and send a new revision, or read a published summary and mark it as
   read. For an optional UI-only fixture, run in `backend/` with emulators on:

   ```sh
   uv run --locked python -m app.seed --mobile-fixtures
   ```

   This adds one flagged transaction and one published summary without replacing
   existing edits. For the connected workflow and device-notification setup,
   see [secure handoff](secure-handoff.md).

## Android automatic SMS capture

The Android development build includes a local Expo module. It requests
`RECEIVE_SMS` only after you opt in, matches exact sender names or numbers and
payment/refund wording, and filters out authentication codes. It does not read
SMS history. It keeps up to 25 authorized alerts in the app's private local
queue and sends them to the parser while the client is signed in and the app is
in the foreground. Disabling capture or signing out clears the queue. The
presentation simulator also works in Expo Go, on iOS, and in the browser.

With the Android SDK set up, start an emulator or connect a device over USB.
You can keep the default `127.0.0.1` addresses by forwarding the ports. Run from
`mobile/`:

```sh
adb reverse tcp:8000 tcp:8000
adb reverse tcp:9099 tcp:9099
adb reverse tcp:8080 tcp:8080
npm run android
```

On an Android emulator, open **Inbox → Bank alert settings**, enter `+21612345678` and
grant SMS permission. Simulate an incoming SMS with:

```sh
adb emu sms send +21612345678 'Demo Bank: Payment of EUR 18.40 at City Taxi on 2026-11-09 at 7:06 PM.'
```

For the iOS simulator on macOS, run `npm run ios`. On a
physical device without USB forwarding, set the public emulator/API URLs in
`mobile/.env` to the dev machine's LAN IP and bind the emulator ports and API to
the trusted test network. With a real Firebase project, the app skips emulator
connections and requires an HTTPS API URL. Google Play limits distribution of
apps using SMS permissions; use the development build for this demo.

For a quick build check from `mobile/`:

```sh
npm run typecheck
npm run export:all
```
