# Chart of accounts

Software: replace-me (SQL Account, AutoCount, Xero, QuickBooks, Bukku or other)
Source: exported from the client's accounting software on replace-me date. Codes are copied exactly, kept as text.

## Key accounts

AI uses these for the standard sides of an entry. Every line must point to a code in the full list below.

- Main bank account: 3100-01 (required)
- Trade debtors: 1100 (required)
- Trade creditors: 2100 (required)
- Sales: 4100 (required)
- Purchases: 5100 (required)
- SST payable: 2300 (required if SST registered)
- Bank charges: 6900 (required)
- Staff claims payable: 2210 (required)
- Suspense: 9999 (optional)

Add a line for each extra bank account, petty cash float or foreign-currency account.

## Full list

| Code | Name | Type | Active |
|---:|---|---|---|
| 1100 | Trade receivables | Asset | yes |
| 2100 | Trade payables | Liability | yes |

Never invent a GL code. Return `null` and request review when no active code fits. Use Suspense only when the client's policy allows it, and always flag the line for review.
