/** Notes on a receipt that say who paid ("Staff Claim #SC-02 (Mei Ling)", "Director paid", "Petty cash")
 *  and the card's last 4 digits. Found by code so the AI never asks what the document already shows. */
const payerNote=/(staff\s*claim|claim\s*#|director\s*(paid|claim)|paid\s*by\s*director|petty\s*cash|reimburse)/i
export function sourceHints(text){
 const hints=[]
 const lines=String(text||'').split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
 const notes=[...new Set(lines.filter(l=>payerNote.test(l)&&l.length<=80))].slice(0,3)
 for(const n of notes)hints.push(`Note on the document: "${n}". It says who paid.`)
 const card=String(text||'').match(/(?:\*{2,}|x{3,}|ending\s*(?:in\s*)?)\s*(\d{4})\b/i)?.[1]
 if(card)hints.push(`Card last 4 digits: ${card}.`)
 return hints
}
