import assert from 'node:assert/strict'
import {sample,simulate} from '../desk-preview.js'
import {mailbox} from '../desk-code/notifications.mjs'
const act=async(op,data={})=>(await simulate('/'+op,{body:JSON.stringify(data)})).json()
assert.equal((await act('me')).tasks.length,0)
let state=await act('switch')
assert.equal(state.tasks.length,4)
for(const hours of [0,24,72,96]){
 const {tasks}=await act('clock',{hours})
 const ready=tasks.filter(x=>x.status==='Ready for review'&&x.audience==='Customer')
 assert.equal(ready.length,hours===96?0:1)
 if(ready.length)assert.equal(ready[0].kind,hours?'reminder':'welcome')
}
await act('clock',{hours:24})
assert((await act('pause',{pause:true})).tasks.every(x=>x.audience==='Owner'||x.status==='Paused'))
await act('pause',{pause:false})
await act('switch')
await act('submit',{profile:sample})
state=await act('switch')
assert(state.tasks.every(x=>x.audience==='Owner'))
assert(state.tasks.some(x=>x.kind==='Owner review'))
assert((await act('review',{decision:'Approve draft'})).tasks.some(x=>x.kind==='Customer review'))
assert((await act('confirm')).tasks.every(x=>x.audience==='Owner'))
const activity=(await act('examples')).accounts[0].activity
assert.equal(activity.filter(x=>x.data.missed).length,1)
assert.equal(activity.filter(x=>x.data.callback).length,1)
assert.equal(activity.filter(x=>x.kind==='appointment').length,1)
assert.equal(mailbox([{sub:'a',kind:'welcome',due:0}],[{sub:'b',stage:'Awaiting setup',status:'active'}],0,false).length,0)
console.log('PASS reminder timing, expiration, pause, isolation, approval, client confirmation and activity fixtures')
