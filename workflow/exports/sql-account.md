# SQL Account

- File: Excel (.xlsx), one file per document type
- Import with SQL Account's Excel/CSV import tool (SQL Acc XLS & MDB Import)
- Supports master files (customers, suppliers, stock items) and transactions

## Document types to support
- Purchase invoice, cash purchase, purchase debit note, purchase credit note
- Sales invoice, cash sale, sales debit note, sales credit note
- Supplier payment, customer payment
- Journal entry

## To confirm from the official template
- [ ] Column names and order for each document type
- [ ] Required fields (document number, date, party code, account code, tax code)
- [ ] Date format and amount format
- [ ] How lines and header are linked (one sheet or two)
- [ ] Record limits in the free version of the import tool

## Checks before release
- [ ] Test import of every document type into a sample SQL Account database
- [ ] Party codes and GL codes match the uploaded lists exactly
