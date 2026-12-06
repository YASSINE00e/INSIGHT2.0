# Flowy

<img src="web/public/flowy-wordmark.png" alt="Flowy logo" width="160" />

Flowy turns bank alerts and messy receipts into accounting records the client
can verify. The client captures and confirms each entry in Expo. The accountant
reviews encrypted submissions in the browser, returns corrections, and sends a
written summary based on approved activity.

## Run the demo

Use Linux or macOS with Node.js 22 or 24, Python 3.12, Java 21+, [uv](https://docs.astral.sh/uv/),
the [Firebase CLI](https://firebase.google.com/docs/cli), Tesseract with English
and French data, and Poppler. On Debian/Ubuntu the OCR packages are
`tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra poppler-utils`; on macOS
Homebrew provides `tesseract tesseract-lang poppler`.

From the repository root:

```sh
npm install -g firebase-tools
npm run demo -- --install
```

After the first install, use `npm run demo`. The launcher starts a fresh Firebase
emulator session, provisions a linked client and accountant, generates an
ephemeral server wrapping key, and starts all three apps. Press **Ctrl+C** to
stop the services. No Firebase account, bank data, or LLM key is required.

| Open | Demo access |
| --- | --- |
| [Expo client preview](http://localhost:8081) | **Continue as Lina Ben Salem**, or `client@insight.test` |
| [Accountant web app](http://localhost:5173) | **Use demo accountant**, or `accountant@insight.test` |
| [FastAPI docs](http://127.0.0.1:8000/docs) | Firebase ID token for authenticated routes |

All emulator accounts use `insight-local-demo`. The [demo roster](docs/demo/README.md)
lists the five linked sample clients. Follow the [five-entry demo
script](docs/demo/README.md) with the bundled [receipt photo](docs/demo/receipts/receipt-papeterie.jpg)
and [scanned PDF](docs/demo/receipts/invoice-marche-atlas.pdf). The script covers
capture, encrypted delivery, flagging and correction, approval, charts, and a
summary that the client opens and marks as read.

To use a real model with the **synthetic demo data**, configure `LLM_BASE_URL`,
`LLM_MODEL`, and `LLM_API_KEY` in ignored `backend/.env` and use
`npm run demo -- --with-llm`. The [API guide](docs/firebase-api.md) links to the
exact prompts and schemas; the default demo uses deterministic extraction and a
labeled template summary.

## Repository

| Directory | Purpose | Stack |
| --- | --- | --- |
| [`mobile/`](mobile/) | Capture, validation, feedback, and summaries | Expo, React Native, TypeScript |
| [`web/`](web/) | Accountant review, charts, and summary editor | Vite, React, Tailwind CSS, Recharts |
| [`backend/`](backend/) | Workflow, key exchange, OCR, and configurable model | FastAPI, Pydantic, Tesseract |
| [`docs/`](docs/) | Setup, architecture, demo files, and verification | Markdown, demo scripts |

See [manual development setup](docs/local-development.md) for running services
individually, [architecture](docs/architecture.md) for the data contracts, and
[secure handoff](docs/secure-handoff.md) for key exchange and OS push setup. The
[Expo guide](docs/mobile.md) covers the Android SMS receiver and native builds.

## Verification

Stop the demo before running the suites so they can start their own emulators:

```sh
npm run test:rules
npm run test:api
npm --prefix web test
npm --prefix web run build
npm --prefix mobile run typecheck
npm --prefix mobile run export:all
```

For the browser end-to-end check, see the [headless Firefox instructions](docs/demo/README.md#headless-browser-verification).

## Known limitations and roadmap

- **Capture:** OCR expects one receipt or invoice per file and can leave noisy
  fields for manual review. The MVP handles TND, EUR, and USD. Android auto-SMS
  needs the development build and permitted bank senders; iOS uses paste.
- **Security:** The trusted API and its managed key broker can access draft data
  and unwrap link keys. The local emulators are for synthetic data. For a hosted
  pilot, keep a persistent wrapping secret in managed storage and deploy the
  checked-in Firebase rules.
- **Delivery and accounting:** In-app events persist when OS push is unavailable.
  Device SMS and push need real-device verification. Charts do not perform FX
  conversion, reconciliation, or tax reporting.
- **Next:** Test real-device capture and push receipts, move wrap keys to a
  managed KMS with rotation and audit logs, improve OCR evidence review, and add
  bank imports and accountant-ready exports.
