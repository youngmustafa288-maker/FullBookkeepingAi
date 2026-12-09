import test from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,newState} from '../src/bookkeeping/engine.mjs'

test('AI rule suggestions are saved, de-duplicated and dismissed', () => {
  let s = newState()
  s = applyAction(s, {id: 'a1', type: 'rule-suggest', payload: {text: 'Gerak Ride is always company card, 6200 Travelling', party: 'Gerak Ride'}})
  s = applyAction(s, {id: 'a2', type: 'rule-suggest', payload: {text: 'gerak ride is always company card, 6200 travelling'}})
  assert.equal(s.ruleSuggestions.length, 1)
  s = applyAction(s, {id: 'a3', type: 'rule-dismiss', payload: {id: s.ruleSuggestions[0].id}})
  assert.equal(s.ruleSuggestions.length, 0)
})
