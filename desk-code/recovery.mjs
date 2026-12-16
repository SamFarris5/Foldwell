// Offline only. One immutable configuration per subscription.
// Persist a claim BEFORE each external write. Never replay an ambiguous write.
import {rehearse} from './provider.mjs'
import {hash,check,nonce} from './core.mjs'
export async function resumeSimulation(db,order,provider,readGate){
 check(provider.simulated===true&&typeof readGate==='function'&&order.sub,403)
 const sub=order.sub
 const revision=await hash(JSON.stringify([order.profile,order.plan,order.voiceId,provider.tools]))
 const sql=(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s)
 await sql('CREATE TABLE IF NOT EXISTS fw_sim_steps(sub TEXT,step TEXT,revision TEXT,claim TEXT,receipt TEXT,PRIMARY KEY(sub,step))').run()
 const gate=async paidStep=>{
  const g=await readGate(sub)
  check(g?.sub===sub&&g.active===true&&g.paid===true&&!g.hold&&!g.paused&&g.customerApproved===true&&g.draftApproved===true,403)
  check(await hash(JSON.stringify([g.profile,g.plan,g.voiceId,provider.tools]))===revision,409)
  if(paidStep)check(g.finalApproval===true&&g.numberApproval===true&&Number.isSafeInteger(g.budgetCents)&&g.budgetCents>=200,403)
 }
 const wrapped={simulated:true,tools:provider.tools}
 for(const step of ['llm','agent','publish','number']){
  wrapped[step]=async payload=>{
   await gate(step==='publish'||step==='number')
   const claim=nonce()
   const row=await sql('INSERT OR IGNORE INTO fw_sim_steps(sub,step,revision,claim) VALUES(?,?,?,?)',sub,step,revision,claim).run()
   if(!row.meta.changes){
    const old=await sql('SELECT revision,receipt FROM fw_sim_steps WHERE sub=? AND step=?',sub,step).first()
    check(old?.revision===revision,409)
    if(!old.receipt)throw Object.assign(new Error('Reconcile '+step+' before retry'),{status:409,step})
    return JSON.parse(old.receipt)
   }
   const result=await provider[step](payload)
   // Store only object identifiers, never raw vendor responses or prompt content.
   const field={llm:'llm_id',agent:'agent_id',number:'phone_number'}[step]
   check(field?typeof result?.[field]==='string'&&result[field].length>0:Number.isInteger(result)&&result>=0,503)
   const receipt=field?{[field]:result[field]}:result
   const saved=await sql('UPDATE fw_sim_steps SET receipt=? WHERE sub=? AND step=? AND claim=? AND receipt IS NULL',JSON.stringify(receipt),sub,step,claim).run()
   check(saved.meta.changes===1,409)
   return receipt
  }
 }
 wrapped.test=async id=>{
  await gate(false)
  // Only the mock read-only QA fixture may be retried automatically.
  for(let n=0;n<3;n++){
   try{return await provider.test(id)}catch(err){
    if(n===2||![429,502,503,504].includes(err.status))throw err
    await new Promise(resolve=>setTimeout(resolve,50*2**n))
    await gate(false)
   }
  }
 }
 const result=await rehearse(order,wrapped,async()=>true)
 if(result.stage==='Simulated delivery')await gate(true)
 return result
}
