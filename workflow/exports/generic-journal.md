# Generic journal (any other software)

One Excel file with every entry as a journal. Works with almost any accounting software that can import journals.

## Columns
| Date | Reference | AccountCode | Description | Debit | Credit |
|---|---|---|---|---:|---:|

- One row per line; rows with the same Reference form one entry
- Each Reference balances: total Debit = total Credit
- Amounts in major units with 2 decimals, no thousands separator
- Date as YYYY-MM-DD unless the client's software needs another format

## Trade-off
Journals post to the general ledger only. Supplier and customer ledgers (aging, open invoices) are not updated in the client's software. Use the software's own invoice import when available.

## Checks
- [ ] Every AccountCode is in the client's GL list
- [ ] Each Reference balances
- [ ] Debtors and creditors lines carry the party name in Description
