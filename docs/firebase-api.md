# Step 2: Firebase and the capture API

Follow the [README](../README.md) to start the Firebase emulators and FastAPI.
`firebase.json` binds Firebase to loopback by default. The emulators and seed
accounts contain synthetic data; Step 2 doesn't require a deployed Firebase
project. When configuring a real project, enable email/password authentication,
create Firestore and the Storage bucket, set the actual project and bucket in
backend config, remove the three emulator variables, and provide Application
Default Credentials. Deploy the checked-in Firestore and Storage rules; Storage
rules need Firebase's cross-service access to Firestore for role checks.

With `FIREBASE_PROJECT_ID` exported to the real project's ID, deploy from the
repo root:

```sh
firebase login
firebase deploy --only firestore:rules,storage --project "$FIREBASE_PROJECT_ID"
```

## Try an authenticated capture

```sh
CLIENT_TOKEN=$(curl -fsS \
  'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo-key' \
  -H 'Content-Type: application/json' \
  --data '{"email":"client@insight.test","password":"insight-local-demo","returnSecureToken":true}' \
  | python3 -c 'import json,sys; print(json.load(sys.stdin)["idToken"])')

curl -fsS http://127.0.0.1:8000/sms/parse \
  -H "Authorization: Bearer $CLIENT_TOKEN" \
  -H 'Content-Type: application/json' \
  --data '{"text":"Banque Demo : Paiement carte de 42,500 TND chez Café Jasmin le 08/11/2026 à 14h28. Solde : 900,000 TND."}'
```

Swagger UI's **Authorize** button accepts the raw ID token. Use the accountant
email in the same sign-in call to get a token for the summary endpoint. The
[fixture file](../backend/tests/fixtures/sms.json) includes three French and
English messages and their expected parsed fields.

## HTTP contracts

| Route | Role | Success response |
| --- | --- | --- |
| `GET /health` | Public | `200` process liveness. |
| `POST /sms/parse` | Client | `201`, `{ transaction, warnings }`. Accepts `{ "text": "..." }` with 3–2,000 characters. |
| `POST /demo/clients/{clientId}/sms` | Linked accountant, demo projects only | `201`, `{ entryId }`. Sends the supplied test bank message as a private draft with an in-app alert for the client. |
| `POST /documents/process` | Client | `201`, `{ document, transactions, warnings }`. Accepts multipart field `file`. |
| `PATCH /transactions/{entryId}` | Owner client | `200` with the updated draft. Accepts `{ action, fields }` for `save` or `confirm`, or `{ "action": "reject" }`. |
| `POST /transactions/{entryId}/delivery-key` | Owner client | `200`, no-store `{ clientId, accountantId, revision, keyVersion, key }` for a confirmed draft. |
| `POST /transactions/{entryId}/submit` | Owner client | `200`, review metadata. Accepts `{ accountantId, revision, keyVersion, nonce, ciphertext }`; malformed or mismatched envelopes are rejected. |
| `GET /accountant/clients` | Accountant | `200`, linked client names and counts of pending, flagged, and approved submissions. |
| `GET /accountant/clients/{clientId}/keys/{version}` | Designated linked accountant | `200`, no-store `{ keyVersion, key }` for local decryption. |
| `POST /accountant/clients/{clientId}/submissions/{entryId}/decision` | Linked accountant | `200`, updated review metadata. Takes `action` (`approve` or `flag`) and `expectedRevision`; `flag` also takes `reason` (`wrong` or `missing`) and `comment`. `409` means the revision is stale or no longer pending. |
| `GET /accountant/clients/{clientId}/submissions/{entryId}/source?revision=1` | Assigned accountant with an active link | Original bank SMS as `{ "kind": "sms", "text": "…" }` or original receipt image/PDF as file bytes. Available only for revisions that shared the source on submission. |
| `POST /summaries/draft` | Linked accountant | `200`, `{ text, feedback, generator, warnings }`. Draft only. |
| `POST /summaries` | Linked accountant | `201`, the published summary. Takes `{ clientId, period, text, feedback }`. |
| `POST /summaries/{summaryId}/read` | Owner client | `204`. Records when the summary was first marked read. |
| `POST /notifications/{eventId}/read` | Owner client | `204`. Acknowledges an in-app event. |
| `POST /notifications/devices` and `POST /notifications/devices/remove` | Client | `204`. Accepts `{ token }` to register or remove an Expo device token. |

The API creates `pending_client` drafts under the authenticated client's ID.
Confidence is a per-field review signal. A repeated normalized date, amount,
currency, merchant, and direction suggests a possible duplicate but doesn't
delete or merge it. Ambiguous numeric dates use day/month order. TND has three
fractional digits; EUR and USD have two. Period end dates are exclusive.

For direct Firestore reads, the accountant's `links` query must constrain
`accountantId` to the signed-in user and `active` to `true`. Review collection
queries must also constrain `accountantId` to the assigned accountant. Rules
check access for the whole query; they don't filter unauthorized results.

Uploads accept JPEG, PNG, WebP, or a PDF of at most four pages. The byte limit
is 10 MiB and the image size limit is 24 megapixels. The MVP treats each file
as one receipt or invoice. Unreadable documents yield a failed document record
and a blank draft for manual review. Unrecognized SMS or corrupt files yield a
`422`. A file past the byte limit gets `413`, an invalid sign-in `401`, a role
or link failure `403`, and unavailable processing infrastructure `503`.

Summary example (as a linked accountant):

```json
{
  "clientId": "demo-client",
  "period": { "startDate": "2026-11-01", "endDate": "2026-12-01" },
  "aggregates": [
    {
      "currency": "TND",
      "approvedCount": 2,
      "expenseMinor": 42500,
      "incomeMinor": 60000,
      "categories": { "food": 42500 }
    }
  ]
}
```

The accountant app supplies these aggregates after locally decrypting and
filtering approved revisions. The server validates aggregate structure and
authorization; it does not independently derive financial totals from ciphertext.

Review flags update the client-facing draft and record a notification event in
the same Firestore transaction. Publishing a summary records a separate event.
These records are visible in-app. See [secure handoff](secure-handoff.md) for
the envelope protocol and optional OS push configuration.

## Optional structured LLM

The exact system prompts and JSON response schemas are in
[`backend/app/llm.py`](../backend/app/llm.py). Set the following in ignored
`backend/.env`: `LLM_PROVIDER=openai_compatible`, `LLM_BASE_URL` to your provider's
HTTPS API base (including its version segment), and `LLM_MODEL` and `LLM_API_KEY`
to a model and credential that support strict Chat Completions JSON schemas.
Restart FastAPI after changing them. For uploads the model receives OCR text;
for partially recognized SMS it receives the SMS as a fallback. Summary
drafting only sends the period and per-currency aggregates. When the model is
disabled or unavailable, the API retains deterministic extraction and returns
an explicitly labeled `template` summary. Tests mock the provider, and run OCR
and Firebase integration against the real local executables/emulators.
