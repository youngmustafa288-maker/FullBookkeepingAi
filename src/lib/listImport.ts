import {csvGrid} from '../bookkeeping/opening.mjs'

/** Reads lists exported from accounting software (chart of accounts, suppliers, customers, tax codes). */
export type ListKind='gl'|'suppliers'|'customers'|'tax'
export const listKinds:{id:ListKind;label:string;how:string}[]=[
 {id:'gl',label:'Chart of accounts',how:'GL codes with name and type'},
 {id:'suppliers',label:'Supplier list',how:'Creditor codes and names'},
 {id:'customers',label:'Customer list',how:'Debtor codes and names'},
 {id:'tax',label:'Tax codes',how:'Optional · SST codes and rates'},
]

const cell=(v:unknown):string=>{
 if(v==null)return ''
 if(v instanceof Date)return v.toISOString().slice(0,10)
 if(typeof v==='object'){
  const o=v as Record<string,unknown>
  if('result' in o)return cell(o.result)
  if('richText' in o)return (o.richText as {text:string}[]).map(t=>t.text).join('')
  if('text' in o)return String(o.text)
  return ''
 }
 return String(v).trim()
}

export async function readGrid(file:File):Promise<string[][]>{
 if(!file.size||file.size>5_000_000)throw Error('Choose a CSV or Excel file under 5 MB.')
 const ext=file.name.toLowerCase().split('.').pop()
 const bytes=await file.arrayBuffer()
 if(ext==='csv'||ext==='txt')return csvGrid(new TextDecoder().decode(bytes)).filter(r=>r.some(c=>c.trim()))
 if(ext!=='xlsx')throw Error('Use CSV or Excel (.xlsx). Old .xls files: open and save as .xlsx first.')
 const ExcelJS=(await import('exceljs')).default
 const book=new ExcelJS.Workbook()
 await book.xlsx.load(new Uint8Array(bytes) as unknown as Parameters<typeof book.xlsx.load>[0])
 const sheet=book.worksheets[0];if(!sheet)throw Error('The workbook is empty.')
 const grid:string[][]=[]
 sheet.eachRow(row=>{const cells:string[]=[];for(let c=1;c<=Math.min(30,row.cellCount);c++)cells.push(cell(row.getCell(c).value));if(cells.some(Boolean))grid.push(cells)})
 return grid.slice(0,5000)
}

/** Finds the header row and the code / name / type / rate columns. */
export function guessColumns(grid:string[][]){
 const headerAt=Math.max(0,grid.slice(0,10).findIndex(r=>r.some(c=>/code|account|name|description/i.test(c))))
 const head=(grid[headerAt]||[]).map(h=>h.toLowerCase())
 const find=(re:RegExp,not?:RegExp)=>head.findIndex(h=>re.test(h)&&!(not&&not.test(h)))
 let code=find(/code|acc(ount)?\s*no|^no\.?$|^id$/,/tax|parent|currency/)
 let name=find(/name|description|title|company/,/short|code/)
 if(code<0)code=0
 if(name<0||name===code)name=code===0?1:0
 return {headerAt,code,name,type:find(/type|class|category|group/),rate:find(/rate|%/)}
}

const typeWords:[RegExp,string][]=[[/asset|bank|cash|receivable|debtor|inventory|stock|prepaid|deposit|equipment/i,'Asset'],[/liabilit|payable|creditor|accrued|loan|tax|sst|gst|deferred/i,'Liability'],[/equity|capital|retained|reserve|drawing/i,'Equity'],[/revenue|income|sales|turnover/i,'Revenue'],[/expense|cost|purchase|cogs|depreciation|charges|salar/i,'Expense']]
/** Plain GL type from the software's type text, or from the account name if no type column. */
export function glType(typeText:string,name:string){
 for(const [re,t] of typeWords)if(re.test(typeText))return t
 for(const [re,t] of typeWords)if(re.test(name))return t
 return 'Expense'
}

export function rowsFrom(grid:string[][],cols:ReturnType<typeof guessColumns>){
 return grid.slice(cols.headerAt+1).map(r=>({code:(r[cols.code]||'').trim(),name:(r[cols.name]||'').trim(),type:cols.type>=0?(r[cols.type]||'').trim():'',rate:cols.rate>=0?(r[cols.rate]||'').trim():''})).filter(r=>r.code&&r.name&&!/^total/i.test(r.code))
}

const esc=(s:string)=>s.replace(/\|/g,'/')
export function glTable(rows:{code:string;name:string;type:string}[]){
 return ['| Code | Name | Type | Active |','|---|---|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} | ${glType(r.type,r.name)} | yes |`)].join('\n')
}
export function partyTable(rows:{code:string;name:string}[]){
 return ['| Code | Name |','|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} |`)].join('\n')
}
export function taxTable(rows:{code:string;name:string;rate:string}[]){
 return ['| Code | Description | Rate |','|---|---|---|',...rows.map(r=>`| ${esc(r.code)} | ${esc(r.name)} | ${esc(r.rate)} |`)].join('\n')
}

/** Key accounts the AI needs, with words to spot them in an uploaded chart. */
export const keyAccounts=[
 {id:'bank',label:'Main bank account',re:/bank|current account|maybank|cimb|public bank|rhb|hong leong|ambank/i,type:'Asset',required:true},
 {id:'debtors',label:'Trade debtors',re:/trade (debtors|receivable)|accounts receivable|debtors control/i,type:'Asset',required:true},
 {id:'creditors',label:'Trade creditors',re:/trade (creditors|payable)|accounts payable|creditors control/i,type:'Liability',required:true},
 {id:'sales',label:'Sales',re:/^sales|revenue/i,type:'Revenue',required:true},
 {id:'purchases',label:'Purchases',re:/^purchase|cost of (sales|goods)/i,type:'Expense',required:true},
 {id:'sst',label:'SST payable',re:/sst|service tax|sales tax|gst/i,type:'Liability',required:false},
 {id:'charges',label:'Bank charges',re:/bank charge|bank fee/i,type:'Expense',required:false},
 {id:'claims',label:'Staff claims payable',re:/claim|accrued|other payable/i,type:'Liability',required:false},
] as const
export function readKeyAccounts(text:string){
 const out:Record<string,string>={}
 for(const k of keyAccounts){const m=text.match(new RegExp(`^-\\s*${k.label}:\\s*([^\\s(]+)`,'mi'));if(m)out[k.id]=m[1]}
 return out
}
export function keyAccountsBody(map:Record<string,string>){
 return ['AI uses these for the standard sides of an entry.','',...keyAccounts.filter(k=>map[k.id]).map(k=>`- ${k.label}: ${map[k.id]}`)].join('\n')
}
