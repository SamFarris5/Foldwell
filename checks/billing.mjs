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

let items,lines,invoice,current,eventNumber=0
global.fetch=async url=>{
 const path=new URL(url).pathname
 if(path.includes('/line_items'))return Response.json({data:lines})
 if(!path.startsWith('/v1/subscriptions/'))throw Error('unexpected endpoint')
 return Response.json({id:path.split('/').pop(),customer:'cus_fixture',livemode:false,status:'active',items:{data:items},latest_invoice:invoice,...current})
}
async function send(type,object,status=200,created=++eventNumber,id='evt_'+nonce()){
 const body=JSON.stringify({type,id,created,livemode:false,data:{object}})
 const t=Math.floor(Date.now()/1000)
 const sig=createHmac('sha256',env.FRONT_STRIPE_SECRET).update(t+'.'+body).digest('hex')
 const request=new Request(site+'/api/front/stripe',{method:'POST',headers:{'stripe-signature':'t='+t+',v1='+sig},body})
 const r=await onRequest({request,env})
 assert.equal(r.status,status,type)
 return r.json()
}
for(const [link,p] of Object.entries(plans)){
 const sub='sub_'+p.plan
 const account=()=>db.prepare('SELECT * FROM fw_accounts WHERE sub=?').get(sub)
 const notificationCount=()=>db.prepare("SELECT count(*) n FROM fw_queue WHERE sub=? AND kind='welcome'").get(sub).n
 const payment={id:'cs_'+p.plan,customer:'cus_fixture',customer_details:{email:'test@example.invalid'},payment_link:link,subscription:sub,mode:'subscription',currency:'usd',status:'complete',payment_status:'paid',amount_total:(p.monthly+p.setup)*100}
 const checkout='checkout.session.completed'
 current={}
 invoice={id:'in_'+sub,status:'paid',billing_reason:'subscription_create',amount_paid:payment.amount_total,currency:'usd'}
 items=Object.entries(p.recurring).map(([id,unit_amount])=>({quantity:1,price:{id,unit_amount,recurring:{interval:'month',interval_count:1}}}))
 lines=p.prices.map(id=>({quantity:1,price:{id}}))
 const last=lines.pop()
 await send(checkout,payment,403)
 assert(!account())
 lines.push(last)
 await send(checkout,payment,200,++eventNumber,'evt_'+sub)
 assert((await send(checkout,payment,200,eventNumber,'evt_'+sub)).duplicate)
 await send(checkout,payment)
 assert.equal(account().status,'active')
 assert.equal(notificationCount(),1)
 assert.equal(db.prepare('SELECT sum(cents) amount FROM fw_events WHERE sub=?').get(sub).amount,payment.amount_total)
 const update=()=>send('customer.subscription.updated',{id:sub,customer:'cus_fixture'})
 const original=items
 items=items.slice(1)
 await update()
 assert.equal(account().status,'review')
 items=original
 invoice={...invoice,billing_reason:'subscription_cycle',id:'in_short_'+sub,amount_paid:1}
 await update()
 assert.equal(account().status,'review','short payment must not enable '+p.plan)
 invoice={...invoice,id:'in_renew_'+sub,amount_paid:p.monthly*100}
 await update()
 assert.equal(account().status,'active')
 invoice.billing_reason='subscription_update'
 await update()
 assert.equal(account().status,'review')
 invoice.billing_reason='subscription_cycle'
 current={cancel_at_period_end:true}
 await update()
 assert.equal(account().status,'ending')
 current={status:'canceled'}
 await update()
 assert.equal(account().status,'canceled')
 await send(checkout,payment,200,1)
 assert.equal(account().status,'canceled')
 assert.equal(notificationCount(),1)
 console.log('PASS',p.plan,'exact checkout, duplicate, missing item, short payment, renewal and cancellation')
}
