import test from 'node:test'
import assert from 'node:assert/strict'
import {applyAction,newState} from '../src/bookkeeping/engine.mjs'
import {periodWarnings} from '../server/period-check.mjs'

test('rules can change while a period is closed, other policies cannot',()=>{
 const s={...newState(),closedThrough:'2026-10-31',contexts:{profile:'',vendors:'',glCodes:'',policies:'# Policies\n- cash basis\n\n## Rules\n- Grab is travel'}}
 const next=applyAction(s,{id:'a1',type:'context',payload:{slot:'policies',content:'# Policies\n- cash basis\n\n## Rules\n- Grab is travel\n- Shell is fuel'}})
 assert.match(next.contexts.policies,/Shell is fuel/)
 assert.throws(()=>applyAction(s,{id:'a2',type:'context',payload:{slot:'policies',content:'# Policies\n- accrual basis\n\n## Rules\n- Grab is travel'}}),/Reopen/)
})

test('old documents keep their month; locked, future and very old dates are flagged',()=>{
 const doc=date=>({type:'document',payload:{date}})
 assert.deepEqual(periodWarnings([doc('2026-10-15')],'2026-12-11','2026-09-30'),[])
 assert.match(periodWarnings([doc('2026-09-03')],'2026-12-11','2026-09-30')[0],/locked/)
 assert.match(periodWarnings([doc('2026-12-20')],'2026-12-11',null)[0],/after today/)
 assert.match(periodWarnings([doc('2025-11-01')],'2026-12-11',null)[0],/year old/)
})

