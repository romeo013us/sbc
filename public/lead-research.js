/* SBC Lead Research Workspace: isolated, server-authorized and fail-closed. */
(function(){
'use strict';
var roles=['lead_researcher','researcher','lead_generator','prospector'];
var user=null,leads=null,train=null,clock=null,loadedAt=null,busy=false,active='home',importBatch=null,importRunning=false,submittedIds=null,dailyAccepted=null,autoVerifiedToday=null,needsReviewToday=null,pendingAutoToday=null,leadsLoadFailed=false,progressLoadFailed=false,mineVisibleCount=12;
var $=function(id){return document.getElementById(id);};
var txt=function(id,value){var el=$(id);if(el)el.textContent=String(value);};
function note(message,bad){var el=$('notice');el.hidden=false;el.classList.toggle('danger',!!bad);el.textContent=String(message);}
function clearNote(){var el=$('notice');el.hidden=true;el.textContent='';}
function element(tag,cl,text){var el=document.createElement(tag);if(cl)el.className=cl;if(text!==undefined)el.textContent=String(text);return el;}
function empty(container,message){container.replaceChildren(element('p','muted',message));}
function hasRole(r){return roles.includes(String(r||'').toLowerCase());}
function errorMessage(err){return String(err&&err.message||'Request failed.').slice(0,300);}
async function api(path,opts){
 var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},18000);
 try{
  var options=Object.assign({credentials:'same-origin',cache:'no-store',headers:{'Accept':'application/json'}},opts||{});
  if(options.body){options.headers=Object.assign({},options.headers,{'Content-Type':'application/json'});}
  options.signal=controller.signal;
  var response=await fetch(path,options),payload={};
  try{payload=await response.json();}catch(_){throw Error('SBC returned an invalid response.');}
  if(!response.ok){var problem=Error(response.status===401?'Your session expired. Sign in again.':(payload.error||payload.message||('SBC request failed: '+response.status)));problem.status=response.status;problem.code=payload.code;problem.duplicate=payload.duplicate===true;throw problem;}
  return payload;
 }catch(e){if(e.name==='AbortError')throw Error('SBC did not respond before the connection timeout.');throw e;}
 finally{clearTimeout(timer);}
}
var researchEditor=null;
function researchEditorProtected(){
 return Boolean(researchEditor&&researchEditor.form&&researchEditor.form.isConnected);
}
function canCloseResearchEditor(){
 if(!researchEditorProtected())return true;
 if(researchEditor.saving)return false;
 return !researchEditor.dirty||window.confirm('Discard the unsaved research changes? Choose Cancel to keep editing.');
}
function closeResearchEditor(){
 if(researchEditor?.form)researchEditor.form.remove();
 researchEditor=null;
}
function nextResearchLead(item){
 var row=item.nextElementSibling;
 while(row){var button=row.querySelector('button[data-research-open="editable"]');if(button)return row.getAttribute('data-research-id');row=row.nextElementSibling;}
 return null;
}
function setTab(tab){
 if(!['home','today','queue','add','import','mine','training','clock'].includes(tab))return;
 if(importRunning&&tab!=='import'){note('Bulk import is running. Finish the current batch before changing workspaces.',true);return;}
 if(tab!==active&&researchEditorProtected()){
  if(!canCloseResearchEditor()){note('Finish or cancel the open research editor before switching tabs.',true);return;}
  closeResearchEditor();drawLeads();
 }
 active=tab;
 document.querySelectorAll('[data-pane]').forEach(function(el){el.hidden=el.getAttribute('data-pane')!==tab;});
 

document.querySelectorAll('[data-tab]').forEach(function(el){el.classList.toggle('active',el.getAttribute('data-tab')===tab);});
 var titles={home:'My Dashboard',today:'Today’s Tasks',queue:'Needs Attention',add:'Add Business Lead',import:'CSV & List Import',mine:'My Submitted Leads',training:'My Training',clock:'Time Clock'};
 txt('page-title',titles[tab]);clearNote();
 if(tab==='training'&&!train)loadTraining();
 if(tab==='clock'&&!clock)loadClock();
 if(tab==='today'){renderDailyPlan();renderShiftPlan();void loadAssignedTasks();}
}
function leadAutomationStatus(c){
 var state=String(c?.leadAssistStatus||'NOT_CHECKED');
 if(state==='AUTO_VERIFIED')return 'SBC auto-verified';
 if(state==='NEEDS_HUMAN_REVIEW'||state==='FAILED')return 'Needs more information';
 if(state==='QUEUED'||state==='PROCESSING')return 'SBC checking automatically';
 if(String(c?.verificationStatus||'')==='Owner Review')return 'Owner review';
 return 'Awaiting SBC checks';
}
function suspiciousResearchText(c){
 return [c?.businessName,c?.contactName,c?.phone,c?.email].some(function(value){
  var text=String(value||'');
  return /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]/.test(text)||/xl\/(?:workbook|styles)\.xml|\[Content_Types\]\.xml/i.test(text);
 });
}
function researchDisplayable(c){
 // Malformed spreadsheet/binary blobs are preserved for owner data cleanup,
 // never assigned as an action or forced correction on Lorna's employee desk.
 return !suspiciousResearchText(c)&&(!window.SBCLornaQueueFilter||window.SBCLornaQueueFilter.displayable(c));
}
function isException(c){
 if(!researchDisplayable(c))return false;
 if(c?.researchNoticeResolved===true)return false;
 return ['NEEDS_HUMAN_REVIEW','FAILED','REWORK_REQUIRED','RETURNED_FOR_CORRECTION'].includes(String(c?.leadAssistStatus||''))||
  ['Owner Review','Needs Correction','Rework Required'].includes(String(c?.verificationStatus||''))||suspiciousResearchText(c);
}
function correctionReason(c){
 if(suspiciousResearchText(c))return 'Unreadable spreadsheet or corrupted data. Recheck the original research source.';
 var reason=c?.reworkReason||c?.leadAssistReason||c?.verificationReason||c?.leadAssistMessage;
 return String(reason||'SBC requested a correction or additional verification.').slice(0,280);
}
function myAttentionRecords(){
 if(!Array.isArray(leads)||!(submittedIds instanceof Set)||leadsLoadFailed||progressLoadFailed)return null;
 return leads.filter(function(c){return submittedIds.has(String(c.id))&&c.researchEditable===true&&researchDisplayable(c)&&isException(c);});
}
function updatePriorityIndicator(){
 var pending=myAttentionRecords(),panel=$('attention-priority'),nav=$('[data-tab="queue"]'),count=$('queue-nav-count');
 if(!panel||!nav||!count)return;
 var unknown=pending===null,failed=leadsLoadFailed||progressLoadFailed,num=unknown?null:pending.length;
 panel.hidden=(!failed&&(unknown||num===0));
 panel.classList.toggle('attention-unknown',unknown);
 nav.classList.toggle('queue-has-items',unknown?failed:num>0);
 count.hidden=unknown?!failed:num===0;
 count.textContent=unknown?'!':String(num);
 count.setAttribute('aria-label',unknown?'Correction count unavailable':num+' unresolved lead corrections');
 txt('attention-priority-title',unknown?'Correction status cannot be verified':num+' lead'+(num===1?'':'s')+' returned for correction');
 txt('attention-priority-detail',unknown?'The research queue could not be verified. Check Needs Attention before submitting new leads.':
  'These are your SBC research records requiring correction. Review the reason, confirm the source, and resubmit for verification.');
}
function prioritizeAttention(forceHomeIfClear){
 var pending=myAttentionRecords();
 if(pending===null&&(leadsLoadFailed||progressLoadFailed)||pending&&pending.length)setTab('queue');
 else if(forceHomeIfClear)setTab('today');
}
// SBC_V6686_SECONDARY_PHONE: reuse the existing durable research-notes field.
// One tagged JSON line preserves phone + source without a schema migration or
// changing the canonical phone used by duplicate detection and calling.
var SBC_SECOND_PHONE_TAG='[SBC_ALT_PHONE_V1] ';
function splitSecondaryPhoneNotes(value){
 var other={phone:'',source:''},lines=[];
 String(value||'').split(/\r?\n/).forEach(function(line){
  if(line.indexOf(SBC_SECOND_PHONE_TAG)===0){
   try{
    var candidate=JSON.parse(line.slice(SBC_SECOND_PHONE_TAG.length));
    if(candidate&&typeof candidate.phone==='string'&&candidate.phone.trim()){
     other.phone=candidate.phone.trim().slice(0,80);
     other.source=String(candidate.source||'').trim().slice(0,120);
     return;
    }
   }catch(_){}
  }
  lines.push(line);
 });
 return {notes:lines.join('\n').trim(),phone:other.phone,source:other.source};
}
function composeSecondaryPhoneNotes(notes,phone,source,primary,maxLength){
 var clean=splitSecondaryPhoneNotes(notes).notes;
 var second=String(phone||'').trim(),origin=String(source||'').trim();
 if(second.length>80||origin.length>120)throw Error('The secondary phone or its source is too long.');
 if(origin&&!second)throw Error('Enter the additional phone number before its source.');
 if(second){
  var digits=second.replace(/\D/g,'');
  if(digits.length<7||digits.length>20)throw Error('Check the additional phone number before saving.');
  var firstDigits=String(primary||'').replace(/\D/g,'');
  if(firstDigits&&digits===firstDigits)throw Error('The additional number must differ from the primary phone.');
  clean+=(clean?'\n':'')+SBC_SECOND_PHONE_TAG+JSON.stringify({phone:second,source:origin});
 }
 if(clean.length>maxLength)throw Error('Research notes are full. Shorten your notes before adding another phone number.');
 return clean;
}
function secondaryPhoneLabel(lead){
 var extra=splitSecondaryPhoneNotes(lead?.notes);
 return extra.phone?'Secondary: '+extra.phone+(extra.source?' ('+extra.source+')':''):'';
}

