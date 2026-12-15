(function(){
  'use strict';
  const KEY='sbc-theme';
  const qs=(s)=>document.querySelector(s);
  function theme(){try{return localStorage.getItem(KEY)||'light'}catch{return 'light'}}
  function applyTheme(t){
    t=t==='dark'?'dark':'light';
    document.body.dataset.theme=t;
    try{localStorage.setItem(KEY,t)}catch{};
    const b=qs('#sbcThemeToggle'); if(b)b.textContent=t==='dark'?'☀️ Light':'🌙 Dark';
    const sel=qs('#sbcThemeSelect'); if(sel)sel.value=t;
  }
  window.applySbcTheme=applyTheme;
  window.toggleSbcTheme=function(){applyTheme(theme()==='dark'?'light':'dark')};

  let masterRefreshFlight=null,masterNextRead=0;
  function noteBackoff(response){
    if(response.status!==429)return;
    const value=response.headers?.get('Retry-After'),seconds=Number(value);
    const delay=value&&Number.isFinite(seconds)&&seconds>0?seconds*1000:60000;
    masterNextRead=Math.max(masterNextRead,Date.now()+Math.max(1000,delay));
  }
  async function getSettings(){
    const r=await fetch('/api/settings',{credentials:'same-origin',cache:'no-store'});noteBackoff(r);
    const text=await r.text();
    let j; try{j=JSON.parse(text)}catch(e){throw new Error('Settings endpoint returned non-JSON (HTTP '+r.status+')')}
    if(!r.ok||j.ok!==true||!j.settings||typeof j.settings.automationEnabled!=='boolean')throw new Error(j.error||('Owner automation settings unavailable (HTTP '+r.status+'). Automation stays OFF.'));
    return j.settings;
  }
  let lastMasterState=null;
  function setMasterUI(on,recoveryOverride,statusOverride){
    const recovery=typeof recoveryOverride==='boolean'?recoveryOverride:Boolean(window.state?.data?.recovery?.required);
    on=Boolean(on&&!recovery);
    const message=statusOverride??(recovery?'Routine automation is intentionally blocked until authoritative MySQL recovery is verified. Notifications and read-only diagnostics remain available.':on?'Automation is enabled.':'Automation is paused.');
    lastMasterState={on,recovery,message};
    const data=(el,k,v)=>{if(el.dataset[k]!==v)el.dataset[k]=v;};
    const attr=(el,k,v)=>{if(el.getAttribute(k)!==v)el.setAttribute(k,v);};
    const title=(el,v)=>{if(el.title!==v)el.title=v;};
    const b=qs('#sbcSystemMasterButton');
    if(b){
      data(b,'power',on?'on':'off');data(b,'locked',String(recovery));attr(b,'aria-pressed',String(on));
      title(b,recovery?message:'Master automation on/off');
      const label=recovery?'RECOVERY LOCK':on?'SYSTEM ON':'SYSTEM OFF';
      const existing=b.querySelector('.sbc-power-label');
      if(!existing)b.innerHTML='<span class="sbc-power-dot"></span><span class="sbc-power-label">'+label+'</span>';
      else if(existing.textContent!==label)existing.textContent=label;
    }
    const sw=qs('#sbcSystemMasterSwitch');
    if(sw){data(sw,'on',String(on));data(sw,'locked',String(recovery));attr(sw,'aria-checked',String(on));if(sw.disabled!==recovery)sw.disabled=recovery;title(sw,recovery?message:'Toggle SBC automation');}
    const status=qs('#sbcSystemMasterStatus');if(status&&status.textContent!==message)status.textContent=message;
  }
  function replayMasterUI(){
    if(lastMasterState)setMasterUI(lastMasterState.on,lastMasterState.recovery,lastMasterState.message);
  }
  async function authoritativeRecoveryRequired(){
    const r=await fetch('/api/health',{credentials:'same-origin',cache:'no-store'});noteBackoff(r);
    const t=await r.text();let j;try{j=JSON.parse(t)}catch{throw new Error('Runtime health returned non-JSON. Automation stays OFF.')}
    if(!r.ok)throw new Error('Runtime health unavailable (HTTP '+r.status+'). Automation stays OFF.');
    function runtimeBlocker(j){
 if(!j||j.ok!==true||typeof j.recoveryRequired!=='boolean'||typeof j.recoveryEvaluated!=='boolean'||typeof j.writerLeaseReady!=='boolean'||typeof j.productionReady!=='boolean')return 'Runtime readiness is unavailable or incomplete. Automation stays OFF.';
 if(j.recoveryRequired)return 'Authoritative MySQL recovery is required. Routine automation is blocked.';
 if(!j.recoveryEvaluated)return 'MySQL recovery evaluation has not completed. Routine automation is blocked.';
 if(j.database!=='connected')return 'Authoritative MySQL is not connected. Routine automation is blocked.';
 if(!j.writerLeaseReady)return 'This instance is read-only or has no exclusive database writer lease. Open the Published writer environment.';
 if(!j.productionReady)return 'Runtime is not production-ready. Routine automation is blocked.';
 return '';
}
    const blocker=runtimeBlocker(j);
    if(blocker)throw new Error(blocker);
    return false;
  }
  window.sbcRefreshMasterControl=function(){
    if(masterRefreshFlight)return masterRefreshFlight;
    if(Date.now()<masterNextRead)return Promise.resolve(lastMasterState?.on===true&&!lastMasterState.recovery);
    masterRefreshFlight=(async()=>{
      try{const [s,recovery]=await Promise.all([getSettings(),authoritativeRecoveryRequired()]);const effective=!recovery && s.automationEnabled!==false;setMasterUI(effective,recovery);return effective}
      catch(e){setMasterUI(false,true,e?.message||'Recovery status unavailable; routine automation stays OFF until status can be verified.');return false}
      finally{masterNextRead=Math.max(masterNextRead,Date.now()+30000);masterRefreshFlight=null;}
    })();
    return masterRefreshFlight;
  };
  window.sbcToggleAutomationMaster=async function(){
    try{await getSettings();if(await authoritativeRecoveryRequired()){setMasterUI(false,true);if(window.toast)window.toast('Recovery lock active: routine automation cannot start until the authoritative MySQL restore is verified. Use Notifications to review the blocker.');return;}}catch(e){setMasterUI(false,true,e?.message||'Recovery status unavailable. Automation stays OFF.');if(window.toast)window.toast(e.message||'Recovery status unavailable. Automation stays OFF.');return;}
    const current=qs('#sbcSystemMasterButton')?.dataset.power==='on';
    const next=!current;
    const message=next
      ? 'Turn SBC automation ON? Routine automated follow-up and background automation will resume. Payments and inbound webhooks are not disabled by this switch.'
      : 'Turn SBC automation OFF? Routine automated follow-up/background automation will pause. Payments and inbound webhooks remain available.';
    if(!confirm(message))return;
    try{
      const r=await fetch('/api/settings',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({automationEnabled:next})});
      const text=await r.text();let j;try{j=JSON.parse(text)}catch(e){throw new Error('Settings update returned non-JSON (HTTP '+r.status+')')}
      if(!r.ok||typeof j.automationEnabled!=='boolean')throw new Error(j.error||('Settings update not confirmed (HTTP '+r.status+')'));
      await authoritativeRecoveryRequired();
      setMasterUI(Boolean(j.automationEnabled),false);
      if(window.toast)window.toast(Boolean(j.automationEnabled)?'⚡ SBC automation is ON.':'⏸️ SBC automation is OFF.');
      if(window.state?.data?.settings)window.state.data.settings.automationEnabled=Boolean(j.automationEnabled);
    }catch(e){
      setMasterUI(false,true,e?.message||'Automation change could not be verified.');masterNextRead=0;window.sbcRefreshMasterControl();
      if(window.toast)window.toast('System switch failed: '+e.message); else alert('System switch failed: '+e.message);
    }
  };
  function mountTopButton(){
    const top=qs('.top-actions'); if(!top||qs('#sbcSystemMasterButton'))return;
    const b=document.createElement('button');b.id='sbcSystemMasterButton';b.type='button';b.className='icon-btn sbc-system-master-control';b.title='Master automation on/off';b.setAttribute('aria-label','Master SBC automation on or off');b.onclick=window.sbcToggleAutomationMaster;top.insertBefore(b,qs('#sbcThemeToggle')||null);
    replayMasterUI();window.sbcRefreshMasterControl();
  }
  function injectDashboardPanel(){
    if(!window.state||window.state.view!=='dashboard')return;
    const content=qs('#content'); if(!content||qs('#sbcSystemMasterPanel'))return;
    const panel=document.createElement('section');panel.id='sbcSystemMasterPanel';panel.className='sbc-system-panel';
    panel.innerHTML='<div class="sbc-system-copy"><div class="sbc-system-icon">⚡</div><div><div class="sbc-system-title">SBC Automation Master Control</div><div id="sbcSystemMasterStatus" class="sbc-system-note">Checking authoritative recovery state…</div><button type="button" class="sbc-recovery-link" onclick="window.sbcNavigate?.(\'notifications\')">Open Notifications & Recovery Actions →</button></div></div><button id="sbcSystemMasterSwitch" class="sbc-switch" type="button" role="switch" aria-label="Toggle SBC automation" aria-checked="false" data-on="false" onclick="sbcToggleAutomationMaster()"></button>';
    content.prepend(panel);replayMasterUI();window.sbcRefreshMasterControl();
  }
  function ownerVisible(){return document.visibilityState!=='hidden'&&window.state?.me?.role==='owner';}
  function pollMaster(){if(ownerVisible())return window.sbcRefreshMasterControl();}
  function syncOwnerControls(){if(!ownerVisible())return;mountTopButton();injectDashboardPanel();}
  function boot(){applyTheme(theme());syncOwnerControls();setTimeout(syncOwnerControls,500);setInterval(syncOwnerControls,2000);setInterval(pollMaster,30000);}
  document.addEventListener('visibilitychange',()=>{if(ownerVisible()){syncOwnerControls();return pollMaster();}});
  window.addEventListener('sbc:authenticated',()=>{syncOwnerControls();return pollMaster();});
  document.addEventListener('DOMContentLoaded',boot);
  window.addEventListener('sbc:view-rendered',function(){setTimeout(syncOwnerControls,50)});
})();
