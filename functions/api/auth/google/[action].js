// Foldwell private OAuth preflight. No durable token storage or calendar writes.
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
function page(title,copy,button='',status=200){
 return response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Calendar check • Foldwell</title>
 <style>body{font:17px/1.55 Arial;color:#191922;background:#f7f7f3;margin:10vh auto;padding:6vw;max-width:600px}h1{font-size:clamp(36px,6vw,60px);line-height:1.04;letter-spacing:-.055em}b,a{color:#244aff}p{margin:24px 0}button{font:inherit;background:#244aff;color:white;padding:13px 20px;border:0;border-radius:30px;cursor:pointer}small{color:#535560}hr{border:0;border-top:1px solid #ccc;margin:32px 0}</style>
 <b>Foldwell.</b> &nbsp; <small>Calendar / private pilot</small><hr><h1>${title}</h1><p>${copy}</p>${button?'<form method="post" action="'+base+'start"><button>'+button+' ↗</button></form>':''}<hr><a href="/#privacy">Privacy</a> · <a href="/">Back to Foldwell</a></html>`,status,button?{'Referrer-Policy':'same-origin'}:{})
}
function redirect(location,value=''){
 return response(null,303,{Location:location,'Set-Cookie':cookie+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+(value?600:0)})
}
export async function onRequest({request,env}){
 const u=new URL(request.url),action=u.pathname.slice(base.length)
 if(u.origin!==site||!['start','callback','result'].includes(action))return response('Not found',404)
 const id=env.GOOGLE_CLIENT_ID?.trim(),secret=env.GOOGLE_CLIENT_SECRET?.trim()
 if(!id?.endsWith('.apps.googleusercontent.com')||!secret)return page('Setup pending','The calendar connection is waiting for production credentials. No calendar has been connected.', '',503)
 const saved=(request.headers.get('Cookie')||'').split(/; */).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||''
 const stamp=async (value)=>{const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return b64(await crypto.subtle.sign('HMAC',k,enc.encode('foldwell-verify-v1:'+value)))}
 const messages={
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
 const fail=key=>redirect(base+'start?retry='+key)
 if(action==='start'){
  if(request.method==='GET')return page(u.search?'Authorization incomplete':'Check Google Calendar', (Object.hasOwn(messages,reason)?messages[reason]+' ':'')+'Only '+owner+' can complete this check. Google will ask for permission to manage separate calendars created by this app. This check verifies access and discards the token. It does not read your existing events or create bookings.','Continue with Google')
  if(request.method!=='POST'||request.headers.get('Origin')!==site)return response('Invalid origin',403)
  const state=random(),verifier=random(),data=[Date.now(),state,verifier].join('.')
  const query=new URLSearchParams({client_id:id,redirect_uri:site+base+'callback',response_type:'code',scope:'openid email '+scope,access_type:'online',prompt:'select_account',login_hint:owner,state,code_challenge:await hash(verifier),code_challenge_method:'S256'})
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
  const proof=Date.now()+'.verified.'+random()
  return redirect(base+'result',proof+'.'+await stamp(proof))
 }catch{return fail(stage)}
}
