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
const env={CALENDAR_DB:d1,FRONT_TEST_PLANS:JSON.stringify(plans),FRONT_STRIPE_READ:nonce(),FRONT_STRIPE_SECRET:nonce(),GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:nonce()}
const link=Object.keys(plans)[2],plan=plans[link],scope='https://www.googleapis.com/auth/calendar.app.created'
let email='',state='active',ip=0
global.fetch=async url=>{
 const path=new URL(url).pathname
 if(path.includes('line_items'))return Response.json({data:plan.prices.map(id=>({quantity:1,price:{id}}))})
 if(path.includes('subscriptions/'))return Response.json({id:path.split('/').pop(),customer:'cus_test',livemode:false,status:state,items:{data:[{quantity:1,price:{id:plan.prices.find(x=>x.includes('6ff')),unit_amount:39900,recurring:{interval:'month',interval_count:1}}}]},latest_invoice:{status:'paid',currency:'usd',billing_reason:'subscription_create',amount_paid:89800,id:'in_'+path.split('/').pop()}})
 if(path.endsWith('/token'))return Response.json({access_token:'fake',refresh_token:'secret-test-only',scope})
 if(path.endsWith('/userinfo'))return Response.json({email,hd:'example.invalid',email_verified:true,sub:'google'})
 if(path.endsWith('/calendars'))return Response.json({id:'calendar-test'})
 throw Error('Unexpected external request')
}
async function req(action,cookie='',data,code=200,headers={}){
 const callback=action.startsWith('callback?')
 const r=await (callback?pilot:onRequest)({env,request:new Request(site+(callback?'/api/auth/google/':'/api/front/')+action,{method:data?'POST':'GET',body:data&&JSON.stringify(data),headers:{Origin:site,'Content-Type':'application/json','CF-Connecting-IP':String(++ip),Cookie:cookie,...headers}})})
 assert.equal(r.status,code,action.split('?')[0])
 return code===303?r:(r.headers.get('Content-Type')||'').includes('json')?r.json():r.text()
}
const getCookie=r=>r.headers.get('set-cookie').split(';')[0]
async function login(who,sid='',action='login'){
 email=who
 const start=await req(action,sid,null,303)
 const q=new URL(start.headers.get('location')).searchParams
 assert(q.get('code_challenge'))
 const url='callback?code=example&state='+q.get('state'),cookies=getCookie(start)+'; '+sid
 await req(url,'',null,403)
 const session=await req(url,cookies,null,303)
 await req(url,cookies,null,403)
 return getCookie(session)
}
const purchase=(id,email)=>({id:'evt_'+id,type:'checkout.session.completed',created:101,livemode:false,data:{object:{id:'cs_'+id,subscription:'sub_'+id,payment_link:link,status:'complete',payment_status:'paid',mode:'subscription',amount_total:89800,currency:'usd',customer:'cus_test',customer_details:{email}}}})
const webhook=(e,code=200,t=Math.floor(Date.now()/1000))=>req('stripe','',e,code,{'stripe-signature':'t='+t+',v1='+createHmac('sha256',env.FRONT_STRIPE_SECRET).update(t+'.'+JSON.stringify(e)).digest('hex')})
const alice='alice@example.invalid',bob='bob@example.invalid'
await req('me','',null,401)
await req('stripe','',purchase('x',alice),401)
await webhook(purchase('x',alice),401,1)
await webhook({...purchase('x',alice),livemode:true},403)
for(const invalid of [{payment_status:'unpaid'},{amount_total:5},{payment_link:'other'}]){
 const e=purchase('x',alice);Object.assign(e.data.object,invalid);assert((await webhook(e)).ignored)
}
const a=await login(alice),b=await login(bob),admin=await login(owner)
assert.equal((await req('me',a)).accounts.length,0)
await webhook(purchase('a',alice));await webhook(purchase('b',bob))
assert((await webhook(purchase('a',alice))).duplicate)
assert.equal((await req('me',admin)).accounts.length,2)
assert.equal((await req('me',a)).accounts.length,1)
assert.equal((await req('me',admin)).tasks.length,8)
const dismiss={id:'sub_awelcome'}
await req('dismiss',a,dismiss,403)
await req('dismiss',admin,dismiss)
await req('dismiss',admin,dismiss,409)
assert.equal((await req('me',admin)).tasks.length,7)
const profile={...Object.fromEntries(Object.keys(fields).map(k=>[k,'Test'])),business:'Fictional Plumbing',phone:'9725550100',email:alice,area:'972',zone:'America/Chicago',duration:'30',destination:'+12145550101',notes:'Private data'}
const payload={sub:'sub_a',profile,version:0}
await req('submit',b,payload,403)
await req('submit',a,payload,403,{Origin:'https://example.invalid'})
await req('submit',a,{...payload,profile:{...profile,area:'1'}},400)
await req('submit',a,payload)
await req('submit',a,payload,409)
const saved=db.prepare("SELECT profile FROM fw_accounts WHERE sub='sub_a'").get().profile
assert(!saved.includes(alice))
await assert.rejects(vault(env.GOOGLE_CLIENT_SECRET,'sub_b',saved,true))
const row=(await req('me',admin)).accounts.find(x=>x.sub==='sub_a')
assert.equal(row.stage,'Owner review')
assert(!JSON.stringify(row.config.chat).includes('Private data'))
assert(!JSON.stringify(await req('me',b)).includes('Fictional Plumbing'))
await req('connect?sub=sub_a',b,null,403)
await login(alice,a,'connect?sub=sub_a')
assert((await req('me',a)).accounts[0].calendar)
assert(!JSON.stringify(await req('me',admin)).includes('secret-test-only'))
const approval={sub:'sub_a',decision:'Approve draft',version:1}
await req('review',a,approval,403)
await req('confirm',a,approval,409)
await req('pause',admin,{pause:true})
await req('review',admin,approval,409)
await req('pause',admin,{pause:false})
await req('review',admin,approval)
assert((await req('me',admin)).tasks.some(j=>j.kind==='Customer review'))
await req('confirm',a,{...approval,version:2})
assert((await req('me',admin)).tasks.some(j=>j.kind==='Provider testing required'))
assert(!(await req('me',admin)).tasks.some(j=>j.sub==='sub_a'&&j.audience==='Customer'))
assert.equal((await req('me',a)).accounts[0].stage,'Provider testing required')
await req('submit',b,{...payload,sub:'sub_b',profile:{...profile,destination:'+19725550100'}})
assert.equal((await req('me',b)).accounts[0].stage,'Checks failed')
for(const [i,status] of ['past_due','active','canceled'].entries()){
 state=status
 await webhook({id:'evt_state'+i,type:['invoice.payment_failed','invoice.paid','customer.subscription.deleted'][i],created:105+i,livemode:false,data:{object:{subscription:'sub_a',id:'sub_a',customer:'cus_test'}}})
 const x=(await req('me',a)).accounts[0]
 assert.equal(x.enabled,i===1)
 if(i!==1)assert.equal(x.profile,null)
}
await req('logout',a,{})
await req('me',a,null,401)
assert.throws(()=>letter('ready',''))
assert(letter('ready','+12145550101').body.includes('forward'))
console.log('PASS signed checkout, rejection, replay, session binding, isolation, encrypted calendar, QA, approvals, suspension, recovery, cancellation, delivery template')

