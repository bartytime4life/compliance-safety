# Development

Node.js 24, its built-in SQLite, and no packages to install.

| File | Holds |
| --- | --- |
| `server.mjs` | HTTP, sign-in and start |
| `lib/rules.mjs` | Dates, recordkeeping rules and the attention list, without any storage |
| `lib/records.mjs` | Every change, its checks and who may make it |
| `lib/view.mjs` | What each person gets to see, and the CSV export |
| `lib/storage.mjs` | Database, history and daily backup |
| `lib/demo.mjs` | The sample company, entered through the same checks as real records |
| `public/` | The page and its help |

```
npm run check                              # syntax and tests
npm install --no-save playwright
npm run test:layouts                       # full walk at 390, 820 and 1440 pixels
node scripts/layouts.mjs --screens         # also renew docs/screens
```

A change is one POST to `/api/change` with `do`, such as `incident.review`, and the `id` and `version` it was based on. An old version is refused.

## Fit with the suite

- Ports 4380 and 4381 (sample) are not used by another app.
- IDs follow the suite's format, with prefixes no other module uses: `EMP INC CAP CHK INS TRN CERT CHEM DUE`.
- The shared contract in `docs/alignment` of the other apps does not name this one, so it publishes nothing to the outbox.
- Joining the suite installer, its backup, unsaved-draft recovery and Workflow tasks needs changes in those repositories.
