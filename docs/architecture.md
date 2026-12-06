# Architecture

## Components and workflow

```mermaid
flowchart LR
    M[Expo client] -->|SMS text or receipt over TLS| A[FastAPI]
    A -->|OCR plus structured extraction| D[(Client drafts and documents)]
    D -->|Review and correct| M
    M -->|Confirm and encrypt on device| S[(Encrypted submissions)]
    S -->|Decrypt and review in browser| W[Accountant web]
    W -->|Flag with comment| M
    W -->|Approved data only| C[Accountant charts]
    C -->|Aggregates for optional AI draft| A
    W -->|Edit and publish summary| M
```

1. **Capture.** Expo captures a photo, selects a gallery image, or picks a PDF
   and sends it to the API. Android SMS auto-capture needs an opt-in native SMS
   receiver in an Expo development build and permission to receive SMS. Match
   configured bank senders on-device before passing the message to the app. The
   demo uses pasted SMS text on both platforms, including text copied from a
   share action; iOS has no API to read the SMS inbox.
2. **Normalize.** SMS parsing first uses deterministic patterns for French and
   English, including TND, EUR, and USD. Documents go through French/English OCR
   (rasterize PDF pages when needed). A configurable OpenAI-compatible LLM can
   extract fields from OCR text or handle SMS that the patterns cannot parse.
   Pydantic checks dates, amounts, and currencies, and normalization produces
   the same transaction shape for both sources. Missing fields stay empty with
   low confidence, and possible duplicates are shown for review. With the LLM
   disabled, deterministic extraction supports the synthetic demo inputs.
3. **Validate.** The client can edit, confirm, or reject drafts. The app highlights
   low-confidence fields and requires valid financial values before confirmation.
4. **Submit and review.** The app encrypts the confirmed transaction and submits
   it. The linked accountant opens it in the browser, then approves or flags it.
   A flag creates a notification with a link to the transaction in the client
   app. The client sees the comment, fixes the entry, and submits a new revision.
5. **Analyze and report.** The browser builds category spending, monthly trends,
   top merchants, and cash flow from the selected client's approved revisions.
   It groups results by currency, with no implicit exchange-rate conversion.
   The accountant can draft from approved aggregates, edit the text, and send
   the summary and feedback. The client app shows the published text and tracks
   when it was read.

## Data contracts

Use camelCase field names in API JSON and Firestore. TypeScript on both apps
and FastAPI/Pydantic should enforce the same constraints. Record timestamps are
server-assigned UTC timestamps; the transaction's `date` and optional `time`
are the local calendar date and time reported by the source.

| Firestore path | Record and access |
| --- | --- |
| `users/{uid}` | User profile: `id`, `role` (`client` or `accountant`), `displayName`, `createdAt`. Role is assigned by a trusted admin; users can read their own profile. |
| `links/{clientId}` | MVP link: `clientId`, `accountantId`, `active`, `createdAt`, `keyVersion`. One active accountant per client. Both parties may read their active link; only trusted tooling provisions links and key versions. |
| `clients/{clientId}/transactions/{id}` | Private draft and source data, readable by its client. The API validates all writes and transitions. |
| `clients/{clientId}/documents/{id}` | Document: `id`, `clientId`, `storagePath`, `type` (`pdf` or `image`), `processingStatus` (`queued`, `processing`, `complete`, or `failed`), `createdAt`, `updatedAt`. Originals live at `clients/{clientId}/documents/{id}/original` in Storage; only the client and trusted backend access them. |
| `clients/{clientId}/submissions/{id}` | Current accountant-facing revision: `id`, `clientId`, `accountantId`, `revision`, `status`, `accountantComment`, `keyVersion`, `nonce`, `ciphertext`, `createdAt`, `updatedAt`. The client and designated accountant can read it while their link is active; server-mediated transitions control writes. |
| `clients/{clientId}/summaries/{id}` | Summary: `id`, `clientId`, `accountantId`, `period`, `text`, `feedback`, `createdAt`, `readAt`. Period uses a start date and exclusive end date. The linked accountant publishes; the client can mark it read. |
| `users/{uid}/notifications/{id}` | Owner-readable event: `id`, `recipientId`, `kind` (`transaction_flagged` or `summary_published`), `entityId`, `createdAt`, `readAt`. API creates events; the recipient can acknowledge them. |
| `linkKeys/{clientId}/versions/{version}` | Backend-only wrapped key versions, each bound to the accountant for whom the link was provisioned. |
| `pushTokens/{sha256(token)}` | Backend-only Expo push device registration, bound to its current client recipient. |

