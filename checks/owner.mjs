import assert from 'node:assert/strict'
import {estimate,potential,prospects,series} from '../owner-preview.js'
import {simulate,sample} from '../desk-preview.js'
assert.equal(estimate(750).remaining,290.34)
assert.equal(estimate(0).cost,18.66)
assert.equal(potential(),1196)
prospects[0][3]=4
assert.equal(potential(),797)
assert.equal(series.Minutes.reduce((s,v)=>s+v),205)
const act=(op,body)=>simulate('/'+op,{body:JSON.stringify(body)})
await act('switch')
await act('pause',{pause:true})
assert.equal((await act('submit',{profile:sample})).status,409)
await act('pause',{pause:false})
await act('submit',{profile:sample})
await act('pause',{pause:true})
assert.equal((await act('review',{decision:'Approve draft'})).status,409)
console.log('PASS monthly model, pipeline, chart and pause controls')
