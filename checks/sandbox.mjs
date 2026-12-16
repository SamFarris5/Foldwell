import {DatabaseSync} from 'node:sqlite'
import {strict as assert} from 'node:assert'
import {createHmac} from 'node:crypto'
import {onRequest} from '../functions/api/sandbox/[action].js'
import {onRequest as pilot} from '../functions/api/auth/google/[action].js'
import {owner,site,plans,fields,vault,letter,nonce} from '../desk-code/core.mjs'
const db=new DatabaseSync(':memory:')
const d1={prepare(sql){
 let args=[]
 return {bind(...v){args=v;return this},run(){return {meta:db.prepare(sql).run(...args)}},first(){return db.prepare(sql).get(...args)},all(){return {results:db.prepare(sql).all(...args)}}}
},batch(x){return x.map(y=>y.run())}}

import {sample} from '../desk-preview.js'
const origin='https://front-desk-review.foldwell.pages.dev'
const env={FRONT_TEST_DB:d1,FRONT_TEST_SIGNING:nonce()}
const event={type:'checkout.session.completed',livemode:false,data:{object:{id:'cs_test_'+nonce(),livemode:false,payment_link:'plink_1UnM9NK9T9OTdXJXUZ7T8avt',subscription:'sub_fake',currency:'usd',mode:'subscription',status:'complete',amount_total:49800,payment_status:'paid'}}}
let cookie=''
async function send(op,data,status=200,sign=true,host=origin){
 const body=JSON.stringify(data),t=Math.floor(Date.now()/1000)
 const signature=createHmac('sha256',env.FRONT_TEST_SIGNING).update(t+'.'+body).digest('hex')
 const r=await onRequest({env,request:new Request(host+'/api/sandbox/'+op,{method:'POST',body,headers:{'Content-Type':'application/json',Origin:host,Cookie:cookie,'Stripe-Signature':sign?'t='+t+',v1='+signature:''}})})
 assert.equal(r.status,status,op)
 if(r.headers.has('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0]
 return r.json()
}
const claim={session:event.data.object.id}
await send('claim',claim,409)
await send('stripe',event,401,false)
await send('stripe',event,404,true,site)
await send('stripe',{...event,livemode:true},403)
for(const changes of [{payment_status:'unpaid'},{amount_total:1},{payment_link:'other'}])assert((await send('stripe',{...event,data:{object:{...event.data.object,...changes}}})).ignored)
assert((await send('stripe',event)).accepted)
assert(!(await send('stripe',event)).accepted)
await send('claim',{session:claim.session+'z'},409)
await send('submit',{profile:sample},403)
await send('claim',claim)
assert.equal((await send('me',{})).accounts[0].status,'active')
assert.equal((await send('me',{})).accounts[0].stage,'Awaiting setup')
await send('submit',{profile:sample})
await send('submit',{profile:sample},409)
assert.equal((await send('me',{})).accounts[0].stage,'Owner review')
await send('stripe',{livemode:false,type:'customer.subscription.deleted',data:{object:{livemode:false,id:'sub_fake'}}})
await send('me',{},409)
console.log('PASS isolated sandbox payment, cookie, signature, decline, replay, test-only host, draft QA and cancellation')
