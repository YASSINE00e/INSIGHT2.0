# Flowy

<img src="web/public/flowy-wordmark.png" alt="Flowy logo" width="160" />

**Turn receipts, invoices, and bank alerts into records your accountant can review.**

Flowy gives clients and accountants one place to check a transaction, compare it
with the original, and resolve questions before it appears in a report.

[How it works](#how-it-works) · [What each person sees](#what-each-person-sees) · [Try the demo](#run-the-demo)

## Why Flowy?

A receipt photo, a PDF invoice, and a bank SMS might all arrive in different
places. The client may not know what’s missing, and the accountant may have to
type the details again or chase down the original. Flowy puts the submitted
details, the source, and any correction request together on the same entry.

## How it works

1. **Capture.** Take a receipt photo or upload an invoice. In the demo, the
   separate web **SMS sender** delivers a sample bank alert to the client app.
   Flowy suggests details such
   as the merchant, date, amount, and currency.
2. **Check and send.** Review the draft, correct anything that looks wrong, and
   confirm it. Your linked accountant receives the details and can open the
   original SMS, receipt image, or PDF alongside them.
3. **Review.** The accountant compares the details with the original. They can
   approve the entry or leave a comment explaining what needs to be corrected.
4. **Correct and resend.** The client opens the comment from a notification,
   makes the change, and sends a new version of the same entry.
5. **Report back.** The accountant sees only approved entries in the charts and
   can send a written summary with feedback. The client can read it in the app.

**Example:** In the demo, Lina sends a City Taxi alert showing **12.99 USD**.
Her accountant asks her to correct it to **14.25 USD**. Lina resends the entry,
and the accountant sees the corrected amount next to the original message.
After approval, the report uses **14.25 USD**.

## What each person sees

| Client app | Accountant workspace |
| --- | --- |
| Upload a document, then edit or reject the draft before sending. | Open a linked client’s review queue and see what is pending, flagged, or approved. |
| See which details Flowy is less certain about and may need a closer look. | Inspect the amount, currency, date and time, merchant, category, and original source. |
| Receive correction requests and see which entries are with the accountant. | See approved spending by category, monthly trends, top merchants, and cash flow. |
| Read the accountant’s summaries and feedback. | Write a summary from scratch or edit a suggested draft before sending it. |

Accountants don’t see drafts. When a client sends a confirmed entry, Flowy
encrypts the transaction details. The assigned accountant can access a shared
original while their link to the client is active. See the
[secure handoff guide](docs/secure-handoff.md) for how Flowy protects the data.

## Where AI helps

Flowy can read text from a photo or PDF, pull out transaction details, and
highlight fields that are less certain. It can also help the accountant draft a
summary from approved totals. The client checks the entry before sending it;
the accountant reviews the source and decides what to approve or send back.

## Run the demo

Start with the [five-minute walkthrough](docs/demo/README.md). It includes three
sample bank alerts, a [receipt photo](docs/demo/receipts/receipt-papeterie.jpg),
and a [scanned invoice](docs/demo/receipts/invoice-marche-atlas.pdf). You’ll see
an entry go from capture through correction, approval, and reporting.

The demo uses five fictional clients and one accountant. It doesn’t need real
bank details or an AI account. Once it’s running, open these two tabs:

| Open | Select |
| --- | --- |
| [Client app](http://localhost:8081) | **Continue as Lina Ben Salem** |
| [Accountant workspace](http://localhost:5173) | **Use demo accountant** |

<details>
<summary>Set up the local demo</summary>

Use Linux or macOS with Node.js 22 or 24, Python 3.12, Java 21+, [uv](https://docs.astral.sh/uv/),
Tesseract with English and French data, and Poppler. On Debian/Ubuntu, the OCR
packages are `tesseract-ocr tesseract-ocr-eng tesseract-ocr-fra poppler-utils`.
On macOS, Homebrew provides `tesseract tesseract-lang poppler`.

From the repository root:

```sh
npm install -g firebase-tools
npm run demo -- --install
```

Run `npm run demo` on subsequent starts. Wait for **Flowy demo ready** before
opening the tabs. Press **Ctrl+C** to stop. Restarting the launcher starts a
fresh demo. The [sample sign-ins](docs/demo/README.md) all use the emulator-only
password `insight-local-demo`.

</details>

You can also [try the client app on your phone using Expo Go](docs/mobile.md#test-on-a-phone-with-expo-go).

## What to expect today

- Flowy supports **TND, EUR, and USD** and reports each currency separately.
- Upload one receipt or invoice per file. Blurry or unusual documents may need
  manual correction.
- In-app notifications work in the browser and Expo Go. For presentations, use
  **SMS sender** in the demo web workspace and open the animated bank alert on
  the client app. Automatic Android SMS capture and phone push notifications
  require a development build and device setup.
- The default demo reads sample documents and creates a labeled summary
  template. A connected AI provider is optional.

Flowy is a prototype for capture, review, and reporting. Bank imports,
accountant-ready exports, and more real-device testing are areas for future work.

## Developer resources

| Area | Where to start |
| --- | --- |
| Run the services individually | [Local development setup](docs/local-development.md) |
| Client and accountant code | [`mobile/`](mobile/) and [`web/`](web/) |
| API, document processing, and workflow | [`backend/`](backend/) and the [API guide](docs/firebase-api.md) |
| Data flow and access controls | [Architecture](docs/architecture.md) and [secure handoff](docs/secure-handoff.md) |
| End-to-end demo check | [Browser verification](docs/demo/README.md#headless-browser-verification) |

<details>
<summary>Optional AI setup and test commands</summary>

To enable an AI model with the synthetic demo data, set `LLM_BASE_URL`,
`LLM_MODEL`, and `LLM_API_KEY` in ignored `backend/.env`, then run
`npm run demo -- --with-llm`. The [API guide](docs/firebase-api.md) also links to
the prompts and response formats.

Stop the demo before running the checks so the test suites can start their own
services:

```sh
npm run test:rules
npm run test:api
npm --prefix web test
npm --prefix web run build
npm --prefix mobile run typecheck
npm --prefix mobile run export:all
```

</details>
