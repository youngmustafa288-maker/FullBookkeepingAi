/**
 * Reads a bank statement straight from its text (CSV, XLSX text or OCR text of a PDF), without AI.
 * Each line's signed amount comes from the change in the running balance, so Debit/Credit
 * column order does not matter. Returns null when the text does not look like a statement
 * or does not add up; the caller then falls back to AI.
 */
const DATE=/^\W*(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b|^\W*(\d{4})-(\d{2})-(\d{2})\b/
const NUM=/-?\(?\d{1,3}(?:,\d{3})*(?:\.\d{1,2})|-?\(?\d+(?:\.\d{1,2})/g
const CELLNUM=/^\(?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\)?$/
/** Cells of a tab- or comma-separated row (quotes respected), or null for a plain text line. */
function splitCells(line,sep){
 if(!sep||!line.includes(sep))return null
 const out=[];let cur='',q=false
 for(const ch of line){if(ch==='"'){q=!q;continue}if(ch===sep&&!q){out.push(cur.trim());cur='';continue}cur+=ch}
 out.push(cur.trim());return out
}
const cents=s=>{const neg=/^-|^\(/.test(s);const v=Math.round(Number(s.replace(/[(),-]/g,''))*100);return neg?-v:v}

function isoDate(m){
 if(m[4])return `${m[4]}-${m[5]}-${m[6]}`
 const y=m[3].length===2?`20${m[3]}`:m[3]
 return `${y}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`
}

/** OCR returns JSON; turn statement rows in it back into plain lines ("date description amounts balance"). */
function linesFromJson(text){
 const body=text.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'')
 if(!/^[[{]/.test(body))return null
 let data;try{data=JSON.parse(body)}catch{return null}
 const money=v=>typeof v==='number'&&Number.isFinite(v)?v.toFixed(2):typeof v==='string'&&/^\(?-?[\d,]+(\.\d+)?\)?$/.test(v.trim())&&/\d/.test(v)?(v.trim().startsWith('(')?'-':'')+Number(v.replace(/[(),]/g,'')).toFixed(2):null
 const lines=[]
 const walk=node=>{
  if(Array.isArray(node)){node.forEach(walk);return}
  if(!node||typeof node!=='object')return
  const entries=Object.entries(node)
  const date=entries.map(([,v])=>v).find(v=>typeof v==='string'&&DATE.test(v))
  const balance=entries.find(([k,v])=>/balance/i.test(k)&&!/opening|closing|beginning|ending/i.test(k)&&money(v)!==null)
  if(date&&balance){
   const desc=entries.filter(([k,v])=>typeof v==='string'&&v!==date&&money(v)===null&&/desc|particular|detail|narrat|transaction|reference|remark|payee/i.test(k)).map(([,v])=>v).join(' ')
   const amounts=entries.filter(([k,v])=>k!==balance[0]&&/debit|credit|withdraw|deposit|amount|money|\bdr\b|\bcr\b/i.test(k)&&money(v)!==null&&Number(money(v))!==0).map(([,v])=>money(v))
   lines.push(/opening|beginning|brought forward/i.test(desc)?`OPENING BALANCE ${money(balance[1])}`:/closing|ending|carried forward/i.test(desc)?`CLOSING BALANCE ${money(balance[1])}`:`${date} ${desc} ${amounts.join(' ')} ${money(balance[1])}`)
   return
  }
  for(const [k,v] of entries){
   if(/opening|beginning/i.test(k)&&money(v)!==null)lines.push(`OPENING BALANCE ${money(v)}`)
   else if(/closing|ending/i.test(k)&&money(v)!==null)lines.push(`CLOSING BALANCE ${money(v)}`)
   else if(typeof v==='string'&&/bank/i.test(k+v)&&/bank|berhad|bhd/i.test(v)&&!/statement/i.test(v)&&v.length<80)lines.push(v)
   else if(typeof v==='string'&&/account/i.test(k)&&/^[\d-]{6,}$/.test(v.trim()))lines.push(`Account: ${v.trim()}`)
   else walk(v)
  }
 }
 walk(data)
 // Opening first, closing last, whatever order the JSON had them in.
 const open=lines.filter(l=>l.startsWith('OPENING')),close=lines.filter(l=>l.startsWith('CLOSING')),rest=lines.filter(l=>!/^(OPENING|CLOSING) BALANCE/.test(l))
 return [...rest.filter(l=>!DATE.test(l)),...open.slice(0,1),...rest.filter(l=>DATE.test(l)),...close.slice(0,1)].join('\n')
}

export function parseStatement(text){
 if(typeof text!=='string')return null
 text=linesFromJson(text)??text
 if(!/balance/i.test(text))return null
 const raw=text.split(/\r?\n/).filter(l=>l.trim())
 const lines=raw.map(l=>l.replace(/\|/g,' ').replace(/\t/g,' ').trim())
 // A spreadsheet (Excel text or CSV) has a header row like "Date, Description, Debit, Credit, Balance".
 const header=raw.find(l=>/date/i.test(l)&&/balance/i.test(l))||''
 const sep=header.includes('\t')?'\t':/date\s*",?\s*|date\s*,/i.test(header)?',':''
 let opening=null,closing=null
 const rows=[]
 for(let li=0;li<lines.length;li++){
  const line=lines[li]
  // Balance lines: the last number on the line, decimals or not (Excel gives 48250).
  const nums=[...line.replace(DATE,' ').matchAll(/\(?-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\)?/g)].map(m=>m[0])
  if(/opening balance|beginning balance|balance b\/?f|brought forward|baki awal/i.test(line)&&nums.length){opening=cents(nums[nums.length-1]);continue}
  if(/closing balance|ending balance|balance c\/?f|carried forward|baki akhir/i.test(line)&&nums.length){closing=cents(nums[nums.length-1]);continue}
  // Spreadsheet rows (Excel/CSV): each cell is its own value, so whole-number amounts like 48250 are fine.
  const cells=splitCells(raw[li],sep)
  if(cells){
   const di=cells.findIndex(c=>DATE.test(c));if(di<0)continue
   const nums=cells.filter((c,i)=>i!==di&&CELLNUM.test(c))
   if(nums.length<2)continue
   const description=cells.filter((c,i)=>i!==di&&c&&!CELLNUM.test(c)).join(' ').trim()
   rows.push({date:isoDate(cells[di].match(DATE)),description,balance:cents(nums[nums.length-1]),moved:nums.slice(0,-1).map(cents)})
   continue
  }
  const d=line.match(DATE);if(!d)continue
  const rest=line.slice(d[0].length)
  const amounts=[...rest.matchAll(NUM)].map(m=>m[0]).filter(n=>/\./.test(n)) // money always has decimals; skips years/refs
  if(amounts.length<2)continue
  const description=rest.replace(NUM,' ').replace(/\s+/g,' ').replace(/^[\s,;]+|[\s,;]+$/g,'')
  rows.push({date:isoDate(d),description,balance:cents(amounts[amounts.length-1]),moved:amounts.slice(0,-1).map(cents)})
 }
 if(rows.length<2)return null
 const start=opening??null
 if(start===null)return null
 let prev=start
 const out=[],warnings=[],perDay={}
 for(const r of rows){
  const amount=r.balance-prev
  if(amount===0||!r.moved.some(m=>Math.abs(m)===Math.abs(amount)))return null // the line's own figure must match the balance change
  const n=perDay[r.date]=(perDay[r.date]||0)+1
  out.push({sourceId:`${r.date}:${n}:${amount}`,date:r.date,amount,reference:r.description.slice(0,140)})
  if(/\bDR\b/.test(r.description)&&amount>0)warnings.push(`${r.date.slice(8)}/${r.date.slice(5,7)} ${r.description}: says DR but money came in`)
  if(/\bCR\b/.test(r.description)&&amount<0)warnings.push(`${r.date.slice(8)}/${r.date.slice(5,7)} ${r.description}: says CR but money went out`)
  prev=r.balance
 }
 if(closing!==null&&closing!==prev)return null
 const accountNo=text.match(/account(?:\s*(?:no\.?|number))?\s*[:#]?\s*([\d-]{6,})/i)?.[1]||''
 const bank=text.match(/^\s*([A-Z][\w&.' ]*\bBank\b[\w&.' ]*|Bank\s+[A-Z][\w&.' ]*)$/mi)?.[1]?.trim().split(/\s{2,}/)[0]||''
 const currency=text.match(/\b(USD|SGD|CAD|EUR|GBP|AUD|NZD|HKD|CNY|JPY|IDR|THB|PHP|INR|BND|AED)\b/)?.[1]||'MYR'
 return {currency,opening:start,closing:prev,rows:out,warnings,accountNo,bank}
}

const digits=v=>String(v||'').replace(/\D/g,'')
/**
 * The chart's bank account for this statement, or the reason it can't be picked.
 * 1. The account number printed on the statement, when the chart's account name holds it (all digits, or the last 4).
 * 2. The bank's name, when only one bank account in the chart is named like it.
 * 3. The chart's only bank account, unless a statement with a different account number is already filed there.
 * filed: account numbers already imported per GL code.
 */
export function pickBankAccount(chart,bankName,accountNo='',filed={}){
 const banks=chart.filter(a=>a.type==='Asset'&&/bank/i.test(a.name))
 const label=[bankName,accountNo].filter(Boolean).join(' ')||'this bank'
 if(!banks.length)return {code:'',problem:'There is no bank account in the chart of accounts. Add one (e.g. "1020 Bank - Maybank current account") in Client setup, then tap Check again.'}
 const no=digits(accountNo)
 if(no.length>=4){
  const byNumber=banks.filter(a=>{const d=digits(a.name);return d.length>=4&&(d.includes(no)||no.endsWith(d)||d.endsWith(no.slice(-4)))})
  if(byNumber.length===1)return {code:byNumber[0].code,problem:''}
 }
 const words=String(bankName||'').toLowerCase().split(/\W+/).filter(w=>w.length>3&&!['bank','berhad','bhd','islamic'].includes(w))
 const byName=banks.filter(a=>words.some(w=>a.name.toLowerCase().includes(w)))
 const pick=byName.length===1?byName[0]:banks.length===1?banks[0]:null
 if(!pick)return {code:'',problem:`This statement is from ${label}, which doesn't match one bank account in the chart. Put the bank name and account number in the account's name (e.g. "Bank - ${bankName||'Maybank'} ${accountNo||'5140-1234'}") in Client setup, then tap Check again.`}
 const other=(filed[pick.code]||[]).filter(n=>digits(n)&&no&&digits(n)!==no)
 if(other.length)return {code:'',problem:`${pick.code} ${pick.name} already has statements for account ${other[0]}, but this one is for ${label}. Add a separate bank account for it in the chart (with its account number in the name), then tap Check again.`}
 return {code:pick.code,problem:''}
}
/** Kept for older callers: the GL code only. */
export function bankGlCode(chart,bankName,accountNo='',filed={}){return pickBankAccount(chart,bankName,accountNo,filed).code}
