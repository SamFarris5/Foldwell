import {DatabaseSync} from 'node:sqlite'
import {strict as assert} from 'node:assert'
import {createHmac} from 'node:crypto'
import {onRequest} from '../functions/api/front/[action].js'
import {onRequest as pilot} from '../functions/api/auth/google/[action].js'
import {owner,site,plans,fields,vault,letter,nonce} from '../desk-code/core.mjs'
const db=new DatabaseSync(':memory:')
const d1={prepare(sql){
 let args=[]
 return {bind(...v){args=v;return this},run(){return {meta:db.prepare(sql).run(...args)}},first(){return db.prepare(sql).get(...args)},all(){return {results:db.prepare(sql).all(...args)}}}
},batch(x){return x.map(y=>y.run())}}

import {sample} from '../desk-preview.js'
import {resumeSimulation} from '../desk-code/recovery.mjs'
const order={sub:'test_one',profile:sample,plan:'Starter',voiceId:'example',customerApproved:true,draftApproved:true,paid:true,active:true,numberApproval:true,finalApproval:true,budgetCents:200}
const tally={llm:0,agent:0,publish:0,number:0}
let runs=0
const provider={simulated:true,tools:[],
 llm:async()=>({llm_id:'fake'+(++tally.llm),secret:'never-store'}),
 agent:async()=>({agent_id:'agent'+(++tally.agent)}),
 publish:async()=>++tally.publish,
 number:async()=>{tally.number++;return {phone_number:'+14695550123'}},
 test:async()=>{if(++runs<3)throw Object.assign(Error('busy'),{status:503})
 return {hours:true,pricing:true,unknown:true,callback:true,disclosure:true,escalation:true}}
}
const run=(o=order,p=provider,gate=async()=>o)=>resumeSimulation(d1,o,p,gate)
assert.equal((await run({...order,budgetCents:undefined})).stage,'Awaiting authorization')
assert.equal(runs,3)
assert.equal(tally.publish,0)
assert.equal((await run()).stage,'Simulated delivery')
await run()
assert.deepEqual(tally,{llm:1,agent:1,publish:1,number:1})
assert(!JSON.stringify(db.prepare('SELECT * FROM fw_sim_steps').all()).includes('never-store'))
await assert.rejects(run({...order,voiceId:'changed'}),{status:409})
await assert.rejects(run(order,provider,async()=>({...order,active:false})),{status:403})
const other={...order,sub:'test_two'}
let attempts=0
const ambiguous={...provider,number:async()=>{attempts++;throw Error('timeout')}}
await assert.rejects(run(other,ambiguous),/timeout/)
await assert.rejects(run(other,ambiguous),/Reconcile number/)
assert.equal(attempts,1)
let paused=false
const stop={...order,sub:'test_three'}
await assert.rejects(run(stop,{...provider,publish:async()=>{paused=true;return 1}},async()=>({...stop,paused})),{status:403})
assert.equal(tally.number,1)
const race={...order,sub:'test_four'}
await Promise.allSettled([run(race),run(race)])
assert.equal(tally.number,2)
console.log('PASS mock recovery, lost response, approval resumption, budget, pause and concurrent attempts')
