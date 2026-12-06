# Step 5: Encrypted handoff and notifications

Start the emulators, API, Expo preview, and accountant app using the
[README](../README.md). Use the ordinary `app.seed` command to start with an
empty review queue. No LLM or OS push credentials are needed for this walkthrough.

1. In the desktop demo, use **SMS sender** to send an alert to the client app,
   or upload a receipt from the client app. Review the draft on the client and
   select **Confirm and send securely**. If sending fails, the private draft stays
   confirmed and offers **Retry secure delivery**.
2. On the accountant web app, open **Lina Ben Salem → Review queue**. The browser
   decrypts the submission. Inspect it and use **View original source** to read
   a bank SMS, preview a receipt image, or download the original PDF. Choose **Request correction**, add a
   reason and a comment, and send the request.
3. Back on the client, open **Notifications → Open correction**. Fix the entry
   and choose **Confirm correction and send**. The accountant sees revision 2.
   Approve that revision and open **Insights** to see the approved figures.
4. Open **Summary editor**, draft or write a summary, edit it, and send it. On
   the client, use **Notifications → Open summary** and mark the report as read.

## What is encrypted

The API lazily creates a random AES-256 key for an active client–accountant link
when the client first sends a confirmed draft. The database stores the key wrapped
with the separate `LINK_KEY_WRAPPING_KEY` secret using AES-GCM. The broker checks
the active link and key's designated accountant whenever it returns key material,
and key responses are marked `no-store`. Reassigning a link generates a new key
for new submissions. Revocation cannot erase data or keys already downloaded.

Expo encrypts the reviewed fields with a fresh 12-byte nonce and a 16-byte AES-GCM
tag. The nonce and the ciphertext with the appended tag are standard base64.
Authenticated data is the UTF-8 encoding of the JSON array
`["insight.submission.v1", clientId, accountantId, entryId, revision, keyVersion]`
with no whitespace. The accountant decrypts using Web Crypto over HTTPS or
localhost, and only retains the imported keys in memory for the open workspace.

The trusted backend already holds the private draft for OCR and validation. It
verifies the envelope against the current confirmed fields during submission
and discards the decrypted copy. Firestore's shared submission stores the
ciphertext and review metadata, including the review comment. The original SMS
or document stays in private storage and is served over HTTPS on demand only
to the assigned, actively linked accountant for a revision that shared it when
sent. Earlier submissions do not automatically gain source access. This is managed application-level
encryption; the key broker can unwrap keys. Use TLS and a persistent server-side
wrapping key with real data.

## Enable OS push on a physical device

The in-app feed reads owner-scoped Firestore events whether or not OS push is
enabled. To enable OS push:

1. Link `mobile/` to an Expo EAS project and set `EXPO_PUBLIC_EAS_PROJECT_ID` in
   `mobile/.env`. For Android, add a Firebase Android app for `com.insight.client`,
   set `ANDROID_GOOGLE_SERVICES_FILE` to its ignored local config, and configure
   FCM v1 credentials for the EAS project. For iOS, use bundle ID
   `com.insight.client` and configure APNs credentials in EAS.
2. Build and install the native development app using the [mobile guide](mobile.md)
   or an EAS development build. In the signed-in client app, open **Notifications**
   and select **Enable device notifications** to grant access and register the device.
3. Set `EXPO_PUSH_ENABLED=true` in `backend/.env` and restart FastAPI. If your
   Expo project requires push security, also set `EXPO_PUSH_ACCESS_TOKEN` there.
4. Flag an entry or send a summary while the app is reachable. The OS alert only
   carries a generic message and an event ID. Opening it resolves the event under
   the signed-in user's Firestore path before routing to the correction or report.

Expo delivery is best effort; the Firestore event persists if the provider is
unavailable. The emulator walkthrough tests the in-app feed. External push HTTP
requests are tested with a mock provider; device delivery requires live credentials.