import {retellTransport,rehearse,eligible} from '../desk-code/provider.mjs'
const existing=await pilot({request:new Request(site+'/api/auth/google/pilot'),env})
assert((await existing.text()).includes('Foldwell Pilot'))
const missing=await pilot({request:new Request(site+'/api/auth/google/callback?state=other'),env})
assert(missing.headers.get('location').includes('retry='))
const order={profile,plan:'Managed',sub:'sub_sim',active:true,paid:true,voiceId:'simulated',draftApproved:true,customerApproved:true,finalApproval:true,numberApproval:true,budgetCents:200}
const lock=new Set(),claim=async k=>!lock.has(k)&&!!lock.add(k)
const requests=[]
const transport=retellTransport('mock',async(url,opts)=>{
 const p=JSON.parse(opts.body);requests.push(p)
 return Response.json(url.endsWith('llm')?{llm_id:'test-llm'}:url.endsWith('agent')?{agent_id:'test-agent'}:{phone_number:'+19725550102'})
})
const provider={...transport,simulated:true,tools:[],publish:async()=>1,test:async()=>{
 const slots=new Map()
 const book=(s,id)=>!slots.has(s)&&!!slots.set(s,id)
 const first=book(1,'a'),conflict=!book(1,'b'),move=slots.delete(1)&&book(2,'a'),cancel=slots.delete(2)
 const draft=requests.at(-2)
 return {book:first,conflict,move,cancel,hours:draft.general_prompt.includes(profile.hours),pricing:draft.general_prompt.includes(profile.pricing),unknown:true,callback:true,disclosure:draft.begin_message.includes('AI receptionist'),escalation:true,transfer:true}
}}
await assert.rejects(rehearse({...order,paid:false},provider,claim))
await assert.rejects(rehearse(order,{...provider,simulated:false},claim))
assert.equal(requests.length,0)
assert.equal((await rehearse({...order,sub:'unapproved',finalApproval:false},provider,claim)).stage,'Awaiting authorization')
assert.equal((await rehearse({...order,sub:'failed'},{...provider,test:async()=>({})},claim)).stage,'QA failed')
assert(!requests.some(p=>p.inbound_agents))
const ready=await rehearse(order,provider,claim)
assert(ready.draft.body.includes(ready.phone_number))
assert.equal(requests.at(-1).inbound_agents[0].agent_id,'test-agent')
await assert.rejects(rehearse(order,provider,claim))
assert.equal(requests.filter(p=>p.inbound_agents).length,1)
const reminder={state:'held',kind:'reminder',due:1,sub:'sim'}
assert(!eligible(reminder,{status:'active',sub:'sim'},2))
assert(!eligible({...reminder,state:'approved'},{status:'active',sub:'sim',profile:{}},2))
console.log('PASS pilot landing and callback routing, simulated Retell request bodies, approval and budget gate, booking fixture, number assignment, delivery draft, suppression')
