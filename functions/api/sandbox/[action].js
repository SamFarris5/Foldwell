import {verify,check,hash,steps,build,clean,qa} from '../../../desk-code/core.mjs'
const host='https://front-desk-review.foldwell.pages.dev'
const link='plink_1UnM9NK9T9OTdXJXUZ7T8avt'
const reply=(obj,status=200,headers={})=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer',...headers}})
const name='__Host-foldwell-sandbox'
export async function onRequest({request:r,env}){
 try{
  const url=new URL(r.url),op=url.pathname.split('/').pop()
  check(url.origin===host&&env.FRONT_LIVE!=='yes',404)
  const db=env.FRONT_TEST_DB,secret=env.FRONT_TEST_SIGNING
  check(db&&secret,503)
  if(op==='health'&&r.method==='GET'){
   const row=await db.prepare('SELECT 1 AS ready').first()
   return reply({mode:'sandbox',storage:row.ready===1})
  }
  check(r.method==='POST',405)
  check(Number(r.headers.get('content-length')||0)<64000,413)
  const raw=await r.text()
  check(raw.length<64000,413)
  if(op==='stripe')await verify(raw,r.headers.get('stripe-signature'),secret)
  else check(r.headers.get('Origin')===host&&r.headers.get('Content-Type')==='application/json',403)
  const input=JSON.parse(raw)
  const sql=(s,...args)=>args.length?db.prepare(s).bind(...args):db.prepare(s)
  const t=Math.floor(Date.now()/1000)
  const digest=v=>hash(secret+'|sandbox|'+v)
  if(op==='stripe'){
   const o=input.data.object
   check(input.livemode===false&&o.livemode===false,403)
   const purchase=input.type==='checkout.session.completed'
   const invoice=input.type==='invoice.payment_failed'
   if(!purchase&&!invoice&&!['customer.subscription.updated','customer.subscription.deleted'].includes(input.type))return reply({ignored:true})
   const subscription=purchase?o.subscription:invoice?(o.parent?.subscription_details?.subscription||o.subscription):o.id
   if(!/^sub_\w+$/.test(subscription||''))return reply({ignored:true})
   if(purchase&&(o.payment_link!==link||o.mode!=='subscription'||o.currency!=='usd'||o.amount_total!==49800||o.status!=='complete'||o.payment_status!=='paid'||!/^cs_test_\w+$/.test(o.id)))return reply({ignored:true})
   await db.batch([
    sql('CREATE TABLE IF NOT EXISTS test_sessions (session TEXT PRIMARY KEY,sub TEXT UNIQUE,expires INTEGER,stage TEXT,draft_hash TEXT)'),
    sql('CREATE TABLE IF NOT EXISTS test_blocks (sub TEXT PRIMARY KEY,expires INTEGER)'),
    sql('DELETE FROM test_sessions WHERE expires<=?',t),sql('DELETE FROM test_blocks WHERE expires<=?',t)])
   const sub=await digest(subscription)
   if(purchase){
    const added=await sql("INSERT OR IGNORE INTO test_sessions(session,sub,expires,stage) VALUES(?,?,?,'Awaiting setup')",await digest(o.id),sub,t+86400).run()
    return reply({sandbox:true,accepted:added.meta.changes===1})
   }
   // Cancellation and delinquency deliberately lock out this rehearsal until a fresh checkout.
   if(invoice||input.type==='customer.subscription.deleted'||o.status!=='active'||o.cancel_at_period_end||o.pause_collection)await sql('INSERT OR REPLACE INTO test_blocks VALUES(?,?)',sub,t+172800).run()
   return reply({sandbox:true})
  }
  check(['claim','me','submit'].includes(op),404)
  const token=op==='claim'?input.session:(r.headers.get('Cookie')||'').split(/; */).find(x=>x.startsWith(name+'='))?.split('=')[1]
  check(op==='claim'?/^cs_test_\w{12,200}$/.test(token||''):/^[a-f0-9]{64}$/.test(token||''),403)
  const session=op==='claim'?await digest(token):token
  if(!await sql("SELECT name FROM sqlite_master WHERE type='table' AND name='test_sessions'").first())return reply({pending:true},409)
  const row=await sql('SELECT stage FROM test_sessions WHERE session=? AND expires>? AND sub NOT IN (SELECT sub FROM test_blocks)',session,t).first()
  if(!row)return reply({pending:true},409)
  if(op==='claim')return reply({verified:true},200,{'Set-Cookie':name+'='+session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600'})
  if(op==='submit'){
   const p=clean(input.profile),config=build(p,'Starter'),checks=qa(p,config)
   check(Object.values(checks).every(Boolean),400)
   const result=await sql("UPDATE test_sessions SET stage='Owner review',draft_hash=? WHERE session=? AND stage='Awaiting setup' AND expires>? AND sub NOT IN (SELECT sub FROM test_blocks)",await digest(JSON.stringify(config)),session,t).run()
   check(result.meta.changes===1,409)
   return reply({checks,stage:'Owner review'})
  }
  return reply({steps,accounts:[{sub:'sandbox',enabled:true,plan:'Starter',stage:row.stage,status:'test payment verified',activity:[],version:0}],admin:false,paused:false,live:false})
 }catch(e){
  const code=[400,401,403,404,405,409,413].includes(e.status)?e.status:503
  return reply({error:code===400?'Check your fictional details and transfer number.':'Sandbox access unavailable.'},code)
 }
}
