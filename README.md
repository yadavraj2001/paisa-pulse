# Paisa Pulse

A private, India-first expense and budgeting dashboard for students and early-career earners who want to see where a month's money went without giving a bank app access to their account. This version upgrades the original browser-only demo into a **full-stack, multi-account application**.

![Architecture diagram: responsive browser, same-origin Node server, and SQLite](docs/architecture.svg)

*The image above is an architecture diagram, not a screenshot. No public demo is deployed.*

## Run it

**Requires Node.js 24 or later.** No third-party runtime dependencies, database service, account keys, or build step.

```sh
npm start
```

Open **http://127.0.0.1:4174**. Register with a fictional email, such as `demo@example.test`, and a unique test passphrase of at least 12 characters. Do not reuse a real password. The app does not send email. Stop the server with Ctrl+C; your ledger remains in the ignored `data/paisa.sqlite` database.

| Setting | Defaults and use |
| --- | --- |
| `PORT` | `4174` |
| `HOST` | `127.0.0.1` (local use) |
| `DB_PATH` | `data/paisa.sqlite`; change to a persistent volume path if needed |
| `PUBLIC_ORIGIN` | Optional exact HTTPS origin, e.g. `https://example.test`. Required for non-loopback binding; configure a TLS reverse proxy separately. |

## Demo in 45 seconds

1. Create an account, select a month, and click **Add sample expenses**. The sample ledger starts with Food at ₹300 and Groceries at ₹100. It can only be added to a month with no existing transactions.
2. Add ₹450 for Groceries. Groceries rises to the top at ₹550. Set a monthly budget and compare spent, remaining, or overspend.
3. Filter transactions and export the currently matching rows as CSV. The monthly totals intentionally remain unfiltered.
4. Sign out and back in to see persistence. Register a different fictional account to see its separate, empty ledger.

## Architecture and testing

- **Frontend:** responsive HTML/CSS and native ES modules; spending summaries and CSV helpers are in `ledger.mjs`.
- **Backend:** same-origin JSON API using Node's HTTP server; validates shapes, dates, categories, and integer paise server-side.
- **Database:** SQLite with constraints, foreign keys, indexes, and parameterized statements. Each expense or budget operation scopes its query to the server-authenticated account.
- **Sessions:** scrypt salts and password hashes; opaque hashed session tokens; seven-day HttpOnly SameSite cookies; Secure cookies when an HTTPS origin is configured. Origin checks and a small per-process login limit add protection.
- **CI:** GitHub Actions is configured to run the same checks as `npm test`.

```sh
npm test
```

The tests cover the HTTP entry point, registration, correct/incorrect login, expiry, logout, two-account isolation, CRUD, budget clearing, origin checks, malformed requests, persistence across restarts, calculations, and CSV escaping. See [API notes](docs/api.md).

## Scope

Built as an AI-assisted portfolio project, not a production banking tool. It does not use bank data, send email, verify ownership of an email address, reset passwords, offer 2FA, or encrypt the database at rest. The login limit is per server process and IP and is not appropriate for a public production app on its own. Harden account recovery, backups, data deletion, monitoring, and abuse prevention before wider deployment. Treat exported CSV files as sensitive; spreadsheet behavior varies, so review exports before sharing.
