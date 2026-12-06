(function(){
'use strict';
const KEY='sbc.marketingHub.v6567';
const MARKER='SBC_V6567_MARKETING_HUB';
if(window.__SBC_V6567_MARKETING_HUB__)return;window.__SBC_V6567_MARKETING_HUB__=true;
const stateDefault={items:[],activeTab:'overview',notice:'',draft:{title:'',platform:'facebook',offer:'SBC Business Packages',body:'',mediaUrl:'',ctaUrl:'',cta:'Learn more',scheduledAt:''},prospect:{businessName:'',industry:'Local small business',offer:'SBC Business Packages',cta:'Book a call',body:''}};
function load(){try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&Array.isArray(v.items)?v:stateDefault}catch(_){return stateDefault}}
let state=load();let root=null;let previousFocus=null;const pendingServerActions=new Set();if(!state.prospect)state.prospect={...stateDefault.prospect};
const offers=['Miami Next Level','SBC Business Packages','Florida Notary Public Services','Office Box','Print & Business Cards','New Look Pressure'];
let hubPublisher='unknown';
const tabs=[['overview','Overview'],['trend','Trend Lab'],['studio','Content Studio'],['queue','Approval Queue'],['calendar','Calendar'],['receipts','Publication receipts'],['integrations','Integrations'],['prospect','Prospect Preview'],['analytics','Analytics']];
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function persist(){try{localStorage.setItem(KEY,JSON.stringify(state));return true}catch(_){notice('Browser storage is unavailable. Your latest changes may not persist.');return false}}
function notice(s){state.notice=s;render()}
function id(){return 'mh-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7)}
function itemStatus(x){return x.status==='approved'?'Approved':x.status==='scheduled'?'Scheduled':x.status==='published'?'Published':x.status==='publishing'?'Publishing':x.status==='failed'?'Publish failed':x.status==='pending'?'Awaiting approval':x.status==='rejected'?'Needs edits':'Draft'}
function badge(status){const cls=status==='approved'||status==='published'?'good':status==='scheduled'?'blue':status==='rejected'?'warn':'neutral';return '<span class="mh-badge '+cls+'">'+esc(itemStatus({status}))+'</span>'}
function navButton(){let nav=document.querySelector('.sidebar nav, aside nav, .sidebar .nav, #sidebar nav, nav[aria-label="Main navigation"]');if(!nav)nav=document.querySelector('.sidebar');if(!nav)return false;if(document.getElementById('sbcMarketingHubNav'))return true;const b=document.createElement('button');b.id='sbcMarketingHubNav';b.type='button';b.className='mh-nav-button';b.innerHTML='<span aria-hidden="true">◈</span><span>Marketing Hub</span>';b.addEventListener('click',openHub);nav.appendChild(b);return true}
// Refresh only the currently visible owner reporting tab, without mutating drafts.
let hubPollTimer=null,hubPolling=false,hubDirty=false,hubEditRevision=0;
const hubLastPoll=Object.create(null);
function mayAutoRefreshHub(view,doc,owner,dirty){
 return owner===true&&!!view?.isConnected&&!view.hidden&&!doc.hidden&&!dirty&&!view.querySelector('.mh-content details[open]')&&!view.querySelector('.mh-content :focus');
}
async function refreshVisibleHub(){
 const me=window.state?.me,tab=state.activeTab,ownerKey=String(me?.id)+':'+String(me?.tenantId);
 const revision=hubEditRevision,receiptSequence=receiptRequest,selectedDay=receiptDay;
 const allowed=()=>mayAutoRefreshHub(root,document,window.state?.me?.role==='owner',hubDirty)&&state.activeTab===tab&&hubEditRevision===revision&&String(window.state?.me?.id)+':'+String(window.state?.me?.tenantId)===ownerKey&&(tab!=='receipts'||(receiptRequest===receiptSequence&&receiptDay===selectedDay))&&!campaignBusy&&!receiptBusy&&!creativeBusy&&!window.__SBC_V6567_ANALYTICS_LOADING__&&!marketCampaignDraft;
 const paths={campaigns:'/api/marketing/campaigns',receipts:receiptUrl(),creatives:'/api/marketing/creative-inventory',analytics:'/api/marketing/analytics'};
 if(hubPolling||!Object.hasOwn(paths,tab)||!allowed())return;
 const cadence=['analytics','receipts'].includes(tab)?14400000:300000;
 if(hubLastPoll[tab]&&Date.now()-hubLastPoll[tab]<cadence)return;
 const started=Date.now();hubPolling=true;hubLastPoll[tab]=started;
 const clearOwnPoll=()=>{if(hubLastPoll[tab]===started&&(tab!=='receipts'||receiptRequest===receiptSequence))delete hubLastPoll[tab];};
 try{
  const r=await fetch(paths[tab],{credentials:'same-origin',headers:{Accept:'application/json'},signal:AbortSignal.timeout(60000)}),d=await r.json();
  if(!r.ok||d.ok!==true)throw Error('Refresh unavailable');
  if(!allowed()){clearOwnPoll();return;}
  if(tab==='campaigns'){if(!d.mode||!Array.isArray(d.plan)||!Array.isArray(d.history)||!Array.isArray(d.catalog)||!d.counts||!Array.isArray(d.approvedImages))throw Error('Invalid campaign report');campaignData=d;campaignError='';}
  if(tab==='receipts'){if(!Array.isArray(d.channels)||(selectedDay&&d.day!==selectedDay))throw Error('Invalid receipt report');receiptReport=d;receiptDay=d.day;receiptError='';}
  if(tab==='creatives'){if(!Array.isArray(d.assets)||!Array.isArray(d.slots)||!Array.isArray(d.missing))throw Error('Invalid inventory report');creativeData=d;creativeError='';}
  if(tab==='analytics'){if(!d.platforms)throw Error('Invalid analytics report');window.__SBC_V6567_ANALYTICS__=d;}
  state.notice='Automatic '+tab+' refresh checked '+new Date().toLocaleTimeString()+'.';render();
 }catch{clearOwnPoll();if(allowed()){state.notice='Automatic '+tab+' refresh unavailable; previous report retained if available. Retrying in five minutes.';root.querySelector('.mh-notice').textContent=state.notice;}}
 finally{hubPolling=false;}
}
function scheduleHubPoll(delay=300000){
 if(hubPollTimer!==null)clearTimeout(hubPollTimer);hubPollTimer=null;
 if(!root||root.hidden||!root.isConnected)return;
 hubPollTimer=setTimeout(async()=>{hubPollTimer=null;try{await refreshVisibleHub();}finally{scheduleHubPoll();}},delay);
}
function closeHub(){if(!root)return;root.hidden=true;if(hubPollTimer!==null)clearTimeout(hubPollTimer);hubPollTimer=null;hubDirty=false;hubEditRevision++;const prior=previousFocus;previousFocus=null;if(prior&&prior.isConnected&&typeof prior.focus==='function')prior.focus()}
function openHub(){previousFocus=document.activeElement;if(root){root.hidden=false;render();root.querySelector('.mh-close')?.focus();scheduleHubPoll(0);return}root=document.createElement('section');root.id='sbcMarketingHubV6567';root.setAttribute('aria-label','SBC Marketing Hub');root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.innerHTML='<div class="mh-shell"><header class="mh-header"><div><div class="mh-eyebrow">SUCCESSFUL BY CHOICE · GROWTH SYSTEM</div><h1>Marketing Hub</h1><p>Plan campaigns and track posts, inquiries, and collected sales.</p></div><button type="button" class="mh-close" aria-label="Close Marketing Hub">Back to Command Center</button></header><div class="mh-truth"><strong>Publishing safeguard</strong><span>Open Organic campaigns to see who owns the schedule, inspect the upcoming posts, and verify delivery.</span></div><nav class="mh-tabs" aria-label="Marketing Hub sections"></nav><div class="mh-notice" role="status" aria-live="polite"></div><div class="mh-content"></div><footer>SBC database sync is used when the published writer API is ready; browser-local fallback is clearly indicated. Live publishing remains gated.</footer></div>';
document.body.appendChild(root);root.querySelector('.mh-close').addEventListener('click',closeHub);root.querySelector('.mh-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){hubDirty=false;hubEditRevision++;state.activeTab=b.dataset.tab;persist();render();root.querySelector('.mh-tabs [data-tab="'+state.activeTab+'"]')?.focus();if(state.activeTab==='analytics')loadMarketingAnalytics();if(state.activeTab==='campaigns')void campaignRequest();if(state.activeTab==='receipts')void loadReceipts();if(state.activeTab==='creatives')void loadCreatives()}});root.addEventListener('click',handleClick);
root.addEventListener('keydown',e=>{
 if(e.key==='Escape'){e.preventDefault();closeHub();return}
 if(e.key!=='Tab')return;
 const controls=Array.from(root.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])')).filter(el=>el.getClientRects().length>0);
 if(!controls.length)return;
 const first=controls[0],last=controls[controls.length-1];
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
 else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
});
root.addEventListener('input',()=>{hubDirty=true;hubEditRevision++});root.addEventListener('change',()=>{hubDirty=true;hubEditRevision++});root.addEventListener('submit',handleSubmit);render();root.querySelector('.mh-close')?.focus();loadIntegrationStatus();loadHubData();if(state.activeTab==='campaigns')void campaignRequest();if(state.activeTab==='receipts')void loadReceipts();if(state.activeTab==='creatives')void loadCreatives();if(state.activeTab==='analytics')loadMarketingAnalytics();scheduleHubPoll()}
function loadMarketingAnalytics(){if(window.__SBC_V6567_ANALYTICS_LOADING__)return;window.__SBC_V6567_ANALYTICS_LOADING__=true;state.notice='Loading verified provider insights…';render();fetch('/api/marketing/analytics',{credentials:'same-origin',headers:{Accept:'application/json'}}).then(async r=>{const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true)throw new Error(d.error||('HTTP '+r.status));window.__SBC_V6567_ANALYTICS__=d;hubLastPoll.analytics=Date.now();state.notice='Provider insights checked. Missing access remains unavailable.'}).catch(e=>{window.__SBC_V6567_ANALYTICS__={ok:false,error:String(e.message||'Analytics unavailable')};state.notice='Provider metrics unavailable: '+String(e.message||'API error')}).finally(()=>{window.__SBC_V6567_ANALYTICS_LOADING__=false;render()})}
function renderProviderInsights(data){if(!data||!data.platforms)return '<section class="mh-panel"><h2>Platform insights</h2><p>Load verified metrics from Meta and Google Business Profile. Missing credentials or permissions are shown as unavailable, not as zero.</p><button data-action="refresh-analytics">Refresh provider insights</button></section>';return '<section class="mh-panel"><h2>Provider insights</h2>'+(data.contentStorage==='schema_missing'?'<p>Content storage migration pending. Provider insights are checked independently.</p>':'')+'<p>Period: '+(data.periodDays?esc(data.periodDays+' days'):'provider-specific')+'. Missing values indicate unavailable API metrics.</p><div class="mh-integrations">'+[['facebook','Facebook Page'],['instagram','Instagram Professional'],['google','Google Business Profile']].map(([k,n])=>{const p=data.platforms[k]||{},m=p.metrics;return '<article class="mh-integration"><div class="mh-integration-copy"><strong>'+n+'</strong><small>'+(p.verified?'Verified API response':esc(p.errorCode||'Metrics unavailable'))+'</small>'+(m?'<div class="mh-metric-list">'+Object.entries(m).map(([key,val])=>'<span><b>'+esc(key.replaceAll('_',' '))+'</b>: '+esc(val===null?'Unavailable':Number(val).toLocaleString())+'</span>').join('')+'</div>':'<small>No verified metrics returned.</small>')+'</div></article>'}).join('')+'</div><button class="secondary" data-action="refresh-analytics">Refresh provider insights</button></section>'}
function mapServerItem(x){const raw=String(x.status||'draft').toLowerCase();const status=raw==='pending_approval'?'pending':raw;return {...x,status,durable:true,serverId:x.id};}
async function loadHubData(){try{const r=await fetch('/api/marketing/content',{credentials:'same-origin',headers:{Accept:'application/json'}});if(!r.ok)throw new Error('HTTP '+r.status);const d=await r.json();hubPublisher=d.publisher==='internal'?'internal':'windsor';const remote=(d.items||[]).map(mapServerItem);const local=state.items.filter(x=>!x.durable&&!remote.some(y=>y.id===x.id));state.items=remote.concat(local);state.notice='Content sync checked against the SBC database.';persist();render()}catch(_){state.notice='Server-side content storage is not ready in this runtime. Drafts can still be prepared locally, but they will not sync across devices.';render()}}
function loadIntegrationStatus(){const cards=[['facebook','Facebook Page'],['instagram','Instagram Professional'],['google','Google Business Profile']];Promise.all(cards.map(async ([key])=>{try{const r=await fetch('/api/marketing/integrations/status?platform='+encodeURIComponent(key),{credentials:'same-origin',headers:{Accept:'application/json'}});if(!r.ok)return [key,'not_configured'];const d=await r.json();return [key,{status:d.status==='connected'&&d.verified===true?'connected':d.configured===true?'configured':'not_configured',missingSecrets:d.missingSecrets||[],verificationErrorCode:d.verificationErrorCode||''}]}catch(_){return [key,'not_configured']}})).then(rows=>{window.__SBC_V6567_INTEGRATIONS__=Object.fromEntries(rows);if(root&&!root.hidden&&state.activeTab==='integrations')render()})}
function platformName(p){return ({facebook:'Facebook Page',instagram:'Instagram Professional',linkedin:'LinkedIn Company Page',google:'Google Business Profile'})[p]||p}
let creativeData=null,creativeBusy=false,creativeError='';
async function loadCreatives(){
 if(creativeBusy)return;
 creativeBusy=true;creativeError='';render();
 try{
  const r=await fetch('/api/marketing/creative-inventory',{credentials:'same-origin',headers:{Accept:'application/json'}});
  const d=await r.json();if(!r.ok||d.ok!==true||!Array.isArray(d.assets)||!Array.isArray(d.slots))throw Error('Creative inventory unavailable.');
  creativeData=d;
 }catch(e){creativeData=null;creativeError='Creative inventory unavailable. Database migration and writer readiness may be required.';}
 finally{creativeBusy=false;render();}
}
async function approveCreative(sha){
 if(creativeBusy||!creativeData?.canApprove||!(/^[a-f0-9]{64}$/.test(sha)))return;
 if(!confirm('Approve this exact artwork and caption for the existing authorized publisher? This does not publish a post.'))return;
 creativeBusy=true;render();
 try{
  const r=await fetch('/api/marketing/creative-inventory/'+sha+'/approve',{method:'POST',credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json'},body:'{}'});
  const d=await r.json();if(!r.ok||d.ok!==true||d.approved!==true)throw Error('Approval not confirmed.');
  creativeBusy=false;await loadCreatives();
 }catch{creativeBusy=false;creativeError='Approval could not be verified. Refresh before trying again.';render();}
}
function creativePanel(){
 const d=creativeData;
 let html='<section class="mh-panel"><h2>Creative inventory</h2><p>Seven-day artwork buffer for the two daily creative-production slots. Approved inventory is available to the creative workflow.</p><button type="button" data-action="refresh-creatives">Refresh inventory</button>';
 if(creativeBusy)html+='<p role="status">Checking creative inventory…</p>';
 if(creativeError)html+='<p role="alert">'+esc(creativeError)+'</p>';
 if(!d)return html+'<p>Inventory not loaded. No approved stock is assumed.</p></section>';
 html+='<div class="mh-metrics">'+card('Approved future slots',d.approved,'14 target')+card('Draft slots',d.drafts,'Owner review')+card('Missing slots',d.missing.length,'Replenishment needed')+'</div>';
 if(d.low)html+='<p role="alert">Approved inventory below six creatives.</p>';
 if(!d.canApprove)html+='<p>Read-only environment. Approval requires the published writer.</p>';
 const future=new Set(d.slots.map(s=>s.key));
 for(const a of d.assets.filter(a=>future.has(a.slot_key))){
  if(!/^[a-f0-9]{64}$/.test(a.sha256))continue;
  const url='/api/marketing/creative-inventory/'+a.sha256+'/artwork';
  html+='<article class="mh-item"><strong>'+esc(a.service)+' · '+esc(a.state)+'</strong><p>'+esc(a.slot_key)+'</p><img loading="lazy" src="'+url+'" alt="'+esc(a.service+' SBC creative')+'" style="width:100%;max-width:340px;height:auto;border-radius:8px"><p>'+esc(a.caption)+'</p><a href="'+url+'" target="_blank" rel="noopener noreferrer">Review full-size artwork</a>';
  if(d.canApprove&&a.state==='DRAFT')html+=' <button type="button" data-action="approve-creative" data-sha="'+a.sha256+'" '+(creativeBusy?'disabled':'')+'>Approve exact creative</button>';
  html+='</article>';
 }
 return html+'</section>';
}
let receiptReport, receiptDay='', receiptBusy=false, receiptError='', receiptRequest=0;
function receiptUrl(suffix='') {
  return '/api/marketing/publication-receipts'+suffix+(receiptDay?'?day='+encodeURIComponent(receiptDay):'');
}
function receiptViewStamp(){const me=window.state?.me;return {revision:hubEditRevision,owner:String(me?.id)+':'+String(me?.tenantId)};}
function receiptViewCurrent(stamp){const me=window.state?.me;return state.activeTab==='receipts'&&me?.role==='owner'&&stamp.revision===hubEditRevision&&stamp.owner===String(me.id)+':'+String(me.tenantId);}
async function loadReceipts() {
  const sequence=++receiptRequest,stamp=receiptViewStamp();
  delete hubLastPoll.receipts;
  receiptBusy=true;receiptError='';render();
  try {
    const r=await fetch(receiptUrl(),{credentials:'same-origin',headers:{Accept:'application/json'}});
    const data=await r.json();
    if(!r.ok || data.ok!==true || !Array.isArray(data.channels)) throw Error('Receipt report unavailable.');
    if(sequence===receiptRequest&&receiptViewCurrent(stamp)){receiptReport=data;receiptDay=data.day;hubLastPoll.receipts=Date.now();hubDirty=false;}
  } catch {
    if(sequence===receiptRequest&&receiptViewCurrent(stamp)){receiptReport=null;receiptError='Receipt report unavailable. Refresh to check again.';}
  } finally {if(sequence===receiptRequest){receiptBusy=false;if(receiptViewCurrent(stamp))render();}}
}
async function saveReceipt(suffix,body) {
  if(receiptBusy)return;
  const stamp=receiptViewStamp();
  receiptBusy=true;receiptError='';render();
  try {
    const r=await fetch(receiptUrl(suffix),{method:'POST',credentials:'same-origin',
      headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body)});
    const data=await r.json();
    if(!r.ok||data.ok!==true)throw Error(data.error||'Receipt could not be saved.');
    if(!receiptViewCurrent(stamp)){receiptBusy=false;return;}
    hubDirty=false;await loadReceipts();
  } catch(e) {receiptBusy=false;if(receiptViewCurrent(stamp)){receiptError=String(e.message);render();}}
}
let campaignData=null,campaignError='',campaignBusy=false,campaignChecks=null;
let marketCampaignDraft=null,marketCampaignOwner=null;
function normalizeMarketCampaignDraft(proposal,now=Date.now()){
 const d=proposal?.draft,e=proposal?.evidence;
 if(proposal?.status!=='DRAFT_REVIEW_REQUIRED'||proposal.sendAllowed!==false||e?.source!=='https://www.gov.uk/bank-holidays'||!['Scotland','England and Wales','Northern Ireland'].includes(e.region)||!d||d.market!==e.region+', United Kingdom'||d.locale!=='en'||d.channels!==null||d.image!==null)return null;
 const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 if(!validDate(d.start)||!validDate(d.end)||d.end!==e.eventDate||d.start>d.end||d.end<new Date(now).toISOString().slice(0,10))return null;
 for(const [k,max] of Object.entries({title:120,audience:120,market:80,body:1000}))if(typeof d[k]!=='string'||!d[k].trim()||d[k].length>max)return null;
 return {title:d.title,audience:d.audience,market:d.market,locale:d.locale,start:d.start,end:d.end,body:d.body};
}
function openMarketCampaignDraft(proposal){
 const me=window.state?.me;
 if(me?.role!=='owner'||!me.id||!root||root.hidden||state.activeTab!=='market'||campaignBusy)return false;
 const draft=normalizeMarketCampaignDraft(proposal);
 if(!draft)return false;
 marketCampaignDraft=draft;marketCampaignOwner=String(me.id);
 state.activeTab='campaigns';state.notice='Regional campaign prepared for review. Confirm eligibility, copy, dates, channel and approved artwork. Nothing has been saved or published.';
 campaignData=null;render();void campaignRequest();return true;
}

async function campaignRequest(action='',body,method='GET'){
 if(campaignBusy)return;
 campaignBusy=true;campaignError='';
 try{
   const call=async(path,verb,payload)=>{
     const r=await fetch('/api/marketing/campaigns'+path,{method:verb,credentials:'same-origin',headers:{Accept:'application/json','Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined});
     const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Campaign request failed');return d;
   };
   if(method==='POST'){
     const r=await call(action,method,body);
     if(r.connections)campaignChecks=r.connections;
     if(action===''&&r.id){marketCampaignDraft=null;marketCampaignOwner=null;state.notice='Campaign saved to the existing rotation. Delivery remains subject to the configured publishing mode.';}
   }
   campaignData=await call('','GET');
 }catch(e){campaignError=String(e.message);if(method==='GET')campaignData=null;}
 finally{campaignBusy=false;render();}
}
// Planning only: no provider credentials, campaign creation, storage or spending.
function calculateAcquisition(input){
 const field=(name,min,max,whole=false)=>{
  const raw=String(input?.[name]??'').trim();
  if(!/^\d+(?:\.\d{1,2})?$/.test(raw))throw Error('Invalid '+name);
  const n=Number(raw);
  if(!Number.isFinite(n)||n<min||n>max||(whole&&!Number.isInteger(n)))throw Error('Invalid '+name);
  return n;
 };
 const budget=field('budget',0.01,1000000),cpl=field('cpl',0.01,100000),rate=field('closeRate',0.01,100)/100;
 const price=field('monthlyPrice',0.01,100000),cost=field('monthlyCost',0,100000),setup=field('setupCost',0,100000),months=field('months',1,36,true);
 const leads=budget/cpl,customers=leads*rate,cac=cpl/rate,monthlyContribution=price-cost;
 const maxCpl=Math.max(0,(monthlyContribution*months-setup)*rate);
 const paybackMonths=monthlyContribution>0?(cac+setup)/monthlyContribution:null;
 return {leads,customers,cac,monthlyContribution,maxCpl,paybackMonths,contributionAfterAds:customers*(monthlyContribution*months-setup)-budget,withinTarget:paybackMonths!==null&&paybackMonths<=months,canSpend:false};
}
function calculateMissedCalls(input){
 const number=(key,max,whole=false)=>{const raw=String(input?.[key]??'').trim();if(!/^\d+(?:\.\d{1,2})?$/.test(raw))throw Error('Invalid '+key);const n=Number(raw);if(!Number.isFinite(n)||n<0||n>max||(whole&&!Number.isInteger(n)))throw Error('Invalid '+key);return n;};
 const missed=number('missed',100000,true),recover=number('recover',100)/100,close=number('close',100)/100,value=number('value',1000000),cost=number('cost',1000000);
 const recoverableInquiries=missed*recover,estimatedJobs=recoverableInquiries*close;
 return {recoverableInquiries,estimatedJobs,estimatedRevenue:estimatedJobs*value,estimatedContribution:estimatedJobs*(value-cost),guaranteed:false,canContact:false};
}
const growthIndustries=Object.freeze({
 contractors:['Contractors','Can a new customer request an estimate without searching for your number?','Check that your service area, service list and estimate request are easy to find.','Show a fictional mobile contractor page with service-area and estimate sections.'],
 automotive:['Auto shops','Can a driver find your hours, location and repair services from a phone?','Check the mobile contact button, directions and service list.','Show an illustrative repair shop page with hours, map and quote action.'],
 beauty:['Barbers and salons','Can someone see your work and find the next booking step?','Show your current booking link, service menu and permissioned portfolio.','Show an illustrative mobile salon page; only use portfolio photos with permission.'],
 food:['Restaurants','Can hungry customers find the menu, hours and directions in seconds?','Check your mobile menu, current hours and ordering options.','Show an illustrative restaurant page with a readable menu and directions.'],
 retail:['Retail shops','Can someone discover what you sell before visiting your store?','Make the product categories, location and contact options clear.','Show an illustrative retail storefront with product categories and store details.'],
 professional:['Professional services','Can a prospective client understand what you do and how to contact you?','Show your accurate services, qualifications and next step.','Show an illustrative service page with accurate service and inquiry sections.']
});
function organicCreativeBrief(industry,platform){
 if(!Object.prototype.hasOwnProperty.call(growthIndustries,industry)||!['facebook','instagram','linkedin','google'].includes(platform))throw Error('Invalid industry or channel');
 const [label,hook,tip,visual]=growthIndustries[industry];
 const copy={facebook:hook+' '+tip+' What would you improve first? SBC can help you plan your next website update.',instagram:hook+' Quick mobile check: '+tip+' Explore website design with SBC.',linkedin:label+': an effective website starts with the customer journey. '+tip+' What is the biggest friction point in your process? SBC helps businesses plan practical digital improvements.',google:label+': '+tip+' Miami-based SBC offers website design and remote digital services. Learn more about available options.'};
 const url='https://sbcmia.com/?utm_source='+platform+'&utm_medium='+(platform==='google'?'organic_gbp':'organic_social')+'&utm_campaign=sbc_education&utm_content='+industry+'-mobile-check';
 return {industry,platform,body:copy[platform],visual:visual+' Label illustrative examples; verify commercial rights and the official SBC logo before use.',cta:'Explore website services',url,canPublish:false};
}
function growthPanel(){
 if(window.state?.me?.role!=='owner')return '';
 return '<section class="mh-panel"><h2>Organic growth workshop</h2><p>Prepare an industry-specific educational post, not another generic sales pitch. These drafts do not publish, schedule or contact anyone.</p><form id="mh-growth-brief"><div class="mh-form-grid"><label>Industry<select name="industry">'+Object.entries(growthIndustries).map(([k,v])=>'<option value="'+esc(k)+'">'+esc(v[0])+'</option>').join('')+'</select></label><label>Channel<select name="platform">'+['facebook','instagram','linkedin','google'].map(k=>'<option value="'+k+'">'+esc(platformName(k))+'</option>').join('')+'</select></label></div><button type="submit">Prepare creative brief</button></form><pre id="mh-growth-brief-result" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere">Choose an industry and channel.</pre><p>Review the brief, create approved media in the existing Creative Studio and use the authorized publishing workflow. These links use theme-level UTMs, not native slot IDs; they do not establish revenue attribution.</p><details><summary>Missed-call opportunity calculator · educational scenario</summary><p>Use unique missed customer inquiries per month, excluding spam, duplicate calls and existing resolved requests. Enter your own assumptions. This models possible recovered business, not actual loss or guaranteed revenue.</p><form id="mh-missed-call-plan"><div class="mh-form-grid">'+[['missed','Unique missed inquiries per month',100000,'1'],['recover','Assumed recovery rate (%)',100,'0.01'],['close','Assumed recovered-inquiry conversion (%)',100,'0.01'],['value','Average collected job revenue ($)',1000000,'0.01'],['cost','Direct job delivery cost ($)',1000000,'0.01']].map(([key,label,max,step])=>'<label>'+esc(label)+'<input type="number" name="'+key+'" min="0" max="'+max+'" step="'+step+'" required></label>').join('')+'</div><button type="submit">Estimate opportunity</button></form><pre id="mh-missed-call-result" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere">No scenario calculated.</pre><p>Excluded: overhead, taxes, additional recovery costs, refunds, repeated callers, and capacity limits. This is a planning exercise; no outreach or automation is enabled.</p></details></section>';
}
function acquisitionPanel(){
 if(window.state?.me?.role!=='owner')return '';
 const fields=[['budget','Hypothetical total test ad budget ($)','0.01','1000000','0.01'],['cpl','Assumed cost per qualified inquiry ($)','0.01','100000','0.01'],['closeRate','Inquiry-to-paying-customer conversion (%)','0.01','100','0.01'],['monthlyPrice','Monthly collected price per customer ($)','0.01','100000','0.01'],['monthlyCost','Monthly direct delivery cost per customer ($)','0','100000','0.01'],['setupCost','One-time onboarding and site fulfillment cost ($)','0','100000','0.01'],['months','Target payback window (months)','1','36','1']];
 return '<section class="mh-panel"><h2>Paid acquisition · planning only</h2><p><strong>Advertising is not enabled.</strong> Compare hypothetical Google or Meta acquisition costs with customer contribution before requesting a separately authorized test. No provider connection, campaign launch, spending or saved budget.</p><form id="mh-acquisition-plan">'+fields.map(([key,label,min,max,step])=>'<label>'+esc(label)+'<input name="'+key+'" type="number" inputmode="decimal" required min="'+min+'" max="'+max+'" step="'+step+'"></label>').join('')+'<button type="submit">Evaluate acquisition economics</button></form><p>Enter your own assumptions; include messaging, hosting, support, payment fees and other variable costs. Assumes customers pay throughout the selected window; excludes churn, taxes, fixed overhead and delayed collections.</p><pre id="mh-acquisition-result" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere">No scenario calculated.</pre><p>Before spending: verify landing page and consent, qualified inquiry capture, collected-payment attribution, and an explicit approved budget. Start with one industry, one offer and one channel.</p></section>';
}
function campaignPanel(){
 if(window.state?.me?.role!=='owner'||String(window.state.me.id)!==marketCampaignOwner){marketCampaignDraft=null;marketCampaignOwner=null;}
 const proposed=marketCampaignDraft;
 const d=campaignData, date=v=>new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',dateStyle:'short',timeStyle:'short'});
 let html='<section class="mh-panel"><h2>Organic campaigns</h2><button data-action="refresh-campaigns">Refresh</button>';
 if(campaignError)html+='<p role="alert">'+esc(campaignError)+'</p>';
 if(!d)return html+'<p>Campaign data unavailable or loading.</p></section>';
 const mode=d.mode.mode==='native'?'Native publisher starts '+date(d.mode.from)+' ET':d.mode.mode==='external'?'External schedule active. SBC is planning the next 24 hours.':'Native cutover configuration invalid.';
 html+='<p>'+esc(mode)+'</p><div class="mh-metrics">'+card('Verified native',d.counts.VERIFIED||0,'Native deliveries · 30 days; external posts in Publication receipts')+card('Awaiting readback',(d.counts.ACCEPTED||0)+(d.counts.UNKNOWN||0),'Native deliveries')+card('Missed windows',d.counts.MISSED||0,'Native deliveries')+'</div>';
 if(d.canWrite)html+='<button data-action="check-campaigns">Check provider access</button>';
 if(campaignChecks)html+='<ul>'+Object.entries(campaignChecks).map(([k,v])=>'<li>'+esc(k)+' · '+esc(v)+'</li>').join('')+'</ul>';
 html+='<h3>Next 24 hours</h3><p>One post per channel every four hours. Times shown in Miami.</p>';
 for(const at of [...new Set(d.plan.map(s=>s.at))]){
   html+='<details><summary>'+esc(date(at))+' ET</summary>'+d.plan.filter(s=>s.at===at).map(s=>'<article class="mh-item"><strong>'+esc(platformName(s.platform))+' · '+esc(s.title)+'</strong><small>'+esc([s.audience,s.market,s.locale].join(' · '))+'</small><p>'+esc(s.body)+'</p><a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">Campaign destination</a></article>').join('')+'</details>';
 }
 html+='<h3>Delivery history</h3>'+(!d.history.length?'<p>No native delivery recorded yet.</p>':'');
 for(const s of d.history)html+='<p>'+esc(date(s.at)+' · '+platformName(s.platform)+' · '+s.state+(s.code?' · '+s.code:'')+(s.providerId?' · '+s.providerId:''))+'</p>';
 html+='<h3>Campaign results</h3><p>Inquiries carry the post link. Gross Square captures use the last matching inquiry in the 30 days before an order.</p>';
 if(!d.performance?.length)html+='<p>No measured campaign results available.</p>';
 for(const m of d.performance||[])html+='<p><strong>'+esc(d.catalog.find(c=>c.id===m.campaign)?.title||m.campaign)+'</strong> · '+esc(m.trackedVisits===null?'Visits unavailable':m.trackedVisits+' tracked visits')+' · '+esc(m.inquiries)+' inquiries · '+esc(m.orders)+' captured orders · '+esc(new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(m.grossCapturedCents/100))+'</p>';
 if(d.canWrite){
   html+='<details'+(proposed?' open':'')+'><summary>Add a campaign to the rotation</summary>'+(proposed?'<p>Official calendar draft — verify regional service eligibility and Miami-based schedule. No publication has occurred.</p><button type="button" data-action="discard-market-draft">Discard suggested draft</button>':'')+'<form id="mh-organic-campaign"><label>Campaign name<input required name="title" maxlength="120" value="'+esc(proposed?.title||'')+'"></label><label>Audience<input required name="audience" maxlength="120" value="'+esc(proposed?.audience||'')+'"></label><label>Market<input required name="market" maxlength="80" value="'+esc(proposed?.market||'')+'"></label><label>Copy language<select name="locale"><option value="en">English</option><option value="es">Spanish</option></select></label><label>Channel<select name="channel"'+(proposed?' required':'')+'>'+(proposed?'<option value="" selected disabled>Choose a channel or explicitly select all four</option><option value="all">All four channels</option>':'<option value="">All four channels</option>')+['facebook','instagram','linkedin','google'].map(k=>'<option value="'+k+'">'+esc(platformName(k))+'</option>').join('')+'</select></label><label>First day in Miami<input type="date" name="start" value="'+esc(proposed?.start||'')+'"></label><label>Last day in Miami<input type="date" name="end" value="'+esc(proposed?.end||'')+'"></label><label>Approved post copy<textarea required name="body" maxlength="1000">'+esc(proposed?.body||'')+'</textarea></label><label>Instagram artwork<select name="image"'+(proposed?' required':'')+'>'+(proposed?'<option value="" selected disabled>Choose approved artwork</option>':'')+d.approvedImages.map(u=>'<option value="'+esc(u)+'">'+esc(u.split('SBC_').pop().split('_')[0])+'</option>').join('')+'</select></label><button type="submit">Add approved campaign</button></form></details>';
   for(const c of d.catalog.filter(c=>!c.id.startsWith('sbc-')))html+='<p>'+esc(c.title)+' <button data-action="archive-campaign" data-id="'+esc(c.id)+'">Remove from rotation</button></p>';
 }
 return html+'</section>';
}

function receiptPanel() {
  const report=receiptReport;
  const helper='<p>Daily provider readback for SBC’s authorized accounts. Text and image feed posts qualify under the four-hour schedule.</p>';
  let html='<section class="mh-panel"><h2>Publication receipts</h2>'+helper+
    '<form id="mh-receipt-day"><label>Eastern date <input type="date" name="day" required value="'+esc(receiptDay)+'"></label> <button type="submit">View date</button></form>'+
    '<button type="button" class="secondary" data-action="refresh-receipts">Refresh receipts</button>';
  if(receiptBusy)html+='<p role="status">Checking receipts…</p>';
  if(receiptError)html+='<p role="alert">'+esc(receiptError)+'</p>';
  if(!report)return html+'</section>';
  const bg=report.backgroundRefresh;if(bg)html+='<p>Unattended receipt check: '+esc(bg.mode)+' · '+esc(bg.lastOutcome||'No background result yet')+(bg.nextRunAt?' · Next check '+esc(bg.nextRunAt):'')+'. Only existing exact receipt IDs are reconciled; no publishing.</p>';
  const messages={ACCESS_UNCONFIGURED:'The server needs its SBC Windsor API key.',PROVIDER_UNAVAILABLE:'Provider readback unavailable.',
    NO_READBACK:'No matching provider record returned yet.',INCONCLUSIVE:'Returned records lack required evidence.'};
  for(const channel of report.channels) {
    const saved=(report.slots||[]).filter(row=>row.platform===channel.platform);
    const ids=new Set(channel.receipts.map(row=>row.id));
    for(const row of saved)if(row.verified_at)ids.add(row.provider_id);
    html+='<article class="mh-item"><strong>'+esc(channel.name)+'</strong><p>'+((ids.size===0&&['ACCESS_UNCONFIGURED','PROVIDER_UNAVAILABLE','INCONCLUSIVE','NO_READBACK'].includes(channel.status))?'No verified count available':ids.size+' verified feed posts')+' · '+esc(saved.filter(r=>r.verified_at).length)+' assigned slots verified · '+esc(channel.target)+' planned</p>';
    if(messages[channel.status])html+='<small>'+messages[channel.status]+'</small>';
    for(const row of channel.receipts)html+='<p><a href="'+esc(row.link)+'" target="_blank" rel="noopener noreferrer">'+esc(row.id)+'</a> · '+esc(new Date(row.publishedAt).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}))+' ET</p>';
    for(const row of saved){
      const label=row.verified_at?'Verified and saved':row.provider_id?'Provider acceptance recorded':'Attempt recorded';
      html+='<p>'+esc(row.slot)+' · '+label+(row.provider_id?' · '+esc(row.provider_id):'')+'</p>';
    }
    html+='</article>';
  }
  if(report.slots===null)html+='<p>Saved slot history is unavailable.</p>';
  if(report.canRecord)html+='<form id="mh-receipt-form"><label>Channel <select name="platform">'+report.channels.map(c=>'<option value="'+esc(c.platform)+'">'+esc(c.name)+'</option>').join('')+'</select></label> <label>Slot <select name="slot">'+(report.schedule||[]).map(s=>'<option value="'+esc(s.slot)+'">'+esc(s.label)+'</option>').join('')+'</select></label> <label>Provider post ID <input name="postId" maxlength="225" placeholder="Leave blank for an attempt"></label> <button type="submit">Record receipt</button></form><button type="button" class="secondary" data-action="reconcile-receipts">Verify saved receipts</button>';
  return html+'</section>';
}

function renderTrendLab(){
 const t=state.trend||{topic:'Miami Next Level',source:'https://www.rockstargames.com/newswire/article/39akk424a9oo53/grand-theft-auto-vi-now-available',expiry:'2026-12-06',sector:'Miami-area small businesses'};
 return '<section class="mh-panel"><h2>Trend Lab · Turn attention into customers</h2>'+
  '<p>Build an original creative campaign around a relevant, verified cultural moment. The event is research context, not permission to copy anyone else’s artwork, logo, music, characters, or endorsement.</p>'+
  '<p><strong>SBC Miami Next Level:</strong> Original SBC campaign for business websites, branding and visibility. <a href="/miami-next-level.html" target="_blank" rel="noopener noreferrer">Preview SBC campaign landing</a>.</p>'+
  '<form id="mh-trend-form"><div class="mh-form-grid">'+
  '<label>Trend or campaign topic<input name="topic" maxlength="90" required value="'+esc(t.topic||'')+'"></label>'+
  '<label>Audience<input name="sector" maxlength="100" value="'+esc(t.sector||'Miami-area small businesses')+'" required></label>'+
  '<label>Research source (verified by owner)<input name="source" type="url" required value="'+esc(t.source||'')+'" placeholder="https://official-source.example/news"></label>'+
  '<label>Campaign review/expiry date<input name="expiry" type="date" required value="'+esc(t.expiry||'')+'"></label></div>'+
  '<p class="mh-muted">Use only verified non-sensitive trends. Avoid tragedies, disasters, political persuasion, false endorsements, unlicensed creative assets, and unapproved discounts. Original creative is reviewed by the owner before any public posting.</p>'+
  '<button type="button" data-action="draft-trend-campaign">Prepare SBC campaign draft</button></form>'+
  '<p class="mh-muted">Nothing posts from Trend Lab. Your draft opens in Content Studio, where existing approval and publishing gates apply.</p></section>';
}
function card(title,value,sub){return '<article class="mh-card"><div class="mh-card-label">'+esc(title)+'</div><div class="mh-card-value">'+esc(value)+'</div><div class="mh-card-sub">'+esc(sub)+'</div></article>'}
function rows(items){if(!items.length)return '<div class="mh-empty"><strong>No items yet</strong><span>Create content in the Studio, then submit it for owner approval.</span></div>';return '<div class="mh-items">'+items.slice().sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||'')).map(x=>'<article class="mh-item"><div class="mh-item-top"><div><strong>'+esc(x.title||'Untitled post')+'</strong><small>'+esc(platformName(x.platform))+' · '+esc(x.offer||'SBC')+'</small></div>'+badge(x.status)+'</div><p>'+esc(x.body)+'</p><div class="mh-item-meta">'+(x.scheduledAt?'Scheduled: '+esc(new Date(x.scheduledAt).toLocaleString()):'Updated: '+esc(new Date(x.updatedAt||Date.now()).toLocaleString()))+'</div><div class="mh-item-actions">'+(x.status==='draft'?'<button data-action="submit-approval" data-id="'+esc(x.id)+'">Submit for approval</button>':'')+(x.status==='pending'?'<button data-action="approve" data-id="'+esc(x.id)+'">Approve</button><button class="secondary" data-action="reject" data-id="'+esc(x.id)+'">Request edits</button>':'')+(x.status==='approved'?(hubPublisher==='internal'?'<button data-action="publish" data-id="'+esc(x.id)+'">Publish now</button>':'')+'<button data-action="schedule" data-id="'+esc(x.id)+'">Schedule</button>':'')+'<button class="secondary" data-action="edit" data-id="'+esc(x.id)+'">Edit</button><button class="danger" data-action="delete" data-id="'+esc(x.id)+'">Delete</button></div></article>').join('')+'</div>'}

// SBC Campaign Command 360: owner-only creative preparation; no new send path.
const CAMPAIGN360_LOGO=Object.freeze({path:'/assets/sbc-logo.jpg',gitBlob:'abd80e38fc52f5a2461526f68f4d286e1c1e441b'});
const CAMPAIGN360_OFFERS=Object.freeze({
 website:{name:'Starter website',headline:'YOUR BUSINESS. ONLINE.',price:'FROM $199',detail:'A professional one-page website to introduce your services and help customers contact you.',benefit:'Make your next customer’s first impression count.',offer:'SBC Business Packages',url:'https://sbcmia.com/contact.php',question:'Do you currently have a website that makes it easy for people to contact your business?'},
 officebox:{name:'Office Box',headline:'EVERY FOLLOW-UP. IN ONE PLACE.',price:'OFFICE BOX',detail:'Organize customer records and your next follow-ups in one workspace.',benefit:'Know who needs a callback and what comes next.',offer:'Office Box',url:'https://sbcmia.com/office-box.php',question:'How do you keep track of customer inquiries and promised callbacks today?'},
 print:{name:'Print and branding',headline:'MAKE YOUR BRAND REMEMBERED.',price:'PRINT + BRANDING',detail:'Ask SBC about business cards, flyers and branded print materials.',benefit:'Give customers a clear reason to remember you.',offer:'Print & Business Cards',url:'https://sbcmia.com/contact.php',question:'Do your printed materials match your website and current business details?'},
 visibility:{name:'Business visibility',headline:'BE EASIER TO FIND.',price:'BUSINESS VISIBILITY',detail:'Help customers find accurate business information and learn how to reach you.',benefit:'Make your hours, services and contact details clear.',offer:'SBC Business Packages',url:'https://sbcmia.com/contact.php',question:'When did you last check the information customers find about your business online?'},
 hosting:{name:'Domains and hosting',headline:'OWN YOUR ONLINE PRESENCE.',price:'DOMAINS + HOSTING',detail:'Explore domain names, website hosting and professional email options.',benefit:'Build an online presence around your own business identity.',offer:'SBC Business Packages',url:'https://sbcwebsites.com/',question:'Do you have a domain and hosting that fit the way your business operates?'}
});
const CAMPAIGN360_CHANNELS=['facebook','instagram','linkedin','google'];
const CAMPAIGN360_STYLES=['midnight','editorial','electric'];
const CAMPAIGN360_FORMATS=Object.freeze({feed:[1080,1350],square:[1080,1080],story:[1080,1920],wide:[1200,628]});
let campaign360=null,campaign360Scope='',campaign360Busy=false;
function campaign360Owner(){const m=window.state?.me;return m?.role==='owner'&&m.id!=null?String(m.tenantId??'')+':'+String(m.id):'';}
function campaign360Pack(input){
 const key=String(input?.product||'');
 if(!Object.prototype.hasOwnProperty.call(CAMPAIGN360_OFFERS,key))throw Error('Select an SBC service.');
 const o=CAMPAIGN360_OFFERS[key],name=String(input.name||o.name).trim(),audience=String(input.audience||'Independent business owners').trim(),style=String(input.style||'midnight');
 if(!name||name.length>100||!audience||audience.length>100||/[\u0000-\u001f\u007f]/.test(name+audience)||!CAMPAIGN360_STYLES.includes(style))throw Error('Enter a campaign name and audience of at most 100 characters, and choose a design style.');
 const selected=Array.isArray(input.channels)?[...new Set(input.channels)]:[];
 if(!selected.length||selected.some(c=>![...CAMPAIGN360_CHANNELS,'email'].includes(c)))throw Error('Select at least one supported channel.');
 const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,70)||key;
 const links=Object.fromEntries([...CAMPAIGN360_CHANNELS,'email'].map(ch=>{const u=new URL(o.url);u.search=new URLSearchParams({utm_source:ch,utm_medium:ch==='email'?'email':ch==='google'?'organic_gbp':'organic_social',utm_campaign:'sbc-'+slug});return [ch,u.href]}));
 const cta='Ask us for a 10-minute introduction.';
 const website=key==='website';
 const first=website?'Professional one-page websites from $199.':'Explore '+o.name+' with SBC.';
 const copy={
  facebook:o.benefit+'\n\n'+first+' '+o.detail+'\n\n'+cta+' '+links.facebook+'\n\nSuccessful By Choice — Because Why Not?',
  instagram:o.headline+'\n\n'+first+' '+o.benefit+'\n\nDM SBC to ask for a 10-minute introduction, or visit '+new URL(o.url).hostname+'.\n\n#SuccessfulByChoice #SmallBusiness #BusinessGrowth',
  linkedin:o.question+'\n\n'+o.detail+(website?' Starter websites begin at $199.':'')+'\n\n'+cta+' '+links.linkedin+'\n\nSuccessful By Choice LLC',
  google:first+' '+o.detail+' '+cta+' '+links.google
 };
 const email={subject:website?'A professional website from $199 — Successful By Choice':'A practical introduction to '+o.name+' from SBC',
  preview:o.benefit,body:'Hello [Business owner],\n\n'+o.question+'\n\nSuccessful By Choice helps independent businesses with practical digital and business solutions. '+first+' '+o.detail+'\n\nWould a 10-minute introduction be useful? Reply to info@sbcmia.com or visit '+links.email+'.\n\nJonathan Jones\nSuccessful By Choice LLC\ninfo@sbcmia.com\nBecause Why Not?\n\n[Verified business mailing address required before sending]\nTo stop receiving marketing emails from SBC, reply unsubscribe.',
  from:'info@sbcmia.com',status:'DRAFT_ONLY — marketing provider, recipient eligibility, physical mailing address and opt-out handling required'};
 const phone={opener:'Hi, this is Jonathan with Successful By Choice. Are you the person who handles the business’s '+(website?'website':'business tools')+'? '+o.question,
  appointment:'Would it make sense to set aside ten minutes so I can show you an option? No obligation.',
  objection:'If now is not a good time, I understand. Is there a better time to follow up, or would you prefer that we close the loop?',
  followup:'Thanks for speaking with SBC. As discussed, '+o.detail+' Here is the link we mentioned: '+links.email+'. Reply with a convenient time if you would like to continue.',
  rule:'Log the actual outcome in CRM. Honor do-not-contact requests immediately; send follow-up only through a permitted channel to an eligible recipient.'};
 return {schema:1,name,audience,product:key,style,channels:selected,offer:o,copy,email,phone,links,logo:CAMPAIGN360_LOGO,status:'DRAFT_ONLY'};
}
function marketingAiPanel(){
 return '<section class="mh-panel"><h3>SBC Marketing AI Bridge</h3><p>Direct MCP connection for ChatGPT. Marketing reports and new drafts only. No sending or publishing. Owner authorization and a supported ChatGPT account required.</p><p><code>https://command.sbcmia.com/mcp/sbc-marketing</code></p><button type="button" data-action="marketing-ai-status">Check connection setup</button> <button type="button" data-action="marketing-ai-setup">Create OAuth client</button><div id="mh-marketing-ai-result" role="status" aria-live="polite"></div></section>';
}
async function marketingAiAction(action,clientId){
 const scope=campaign360Owner(),out=root?.querySelector('#mh-marketing-ai-result');if(!scope||!out)return;
 if(action==='setup'&&!confirm('Create a restricted OAuth client on the published writer? Confirm your current database backup. This grants no publishing permission.'))return;
 if(action==='revoke'&&!confirm('Revoke this client and all of its current access grants?'))return;
 out.textContent='Checking SBC marketing connection…';
 try{
  const path='/api/marketing/ai-connection'+(action==='status'?'':'/'+action),body=action==='setup'?{confirm:'ENABLE SBC MARKETING AI'}:{clientId};
  const r=await fetch(path,{credentials:'same-origin',cache:'no-store',...(action==='status'?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});const d=await r.json();
  if(campaign360Owner()!==scope||!out.isConnected||root?.hidden)return;
  if(!r.ok||d.ok!==true)throw Error(d.error||'Connection unavailable');
  out.textContent='';
  if(action==='setup'){const label=document.createElement('p');label.textContent='Copy these credentials directly into your trusted ChatGPT plugin settings. The secret is displayed once. Never paste it into chat.';out.appendChild(label);for(const [k,v] of [['Client ID',d.clientId],['Client secret',d.clientSecret],['MCP endpoint',d.endpoint],['Redirect URI',d.redirectUri]]){const l=document.createElement('label');l.textContent=k;const x=document.createElement('input');x.readOnly=true;x.type=k==='Client secret'?'password':'text';x.value=v||'';l.appendChild(x);if(k==='Client secret'){const b=document.createElement('button');b.type='button';b.textContent='Reveal / hide';b.addEventListener('click',()=>{x.type=x.type==='password'?'text':'password'});l.appendChild(b);}out.appendChild(l);}return;}
  if(action==='revoke'){out.textContent=d.revoked?'Client revoked.':'No active client matched.';return;}
  const p=document.createElement('p');p.textContent=d.configured?'Storage ready. Active OAuth clients: '+d.clients.length:'Not initialized. Create an OAuth client only after confirming a current backup.';out.appendChild(p);
  for(const c of d.clients||[]){const b=document.createElement('button');b.type='button';b.textContent='Revoke '+c.id;b.dataset.action='marketing-ai-revoke';b.dataset.client=c.id;out.appendChild(b);}
 }catch(e){if(out.isConnected)out.textContent=String(e.message||'Connection unavailable');}
}
function campaign360Panel(){
 const scope=campaign360Owner();if(!scope)return '<p>Owner access required.</p>';
 if(scope!==campaign360Scope){campaign360=null;campaign360Scope=scope;}
 const p=campaign360;
 const opts=Object.entries(CAMPAIGN360_OFFERS).map(([k,o])=>'<option value="'+k+'" '+((p?.product||'website')===k?'selected':'')+'>'+esc(o.name)+'</option>').join('');
 const channels=[...CAMPAIGN360_CHANNELS,'email'].map(ch=>'<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" name="channels" value="'+ch+'" '+(!p||p.channels.includes(ch)?'checked':'')+'> '+esc(ch==='email'?'Email campaign draft':platformName(ch))+'</label>').join('');
 const form='<section class="mh-panel"><h2>Campaign Command 360</h2><p>One brief, original SBC branding, social copy, email and meeting follow-up. Nothing sends from this screen.</p><form id="mh-campaign360-form"><div class="mh-form-grid"><label>Campaign name<input name="name" maxlength="100" value="'+esc(p?.name||'Websites from $199')+'" required></label><label>Service<select name="product">'+opts+'</select></label><label>Audience<input name="audience" maxlength="100" value="'+esc(p?.audience||'Independent business owners')+'" required></label><label>Design direction<select name="style">'+CAMPAIGN360_STYLES.map(s=>'<option '+((p?.style||'midnight')===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label></div><fieldset><legend>Distribution channels</legend>'+channels+'</fieldset><button type="submit">Generate campaign pack</button></form></section>';
 if(!p)return marketingAiPanel()+form;
 const block=(label,value)=>'<label>'+esc(label)+'<textarea readonly rows="5">'+esc(value)+'</textarea></label>';
 const social=p.channels.filter(ch=>ch!=='email').map(ch=>'<section class="mh-panel"><h3>'+esc(platformName(ch))+'</h3>'+block('Caption',p.copy[ch])+(ch==='linkedin'?'<p>Copy into the authorized LinkedIn workflow or use Organic campaigns. This screen does not publish to LinkedIn.</p>':'<button type="button" data-action="campaign360-studio" data-channel="'+ch+'">Open as Content Studio draft</button><p>Attach the reviewed, hosted artwork before approval; the generated PNG is not automatically uploaded.</p>')+'</section>').join('');
 const email=p.channels.includes('email')?'<section class="mh-panel"><h3>Business email — draft only</h3>'+block('Subject',p.email.subject)+block('Preview line',p.email.preview)+block('Message',p.email.body)+'<p>Send only after marketing provider authorization, consent/eligibility, verified mailing address and suppression checks. The transactional gateway is not a marketing sender.</p></section>':'';
 return marketingAiPanel()+form+'<section class="mh-panel"><h3>Locked brand artwork</h3><p>Original SBC logo is verified against its repository identity before each render. Template artwork, not generated customer photos. Download the exact PNG for review.</p><div class="mh-form-actions"><label>Format<select id="mh-campaign360-format"><option value="feed">Portrait feed 4:5</option><option value="square">Square 1:1</option><option value="story">Story 9:16</option><option value="wide">Wide 1200 × 628</option></select></label><button type="button" data-action="campaign360-art">Render artwork</button><button type="button" data-action="campaign360-export">Export campaign pack</button></div><p id="mh-campaign360-art-status" role="status" aria-live="polite">No artwork rendered yet.</p><div id="mh-campaign360-artwork"></div></section><div class="mh-two">'+social+email+'</div><section class="mh-panel"><h3>Account Manager meeting playbook</h3>'+block('Conversation opener',p.phone.opener)+block('Ask for the meeting',p.phone.appointment)+block('Handle a timing objection',p.phone.objection)+block('Permitted follow-up',p.phone.followup)+'<p>'+esc(p.phone.rule)+'</p><p>Record actual calls, appointments and sales in CRM; no forecast or delivery is represented as a real result.</p></section>';
}
function campaign360Download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
async function campaign360VerifiedLogo(){
 const r=await fetch(CAMPAIGN360_LOGO.path,{credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw Error('Official logo unavailable; artwork blocked.');
 const bytes=new Uint8Array(await r.arrayBuffer()),header=new TextEncoder().encode('blob '+bytes.length+'\0'),payload=new Uint8Array(header.length+bytes.length);
 payload.set(header);payload.set(bytes,header.length);
 if(!window.crypto?.subtle)throw Error('Secure logo verification unavailable; artwork blocked.');
 const hash=Array.from(new Uint8Array(await window.crypto.subtle.digest('SHA-1',payload)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==CAMPAIGN360_LOGO.gitBlob)throw Error('Official logo identity mismatch; artwork blocked.');
 const url=URL.createObjectURL(new Blob([bytes],{type:'image/jpeg'}));
 try{return await new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Official logo cannot be decoded.'));img.src=url;});}finally{URL.revokeObjectURL(url);}
}
function campaign360Wrap(ctx,text,maxWidth){const lines=[];let line='';for(const word of text.split(/\s+/)){const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>maxWidth){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines;}
function campaign360Draw(canvas,p,format,logo){
 if(!Object.prototype.hasOwnProperty.call(CAMPAIGN360_FORMATS,format)||!logo?.naturalWidth||!logo?.naturalHeight)throw Error('Verified logo and valid format required.');
 const [w,h]=CAMPAIGN360_FORMATS[format];canvas.width=w;canvas.height=h;const c=canvas.getContext('2d');if(!c)throw Error('Canvas rendering unavailable.');
 const wide=w>h,margin=wide?48:68,scale=wide?.68:1;
 const colors={midnight:['#081524','#102B47','#DAA64D','#75B9EE'],editorial:['#15212B','#283D4A','#E8BF72','#C1D4DE'],electric:['#031C37','#124A74','#EAB753','#81D7FF']}[p.style];
 const gradient=c.createLinearGradient(0,0,w,h);gradient.addColorStop(0,colors[0]);gradient.addColorStop(1,colors[1]);c.fillStyle=gradient;c.fillRect(0,0,w,h);
 c.globalAlpha=.13;c.strokeStyle=colors[3];c.lineWidth=2;for(let i=0;i<8;i++){c.beginPath();c.moveTo(w*.66+i*75,0);c.lineTo(w*.25+i*75,h);c.stroke();}c.globalAlpha=1;
 c.fillStyle=colors[2];c.fillRect(margin,margin,w-2*margin,4);
 const logoBox=wide?72:110,logoHeight=logoBox*logo.naturalHeight/logo.naturalWidth;
 c.drawImage(logo,margin,margin+25,logoBox,logoHeight);
 c.fillStyle='#FFFFFF';c.font='700 '+Math.round(27*scale)+'px Arial, sans-serif';c.fillText('SUCCESSFUL BY CHOICE',margin+logoBox+20,margin+25+logoBox*.42);
 c.fillStyle=colors[3];c.font='400 '+Math.round(20*scale)+'px Arial, sans-serif';c.fillText('BUSINESS SOLUTIONS  /  SBC',margin+logoBox+20,margin+25+logoBox*.75);
 const top=wide?h*.37:h*.31;
 c.fillStyle='#FFFFFF';c.font='800 '+Math.round(76*scale)+'px Arial, sans-serif';const heads=campaign360Wrap(c,p.offer.headline,w-2*margin);
 heads.forEach((line,i)=>c.fillText(line,margin,top+i*84*scale));
 const priceY=top+heads.length*84*scale+Math.round(42*scale);
 c.fillStyle=colors[2];let font=wide?62:100;do{c.font='800 '+font+'px Arial, sans-serif';if(c.measureText(p.offer.price).width<=w-2*margin||font<=26)break;font-=3;}while(true);
 c.fillText(p.offer.price,margin,priceY);
 const detailsY=priceY+(wide?42:76);c.fillStyle='#E5EDF4';c.font='400 '+(wide?24:37)+'px Arial, sans-serif';
 campaign360Wrap(c,p.offer.detail,w-2*margin).forEach((line,i)=>c.fillText(line,margin,detailsY+i*(wide?31:50)));
 const bottom=h-margin;const ctaY=bottom-(wide?85:150);c.fillStyle=colors[2];c.fillRect(margin,ctaY,w-2*margin,wide?46:74);
 c.fillStyle='#081524';c.font='700 '+(wide?22:34)+'px Arial, sans-serif';c.textAlign='center';c.fillText('BOOK A 10-MINUTE INTRODUCTION',w/2,ctaY+(wide?30:49));
 c.fillStyle='#FFFFFF';c.font='700 '+(wide?26:42)+'px Arial, sans-serif';c.fillText(new URL(p.offer.url).hostname,w/2,bottom-(wide?8:35));
 if(!wide){c.fillStyle=colors[2];c.font='italic 28px Arial, sans-serif';c.fillText('Because Why Not?',w/2,bottom+3);}
 c.textAlign='left';return canvas;
}
async function campaign360Art(){
 const p=campaign360,scope=campaign360Owner(),status=root?.querySelector('#mh-campaign360-art-status'),out=root?.querySelector('#mh-campaign360-artwork'),format=root?.querySelector('#mh-campaign360-format')?.value;
 if(!scope||scope!==campaign360Scope||!p||!status||!out||campaign360Busy)return;
 campaign360Busy=true;out.textContent='';status.textContent='Checking original logo and rendering artwork…';
 try{
  const logo=await campaign360VerifiedLogo();
  if(campaign360Owner()!==scope||campaign360!==p||root?.hidden||state.activeTab!=='campaign360'||!out.isConnected)return;
  const canvas=campaign360Draw(document.createElement('canvas'),p,format,logo);canvas.style.cssText='display:block;max-width:100%;height:auto;margin:12px auto;border-radius:8px';canvas.setAttribute('aria-label','SBC campaign artwork preview');
  out.appendChild(canvas);const btn=document.createElement('button');btn.type='button';btn.textContent='Download reviewed PNG';btn.addEventListener('click',()=>{if(campaign360Owner()!==scope||campaign360!==p)return;canvas.toBlob(blob=>{if(blob&&campaign360Owner()===scope&&campaign360===p)campaign360Download(blob,'SBC-'+p.product+'-'+format+'.png');},'image/png');});out.appendChild(btn);
  status.textContent='Original logo verified. Preview only; nothing has been published.';
 }catch(e){status.textContent=String(e.message||'Artwork unavailable.');}finally{campaign360Busy=false;}
}

const brandAuthority=(()=>{'use strict';
const competitors=Object.freeze(['godaddy.com','vistaprint.com','wix.com','squarespace.com','shopify.com','hubspot.com','gohighlevel.com','namecheap.com','webflow.com','hostinger.com']);
const kinds=new Set(['backlink','citation','press','partnership','mention','competitor']);
const statuses=new Set(['opportunity','contacted','verified','lost']);
const sbcDomains=new Set(['sbcmia.com','sbcwebsites.com']);
function cleanUrl(value,target=false){
 const u=new URL(String(value||''));
 if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Use a public HTTPS URL without credentials or a custom port');
 if(target&&!sbcDomains.has(u.hostname)&&!u.hostname.endsWith('.sbcmia.com')&&!u.hostname.endsWith('.sbcwebsites.com'))throw Error('Target must be an SBC website');
 if(!u.hostname.includes('.')||u.hostname.endsWith('.local')||u.hostname==='localhost')throw Error('Public domain required');
 u.hash='';return u.href;
}
function scopeKey(me){const id=String(me?.id??''),tenant=String(me?.tenantId??'');if(me?.role!=='owner'||! /^[A-Za-z0-9_.-]{1,80}$/.test(id)||id==='0'||! /^[1-9]\d*$/.test(tenant)||!Number.isSafeInteger(Number(tenant)))return null;return tenant+':'+id;}
function normalizeRecord(raw){
 const kind=String(raw?.kind||''),status=String(raw?.status||'');
 if(!kinds.has(kind)||!statuses.has(status))throw Error('Invalid record kind or status');
 const source=cleanUrl(raw.source),target=cleanUrl(raw.target,kind!=='competitor');
 const observedAt=String(raw.observedAt||''),evidence=String(raw.evidence||'').trim().slice(0,1000);
 if(observedAt&&(!/^\d{4}-\d{2}-\d{2}$/.test(observedAt)||!Number.isFinite(Date.parse(observedAt))||new Date(observedAt).toISOString().slice(0,10)!==observedAt))throw Error('Invalid observed date');
 if((status==='verified'||status==='lost')&&(!observedAt||!evidence))throw Error('Verified or lost records require dated evidence');
 return {key:JSON.stringify([kind,source,target]),kind,source,target,status,observedAt,evidence};
}
function upsert(records,raw){const entry=normalizeRecord(raw);return [...records.filter(r=>r.key!==entry.key),entry];}
function summarize(records){return {verifiedBacklinks:records.filter(r=>r.kind==='backlink'&&r.status==='verified').length,verifiedCitations:records.filter(r=>r.kind==='citation'&&r.status==='verified').length,verifiedPress:records.filter(r=>r.kind==='press'&&r.status==='verified').length,verifiedPartnerships:records.filter(r=>r.kind==='partnership'&&r.status==='verified').length,verifiedMentions:records.filter(r=>r.kind==='mention'&&r.status==='verified').length,opportunities:records.filter(r=>r.status==='opportunity').length,contacted:records.filter(r=>r.status==='contacted').length,lost:records.filter(r=>r.status==='lost').length};}

const recordsByOwner=new Map();
const owner=()=>scopeKey(window.state?.me);
const records=()=>recordsByOwner.get(owner())||[];
function panel(){
 if(!owner())return '';
 const data=records(),s=summarize(data);
 return '<section class="mh-panel"><h2>Brand Authority 360</h2><p>Owner-only research workspace. Evidence is manually recorded, not independently verified by a provider. Session-only records: export before closing or reloading. No outreach, purchases or publishing are triggered.</p></section><div class="mh-metrics">'+card('Verified backlinks',s.verifiedBacklinks,'Owner-recorded evidence')+card('Verified press',s.verifiedPress,'Owner-recorded evidence')+card('Verified citations',s.verifiedCitations,'Owner-recorded evidence')+card('Opportunities',s.opportunities,'Not earned links')+'</div><section class="mh-panel"><h2>Evidence registry</h2><form id="mh-brand-authority-form"><div class="mh-form-grid"><label>Type<select name="kind">'+['backlink','citation','press','partnership','mention','competitor'].map(k=>'<option>'+k+'</option>').join('')+'</select></label><label>Status<select name="status">'+['opportunity','contacted','verified','lost'].map(k=>'<option>'+k+'</option>').join('')+'</select></label><label>Source URL<input type="url" name="source" required maxlength="2048"></label><label>Target URL<input type="url" name="target" required value="https://sbcmia.com/" maxlength="2048"></label><label>Observed date<input type="date" name="observedAt"></label><label>Evidence<textarea name="evidence" maxlength="1000"></textarea></label></div><button type="submit">Save evidence</button></form><button type="button" data-action="brand-authority-export">Export session records</button><p>'+data.length+' records in this session.</p>'+data.slice().reverse().map(r=>'<article><strong>'+esc(r.kind)+' · '+esc(r.status)+'</strong><p>'+esc(r.source)+' → '+esc(r.target)+'</p><p>'+esc(r.observedAt)+' '+esc(r.evidence)+'</p></article>').join('')+'</section><section class="mh-panel"><h2>Competitor intelligence</h2><p>Research targets only; historical backlink data not connected.</p><ul>'+competitors.map(d=>'<li>'+esc(d)+'</li>').join('')+'</ul></section><section class="mh-panel"><h2>Measurement and distribution</h2><p>Live provider access, citation checks, AI visibility and revenue attribution are not connected in this draft.</p><p><a href="https://search.google.com/search-console/" target="_blank" rel="noopener noreferrer">Search Console</a> · <a href="https://www.bing.com/webmasters/" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools</a> · <a href="https://analytics.google.com/" target="_blank" rel="noopener noreferrer">Google Analytics</a></p><p>Use the existing Content Studio, Organic campaigns and publication receipts for approved distribution.</p></section>';
}
function save(form){const key=owner();if(!key)return;const data=upsert(records(),Object.fromEntries(new FormData(form)));recordsByOwner.set(key,data);}
function download(){if(!owner())return;campaign360Download(new Blob([JSON.stringify(records(),null,2)],{type:'application/json'}),'SBC-brand-authority-session.json');}
return {panel,save,download};
})();

function render(){if(!root||root.hidden)return;
const canReadMarket=window.state?.me?.role==='owner'&&typeof window.SBCMarketIntelligence?.mount==='function';
if(state.activeTab==='market'&&!canReadMarket)state.activeTab='overview';
const canReadCreatives=window.state?.me?.role==='owner';
if(['creatives','campaigns','acquisition','campaign360','brandAuthority'].includes(state.activeTab)&&!canReadCreatives)state.activeTab='overview';
const visibleTabs=[...tabs,...(canReadMarket?[['market','Market Intelligence']]:[]),...(canReadCreatives?[['brandAuthority','Brand Authority 360'],['campaign360','Campaign Command 360'],['campaigns','Organic campaigns'],['acquisition','Paid acquisition'],['creatives','Creative Inventory']]:[])];
root.querySelector('.mh-tabs').innerHTML=visibleTabs.filter(([key])=>key!=='receipts'||hubPublisher!=='internal').map(([k,n])=>'<button type="button" data-tab="'+k+'" aria-pressed="'+(state.activeTab===k)+'" class="'+(state.activeTab===k?'active':'')+'">'+n+'</button>').join('');root.querySelector('.mh-notice').textContent=state.notice||'';const content=root.querySelector('.mh-content'),items=state.items;const pending=items.filter(x=>x.status==='pending'),scheduled=items.filter(x=>x.status==='scheduled'||(x.status==='approved'&&x.scheduledAt)),drafts=items.filter(x=>x.status==='draft');
if(state.activeTab==='market'){window.SBCMarketIntelligence.mount(content);return;}
if(state.activeTab==='overview'){content.innerHTML='<div class="mh-metrics">'+card('Content items',items.length,'Drafts and planned posts')+card('Awaiting approval',pending.length,'Owner review required')+card('Scheduled',scheduled.length,'Prepared calendar items')+card('Published',items.filter(x=>x.status==='published').length,'Marketing Hub records')+'</div><div class="mh-two"><section class="mh-panel"><h2>Recommended next steps</h2><ol><li>Create a platform-specific post in Content Studio.</li><li>Submit it to the approval queue.</li><li>Approve the copy and schedule it.</li><li>Connect and verify official APIs before publishing.</li></ol></section><section class="mh-panel"><h2>Campaign focus</h2><p>Use clear offers and calls to action for SBC business packages, Florida notary services, Office Box, and print products.</p><button data-tab="studio">Create content</button></section></div><section class="mh-panel"><h2>Recent content</h2>'+rows(items.slice(0,3))+'</section>'}
else if(state.activeTab==='brandAuthority'){content.innerHTML=brandAuthority.panel();}
else if(state.activeTab==='campaign360'){content.innerHTML=campaign360Panel();}
else if(state.activeTab==='campaigns'){content.innerHTML=campaignPanel();}
else if(state.activeTab==='acquisition'){content.innerHTML=acquisitionPanel();}
else if(state.activeTab==='receipts'){content.innerHTML=receiptPanel();}
else if(state.activeTab==='creatives'){content.innerHTML=creativePanel();}
else if(state.activeTab==='trend'){content.innerHTML=renderTrendLab();}
 else if(state.activeTab==='studio'){const d=state.draft;content.innerHTML='<section class="mh-panel"><h2>Content Studio</h2><p>Draft copy for an official channel. Saving here does not publish anything.</p>'+ (canReadCreatives?'<details style="margin:12px 0"><summary style="font-weight:700;cursor:pointer">Create media</summary><p>Private SBC graphics and short commercials. Review and use the existing approval process before publishing.</p><iframe title="SBC Creative Studio for marketing" loading="lazy" referrerpolicy="no-referrer" data-creative-src="/api/marketing/creative-studio" style="display:block;width:100%;height:740px;border:0;border-radius:8px"></iframe></details>':'') +'<form id="mh-draft-form"><div class="mh-form-grid"><label>Post title<input name="title" required maxlength="120" value="'+esc(d.title)+'" placeholder="Campaign or post title"></label><label>Channel<select name="platform"><option value="facebook" '+(d.platform==='facebook'?'selected':'')+'>Facebook Page</option><option value="instagram" '+(d.platform==='instagram'?'selected':'')+'>Instagram Professional</option><option value="google" '+(d.platform==='google'?'selected':'')+'>Google Business Profile</option></select></label><label>Offer<select name="offer">'+offers.map(o=>'<option '+(d.offer===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label><label>CTA destination URL<input name="ctaUrl" type="url" value="'+esc(d.ctaUrl||'')+'" placeholder="https://your-site.example/book"></label><label>Public image URL<input name="mediaUrl" type="url" value="'+esc(d.mediaUrl||'')+'" placeholder="https://public-site.example/image.jpg (required for Instagram)"></label><label>Call to action<select name="cta">'+['Learn more','Call now','Book an appointment','Get a quote','Send a message','Visit website'].map(o=>'<option '+(d.cta===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label></div><label>Post copy<textarea name="body" required maxlength="5000" rows="7" placeholder="Write clear, accurate copy. Do not include claims you cannot substantiate.">'+esc(d.body)+'</textarea></label><div class="mh-form-actions"><span class="mh-muted">Owner approval required before scheduling. Publishing requires a verified provider connection.</span><div><button type="button" class="secondary" data-action="generate-kim">Draft with Kim</button> <button type="submit">Save draft</button></div></div></form></section>'+growthPanel()+'<section class="mh-panel"><h2>Saved drafts</h2>'+rows(drafts)+'</section>'}
else if(state.activeTab==='queue'){content.innerHTML='<section class="mh-panel"><h2>Approval Queue</h2><p>Review each draft before it can be scheduled. Approval here is a workflow record in this browser, not an external-platform publish.</p>'+rows(pending)+'</section><section class="mh-panel"><h2>Recently reviewed</h2>'+rows(items.filter(x=>['approved','rejected'].includes(x.status)))+'</section>'}
else if(state.activeTab==='calendar'){content.innerHTML='<section class="mh-panel"><h2>Content Calendar</h2><p>Approved items can be assigned a planned date and time. '+(hubPublisher==='internal'?'The internal publisher checks approved posts at their planned time.':'SBC uses this calendar for planning. The external schedule handles publishing slots.')+'</p>'+rows(scheduled.concat(items.filter(x=>x.status==='approved'&&!x.scheduledAt)))+'</section>'}
else if(state.activeTab==='integrations'){const statuses=window.__SBC_V6567_INTEGRATIONS__||{};content.innerHTML='<section class="mh-panel"><h2>Official channel connections</h2><p>Credentials are not required to build drafts. Add them later in the existing secrets area, then configure and verify each official API integration.</p><div class="mh-integrations">'+[['facebook','Facebook Page','Meta Graph API'],['instagram','Instagram Professional','Meta Graph API'],['google','Google Business Profile','Google Business Profile API']].map(([k,n,api])=>'<article class="mh-integration"><div class="mh-integration-icon">'+(k==='facebook'?'f':k==='instagram'?'◎':'G')+'</div><div class="mh-integration-copy"><strong>'+n+'</strong><span>'+api+'</span><small>'+(statuses[k]?.status==='connected'?'Verified connection response received':statuses[k]?.status==='configured'?'Credentials found · verification pending':'Not connected · required credentials missing'+(statuses[k]?.missingSecrets?.length?' ('+statuses[k].missingSecrets.join(', ')+')':''))+'</small></div><span class="mh-badge '+(statuses[k]?.status==='connected'?'good':'warn')+'">'+(statuses[k]?.status==='connected'?'Verified':statuses[k]?.status==='configured'?'Unverified':'Not connected')+'</span></article>').join('')+'</div><div class="mh-callout">No tokens are read or displayed in the browser. A connection is considered verified only when the server returns an explicit verified status. Publishing requires a verified official provider connection and owner-approved content. '+(hubPublisher==='internal'?'Scheduled client posts use the internal publisher.':'SBC publication receipts are available in the Publication receipts tab.')+'</div><button class="secondary" data-action="refresh-integrations">Refresh connection status</button></section>'}
else if(state.activeTab==='prospect'){const p=state.prospect||stateDefault.prospect;content.innerHTML='<section class="mh-panel"><h2>Prospect Preview Generator</h2><p>Create a personalized example for a business prospect. This is a preview only: it does not create a CRM record, send a message, or publish content.</p><form id="mh-prospect-form"><div class="mh-form-grid"><label>Prospect business name<input name="businessName" maxlength="140" value="'+esc(p.businessName)+'" placeholder="Example: Midtown Barber Studio" required></label><label>Business type<select name="industry">'+['Local small business','Barber shop','Hair salon','Notary service','Contractor','Professional service','Retail shop','Other'].map(o=>'<option '+(p.industry===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label><label>Offer<select name="offer">'+offers.map(o=>'<option '+(p.offer===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label><label>Call to action<select name="cta">'+['Book a call','Get a quote','Visit website','Send a message','Learn more'].map(o=>'<option '+(p.cta===o?'selected':'')+'>'+esc(o)+'</option>').join('')+'</select></label></div><label>Preview message<textarea name="body" rows="5" maxlength="4000" placeholder="Generate with Kim or enter your own draft.">'+esc(p.body)+'</textarea></label><div class="mh-form-actions"><span class="mh-muted">No contact is made. Review every claim before using this copy.</span><button type="submit">Generate with Kim</button></div></form></section>'+(p.body?'<section class="mh-panel"><h2>Prospect-facing preview</h2><div class="mh-item"><div class="mh-item-top"><strong>'+esc(p.businessName||'Business prospect')+'</strong><span class="mh-badge blue">Preview only</span></div><small>'+esc(p.industry)+' · '+esc(p.offer)+'</small><p>'+esc(p.body)+'</p><div class="mh-item-meta">Suggested next step: '+esc(p.cta)+'</div></div></section>':'')}
else {const totals=items.length,approved=items.filter(x=>x.status==='approved'||x.status==='scheduled'||x.status==='published').length,a=window.__SBC_V6567_ANALYTICS__;content.innerHTML='<div class="mh-metrics">'+card('Total created',totals,'SBC content records')+card('Approval rate',totals?Math.round(approved/totals*100)+'%':'—','Approved or further along')+card('Scheduled',scheduled.length,'Planned posts')+card('Hub publish records',items.filter(x=>x.status==='published').length,'Recorded publish events')+'</div>'+(window.__SBC_V6567_ANALYTICS_LOADING__?'<section class="mh-panel"><p>Loading provider insights…</p></section>':renderProviderInsights(a&&a.ok?a:null))+'<section class="mh-panel"><h2>Attribution readiness</h2><p>Organic campaigns reports tagged inquiries and associated gross Square captures. Market Intelligence shows search and site performance.</p></section>'}
const creativeFrame=state.activeTab==='studio'&&canReadCreatives?content.querySelector?.('iframe[data-creative-src]'):null;if(creativeFrame){const drawer=creativeFrame.closest('details');drawer?.addEventListener('toggle',()=>{if(drawer.open){if(!creativeFrame.hasAttribute('src'))creativeFrame.src=creativeFrame.dataset.creativeSrc;}else creativeFrame.removeAttribute('src');});}
content.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>{state.activeTab=b.dataset.tab;persist();render()}))}
async function generateProspectPreview(form){const f=new FormData(form),p={businessName:String(f.get('businessName')||'').trim(),industry:String(f.get('industry')||'Local small business'),offer:String(f.get('offer')||offers[0]),cta:String(f.get('cta')||'Book a call'),body:String(f.get('body')||'').trim()};if(!p.businessName){state.notice='Enter the prospect business name first.';render();return}if(!p.body){const prompt='Draft a concise, respectful first-touch marketing message for Successful By Choice LLC to a prospective business. Business name: '+p.businessName+'. Business type: '+p.industry+'. Offer: '+p.offer+'. Desired next step: '+p.cta+'. Do not invent a relationship, customer results, prices, guarantees, or facts about this prospect. Use a clear value proposition and low-pressure CTA. Return only the message body. This is a preview, not a message to send.';try{state.notice='Kim is generating a prospect preview…';root.querySelector('.mh-notice').textContent=state.notice;const r=await fetch('/api/ai/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({message:prompt})});if(!r.ok)throw new Error('Kim API HTTP '+r.status);const d=await r.json();const candidate=d.reply||d.response||d.text||d.message||d.data?.reply||d.data?.text||d.result?.text;const generated=typeof candidate==='string'?candidate:(candidate&&typeof candidate.content==='string'?candidate.content:'');if(!generated.trim())throw new Error('No draft text returned');p.body=generated.trim()}catch(e){state.notice='Kim preview unavailable ('+String(e.message||'API error')+'). Enter the message manually and submit again.';state.prospect=p;persist();render();return}}state.prospect=p;state.notice='Prospect preview ready. No CRM record was created and nothing was sent.';persist();render()}
async function serverAction(x,action,payload={}){
 if(!x.durable)return null;
 const key=String(x.id);
 if(pendingServerActions.has(key)){state.notice='An action for this item is already in progress. Check its result before trying again.';render();return false}
 pendingServerActions.add(key);
 try{
  const r=await fetch('/api/marketing/content/'+encodeURIComponent(x.id)+'/'+action,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(payload)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok||d.ok!==true)throw new Error(d.error||('UNCONFIRMED_ACTION_HTTP_'+r.status));
  if(action==='publish'){
   if(d.published!==true||d.status!=='PUBLISHED'||typeof d.providerPostId!=='string'||!d.providerPostId.trim())throw new Error('MISSING_VERIFIED_PUBLISH_RECEIPT');
   x.providerPostId=d.providerPostId.trim();
  }
  return true;
 }catch(e){
  state.notice='SBC '+action+' was not verified ('+String(e.message||'API error')+'). Status unchanged. For publishing, check the provider before retrying to avoid duplicates.';
  render();return false;
 }finally{pendingServerActions.delete(key)}
}
async function saveItemToServer(x){try{const r=await fetch('/api/marketing/content',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(x)});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true||!d.item)throw new Error(d.error||('HTTP '+r.status));Object.assign(x,mapServerItem(d.item));x.durable=true;state.notice='Draft saved to the SBC database.'}catch(e){x.durable=false;state.notice='Draft saved in this browser only. Server sync is unavailable ('+String(e.message||'API error')+').'}persist();render()}
function handleSubmit(e){
 if(e.target.id==='mh-brand-authority-form'){e.preventDefault();if(window.state?.me?.role!=='owner')return;try{brandAuthority.save(e.target);notice('Session evidence saved; export to retain it.');render();}catch(err){notice(String(err.message||'Invalid evidence'));}return;}
 if(e.target.id==='mh-campaign360-form'){e.preventDefault();const scope=campaign360Owner();if(!scope||scope!==campaign360Scope)return;try{const f=new FormData(e.target);campaign360=campaign360Pack({name:f.get('name'),product:f.get('product'),audience:f.get('audience'),style:f.get('style'),channels:f.getAll('channels')});state.notice='Campaign draft prepared. Review copy and render official-logo artwork. Nothing has been sent.';render();}catch(err){notice(String(err.message||'Invalid campaign'));}return;}
 if(e.target.id==='mh-growth-brief'||e.target.id==='mh-missed-call-plan'){
  e.preventDefault();if(window.state?.me?.role!=='owner')return;
  const brief=e.target.id==='mh-growth-brief',out=root?.querySelector(brief?'#mh-growth-brief-result':'#mh-missed-call-result');if(!out)return;
  try{const fields=Object.fromEntries(new FormData(e.target));if(brief){const p=organicCreativeBrief(fields.industry,fields.platform);out.textContent=['DRAFT — nothing published',p.body,'Visual direction: '+p.visual,'CTA: '+p.cta,'Destination: '+p.url].join('\n\n');}else{const p=calculateMissedCalls(fields),num=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n),usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);out.textContent=['Hypothetical monthly scenario — not measured loss','Potential recovered inquiries: '+num(p.recoverableInquiries),'Expected jobs (statistical estimate): '+num(p.estimatedJobs),'Potential collected revenue: '+usd(p.estimatedRevenue),'Contribution before recovery costs and overhead: '+usd(p.estimatedContribution)].join('\n');}}catch(err){out.textContent=String(err.message||'Invalid input');}return;
 }

 if(e.target.id==='mh-acquisition-plan'){e.preventDefault();if(window.state?.me?.role!=='owner')return;const out=root?.querySelector('#mh-acquisition-result');if(!out)return;try{const p=calculateAcquisition(Object.fromEntries(new FormData(e.target)));const usd=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);const num=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n);out.textContent=['Scenario only — no spending authorized','Estimated inquiries: '+num(p.leads),'Estimated paying customers: '+num(p.customers),'Acquisition cost per customer: '+usd(p.cac),'Monthly contribution per customer: '+usd(p.monthlyContribution),'Estimated payback: '+(p.paybackMonths===null?'Not recoverable at stated contribution':num(p.paybackMonths)+' months'),'Maximum inquiry cost for target payback: '+usd(p.maxCpl),'Window contribution after ads and onboarding: '+usd(p.contributionAfterAds),p.withinTarget?'Meets modeled payback only; verify assumptions before any spend.':'Does not meet modeled payback. Improve economics before advertising.'].join('\n');}catch(err){out.textContent=String(err.message||'Invalid scenario');}return;}
 if(e.target.id==='mh-organic-campaign'){e.preventDefault();if(campaignBusy||window.state?.me?.role!=='owner')return;const form=Object.fromEntries(new FormData(e.target));if(marketCampaignDraft){if(String(window.state.me.id)!==marketCampaignOwner||!['all','facebook','instagram','linkedin','google'].includes(form.channel)||!campaignData?.approvedImages?.includes(form.image))return;if(!confirm('Add this reviewed regional campaign to the existing organic rotation? Confirm dates, service eligibility and channel.'))return;}if(form.channel&&form.channel!=='all')form.channels=[form.channel];delete form.channel;void campaignRequest('',form,'POST');return;}
 if(e.target.id==='mh-receipt-day'){e.preventDefault();receiptDay=String(new FormData(e.target).get('day')||'');receiptReport=null;void loadReceipts();return;}
 if(e.target.id==='mh-receipt-form'){e.preventDefault();const f=new FormData(e.target);void saveReceipt('',{platform:f.get('platform'),slot:f.get('slot'),postId:String(f.get('postId')||'').trim()});return;}
 if(e.target.id==='mh-prospect-form'){e.preventDefault();void generateProspectPreview(e.target);return}if(e.target.id!=='mh-draft-form')return;e.preventDefault();const f=new FormData(e.target),d={title:String(f.get('title')||'').trim(),platform:String(f.get('platform')||'facebook'),offer:String(f.get('offer')||offers[0]),cta:String(f.get('cta')||'Learn more'),ctaUrl:String(f.get('ctaUrl')||'').trim(),mediaUrl:String(f.get('mediaUrl')||'').trim(),body:String(f.get('body')||'').trim()};if(!d.title||!d.body){notice('A title and post copy are required.');return}const existing=state.draft.id;const now=new Date().toISOString();let item;if(existing){const i=state.items.findIndex(x=>x.id===existing);if(i>=0){item={...state.items[i],...d,updatedAt:now,status:'draft'};state.items[i]=item}else{item={...d,id:id(),status:'draft',createdAt:now,updatedAt:now};state.items.unshift(item)}}else{item={...d,id:id(),status:'draft',createdAt:now,updatedAt:now};state.items.unshift(item)}state.draft={...stateDefault.draft};state.notice='Saving draft…';persist();render();void saveItemToServer(item)}
async function handleClick(e){const b=e.target.closest('[data-action]');if(!b)return;const x=state.items.find(i=>i.id===b.dataset.id);switch(b.dataset.action){case'brand-authority-export':brandAuthority.download();return;case'marketing-ai-status':void marketingAiAction('status');return;case'marketing-ai-setup':void marketingAiAction('setup');return;case'marketing-ai-revoke':void marketingAiAction('revoke',b.dataset.client);return;case'campaign360-art':void campaign360Art();return;case'campaign360-export':{if(campaign360Owner()&&campaign360Owner()===campaign360Scope&&campaign360)campaign360Download(new Blob([JSON.stringify(campaign360,null,2)],{type:'application/json'}),'SBC-campaign-'+campaign360.product+'.json');return;}case'campaign360-studio':{const p=campaign360,ch=b.dataset.channel;if(!campaign360Owner()||campaign360Owner()!==campaign360Scope||!p||!p.channels.includes(ch)||!['facebook','instagram','google'].includes(ch))return;state.draft={...stateDefault.draft,title:p.name,platform:ch,offer:p.offer.offer,body:p.copy[ch],cta:'Book an appointment',ctaUrl:p.links[ch],mediaUrl:''};state.activeTab='studio';state.notice='Campaign copy loaded. Attach the exact reviewed artwork using a public HTTPS media URL before approval; no post saved or published yet.';persist();render();return;}case'discard-market-draft':marketCampaignDraft=null;marketCampaignOwner=null;state.notice='Suggested draft discarded; no campaign saved.';render();return;case'refresh-campaigns':void campaignRequest();return;case'check-campaigns':void campaignRequest('/connections/check',{},'POST');return;case'archive-campaign':void campaignRequest('/'+encodeURIComponent(b.dataset.id)+'/archive',{},'POST');return;case'refresh-creatives':void loadCreatives();return;case'approve-creative':void approveCreative(b.dataset.sha);return;case'refresh-receipts':void loadReceipts();return;case'reconcile-receipts':void saveReceipt('/reconcile',{});return;case'draft-trend-campaign':{
 const form=root.querySelector('#mh-trend-form');if(!form){notice('Trend form unavailable.');return;}
 const fields=new FormData(form);
 const topic=String(fields.get('topic')||'').trim().slice(0,90);
 const sector=String(fields.get('sector')||'').trim().slice(0,100);
 const source=String(fields.get('source')||'').trim();
 const expiry=String(fields.get('expiry')||'').trim();
 let url;try{url=new URL(source)}catch{url=null}
 if(!topic||!sector||!url||url.protocol!=='https:'||!/^20\d\d-\d\d-\d\d$/.test(expiry)||
   Date.parse(expiry+'T23:59:59Z')<Date.now()){
  notice('Provide a topic, audience, an HTTPS research source and a future review/expiry date.');return;
 }
 state.trend={topic,sector,source,expiry};
 const isMiami=/^miami next level$/i.test(topic);
 const topicLabel='trend_'+topic.toLowerCase().replace(/[^a-z0-9]+/g,'_').slice(0,55).replace(/_+$/,'');
 const campaign=isMiami?'miami_next_level_2026':'super_sbc_growth';
 state.draft={...stateDefault.draft,
  title:'SBC | '+topic,platform:'facebook',offer:isMiami?'Miami Next Level':'SBC Business Packages',
  cta:'Send a message',
  ctaUrl:'https://sbcmia.com/contact.php?utm_source=facebook&utm_medium=organic_social&utm_campaign='+encodeURIComponent(campaign)+'&utm_content='+encodeURIComponent(isMiami?'general':topicLabel),
  body:isMiami
   ?'🌴 MIAMI IS IN THE SPOTLIGHT. YOUR BUSINESS SHOULD BE NEXT.\n\nDoes your business have a website that makes it easy for customers to find your services and contact you?\n\nSuccessful By Choice helps Miami businesses with websites from $199, business visibility, printing and branding.\n\nWant a quick website consultation? Message SBC with LEVEL UP or visit sbcmia.com.\n\nBecause Why Not?'
   :'The world keeps moving. Your business can keep growing.\n\nSuccessful By Choice helps local owners build a clearer online presence with websites, business visibility and professional branding.\n\nAsk us about a website consultation at sbcmia.com. Because Why Not?'
 };
 state.activeTab='studio';state.notice='Trend draft prepared. Research details are not a public claim. Review copy, rights and expiry before submission.';
 persist();render();return;
}case'generate-kim':generateWithKim();return;case'publish':if(x){if(!x.durable){state.notice='Publish is disabled for browser-local drafts. Save and sync the draft to the SBC database first.';render();return}if(!confirm('Publish this owner-approved post to '+platformName(x.platform)+' now? This creates a public post.'))return;const ok=await serverAction(x,'publish');if(ok===false)return;x.status='published';x.publishedAt=new Date().toISOString();state.notice='Provider-confirmed publish recorded: '+String(x.providerPostId)+'.'}break;case'submit-approval':if(x){const ok=await serverAction(x,'submit');if(ok===false)return;x.status='pending';x.updatedAt=new Date().toISOString();state.notice=ok?'Submitted to the SBC owner approval queue.':'Submitted to the browser-local approval queue only; not synced to SBC.'}break;case'approve':if(x){const ok=await serverAction(x,'approve');if(ok===false)return;x.status='approved';x.updatedAt=new Date().toISOString();state.notice=ok?'Approved in the SBC database for scheduling.':'Approved locally only; not synced to SBC.'}break;case'reject':if(x){const ok=await serverAction(x,'reject');if(ok===false)return;x.status='rejected';x.updatedAt=new Date().toISOString();state.notice=ok?'Returned for edits in the SBC database.':'Marked for edits locally only; not synced to SBC.'}break;case'schedule':if(x){const value=prompt('Enter the planned date and local time, for example 2026-11-24T22:00.');if(value){const d=new Date(value);if(Number.isNaN(d.getTime())||d.getTime()<=Date.now()){state.notice='Choose a valid future date and time.';break}if(!confirm((hubPublisher==='internal'?'Schedule public publishing at ':'Save this planned time for ' )+d.toLocaleString()+'?'))return;const ok=await serverAction(x,'schedule',{scheduledAt:d.toISOString()});if(ok===false)return;x.scheduledAt=d.toISOString();x.status='scheduled';x.updatedAt=new Date().toISOString();state.notice=ok?'Planned time saved in the SBC database.':'Date saved locally only. It will not publish automatically.'}}break;case'edit':if(x){state.draft={...x};state.activeTab='studio'}break;case'delete':if(x&&confirm('Delete this marketing draft?')){if(x.durable){try{const r=await fetch('/api/marketing/content/'+encodeURIComponent(x.id),{method:'DELETE',credentials:'same-origin'});if(!r.ok)throw new Error('HTTP '+r.status)}catch(e){state.notice='Server delete was not confirmed; item was kept.';render();return}}state.items=state.items.filter(i=>i.id!==x.id);state.notice=x.durable?'Draft deleted from SBC.':'Local draft deleted.'}break;case'refresh-integrations':loadIntegrationStatus();state.notice='Checking official integration status.';break;case'refresh-analytics':loadMarketingAnalytics();return}persist();render()}
async function generateWithKim(){const form=root&&root.querySelector('#mh-draft-form');if(!form)return;const title=form.elements.title.value.trim(),platform=form.elements.platform.value,offer=form.elements.offer.value,cta=form.elements.cta.value;const box=form.elements.body;const button=root.querySelector('[data-action="generate-kim"]');if(button){button.disabled=true;button.textContent='Kim is drafting…'}state.notice='Asking Kim to draft content. Nothing will be published.';root.querySelector('.mh-notice').textContent=state.notice;const prompt='Create one accurate social marketing draft for Successful By Choice LLC. Offer: '+offer+'. Channel: '+platformName(platform)+'. Post title: '+(title||'Create a clear campaign headline')+'. Call to action: '+cta+'. Requirements: concise, compelling, professional; do not invent prices, guarantees, testimonials, customer results, or unsupported claims; do not mention unverified integrations; include a clear CTA; return only the post copy.';try{const r=await fetch('/api/ai/chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({message:prompt})});if(!r.ok)throw new Error('Kim API returned HTTP '+r.status);const d=await r.json();const candidate=d.reply||d.response||d.text||d.message||d.data?.reply||d.data?.text||d.result?.text;const generated=typeof candidate==='string'?candidate:(candidate&&typeof candidate.content==='string'?candidate.content:'');if(!generated.trim())throw new Error('Kim response did not contain draft text');box.value=generated.trim();state.notice='Kim drafted copy. Review it, edit as needed, and save it as a draft.';root.querySelector('.mh-notice').textContent=state.notice}catch(e){state.notice='Kim drafting is unavailable right now: '+String(e.message||'API error')+'. You can still write and save a draft manually.';root.querySelector('.mh-notice').textContent=state.notice}finally{if(button){button.disabled=false;button.textContent='Draft with Kim'}}}
window.SBCMarketingHub=Object.freeze({open:openHub,close:closeHub,openMarketCampaignDraft,calculateAcquisition,calculateMissedCalls,organicCreativeBrief,campaign360Pack});
function injectNav(){if(navButton())return;let tries=0;const t=setInterval(()=>{tries++;if(navButton()||tries>=20)clearInterval(t)},250)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',injectNav,{once:true});else injectNav();
})();