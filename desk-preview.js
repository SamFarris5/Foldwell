import {steps,clean,build,qa,letter} from './desk-code/core.mjs'
export const sample={business:'Juniper Home Services',industry:'Plumbing',contact:'Taylor Example',email:'taylor@example.invalid',phone:'2145550100',location:'Frisco and McKinney, TX',area:'469',hours:'Monday through Friday, 8 am to 5 pm. Closed on holidays.',zone:'America/Chicago',services:'Faucet replacement and drain clearing. No gas work.',pricing:'Free estimates. A technician confirms pricing.',faq:'Do you work weekends? No, we return calls on Monday.',name:'Avery',tone:'Warm and direct',voice:'Tamsin',emergency:'Refer immediate danger to emergency services. Never promise dispatch.',transfer:'Offer the office during working hours only.',destination:'+12145550101',calendar:'Google Calendar',duration:'30',rules:'One business day of notice. Request confirmation.',followup:'Collect the preferred callback time.',notes:''}
const a={plan:'Managed',sub:'demo_sample',status:'active',enabled:true,monthly:399,minutes:750,paid:89800,stage:'Awaiting setup',version:0,activity:[]}
const db={accounts:[a],admin:false,steps,paused:false,tasks:[{kind:'welcome',sub:a.sub,due:Date.now()/1000,draft:letter('welcome')}]}
export async function simulate(path,opts){
 const op=path.split('/').pop()
 const input=JSON.parse(opts?.body||'{}')
 if(op==='switch')db.admin=!db.admin
 if(op==='pause')db.paused=input.pause
 if(op==='submit'){
  try{a.profile=clean(input.profile)}catch{return Response.json({error:'Review your entries, including the area code and phone numbers.'},{status:400})}
  a.config=build(a.profile,a.plan);a.checks=qa(a.profile,a.config)
  a.stage=Object.values(a.checks).every(Boolean)?'Owner review':'Checks failed'
  db.tasks=[{kind:a.stage,sub:a.sub,due:Date.now()/1000}]
  a.version++
 }
 if(op==='review'){
  if(input.decision==='Approve draft')a.stage='Customer review'
  if(input.decision==='Request edits')a.stage='Changes requested'
  if(['Hold','Resume'].includes(input.decision))a.hold=input.decision==='Hold'
  a.enabled=!a.hold
 }
 if(op==='confirm')a.stage='Provider testing required'
 return Response.json(db)
}
