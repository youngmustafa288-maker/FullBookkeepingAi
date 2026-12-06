import type {ListKind} from './listImport'

/** Short steps for getting each list out of the client's accounting software. Menu names can differ by version. */
type Guide={steps:Partial<Record<ListKind,string[]>>;tip?:string}

export const exportGuides:Record<string,Guide>={
 'sql-account':{
  steps:{
   gl:['Open SQL Account','Go to GL → Maintain Account','Right-click any column title','Choose Grid Export → Export to Microsoft Excel'],
   suppliers:['Go to GL → Maintain Supplier (or Supplier → Maintain Supplier)','Right-click any column title','Choose Grid Export → Export to Microsoft Excel'],
   customers:['Go to GL → Maintain Customer (or Customer → Maintain Customer)','Right-click any column title','Choose Grid Export → Export to Microsoft Excel'],
   tax:['Open the Maintain Tax list','Right-click any column title','Choose Grid Export → Export to Microsoft Excel'],
  },
  tip:'If you see a tree instead of a list, expand all groups first so every account is exported.',
 },
 autocount:{
  steps:{
   gl:['Open AutoCount','Go to G/L → Account Maintenance','Right-click any column title','Choose Export to Excel'],
   suppliers:['Go to A/P → Creditor Maintenance','Right-click any column title','Choose Export to Excel'],
   customers:['Go to A/R → Debtor Maintenance','Right-click any column title','Choose Export to Excel'],
   tax:['Go to General Maintenance → Tax Code Maintenance','Right-click any column title','Choose Export to Excel'],
  },
  tip:'No Export option? Your user needs the "Allow Export Grid Content" access right (General Maintenance → User Maintenance → Access Rights).',
 },
 xero:{
  steps:{
   gl:['Log in to Xero','Go to Accounting → Chart of accounts','Click Export'],
   suppliers:['Go to Contacts → Suppliers','Click Export'],
   customers:['Go to Contacts → Customers','Click Export'],
   tax:['Go to Accounting → Advanced → Tax rates','If there is no Export button, skip this one. It is optional.'],
  },
 },
 quickbooks:{
  steps:{
   gl:['First turn on account numbers: Settings ⚙ → Account and settings → Advanced → Chart of accounts → Enable account numbers','Go to Reports → Standard reports','Open Account List','Click the export icon → Export to Excel'],
   suppliers:['Go to Reports → Standard reports','Open Vendor Contact List (Supplier Contact List outside the US)','Click the export icon → Export to Excel'],
   customers:['Go to Reports → Standard reports','Open Customer Contact List','Click the export icon → Export to Excel'],
   tax:['Optional. Skip if your QuickBooks has no tax code list to export.'],
  },
 },
 bukku:{
  steps:{
   gl:['Log in to Bukku','Go to Control Panel → Backup Data','Download Accounts (chart of accounts)'],
   suppliers:['Go to Control Panel → Backup Data','Download Contacts','The file has customers and suppliers together. Upload it here for both.'],
   customers:['Go to Control Panel → Backup Data','Download Contacts','Upload the same file here as well.'],
   tax:['Optional. Skip if you cannot find a tax code export.'],
  },
 },
 'generic-journal':{
  steps:{
   gl:['Open the Chart of Accounts or Account list','Look for Export, Excel or Print → Excel','Save it as Excel or CSV'],
   suppliers:['Open the Supplier or Creditor list','Look for Export or Excel'],
   customers:['Open the Customer or Debtor list','Look for Export or Excel'],
   tax:['Optional. Export the tax code list if your software has one.'],
  },
 },
}
