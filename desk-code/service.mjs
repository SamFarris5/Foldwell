import {mailbox} from './notifications.mjs'
import {site,owner,plans,check,clean,build,qa,hash,verify,vault,nonce,steps} from './core.mjs'

const schema=[
'CREATE TABLE IF NOT EXISTS fw_accounts(sub TEXT PRIMARY KEY, ident TEXT, customer TEXT, link TEXT, checkout TEXT UNIQUE, status TEXT, stamp INTEGER, profile TEXT, stage TEXT DEFAULT "Awaiting setup", calendar TEXT, created INTEGER, hold INTEGER DEFAULT 0, phone TEXT, version INTEGER DEFAULT 0)',
'CREATE INDEX IF NOT EXISTS fw_ident ON fw_accounts(ident)',
'CREATE TABLE IF NOT EXISTS fw_auth(token TEXT PRIMARY KEY, data TEXT, expiry INTEGER)',
'CREATE TABLE IF NOT EXISTS fw_events(id TEXT PRIMARY KEY, sub TEXT, kind TEXT, at INTEGER, cents INTEGER DEFAULT 0)',
'CREATE TABLE IF NOT EXISTS fw_queue(id TEXT PRIMARY KEY, sub TEXT, kind TEXT, due INTEGER, state TEXT DEFAULT "held")',
'CREATE TABLE IF NOT EXISTS fw_rate(k TEXT PRIMARY KEY,n INTEGER,expires INTEGER)',
'CREATE TABLE IF NOT EXISTS fw_activity(id TEXT PRIMARY KEY,sub TEXT,kind TEXT,at INTEGER,seconds INTEGER,cents REAL,payload TEXT)',
'CREATE TABLE IF NOT EXISTS fw_flags(k TEXT PRIMARY KEY,v INTEGER)'
]
const base='/api/front/', callback=site+'/api/auth/google/callback'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const json=(v,status=200)=>Response.json(v,{status,headers})
const redirect=(location,cookie)=>new Response(null,{status:303,headers:{...headers,Location:location,...cookie&&{'Set-Cookie':cookie}}})
const cookie=(name,value,age)=>'__Host-fw-'+name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age
const now=()=>Math.floor(Date.now()/1000)
let initialized
async function api(url,options={}){
 const r=await fetch(url,{...options,signal:AbortSignal.timeout(7000),redirect:'error'})
 check(r.ok,503)
 return r.json()
}
export async function onRequest(ctx){
 try{return await route(ctx)}catch(e){
 const status=[400,401,403,404,405,409,413,429,503].includes(e.status)?e.status:503
 return json({error:({400:'Review your entries and try again.',401:'Sign in again.',403:'Access unavailable.',409:'Status changed. Refresh to check your setup.',429:'Please wait a minute and retry.',503:'Setup is temporarily unavailable. Please contact Foldwell.'})[status]||'Request rejected.'},status)
 }
}
async function route({request:r,env:e}){
 const url=new URL(r.url),q=url.searchParams
 const action=url.pathname==='/api/auth/google/callback'?'callback':url.pathname.slice(base.length)
 const post=r.method==='POST',db=e.CALENDAR_DB,key=e.FRONT_KEY||e.GOOGLE_CLIENT_SECRET?.trim()
 check(url.origin===site,404)
 check(db&&key&&e.GOOGLE_CLIENT_ID,503)
 check((post&&['stripe','dismiss','submit','logout','review','pause','confirm','disconnect'].includes(action))||(r.method==='GET'&&['login','callback','me','connect'].includes(action)),405)
 if(post&&action!=='stripe')check(r.headers.get('Origin')===site&&r.headers.get('Content-Type')==='application/json',403)
 const stmt=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql)
 const get=(...a)=>stmt(...a).first(),run=(...a)=>stmt(...a).run(),all=async(...a)=>(await stmt(...a).all()).results
 if(initialized!==db){await db.batch(schema.map(x=>stmt(x)));initialized=db}
 const t=now()
 const queue=(id,sub,kind,delay=0)=>stmt('INSERT OR IGNORE INTO fw_queue(id,sub,kind,due) VALUES(?,?,?,?)',id,sub,kind,t+delay)
 const readCookie=n=>(r.headers.get('Cookie')||'').split(/; */).find(x=>x.startsWith('__Host-fw-'+n+'='))?.split('=')[1]||''
 const lookup=async email=>hash(key+'|login|'+email.trim().toLowerCase())
 const body=async limit=>{
 check(Number(r.headers.get('content-length')||0)<=limit,413)
 const raw=await r.text()
 check(raw.length<=limit,413)
 return raw
 }
 if(action==='stripe'){
 check(e.FRONT_STRIPE_SECRET&&e.FRONT_STRIPE_READ,503)
 const raw=await body(300000)
 await verify(raw,r.headers.get('stripe-signature'),e.FRONT_STRIPE_SECRET)
 const event=JSON.parse(raw),o=event.data.object,type=event.type
 check(event.livemode===(e.FRONT_LIVE==='yes'),403)
 if(await get('SELECT id FROM fw_events WHERE id=?',event.id))return json({duplicate:true})
 const purchase=['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(type)
 const invoice=['invoice.paid','invoice.payment_failed','invoice.payment_action_required'].includes(type)
 if(!purchase&&!invoice&&!['customer.subscription.updated','customer.subscription.deleted','customer.subscription.paused','customer.subscription.resumed'].includes(type))return json({ignored:true})
 const sub=purchase?o.subscription:invoice?(o.parent?.subscription_details?.subscription||o.subscription):o.id
 if(!sub||!/^sub_\w+$/.test(sub))return json({ignored:true})
 const old=await get('SELECT * FROM fw_accounts WHERE sub=?',sub)
 const link=purchase?o.payment_link:old?.link
 const plan=(e.FRONT_LIVE==='yes'?plans:JSON.parse(e.FRONT_TEST_PLANS||'{}'))[link]
 if(!plan||(!old&&!purchase))return json({ignored:true})
 if(old)check(old.customer===o.customer&&(!purchase||(old.link===link&&old.checkout===o.id)),403)
 const stripe=path=>api('https://api.stripe.com/v1/'+path,{headers:{Authorization:'Bearer '+e.FRONT_STRIPE_READ,'Stripe-Version':'2026-11-18.endive'}})
 let ident
 if(purchase){
 if(o.payment_status!=='paid'||o.status!=='complete'||o.mode!=='subscription'||o.currency!=='usd'||!Number.isSafeInteger(o.amount_total)||o.amount_total<(plan.setup+plan.monthly)*100)return json({ignored:true})
 check(/^cs_\w+$/.test(o.id)&&o.customer_details?.email)
 const lines=await stripe('checkout/sessions/'+o.id+'/line_items')
 check(!lines.has_more&&lines.data.every(x=>x.quantity===1)&&lines.data.map(x=>x.price.id).sort().join()===plan.prices.join(),403)
 ident=await lookup(o.customer_details.email)
 }
 const current=await stripe('subscriptions/'+sub+'?expand[]=latest_invoice')
 check(current.id===sub&&current.customer===o.customer&&current.livemode===event.livemode,403)
 const items=current.items.data
 const expected=plan.recurring||{}
 const valid=!current.items.has_more&&items.length>0&&items.length===Object.keys(expected).length&&
  new Set(items.map(i=>i.price.id)).size===items.length&&
  items.every(i=>i.quantity===1&&expected[i.price.id]===i.price.unit_amount&&i.price.recurring?.interval==='month'&&i.price.recurring.interval_count===1)&&
  items.reduce((sum,i)=>sum+i.price.unit_amount,0)===plan.monthly*100
 const latest=current.latest_invoice
 const initial=latest?.billing_reason==='subscription_create'||(!old&&purchase)
 const minimum=100*(plan.monthly+(initial?plan.setup:0))
 const paid=latest?.status==='paid'&&latest.currency==='usd'&&Number.isSafeInteger(latest.amount_paid)&&latest.amount_paid>=minimum&&
  (!latest.amount_due||latest.amount_paid>=latest.amount_due)&&(!latest.amount_remaining)&&
  ['subscription_create','subscription_cycle'].includes(latest.billing_reason)
 const active=valid&&current.status==='active'&&!current.pause_collection&&paid
 const status=active?(current.cancel_at_period_end?'ending':'active'):current.status==='active'?'review':current.status
 const ops=[]
 if(purchase)ops.push(stmt('INSERT OR IGNORE INTO fw_accounts(sub,ident,customer,link,checkout,status,stamp,created) VALUES(?,?,?,?,?,?,?,?)',sub,ident,o.customer,link,o.id,status,event.created,t))
 ops.push(stmt('UPDATE fw_accounts SET status=?,stamp=? WHERE sub=? AND stamp<=?',status,event.created,sub,event.created))
 if(purchase&&active)ops.push(queue(sub+'welcome',sub,'welcome'),queue(sub+'remind1',sub,'reminder',86400),queue(sub+'remind2',sub,'reminder',259200),queue(sub+'owner',sub,'Purchase received'))
 if(!active)ops.push(queue(event.id,sub,'Billing review'))
 ops.push(stmt('INSERT OR IGNORE INTO fw_events VALUES(?,?,?,?,?)',event.id,sub,type,t,0))
 if(active)ops.push(stmt('INSERT OR IGNORE INTO fw_events VALUES(?,?,?,?,?)','paid:'+current.latest_invoice.id,sub,'Paid invoice',t,current.latest_invoice.amount_paid))
 await db.batch(ops)
 return json({received:true})
 }
 const bucket=await hash((r.headers.get('CF-Connecting-IP')||'local')+'|'+Math.floor(t/60))
 const limit=await get('INSERT INTO fw_rate VALUES(?,1,?) ON CONFLICT(k) DO UPDATE SET n=n+1 RETURNING n',bucket,t+120)
 check(limit.n<=45,429)
 if(action==='login'||Math.random()<.03)await db.batch([stmt('DELETE FROM fw_auth WHERE expiry<?',t),stmt('DELETE FROM fw_rate WHERE expires<?',t)])
 const sid=await hash(readCookie('session'))
 const auth=async token=>JSON.parse((await get('SELECT data FROM fw_auth WHERE token=? AND expiry>?',token,t))?.data||'null')
 const user=await auth(sid)
 const save=(token,data,ttl)=>run('INSERT INTO fw_auth VALUES(?,?,?)',token,JSON.stringify(data),t+ttl)
 const account=async sub=>{
 check(user?.ident,401)
 const a=await get('SELECT * FROM fw_accounts WHERE sub=? AND ident=?',sub,user.ident)
 check(a&&['active','ending'].includes(a.status)&&!a.hold,403)
 return a
 }
 const paused=!!(await get("SELECT v FROM fw_flags WHERE k='pause'"))?.v
 const client_id=e.GOOGLE_CLIENT_ID.trim(),client_secret=e.GOOGLE_CLIENT_SECRET.trim()
 const scope='https://www.googleapis.com/auth/calendar.app.created'
 if(action==='login'||action==='connect'){
 let sub=null
 if(action==='connect'){
  const a=await account(q.get('sub'))
  const offer=(e.FRONT_LIVE==='yes'?plans:JSON.parse(e.FRONT_TEST_PLANS||'{}'))[a.link]
  check(offer&&offer.plan!=='Starter'&&a.profile&&!a.calendar&&!paused&&a.status==='active',403)
  sub=a.sub
 }
 const state='front_'+nonce(),browser=nonce(),verifier=nonce()
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))
 const challenge=btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
 await save(await hash(state+browser),{sub,sid,verifier},600)
 const args=new URLSearchParams({client_id,redirect_uri:callback,response_type:'code',state,scope:'openid email'+(sub?' '+scope:''),prompt:sub?'consent':'select_account',access_type:sub?'offline':'online',code_challenge:challenge,code_challenge_method:'S256'})
 return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+args,cookie('state',browser,600))
 }
 if(action==='callback'){
 const row=await get('DELETE FROM fw_auth WHERE token=? AND expiry>? RETURNING data',await hash(q.get('state')+readCookie('state')),t)
 check(row&&q.get('code'),403)
 const {sub,sid:bound,verifier}=JSON.parse(row.data)
 check(!sub||bound===sid,403)
 const token=await api('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id,client_secret,code:q.get('code'),code_verifier:verifier,redirect_uri:callback,grant_type:'authorization_code'})})
 const headers={Authorization:'Bearer '+token.access_token}
 const info=await api('https://openidconnect.googleapis.com/v1/userinfo',{headers})
 check(info.email_verified===true&&info.email&&info.sub,403)
 check(info.email.toLowerCase().endsWith('@gmail.com')||info.hd,403)
 const ident=await lookup(info.email)
 if(sub){
 const a=await account(sub)
 check(a.profile&&!paused&&a.status==='active',403)
 check(ident===user.ident&&token.refresh_token&&token.scope.split(' ').includes(scope)&&!a.calendar,403)
 const cal=await api('https://www.googleapis.com/calendar/v3/calendars',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({summary:'Foldwell • Appointments '+sub.slice(-5)})})
 check(cal.id,503)
 await run('UPDATE fw_accounts SET calendar=? WHERE sub=? AND calendar IS NULL',await vault(key,sub+'/calendar',{id:cal.id,refresh:token.refresh_token}),sub)
 return redirect(site+'/frontdesk',cookie('state','',0))
 }
 const session=nonce()
 await save(await hash(session),{ident,admin:info.email.toLowerCase()===owner},3600)
 return redirect(site+'/frontdesk',cookie('session',session,3600))
 }
 check(user?.ident,401)
 if(action==='logout'){await run('DELETE FROM fw_auth WHERE token=?',sid);return new Response('{}',{headers:{...headers,'Set-Cookie':cookie('session','',0)}})}

 const catalog=e.FRONT_LIVE==='yes'?plans:JSON.parse(e.FRONT_TEST_PLANS||'{}')
 if(action==='me'){
 const rows=user.admin?await all('SELECT * FROM fw_accounts ORDER BY created DESC LIMIT 100'):await all('SELECT * FROM fw_accounts WHERE ident=?',user.ident)
 const accounts=[]
 for(const a of rows){
 const plan=catalog[a.link]
 if(!plan)continue
 const {sub,status,stage,hold,version,phone}=a
 const enabled=['active','ending'].includes(status)&&!hold
 const v=a.profile&&(user.admin||enabled)?await vault(key,sub,a.profile,true):null
 const config=v&&build(v,plan.plan)
 const activity=[]
 if(user.admin||enabled)for(const item of await all('SELECT * FROM fw_activity WHERE sub=? ORDER BY at DESC LIMIT 100',sub))activity.push({kind:item.kind,at:item.at,seconds:item.seconds,cents:item.cents,data:await vault(key,sub+'/activity/'+item.id,item.payload,true)})
 accounts.push({sub,status,stage,hold,version,phone,enabled,profile:v,calendar:!!a.calendar,plan:plan.plan,monthly:plan.monthly,minutes:plan.minutes,activity,...user.admin&&{config,checks:v&&qa(v,config),paid:(await get('SELECT SUM(cents) total FROM fw_events WHERE sub=?',sub)).total||0}})
 }
 const tasks=user.admin?await all("SELECT * FROM fw_queue WHERE state='held' ORDER BY due DESC LIMIT 400"):[]
 return json({admin:user.admin,accounts,steps,paused,live:e.FRONT_LIVE==='yes',tasks:mailbox(tasks,accounts,t,paused)})
 }
 const input=JSON.parse(await body(64000))
 if(action==='dismiss'){
 check(user.admin,403)
 check(typeof input.id==='string')
 const changed=await run("UPDATE fw_queue SET state='dismissed' WHERE id=? AND state='held'",input.id)
 check(changed.meta.changes===1,409)
 return json({ok:true})
 }
 if(action==='pause'){
 check(user.admin,403)
 await run("INSERT OR REPLACE INTO fw_flags VALUES('pause',?)",input.pause?1:0)
 return json({ok:true})
 }
 const sub=input.sub
 check(typeof sub==='string')
 if(action==='review'){
 check(user.admin,403)
 const a=await get('SELECT * FROM fw_accounts WHERE sub=?',sub)
 check(a,404)
 const {decision}=input
 check(['Hold','Resume','Request edits','Approve draft'].includes(decision))
 if(decision==='Approve draft')check(!paused&&!a.hold&&a.stage==='Owner review'&&a.status==='active'&&a.profile,409)
 const stage=decision==='Approve draft'?'Customer review':decision==='Request edits'?'Changes requested':a.stage
 const [result]=await db.batch([stmt('UPDATE fw_accounts SET stage=?,hold=?,version=version+1 WHERE sub=? AND version=? AND status=?',stage,decision==='Hold'?1:decision==='Resume'?0:a.hold,sub,input.version,a.status),
 stmt("INSERT OR IGNORE INTO fw_queue(id,sub,kind,due) SELECT ?,sub,stage,? FROM fw_accounts WHERE changes()=1 AND sub=? AND stage IN ('Changes requested','Customer review') AND ? IN ('Request edits','Approve draft')",sub+':review:'+input.version,t,sub,decision)])
 check(result.meta.changes,409)
 return json({ok:true})
 }
 const a=await account(sub)
 if(action==='disconnect'){await run('UPDATE fw_accounts SET calendar=NULL WHERE sub=?',sub);return json({ok:true})}
 check(!paused&&a.status==='active',409)
 if(action==='confirm'){
 const [changed]=await db.batch([stmt("UPDATE fw_accounts SET stage='Provider testing required',version=version+1 WHERE sub=? AND stage='Customer review' AND version=? AND hold=0 AND status='active'",sub,input.version),
 stmt("INSERT OR IGNORE INTO fw_queue(id,sub,kind,due) SELECT ?,sub,stage,? FROM fw_accounts WHERE changes()=1 AND sub=?",sub+':confirmed:'+input.version,t,sub)])
 check(changed.meta.changes,409)
 return json({ok:true})
 }
 check(action==='submit'&&['Awaiting setup','Changes requested','Checks failed'].includes(a.stage),409)
 const v=clean(input.profile),checks=qa(v,build(v,catalog[a.link].plan))
 const stage=Object.values(checks).every(Boolean)?'Owner review':'Checks failed'
 const encrypted=await vault(key,sub,v)
 const [result]=await db.batch([
 stmt("UPDATE fw_accounts SET profile=?,stage=?,version=version+1 WHERE sub=? AND version=? AND stage=? AND status='active' AND hold=0",encrypted,stage,sub,input.version,a.stage),
 stmt("INSERT OR IGNORE INTO fw_queue(id,sub,kind,due) SELECT ?,sub,stage,? FROM fw_accounts WHERE sub=? AND profile=?",sub+':'+input.version,t,sub,encrypted),
 stmt("UPDATE fw_queue SET state='closed' WHERE sub=? AND kind IN ('welcome','reminder') AND EXISTS(SELECT 1 FROM fw_accounts WHERE sub=? AND profile IS NOT NULL)",sub,sub)])
 check(result.meta.changes,409)
 return json({stage})
}
