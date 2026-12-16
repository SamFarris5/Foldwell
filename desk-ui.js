const app=document.querySelector('#app'),notice=document.querySelector('#notice'),nav=document.querySelector('#nav')
const preview=location.hostname.endsWith('.foldwell.pages.dev')
const sandbox=preview&&location.pathname==='/sandbox'
const ownerPreview=preview&&!sandbox?await import('./owner-preview.js'):null
const demo=sandbox?await import('./sandbox-ui.js'):preview?await import('./desk-preview.js'):null
const request=preview?demo.simulate:fetch.bind(window)
if(sandbox){
 document.querySelector('footer').textContent='Test environment only. No live service or delivery.'
 document.querySelector('header').insertAdjacentHTML('afterend','<section class="panel blue"><b>Stripe sandbox</b> · Fictional details only. We store test status and a draft fingerprint, not your answers.</section>')
}else if(preview){
 document.querySelector('footer').textContent='Fictional preview. Refresh to reset. No sign-in, payments, calls or email.'
 document.querySelector('header').insertAdjacentHTML('afterend','<section class="panel blue"><b>Interactive preview</b> · Fictional data only. Nothing is saved or sent.</section>')
}
const base='/api/front/'
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const money=x=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x)
const count=(n,label)=>n+' '+label+(n===1?'':'s')
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0)
let data
function button(where,title,action,style=''){
 const b=document.createElement('button')
 b.type='button';b.textContent=title;b.className=style
 b.onclick=async()=>{b.disabled=true;notice.textContent='';try{await action()}catch(err){notice.textContent=err.message}finally{b.disabled=false}}
 where.append(b)
}
async function send(action,body){
 const res=await request(base+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 if(!res.ok)throw Error((await res.json()).error)
 await load()
}
function detail(title,body){return '<details><summary>'+esc(title)+'</summary><pre>'+esc(body)+'</pre></details>'}
async function load(){
 notice.textContent='';const r=await request(base+'me',{cache:'no-store'})
 if(sandbox&&!r.ok)throw Error('No active sandbox checkout. Access expired or suspended.')
 if(r.status===401){
 data=null
 nav.textContent='Front Desk'
 app.innerHTML='<small>Client access</small><h1>Your front desk,<br>in one place.</h1><p>Set your greeting, share your business hours and review how your receptionist will handle calls.</p><section class="panel blue"><h2>Let’s get started.</h2><p>Use the Google account matching your checkout email. Signing in doesn’t give us calendar access. You can connect a separate appointments calendar later.</p><a class="btn" href="'+base+'login">Sign in with Google ↗</a></section><p>Use Gmail or Google Workspace. Paid with another email? Contact Foldwell for help. Never send passwords or card details.</p>'
 return
 }
 if(!r.ok)throw Error('Portal unavailable. Contact Foldwell for setup help.')
 data=await r.json()
 nav.replaceChildren()
 if(sandbox)nav.textContent='Stripe sandbox';else if(preview)button(nav,data.admin?'View as client':'View as owner',()=>send('switch',{}),'quiet')
 else button(nav,'Sign out',()=>send('logout',{}),'quiet')
 const {admin,accounts,paused,tasks,live}=data
 app.innerHTML='<small>'+(admin?'Owner workspace':'Client workspace')+'</small><h1>'+(admin?'Operations':'Your front desk')+'</h1>'+(paused?'<p>Setup is paused.</p>':'')
 if(admin){
 const mrr=sum(accounts,a=>a.status==='active'?a.monthly:0)
 app.innerHTML+='<section class="panel blue"><small>'+(live?'Live billing feed configured':'Billing feed in test mode')+' · Delivery and spending locked</small><strong>'+money(mrr)+' active MRR · '+money(sum(accounts,a=>a.paid/100))+' invoices captured</strong><p>Up to 100 recent subscriptions. Gross paid amounts include tax. Excludes refunds and processing fees.</p></section>'
 const list=document.createElement('details')
 list.open=true
 list.innerHTML='<summary>Notifications and draft emails ('+tasks.length+')</summary><p>Delivery is off. Expand a message to review it. Dismiss removes it from this queue.</p>'
 if(preview){
  list.insertAdjacentHTML('beforeend','<small>Test clock · '+data.hours+' hours after checkout</small>')
  for(const hours of [0,24,72,96])button(list,hours===0?'Checkout':'+'+hours+' hours',()=>send('clock',{hours}),hours===data.hours?'primary':'quiet')
 }
 for(const x of tasks){
  const row=document.createElement('details')
  row.innerHTML='<summary>'+esc(x.audience+' · '+x.draft.subject)+'</summary><p>'+esc(x.status+' · '+x.sub.slice(-6)+' · '+new Date(x.due*1000).toLocaleString())+'</p><pre>'+esc(x.draft.body)+'</pre>'
  button(row,'Dismiss',()=>send('dismiss',{id:x.id}),'quiet')
  list.append(row)
 }
 if(ownerPreview){
  const records=document.createElement('div')
  for(const account of accounts)card(account,records)
  ownerPreview.drawOwner({app,data,list,records,button,send,money,example:demo.sample})
  return
 }
 app.append(list)
 button(app,paused?'Resume setup':'Pause setup',()=>send('pause',{pause:!paused}))
 }
 if(!accounts.length)app.insertAdjacentHTML('beforeend','<p>'+(admin?'No subscriptions recorded yet.':'No eligible Front Desk subscription is linked to this sign-in. Check your checkout email or contact Foldwell.')+'</p>')
 for(const a of accounts)card(a)
}
function card(a,parent=app){
 const el=document.createElement('section');el.className='panel';parent.append(el)
 const {admin,paused}=data,{sub,version,profile,stage,activity}=a
 const action=(name,extra={})=>send(name,{sub,version,...extra})
 el.innerHTML='<small>'+esc(a.plan)+' · '+(sandbox?'Test payment verified':esc(a.status)+' · '+esc(sub.slice(-6)))+'</small><h2>'+esc(profile?.business||'Front Desk')+'</h2><p>'+esc(a.hold?'On hold':stage)+' · '+esc(a.phone||'No number assigned')+'</p>'
 if(admin){
 const cost=a.minutes*.12+2
 el.innerHTML+='<p>'+money(a.monthly)+'/mo · '+money(cost)+' modelled full voice usage · '+money(a.monthly-cost)+' before fees, labor and other services.</p>'
 if(profile)el.innerHTML+=detail('Draft checks',Object.entries(a.checks).map(([k,v])=>k+' — '+(v?'Pass':'Review')).join('\n'))+detail('Voice draft',a.config.prompt)+detail('Chat draft',JSON.stringify(a.config.chat,null,2))
 for(const decision of [a.hold?'Resume':'Hold',...profile?['Request edits']:[],...stage==='Owner review'&&!a.hold&&!paused&&a.status==='active'?['Approve draft']:[]])button(el,decision,()=>action('review',{decision}),'quiet')
 }else if(a.enabled){
 if(!paused&&a.status==='active'&&['Awaiting setup','Changes requested','Checks failed'].includes(stage))button(el,profile?'Revise details':'Set up your receptionist →',()=>wizard(a),'primary')
 if(stage==='Customer review'&&!paused&&a.status==='active')button(el,'Confirm details for testing',()=>action('confirm'))
 if(a.calendar)button(el,'Disconnect calendar',()=>action('disconnect'),'quiet')
 else if(!preview&&profile&&a.plan!=='Starter'&&!paused&&a.status==='active')el.insertAdjacentHTML('beforeend','<p>Google will create a dedicated appointments calendar. Other calendars won’t block time here. Scheduling requires separate testing.</p><a href="'+base+'connect?sub='+encodeURIComponent(sub)+'">Connect calendar ↗</a>')
 }
 if(preview&&profile&&!admin)el.insertAdjacentHTML('beforeend','<p>Preview only · Calendar and live provider actions are disabled.</p>')
 if(sandbox&&stage==='Owner review')el.insertAdjacentHTML('beforeend','<p>Draft generated and checks passed. The test stops here. No receptionist or phone number was purchased.</p>')
 if(profile)el.insertAdjacentHTML('beforeend',detail('Business details',Object.entries(profile).map(([k,v])=>k+' — '+v).join('\n')))
 const calls=activity.filter(x=>x.kind==='call')
 el.insertAdjacentHTML('beforeend','<section><b>Recent activity</b><p>'+count(calls.length,'call')+' · '+count(Math.ceil(sum(calls,x=>x.seconds)/60),'minute')+' · '+count(activity.filter(x=>x.kind==='appointment').length,'appointment')+(admin?' · '+money(sum(activity,x=>x.cents)/100)+' tracked costs':'')+'</p></section>')
 if(preview&&!sandbox&&!activity.length)button(el,'Show fictional call history',()=>send('examples',{}),'quiet')
 if(activity.length){
 el.insertAdjacentHTML('beforeend','<p>'+count(calls.filter(x=>x.data.callback).length,'callback request')+' · '+count(calls.filter(x=>x.data.missed).length,'missed call')+'</p>')
 let mode='all'
 const controls=document.createElement('div')
 el.append(controls)
 const filter=document.createElement('input');filter.placeholder='Search calls, callbacks and appointments';el.append(filter)
 const list=document.createElement('div');el.append(list)
 for(const [value,label] of [['all','All activity'],['callback','Callbacks'],['missed','Missed calls'],['appointment','Appointments']])button(controls,label,()=>{mode=value;filter.oninput()},'quiet')
 filter.oninput=()=>{const visible=activity.filter(x=>mode==='all'||(mode==='appointment'?x.kind==='appointment':x.data[mode]===true)).filter(x=>JSON.stringify(x.data).toLowerCase().includes(filter.value.toLowerCase()))
 list.innerHTML=visible.map(x=>detail((x.data.caller||x.data.service||x.kind)+' · '+new Date(x.at*1000).toLocaleString(),Object.entries(x.data).filter(([k,v])=>v!==false).map(([k,v])=>k.toUpperCase()+'  '+(v===true?'Yes':v)).join('\n\n'))).join('')||'<p>No matching activity.</p>'}
 filter.oninput()
 }else el.insertAdjacentHTML('beforeend','<p>No activity imported.</p>')
}
function wizard(a){
 const v={zone:'America/Chicago',name:'Avery',voice:'Tamsin',duration:'30',...demo?.sample,...a.profile}
 let i=0
 function render(){
 const [title,fields]=data.steps[i]
 app.innerHTML='<form><small>Front Desk / Step '+(i+1)+' of 4</small><progress value="'+(i+1)+'" max="4"></progress><h2>'+esc(title)+'</h2><p>Use public business details only. Leave out passwords and customer records. Submit on the final step.</p></form>'
 const f=app.querySelector('form')
 for(const [k,label] of Object.entries(fields)){
 const l=document.createElement('label');l.textContent=label
 const x=document.createElement(k==='zone'?'select':['location','hours','services','pricing','faq','rules','emergency','transfer','notes','followup'].includes(k)?'textarea':'input')
 if(k==='zone')for(const zone of [...new Set([v.zone,...Intl.supportedValuesOf('timeZone')])])x.add(new Option(zone.replaceAll('_',' '),zone))
 else if(x.tagName==='INPUT')x.type=({phone:'tel',destination:'tel',email:'email',duration:'number'})[k]||'text'
 if(k==='duration'){x.min=5;x.max=480}
 if(k==='area'){x.pattern='[2-9][0-9]{2}';x.inputMode='numeric';x.placeholder='972'}
 if(k==='destination')x.pattern='[+]1[2-9][0-9]{9}'
 x.name=k;x.required=!['destination','notes'].includes(k);if(k!=='zone')x.maxLength=1500;x.value=v[k]||''
 x.oninput=()=>v[k]=x.value;l.append(x);f.append(l)
 }
 button(f,i?'Back':'Exit',()=>i?(i--,render()):load(),'quiet')
 const next=document.createElement('button');next.textContent=i===3?'Submit for review →':'Continue →';next.className='primary';f.append(next)
 f.onsubmit=async event=>{
 event.preventDefault();Object.assign(v,Object.fromEntries(new FormData(f)))
 if(i<3){i++;render();return}
 next.disabled=true
 try{await send('submit',{sub:a.sub,version:a.version,profile:v})}catch(err){notice.textContent=err.message;next.disabled=false}
 }
 window.scrollTo(0,0)
 }
 render()
}
load().catch(err=>app.textContent=err.message)
