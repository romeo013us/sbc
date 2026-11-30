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
  if(role==='account_manager')salesSuccess();
  text('h3','Your responsibilities');list(roles[role]);
  text('h3','Attendance and conduct');
  list(['Follow your individually agreed schedule; clock actual work, breaks and training. Report expected absence or delays before the shift when practical, emergencies as soon as reasonably possible.','HR reviews corrections, approved leave, outages, holidays and schedule exceptions. Human review precedes personnel action; earned base compensation is not forfeited for missed sales targets.','Protect customer information; use approved communication, consent and suppression controls; record accurate evidence and escalate discrepancies.']);
 }

 function salesSuccess(){
  const section=text('section','');section.id='sbcAmSalesSuccess';
  text('h3','AM Sales Success — call-ready reference',section);
  text('p','Own the relationship, not just the first sale. Discover the customer’s real need, recommend a suitable approved product, follow through to delivery and remain their SBC contact.',section);
  function part(title,items){const d=text('details','',section);text('summary',title,d);const ul=text('ul','',d);for(const item of items)text('li',item,ul);}
  function ref(label,url){const p=text('p','',section),a=text('a',label,p);a.href=url;a.target='_blank';a.rel='noopener noreferrer';}
  text('p','Pricing reference checked November 30, 2026. Examples are starting setup prices, not guaranteed quotes. Check the live SBC package page and written terms each time.',section);
  ref('SBC live packages, inclusions and checkout guidance','https://sbcmia.com/packages.php');
  ref('SBC service catalog and detailed product pages','https://sbcmia.com/services.php');
  ref('SBC Design Lab — original concepts, not completed client projects','https://sbcmia.com/');
  ref('Office Box — product overview','https://sbcmia.com/office-box.php');
  ref('SBC reseller storefront — actual product and price confirmation','https://sbcwebsites.com/');
  part('1 · Product knowledge and price reference',[
   'Business Starter $199 setup: one responsive page, services and contact information; confirm written first-year domain/hosting terms; SSL optional.',
   'Business Custom $499 setup: multiple responsive pages, editable delivered source and 100 matching cards; SSL optional.',
   'Business Advanced $799 setup: premium multi-page design, agreed SSL scope and accessibility/technical SEO basics; written scope before payment.',
   'Business Growth $999 setup: premium multi-page design and launch brief, agreed SSL scope, contact routes only where supported; written quote and scope confirmation.',
   'Business Visibility $99 setup: Google Business Profile setup/cleanup, up to two social profiles and 100 standard cards; no website. Never guarantee approval or ranking.',
   'Domains: business name and extension, registration/transfer, ownership, initial and renewal fees. Hosting: website files and availability; check plan resources, application type and renewals. Managed WordPress: WordPress-specific hosting and plan-dependent maintenance. Email: domain-based mailbox; verify mailbox count, storage, licensing, migration and renewal. SSL: encryption, coverage and term; do not sell a duplicate if included. Security/backups: check actual coverage, retention and restore terms.',
   'Office Box: customer, lead, task and follow-up organization; verify plan, limits, recurring terms and demonstrated features. Printing: artwork, quantity, stock, proof, shipping and turnaround. Signs: dimensions, installation, power, proof and supplier quote. Apparel and other suppliers: confirm availability and scope. Regulated services: refer to owner for eligibility; no legal advice or unsupported commission.',
   'GoDaddy is an internal secondary reference for analogous reseller products, not a quote source or a customer purchase destination. Match exact SKU, region, term, included features, renewal and availability on SBC before quoting. Never copy a promotional price or assume retail equals SBC proceeds.'
  ]);
  ref('GoDaddy product specifications — internal research only','https://www.godaddy.com/pricing');
  part('2 · Discovery and matching the need',[
   'No website: ask how customers find and contact the business; consider Starter if a single page meets the need. Existing website: ask what the customer wishes it did better; review before recommending redesign.',
   'Hard to find on Google: check public details and ownership; consider Visibility. Personal email: ask about domain-based mail and existing accounts. Missed appointments: ask how bookings work and assess integration; do not promise unsupported features.',
   'Paper records: assess Office Box. New location or business: discuss contact information, website, print and signs. High hosting costs: compare actual plan, renewal, migration and included services.',
   'Ask who decides, desired result, timeline and budget. Record actual answers, one next action and the appropriate approved offer.'
  ]);
  part('3 · Weekly goal planning (coaching examples, not payout rules)',[
   'Illustrative Standard $500 target: three Starter setups = $597; one Custom plus one Visibility = $598; six Visibility setups = $594; one Advanced = $799 or one Growth = $999.',
   'Illustrative Senior $1,000 target: two Custom plus one Visibility = $1,097; two Advanced = $1,598. Only offer appropriate products, not unnecessary bundles.',
   'Customer setup totals are not guaranteed collected revenue, commission or profit. Verify actual eligible collections, attribution and signed terms. Reseller checkout total is not automatically SBC revenue.',
   'Reverse-plan using your observed conversion rate: required closes divided by close rate = consultations required; consultations divided by booking rate = qualified conversations required. Use your own observed data, not a promised conversion rate. Review pipeline daily and coach gaps weekly.'
  ]);
  part('4 · Owner-approved conversation and objections',[
   'Start with the current owner-approved conversational opening: “Hey, how you doing? My name is [your name], calling from SBC. Is this [decision-maker]? You still own [business], right?” Only call eligible contacts and honor suppression.',
   'Ask whether they have a website. If no, say “I built you one” only when an actual customer-specific preview exists. If yes, ask “Anything you wish it did better?” Invite a 10-minute Zoom at an agreed time. Never imply a prior relationship or fabricated preview.',
   'Already have Facebook: keep it; a website can complement social media with reliable business information and contact options. No budget: offer a suitable smaller scope or agree to revisit, without pressure.',
   'GoDaddy is cheaper: compare exact scope, service and renewal terms; explain SBC’s personal representative and done-for-you services only as actually offered.',
   'Guarantee sales or Google ranking? No. Explain potential value without promising outcomes. Ownership/renewals: confirm written terms and access. Delivery: ask production for a realistic approved date. Escalate unresolved concerns to owner.'
  ]);
  part('5 · Customer lifecycle and daily relationship ownership',[
   'Prospect → discovery → recommendation → approved quote → verified payment → production handoff → proof/QA → authorized delivery → satisfaction follow-up → relationship growth → renewal review.',
   'Before payment: verify requirements, buyer, exact scope, price, renewal, exclusions and approval. Use approved checkout/handoff, never collect card information or mark payment based on a screenshot alone.',
   'After payment: record attribution and receipt reference; send production a complete brief; track the promised update, approval and delivery evidence. Tell the customer proactively about confirmed changes, and escalate delays.',
   'After delivery: verify acceptance, access and unresolved concerns. Schedule an agreed follow-up and record it. Review renewal dates and legitimate additional needs; no automatic charge or outreach without applicable authority.'
  ]);
  part('6 · Industry cheat sheet',[
   'Barber/salon: services, hours, booking, visibility, cards, signage. Restaurant: menu, hours, directions, mobile contact, flyers/signs. Auto repair/tint/tires: services, photos, estimates and Google visibility.',
   'Construction/home services: verified services, service area, project photos with permission, estimate request, business email. Retail: location, products, signage, print, ecommerce assessment.',
   'New business: website, domain, email, cards and Google setup. Established business: review site needs, hosting renewals, updates and Office Box. Never invent customer facts, reviews, licensing or results.'
  ]);
  part('7 · Demonstration checklist',[
   'Use the linked Design Lab for clearly labeled concept examples; use customer-specific previews only if actually generated and approved for sharing. Show mobile and desktop and the relevant contact flow.',
   'Use Academy 360 and authorized Office Box demos only if available. For actual print, signs or client projects use approved assets with permission. If no proof/demo exists, say so; ask owner or production for one.',
   'Before Zoom: open the relevant SBC page, prepare one recommended offer, confirm the customer’s priority and show only features that work. Finish with a clear agreed next step.'
  ]);
  part('8 · Example daily workflow — adapt to signed shift and breaks',[
   'Start: review assigned accounts, due callbacks, outstanding quotes and production exceptions. Prioritize time-sensitive commitments and eligible outreach.',
   'First selling block: new conversations, qualifying needs and booking demonstrations. Next: promised callbacks and proposals. Later: consultations, closing and customer updates.',
   'End: save truthful dispositions, clear outstanding commitments, check fulfillment and plan tomorrow. Clock actual work, training and breaks; no fixed schedule overrides the signed agreement.'
  ]);
  part('9 · Authority, escalation and safe quoting',[
   'Use currently approved offers and written scope. Do not independently discount, refund, guarantee ranking or outcomes, promise unverified dates, waive terms, purchase from suppliers, or approve your own financial records.',
   'Escalate pricing or terms to owner; product/production feasibility to fulfillment or owner; attendance, signed compensation or disputes to HR; payment discrepancy to owner. Use existing approved channels and Connect only when available.',
   'Protect customer data and consent; never share credentials or card data in messages. Record facts accurately and use approved payment links only.'
  ]);
  part('10 · Retention and relevant additional sales',[
   'After a Starter website: assess Google visibility, business email, additional pages, print or maintenance if the customer needs them. Check already included items before proposing anything.',
   'After visibility or print: assess whether a website, email or consistent branding would solve an actual problem. For active accounts review agreed renewal terms and customer satisfaction before suggesting changes.',
   'Document next action, evidence, customer consent and quote. Aim for useful long-term relationships, not repeated unnecessary selling. Record verified collections and fulfillment; never assume lifetime commission.'
  ]);
  text('p','Study the existing Academy 360 modules and Team Handbook alongside this quick reference. Practice the ten-minute consultation, explain one package accurately, demonstrate a real or clearly labeled concept, and complete a synthetic handoff before independent selling. This guide is not certification or a replacement for approved policy.',section);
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
