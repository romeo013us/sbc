'use strict';
(()=>{
 const guide=document.getElementById('sbcPolicyGuide');if(!guide)return;
 const body=guide.querySelector('[data-policy-body]'),status=guide.querySelector('[data-policy-status]');
 if(!body||!status)return;
 const permitted=new Set(['owner','account_manager','lead_researcher','hr_manager','fulfillment']);
 const financial=new Set(['owner','account_manager','hr_manager']);
 const text=(tag,value,parent=body)=>{const e=document.createElement(tag);e.textContent=String(value);parent.append(e);return e;};
 const cash=c=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(c/100);
 const rate=b=>String(b/100)+'%';
 const list=items=>{const ul=document.createElement('ul');for(const item of items)text('li',item,ul);body.append(ul);};
 const link=(label,url)=>{const p=document.createElement('p'),a=document.createElement('a');a.textContent=label;a.href=url;a.target='_blank';a.rel='noopener noreferrer';p.append(a);body.append(p);};
 const get=async url=>{const r=await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok===false)throw Error('Authenticated policy read unavailable');return d;};
 const roles={
  owner:['Approve actual product pricing, documented margin, signed terms, hiring, fulfillment evidence and recorded payouts. Review sales performance, research capacity, customer satisfaction and renewals.'],
  account_manager:['Discover customer needs; sell across approved categories; use approved prices and truthful website previews. Record attribution, calls, quotes, follow-ups, collected sales and handoff. Do not promise unverified product availability, costs, delivery or commission.'],
  lead_researcher:['Research real businesses and usable public contacts, source and address evidence; 16 submissions daily, 20 stretch. Support two AMs per researcher as a planning ratio. Do not mark a lead as consented or independently verified without evidence.'],
  hr_manager:['Maintain signed agreements, attendance, training, payroll and compensation records; review corrections and discrepancies. Do not duplicate canonical pay records or approve/execute payouts without owner authority.'],
  fulfillment:['Accept assigned work, use approved customer scope, document production, proof, QA/revisions and delivery handoff. Record actual evidence promptly: a claimed completion is not a verified delivery or commission authorization.']
 };
 let epoch=0;
 function clear(){epoch++;body.replaceChildren();status.textContent='Open to load your role-specific policy.';}
 function catalog(role){
  text('h3','Our company and products');
  text('p','Successful By Choice is a business solutions company. Sell or support only approved, currently available products and services; category comparisons do not establish vendor affiliation or availability.');
  link('SBCMIA.com — business solutions and custom services','https://sbcmia.com/');
  link('SBCWebsites.com — domains, hosting and reseller products','https://sbcwebsites.com/');
  list(['Websites, ecommerce, redesign, booking integrations, maintenance and local visibility.','Domains, hosting, WordPress, professional email, SSL, security and backups.','Office Box and approved business management subscriptions.','Printing, business cards, flyers, banners, signage, branded apparel and design.','Additional approved supplier products; verify exact price, scope, availability, recurring terms and regulated-service restrictions before quoting.']);
  text('h3','Your responsibilities');list(roles[role]);
  text('h3','Attendance and conduct');
  list(['Follow your individually agreed schedule; clock actual work, breaks and training. Report expected absence or delays before the shift when practical, emergencies as soon as reasonably possible.','HR reviews corrections, approved leave, outages, holidays and schedule exceptions. Human review precedes personnel action; earned base compensation is not forfeited for missed sales targets.','Protect customer information; use approved communication, consent and suppression controls; record accurate evidence and escalate discrepancies.']);
 }
 function pay(p){
  text('h3','Compensation and commission — '+p.month);
  if(p.role==='account_manager'){
   const a=p.activeTerms;
   text('p',a?'Your recorded signed monthly tier: '+a.tier+' · '+cash(a.hourlyCents)+'/hour · '+cash(a.quotaCents)+' monthly collected-sales threshold · '+rate(a.commissionBps)+' eligible gross-profit commission. Signed calendar-month terms remain controlling.':'No signed monthly terms recorded. Ask HR to verify your agreement; no proposed rate is activated by this guide.');
  }else text('p','Review each employee’s signed terms in Sales Command / HR; proposed company terms below are not individual agreements.');
  text('h3','Proposed V3 policy — NOT active for payout');
  for(const [tier,t] of Object.entries(p.proposed).filter(([k,v])=>['standard','senior'].includes(k)&&v)){
   text('p',(tier==='standard'?'Standard AM':'Senior AM')+': '+cash(t.hourlyCents)+'/hour · '+cash(t.weeklyMinimumCents)+' weekly minimum · '+cash(t.growthCents)+' growth · '+cash(t.exceptionalCents)+' exceptional · uncapped '+rate(t.commissionBps)+' eligible gross profit.');
  }
  text('p','Proposed AM schedule: Monday–Friday, 10 AM–4 PM Miami time; 30 scheduled hours weekly; biweekly base pay per signed agreement. Proposed 30 non-overlapping calendar days: cumulative qualification at one-fifth of weekly minimum per agreed selling day, weekly coaching only. Rate applies to all qualifying cycle gross profit, not only excess. Growth is not an additional payout gate.');
  text('p',p.eligibility);text('p',p.profit);
  text('p','Example (hypothetical, Standard V3, qualification met): $10,000 SBC-attributable collected revenue minus $4,000 documented direct costs = $6,000 eligible gross profit; 9% = $540 commission, separate from base pay.');
  text('p','Pending payment, cost or fulfillment evidence is not an approved payable amount. Final V3 carryover, signed due dates and automatic cycle-close statements require implementation. '+p.reconciliation);
  text('p','Questions, disputes or missing attribution: contact HR or the owner. Individual signed terms and applicable requirements control.');
 }
 async function load(){
  const seq=++epoch;body.replaceChildren();status.textContent='Checking authenticated role…';
  try{
   const me=await get('/api/me'),u=me.user;
   if(seq!==epoch||!guide.open)return;
   if(me.authenticated===false||!u||u.active===false||!permitted.has(u.role))throw Error('Sign in with an authorized SBC workforce account');
   catalog(u.role);
   status.textContent='Company policy reference · '+u.role.replaceAll('_',' ')+' · verify individual signed terms.';
   if(financial.has(u.role)){
    try{
     const d=await get('/api/sbc/workforce/policy-guide');
     if(seq!==epoch||!guide.open)return;
     const p=d.policy;
     if(d.readOnly!==true||p?.role!==u.role||p?.proposed?.active!==false||p?.automaticPayment!==false)throw Error('Policy contract unavailable');
     pay(p);
    }catch(e){if(seq===epoch&&guide.open)text('p','Compensation policy unavailable. Do not infer rates, signed terms or payment status; contact HR.');}
   }
  }catch(e){if(seq===epoch){body.replaceChildren();status.textContent='Policy unavailable. Sign in again or contact SBC management.';}}
 }
 guide.addEventListener('toggle',()=>{if(guide.open)void load();else clear();});
 document.addEventListener('click',e=>{if(e.target.closest?.('#amSignOut,#sign-out,#logout,#logoutBtn,#logoutBtnHr,[data-action="logout"]')){guide.open=false;clear();}},true);
 window.addEventListener('pagehide',()=>{guide.open=false;clear();});
 if(guide.open)void load();
})();
