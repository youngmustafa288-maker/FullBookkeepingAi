/** Reading a list of invoices still unpaid on the opening date. */
export type Row={kind:'sales-invoice'|'purchase-invoice';reference:string;party:string;date:string;dueDate:string;amount:string}
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']

/** "2026-11-12", "12/11/2026", "12-11-26" or "12 Nov 2026" → "2026-11-12" ('' when unreadable). */
export function isoDate(value:string){
 const v=value.trim()
 let m=v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);if(m)return `${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`
 m=v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);if(m)return `${m[3].length===2?'20'+m[3]:m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`
 m=v.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s-]+(\d{4})$/i);if(m&&months.includes(m[2].toLowerCase()))return `${m[3]}-${String(months.indexOf(m[2].toLowerCase())+1).padStart(2,'0')}-${m[1].padStart(2,'0')}`
 return ''
}

/** Reads a list of unpaid invoices: Type, Number, Customer/Supplier, Date, Due date, Amount. */
export function readOpenInvoices(grid:string[][]):{rows:Row[];problems:string[]}{
 const at=grid.findIndex((r,i)=>i<15&&r.some(c=>/amount|balance|outstanding/i.test(c))&&r.some(c=>/number|no\b|ref|invoice/i.test(c)))
 if(at<0)throw Error('Needs columns: Type, Number, Customer/Supplier, Date, Amount. Download the template.')
 const head=grid[at].map(c=>c.toLowerCase().trim())
 const col=(re:RegExp,skip=-1)=>head.findIndex((c,i)=>i!==skip&&re.test(c))
 const type=col(/^type|kind|sales|purchase/),num=col(/number|^no\b|ref|^invoice/),party=col(/customer|supplier|party|name|debtor|creditor/)
 const due=col(/due/),day=col(/date/,due),amount=col(/outstanding|balance|amount/)
 if([num,party,day,amount].some(i=>i<0))throw Error('Needs columns: Type, Number, Customer/Supplier, Date, Amount. Download the template.')
 const rows:Row[]=[],problems:string[]=[]
 grid.slice(at+1).forEach((r,i)=>{
  const n=at+i+2,get=(c:number)=>c>=0?String(r[c]||'').trim():''
  if(!get(num)&&!get(amount))return
  if(/^(grand\s*)?totals?$/i.test(get(num)||get(type)))return
  const t=get(type)||head[party]||''
  const kind=/purchase|supplier|creditor|payable|\bap\b|bill/i.test(t)?'purchase-invoice':/sale|customer|debtor|receivable|\bar\b/i.test(t)?'sales-invoice':null
  const date=isoDate(get(day)),dueDate=due>=0?isoDate(get(due)):'',value=get(amount).replace(/[^\d.-]/g,'')
  if(!kind)return problems.push(`Row ${n}: type must be Sales or Purchase.`)
  if(!get(num)||!get(party))return problems.push(`Row ${n}: number and customer/supplier are needed.`)
  if(!date)return problems.push(`Row ${n}: date "${get(day)}" isn't readable. Use 2026-11-12 or 12/11/2026.`)
  if(!(Number(value)>0))return problems.push(`Row ${n}: amount must be more than zero.`)
  rows.push({kind,reference:get(num),party:get(party),date,dueDate,amount:Number(value).toFixed(2)})
 })
 return {rows,problems}
}
