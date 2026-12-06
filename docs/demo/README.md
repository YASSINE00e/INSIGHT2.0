# Flowy: five-minute demo

**Opening line:** Clients send financial evidence from several places. Flowy
turns that evidence into transactions the client checks before it reaches the
accountant. The client sees the accountant's feedback; the accountant sees the
approved financial activity.

From the repo root, run `npm run demo -- --install` the first time, then
`npm run demo` for each fresh round. Use [client preview](http://localhost:8081)
and [accountant workspace](http://localhost:5173) in two tabs. The launcher seeds
five fictional clients linked to one accountant, with empty review queues. The
default demo requires no keys.

| Client | Emulator sign-in |
| --- | --- |
| Lina Ben Salem | `client@insight.test` |
| Amine Gharbi | `amine@insight.test` |
| Inès Mansouri | `ines@insight.test` |
| Mariem Haddad | `mariem@insight.test` |
| Youssef Trabelsi | `youssef@insight.test` |

All five use the emulator-only password `insight-local-demo`. The walkthrough
uses Lina's account; the other clients have separate inboxes and review queues.

## 1. Capture and confirm (client)

1. On the client app, select **Continue as Lina Ben Salem** and leave it open.
   In the separate web workspace, select **Use demo accountant → SMS sender**.
   Choose **Lina Ben Salem** as the recipient, select **Sample 1**, then press
   **Send SMS**. On the client app, the incoming banner shows the full message.
   Tap **Review entry** to check the details, then **Confirm and send securely**.
   Repeat for **Sample 2** and **Sample 3**.
2. In **Upload → Browse for PDF or image**, select the two files below, one at a
   time. Press **Process receipt → Open for review**. Point out the highlighted
   low-confidence fields and the distinction between subtotal and final total.
   Check the fields and select **Confirm and send securely** on each.

| Capture | Merchant | Expected total |
| --- | --- | --- |
| SMS Sample 1 · French | Café Jasmin | 42.500 TND |
| SMS Sample 2 · English | City Taxi | 12.99 USD (will correct to 14.25 USD) |
| SMS Sample 3 · French | Atelier Papeterie | 1,234.56 EUR |
| [Receipt photo](receipts/receipt-papeterie.jpg) | Papeterie Jasmin | 32.500 TND |
| [Scanned PDF](receipts/invoice-marche-atlas.pdf) | Marche Atlas | 49.300 TND |

The SMS texts are also in the [fixtures](../../backend/tests/fixtures/sms.json).
The fictional receipts have mild tilt, texture, blur, and JPEG compression.
The SMS sender is part of the demo web workspace. The client app receives and
reviews alerts; it has no sender screen.

## 2. Return a correction and approve (accountant ↔ client)

1. Switch tabs. Select **Use demo accountant → Open Lina Ben Salem**. Show the five
   pending entries. Explain that the mobile app encrypted the reviewed fields
   and the linked accountant's browser decrypted them for review.
2. **Inspect City Taxi → Request correction → Incorrect information**. Enter
   `Change the taxi total to 14.25 USD.` and press **Send correction request**.
3. Switch to the client. Open **Notifications → Open correction**, change the
   amount to `14.25`, and select **Confirm correction and send**. Point out
   the revision 2 confirmation.
4. On the accountant side, verify **Revision 2** and `14.25 USD`. Approve it and
   the other four entries. The client list should show 0 pending, 0 flagged,
   and 5 approved.

## 3. Analyze and send a summary (accountant → client)

1. Open **Insights**. Set the start date to **2026-11-01** and the exclusive end
   date to **2026-12-01**. Show spending by category, the monthly trend, top
   merchants, and cash flow. Switch currencies to show that totals stay separate:
   **124.300 TND** across three entries, **1,234.56 EUR** and **14.25 USD**.
2. Open **Summary editor → AI draft summary**. With no LLM key, this produces a
   labeled template from the approved data. With `--with-llm` and a configured
   provider, it generates a model draft. Edit the summary and add feedback, such
   as `Keep original transport and supply receipts.`, then select **Send summary**.
3. On the client, open **Notifications → Open summary** and select **Mark as read**.
   Close by showing that the client received the accountant's explanation.

For a repeat, stop the launcher with **Ctrl+C** and start it again. If a receipt
is hard to read, correct the highlighted fields using the expected values in
the table. If secure delivery fails, reopen the confirmed draft and select
**Retry secure delivery**. The browser flow uses in-app notifications; for a
hardware push demo, see [device configuration](../secure-handoff.md#enable-os-push-on-a-physical-device).

## Headless browser verification

Start a fresh demo with the default (LLM-disabled) launcher and wait for
**Flowy demo ready**. With Firefox and
[geckodriver](https://github.com/mozilla/geckodriver/releases) installed, run:

```sh
geckodriver --host 127.0.0.1 --port 4444
```

From `backend/` in another terminal:

```sh
uv run --locked python ../docs/demo/smoke.py
```

The script uploads the shipped JPEG and PDF, encrypts all five entries through
Expo, opens the correction notification, approves revision 2, checks the charts,
and verifies the published summary and read acknowledgement. It fills the queue,
so restart the demo before the next run. To regenerate the two receipt files,
run `uv run --locked python ../docs/demo/generate_receipts.py` from `backend/`.
