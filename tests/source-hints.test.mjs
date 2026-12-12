import test from 'node:test'
import assert from 'node:assert/strict'
import {sourceHints} from '../server/source-hints.mjs'

const receipt='Staff Claim #SC-02 (Mei Ling)\nHANDY HARDWARE MART SDN BHD\nTOTAL PAID (RM) 89.40\nVISA DEBIT ****3165'
test('finds the note and the card digits',()=>{
 const h=sourceHints(receipt)
 assert.equal(h.length,2);assert.match(h[0],/Mei Ling/);assert.match(h[1],/3165/)
})
test('a bank debit for the same total is pointed out',()=>{
 const rows=[{id:'b1',account:'1010-00',date:'2026-10-08',amount:-8940,reference:'HHM-8829'},{id:'b2',account:'1010-00',date:'2026-10-09',amount:245000,reference:'ABC-INV-101'}]
 const h=sourceHints(receipt,rows)
 assert.equal(h.length,3);assert.match(h[2],/HHM-8829/)
 assert.equal(sourceHints(receipt,rows,new Set(['b1'])).length,2,'an already matched line is not offered')
})
test('a receipt with no note gives only the card',()=>{
 assert.deepEqual(sourceHints('GREEN GROCER MARKET\nVISA DEBIT ****3938'),['Card last 4 digits: 3938.'])
})
