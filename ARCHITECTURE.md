# BookAI architecture

BookAI reads a client's documents, proposes bookkeeping entries, checks the numbers in code, lets a person approve, and exports files for the client's own accounting software. It is not an accounting system itself.

## Big picture

```
Browser (React + Vite)
   │  upload file / approve / export
   ▼
Vercel API functions (api/*.ts)
   ├─ ocr.ts            file → text (OpenRouter Qwen3-VL for PDF/image, direct parse for CSV/XLSX/text)
   ├─ process.ts        text + client setup + rules → AI proposal (DeepSeek V4 Flash via OpenRouter)
   ├─ generate-config.ts  AI helps fill Client setup from uploaded lists
   └─ bookkeeping.ts    load/save the company workspace, run actions through the engine
   │
   ▼
Supabase
   ├─ Auth (everyone signs in)
   ├─ companies, company_users (who can see which client)
   ├─ bookkeeping_workspaces (one JSON "state" per company)
   └─ Storage: bookkeeping-evidence (private original files, signed URLs)
```

## Flow of one document

1. User drops a file in **Inbox**.
2. `api/ocr.ts` saves the original to private storage and turns it into text.
3. `api/process.ts` sends the text, the client's chart of accounts, key accounts, suppliers, policies and `workflow/references/rules.md` to the AI.
4. AI returns a proposal (document + journal lines). It never posts anything.
5. The **engine** (`src/bookkeeping/engine.mjs`) checks it: balanced, active GL codes, no duplicates, period not closed. Sure items go to "Ready to approve"; guesses go to "Needs you".
6. Person approves → engine applies all actions together or none.
7. **Export** writes import files for SQL Account, AutoCount, Xero, QuickBooks, Bukku, etc.

## Main folders

| Folder | What it holds |
|---|---|
| `src/pages/` | Screens: Inbox, Files, BankRecon, MonthEnd, Export, ClientSetup, Accounts, Reports, AuditLog |
| `src/components/` | Panels and drawers used by the screens |
| `src/bookkeeping/` | The engine: pure code for money rules (ledger, bank match, reconciliation, closing, statements). Runs in browser and server |
| `src/lib/` | Helpers: exporters, list import, key accounts, formatting, Supabase client |
| `src/context/` | React state: auth, app, file processing |
| `api/` | Vercel serverless endpoints |
| `server/` | Server-only helpers: auth check, AI call, OCR, bank statement reading |
| `workflow/` | AI rules (`references/rules.md`), client setup templates, export format notes |
| `supabase/migrations/` | Database tables and security policies |
| `tests/` | `npm test` — engine and UI tests |

## The workspace state

Each company has one JSON state in `bookkeeping_workspaces`. Main parts:

- `documents`, `journals`, `allocations` — approved records
- `cases` — AI proposals waiting for review
- `bankRows`, `bankStatements`, `matches` — bank recon
- `controlAccounts` — which GL code is debtors, creditors, and each bank
- `contexts` — Client setup text: `profile`, `glCodes`, `vendors`, `policies`
- `closedThrough`, `periodCloses` — month-end locks
- `audit` — history of every action

Every change goes through `applyAction()` in the engine, with a revision number so two people can't overwrite each other.

## Client setup and key accounts

Client setup must be done before the AI will process documents:

1. Company details (`profile`)
2. Chart of accounts, suppliers, customers, tax codes uploaded from the client's software
3. **Key accounts** — tells the AI which account to use for the standard side of an entry:
   - Main bank → money in/out of the bank
   - Trade debtors / Trade creditors → customer and supplier balances
   - Sales / Purchases → default income and cost
   - SST payable, Bank charges, Staff claims payable → optional
   - **Bank name** → links uploaded bank statements to the main bank account

   Picked automatically when the chart is uploaded (`pickKeyAccounts` in `src/lib/listImport.ts`): it uses the software's account type (e.g. AutoCount "Bank", "Debtor") or a clear name match. The user is only asked when there is a real choice, like two bank accounts. Optional ones are only picked on a sure match.

   Saved into `glCodes` (for the AI) and `controlAccounts` (for recon and month-end checks).
4. Rules and policies

## Safety rules

- AI only proposes. Code checks. A person approves when there is any guessing.
- Money is stored in sen (integers), no floating point.
- Original files are never changed; facsimiles are never shown as originals.
- No browser pop-ups; all messages show inside the app.
- Server keys (`SUPABASE_SERVICE_ROLE_KEY`, `OPENROUTER_API_KEY`) are never prefixed with `VITE_`.

## Run and check

```sh
npm ci
npm test
npm run build
npm run check:server
```

Deploys go through Vercel from `main`.
