import {mailbox} from './desk-code/notifications.mjs'
import {steps,clean,build,qa} from './desk-code/core.mjs'
export const sample={business:'Juniper Home Services',industry:'Plumbing',contact:'Taylor Example',email:'taylor@example.invalid',phone:'2145550100',location:'Frisco and McKinney, TX',area:'469',hours:'Monday through Friday, 8 am to 5 pm. Closed on holidays.',zone:'America/Chicago',services:'Faucet replacement and drain clearing. No gas work.',pricing:'Free estimates. A technician confirms pricing.',faq:'Do you work weekends? No, we return calls on Monday.',name:'Avery',tone:'Warm and direct',voice:'Tamsin',emergency:'Refer immediate danger to emergency services. Never promise dispatch.',transfer:'Offer the office during working hours only.',destination:'+12145550101',calendar:'Google Calendar',duration:'30',rules:'One business day of notice. Request confirmation.',followup:'Collect the preferred callback time.',notes:''}
const a={plan:'Managed',sub:'demo_sample',status:'active',enabled:true,monthly:399,minutes:750,paid:89800,stage:'Awaiting setup',version:0,activity:[]}
const start=Math.floor(Date.now()/1000)
const db={accounts:[a],admin:false,paused:false,steps,clock:start}
const jobs=[]
function add(kind,hours=0){
 jobs.push({id:'test-'+jobs.length,kind,sub:a.sub,due:db.clock+hours*3600,state:'held'})
}
add('Purchase received');add('welcome');add('reminder',24);add('reminder',72)
function sampleActivity(){
 a.activity=[
 {kind:'call',at:start-1200,seconds:138,cents:27.6,data:{caller:'Jordan Example',number:'(214) 555-0112',summary:'Asked about a faucet replacement in Frisco.',callback:true,transcript:'Caller — Could someone call me after 3 about a dripping kitchen faucet?\nAvery — I can take a message. Is this the best number to reach you?\nCaller — Yes, thank you.'}},
 {kind:'appointment',at:start-3600,seconds:0,cents:0,data:{service:'Drain inspection',time:'Friday, 10 AM Central',status:'Fictional booking'}},
 {kind:'call',at:start-3750,seconds:150,cents:30,data:{caller:'Cameron Example',number:'(469) 555-0103',summary:'Requested a drain inspection.',callback:false,transcript:'Caller — Is Friday morning open?\nAvery — I have 10 AM Central. Would you like that time?\nCaller — Yes, please.'}},
 {kind:'call',at:start-7200,seconds:0,cents:0,data:{caller:'Unknown',number:'(972) 555-0120',summary:'Disconnected before greeting.',missed:true}}
 ]
}
export async function simulate(path,opts){
 const op=path.split('/').pop()
 const input=JSON.parse(opts?.body||'{}')
 if((db.paused||a.hold)&&['submit','confirm'].includes(op)||op==='review'&&input.decision==='Approve draft'&&(db.paused||a.hold||a.stage!=='Owner review'))return Response.json({error:'Setup unavailable.'},{status:409})
 if(op==='switch')db.admin=!db.admin
 if(op==='clock'&&db.admin)db.clock=start+input.hours*3600
 if(op==='examples')sampleActivity()
 if(op==='dismiss'&&db.admin){const job=jobs.find(j=>j.id===input.id);if(job)job.state='dismissed'}
 if(op==='pause')db.paused=input.pause
 if(op==='submit'){
  try{a.profile=clean(input.profile)}catch{return Response.json({error:'Review your entries, including the area code and phone numbers.'},{status:400})}
  a.config=build(a.profile,a.plan);a.checks=qa(a.profile,a.config)
  a.stage=Object.values(a.checks).every(Boolean)?'Owner review':'Checks failed'
  add(a.stage)
  a.version++
 }
 if(op==='review'){
  if(input.decision==='Approve draft')a.stage='Customer review'
  if(input.decision==='Request edits')a.stage='Changes requested'
  if(['Hold','Resume'].includes(input.decision))a.hold=input.decision==='Hold'
  if(['Approve draft','Request edits'].includes(input.decision))add(a.stage)
  a.enabled=!a.hold
 }
 if(op==='confirm'){a.stage='Provider testing required';add(a.stage)}
 return Response.json({...db,hours:(db.clock-start)/3600,tasks:db.admin?mailbox(jobs,[a],db.clock,db.paused):[]})
}
