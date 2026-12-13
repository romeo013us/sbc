'use strict';
(function(){
 const api='/api/owner/approvals';
 const make=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
 const button=(label,action)=>{const b=make('button',label);b.type='button';b.className='btn small';b.addEventListener('click',action);return b;};
 const money=(n,currency)=>{if(n===null||n===''||!Number.isFinite(Number(n))||currency!=='USD')return 'Unavailable';return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(n));};
 async function request(url,options={}){
  const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...options});const data=await r.json();
  if(!r.ok||data.ok!==true)throw Error(typeof data.error==='string'&&/^[A-Z_]+$/.test(data.error)?data.error:'APPROVAL_QUEUE_UNAVAILABLE');return data;
 }
 function attach(){
  const card=document.querySelector('#sbc-owner-daily-home [data-sbc-owner-daily-card="attention"] .card-body');if(!card||card.querySelector('[data-sbc-approvals360]'))return;
  const area=make('div');area.dataset.sbcApprovals360='true';const panel=make('div');panel.setAttribute('aria-live','polite');
  let busy=false;
  const load=async()=>{if(busy||!area.isConnected)return;busy=true;refresh.disabled=true;panel.replaceChildren(make('p','Checking owner approval queue…'));
   try{
    const data=await request(api);if(!area.isConnected)return;if(!Array.isArray(data.items))throw Error('APPROVAL_QUEUE_UNAVAILABLE');panel.replaceChildren();
    panel.append(make('p',data.items.length?'High-value transactions held for owner review. Release unavailable pending verified settlement and fulfillment.':'No frozen checkout approvals returned.'));
    if(data.truncated===true)panel.append(make('p','Showing first 100 held transactions.'));
    for(const item of data.items){
     if(typeof item.id!=='string'||!(/^[1-9]\d{0,19}$/).test(item.id))continue;
     const row=make('div');row.className='list-card';
     const amount=money(item.amount,item.currency),margin=item.margin_pct!==null&&item.margin_pct!==''&&Number.isFinite(Number(item.margin_pct))?(Number(item.margin_pct)*100).toFixed(1)+'%':'Unavailable';
     row.append(make('strong','Order '+String(item.order_id||'Unlinked')+' · '+amount),make('p','SKU '+String(item.sku||'Unknown')+' · Margin '+margin+' · Contribution '+money(item.contribution_margin,item.currency)));
     const keep=button('Record hold decision',async()=>{
      const reason=window.prompt('Reason for retaining this hold (does not refund or cancel a provider order):');if(reason===null||!reason.trim()||reason.length>250)return;
      if(!window.confirm('Record this decision? The checkout will remain blocked from fulfillment.'))return;
      keep.disabled=true;
      try{await request(api+'/'+encodeURIComponent(item.id)+'/reject',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({reason:reason.trim()})});await load();}
      catch(e){row.append(make('p','Decision not confirmed: '+e.message+'. Refresh before attempting another action.'));}
     });
     row.append(keep);panel.append(row);
    }
   }catch(e){if(area.isConnected)panel.replaceChildren(make('p','Approval queue unavailable. Refresh to retry.'));}
   finally{busy=false;refresh.disabled=false;}
  };
  const refresh=button('High-value approvals',load);area.append(refresh,panel);card.append(area);
 }
 window.SBCOwnerApprovals=Object.freeze({open(){if(window.state?.me?.role!=='owner')return;attach();const card=document.querySelector('#sbc-owner-daily-home [data-sbc-owner-daily-card="attention"] .card-body');card?.querySelector('[data-sbc-approvals360] button')?.click();}});
})();
