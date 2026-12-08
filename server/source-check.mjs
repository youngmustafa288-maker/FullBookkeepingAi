/**
 * Checks the AI's proposed documents against the text read from the file, so a value copied from
 * another record (or a wrong unit, e.g. 2340 for RM23.40) can't be approved without a person.
 * Returns short warnings; an empty list means every checked value is on the document.
 */
const flat=t=>String(t||'').toLowerCase().replace(/,/g,'')
const alnum=t=>String(t||'').toLowerCase().replace(/[^a-z0-9]/g,'')

function amountOnDocument(text,amount){
 const n=Number(String(amount??'').replace(/,/g,''))
 if(!Number.isFinite(n)||n<=0)return true
 const src=flat(text)
 const forms=[...new Set([n.toFixed(2),String(n)])]
 return forms.some(f=>new RegExp(`(^|[^0-9.])${f.replace('.','\\.')}($|[^0-9])`).test(src))
}

export function sourceWarnings(actions,text){
 const source=String(text||'')
 if(source.replace(/\s/g,'').length<20)return []
 const out=[]
 for(const a of Array.isArray(actions)?actions:[]){
  if(a?.type!=='document')continue
  const p=a.payload||{}
  if(!amountOnDocument(source,p.amount))out.push(`Amount ${p.amount} isn't on the document`)
  const ref=alnum(p.reference)
  if(ref.length>=3&&!alnum(source).includes(ref))out.push(`Reference ${p.reference} isn't on the document`)
 }
 return out
}
