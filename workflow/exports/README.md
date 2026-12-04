# Export guides

One file per accounting software. The exporter (code) builds the files; these guides say what each file must contain and the order to import them. AI does not choose columns or formats.

| Software | File | Guide |
|---|---|---|
| SQL Account | Excel (.xlsx) | `sql-account.md` |
| AutoCount | Excel (.xlsx) | `autocount.md` |
| Xero | CSV | `xero.md` |
| QuickBooks Online | CSV | `quickbooks.md` |
| Bukku | Excel (.xlsx) | `bukku.md` |
| Any other software | Journal Excel (.xlsx) | `generic-journal.md` |

## Before every export
- [ ] Only approved documents; nothing in "Needs you" or "Can't read"
- [ ] "Only new" on, so documents already exported are skipped
- [ ] Every GL, supplier, customer and tax code exists in the lists uploaded from this client's software
- [ ] Every entry balances: debits = credits
- [ ] Proof-only documents (purchase orders, delivery orders, quotations, statements) left out
- [ ] Export marked with date and user, so it can be traced and repeated

## Import order (all software)
1. New suppliers and customers
2. Supplier bills, cash purchases, sales invoices, cash sales
3. Credit notes and debit notes
4. Payments made and received
5. Staff claims and petty cash
6. Journals (bank fees, transfers, payroll, adjustments)

Later files point to records created by earlier ones. Importing out of order is the most common cause of a failed import.

## Rule for every guide
Column names and required fields must be copied from the software's own current import template before the exporter is released. Each guide lists what is confirmed and what still needs checking.
