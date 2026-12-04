# Xero

- File: CSV, one file per document type
- Bills: Purchases > Bills > New bill (arrow) > Import from CSV
- Sales invoices: import from CSV on the Invoices page
- Chart of accounts exports as CSV; keep the Code column as text

## Bill CSV columns (check against the current template)
`*ContactName`, `*InvoiceNumber`, `*InvoiceDate`, `*DueDate`, `*Description`, `*Quantity`, `*UnitAmount`, `*AccountCode`, `*TaxType`
Columns marked * are required in Xero's template.

## Document types to support
- Bills and supplier credit notes
- Sales invoices and customer credit notes
- Manual journals (bank fees, payroll, adjustments)
- Payments: through the Xero API later; CSV support is limited

## To confirm
- [ ] Current column list for bills, invoices and credit notes
- [ ] Malaysian tax type names in the client's Xero
- [ ] Date format set in the client's Xero

## Later
Xero has a public API. Replace CSV with a direct connection once the CSV flow is proven.
