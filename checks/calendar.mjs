import {strict as assert} from 'node:assert'
import {calendarSession} from '../desk-code/calendar.mjs'
import {vault,nonce} from '../desk-code/core.mjs'
const key=nonce(),sub='sub_example',events=new Map()
const a={sub,profile:await vault(key,sub,{duration:'30'}),calendar:await vault(key,sub+'/calendar',{id:'dedicated',refresh:'example'}),status:'active'}
const creds={clientId:'test',secret:'test'}
let counter=0
async function mock(url,opts){
 if(url.endsWith('/token'))return Response.json({access_token:'example'})
 const path=new URL(url)
 assert(path.pathname.startsWith('/calendar/v3/calendars/dedicated/events'))
 const id=path.pathname.split('/').pop()
 const current=events.get(id)
 if(opts.method==='GET'){
 if(id!=='events')return current?Response.json(current):new Response(null,{status:404})
 const time=Date.parse(path.searchParams.get('timeMin')),end=Date.parse(path.searchParams.get('timeMax'))
 return Response.json({items:[...events.values()].filter(e=>Date.parse(e.end.dateTime)>time&&Date.parse(e.start.dateTime)<end)})
 }
 if(opts.method!=='POST')assert.equal(opts.headers['If-Match'],current.etag)
 if(opts.method==='DELETE'){events.delete(id);return new Response(null,{status:204})}
 const record={...current,...JSON.parse(opts.body),status:'confirmed',etag:String(++counter)}
 events.set(record.id,record)
 return Response.json(record)
}
await assert.rejects(calendarSession({...a,status:'past_due'},key,creds,mock))
await assert.rejects(calendarSession({...a,sub:'sub_other'},key,creds,mock))
const execute=await calendarSession(a,key,creds,mock)
const slots=[1,2].map(d=>new Date(Date.now()+86400000*d).toISOString())
const run=options=>execute({callerKey:'verified-a',bookingKey:'1',slot:slots[0],confirmed:true,...options},slots,(k,fn)=>fn())
assert((await run({op:'check'})).available)
await assert.rejects(run({op:'book',confirmed:false}))
await assert.rejects(run({op:'book',slot:'2031-01-01T00:00:00.000Z'}))
const first=await run({op:'book'})
assert.deepEqual(await run({op:'book'}),first)
assert(!(await run({op:'check'})).available)
await assert.rejects(run({op:'book',bookingKey:'2'}))
await assert.rejects(run({op:'move',slot:slots[1],revision:'old'}))
const second=await run({op:'move',slot:slots[1],revision:first.revision})
assert((await run({op:'check'})).available)
await assert.rejects(run({op:'cancel',callerKey:'other',revision:second.revision}))
assert.equal((await run({op:'cancel',revision:second.revision})).status,'cancelled')
assert.equal(events.size,0)
console.log('PASS calendar HTTP fixture • encrypted isolation, consent, conflict, retry, move, stale revision, cancellation')
