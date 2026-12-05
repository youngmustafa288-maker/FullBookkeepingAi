import test from 'node:test'
import assert from 'node:assert/strict'
import {newState,applyAction} from '../src/bookkeeping/engine.mjs'
import {trialBalance} from '../src/bookkeeping/ledger.mjs'

const chart = `| Code | Name | Type | Active |
|---|---|---|---|
| 1000 | Bank | Asset | yes |
| 1500 | Prepaid expenses | Asset | yes |
| 2100 | Trade payables | Liability | yes |
| 2210 | Accrued expenses | Liability | yes |
| 6310 | Water | Expense | yes |
| 6500 | Insurance | Expense | yes |`

function book() {
  let state = newState(), n = 0
  const act = (type, payload) => { state = applyAction(state, {id: `t${++n}`, type, payload}, 'Reviewer', '2026-12-05T00:00:00.000Z'); return state }
  act('context', {slot: 'glCodes', content: chart})
  return {act, get state() { return state }}
}

test('month-end adjustment journals need no source document and balance', () => {
  const b = book()
  b.act('journal', {kind: 'adjustment', reference: 'ACC-WATER-2026-11', date: '2026-11-30', currency: 'MYR', evidence: 'Estimate from last 3 bills', lines: [{code: '6310', debit: '180.00'}, {code: '2210', credit: '180.00'}]})
  b.act('journal', {kind: 'adjustment', reference: 'REV-WATER-2026-12', date: '2026-12-01', currency: 'MYR', evidence: 'Reversal', lines: [{code: '2210', debit: '180.00'}, {code: '6310', credit: '180.00'}]})
  assert.equal(b.state.journals.length, 2)
  assert.equal(trialBalance(b.state, '2026-11-30').rows.find(r => r.code === '6310').debit, 18000)
  assert.throws(() => b.act('journal', {kind: 'adjustment', reference: 'BAD', date: '2026-11-30', currency: 'MYR', evidence: 'x', sourceDocumentId: 'doc1', lines: [{code: '6310', debit: '1.00'}, {code: '2210', credit: '1.00'}]}), /cannot be linked/)
})

test('adjustment journals cannot touch mapped control accounts', () => {
  const b = book()
  b.act('control-map', {role: 'supplier', code: '2100'})
  assert.throws(() => b.act('journal', {kind: 'adjustment', reference: 'X', date: '2026-11-30', currency: 'MYR', evidence: 'x', lines: [{code: '6310', debit: '10.00'}, {code: '2100', credit: '10.00'}]}), /control account 2100/)
})

test('schedules are validated, saved and removed', () => {
  const b = book()
  b.act('schedule', {schedule: {name: 'Fire insurance', kind: 'prepayment', debit: '6500', credit: '1500', monthly: '500.00', months: 12, startMonth: '2026-04'}})
  assert.equal(b.state.schedules[0].monthly, 50000)
  assert.throws(() => b.act('schedule', {schedule: {name: 'Bad', kind: 'prepayment', debit: '9999', credit: '1500', monthly: '1.00', months: 1, startMonth: '2026-04'}}), /9999/)
  b.act('schedule', {remove: b.state.schedules[0].id})
  assert.equal(b.state.schedules.length, 0)
})

test('exports record approved documents only', () => {
  const b = book()
  b.act('document', {kind: 'purchase-invoice', reference: 'INV-1', party: 'TNB', date: '2026-11-15', currency: 'MYR', amount: '100.00', evidence: 'bill.pdf'})
  const id = b.state.documents[0].id
  assert.throws(() => b.act('export', {software: 'sql-account', documentIds: [id]}), /approved/)
  b.act('approve', {documentId: id})
  b.act('export', {software: 'sql-account', documentIds: [id], files: ['SuriaRetail_2026-11_bills.xlsx']})
  assert.deepEqual(b.state.exports[0].documentIds, [id])
})
