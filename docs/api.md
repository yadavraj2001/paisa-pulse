# API notes

Routes use JSON and same-origin cookie authentication. Mutations receiving a body require `Content-Type: application/json` and reject requests above 4096 bytes. Currency values are integer paise (₹450.25 = `45025`).

| Method and route | Payload | Result |
|---|---|---|
| POST `/api/register` | `email, password` | 201 and session cookie |
| POST `/api/login` | `email, password` | 200 and fresh session cookie |
| GET `/api/session` | — | Active account email |
| POST `/api/logout` | — | Revokes the active session server-side |
| GET `/api/ledger?month=YYYY-MM` | — | Account-scoped `rows` and `budget` |
| POST `/api/expenses` | `title, category, amount, date` | 201 and created expense |
| PUT `/api/expenses/:id` | Same as create | Updated expense |
| DELETE `/api/expenses/:id` | — | 200 and confirmation |
| PUT `/api/budget` | `month, amount` | Updates budget, or clears it for amount zero |
| POST `/api/demo` | `month` | Adds five fictional purchases to an empty transaction month |

Authentication routes return 401 where appropriate. Out-of-scope expense IDs are treated as not found. Request validation failures return a concise message and never include stored input or stack traces.
