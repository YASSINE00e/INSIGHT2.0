# INSIGHT 2.0

INSIGHT helps clients get usable financial records to their accountants. The
client captures bank SMS and receipts, reviews the extracted fields, and sends
confirmed entries. The accountant reviews them, analyzes approved expenses and
cash flow, and sends written feedback back to the client.

## Repository

| Directory | Purpose | Stack |
| --- | --- | --- |
| [`mobile/`](mobile/) | Client capture, validation, corrections, and summaries | Expo, React Native, TypeScript, Expo Router |
| [`web/`](web/) | Accountant review, charts, and summary editor | Vite, React, TypeScript, Tailwind CSS, Recharts |
| [`backend/`](backend/) | Extraction, SMS parsing, authorizations, and workflow APIs | FastAPI, Pydantic, Tesseract, configurable LLM |
| [`docs/`](docs/) | Design decisions and demo instructions | Markdown |

Firebase provides Auth, Firestore, Storage, and messaging infrastructure. See
[the architecture](docs/architecture.md) for the workflow, data contracts, access
rules, and encryption design.

## Local setup — Firebase and API

Install Node.js 22 or 24, Java 21+, the [Firebase CLI](https://firebase.google.com/docs/cli),
[uv](https://docs.astral.sh/uv/), Tesseract with English and French data, and
Poppler. On Debian/Ubuntu, the OCR packages are
`tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra poppler-utils`; on macOS,
Homebrew provides `tesseract tesseract-lang poppler`. Verify with
`java -version`, `tesseract --list-langs`, and `pdftoppm -v`.

From the repo root, install dependencies and start the emulators:

```sh
npm install -g firebase-tools
npm ci
test -e backend/.env || cp backend/.env.example backend/.env
npm run emulators
```

In a second terminal, from the repo root:

```sh
cd backend
uv sync --locked --python 3.12
uv run --locked python -m app.seed
export LINK_KEY_WRAPPING_KEY="$(uv run --locked python -c 'import base64,secrets; print(base64.b64encode(secrets.token_bytes(32)).decode())')"
uv run --locked uvicorn app.main:create_app --factory --reload
```

Open [FastAPI Swagger UI](http://127.0.0.1:8000/docs) or check
`curl -fsS http://127.0.0.1:8000/health`. The seed creates `client@insight.test`
and `accountant@insight.test`, both with the public, emulator-only password
`insight-local-demo`. Re-seed when you restart a fresh emulator session. See
[Step 2 API setup](docs/firebase-api.md) for an authenticated SMS example,
the request contracts, OCR limits, and model configuration. Generate the wrapping
key once per fresh emulator data set. For persistent data, keep the same key in
ignored `backend/.env` or your deployment's secret store across restarts.

The default `demo-insight` project needs no Firebase or LLM account. Only the
backend reads `LLM_API_KEY`. `EXPO_PUBLIC_*` and `VITE_*` values will be bundled
into their respective apps; don't put secrets there.

### Verify the backend and Firebase rules

Stop the running emulators first so each suite can start its own instance. From
the repo root:

```sh
npm run test:rules
npm run test:api
```

For parser, OCR, and model-adapter tests without Firebase, run
`cd backend && uv run --locked pytest` in a separate shell.

## Client app — Expo

With Firebase and FastAPI running, start the browser preview in a third terminal:

```sh
cd mobile
test -e .env || cp .env.example .env
npm ci
npm run web
```

Open [http://localhost:8081](http://localhost:8081) and select **Use demo client**.
Use **SMS → Sample 1** or **Upload** to capture an entry, then edit it and choose
**Confirm and send securely**. The [Expo client guide](docs/mobile.md) covers Android automatic
SMS capture, optional feedback fixtures, and device setup.

## Accountant app — React and Vite

With Firebase and the API running, open another terminal from the repo root:

```sh
cd web
test -e .env || cp .env.example .env
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) and select **Use demo accountant**.
The [accountant guide](docs/accountant.md) walks through the review queue,
approved-only charts, and sending an edited summary to the Expo client. For the
full capture-to-review loop, use the [secure handoff guide](docs/secure-handoff.md).

## Build milestones

1. Architecture and monorepo scaffold.
2. Firebase rules and FastAPI: OCR extraction, SMS parsing, and summary drafting.
3. Expo client app: capture, validation, and accountant correspondence.
4. Accountant web app: linked clients, review queue, approved-data charts, and summary editor.
5. **Encrypted handoff** — secure transfer, correction revisions, and notifications.
6. Synthetic demo seed, walkthrough, and `v1.0.0` release.
