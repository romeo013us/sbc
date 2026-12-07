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
  else if(role==='owner'&&document.getElementById('view-resources'))salesSuccess(true);
  text('h3','Your responsibilities');list(roles[role]);
  text('h3','SBC Policy Center · Workforce operating standards');
  text('p','Workforce policy reference v1.0. Signed individual terms and applicable law govern. Proposed rules require owner confirmation before enforcement; this reference is not an acknowledgment or an automated personnel decision.');
  if(role==='account_manager'||role==='owner'||role==='hr_manager'){
   text('h4','Standard six-hour Account Manager shift');
   list(['10:00 AM–1:00 PM Eastern: work; 1:00–1:30 PM: paid meal period; 1:30–4:00 PM: work. Six paid hours, five and a half scheduled working hours. No additional scheduled rest breaks; reasonable personal necessities remain permitted.','Record the actual meal start and end. Do not clock out for a paid meal. Notify the owner if a live customer interaction, outage or emergency delays the meal. Do not perform work during the meal.','The owner reviews actual time, exceptions and applicable employment requirements. Do not change earned compensation automatically.']);
  }
  if(role==='account_manager'||role==='owner'||role==='hr_manager'){
   text('h4','Initial sales evaluation and retention');
   list(['The sales evaluation starts with the first full selling day after training and independent selling clearance. Training days and partial training/selling days do not count toward the ten full selling days. Record actual selling days and review exceptions for outages, approved leave or other non-selling days.','First five full selling days: $500 collected sales target. Next five full selling days: $500 collected sales target. At the end of selling day ten, minimum combined verified collected sales: $1,000. If retained, third selling week target: $750.','Below $1,000 at the end of ten full selling days means the retention requirement is not met. Refer to owner for documented decision under signed terms and applicable law; no automatic separation, forfeiture of earned pay or retroactive changes. Weekly commission qualification is a separate calculation.']);
  }
  if(role==='account_manager'||role==='owner'||role==='hr_manager'){
   text('h4','Weekly sales performance and coaching');
   list(['Collected-sales coaching levels in USD: below $500 = below initial minimum; $500–$749 = minimum; $750–$999 = developing; $1,000–$1,499 = established; $1,500–$1,999 = high-performing; $2,000 or more = elite. These are coaching bands, not automatic compensation changes or promotions. Signed role-specific targets govern commission eligibility.','Review attempted calls, decision-makers reached, meaningful sales conversations, quotes sent, completed follow-ups, conversion rate and documented gross profit alongside verified collections. Distinguish missing data from zero; examine lead quality, system availability, training and sales-cycle delays before drawing conclusions.','At selling day five review progress, pipeline and coaching needs; at selling day ten reconcile the $1,000 combined retention minimum using only full selling days after clearance. Owner makes and documents the decision.']);
  }
  text('h4','Daily operating rules · owner-approved');
  list(['Notify management before a late arrival or absence when practical; report an outage as soon as connectivity permits. Never enter false time or customer activity.','Maintain assigned accounts, record meaningful interactions and follow-ups, and submit the daily summary during paid work time. Escalate serious customer complaints promptly.','Use approved prices and payment channels only. Owner approval is required for discounts, refunds and financial exceptions.','Use secure authorized devices; do not store or export customer data without permission. No competing use of SBC customer relationships, confidential information or company resources. Confidentiality continues after separation, subject to applicable law.','Follow through after the sale and delivery; document handoffs, customer satisfaction and renewal tasks.']);
  if(role==='account_manager'||role==='owner'||role==='hr_manager'){
   text('h4','Daily coaching benchmarks');
   list(['50–70 outbound attempts, 8–12 meaningful conversations, 3–5 qualified opportunities, 2–3 quotes, 100% of due follow-ups and required CRM records, and $100 average collected revenue per full selling day during the initial evaluation. These are coaching benchmarks, not independent dismissal or pay conditions; review actual opportunity and quality.','Recognition: First Sale Achievement, Rising Star, Certified Closer, Revenue Champion, Elite Account Manager, President’s Club and Customer Excellence Award. Recognition is nonfinancial unless separately authorized; do not infer an award from incomplete records.']);
  }
  text('h4','Escalation matrix');
  list(['Lead data errors: Lead Research. Customer relationships and sales: Account Management. Website work: Production. Delivery: Fulfillment. Attendance and compensation: HR & Workforce. Pricing exceptions, refunds, financial disputes and serious security incidents: Owner. Where a department is not staffed, escalate to the owner.']);
  text('h4','Proposed operating procedures for owner review');
  list(['Attendance and outages: notify the owner as soon as reasonably practical about absence, lateness, connectivity or power failure. Record actual time and request corrections with supporting facts; do not falsify time.','Daily opening: review assignments, appointments, messages and approved priorities. Daily close: update records, document outstanding commitments, schedule follow-ups and escalate blockers.','Sales authority: use approved prices and quotes. Owner approval is required for discounts, nonstandard terms, refunds, unverified delivery promises and financial exceptions.','Payments: use only authorized company checkout and payment channels. Never collect customer payment through personal accounts or store payment card credentials in notes.','Customer conduct: communicate truthfully, respect opt-outs, use authorized channels, record customer interactions and escalate complaints. Never guarantee rankings or unsupported outcomes.','Information security: protect credentials, use least-privilege access, report suspected incidents promptly and do not export or retain customer records without authorization.','Fulfillment and retention: capture agreed scope, proof and delivery evidence; follow up on customer satisfaction and renewals. Refer disputes, revisions and refund requests to the appropriate owner-authorized workflow.','Performance and compensation: use signed targets and verified collected sales; review qualifying weeks, documented holds and exceptions. Owner approval precedes payouts; missed targets do not erase earned base pay.','Conduct and leave: maintain respectful communication; report harassment, discrimination or safety concerns through an appropriate escalation channel. Confirm holidays, leave, worker classification, compensation and separation requirements before applying new rules.','Separation: owner-led documented access revocation, handoff of accounts and work, return of company data and reconciliation of earned compensation. No automatic disciplinary or termination actions.']);
  text('h3','Attendance and conduct');
  list(['Follow your individually agreed schedule; clock actual work, breaks and training. Report expected absence or delays before the shift when practical, emergencies as soon as reasonably possible.','HR reviews corrections, approved leave, outages, holidays and schedule exceptions. Human review precedes personnel action; earned base compensation is not forfeited for missed sales targets.','Protect customer information; use approved communication, consent and suppression controls; record accurate evidence and escalate discrepancies.']);
 }

 function salesSuccess(ownerPreview=false){
  const section=text('section','');section.id='sbcAmSalesSuccess';
  text('h3','AM Sales Success — call-ready reference',section);
  if(ownerPreview)text('p','Owner preview: the same operational resources shown to an Account Manager. Your own signed pay and role permissions remain separate.',section);
  const searchLabel=text('label','Search resources and frequently asked questions',section);searchLabel.htmlFor='sbcAmResourceSearch';
  const search=text('input','',section);search.id='sbcAmResourceSearch';search.type='search';search.placeholder='Try domain, refund, quote, no answer, SSL, renewal…';search.autocomplete='off';search.style.cssText='display:block;width:100%;max-width:680px;padding:10px;margin:8px 0;';
  const results=text('p','Browse all topics below.',section);results.setAttribute('role','status');results.setAttribute('aria-live','polite');
  const topics=[];
  function filter(){const words=search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);let count=0;for(const d of topics){const match=words.every(w=>d.textContent.toLowerCase().includes(w));d.hidden=!match;if(match)count++;if(words.length)d.open=match;else d.open=false;}results.textContent=words.length?(count?count+' matching topics.':'No results. Try fewer words or a different term; use approved escalation for unresolved questions.'):'Browse all '+topics.length+' topics below.';}
  search.addEventListener('input',filter);

  text('p','Own the relationship, not just the first sale. Discover the customer’s real need, recommend a suitable approved product, follow through to delivery and remain their SBC contact.',section);
  function part(title,items){const d=text('details','',section);d.style.cssText='margin:8px 0;padding:10px;border:1px solid currentColor;border-radius:8px;';const summary=text('summary',title,d);summary.style.cursor='pointer';const ul=text('ul','',d);for(const item of items)text('li',item,ul);topics.push(d);}
  function ref(label,url){const p=text('p','',section),a=text('a',label,p);a.href=url;a.target='_blank';a.rel='noopener noreferrer';}
  text('p','Pricing reference checked November 30, 2026. Examples are starting setup prices, not guaranteed quotes. Check the live SBC package page and written terms each time.',section);
  ref('SBC live packages, inclusions and checkout guidance','https://sbcmia.com/packages.php');
  ref('SBC service catalog and detailed product pages','https://sbcmia.com/services.php');
  ref('SBC Design Lab — original concepts, not completed client projects','https://sbcmia.com/');
  ref('Office Box — product overview','https://sbcmia.com/office-box.php');
  ref('SBC reseller storefront — actual product and price confirmation','https://sbcwebsites.com/');
  part('Start here · First shift and getting certified',[
   'SBC means Successful By Choice LLC — Because Why Not? We help businesses establish, improve and manage their online presence and business operations. Your role is a personal relationship manager: prospect, sell, coordinate service and retain customers.',
   'First shift: sign in with your assigned credentials, confirm your role and language, verify your clock-in and Academy assignment. Follow the training schedule and current signed terms. Open Academy 360; complete the assigned lessons, quizzes, practical work and certification before independent customer work. Owner preview is not certification.',
   'Learn the two public stores: sbcmia.com for done-for-you business solutions; sbcwebsites.com for reseller products. Study the actual customer journey, Design Lab, written terms and live pricing. Do not memorize guesses.',
   'Practice on approved synthetic accounts only: find a business, discover its need, explain the correct package, show a genuine or labeled concept, draft a quote, simulate payment and handoff, and record a next action. Never call real prospects during unapproved training.',
   'Before first live call: confirm Academy clearance, assigned accounts, permissions, approved offer, working call controls, contact eligibility and next-step workflow. Report a blocked prerequisite rather than inventing completion.'
  ]);
  part('Workstation map · Where do I click?',[
   'My Accounts: your assigned portfolio, current revenue actions, customer detail, notes, outcomes, call controls, booking and quote/checkout actions when authorized. Select the actual account first. Do not create duplicate customer records.',
   'My Sales: verified progress, achievement and commission information. Refresh my sales for a current readback. Signed terms govern; pending or unverified amounts are not payable.',
   'Research Handoffs: review assigned handoffs and return incorrect business, contact or source evidence to research. Owner assignment and acceptance controls remain authoritative.',
   'Social Studio: work with authorized customer channels and drafts; approval and scheduling permissions apply. A draft or approval is not proof of publication.',
   'Why a Website?: customer-facing value arguments. Sales Resources: searchable answers, examples, product research and approved practices. Controls & Safety: role limits. Academy 360: official lessons, quizzes, practical proof and certification. Team Handbook: role SOPs. Messages & alerts: internal support only when enabled.'
  ]);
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
  part('Quote checklist · Scope, price, renewals and checkout',[
   'Before quoting: confirm business identity and decision maker, website/domain ownership, desired result, required features, pages, copy/photos, existing subscriptions, budget and timeline. Separate setup from optional care, hosting, licenses, shipping and taxes.',
   'Verify live package and reseller terms: exact SKU, term, introductory versus renewal rate, included items, exclusions, cancellation, ownership, transfer, availability and approval. A GoDaddy comparison is research only, never a binding SBC quote.',
   'Open the customer in My Accounts. Use the available approved quote controls. Review exact scope/price with the customer. Approve and create checkout only when the workstation permits it and customer acceptance is documented; otherwise Request owner checkout review. Do not bypass a disabled control.',
   'Open recorded customer checkout only from the saved quote. Pending customer payment is not a paid sale. Confirm actual provider-backed receipt and attribution; never ask for full card details, password or OTP. If payment is disputed, do not issue a second checkout blindly.',
   'Record what is agreed, quote reference, payment status, next action and due date. Make no unapproved discount, guarantee, refund, domain registration or supplier commitment.'
  ]);
  part('Glossary · Website, hosting, email and business basics',[
   'Domain = internet address, not the website itself. DNS = records connecting domain to website/email; changing DNS can interrupt mail. Hosting = where site runs. SSL/TLS = encrypted connection, not a guarantee that the business is trustworthy.',
   'WordPress = content management system; managed hosting may include plan-dependent updates or backups. Website builder = editing software. Responsive = adapts to phones and desktop. Ecommerce = online storefront/checkout; provider setup and fees may be separate.',
   'Professional email = mailbox on the business domain. Migration = moving data/site/email; first confirm ownership and backup. Backup = saved copy, restore = recovery from it. Do not promise zero downtime or recoverability without proof.',
   'Google Business Profile = public business listing; verification and review are controlled by Google. SEO = improving discoverability; no ranking guarantee. CTA = requested next action. Lead = potential customer; qualified lead = verified fit, contact and next step. Quote = approved offer, not payment.',
   'CRM = customer relationship record. Pipeline = sales stages. Conversion = percentage progressing to next step. Gross profit = eligible collected proceeds less documented direct costs under signed policy. MRR = monthly recurring revenue; a future charge is not collected revenue.'
  ]);
  part('Frequently asked questions · Calls, leads and follow-ups',[
   'No one answers? Use an accurate no-answer disposition and only an authorized callback time. Never repeatedly dial to force contact. A voicemail is not permission to send texts or email.',
   'Wrong number, closed business or duplicate? Record evidence and use the existing research return reason; do not mark it as a sale or overwrite ownership. For an opt-out, stop immediately, record suppression through approved controls and do not call from a different number.',
   'Spanish-only customer? Respect language preference and use the approved Spanish callback/assignment process. Do not claim fluency or make up translations.',
   'Customer says send information? Ask which product and preferred authorized channel, confirm the next step, send only approved information through permitted tools, and record it. Do not send unsolicited mass messages.',
   'Customer asks for Zoom? Confirm date, time zone, contact and availability; use the existing Book Zoom action and Confirm booking where offered. Never invent a meeting link or claim a booking was sent if the action failed.',
   'Call disconnected or outcome will not save? End active call safely, check the actual call status, retry only the authorized save and verify timeline readback. Do not fabricate a successful call or immediately redial if the prior call state is unknown.'
  ]);
  part('Frequently asked questions · Technical and fulfillment support',[
   'Customer already owns a domain or hosting? Confirm access/ownership and plan with the customer. Do not transfer, cancel or change DNS or email records without explicit approval and a verified migration plan.',
   'Can we build a feature not listed? Gather required workflow, example and deadline; request a written feasibility quote. Never claim booking, ecommerce, integrations, AI or custom backend work is included unless confirmed.',
   'Customer wants to change scope or needs a revision? Capture exact changes and existing quote reference. Coordinate an approved revised scope and price if necessary; do not promise free unlimited revisions.',
   'Website, email or hosting stops working? Record affected service, symptoms, time, URL and impact, without secrets. Check known status; route to authorized technical/production support. Give a truthful next-update commitment, not an unverified fix time.',
   'Production is delayed? Check assigned work and approved milestone; update the customer with confirmed facts, request a revised ETA and record the promised follow-up.',
   'Refund or cancellation? Record the request and exact order, stop unapproved actions, send to owner for policy/contract review. Do not promise refund eligibility or cancellation until authorized.',
   'Customer asks who owns the site or content? Check written agreement, licensing, delivery and domain registration terms. Explain verified access and source deliverables only; do not promise ownership of third-party licensed assets.'
  ]);
  part('Frequently asked questions · Goals, compensation and access',[
   'What is my goal? Review My Sales and your signed terms. The Standard $500 and Senior $1,000 weekly figures are coaching examples under proposed policy; actual signed thresholds, attribution, eligible collections and rate govern.',
   'Do I earn commission on a renewal? Active negotiated renewals and upsells may qualify under signed policy; passive auto-renewals do not automatically qualify. Reseller remittance evidence and cost reconciliation are separate. Do not calculate commission from retail price alone.',
   'Why does my sale not count? Check recorded quote, payment evidence, customer attribution, eligibility, refunds, costs and completion status. If missing, request a review with the order reference. Do not change paid status yourself.',
   'How do I get paid or fix time? Review recorded time and signed agreement; request HR correction with date, actual hours and reason. Do not invent time records. No earned base pay forfeiture for missed quotas.',
   'Training locked or access denied? Verify correct sign-in, role, assignment and Academy status. Refresh once and capture the exact error. Do not bypass certification, switch to someone else’s account or change roles.',
   'Connect unavailable, checkout missing, supplier site offline? Do not interpret an outage as completed work. Record the exact error and reference, use approved fallback escalation, and resume other authorized work. No duplicate orders or personal payment links.'
  ]);
  part('Customer update template · Copy and personalize',[
   'Discovery confirmation: “Hi [name], thanks for your time. You mentioned [verified need]. I’ll review [agreed option] and follow up by [agreed time]. Is that correct?”',
   'Proposal follow-up: “Hi [name], I’m following up on [approved quote reference]. Does the scope meet what you wanted, or is there something you would like clarified?”',
   'Production update: “Hi [name], your [service] is currently at [confirmed stage]. The next step is [confirmed next step]. I’ll update you by [agreed time].”',
   'Delivery and satisfaction: “Hi [name], [verified deliverable] is ready. Have you had a chance to review it? Is there anything in the agreed scope that needs attention?”',
   'Renewal review: “Hi [name], your [verified service] is due for renewal on [date] under [confirmed terms]. Would you like to review your current needs before the renewal?”',
   'These examples require real facts and an authorized communication channel; edit all brackets, do not auto-send, do not promise an unverified price or delivery date.'
  ]);
  part('Escalation template · Resolve exceptions without repeated owner calls',[
   'Use when the answer is genuinely unavailable, outside your authority, or there is a customer/security/payment risk. Routine product and workflow questions should be researched here first, but never guess or hide an urgent incident.',
   'Include account/order ID, exact issue, verified facts, impact, deadline, what you already checked, what you recommend and the decision you need. Keep one clear request instead of several messages.',
   'Route research discrepancies to Lead Research; signed pay, clock and training corrections to HR; scope, revision, delivery and technical problems to Production/Fulfillment or authorized support; price exceptions, refunds, financial approvals and policy decisions to Owner.',
   'Use Connect 360 if operational; otherwise follow the currently approved internal communication route. Do not include passwords, card details, authentication codes or unrelated customer data.',
   'If waiting for an answer, record the next action and customer update deadline. Continue other authorized work. Do not use uncertainty as a reason to make unauthorized promises.'
  ]);
  part('Weekly coaching · Diagnose the pipeline before blaming the person',[
   'Start with the signed target and actual verified collections. Review eligible lead availability, contact/connect rate, qualified discussions, booked and held consultations, approved quotes, paid orders and follow-up completion.',
   'If few connections, check lead quality and permitted contact windows. If many connections but few consultations, practice discovery. If consultations but few quotes, verify offer fit and product knowledge. If quotes but few payments, review objections, terms and follow-ups.',
   'Check system outages, assignment availability, approved leave, training and fulfillment delays before interpreting a missed target. Review actual evidence and coach one actionable improvement. Targets guide accountability, not a guarantee of sales.'
  ]);
  filter();
  text('p','Study the existing Academy 360 modules and Team Handbook alongside this quick reference. Practice the ten-minute consultation, explain one package accurately, demonstrate a real or clearly labeled concept, and complete a synthetic handoff before independent selling. This guide is not certification or a replacement for approved policy.',section);
 }
 function pay(p){
  text('h3','Compensation and commission — '+p.month);
  if(p.role==='account_manager'){
   const a=p.activeTerms;
   text('p',a?'Your recorded signed monthly tier: '+a.tier+' · '+cash(a.hourlyCents)+'/hour · '+cash(a.quotaCents)+' monthly collected-sales threshold · '+rate(a.commissionBps)+' eligible gross-profit commission. Signed calendar-month terms remain controlling.':p.signedTermsStatus==='unavailable'?'Signed terms could not be verified. Ask HR to restore access and confirm your signed agreement; no proposed rate is activated.':'No signed monthly terms recorded. Ask HR to verify your agreement; no proposed rate is activated by this guide.');
  }else text('p','Review each employee’s signed terms in Sales Command / HR; proposed company terms below are not individual agreements.');
  text('h3','Proposed V3 policy — NOT active for payout');
  for(const [tier,t] of Object.entries(p.proposed).filter(([k,v])=>['standard','senior'].includes(k)&&v)){
   text('p',(tier==='standard'?'Standard AM':'Senior AM')+': '+cash(t.hourlyCents)+'/hour · '+cash(t.weeklyMinimumCents)+' weekly minimum · '+cash(t.growthCents)+' growth · '+cash(t.exceptionalCents)+' exceptional · uncapped '+rate(t.commissionBps)+' eligible gross profit.');
  }
  text('p','Proposed AM schedule: Monday–Friday, 10 AM–4 PM Miami time; 30 scheduled hours weekly; biweekly base pay per signed agreement. Proposed 30 non-overlapping calendar days: cumulative qualification at one-fifth of weekly minimum per agreed selling day, weekly coaching only. Rate applies to all qualifying cycle gross profit, not only excess. Growth is not an additional payout gate.');
  if(p.standardSellingDayPolicy){const s=p.standardSellingDayPolicy;text('h3','Standard AM · training first, then '+s.requiredFullDays+' full selling days');text('p','Training: 18-hour goal, 24-hour planned budget; earned pay is not capped. After certification and owner clearance: first 5 full selling days '+cash(s.firstFiveTargetCents)+' collected; next 5 full selling days '+cash(s.secondFiveTargetCents)+' collected; total minimum '+cash(s.retentionMinimumCents)+'. Third selling week '+cash(s.thirdWeekTargetCents)+', then grow toward $1,000 per week. Training, partial days, outages and approved leave do not count as full selling days. Owner reviews evidence and opportunity; no automatic personnel action or change to signed pay/commission terms.');}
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