// This shortcut is display-only. The authenticated research handoff endpoint
// remains authoritative for tenant, researcher ownership, auto-verification and DNC.
function canQuickHandoff(c,own,inQueue){
 if(!own||inQueue||!c||c.researchEditable!==true||String(c.leadAssistStatus||'')!=='AUTO_VERIFIED'||isException(c))return false;
 if(c.doNotCall===true||c.do_not_call===true||c.doNotContact===true||
    c.salesSuppressed===true||c.isSuppressed===true)return false;
 if(/^(?:dnc|do not call|do not contact|opt.?out|unsubscribed|bad number|wrong number|invalid number|suppressed|closed|lost|duplicate)$/i.test(String(c.status||'').trim()))return false;
 return typeof window.SBCLornaHandoff?.openForLead==='function';
}
function displayLead(c,inQueue){
 var item=element('div','lead-row'+(isException(c)?' needs-correction':'')),left=element('div'),right=element('div');
 var own=Boolean(submittedIds&&submittedIds.has(String(c.id)));
 item.setAttribute?.('data-research-id',String(c.id));
 left.append(element('strong',null,c.businessName||'Unnamed business'));
 left.append(element('small',null,[c.city||c.address,c.industry,c.phone,secondaryPhoneLabel(c),c.email].filter(Boolean).join(' · ')||'Contact details pending'));
 left.append(element('small','lead-address','Address: '+String(c.address||'Not recorded')));
 if(!String(c.address||'').trim())left.append(element('small','address-needs-research','Address needs research · leave blank until verified from a real source'));
  if(isException(c))left.append(element('small','correction-reason','Reason: '+correctionReason(c)));
 right.append(element('span','pill',leadAutomationStatus(c)));
 var actionable=own&&c.researchEditable===true;
 var button=element('button','outline',actionable?'Open / Edit Lead':'Open Lead');
 button.type='button';button.setAttribute?.('data-research-open',actionable?'editable':'read-only');button.addEventListener('click',function(){openReview(item,c,actionable);});
 right.append(button);
 if(canQuickHandoff(c,own,inQueue)){
  var send=element('button','outline sbc-handoff-quick','Send for owner review');
  send.type='button';
  send.setAttribute('aria-label','Send '+String(c.businessName||'selected business')+' for owner review');
  send.addEventListener('click',function(){
   window.SBCLornaHandoff.openForLead({id:String(c.id),businessName:String(c.businessName||'Business name not recorded')});
  });
  right.append(send);
 }
 if(inQueue&&actionable&&isException(c)){
  var clear=element('button','outline','Dismiss resolved notice');clear.type='button';
  clear.setAttribute('aria-label','Dismiss corrected notification for '+String(c.businessName||'lead'));
  clear.onclick=async function(){
   if(!window.confirm('Only clear this alert if the business details and original source are already corrected. The CRM lead will NOT be deleted. Continue?'))return;
   clear.disabled=true;clearNote();
   try{
    var result=await api('/api/v9/lead-verification/'+encodeURIComponent(String(c.id))+'/resolve-notice',{method:'POST',body:JSON.stringify({reason:'Lead already corrected and verified by researcher'})});
    if(result?.ok!==true||result.resolved!==true||result.deleted!==false)throw Error('The CRM did not confirm a safe notice resolution.');
    note('Resolved alert cleared. Your original CRM lead and history are preserved.');
    await Promise.allSettled([loadLeads(),loadProgress()]);
   }catch(e){note('This alert cannot be cleared yet: '+errorMessage(e)+'. Verify the lead source and contact information.',true);}
   finally{clear.disabled=false;}
  };
  right.append(clear);
 }
 item.append(left,right);return item;
}
function businessMapsLookup(lead){
 var box=element('div','research-review'),label=element('label',null,'Business name or location to find on Google Maps'),input=element('input');
 input.type='search';input.maxLength=700;input.value=[lead?.businessName,lead?.address||lead?.city,lead?.zip].filter(Boolean).join(' ').slice(0,700);
 label.append(input);var link=element('a','outline','Open Google Maps ↗');link.target='_blank';link.rel='noopener noreferrer';
 function update(){var q=input.value.trim();if(q)link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);else link.removeAttribute('href');}
 input.addEventListener('input',update);update();box.append(label,link,element('p','muted','Open the matching listing, confirm the business and location, and enter its public contact details below. Map search results are not automatic verification.'));return box;
}
function openReview(item,lead,editable){
 if(!canCloseResearchEditor())return;
 closeResearchEditor();
 var form=element('div','research-review');
 researchEditor={form:form,dirty:false,saving:false,id:String(lead.id)};
 form.append(element('h3',null,lead.businessName||'Lead details'));
 form.append(businessMapsLookup(lead));
 form.append(element('p','muted','Automation: '+leadAutomationStatus(lead)+(lead.leadAssistCheckedAt?' · Last check '+new Date(lead.leadAssistCheckedAt).toLocaleString():'')));
 form.append(element('p','muted','SBC handles verification. Edit your authorized research fields using documented sources; handed-off records remain view-only.'));
 var otherPhone=splitSecondaryPhoneNotes(lead.notes);
 if(!editable){
  form.append(element('p',null,'Research source: '+String(lead.researchSource||lead.source||'Not recorded')));
   form.append(element('p',null,'Contact / decision maker: '+String(lead.contactName||'Not recorded')));
   form.append(element('p',null,'Email: '+String(lead.email||'Not recorded')));
  form.append(element('p',null,'Primary phone: '+String(lead.phone||'Not recorded')));
  form.append(element('p',null,'Secondary phone: '+(otherPhone.phone||'Not recorded')+(otherPhone.source?' · Source: '+otherPhone.source:'')));
  form.append(element('p',null,'Category: '+String(lead.industry||'Not recorded')));
   form.append(element('p',null,'Business address: '+String(lead.address||'Not recorded')));
  form.append(element('p',null,'Website: '+String(lead.website||'Not recorded — requires checking')));
   var intelligence=lead.leadIntelligence||{},brief=intelligence.researchBrief||lead.researchBrief||{};
   var gbp=String(lead.googleBusinessUrl||brief.googleBusinessUrl||'').trim();
   var p=element('p',null,'Google Business Profile: ');
   try{var url=new URL(gbp);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password){var a=element('a',null,gbp);a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';p.append(a);}else p.append(element('span',null,'Not recorded'));}
   catch(_){p.append(element('span',null,'Not recorded'));}
   form.append(p);
  form.append(element('p',null,'Original CRM research notes: '+String(lead.notes||'Not recorded')));
  form.append(element('p','muted','Full structured research from newly submitted leads is saved with the CRM record and available in the assigned caller view.')); 
  var close=element('button','outline','Close');close.type='button';close.onclick=function(){closeResearchEditor();drawLeads();};form.append(close);item.append(form);return;
 }
 var fields=element('div','fields');
 var editableFields=[
  ['Business name','businessName'],['Contact person','contactName'],
  ['Phone','phone'],['Secondary phone','secondaryPhone'],['Secondary phone source','secondaryPhoneSource'],['Email','email'],['Website','website'],
  ['Industry','industry'],['City','city'],['Business address','address'],['ZIP / postal code','zip'],['Research source','verificationSource']
 ];
 editableFields.forEach(function(pair){
  var label=element('label',null,pair[0]),input=element('input');input.name=pair[1];
  input.value=String(pair[1]==='secondaryPhone'?otherPhone.phone:pair[1]==='secondaryPhoneSource'?otherPhone.source:lead[pair[1]]||lead.researchSource&&pair[1]==='verificationSource'&&lead.researchSource||'');
  input.maxLength=({businessName:255,contactName:255,phone:80,email:255,industry:120,city:150,zip:30,verificationSource:1000}[pair[1]]||500);label.append(input);fields.append(label);
 });
 var notes=element('label','wide','Research notes'),textarea=element('textarea');
 textarea.name='notes';textarea.maxLength=3000;textarea.rows=3;textarea.value=otherPhone.notes;notes.append(textarea);fields.append(notes);
 var submitForm=element('form','research-correction'),actions=element('div','form-actions');
 var submit=element('button','primary','Save lead and recheck'),next=element('button','outline','Save & open next'),cancel=element('button','outline','Cancel');
 submit.type=next.type='submit';cancel.type='button';cancel.onclick=function(){if(canCloseResearchEditor()){closeResearchEditor();drawLeads();}};
 actions.append(submit,next,cancel);
 submitForm.addEventListener('input',function(){if(researchEditor?.form===form)researchEditor.dirty=true;});submitForm.append(fields,actions);form.append(submitForm);
 submitForm.onsubmit=async function(event){
  event.preventDefault();if(researchEditor?.form!==form||researchEditor.saving)return;
  var nextId=event.submitter===next?nextResearchLead(item):null;
  if(typeof lead.researchRevision!=='string'||!(/^[a-f0-9]{64}$/).test(lead.researchRevision)){note('The server did not provide an editing revision. Reload the current release before saving.',true);return;}
  var fd=new FormData(submitForm),data={researchRevision:lead.researchRevision};
  var locked=Array.from(submitForm.querySelectorAll('input,textarea,select')).filter(function(el){return !el.disabled;});
  locked.forEach(function(el){el.disabled=true;});
  researchEditor.saving=true;submit.disabled=next.disabled=cancel.disabled=true;clearNote();
  editableFields.forEach(function(pair){data[pair[1]]=String(fd.get(pair[1])||'').trim();});
  try{
   data.notes=composeSecondaryPhoneNotes(String(fd.get('notes')||'').trim(),data.secondaryPhone,data.secondaryPhoneSource,data.phone,3000);
   delete data.secondaryPhone;delete data.secondaryPhoneSource;
   var receipt=await api('/api/v9/lead-verification/'+encodeURIComponent(String(lead.id)),{method:'POST',body:JSON.stringify(data)});
   if(receipt.ok!==true||String(receipt.id)!==String(lead.id)||receipt.persistence?.verified!==true)throw Error('SBC did not confirm durable CRM persistence. Keep your work for reconciliation.');
   closeResearchEditor();await Promise.allSettled([loadLeads(),loadProgress()]);
   note('Lead saved and verified in CRM. SBC Lead Assist will automatically recheck the record.');
   if(nextId&&!leadsLoadFailed&&!progressLoadFailed){
    var list=active==='queue'?$('queue-list'):$('mine-list');
    var row=Array.from(list.querySelectorAll('[data-research-id]')).find(function(r){return r.getAttribute('data-research-id')===nextId;});
    row?.querySelector('button[data-research-open="editable"]')?.click();
   }
  }catch(e){if(e.status===401||e.status===403){closeResearchEditor();leads=null;submittedIds=null;empty($('queue-list'),'Research access unavailable.');empty($('mine-list'),'Research access unavailable.');}note('Correction could not be saved: '+errorMessage(e),true);}
  finally{locked.forEach(function(el){el.disabled=false;});if(researchEditor?.form===form)researchEditor.saving=false;submit.disabled=next.disabled=cancel.disabled=false;}
 };
 item.append(form);
}
function drawLeads(){
 if(researchEditorProtected())return;
 if(!leads)return;
 var q=$('queue-list'),m=$('mine-list'),filter=String($('search').value||'').trim().toLowerCase();
 if(!submittedIds){
  empty(q,'Loading your own SBC submissions and exception queue…');
  empty(m,'Loading your submission history…');
  ['metric-queue','metric-unverified','metric-mine'].forEach(function(id){txt(id,'—');});
  txt('sbc-address-missing-count','Address research count loading from your submitted CRM leads…');
  updatePriorityIndicator();
  return;
 }
 var own=leads.filter(function(c){return submittedIds.has(String(c.id))&&researchDisplayable(c);});
 var attention=own.filter(function(c){return c.researchEditable===true&&isException(c);});
 var missingAddress=own.filter(function(c){return !String(c.address||'').trim();}).length;
 txt('sbc-address-missing-count',missingAddress+' of your '+own.length+' visible submitted leads have no recorded address. Research when available; do not invent one.');
 var chosen=attention.filter(function(c){return [c.id,c.businessName,c.phone,secondaryPhoneLabel(c),c.email,c.city,c.address,c.industry].join(' ').toLowerCase().includes(filter);});
 var mineFilter=String($('mine-search').value||'').trim().toLowerCase();
 var matching=own.filter(function(c){return [c.id,c.businessName,c.contactName,c.phone,secondaryPhoneLabel(c),c.email,c.city,c.address,c.industry,leadAutomationStatus(c)].join(' ').toLowerCase().includes(mineFilter);});
 q.replaceChildren();m.replaceChildren();
 if(!chosen.length)empty(q,filter?'No matching exceptions from your submissions.':'No records currently need your corrections. SBC automatically checks submitted leads.');
 else chosen.forEach(function(c){q.append(displayLead(c,true));});
 if(!matching.length)empty(m,mineFilter?'No submitted leads match this search.':'No submitted leads currently visible in your active research CRM. Historical totals appear on your dashboard.');
 else matching.slice(0,mineVisibleCount).forEach(function(c){m.append(displayLead(c,false));});
 txt('mine-visible-count','Showing '+Math.min(matching.length,mineVisibleCount)+' of '+matching.length+' matching submitted leads ('+own.length+' total visible)');
 $('mine-more').hidden=matching.length<=mineVisibleCount;
 txt('metric-queue',attention.length);
 txt('metric-unverified',own.filter(function(c){return ['QUEUED','PROCESSING','NOT_CHECKED'].includes(String(c.leadAssistStatus||'NOT_CHECKED'))&&!isException(c);}).length);
 txt('metric-mine',own.length);
 updatePriorityIndicator();
}
async function loadLeads(){
 var notice=$('queue-error');notice.hidden=true;
 try{
  var response=await api('/api/v9/lead-verification');
  if(!Array.isArray(response.leads))throw Error('CRM returned no valid research queue.');
  leads=response.leads;loadedAt=new Date();leadsLoadFailed=false;drawLeads();
  txt('sync-label','CRM synced '+loadedAt.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
 }catch(e){
  leadsLoadFailed=true;
  if(e.status===401||e.status===403){closeResearchEditor();leads=null;submittedIds=null;}
  notice.hidden=false;notice.textContent='Research queue unavailable: '+errorMessage(e);
  txt('sync-label',leads?'CRM data may be stale':'CRM unavailable');
  if(!leads){txt('metric-queue','—');txt('metric-unverified','—');txt('metric-mine','—');empty($('queue-list'),'Unable to load your queue. No zero counts are being assumed.');empty($('mine-list'),'Unable to load your submissions.');}
  updatePriorityIndicator();
  throw e;
 }
}
async function loadProgress(){
 try{
  var result=await api('/api/workforce/research-progress');
  if(!result.ok||result.source!=='research-intake-audit'||!Number.isInteger(result.todayCount)||result.todayCount<0)
   throw Error('SBC research progress endpoint is outdated or returned invalid counts. Update the verified server release.');
  if(!Array.isArray(result.submittedLeadIds))throw Error('SBC did not return auditable submission IDs.');
  submittedIds=new Set(result.submittedLeadIds.map(String));progressLoadFailed=false;
  dailyAccepted=result.todayCount;
  autoVerifiedToday=Number.isInteger(result.autoVerifiedTodayCount)?result.autoVerifiedTodayCount:null;
  needsReviewToday=Number.isInteger(result.needsReviewTodayCount)?result.needsReviewTodayCount:null;
  pendingAutoToday=Number.isInteger(result.pendingAutoTodayCount)?result.pendingAutoTodayCount:null;
  if(leads)drawLeads();
  renderDailyPlan();
  txt('goal-current',dailyAccepted);
  txt('goal-seven',Number.isInteger(result.last7Count)?result.last7Count:'—');
  txt('goal-all',Number.isInteger(result.rawSavedAllTimeCount)?result.rawSavedAllTimeCount:'—');
  txt('goal-verified',autoVerifiedToday===null?'—':autoVerifiedToday);
  txt('goal-existing',needsReviewToday===null?'—':needsReviewToday);
  txt('goal-date',result.date+' · Eastern business day');
  txt('goal-status',(dailyAccepted>=20?'Stretch research target achieved!':dailyAccepted>=16?'Daily research target achieved — '+(20-dailyAccepted)+' to reach stretch.':(16-dailyAccepted)+' complete research submissions remain toward your target.')+
   (pendingAutoToday!==null?' · '+pendingAutoToday+' automatic checks pending':''));
  $('goal-fill').style.width=Math.min(100,Math.max(0,dailyAccepted/20*100))+'%';
  $('goal-track').setAttribute('aria-valuenow',String(Math.min(20,dailyAccepted)));
  $('goal-track').setAttribute('aria-valuetext',String(dailyAccepted)+' unique research-complete submissions out of 20 stretch target');
 }catch(e){
  ['goal-current','goal-seven','goal-all','goal-verified','goal-existing'].forEach(function(id){txt(id,'—');});
  dailyAccepted=null;autoVerifiedToday=null;needsReviewToday=null;pendingAutoToday=null;
  if(e.status===401||e.status===403){closeResearchEditor();leads=null;empty($('queue-list'),'Research access unavailable.');empty($('mine-list'),'Research access unavailable.');}
  submittedIds=null;progressLoadFailed=true;drawLeads();renderDailyPlan();updatePriorityIndicator();
  txt('goal-status','Could not load research totals: '+errorMessage(e));
  $('goal-fill').style.width='0%';$('goal-track').removeAttribute('aria-valuenow');$('goal-track').setAttribute('aria-valuetext','SBC research totals unavailable');
 }
}


/* Display-only role scheduling. The MySQL time clock remains authoritative. */
function shiftStorage(){
 try{return window.localStorage;}catch(_){return null;}
}
function shiftAnchorKey(){
 var plan=window.SBCRoleShiftPlan;
 if(!plan||!user)return '';
 return 'sbc-clock-verified-shift-v1:'+plan.key(user,user.role,plan.easternDay(new Date()));
}
function rememberVerifiedClockIn(){
 var key=shiftAnchorKey(),value=clock?.open?.clockIn,storage=shiftStorage();
 if(!key||!value||!storage)return;
 var t=new Date(value);
 if(!Number.isFinite(t.valueOf()))return;
 try{
  var old=storage.getItem(key),oldTime=old&&new Date(old);
  // Preserve the earliest verified clock-in for this calendar day after breaks.
  if(!old||!Number.isFinite(oldTime.valueOf())||t<oldTime)storage.setItem(key,t.toISOString());
 }catch(_){}
}
function verifiedShiftAnchor(){
 var current=clock?.open?.clockIn,storage=shiftStorage(),key=shiftAnchorKey();
 try{
  var old=storage&&key?storage.getItem(key):null;
  var time=old&&Number.isFinite(new Date(old).valueOf())?new Date(old):null;
  var live=current&&Number.isFinite(new Date(current).valueOf())?new Date(current):null;
  return time&&live?(time<live?time:live):time||live||null;
 }catch(_){return current&&Number.isFinite(new Date(current).valueOf())?new Date(current):null;}
}
function renderShiftPlan(){
 var engine=window.SBCRoleShiftPlan,host=$('shift-task-list');
 if(!engine||!host||!user)return;
 var role=engine.kind(user.role),date=engine.easternDay(new Date()),anchor=verifiedShiftAnchor(),plan=engine.schedule(role,anchor),stored=new Set(engine.read(shiftStorage(),user,role,date));
 var done=plan.items.filter(function(task){return stored.has(task.id);}).length;
 txt('shift-progress',done+' of '+plan.items.length);
 var bar=$('shift-progress-track'),fill=$('shift-progress-fill'),percent=Math.round(done/plan.items.length*100);
 if(bar)bar.setAttribute('aria-valuenow',String(percent));
 if(fill)fill.style.width=percent+'%';
 var displayTime=function(timestamp){
  return new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit',hour12:true}).format(new Date(timestamp))+' ET';
 };
 txt('shift-clock-label',anchor?'Scheduled from verified clock-in: '+displayTime(anchor)+'. Shift plan: '+plan.totalMinutes+' minutes.':'Clock in to activate timed tasks. Preview: '+plan.totalMinutes+' minutes · 4-hour shift.');
 host.replaceChildren();
 plan.items.forEach(function(task,i){
  var row=element('div','shift-task'+(task.status==='current'?' active':'')+(stored.has(task.id)?' done':''));
  var checkbox=element('input');checkbox.type='checkbox';checkbox.checked=stored.has(task.id);checkbox.setAttribute('aria-label','Mark '+task.title+' complete');
  var body=element('div'),name=element('div','shift-task-title',(i+1)+'. '+task.title);
  var range=task.startAt?displayTime(task.startAt)+' – '+displayTime(task.endAt):'Minute '+task.startOffset+' – '+task.endOffset+' from clock-in';
  var status=stored.has(task.id)?'Complete':task.status==='current'?'Current block':task.status==='elapsed'?'Time block elapsed':task.status==='upcoming'?'Upcoming':'Pending clock-in';
  body.append(name,element('div','shift-task-meta',range+' · '+task.minutes+' min'),element('div','shift-task-detail',task.detail),element('div','shift-task-status',status));
  var open=element('button','outline','Open workspace');open.type='button';open.onclick=function(){setTab(task.tab);};
  checkbox.onchange=function(){
   var ok=engine.write(shiftStorage(),user,role,date,task.id,checkbox.checked);
   if(!ok){checkbox.checked=!checkbox.checked;note('This browser cannot store task completion. Your CRM was not changed.',true);return;}
   renderShiftPlan();
  };
  row.append(checkbox,body,open);host.append(row);
 });
 var next=plan.items.find(function(task){return !stored.has(task.id)&&(task.status==='current'||task.status==='upcoming');})||
  plan.items.find(function(task){return !stored.has(task.id);});
 var home=$('shift-home');
 if(home){
  home.hidden=false;
  txt('shift-home-title',done===plan.items.length?'All shift checklist items marked complete':next?'Shift task: '+next.title:'Shift plan');
  txt('shift-home-detail',anchor?(done+' of '+plan.items.length+' checked · '+(next?'Next: '+next.minutes+' min · '+next.detail:'Review your clock status before ending the shift.')):
    'Clock in to start the schedule. '+done+' of '+plan.items.length+' checked today.');
 }
}

function easternDay(){
 var d=new Date(),zone='America/New_York';
 return {day:new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'long'}).format(d),
  date:new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric',year:'numeric'}).format(d),
  key:new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d)};
}
function trainedToday(){
 if(!train||!Array.isArray(train.progress))return null;
 var date=easternDay().key,fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
 return train.progress.filter(function(p){
  if(!['completed','passed'].includes(p.status)||!p.completedAt)return false;
  var when=new Date(p.completedAt);
  return !Number.isNaN(when.valueOf())&&fmt.format(when)===date;
 }).length;
}

