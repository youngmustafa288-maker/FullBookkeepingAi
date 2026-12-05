import {openAmount} from './engine.mjs'

const settleable = new Set(['sales-invoice','purchase-invoice','customer-receipt','supplier-payment','employee-claim','employee-reimbursement'])
const norm = value => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim()

// Pick only the records the AI needs for one request, so cost does not grow with the client's history.
// Kept: open invoices and payments, documents still in review, documents whose party or reference
// appears in the source, documents named in pending cases, and the most recent documents.
export function scopeRecords(state, sourceText = '', {recent = 150, maxBankRows = 300} = {}) {
  const docs = state.documents || []
  const text = norm(sourceText)
  const pending = JSON.stringify((state.cases || []).filter(c => c.status === 'pending'))
  const keep = new Set()
  const mentioned = d => {
    const party = norm(d.party), ref = norm(d.reference)
    return (party.length >= 3 && text.includes(party)) || (ref.length >= 3 && text.includes(ref))
  }
  for (const d of docs) {
    if (d.status !== 'approved') keep.add(d.id)
    else if (settleable.has(d.kind) && openAmount(state, d.id) !== 0) keep.add(d.id)
    if (text && mentioned(d)) keep.add(d.id)
    if (d.id && pending.includes(d.id)) keep.add(d.id)
  }
  for (const d of [...docs].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, recent)) keep.add(d.id)
  // Credit notes and refunds travel with the document they adjust.
  for (const d of docs) if (d.originalId && keep.has(d.originalId)) keep.add(d.id)

  const documents = docs.filter(d => keep.has(d.id))
  const allocations = (state.allocations || []).filter(a => keep.has(a.invoiceId) || keep.has(a.paymentId))
  const allocationIds = new Set(allocations.map(a => a.id))
  const matches = state.matches || []
  const matchedBank = new Set(matches.map(m => m.bankId))
  const keptMatches = matches.filter(m => keep.has(m.documentId))
  const keptMatchBank = new Set(keptMatches.map(m => m.bankId))
  const unmatched = (state.bankRows || []).filter(b => !matchedBank.has(b.id))
    .sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, maxBankRows)
  const bankRows = [...unmatched, ...(state.bankRows || []).filter(b => keptMatchBank.has(b.id))]

  return {
    documents,
    allocations,
    releases: (state.reversals || []).filter(r => allocationIds.has(r.allocationId)),
    goods: (state.goods || []).filter(g => keep.has(g.invoiceId)),
    bankRows,
    matches: keptMatches,
    journals: (state.journals || []).filter(j => keep.has(j.sourceDocumentId)),
    pending_cases: (state.cases || []).filter(c => c.status === 'pending'),
    scope_note: documents.length < docs.length
      ? `Showing ${documents.length} of ${docs.length} documents: open items, items in review, items matching this source, and recent history. Ask if an older record is needed.`
      : 'All records shown.'
  }
}
