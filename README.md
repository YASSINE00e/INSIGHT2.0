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

## Local setup — Step 1

This milestone is the repository scaffold. There are no dependencies to install
or services to start yet. From the repository root, initialize the local config
files (existing files are preserved):

```sh
for dir in . backend mobile web; do
  if [ ! -e "$dir/.env" ]; then cp "$dir/.env.example" "$dir/.env"; fi
done
git check-ignore .env backend/.env mobile/.env web/.env
git diff --check
```

The examples target the Firebase Emulator Suite (`demo-insight`). No Firebase
account or LLM key is needed to check this scaffold. Later steps will add the
emulator and app startup commands. When the apps are wired up, `EXPO_PUBLIC_*`
and `VITE_*` values will be bundled into the apps; LLM credentials and key
material belong in server-only configuration.

## Build milestones

1. **Architecture and monorepo scaffold** — this milestone.
2. Firebase rules and FastAPI: OCR extraction, SMS parsing, and summary drafting.
3. Expo client app and the capture-to-validation workflow.
4. Accountant web app, approved-data charts, and summary editor.
5. Encrypted handoff, correction loop, and notifications.
6. Synthetic demo seed, walkthrough, and `v1.0.0` release.