var phoneResearchDrafts=new Map();
function phoneEvidenceForm(task,onSubmit){
 var form=element('form','daily-task-body'),draft=phoneResearchDrafts.get(String(task.id))||task.researchDraft?.fields||{},lead=task.researchLead||{},draftVersion=task.researchDraft?.version||0;
 form.append(element('strong',null,'Research result · owner review'),element('p','muted','Match the business and location. Submit your evidence, not a new lead. This does not change the CRM phone or authorize calling.'));
 form.append(businessMapsLookup({businessName:lead.businessName||String(task.title||'').replace(/^Verify business phone\s*·\s*/,''),city:lead.city,address:lead.address,zip:lead.zip}));
 function field(label,tag,type,key){
  var wrap=element('label',null,label),input=element(tag);
  if(type)input.type=type;input.name=key;wrap.append(input);form.append(wrap);return input;
 }
 var business=field('Business name','input','text','businessName');business.maxLength=250;business.value=draft.businessName??lead.businessName??String(task.title||'').replace(/^Verify business phone\s*·\s*/,'');
 var address=field('Street address','input','text','address');address.maxLength=500;address.value=draft.address??lead.address??'';
 var city=field('City / state','input','text','city');city.maxLength=150;city.value=draft.city??lead.city??'';
 var zip=field('ZIP / postal code','input','text','zip');zip.maxLength=30;zip.value=draft.zip??lead.zip??'';
 var website=field('Business website','input','url','website');website.maxLength=500;website.value=draft.website??lead.website??'';
 var outcome=field('Research outcome','select',null,'outcome');
 for(var pair of [['','Choose result'],['FOUND','Public phone found'],['NOT_FOUND','No reliable phone found'],['CONFLICT','Conflicting information']]){
  var opt=element('option',null,pair[1]);opt.value=pair[0];outcome.append(opt);
 }
 outcome.required=true;outcome.value=draft.outcome||'';
 var phone=field('Public business phone','input','tel','phone');phone.maxLength=40;phone.value=draft.phone||'';phone.placeholder='+1 305 555 0123';
 var source=field('Original public source URL','input','url','sourceUrl');source.required=true;source.maxLength=1000;source.value=draft.sourceUrl||'';source.placeholder='https://business-website.com/contact';
 var date=field('Date checked (Eastern time)','input','date','checkedDate');date.required=true;date.max=easternDay().key;date.value=draft.checkedDate||date.max;
 var notes=field('Evidence notes / business and location match','textarea',null,'notes');notes.required=true;notes.maxLength=1000;notes.rows=3;notes.value=draft.notes||'';
 var submit=element('button','outline','Submit research for owner review'),saveDraft=element('button','outline','Save draft & resume later'),draftStatus=element('p','muted',task.researchDraft?.savedAt?'Saved draft recovered · '+new Date(task.researchDraft.savedAt).toLocaleString():'Save a draft before leaving to recover this work after signing in again.');submit.type='submit';saveDraft.type='button';draftStatus.setAttribute('role','status');form.append(saveDraft,submit,draftStatus);
 function data(){return {outcome:outcome.value,phone:outcome.value==='FOUND'?phone.value.trim():'',sourceUrl:source.value.trim(),checkedDate:date.value,notes:notes.value.trim(),businessName:business.value.trim(),address:address.value.trim(),city:city.value.trim(),zip:zip.value.trim(),website:website.value.trim()};}
 function sync(){phone.disabled=outcome.value!=='FOUND';phone.required=outcome.value==='FOUND';}
 function draftData(){return {...data(),phone:phone.value.trim()};}
 function remember(){sync();phoneResearchDrafts.set(String(task.id),draftData());draftStatus.textContent='Unsaved changes · Save draft to resume after sign-in.';}
 form.addEventListener('input',remember);form.addEventListener('change',remember);sync();
 saveDraft.onclick=async function(){if(assignedTaskMutation||saveDraft.disabled)return;var fields=draftData(),locked=Array.from(form.querySelectorAll('input,textarea,select')).filter(el=>!el.disabled);assignedTaskMutation=true;saveDraft.disabled=submit.disabled=true;locked.forEach(el=>el.disabled=true);draftStatus.textContent='Saving draft to SBC…';try{var receipt=await api('/api/workforce/assigned-tasks/'+encodeURIComponent(task.id)+'/draft',{method:'POST',body:JSON.stringify({version:draftVersion,fields})});if(receipt.ok!==true||receipt.draft?.version!==draftVersion+1||!Object.keys(fields).every(k=>receipt.draft.fields?.[k]===fields[k]))throw Error('Draft receipt not confirmed.');draftVersion=receipt.draft.version;phoneResearchDrafts.delete(String(task.id));draftStatus.textContent='Draft saved to SBC. You may sign out and resume later.';}catch(e){phoneResearchDrafts.set(String(task.id),fields);draftStatus.textContent='Draft not confirmed: '+errorMessage(e);}finally{assignedTaskMutation=false;saveDraft.disabled=submit.disabled=false;locked.forEach(el=>el.disabled=false);sync();}};
 form.addEventListener('submit',async function(e){e.preventDefault();if(submit.disabled||assignedTaskMutation)return;remember();var evidence=data(),locked=Array.from(form.querySelectorAll('input,textarea,select')).filter(function(el){return !el.disabled;});locked.forEach(function(el){el.disabled=true;});submit.disabled=true;try{await onSubmit(evidence);}finally{locked.forEach(function(el){el.disabled=false;});sync();submit.disabled=false;}});
 return form;
}
var assignedTaskSequence=0,assignedTaskMutation=false,assignedTaskQuery='',assignedTaskPage=1;
function shouldRefreshAssignedTasks(state){
 return state.visible===true&&state.tab==='today'&&state.signedIn===true&&!state.busy&&!state.importRunning&&!state.refreshing&&!state.focused;
}
async function loadAssignedTasks(){
 var list=$('assigned-task-list'),status=$('assigned-task-status'),button=$('assigned-task-refresh');
 if(!list||!status||!button||!user||assignedTaskMutation)return;
 var seq=++assignedTaskSequence;
 button.disabled=true;list.replaceChildren();status.textContent='Loading assigned work…';txt('market-assignment-preview','Checking owner-approved assignments…');
 try{
  var result=await api('/api/workforce/assigned-tasks'+(assignedTaskQuery||assignedTaskPage>1?'?q='+encodeURIComponent(assignedTaskQuery)+'&page='+assignedTaskPage:''));
  if(seq!==assignedTaskSequence)return;
  if(result.ok!==true||!Array.isArray(result.tasks)||!Number.isSafeInteger(result.total)||result.total<result.tasks.length)throw Error('Unconfirmed assignment response.');
  assignedTaskPage=result.page||1;
  var prev=$('assigned-task-prev'),next=$('assigned-task-next');
  if(prev)prev.disabled=assignedTaskPage<=1;
  if(next)next.disabled=assignedTaskPage>=(result.pages||1);
  status.textContent=result.total?('Page '+assignedTaskPage+' of '+(result.pages||1)+' · '+result.tasks.length+' of '+result.total+' matching open assignments.'+(result.readOnly?' Read-only workspace.':'')):(assignedTaskQuery?'No matching open assignments. Check the exact CRM ID or company name, or clear search.':'No open owner-assigned tasks.');
  var assignmentCount=result.assignmentTotal??result.total;
  txt('market-assignment-preview',assignmentCount?('Owner-approved work: '+assignmentCount+' open assignment(s). '+(result.tasks[0]?.title||'Open My Tasks to review the approved instructions.')):'No open owner-approved assignments. Follow the suggested research plan.');
  result.tasks.forEach(function(task){
   var row=element('div','daily-task-row'),body=element('div','daily-task-body'),due=new Date(task.dueAt);
   body.append(element('strong',null,task.title||'Assigned task'),element('p',null,[task.type,task.priority,task.status].filter(Boolean).join(' · ')));
   body.append(element('small',null,Number.isFinite(due.getTime())?'Due '+due.toLocaleString():'Due date unavailable'));
   if(task.researchLead?.id){body.append(element('small',null,'CRM ID: '+task.researchLead.id+' · Current CRM phone: '+(task.researchLead.phone||'Not recorded')));}
   if(task.notes){var notes=element('p',null,task.notes);notes.style.whiteSpace='pre-wrap';notes.style.overflowWrap='anywhere';body.append(notes);}
   if(!result.readOnly&&['open','pending','in progress','blocked','overdue'].includes(String(task.status||'Open').toLowerCase())){
    var actions=element('div','daily-task-body'),inProgress=String(task.status).toLowerCase()==='in progress';
    var start=element('button','outline','Start work'),done=element('button','outline','Report completed');
    start.type=done.type='button';start.hidden=inProgress;
    var phoneTask=task.phoneResearchHandoff===true;done.hidden=phoneTask;
    async function updateTask(nextStatus,researchEvidence){
     if(!user||assignedTaskMutation||seq!==assignedTaskSequence||start.disabled||done.disabled)return;
     if(nextStatus==='Completed'&&!window.confirm(phoneTask?'Submit this research evidence for owner review? The CRM phone and contact permissions will not change.':'Report this assigned work as completed? This does not verify leads or change your research submission count.'))return;
     assignedTaskMutation=true;start.disabled=done.disabled=button.disabled=true;status.textContent='Saving assignment status…';
     var confirmed=false;
     try{
      var receipt=await api('/api/workforce/assigned-tasks/'+encodeURIComponent(task.id)+'/status',{method:'POST',body:JSON.stringify(researchEvidence?{status:nextStatus,researchEvidence:researchEvidence}:{status:nextStatus})});
      if(receipt.ok!==true||receipt.task?.id!==task.id||receipt.task?.status!==nextStatus)throw Error('Unconfirmed assignment status.');
      if(seq!==assignedTaskSequence)return;
      if(researchEvidence)phoneResearchDrafts.delete(String(task.id));
      confirmed=true;
     }catch(e){if(seq===assignedTaskSequence){status.textContent='Status not confirmed. Refresh or retry the same action. '+errorMessage(e);start.disabled=done.disabled=button.disabled=false;}}
     finally{assignedTaskMutation=false;}
     if(confirmed)await loadAssignedTasks();
    }
    start.onclick=function(){void updateTask('In Progress');};done.onclick=function(){void updateTask('Completed');};
    actions.append(start,done);if(phoneTask&&inProgress)actions.append(phoneEvidenceForm(task,function(evidence){return updateTask('Completed',evidence);}));
    row.append(body,actions);
   }else row.append(body);
   list.append(row);
  });
 }catch(e){if(seq===assignedTaskSequence){list.replaceChildren();status.textContent='Assignments unavailable. Refresh to retry; absence of assignments cannot be confirmed.';txt('market-assignment-preview','Owner-approved assignments unavailable. Refresh before relying on this status.');}}
 finally{if(seq===assignedTaskSequence)button.disabled=false;}
}

