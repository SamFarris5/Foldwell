import {sample} from './desk-preview.js'
export {sample}
const el=document.querySelector('#app')
const session=new URLSearchParams(location.hash.slice(1)).get('session')
history.replaceState(null,'','/sandbox')
async function post(op,body='{}'){
 return fetch('/api/sandbox/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body})
}
export async function simulate(path,opts){
 return post(path.split('/').pop(),opts?.body)
}
async function start(){
 if(location.origin!=='https://front-desk-review.foldwell.pages.dev')throw Error('Review environment only.')
 if(session){
  for(let i=0;i<7;i++){
   const res=await post('claim',JSON.stringify({session}))
   if(res.ok)break
   if(res.status!==409)throw Error('Test payment could not be verified.')
   el.textContent='Waiting for signed Stripe confirmation…'
   await new Promise(resolve=>setTimeout(resolve,1500))
  }
 }
 if(!(await post('me')).ok)throw Error('No active sandbox checkout. Open this page from a completed Stripe test payment.')
 await import('./desk-ui.js')
}
start().catch(e=>el.textContent=e.message)
