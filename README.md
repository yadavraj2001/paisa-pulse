# Paisa Pulse

A local-first, India-first expense dashboard. Add expenses in rupees, see the top spending category change, and compare the selected month against a personal budget. No accounts, API keys, analytics, or build step.

## Run locally

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://127.0.0.1:8000`. Serve rather than double-clicking HTML, because native JavaScript modules normally require HTTP(S). To host the demo independently, use any static hosting service and publish this folder as-is.

## Try it in 30 seconds

1. Open the sample ledger. **Food** leads at **₹300**.
2. Click **Add ₹450 groceries**. Groceries jumps to **₹550** and moves to the top.
3. Search or filter the transaction list, then **Export CSV** to export those matching entries only. The monthly summary intentionally remains unfiltered.
4. **Reset demo**, then confirm, to replay. This replaces your expenses and budgets for this app on this browser profile with sample entries.

## What the code demonstrates

- Browser-local, versioned persistence and validation before loading.
- Auditable integer-paise arithmetic and Indian rupee formatting.
- Pure filtering, sorting, budgeting, and ranking functions, separated from DOM events.
- Accessible form labels and modal controls, a responsive layout, and reduced-motion support.
- CSV quoting and neutralization of common spreadsheet formula prefixes in user descriptions.

## Test the logic

Run `node --test` (Node 22 or later recommended). The tests cover money parsing, dates, demo ranking, budgets, filters, CSV escaping, and stored data validation.

## Scope and credits

This is a portfolio demo built with AI assistance. Sample transactions are fictional. Data is not encrypted or synchronized and can disappear if browser data is cleared. Spreadsheet handling of CSV is not uniform; review exports before sharing. This is not a bank integration or financial advice.

