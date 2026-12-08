import test from 'node:test'
import assert from 'node:assert/strict'
import {prepareJournal} from '../src/bookkeeping/ledger.mjs'
import {minor} from '../src/bookkeeping/engine.mjs'

test('blank debit/credit from AI drafts counts as zero', () => {
  const state = {
    contexts: {glCodes: '| Code | Name | Type | Active |\n|---|---|---|---|\n| 1100 | Trade Receivables | Asset | yes |\n| 4000 | Sales | Revenue | yes |\n| 4100 | Delivery Income | Revenue | yes |'},
    documents: [{id: 'd1', status: 'approved', date: '2026-11-17', currency: 'MYR', amount: 94000}],
    journals: []
  }
  const j = prepareJournal(state, {
    kind: 'document', sourceDocumentId: 'd1', reference: 'INV-2611-003', evidence: 'invoice', date: '2026-11-17',
    lines: [{code: '1100', debit: '940.00', credit: ''}, {code: '4000', debit: '', credit: '880.00'}, {code: '4100', debit: ' ', credit: '60.00'}]
  }, minor)
  assert.equal(j.lines.length, 3)
})