function renderDailyPlan(){
 var list=$('daily-task-list');if(!list)return;
 var et=easternDay(),themes={Monday:'barbers and beauty businesses',Tuesday:'restaurants and cafés',Wednesday:'auto services and repair shops',Thursday:'local retail stores',Friday:'professional and home services',Saturday:'quality checks and existing lead cleanup',Sunday:'prepare next week’s research queue'},
  focus=themes[et.day]||'local small businesses';
 txt('daily-focus-title',et.day==='Sunday'?'Prepare next week’s research queue':et.day==='Saturday'?'Review lead quality and existing research':'Research new '+focus);
 txt('daily-overview',et.day+' · '+et.date+' ET · Find prospects, document sources, submit, and let SBC verify.');
 txt('daily-plan-date',et.day+', '+et.date+' · Suggested research focus: '+focus+'. Priorities follow the Eastern business day.');
 var training=trainedToday();
 var items=[
  {number:'01',label:'Find new business prospects',detail:(et.day==='Sunday'?'Prepare next week’s research queue':et.day==='Saturday'?'Review lead quality and existing research':'Research '+focus)+'. Collect real business names and usable public contact details. Verify the source of what you enter, not a second approval status.',tab:'add',action:'Submit researched lead',stat:dailyAccepted===null?'CRM total unavailable':dailyAccepted+' research-complete leads submitted today'},
  {number:'02',label:'Add complete researched lists',detail:'Use CSV or paste to add multiple businesses when you have reliable contact details and a source for each. A raw list of names alone does not count toward the research goal.',tab:'import',action:'Open CSV & list import',stat:'Preview, reject duplicates, and confirm each CRM save'},
  {number:'03',label:'Handle only automatic-verification exceptions',detail:'SBC Lead Assist automatically checks submitted leads. Only correct your own records when SBC specifically flags missing or conflicting information. Do not review all existing CRM leads.',tab:'queue',action:'View my exceptions',stat:needsReviewToday===null?'SBC checks loading…':needsReviewToday+' of today’s research submissions need follow-up'},
  {number:'04',label:'Finish a short Academy lesson',detail:'Use a short training block to improve research accuracy. Open and read the actual lesson before saving progress; do not treat training as extra lead quota.',tab:'training',action:'Open training reader',stat:training===null?'Training progress unavailable':training+' Academy lesson'+(training===1?'':'s')+' completed today'},
  {number:'05',label:'Reach your 16–20 research goal and hand off',detail:'Finish with 16 complete, unique submissions (20 stretch). Review your work, note any unresolved exceptions and sign out. Automatic verification runs independently; its delays do not reduce your submitted-work count.',tab:'mine',action:'My leads & status',stat:dailyAccepted===null?'CRM goal unavailable':dailyAccepted>=16?'Daily research goal reached':(16-dailyAccepted)+' complete submissions remain to the base goal'}
 ];
 list.replaceChildren();
 items.forEach(function(item){
  var row=element('div','daily-task-row'),number=element('div','daily-task-number',item.number),body=element('div','daily-task-body');
  body.append(element('strong',null,item.label),element('p',null,item.detail),element('small',null,item.stat));
  var button=element('button','outline',item.action);button.type='button';button.onclick=function(){setTab(item.tab);};
  row.append(number,body,button);list.append(row);
 });
}

