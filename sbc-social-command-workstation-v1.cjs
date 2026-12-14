'use strict';
const esc=v=>String(v??'Unknown').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const metric=(name,value)=>'<div class="sc-card"><dt>'+esc(name)+'</dt><dd>'+esc(value)+'</dd></div>';
function renderWorkstation({ownerAuthorized,day,publication={},campaign={},readiness={},draft={}}={}){
 if(ownerAuthorized!==true)throw Error('OWNER_REQUIRED');
 const blockers=Array.isArray(readiness.blockers)?readiness.blockers:['Readiness evidence unavailable'];
 const rows=Object.entries(draft.channels||{}).map(([c,d])=>'<tr><th scope="row">'+esc(c)+'</th><td>'+esc(d.ready===true?'Draft ready':'Held')+'</td><td>'+esc(d.caption)+'</td><td>'+esc((d.blockers||[]).join(', ')||'None recorded')+'</td></tr>').join('');
 const revenue=Number.isSafeInteger(campaign.collectedRevenueCents)?new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(campaign.collectedRevenueCents/100):null;
 return '<section class="sbc-social-command" aria-label="Social Command 360"><style>.sbc-social-command{font:inherit;color:inherit;padding:1rem}.sc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:.8rem}.sc-card{border:1px solid #77849a;border-radius:10px;padding:1rem}.sc-card dt{font-size:.85rem}.sc-card dd{font-size:1.6rem;font-weight:700;margin:.4rem 0 0}.sc-scroll{overflow:auto}.sbc-social-command table{width:100%;border-collapse:collapse}.sbc-social-command td,.sbc-social-command th{padding:.7rem;border-bottom:1px solid #77849a;text-align:left;vertical-align:top}.sc-label{color:#b78a36;font-weight:bold}</style><p class="sc-label">SBC MARKETING / OWNER ONLY</p><h1>Social Command 360</h1><p>Office Box Founding 20 · '+esc(day)+' · Read-only preview</p><h2>Publishing evidence</h2><dl class="sc-grid">'+metric('Daily target',24)+metric('Accepted',publication.accepted)+metric('Verified live',publication.live)+metric('Unobserved',publication.unobserved)+metric('Uncertain',publication.uncertain)+'</dl><h2>Founding 20</h2><dl class="sc-grid">'+metric('Paying businesses',campaign.paidBusinesses)+metric('Goal',20)+metric('Qualified interest',campaign.qualifiedInterest)+metric('Demos',campaign.demos)+metric('Sessions',campaign.sessions)+metric('Collected revenue',revenue)+'</dl><h2>Latest slot drafts</h2><p>'+esc(draft.slot)+'</p><div class="sc-scroll"><table><thead><tr><th>Platform</th><th>State</th><th>Caption</th><th>Blockers</th></tr></thead><tbody>'+rows+'</tbody></table></div><h2>Cutover readiness</h2><p>'+esc(readiness.ready===true?'Evidence ready for owner review':'Held — publishing inactive')+'</p><ul>'+blockers.map(b=>'<li>'+esc(b)+'</li>').join('')+'</ul><p>No publishing or account changes are available from this preview.</p></section>';
}
// Host application must pass its existing owner-only session/tenant guard and
// a server-owned evidence loader. No client parameters control authorization.
function mountWorkstation(app,{ownerGuard,loadOwnerEvidence}={}){
 if(typeof ownerGuard!=='function'||typeof loadOwnerEvidence!=='function')throw Error('OWNER_GUARD_REQUIRED');
 app.get('/owner/social-command-360',ownerGuard,async(req,res,next)=>{
  try{const evidence=await loadOwnerEvidence(req);if(evidence?.ownerAuthorized!==true)return res.sendStatus(403);res.set('Cache-Control','no-store');res.type('html').send(renderWorkstation(evidence));}catch(e){next(e);}
 });
}
module.exports={renderWorkstation,mountWorkstation};