Each transaction has `id`, `clientId`, `source` (`sms` or `upload`), `date`,
`time`, `amount`, `currency`, `direction` (`expense` or `income`), `merchant`,
`category`, `rawSource` (tagged reference containing SMS text or a document ID),
`confidence` (a map of field names to scores between 0 and 1), `status`,
`accountantComment`, `createdAt`, and `updatedAt`. Unresolved extracted fields
can be `null` in drafts. Represent the positive `amount` as a decimal string,
e.g. `"42.500"` for TND and `"42.50"` for EUR or USD. Convert to integer minor
units before summing. Keep raw SMS text and source references in the private
draft; a submission that shares its source allows the assigned accountant to
retrieve it through the revision-scoped review API. The encrypted review payload contains the financial fields, source type,
and confidence scores. Workflow fields such as status, timestamps, revision,
and review comment travel in the authorized submission record.

```text
pending_client -> confirmed -> sent -> approved
       |                         |
       v                         v
    rejected                  flagged -> confirmed -> sent (new revision)
```

`confirmed` means the API has validated the private draft and it is ready to
send. The API verifies the envelope against the confirmed fields and only marks
it `sent` after storing its encrypted revision. If that write fails, the client can retry the confirmed
draft. Review actions include the expected revision so a stale browser tab
cannot approve data that has since been corrected.

## API surface

The apps pass a Firebase ID token as an `Authorization: Bearer` header. FastAPI
verifies the ID token and checks the user's role and relationship for the
requested action. See the [Firebase and API guide](firebase-api.md) for the
implemented routes, fixtures, and local setup.

| Route | Input and result |
| --- | --- |
| `POST /documents/process` | Client submits a PDF or image as multipart `file`; returns a document record, normalized draft transactions, and extraction warnings. |
| `POST /sms/parse` | Client submits `{ "text": "…" }`; returns a normalized draft transaction and parsing warnings or a validation error. |
| `POST /summaries/draft` | Linked accountant submits a client ID, period, and aggregates derived from approved transactions; returns editable `text` and `feedback`. A deterministic draft is available without a model and is labeled as such. |

See the [secure handoff guide](secure-handoff.md) for the encryption protocol,
key scope, and device notifications. A failed OCR result or incomplete extraction
leaves the client able to retry the upload or complete the fields manually.

## Security and key exchange

- **Access control.** Email/password accounts use Firebase Auth. Firestore and
  Storage rules default to deny and scope reads by owner or active link. The
  accountant client list is derived from that accountant's active links.
  Workflow mutations go through FastAPI; the Firebase Admin SDK bypasses rules,
  so each API call must enforce the same role and link checks.
- **Managed key exchange.** On first delivery for an active link, the backend generates a
  random 256-bit key, wraps it with a separate server-only secret, and stores the
  wrapped key and version in Firestore. An authenticated key endpoint unwraps
  and returns the relevant key over TLS only after checking that the requester
  belongs to the active link and is authorized for that key version. For each
  submission the mobile app uses AES-256-GCM with a fresh random 96-bit nonce
  and binds the client ID, accountant ID, transaction ID, revision, and key
  version as authenticated metadata. The accountant browser decrypts there using
  Web Crypto. The key broker is trusted and can recover keys; this is
  application-level encryption with managed key exchange. Revoking a link stops
  future server access but cannot revoke keys or data already downloaded; a new
  link receives a fresh key version.
- **Storage and AI.** Managed Firebase storage encrypts data at rest, and shared
  financial fields have the additional application encryption above. The local
  emulators use synthetic data. OCR runs on the backend. If an external LLM is
  enabled, it can receive the SMS or OCR text needed for extraction; drafting
  receives approved chart aggregates from the browser rather than raw entries.
- **Notifications.** Firestore events are the in-app source of truth. A trusted
  backend can also send Expo push notifications (FCM on Android, APNs on iOS)
  with a generic message and an event reference. The app opens the comment or
  summary after authentication. Local demos can show events in-app even without
  push credentials.

## Demo target

Seed one client and one linked accountant. Paste three synthetic SMS messages
and upload two synthetic receipts. Confirm all five entries, flag and correct
one, then approve the latest revision of each. Show the four approved-data charts
on the web app, draft and edit the summary, publish it, and open it on mobile.
Use the emulators for repeatable demo data. Configure the LLM to show model-
generated drafts, and use a push-enabled development build to show OS push.
