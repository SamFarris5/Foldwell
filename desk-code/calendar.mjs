// Internal only. Callers supply a verified account, approved UTC slots and a per-account lock.
// Never accept account, calendar ID, caller key or allowed slots directly from a model.
import {check,vault,hash} from './core.mjs'
export async function calendarSession(account,key,credentials,request){
 const {sub,calendar,profile,status,hold}=account
 check(sub&&calendar&&profile&&status==='active'&&!hold&&credentials&&request,403)
 const {id,refresh}=await vault(key,sub+'/calendar',calendar,true)
 const v=await vault(key,sub,profile,true)
 check(id&&id!=='primary'&&refresh&&Number.isInteger(+v.duration),403)
 const root='https://www.googleapis.com/calendar/v3'
 const token=await request('https://oauth2.googleapis.com/token',{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),body:new URLSearchParams({client_id:credentials.clientId,client_secret:credentials.secret,refresh_token:refresh,grant_type:'refresh_token'})})
 check(token.ok,503)
 const {access_token}=await token.json()
 check(access_token,503)
 const path='/calendars/'+encodeURIComponent(id)+'/events'
 async function google(route,method='GET',data,etag){
  const r=await request(root+route,{method,redirect:'error',signal:AbortSignal.timeout(7000),headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json',...etag&&{'If-Match':etag}},body:data?JSON.stringify(data):undefined})
  if(r.status===404||r.status===410)return null
  check(r.ok,[409,412].includes(r.status)?409:503)
  return r.status===204?{}:r.json()
 }
 const startEnd=slot=>{
  const dt=Date.parse(slot)
  check(Number.isFinite(dt)&&dt>Date.now()&&new Date(dt).toISOString()===slot)
  return {start:{dateTime:slot},end:{dateTime:new Date(dt+Number(v.duration)*60000).toISOString()}}
 }
 async function available(range,skip){
  const args=new URLSearchParams({timeMin:range.start.dateTime,timeMax:range.end.dateTime,singleEvents:'true',showDeleted:'false',maxResults:'100'})
  const response=await google(path+'?'+args)
  check(Array.isArray(response?.items)&&!response.nextPageToken,503)
  return !response.items.some(x=>x.id!==skip&&x.status!=='cancelled'&&x.transparency!=='transparent')
 }
 return async function schedule({op,callerKey,bookingKey,slot,revision,confirmed},allowedSlots,exclusive){
  check(['check','book','move','cancel'].includes(op)&&callerKey&&bookingKey)
  const eventId=await hash(JSON.stringify([sub,callerKey,bookingKey]))
  const target=path+'/'+eventId
  if(op!=='cancel')check(allowedSlots.includes(slot),409)
  const range=op==='cancel'?null:startEnd(slot)
  if(op==='check')return {available:await available(range)}
  check(confirmed===true&&typeof exclusive==='function',403)
  return exclusive(sub,async()=>{
   const current=await google(target)
   const matches=x=>x?.id===eventId&&x.status==='confirmed'&&x.extendedProperties?.private?.foldwell===eventId
   const same=x=>matches(x)&&Date.parse(x.start.dateTime)===Date.parse(range.start.dateTime)&&Date.parse(x.end.dateTime)===Date.parse(range.end.dateTime)
   if(op==='book'&&current){check(same(current),409);return {status:'booked',revision:current.etag}}
   if(op!=='book')check(matches(current)&&revision&&current.etag===revision,409)
   if(op==='cancel'){
    check(await google(target+'?sendUpdates=none','DELETE',null,revision),503)
    const result=await google(target)
    check(!result||result.status==='cancelled',503)
    return {status:'cancelled'}
   }
   check(await available(range,op==='move'?eventId:null),409)
   if(op==='book')await google(path+'?sendUpdates=none','POST',{id:eventId,summary:'Service appointment',visibility:'private',extendedProperties:{private:{foldwell:eventId}},...range})
   else await google(target+'?sendUpdates=none','PATCH',range,revision)
   const verified=await google(target)
   check(same(verified)&&verified.etag,503)
   return {status:op==='move'?'moved':'booked',revision:verified.etag}
  })
 }
}
