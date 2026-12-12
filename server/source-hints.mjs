/** Clues about who paid, found by code so the AI doesn't miss them:
 *  - notes written on the document ("Staff Claim #SC-02 (Mei Ling)", "Director paid", "Petty cash")
 *  - the card's last 4 digits
 *  - an unmatched bank debit for the same total, which proves the company paid from the bank. */
const payerNote=/(staff\s*claim|claim\s*#|director\s*(paid|claim)|paid\s*by\s*director|petty\s*cash|reimburse)/i
const money=/(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})\b/g
export function sourceHints(text,bankRows=[],matchedBankIds=new Set()){
 const hints=[]
 const source=String(text||'')
 const lines=source.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
 const notes=[...new Set(lines.filter(l=>payerNote.test(l)&&l.length<=80))].slice(0,3)
 for(const n of notes)hints.push(`Note on the document: "${n}".`)
 const card=source.match(/(?:\*{2,}|x{3,}|ending\s*(?:in\s*)?)\s*(\d{4})\b/i)?.[1]
 if(card)hints.push(`Card last 4 digits: ${card}.`)
 // Totals printed on total/paid lines, in sen.
 const totals=new Set()
 for(const l of lines)if(/total|paid|amount|jumlah|grand/i.test(l))for(const m of l.matchAll(money))totals.add(Number(m[1].replace(/,/g,''))*100+Number(m[2]))
 const debits=(bankRows||[]).filter(b=>b.amount<0&&!matchedBankIds.has(b.id)&&totals.has(-b.amount)).slice(0,3)
 for(const b of debits)hints.push(`Unmatched bank debit ${b.date} "${b.reference}" for ${(-b.amount/100).toFixed(2)} in account ${b.account}. If its date is within 7 days of the document, the company paid from that bank.`)
 return hints
}
