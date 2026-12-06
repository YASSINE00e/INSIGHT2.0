# Step 4: Accountant workspace

Use the [README](../README.md) to start Firebase, FastAPI, and Vite. Sign in as
`accountant@insight.test` using `insight-local-demo`, or select **Use demo accountant**.
The client role is blocked from the web workspace.

Seed synthetic submissions with `uv run --locked python -m app.seed --accountant-fixtures`
from `backend/` while Firebase is running. The seed creates 14 review entries
across three months: 3 pending, 1 flagged, and 10 approved. Re-running it
preserves prior review actions. These fixture previews exist only in the demo
emulators; the web app does not display them in a real Firebase project. For
the full workflow, skip these fixtures and [send an encrypted client capture](secure-handoff.md).

## Walkthrough

1. **Linked clients:** open **Lina Ben Salem** to see the review queue. The Clients
   page counts entries submitted for review, flagged, and approved. It does
   not include the client's private drafts.
2. **Review queue:** filter by status or source, or search by merchant, currency,
   date, category, or entry reference. **Inspect** shows the submitted fields,
   available confidence scores, submission timestamps, and the recommended next
   step. Use **View original source** on a shared entry to compare the details
   with the original SMS or document. Inspect **Atlas Grocer** and approve it.
   Inspect **Metro Parking**, choose **Request correction**, select **Missing information**, and ask for
   the original parking receipt. The comment appears in the client app's
   **Feedback** screen. The client can correct the fields and send a new
   encrypted revision for review.
3. **Insights:** explore spending by category, monthly spending trend, top
   merchants, and cash flow. The date range includes its start and excludes its
   end. Choose TND or EUR; totals never combine currencies. Approvals change
   these charts as Firestore updates, while pending and flagged entries stay out.
4. **Summary editor:** select **AI draft summary**, review and edit the summary
   and feedback, then **Send summary**. If the LLM is disabled, this button
   provides a labeled template from the same approved totals. You can also
   write the summary from scratch.
5. **Expo client:** sign in as the demo client, open **Feedback** to read the
   parking comment, and open **Summaries** to read and acknowledge the report.
   The app receives data through Firestore; [OS push](secure-handoff.md) is optional.

## Verification

From `web/`, run:

```sh
npm test
npm run build
```

The analytics tests cover approved-only filtering, exact per-currency totals,
exclusive date boundaries, and month buckets with no activity. The Firebase
emulator API suite verifies role and link checks, stale revision rejection,
mirrored client feedback, and summary publishing. See the
[API guide](firebase-api.md) for the endpoint contracts.
