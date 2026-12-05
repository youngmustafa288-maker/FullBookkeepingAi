import test from 'node:test'
import assert from 'node:assert/strict'
import {scopeRecords} from '../src/bookkeeping/scope.mjs'

const doc = (id, kind, party, reference, amount, date, extra = {}) => ({id, kind, party, reference, amount, currency: 'MYR', date, status: 'approved', ...extra})

function bigState() {
  const documents = []
  for (let i = 0; i < 400; i++) documents.push(doc(`old${i}`, 'expense-receipt', `Shop ${i}`, `R-${i}`, 1000, `2025-01-${String(1 + (i % 28)).padStart(2, '0')}`))
  documents.push(doc('inv1', 'purchase-invoice', 'Kedai Elektrik Jaya', 'INV-4471', 482000, '2024-06-01'))
  documents.push(doc('inv2', 'purchase-invoice', 'Paid Supplier', 'INV-9', 5000, '2024-05-01'))
  documents.push(doc('pay2', 'supplier-payment', 'Paid Supplier', 'PAY-9', 5000, '2024-05-02'))
  documents.push(doc('tnb', 'purchase-invoice', 'TNB', 'BILL-220931', 123640, '2024-04-01'))
  documents.push(doc('tnbPay', 'supplier-payment', 'TNB', 'TNB-PAY', 123640, '2024-04-03'))
  documents.push(doc('draft1', 'expense-receipt', 'Grab', 'GR-1', 3850, '2024-03-01', {status: 'draft'}))
  return {
    documents,
    allocations: [{id: 'a2', invoiceId: 'inv2', paymentId: 'pay2', amount: 5000, date: '2024-05-02'}, {id: 'a3', invoiceId: 'tnb', paymentId: 'tnbPay', amount: 123640, date: '2024-04-03'}],
    reversals: [], goods: [], journals: [{id: 'j1', sourceDocumentId: 'inv1'}],
    bankRows: [{id: 'b1', date: '2024-06-02', amount: -482000}, {id: 'b2', date: '2024-05-02', amount: -5000}],
    matches: [{id: 'm2', bankId: 'b2', documentId: 'pay2'}],
    cases: []
  }
}

test('keeps open items, items in review and recent history, drops old settled items', () => {
  const s = scopeRecords(bigState(), 'unrelated text', {recent: 50})
  const ids = new Set(s.documents.map(d => d.id))
  assert.ok(ids.has('inv1'), 'open invoice kept')
  assert.ok(ids.has('draft1'), 'document in review kept')
  assert.ok(!ids.has('inv2') && !ids.has('pay2'), 'settled pair dropped')
  assert.ok(s.documents.length < 100, 'history trimmed')
  assert.match(s.scope_note, /Showing/)
  assert.deepEqual(s.journals.map(j => j.id), ['j1'])
})

test('keeps settled records when the source mentions the party or reference', () => {
  const s = scopeRecords(bigState(), 'TNB bill BILL-220931 uploaded again', {recent: 10})
  const ids = new Set(s.documents.map(d => d.id))
  assert.ok(ids.has('tnb'), 'mentioned invoice kept for duplicate checks')
  assert.ok(s.allocations.some(a => a.id === 'a3'), 'its allocation travels with it')
})

test('keeps unmatched bank rows and drops rows matched to dropped documents', () => {
  const s = scopeRecords(bigState(), '', {recent: 10})
  const bank = s.bankRows.map(b => b.id)
  assert.ok(bank.includes('b1'))
  assert.ok(!bank.includes('b2'))
})

test('small workspaces are sent whole', () => {
  const state = {documents: [doc('x', 'expense-receipt', 'A', 'R', 100, '2024-01-01')], allocations: [], reversals: [], goods: [], bankRows: [], matches: [], journals: [], cases: []}
  assert.equal(scopeRecords(state).scope_note, 'All records shown.')
})