function trainingParagraph(parent,label,value){
 if(!value)return;
 var section=element('section','lesson-part');
 if(label)section.append(element('h4',null,label));
 section.append(element('p',null,value));
 parent.append(section);
}
function lessonContent(parent,mod,courseId,status){
 var reader=window.SBCResearchLessonReader;
 if(!reader||typeof reader.normalize!=='function'){
  empty(parent,'Training lesson reader is unavailable. Refresh the page; completion is disabled until content loads.');return;
 }
 var lesson=reader.normalize(mod);
 if(!lesson.hasReadableContent){
  empty(parent,'This lesson has no readable course material. Contact your SBC manager. Completion is disabled.');return;
 }
 var meta=element('p','muted','Estimated lesson time: '+lesson.minutes+' minutes');
 parent.append(meta);
 trainingParagraph(parent,'Lesson objective',lesson.objective);
 if(lesson.learn.length){
  var sec=element('section','lesson-part'),heading=element('h4',null,'What you need to learn'),ul=element('ul','lesson-bullets');
  lesson.learn.forEach(function(point){ul.append(element('li',null,point));});
  sec.append(heading,ul);parent.append(sec);
 }
 trainingParagraph(parent,'Practice exercise',lesson.practicePrompt);
 trainingParagraph(parent,'Evidence to record',lesson.practiceEvidence);
 trainingParagraph(parent,'Knowledge check',lesson.knowledgePrompt);
 trainingParagraph(parent,'What a good answer demonstrates',lesson.passingRule);
 if(lesson.questions.length){
  var quiz=element('section','lesson-part'),h=element('h4',null,'Assessment preparation'),ol=element('ol','lesson-bullets');
  lesson.questions.forEach(function(q){ol.append(element('li',null,q));});
  quiz.append(h,ol,element('p','muted','These are review prompts, not an automatically graded assessment. Formal certification remains owner-controlled.'));
  parent.append(quiz);
 }
 if(['completed','passed'].includes(String(status||''))){
  parent.append(element('p','training-done','Lesson completed. You can reopen and review it at any time.'));
  return;
 }
 var form=element('form','lesson-complete-form'),reflection=element('textarea');
 reflection.rows=3;reflection.maxLength=1000;reflection.placeholder='Write what you learned and how you would apply it to a real SBC lead.';
 var label=element('label','lesson-reflection',lesson.knowledgePrompt?'Your answer to the knowledge check':'Your lesson notes');
 label.append(reflection);
 var attestation=element('label','lesson-ack'),check=element('input');
 check.type='checkbox';check.setAttribute('aria-label','I have read and practiced this lesson');
 attestation.append(check,element('span',null,'I have read the lesson and completed the practice and knowledge check.'));
 var submit=element('button','primary','Save Completed Lesson');
 submit.type='submit';submit.disabled=true;
 function validate(){submit.disabled=!check.checked||reflection.value.trim().length<12;}
 check.addEventListener('change',validate);reflection.addEventListener('input',validate);
 form.append(label,attestation,element('p','muted','Write a short, specific reflection (at least 12 characters). This records lesson study, not a graded exam or certification.'),submit);
 form.addEventListener('submit',async function(event){
  event.preventDefault();if(submit.disabled)return;
  var answer=reflection.value.trim();
  if(answer.length<12||!check.checked)return;
  submit.disabled=true;
  try{
   var result=await api('/api/training/progress',{method:'POST',
     body:JSON.stringify({courseId:courseId,moduleId:mod.id,status:'completed',evidence:answer,notes:'Study completed in SBC Research Academy'})});
   if(result?.ok===false)throw Error(result.error||'Training service did not confirm the update.');
   note('Lesson completed and saved to your SBC Academy progress.');
   await loadTraining();
   await loadCourse(courseId);
  }catch(e){note('Lesson was not marked complete: '+errorMessage(e),true);validate();}
 });
 parent.append(form);
}
async function loadTraining(){
 var academy=$('academy360EmployeeFrame');
 if(academy){academy.title='Academy 360 · Multimedia lessons inside My Training';return;}
 try{
  var data=await api('/api/training');
  if(!data||data.ok===false||!Array.isArray(data.assigned))throw Error('SBC training catalog returned an unexpected format.');
  train=data;
  var list=$('training-list');list.replaceChildren();
  var assigned=data.assigned.map(function(item){return {course:item.course||item,summary:item.summary||null,assigned:true};});
  var available=Array.isArray(data.available)?data.available.map(function(c){return {course:c,summary:null,assigned:false};}):[];
  var known=new Set(),items=assigned.concat(available).filter(function(item){
   var c=item.course||{};
   if(!c.id||c.status!=='published'||known.has(String(c.id)))return false;
   known.add(String(c.id));return true;
  });
  if(!items.length){empty(list,'No published training is available for your account. Contact your SBC owner or manager; do not mark courses complete without learning material.');renderDailyPlan();return;}
  renderDailyPlan();
  items.forEach(function(item){
   var course=item.course,box=element('div','course-row'),left=element('div'),button=element('button','outline','Open course and lessons');
   left.append(element('strong',null,course.title||'SBC Academy Course'));
   var stats=item.summary;
   left.append(element('small',null,(course.description||'Assigned SBC training')+' · '+(course.modules?.length||stats?.moduleCount||0)+' lessons'+(stats?' · '+stats.percent+'% complete':'')+(item.assigned?' · Assigned':' · Available')));
   button.type='button';button.onclick=function(){loadCourse(course.id);};
   box.append(left,button);list.append(box);
  });
  if(window.SBCWorkforceAcademy)window.SBCWorkforceAcademy.setCatalog(items);
 }catch(e){empty($('training-list'),'Training is unavailable: '+errorMessage(e));train=null;}
}
async function loadCourse(id){
 if(!id){note('Course identifier is missing. Contact your SBC manager.',true);return;}
 var area=$('training-detail');area.hidden=false;empty(area,'Loading course and lesson material…');
 try{
  var data=await api('/api/training/courses/'+encodeURIComponent(id)),course=data.course||{};
  if(!data.ok||!course.id||!Array.isArray(course.modules))throw Error('No readable course was returned by the training system.');
  area.replaceChildren(element('h3',null,course.title||'SBC Academy Course'));
  area.append(element('p','muted',(course.description||'')+' · '+course.modules.length+' lessons. Select Open lesson to read the complete material.'));
  var statuses=new Map((data.summary?.modules||[]).map(function(m){return [String(m.id),m.status];}));
  if(!course.modules.length){area.append(element('p','muted','No lessons have been published in this course.'));return;}
  var modules=course.modules.filter(function(m){return m.status!=='archived'&&m.status!=='draft';}).slice().sort(function(a,b){return Number(a.order||0)-Number(b.order||0);});
  if(!modules.length){area.append(element('p','muted','No active lessons have been published in this course.'));return;}
  modules.forEach(function(mod,index){
   var status=statuses.get(String(mod.id))||'not_started';
   var row=element('div','course-module training-module'),head=element('div','training-module-head'),
       title=element('div'),button=element('button','outline','Open lesson'),
       content=element('div','training-lesson-content');
   content.hidden=true;
   title.append(element('strong',null,(index+1)+'. '+(mod.title||'Lesson')));
   title.append(element('small',null,(mod.minutes||15)+' min · '+String(status).replace(/_/g,' ')));
   button.type='button';button.setAttribute('aria-expanded','false');
   button.onclick=function(){
    var opening=content.hidden;
    if(opening){
     document.querySelectorAll('.training-lesson-content').forEach(function(el){el.hidden=true;});
     document.querySelectorAll('.training-module-head button').forEach(function(el){el.textContent='Open lesson';el.setAttribute('aria-expanded','false');});
     content.replaceChildren();lessonContent(content,mod,course.id,status);
    }
    content.hidden=!opening;button.textContent=opening?'Close lesson':'Open lesson';button.setAttribute('aria-expanded',opening?'true':'false');
   };
   head.append(title,button);row.append(head,content);area.append(row);
  });
  if(window.SBCWorkforceAcademy)window.SBCWorkforceAcademy.setCourse(course,data.summary);
  if(typeof area.scrollIntoView==='function')area.scrollIntoView({block:'start',behavior:'smooth'});
 }catch(e){empty(area,'Course could not be opened: '+errorMessage(e));note('This course did not load; progress has not been changed.',true);}
}
async function loadClock(){
 try{
  clock=await api('/api/v9/time/status');
  txt('clock-summary',clock.open?'Clocked in since '+new Date(clock.open.clockIn).toLocaleString():'You are currently clocked out.');
  $('clock-in').disabled=!!clock.open;$('clock-out').disabled=!clock.open;
  rememberVerifiedClockIn();renderShiftPlan();
 }catch(e){txt('clock-summary','Time clock unavailable: '+errorMessage(e));}
}
async function doClock(action){
 $('clock-in').disabled=true;$('clock-out').disabled=true;
 try{
  await api('/api/v9/time/clock',{method:'POST',body:JSON.stringify({action:action,mode:'training'})});
  await loadClock();
  if(action==='in'){
   await Promise.allSettled([loadLeads(),loadProgress()]);
   prioritizeAttention(false);
   if(active!=='queue')setTab('today');
  }
  renderShiftPlan();
  note(action==='in'?(active==='queue'?'Clocked in. Your corrections are your first priority.':'Clocked in successfully.'):'Clocked out successfully.');
 }catch(e){note('Time clock update failed: '+errorMessage(e),true);await loadClock();}
}
async function submitLead(event){
 event.preventDefault();if(busy)return;
 var form=event.target,fd=new FormData(form),data={source:'Lead Research'};
 ['businessName','contactName','phone','email','website','industry','address','notes','verificationSource'].forEach(function(key){data[key]=String(fd.get(key)||'').trim();});
 // The optional full research brief is stored in the existing SQL-backed
 // leadIntelligence JSON. Its fields are researcher notes, not AI verification.
 if(window.SBCResearchBriefV1){
  var audit=window.SBCResearchBriefV1.score(form);
  var brief=window.SBCResearchBriefV1.collect(form);
  data.leadIntelligence={researchBrief:brief};
  if(!data.verificationSource&&brief.researchEvidenceUrl)
   data.verificationSource=brief.researchEvidenceUrl.slice(0,300);
  if(!data.businessName&&!data.contactName&&brief.originalBrief)
   note('Enter the business name from the original brief before submitting.',true);
  if(audit.needed.length)window.SBCResearchBriefV1.render(form);
 }

 try{data.notes=composeSecondaryPhoneNotes(data.notes,fd.get('secondaryPhone'),fd.get('secondaryPhoneSource'),data.phone,2000);}
 catch(e){note('Lead not submitted: '+errorMessage(e),true);return;}
 if(!data.businessName&&!data.phone&&!data.email){note('Enter a business name, phone or email.',true);return;}
 busy=true;$('save-lead').disabled=true;clearNote();
 try{
  var saved=await api('/api/workforce/leads',{method:'POST',body:JSON.stringify(data)});
  if(!saved.id||!saved.persistence||saved.persistence.verified!==true)throw Error('The backend did not provide verified CRM persistence evidence.');
  form.reset();setTab('home');note((saved.researchComplete?'Research-complete lead saved; it counts toward your daily research target.':'Lead saved. Add a real contact method and research source to qualify for the research target.')+(data.address?' Address included for Account 360.':' Address not recorded; research it later if a public source is available.')+' SBC Lead Assist will perform verification automatically. Reference: '+saved.id);
  await Promise.allSettled([loadLeads(),loadProgress()]);
 }catch(e){note('Lead not submitted: '+errorMessage(e),true);}
 finally{busy=false;$('save-lead').disabled=false;}
}
async function refresh(){
 $('refresh').disabled=true;
 try{await Promise.allSettled([loadLeads(),loadProgress(),loadTraining(),loadClock(),loadAssignedTasks()]);}
 finally{$('refresh').disabled=false;}
}

