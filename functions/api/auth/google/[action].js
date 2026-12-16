import {onRequest as frontCallback} from '../../../../desk-code/service.mjs'
// /start is transient. /pilot separately opts the owner into an isolated calendar.
const site = 'https://foldwell.pages.dev'
const base = '/api/auth/google/'
const owner = 'hellofoldwell@gmail.com'
const scope = 'https://www.googleapis.com/auth/calendar.app.created'
const cookie = '__Host-fw-oauth'
const enc = new TextEncoder()
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)))
const hash = async s => b64(await crypto.subtle.digest('SHA-256',enc.encode(s)))
function response(body,status=200,extra={}) {
 return new Response(body,{status,headers:{
 'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
 'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow',
 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://accounts.google.com",...extra}})
}
function page(title,copy,button='',status=200,target='start'){
 return response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Calendar check • Foldwell</title>
 <style>body{font:17px/1.55 Arial;color:#191922;background:#f7f7f3;margin:10vh auto;padding:6vw;max-width:600px}h1{font-size:clamp(36px,6vw,60px);line-height:1.04;letter-spacing:-.055em}b,a{color:#244aff}p{margin:24px 0}button{font:inherit;background:#244aff;color:white;padding:13px 20px;border:0;border-radius:30px;cursor:pointer}small{color:#535560}hr{border:0;border-top:1px solid #ccc;margin:32px 0}</style>
 <b>Foldwell.</b> &nbsp; <small>Calendar / private pilot</small><hr><h1>${title}</h1><p>${copy}</p>${button?'<form method="post" action="'+base+target+'"><button>'+button+' ↗</button></form>':''}<hr><a href="/#privacy">Privacy</a> · <a href="/">Back to Foldwell</a></html>`,status,(button||target==='desk')?{'Referrer-Policy':'same-origin'}:{})
}
function redirect(location,value=''){
 return response(null,303,{Location:location,'Set-Cookie':cookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(value?600:0)})
}
export async function onRequest({request,env}){
 const u=new URL(request.url),action=u.pathname.slice(base.length)
 if(action==='callback'&&u.searchParams.get('state')?.startsWith('front_'))return frontCallback({request,env})
 if(u.origin!==site||!['start','callback','result','pilot','desk','retell'].includes(action))return response('Not found',404)
 const id=env.GOOGLE_CLIENT_ID?.trim(),secret=env.GOOGLE_CLIENT_SECRET?.trim()
 if(!id?.endsWith('.apps.googleusercontent.com')||!secret)return page('Setup pending','The calendar connection is waiting for production credentials. No calendar has been connected.', '',503)
 const saved=(request.headers.get('Cookie')||'').split(/; */).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||''
 const stamp=async (value)=>{const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(await crypto.subtle.sign('HMAC',k,enc.encode('foldwell-verify-v1:'+value)))}
 const db=env.CALENDAR_DB
 const pilot=action==='pilot'
 if(action==='retell')return retell(request,env,secret,id).catch(()=>reply({status:'unconfirmed',instruction:'Do not claim success. Ask the owner to check the pilot schedule.'},503))
 if(action==='desk')return desk(request,env,secret,id).catch(()=>page('Calendar unavailable','No change has been confirmed. <a href="'+base+'desk">Reload the calendar</a> before retrying. If access expired, <a href="'+base+'pilot">reconnect</a>.'))
 const messages={
  storage:'The private database is unavailable. Check the Cloudflare binding.',
  refresh:'Offline access was not granted. Reconnect the Foldwell account.',
  setup:'Calendar initialization could not be confirmed. Check for an existing Foldwell Pilot calendar before retrying.',
  session:'The browser session expired or its cookie was missing. Start again in this tab.',
  state:'The sign-in request changed. Start again in just one tab.',
  denied:'Google did not approve access. Check that the Foldwell account is a test user.',
  code:'Google did not return an authorization code.',
  credentials:'Google rejected the client credentials. Check that both production secrets belong to the same OAuth client.',
  expired:'Google rejected the one-time code. Start a fresh check.',
  redirect:'Google rejected the callback address. Check the registered redirect URI.',
  exchange:'Google could not exchange the authorization code.',
  scope:'Calendar access was not included. Review the Calendar checkbox on the Google consent screen.',
  identity:'Google could not verify the account email.',
  account:'The selected Google account did not match the Foldwell test account.',
  result:'The confirmation session expired. Start a fresh check.',
  network:'The verification service could not reach Google. Try again.'
 }
 const reason=u.searchParams.get('retry')
 const connecting=pilot||saved.split('.')[1]?.startsWith('P-')
 const fail=key=>redirect(base+(connecting?'pilot':'start')+'?retry='+key)
 if(pilot&&!db)return page('Setup pending','The pilot database is not connected.', '',503)
 if(pilot&&request.method==='GET')return page('Connect the pilot calendar', (Object.hasOwn(messages,reason)?'<strong>'+messages[reason]+'</strong><br><br>':'')+'Only '+owner+' can connect. Approving creates or reuses one separate <b>Foldwell Pilot</b> calendar and stores encrypted Google access for future scheduling in Cloudflare D1. Your primary calendar is excluded. No real callers, emails or invitations. Use fictional bookings only. You can disconnect in the pilot dashboard. <br><br><a href="'+base+'desk">Open an existing session</a>', 'Connect with Google',200,'pilot')
 if(action==='start'||pilot){
  if(request.method==='GET')return page(u.search?'Authorization incomplete':'Check Google Calendar', (Object.hasOwn(messages,reason)?messages[reason]+' ':'')+'Only '+owner+' can complete this check. Google will ask for permission to manage separate calendars created by this app. This check verifies access and discards the token. It does not read your existing events or create bookings.','Continue with Google')
  if(request.method!=='POST'||request.headers.get('Origin')!==site)return response('Invalid origin',403)
  const state=(pilot?'P-':'T-')+random(),verifier=random(),data=[Date.now(),state,verifier].join('.')
  const query=new URLSearchParams({client_id:id,redirect_uri:site+base+'callback',response_type:'code',scope:'openid email '+scope,access_type:pilot?'offline':'online',prompt:pilot?'consent select_account':'select_account',login_hint:owner,state,code_challenge:await hash(verifier),code_challenge_method:'S256'})
  return redirect('https://accounts.google.com/o/oauth2/v2/auth?'+query,data+'.'+await stamp(data))
 }
 if(request.method!=='GET')return response('Method not allowed',405)
 const [time,state,verifier,sig]=saved.split('.'),age=Date.now()-Number(time)
 if(!(age>=0&&age<600000)||!state||!verifier||sig!==await stamp([time,state,verifier].join('.')))return fail(action==='result'?'result':'session')
 if(action==='result'){
  if(state!=='verified')return fail('result')
  const done=page('Permission verified','Google granted the requested calendar permission to Foldwell. The test token was discarded. The receptionist still needs a secure server connection before it can book visits.')
  done.headers.set('Set-Cookie',cookie+'=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax')
  return done
 }
 const code=u.searchParams.get('code')
 if(state==='verified'||state!==u.searchParams.get('state'))return fail('state')
 if(u.searchParams.has('error'))return fail('denied')
 if(!code)return fail('code')
 // Never follow a redirect with credentials. Reject 3xx through the response.ok checks.
 let stage='exchange'
 try{
  const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,code,code_verifier:verifier,redirect_uri:site+base+'callback',grant_type:'authorization_code'}).toString()})
  if(!token.ok){
   const err=await token.json().catch(()=>({}))
   if(err.error==='invalid_client')return fail('credentials')
   if(err.error==='invalid_grant')return fail('expired')
   if(err.error==='redirect_uri_mismatch')return fail('redirect')
   return fail('exchange')
  }
  const grant=await token.json()
  if(!grant.access_token)return fail('exchange')
  if(!grant.scope?.split(/\s+/).includes(scope))return fail('scope')
  stage='identity'
  const account=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{redirect:'manual',headers:{Authorization:'Bearer '+grant.access_token}})
  if(!account.ok)return fail('identity')
  const info=await account.json()
  if(info.email_verified!==true||typeof info.email!=='string')return fail('identity')
  if(info.email.trim().toLowerCase()!==owner)return fail('account')
  if(state.startsWith('P-')){
   if(!db)return fail('storage')
   if(!grant.refresh_token)return fail('refresh')
   stage='setup'
   await init(db)
   return await locked(db,async()=>{
    const previous=await get(db,'calendar')
    let calendar=previous
    if(!calendar){
     if(await get(db,'creating'))return fail('setup')
     await put(db,'creating','1')
     const created=await google(grant.access_token,'/calendars','POST',{summary:'Foldwell Pilot',timeZone:zone,description:'Fictional appointment tests only. No client data.'}).catch(async err=>{if([400,401,403,429].includes(err.status))await remove(db,'creating');throw err})
     if(!created?.id||created.id==='primary')return fail('setup')
     calendar=created.id
     await put(db,'calendar',calendar)
     await remove(db,'creating')
    }
    await google(grant.access_token,events(calendar)+'?maxResults=1')
    const session=random()
    await put(db,'grant',await seal(secret,grant.refresh_token))
    await put(db,'session',await hash(session))
    await put(db,'until',String(Date.now()+3600000))
    return sessionRedirect('desk',session,true)
   })
  }
  const proof=Date.now()+'.verified.'+random()
  return redirect(base+'result',proof+'.'+await stamp(proof))
 }catch{return fail(stage)}
}

const zone='America/Chicago'
const dbq=(db,q,...args)=>db.prepare(q).bind(...args)
const init=db=>db.prepare('CREATE TABLE IF NOT EXISTS fw_calendar (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run()
const get=async(db,k)=>(await dbq(db,'SELECT v FROM fw_calendar WHERE k=?',k).first())?.v
const put=(db,k,v)=>dbq(db,'INSERT OR REPLACE INTO fw_calendar(k,v) VALUES(?,?)',k,v).run()
const remove=(db,k)=>dbq(db,'DELETE FROM fw_calendar WHERE k=?',k).run()
async function locked(db,fn){
 const lock=String(Date.now()+90000)
 const acquired=await dbq(db,"INSERT INTO fw_calendar(k,v) VALUES('lock',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v WHERE CAST(v AS INTEGER)<?",lock,Date.now()).run()
 if(!acquired.meta.changes)return page('Update in progress','Wait a moment and <a href="'+base+'desk">refresh</a>.')
 try{return await fn()}finally{await dbq(db,"DELETE FROM fw_calendar WHERE k='lock' AND v=?",lock).run()}
}
async function vaultKey(secret){
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),'HKDF',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:enc.encode(site),info:enc.encode('calendar-pilot-v1')},key,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
const un64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0))
async function seal(secret,token){
 const iv=crypto.getRandomValues(new Uint8Array(12))
 return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await vaultKey(secret),enc.encode(token)))
}
async function access(db,secret,id){
 const [iv,blob]=(await get(db,'grant')).split('.')
 const token=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv)},await vaultKey(secret),un64(blob)))
 const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(7500),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:id,client_secret:secret,refresh_token:token,grant_type:'refresh_token'}).toString()})
 if(!res.ok)throw Error('refresh')
 const grant=await res.json()
 if(!grant.access_token)throw Error('missing')
 return grant.access_token
}
async function google(token,path,method='GET',body,etag){
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'}
 if(etag)headers['If-Match']=etag
 const r=await fetch('https://www.googleapis.com/calendar/v3'+path,{method,headers,redirect:'manual',signal:AbortSignal.timeout(7500),body:body?JSON.stringify(body):undefined})
 if(!r.ok)throw Object.assign(Error('Google request failed'),{status:r.status})
 return r.status===204?null:r.json()
}
const events=id=>'/calendars/'+encodeURIComponent(id)+'/events'
const privateCookie='__Host-foldwell-desk'
function sessionRedirect(route,session,clear=false){
 const r=response(null,303,{Location:base+route})
 r.headers.append('Set-Cookie',privateCookie+'='+session+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(session?3600:0))
 if(clear)r.headers.append('Set-Cookie',cookie+'=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0')
 return r
}
const label=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})
const timeParts=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',hour:'numeric',hourCycle:'h23'})
const minute=60000,hour=60*minute
function slotList(now){
 const slots=[]
 for(let ms=Math.ceil((now+hour)/hour)*hour;ms<now+7*24*hour;ms+=hour){
  const parts=Object.fromEntries(timeParts.formatToParts(ms).map(p=>[p.type,p.value]))
  if(!['Sun','Sat'].includes(parts.weekday)&&['09','11','14'].includes(parts.hour))slots.push(ms)
 }
 return slots
}
const iso=t=>new Date(t).toISOString()
const marker='fw-pilot-test-1'
const testEvent=e=>e.extendedProperties?.private?.foldwell===marker&&!e.attendees?.length&&!e.recurringEventId&&!e.recurrence
const timing=t=>({start:{dateTime:iso(t)},end:{dateTime:iso(t+30*minute)}})
async function desk(request,env,secret,id){
 const db=env.CALENDAR_DB
 const session=request.headers.get('Cookie')?.split(/; */).find(x=>x.startsWith(privateCookie+'='))?.slice(privateCookie.length+1)
 const login=()=>response(null,303,{Location:base+'pilot'})
 if(!db||!session||session.length!==43)return login()
 const post=request.method==='POST'
 if(post&&(request.headers.get('Origin')!==site||!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')))return response('Forbidden',403)
 if(!post&&request.method!=='GET')return response('Method not allowed',405)
 if(post&&await get(db,'session')!==await hash(session))return login()
 const form=post?new URLSearchParams(await request.text()):null
 const handle=async()=>{
  if(await get(db,'session')!==await hash(session)||!(Number(await get(db,'until'))>Date.now()))return login()
  const op=form?.get('op')
  if(op==='disconnect'){
   await db.batch(['session','until','grant','bridge'].map(k=>dbq(db,'DELETE FROM fw_calendar WHERE k=?',k)))
   return sessionRedirect('pilot','')
  }
  if(op==='pair'){
   if(await get(db,'bridge'))return sessionRedirect('desk',session)
   const key=random()
   await put(db,'bridge',await hash(key))
   return page('Retell pilot key','Use this once in the private Retell function header. Keep it out of chat and agent prompts. <br><code style="overflow-wrap:anywhere">'+key+'</code><br><a href="'+base+'desk">Return to schedule</a>')
  }
  if(op==='unlink'){
   await remove(db,'bridge')
   return response(null,303,{Location:base+'desk'})
  }
  return schedule(db,secret,id,request,form,post,false)
 }
 return post?locked(db,handle):handle()
}
function reply(data,status=200){
 return response(JSON.stringify({mode:'fictional demo only',timezone:'America/Chicago',...data}),status,{'Content-Type':'application/json'})
}
async function retell(request,env,secret,id){
 if(request.method!=='POST'||!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return reply({status:'invalid'},400)
 const db=env.CALENDAR_DB
 const key=request.headers.get('X-Foldwell-Pilot')||''
 const denied=()=>reply({status:'unauthorized'},401)
 if(!db||!/^[a-zA-Z0-9_-]{43}$/.test(key))return denied()
 const digest=await hash(key)
 if(await get(db,'bridge')!==digest)return denied()
 const raw=await request.text()
 const args=raw.length<=1024?await Promise.resolve().then(()=>JSON.parse(raw)).catch(()=>null):null
 if(!args||!['check','book','move','cancel'].includes(args.op)||Object.keys(args).some(k=>!['op','slot','revision'].includes(k)||typeof args[k]!=='string'))return reply({status:'invalid'},400)
 const form=new URLSearchParams(args)
 return locked(db,async()=>{
  if(await get(db,'bridge')!==digest)return denied()
  return schedule(db,secret,id,request,form,true,true)
 })
}
async function schedule(db,secret,id,request,form,post,voice){
  const op=form?.get('op')
  const calendar=await get(db,'calendar')
  if(!calendar||calendar==='primary')throw Error('calendar')
  const token=await access(db,secret,id),root=events(calendar),now=Date.now()
  const q=new URLSearchParams({timeMin:iso(now),timeMax:iso(now+8*24*hour),singleEvents:'true',orderBy:'startTime',maxResults:'250'})
  const list=await google(token,root+'?'+q)
  if(list.nextPageToken||!Array.isArray(list.items))throw Error('incomplete')
  const active=list.items.filter(e=>e.status!=='cancelled')
  const mine=active.filter(testEvent)
  const free=slotList(now).filter(t=>!active.some(e=>!e.start?.dateTime||!e.end?.dateTime||!(Date.parse(e.start.dateTime)>=t+30*minute||Date.parse(e.end.dateTime)<=t)))
  const current=mine[0]
  if(voice&&op==='check'){
   if(current&&(mine.length!==1||!current.etag||!await matchesRevision(current,form.get('revision'),true)))
    return reply({status:'pilot_occupied',can_book:false,slots:[],instruction:'No new demo visits. Do not offer times. Ask Sam to reset the pilot. For a visit booked in this call only, check again with its revision.'})
   const day=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'long',month:'long',day:'numeric',year:'numeric'})
   const today=day.format(now)
   let next=now
   while(day.format(next)===today)next+=hour
   const tomorrow=day.format(next)
   return reply({status:'available_times',today,tomorrow,duration_minutes:30,can_book:!current,allowed_action:current?'move':'book',
    slots:free.map(t=>({slot:String(t),time:label.format(t),day:day.format(t)===today?'today':day.format(t)===tomorrow?'tomorrow':'later'}))})
  }
  const conflict=()=>voice?reply({status:'no_change',instruction:'Do not confirm. Check again or ask the owner to reset the demo.'}):response(null,303,{Location:base+'desk?changed=1'})
  if(post){
   const t=Number(form.get('slot'))
   if(mine.length>1||!['book','move','cancel'].includes(op)||(!free.includes(t)&&op!=='cancel'))return conflict()
   if(op==='book'){
    if(current)return conflict()
    const saved=await google(token,root+'?sendUpdates=none','POST',{...timing(t),summary:'Foldwell • Fictional test visit',visibility:'private',reminders:{useDefault:false,overrides:[]},extendedProperties:{private:{foldwell:marker}}})
    if(!saved.id||Date.parse(saved.start?.dateTime)!==t)throw Error('not confirmed')
    if(voice)return confirmation(token,root,saved,t,'booked')
   }else{
    if(!current?.etag||!current.id||!await matchesRevision(current,form.get('revision'),voice))return conflict()
    const path=root+'/'+encodeURIComponent(current.id)+'?sendUpdates=none'
    if(op==='move'){
     const saved=await google(token,path,'PATCH',timing(t),current.etag)
     if(Date.parse(saved.start?.dateTime)!==t)throw Error('not confirmed')
     if(voice)return confirmation(token,root,saved,t,'moved')
    }else {
     await google(token,path,'DELETE',null,current.etag)
     if(voice)return reply({status:'cancelled'})
    }
   }
   return response(null,303,{Location:base+'desk'})
  }
  const revision=current?await hash(current.id+current.etag):''
  const formOpen='<form method="post" action="'+base+'desk"><input type="hidden" name="revision" value="'+revision+'">'
  const available=free.map(t=>'<option value="'+t+'">'+label.format(t)+'</option>').join('')
  const warning=new URL(request.url).search?'<p>That request was not applied. Check the updated times below.</p>':''
  const controls=mine.length>1?'Multiple pilot visits found. Check Google Calendar.':(free.length?formOpen+'<label>Available times<br><select style="font:inherit;padding:12px;margin:10px 0" name="slot">'+available+'</select></label><br><button name="op" value="'+(current?'move':'book')+'">'+(current?'Move test visit':'Book test visit')+'</button></form>':'No available test slots.')+(current?'<br>'+formOpen+'<button style="background:#612030" name="op" value="cancel">Cancel test visit</button></form>':'')
  const paired=await get(db,'bridge')
  const pairing='<hr><b>Retell pilot</b><p>One fictional visit at a time. '+(paired?'Key enabled. Revoke it here to stop agent access.':'A key allows checking times and managing fictional visits only.')+'</p>'+formOpen+'<button name="op" value="'+(paired?'unlink':'pair')+'">'+(paired?'Revoke pilot key':'Create pilot key')+'</button></form>'
  return page('Pilot schedule',warning+'<b>'+(current?'Test visit · '+label.format(new Date(current.start.dateTime)):'No upcoming test visit')+'</b><br>Central time · 30 minutes · next seven days. This reads only the Foldwell Pilot calendar. Changes here update Google Calendar. No invitations are sent.</p>'+controls+pairing+'<hr>'+formOpen+'<button name="op" value="disconnect" style="background:#282831">Disconnect calendar</button></form><p><small>Disconnect removes the saved token and signs you out. The calendar stays in Google. You can also revoke access in your Google account.</small>','',200,'desk')
 }

async function matchesRevision(event,value,voice){
 const full=await hash(event.id+event.etag)
 return value===full||(voice&&value===full.slice(0,16))
}
async function confirmation(token,root,saved,t,status){
 if(!saved.id||!saved.etag)throw Error('incomplete')
 const verified=await google(token,root+'/'+encodeURIComponent(saved.id))
 if(verified.id!==saved.id||!verified.etag||verified.status!=='confirmed'||!testEvent(verified)||
    Date.parse(verified.start?.dateTime)!==t||Date.parse(verified.end?.dateTime)!==t+30*minute)
  throw Error('unverified')
 return reply({status,verified:true,time:label.format(t),revision:(await hash(verified.id+verified.etag)).slice(0,16)})
}
