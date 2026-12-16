// Review-host UI only. The scenario is independent of customer records.
export const prospects=[
 ['Cedar Bend HVAC','Frisco, TX',399,0],['Larkspur Auto','Denver, CO',199,1],
 ['Northline Electric','Phoenix, AZ',399,2],['Stonefield Fence','Celina, TX',199,3]
]
const stages=['New','Contacted','Demo booked','Proposal','Won','Closed']
export const series={Calls:[9,14,10,17,15,6,4],Minutes:[24,37,28,46,43,18,9]}
export function estimate(minutes,monthly=399){
 const fees=Math.round(monthly*4.1+30)/100
 const cost=Math.round((minutes*.12+2+fees)*100)/100
 return {cost,fees,remaining:Math.round((monthly-cost)*100)/100}
}
export const potential=()=>prospects.reduce((s,p)=>s+(p[3]<4?p[2]:0),0)
let tab='Overview',metric='Calls',usage=205
export function drawOwner({app,data,list,records,button,send,money,example}){
 const a=data.accounts[0]
 app.innerHTML='<small>Foldwell / Owner preview</small><div class="row"><h1>Front Desk</h1><div id="stop"></div></div><div class="tabs"></div><div id="workspace"></div>'
 const host=app.querySelector('#workspace'),tabs=app.querySelector('.tabs')
 button(app.querySelector('#stop'),data.paused?'Resume setup':'Pause setup',()=>send('pause',{pause:!data.paused}),data.paused?'primary':'quiet')
 const names=['Overview','Pipeline','Approvals','Activity','Messages','System']
 function show(name){
 tab=name
 tabs.replaceChildren()
 for(const n of names)button(tabs,n,()=>show(n),n===tab?'primary':'quiet')
 host.replaceChildren()
 if(data.paused)host.insertAdjacentHTML('beforeend','<p class="warning">Setup and draft approval paused. No live calls or sends are connected.</p>')
 const body=document.createElement('div');host.append(body)
 if(tab==='Messages'){body.className='panel';body.append(list);return}
 if(tab==='Approvals'||tab==='Activity'){
  body.innerHTML='<h2>'+(tab==='Approvals'?'Receptionist approvals':'Call history')+'</h2>'
  if(tab==='Approvals'&&!a.profile){
   body.insertAdjacentHTML('beforeend','<p>Waiting for onboarding. Load a fictional submission to review the greeting and call rules.</p>')
   button(body,'Load sample submission',async()=>{if(!data.paused&&!a.hold)await send('submit',{profile:example})},'primary')
   body.lastElementChild.disabled=data.paused||a.hold
  }
  if(tab==='Activity'&&!a.activity.length)body.insertAdjacentHTML('beforeend','<p>Load fictional calls to search transcripts and filter callback requests.</p>')
  body.append(records);return
 }
 if(tab==='System'){
  body.className='panel'
  body.innerHTML='<h2>System status</h2><p>Preview configuration only. No live uptime checks.</p>'
  for(const [k,v] of [['Setup and approvals',data.paused?'Paused':'Enabled in preview'],['Stripe','Separate test checkout'],['Customer calendar','Simulated'],['Retell and phone numbers','Disconnected'],['Outgoing email','Drafts only'],['Spending allowance','$0.00']])body.insertAdjacentHTML('beforeend','<div class="line"><b>'+k+'</b><span>'+v+'</span></div>')
  body.insertAdjacentHTML('beforeend','<p>Pause setup blocks new submissions and approvals here. It cannot stop calls on a connected carrier.</p>');return
 }
 if(tab==='Pipeline'){
  body.className='panel'
  body.innerHTML='<small>Fictional prospects</small><h2>Sales pipeline</h2><p id="potential"></p>'
  const update=()=>body.querySelector('#potential').textContent=prospects.filter(p=>p[3]<4).length+' open · '+money(potential())+' potential monthly revenue. Excluded from MRR.'
  for(const p of prospects){
   const row=document.createElement('div');row.className='line'
   row.innerHTML='<div><b>'+p[0]+'</b><br>'+p[1]+' · '+money(p[2])+'/mo</div>'
   const select=document.createElement('select');select.setAttribute('aria-label',p[0]+' stage')
   stages.forEach((s,i)=>select.add(new Option(s,i,false,p[3]===i)))
   select.onchange=()=>{p[3]=Number(select.value);update()}
   row.append(select);body.append(row)
  }
  update();return
 }
 body.innerHTML='<div class="tiles"><div><span>Monthly recurring</span><strong>'+money(a.monthly)+'</strong>1 Managed plan</div><div><span>Est. expenses</span><strong id="cost"></strong>Voice, line and fees</div><div><span>Est. contribution</span><strong id="net"></strong><span id="margin"></span></div></div><div class="split"><section class="panel"><small>Sample week</small><div id="chartButtons"></div><div id="plot"></div></section><section class="panel"><small>Monthly cost model</small><label for="minutes">Call minutes · <output id="usage"></output></label><input type="range" id="minutes" min="0" max="750" step="5"><div id="breakdown"></div></section></div><div class="line"><b id="review"></b><div id="go"></div></div><p>Fictional figures. Monthly costs assume $0.12 per minute, a $2 line and 4.1% plus $0.30 in fees. Contribution excludes labor, overhead and tax. The weekly chart and sample transcripts are independent examples.</p>'
 const find=id=>body.querySelector('#'+id)
 find('review').textContent=a.hold?'Account on hold':a.stage
 button(find('go'),'Open approvals →',()=>show('Approvals'))
 function graph(){
  const bars=series[metric],max=Math.max(...bars)
  find('chartButtons').replaceChildren()
  for(const key of Object.keys(series))button(find('chartButtons'),key,()=>{metric=key;graph()},metric===key?'primary':'quiet')
  find('plot').innerHTML='<strong>'+bars.reduce((s,v)=>s+v,0)+' '+metric.toLowerCase()+'</strong><div class="bars">'+bars.map((v,i)=>'<div>'+v+'<i style="height:'+Math.round(v/max*110)+'px"></i>'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]+'</div>').join('')+'</div>'
 }
 function model(){
  usage=Number(find('minutes').value)
  const m=estimate(usage,a.monthly)
  find('usage').textContent=usage+' / '+a.minutes
  find('cost').textContent=money(m.cost)
  find('net').textContent=money(m.remaining)
  find('margin').textContent=(100*m.remaining/a.monthly).toFixed(1)+'% before overhead'
  find('breakdown').innerHTML=[['Voice usage',usage*.12],['Local number',2],['Payment fees',m.fees]].map(([label,n])=>'<div class="line">'+label+'<b>'+money(n)+'</b></div>').join('')
 }
 find('minutes').value=usage;find('minutes').oninput=model;model();graph()
 }
 show(tab)
}
