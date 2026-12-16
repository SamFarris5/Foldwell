// Offline rehearsal. No HTTP route imports this module. Only injected transports can perform work.
import {build,qa,letter,check} from './core.mjs'
export function retellTransport(token,request){
 const post=async(path,payload)=>{
  check(token&&typeof request==='function',503)
  const result=await request('https://api.retellai.com/'+path,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000),redirect:'error'})
  check(result.ok,503)
  return result.json()
 }
 return {
  llm:body=>post('create-retell-llm',body),
  agent:body=>post('create-agent',body),
  number:body=>post('create-phone-number',body)
 }
}
export async function rehearse(order,provider,lock){
 const {profile:v,plan,sub}=order
 check(provider.simulated===true&&order.paid===true&&order.active===true&&!order.paused&&!order.hold&&['Starter','Managed','Growth'].includes(plan),403)
 const config=build(v,plan)
 check(Object.values(qa(v,config)).every(Boolean)&&order.customerApproved===true&&order.draftApproved===true,409)
 check(await lock(sub),409)
 const {llm_id}=await provider.llm({general_prompt:config.prompt,begin_message:config.greeting,general_tools:[{type:'end_call',name:'end_call',description:'End after confirming the next step.'},...provider.tools]})
 check(llm_id,503)
 const {agent_id}=await provider.agent({response_engine:{type:'retell-llm',llm_id},voice_id:order.voiceId,agent_name:v.business+' • '+v.name,max_call_duration_ms:480000})
 check(agent_id,503)
 const results=await provider.test(agent_id)
 const required=['hours','pricing','unknown','callback','disclosure','escalation',...plan==='Starter'?[]:['book','conflict','move','cancel',...v.destination?['transfer']:[]]]
 const failures=required.filter(k=>results[k]!==true)
 if(failures.length)return {stage:'QA failed',failures,agent_id}
 if(order.finalApproval!==true||order.numberApproval!==true||!Number.isSafeInteger(order.budgetCents)||order.budgetCents<200)return {stage:'Awaiting authorization',agent_id}
 const version=await provider.publish(agent_id)
 check(Number.isInteger(version)&&version>=0,503)
 const {phone_number}=await provider.number({area_code:Number(v.area),inbound_agents:[{agent_id,agent_version:version,weight:1}]})
 check(phone_number?.startsWith('+1'+v.area),503)
 return {stage:'Simulated delivery',agent_id,phone_number,draft:letter('ready',phone_number)}
}
// Standalone rules for the future queue consumer. A held job can never send.
export function eligible(job,account,clock){
 return !!(job.state==='approved'&&job.due<=clock&&account.sub===job.sub&&!account.hold&&account.status==='active'&&(!['welcome','reminder'].includes(job.kind)||!account.profile))
}
