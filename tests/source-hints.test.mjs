import test from 'node:test'
import assert from 'node:assert/strict'
import {sourceHints} from '../server/source-hints.mjs'

test('finds a staff claim note and the card digits',()=>{
 const h=sourceHints('Staff Claim #SC-02 (Mei Ling)\nHANDY HARDWARE MART SDN BHD\nTOTAL PAID 89.40\nVISA DEBIT ****3165')
 assert.equal(h.length,2);assert.match(h[0],/Mei Ling/);assert.match(h[1],/3165/)
})
test('a receipt with no note gives only the card',()=>{
 const h=sourceHints('Weekend Cake Garnish\nGREEN GROCER MARKET\nVISA DEBIT ****3938')
 assert.deepEqual(h,['Card last 4 digits: 3938.'])
})