function importStatus(message){txt('import-run-status',message);}
function rowResult(row){
 if(row.status==='invalid')return row.errors.join(' · ');
 if(row.status==='saved')return 'Saved · '+row.reference;
 if(row.status==='duplicate')return 'Already in CRM — skipped';
 if(row.status==='error')return 'Not confirmed: '+row.message;
 if(row.status==='pending')return 'Not attempted';
 if(row.warnings.length)return 'Ready · '+row.warnings.join(' · ');
 return 'Ready to import';
}
function importRowElement(row){
 var div=element('div','import-row '+(row.status==='saved'?'saved':row.status==='error'||row.status==='invalid'?'failed':''));
 div.id='import-row-'+row.index;
 var index=element('span',null,String(row.rowNumber));
 var name=element('strong',null,row.record.businessName||'Missing business name');
 var detail=element('small',null,[row.record.contactName,row.record.phone,row.record.email,row.record.website,row.record.address?'Address: '+row.record.address:'Address not recorded'].filter(Boolean).join(' · ')||'No verified contact details supplied');
 var result=element('span','result',rowResult(row));
 var missing=[!row.record.contactName?'contact person missing':null,!row.record.phone?'phone missing for calls':null,
  (!row.record.website&&row.record.websitePresence!=='not_found')?'website not checked':null,!row.record.googleBusinessUrl?(row.record.combinedListing?'Direct Google profile not confirmed (listing research retained)':'Google profile link missing'):null,
  !row.record.googleListingAddress?'Google-listed street address not verified':null,
  !row.record.streetAddressEvidenceUrl?'Street address source not documented':null,
  !row.record.googleAddressEvidenceUrl?'Google address source not documented':null,
  !row.record.source&&!row.record.verificationSource?'research source missing':null].filter(Boolean);
 var quality=element('small','muted','Research review: '+missing.join(' · '));
 div.append(index,name,detail,quality,result);return div;
}
function drawImportPreview(){
 var panel=$('import-preview-panel'),list=$('import-preview-list');
 panel.hidden=!importBatch;
 if(!importBatch){list.replaceChildren();return;}
 var rows=importBatch.records;
 var needingAddress=rows.filter(function(r){return !String(r.record&&r.record.address||'').trim();}).length;
 txt('import-details',importBatch.total+' businesses found · '+importBatch.format+(importBatch.headersDetected?' · '+(importBatch.headerCount||1)+' header section(s) mapped':' · standard column order')+' · '+needingAddress+' missing address for later research');
 txt('import-ready',rows.filter(function(r){return r.status==='ready';}).length+' ready');
 txt('import-invalid',rows.filter(function(r){return r.status==='invalid';}).length+' invalid');
 txt('import-saved',rows.filter(function(r){return r.status==='saved';}).length+' saved · '+rows.filter(function(r){return r.status==='duplicate';}).length+' CRM duplicates');
 list.replaceChildren();
 rows.forEach(function(row){list.append(importRowElement(row));});
 $('import-confirm').disabled=importRunning||!rows.some(function(r){return r.status==='ready';});
}
function updateImportRow(row){
 var old=$('import-row-'+row.index);
 if(old)old.replaceWith(importRowElement(row));
 var rows=importBatch.records;
 txt('import-ready',rows.filter(function(r){return r.status==='ready';}).length+' remaining');
 txt('import-invalid',rows.filter(function(r){return r.status==='invalid';}).length+' invalid');
 txt('import-saved',rows.filter(function(r){return r.status==='saved';}).length+' saved · '+rows.filter(function(r){return r.status==='duplicate';}).length+' duplicates');
}
async function previewImport(){
 if(importRunning)return;
 var preview=$('import-preview');preview.disabled=true;
 try{
  var file=$('import-file').files[0],raw='';
  if(file){
   if(file.size>600000)throw Error('File exceeds the 600 KB safety limit. Split the list into smaller CSV files.');
   raw=await file.text();
  }else raw=$('import-text').value;
  if(!window.SBCResearchImportCore)throw Error('CSV parser did not load. Refresh this workspace before importing.');
  importBatch=window.SBCResearchImportCore.preview(raw,{format:$('import-format').value});
  drawImportPreview();importStatus('Preview complete. Review the businesses and click Import to save valid rows.');
 }catch(e){
  importBatch=null;drawImportPreview();importStatus('Preview not available: '+errorMessage(e));
 }finally{preview.disabled=false;}
}
function resetImport(){
 if(importRunning)return;
 $('import-file').value='';$('import-text').value='';$('import-format').value='auto';
 importBatch=null;drawImportPreview();importStatus('List cleared. No changes were made to SBC CRM.');
}
async function confirmImport(){
 if(importRunning||busy||!importBatch)return;
 var rows=importBatch.records,ready=rows.filter(function(r){return r.status==='ready';});
 if(!ready.length){importStatus('There are no valid new rows to import.');return;}
 // Confirmation is a direct user action. We never retry failed or unknown writes.
 importRunning=true;$('import-confirm').disabled=true;$('import-preview').disabled=true;$('import-reset').disabled=true;
 $('import-file').disabled=true;$('import-text').disabled=true;$('import-format').disabled=true;
 var saved=0,duplicates=0,errors=0,attempts=0,stopped=false;
 try{
  for(var row of ready){
   if(!user){stopped=true;break;}
   attempts++;importStatus('Saving '+attempts+' of '+ready.length+' · '+saved+' accepted · '+duplicates+' duplicates…');
   try{
    // Bulk imports use the same stored brief schema, without claiming that
    // an unlisted website or Google profile has been checked.
    var record=row.record||{};
    // CSV columns are researcher-reported evidence, never independent verification.
    // Unknown CRM columns are kept in researchBrief instead of being sent to
    // the canonical lead insert API, which has its own approved fields.
    var importBrief={
      version:1,websitePresence:record.websitePresence|| (record.website?'found':'not_checked'),
      googleBusinessPresence:record.googleBusinessPresence||'not_checked',
      googleBusinessUrl:record.googleBusinessUrl||'',
      googleListingAddress:record.googleListingAddress||'',
      streetAddressVerification:record.streetAddressVerification||'not_checked',
      streetAddressEvidenceUrl:record.streetAddressEvidenceUrl||'',
      googleAddressVerification:record.googleAddressVerification||'not_checked',
      googleAddressEvidenceUrl:record.googleAddressEvidenceUrl||'',
      nextFollowupNote:record.nextFollowupNote||'',
      leadStatusNote:record.leadStatusNote||'',
      streetCity:record.streetCity||'',streetState:record.streetState||'',streetZip:record.streetZip||'',
      yearsInBusiness:record.yearsInBusiness||'Not verified',
      businessHistory:record.businessHistory||'',specificServices:record.specificServices||'',
      servicesVerified:false,likelyCustomerTypes:'',likelyCustomerTypesStatus:'industry_estimate',
      suggestedSbcOffer:record.suggestedSbcOffer||'',offerCondition:'',openingQuestion:record.openingQuestion||'',
      researchEvidenceUrl:record.researchEvidenceUrl||'',originalBrief:'',ownerContactVerified:false,
      claimedBusinessFactsVerified:false,submittedFrom:'researcher_bulk_import'
    };
    var importPayload={};
    ['businessName','contactName','phone','email','website','industry','address','notes','source','verificationSource'].forEach(function(key){
      if(Object.prototype.hasOwnProperty.call(record,key))importPayload[key]=record[key];
    });
    importPayload.leadIntelligence={researchBrief:importBrief};
    var result=await api('/api/workforce/leads',{method:'POST',body:JSON.stringify(importPayload)});
    if(!result||!result.id||result.persistence?.verified!==true)
      throw Error('CRM save could not be verified. Stop and check SBC before importing again.');
    row.status='saved';row.reference=String(result.id);saved++;
   }catch(e){
    if(e.status===409||e.duplicate){row.status='duplicate';duplicates++;}
    else{
     row.status='error';row.message=errorMessage(e);errors++;
     // Server 5xx, connection/timeouts, role expiration or read-only recovery:
     // do not send further records after an ambiguous or denied write.
     stopped=true;
    }
   }
   updateImportRow(row);
   if(stopped)break;
  }
  if(stopped){
   rows.filter(function(r){return r.status==='ready';}).forEach(function(r){r.status='pending';updateImportRow(r);});
   importStatus('Import stopped safely. '+saved+' saved, '+duplicates+' duplicates, '+errors+' unconfirmed errors. Remaining rows were not attempted. Check SBC CRM before attempting those rows again.');
  }else importStatus('Import completed: '+importBatch.total+' reviewed, '+saved+' saved, '+duplicates+' duplicates, '+errors+' errors, '+rows.filter(function(r){return r.status==='invalid';}).length+' invalid. Invalid preview rows were never sent. Existing duplicates were not changed.');
  await Promise.allSettled([loadLeads(),loadProgress()]);
 }finally{
  importRunning=false;$('import-preview').disabled=false;$('import-reset').disabled=false;
  $('import-file').disabled=false;$('import-text').disabled=false;$('import-format').disabled=false;
  $('import-confirm').disabled=true; // Never replay rows without a fresh review.
  if(!stopped&&saved>0)note('CSV import saved '+saved+' new business leads to SBC CRM.');
 }
}

