import {letter,site} from './core.mjs'
const alerts={
 'Purchase received':'Payment verified. Check the intake queue and confirm the agreed scope.',
 'Owner review':'Onboarding complete. Review the generated greeting, routing rules and booking requirements.',
 'Checks failed':'Setup needs attention. Review the failed checks and request corrections before proceeding.',
 'Billing review':'Billing needs review. Verify the latest invoice and subscription status before resuming setup.',
 'Provider testing required':'Customer confirmed their details. Run the approved test plan before activation.',
 'Receptionist created':'A receptionist has been created. Verify the assigned number and run final acceptance tests.'
}
export function notice(job,account,t,paused=false){
 const {kind,due}=job
 const internal=Object.hasOwn(alerts,kind)
 let draft
 if(internal)draft={subject:'Foldwell · '+kind,body:alerts[kind]+'\n\nOpen the private owner dashboard at '+site+'/frontdesk. Account ending '+job.sub.slice(-6)+'.'}
 else if(['welcome','reminder'].includes(kind))draft=letter(kind)
 else if(kind==='Customer review')draft={subject:'Please confirm your Front Desk details',body:'Your draft is ready for review. Sign in at '+site+'/frontdesk to check your business details. Confirm them for testing or contact Foldwell for corrections. No calls are live yet.'}
 else if(kind==='Changes requested')draft={subject:'One more step for your Front Desk',body:'Please revisit your business details at '+site+'/frontdesk. Check your hours, transfer number and appointment instructions, then submit the corrected details for review.'}
 let status='Ready for review'
 if(!account||job.sub!==account.sub||!draft||job.state==='closed'||job.state==='dismissed')status='Closed'
 else if(!internal&&(account.status!=='active'||account.hold||paused))status='Paused'
 else if(!internal&&(['welcome','reminder'].includes(kind)?account.profile||account.stage!=='Awaiting setup':account.stage!==kind))status='Closed'
 else if(!internal&&t-due>=86400)status='Expired'
 else if(due>t)status='Scheduled'
 return {...job,draft,status,audience:internal?'Owner':'Customer'}
}
// Read-only composition. The clock controls eligibility only. No transport or external requests.
export function mailbox(jobs,accounts,clock,paused){
 const map=new Map(accounts.map(a=>[a.sub,a]))
 return jobs.map(j=>notice(j,map.get(j.sub),clock,paused)).filter(j=>!['Closed','Expired'].includes(j.status)).sort((a,b)=>a.due-b.due)
}
