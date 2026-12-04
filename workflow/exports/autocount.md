# AutoCount

- File: Excel (.xlsx), one file per document type
- Import from File > Import From Excel (AutoCount Accounting); AutoCount Cloud has its own templates with a guide tab
- Excel import covers AR/AP invoice, debit note, credit note, payment, cash book entry, journal entry and debtor/creditor

## Document types to support
- AP invoice (supplier bill), AP debit note, AP credit note, AP payment
- AR invoice (sales invoice), AR debit note, AR credit note, AR payment
- Cash book entry (bank fees, cash purchases paid from bank)
- Journal entry

## Known import errors to prevent
- Tax type not in the master file: only use tax codes from the client's list
- Column name changes between versions: match the client's AutoCount version

## To confirm from the official template
- [ ] Column names per document type and version (desktop 2.x vs Cloud)
- [ ] Required fields and date format
- [ ] Whether supplier invoice number is required

## Checks before release
- [ ] Test import of every document type into a sample account book