window.addEventListener('beforeunload',function(e){if(assignedTaskMutation||(researchEditorProtected()&&(researchEditor.dirty||researchEditor.saving))){e.preventDefault();e.returnValue='';}});
document.querySelectorAll('[data-tab]').forEach(function(button){button.addEventListener('click',function(){setTab(button.getAttribute('data-tab'));});});
document.querySelectorAll('[data-go]').forEach(function(button){button.addEventListener('click',function(){setTab(button.getAttribute('data-go'));});});
$('search').addEventListener('input',drawLeads);
$('mine-search').addEventListener('input',function(){mineVisibleCount=12;drawLeads();});
$('mine-more').addEventListener('click',function(){mineVisibleCount+=12;drawLeads();});
$('refresh').addEventListener('click',refresh);
$('assigned-task-refresh')?.addEventListener('click',loadAssignedTasks);
$('assigned-task-search-form')?.addEventListener('submit',function(e){e.preventDefault();if(assignedTaskMutation)return;assignedTaskQuery=String($('assigned-task-search').value||'').trim().slice(0,250);assignedTaskPage=1;void loadAssignedTasks();});
$('assigned-task-clear')?.addEventListener('click',function(){if(assignedTaskMutation)return;$('assigned-task-search').value='';assignedTaskQuery='';assignedTaskPage=1;void loadAssignedTasks();});
$('assigned-task-prev')?.addEventListener('click',function(){if(assignedTaskMutation||$('assigned-task-refresh').disabled||assignedTaskPage<=1)return;assignedTaskPage--;void loadAssignedTasks();});
$('assigned-task-next')?.addEventListener('click',function(){if(assignedTaskMutation||$('assigned-task-refresh').disabled)return;assignedTaskPage++;void loadAssignedTasks();});
$('lead-form').addEventListener('submit',submitLead);
$('import-preview').addEventListener('click',previewImport);
$('import-reset').addEventListener('click',resetImport);
$('import-confirm').addEventListener('click',confirmImport);
$('import-file').addEventListener('change',function(){if(!importRunning){importBatch=null;drawImportPreview();importStatus($('import-file').files.length?'File selected. Click Preview to review it.':'File cleared; paste a list or select another file.');}});
$('import-text').addEventListener('input',function(){if(!importRunning){importBatch=null;drawImportPreview();}});
$('import-format').addEventListener('change',function(){if(!importRunning){importBatch=null;drawImportPreview();}});
$('clock-in').addEventListener('click',function(){doClock('in');});
$('clock-out').addEventListener('click',function(){doClock('out');});
$('sign-out').addEventListener('click',async function(){var b=$('sign-out');if(b.disabled||assignedTaskMutation||!canCloseResearchEditor())return;b.disabled=true;try{var result=await api('/api/logout',{method:'POST'});if(result.ok!==true||result.signedOut!==true)throw Error('Sign-out not confirmed.');$('workspace').hidden=true;location.replace('/');}catch(e){b.disabled=false;$('sync-label').textContent='Sign-out not confirmed. Please retry.';}});
(async function start(){
 try{
  var me=await api('/api/me');
  if(!me.authenticated||!me.user||!hasRole(me.user.role)){location.replace('/');return;}
  user=me.user;if(window.SBCWorkforceTheme)window.SBCWorkforceTheme.attach(user.role,user.id);txt('user-name',user.name||user.username||'Lead Researcher');
  await refresh();
  prioritizeAttention(true);
  renderShiftPlan();
  $('access').hidden=true;$('workspace').hidden=false;
  setInterval(function(){
   if(document.visibilityState!=='visible'||busy||importRunning)return;
   renderShiftPlan();Promise.allSettled([loadLeads(),loadProgress()]);
   var list=$('assigned-task-list'),button=$('assigned-task-refresh');
   if(list&&button&&shouldRefreshAssignedTasks({visible:true,tab:active,signedIn:!!user,busy:!!busy,importRunning:!!importRunning,refreshing:button.disabled,focused:list.contains(document.activeElement)||button===document.activeElement}))void loadAssignedTasks();
  },60000);
 }catch(e){
  var msg=errorMessage(e);txt('access',msg);
  if(/session|authentication|expired/i.test(msg)){location.replace('/');}
 }
})();
})();