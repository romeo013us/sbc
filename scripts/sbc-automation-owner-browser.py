"""Exercise the actual owner script at phone and desktop widths, with offline data."""
from pathlib import Path
from re import findall
from playwright.sync_api import sync_playwright

OUTPUT = Path("test-results/offline-visual")
OUTPUT.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    try:
        for width in (1280, 390):
            page = browser.new_page(viewport={"width": width, "height": 920}, offline=True)
            page.set_default_timeout(5000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.set_content("""<!doctype html><html data-sbc-owner-routine="true">
                <body style="font:16px Arial;color:#19324b">
                <main id="content"><div id="sbc-owner-daily-home"></div></main></body></html>""")
            page.add_style_tag(path="public/sbc-command-center-focus-v1.css")
            page.evaluate("""() => {
              window.state={me:{id:'fixture',role:'owner',tenantId:1},view:'dashboard',
                data:{readOnly:false,recovery:{required:false},users:[]}};
              const labels=['Deterministic automation','Revenue protection','Data integrity','Voice authorization',
                'Departmental integration','Financial controls','Failure recovery','Security','Cost efficiency','Production reliability'];
              const sample={targets:[10,9.9,9.9,9.9,9.8,9.9,9.8,9.9,9.9,9.8].map((target,i)=>({label:labels[i],target})),
                targetAverage:9.88,ok:true,readOnly:true,observedAt:new Date().toISOString(),score:null,
                productionCertified:false,coverageComplete:false,
                billing:{queued:1,running:0,expired:0,held:1,retries:1,failed:0,overdue:0,unknownState:0},
                handoffs:{pending:0,held:0,logged:4},leads:{stale:1,roleInbox:1,checkContact:1},quotes:{stalled:1},
                support:{overdue:2,billing:1,technical:1,other:0},messaging:{unread:1,actionRequired:0},
                checks:{schema:true,strict:true,writer:true,worker:true,billing:false,handoffs:true,leads:false,quotes:false,support:false,messaging:true}};
              const cycle={status:'completed',held:0,eligible:12,externalCalls:0};
              const reviews={ok:true,observedAt:sample.observedAt,lastCompletedAt:sample.observedAt,
                enabled:true,heartbeat:'FRESH',rechecks:cycle,discovery:cycle,ruleCount:33,late:0,
                readOnly:true,productionCertified:false,externalCalls:0,
                counts:{PENDING:1,OPEN:2,CHECKING:1,ESCALATED:2,UNVERIFIED:0,CLEARED:15},
                priorities:[{department:'Research',message:'Verify missing business phone numbers.',priority:2,active:4}]};
              window.fetch=async path=>({ok:true,json:async()=>path.endsWith('automation-200')?sample:path.endsWith('/reviews')?reviews:{ok:false}});
              window.sbcNavigate=x=>window.nav=x;
            }""")
            page.add_script_tag(path="public/sbc-owner-executive-360-v1.js")
            details = page.locator(".sbc-x360-body details.sbc-x360-legacy").first
            page.get_by_text("SBC Automation 200 · Review needed", exact=True).click()
            assert "Engineering targets · 9.88" in details.inner_text()
            assert details.locator("article").count() == 5
            assert details.evaluate("x=>x.scrollWidth <= x.clientWidth + 1")
            assert "Automatic rechecks · Running" in details.inner_text()
            assert "33 local rules" in details.inner_text()
            details.get_by_text("Department priorities (1)", exact=True).click()
            assert "Research · 4 active · 2 priority" in details.inner_text()
            details.get_by_role("button", name="Open", exact=True).click()
            assert page.evaluate("() => window.nav") == "crm"
            assert details.evaluate("x=>x.scrollWidth <= x.clientWidth + 1")
            details.screenshot(path=str(OUTPUT / f"automation-{width}.png"))
            page.get_by_text("Refresh briefing", exact=True).click()
            page.wait_for_function("""() => document.querySelector('details[open]')?.innerText.includes('9.88')""")
            page.locator(".sbc-x360-action").filter(has_text="Answer overdue portal requests").get_by_role("button").click()
            assert page.evaluate("() => window.nav") == "tasks"
            page.evaluate("""() => {window.state.me.role='account_manager';
              window.dispatchEvent(new Event('sbc:authenticated'));}""")
            page.wait_for_function("()=>!document.querySelector('.sbc-x360')")
            assert not errors, errors
            page.close()
            print(f"PASS {width}px: owner evidence, expansion, refresh, Tasks navigation and role switch")
            # Run the actual role briefing controller with an isolated session.
            briefing = browser.new_page(viewport={"width": width, "height": 920}, offline=True)
            briefing.set_default_timeout(5000)
            briefing.on("pageerror", lambda error: errors.append(str(error)))
            code = Path("public/app.js").read_text()
            start = code.index('<div class="card section ai-role-briefing"')
            shell = code[start:code.index('<div class="grid stats" data-sbc-owner-legacy-daily', start)]
            briefing.set_content('<!doctype html><html><body data-theme="light"><div id="app"><main id="content" class="content">' + shell + '</main></div></body></html>')
            css = findall(r'<link[^>]+href="/([^"?]+[.]css)', Path("public/index.html").read_text())
            assert len(css) == 5
            assert "sbc-crm-sales-workspace-owner-inline" in Path("public/index.html").read_text(), "owner CRM workspace styles must remain inline to preserve the five-stylesheet request contract"
            for filename in css:
                briefing.add_style_tag(path="public/" + filename)
            briefing.evaluate("""() => {
              window.state={view:'dashboard',me:{id:'viewer',role:'owner',tenantId:7},data:{}};
              window.$=q=>document.querySelector(q);
              window.esc=x=>{const el=document.createElement('span');el.textContent=x;return el.innerHTML;};
              window.reads=[];
              window.api=async path=>{
                reads.push(path);
                if(reads.length>1)throw Error('offline');
                return {ok:true,mode:'local_rules',externalCalls:0,aiCostCents:0,role:'owner',viewerId:'viewer',
                  tenantId:7,generatedAt:new Date().toISOString(),profile:{title:'Owner'},
                  text:['Owner','Open tasks — 4','Follow-ups today — 2','Review overdue items in Tasks.'].join(String.fromCharCode(10)),
                  snapshot:{day:'2026-12-12',actions:['Review overdue items in Tasks.']}};
              };
            }""")
            briefing.add_script_tag(content=code[code.index("let sbcBriefingSlot="):code.index("// V55.10.1 KIM CLIENT")])
            briefing.evaluate("() => Promise.all([loadRoleBriefing(),loadRoleBriefing()])")
            assert briefing.evaluate("() => reads") == ["/api/operations/briefing"]
            briefing.get_by_text("View work counts", exact=True).click()
            panel = briefing.locator("#sbcRoleBriefing")
            assert "Open tasks" in panel.inner_text()
            assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
            for theme in ("light", "dark"):
                briefing.evaluate("value => document.body.dataset.theme=value", theme)
                # Finish any theme transition before measuring the actual computed colors.
                briefing.evaluate("() => {document.body.offsetWidth; for(const anim of document.getAnimations()) if(Number.isFinite(anim.effect.getTiming().iterations)) anim.finish()}")
                ratios = panel.evaluate("""root=>{
                  function luminance(color){
                    const a=color.match(/[0-9.]+/g).slice(0,3).map(v=>Number(v)/255)
                      .map(c=>c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4));
                    return a[0]*0.2126+a[1]*0.7152+a[2]*0.0722;
                  }
                  const shell=getComputedStyle(root.parentElement);
                  if(shell.backgroundImage!=='none')throw Error('Unexpected briefing gradient');
                  const bg=luminance(shell.backgroundColor);
                  return ['h3','.mini','li','summary','.grid>div'].map(selector=>{
                    const fg=luminance(getComputedStyle(root.querySelector(selector)).color);
                    return (Math.max(bg,fg)+0.05)/(Math.min(bg,fg)+0.05);
                  });
                }""")
                assert min(ratios) >= 4.5, (theme, width, ratios)
                assert panel.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
                briefing.locator(".ai-role-briefing").screenshot(path=str(OUTPUT / f"briefing-{theme}-{width}.png"))
                print(f"PASS {width}px {theme} briefing minimum contrast {min(ratios):.2f}")

            briefing.get_by_role("button", name="Refresh counts").click()
            briefing.get_by_text("Work counts could not be verified.", exact=True).wait_for()
            assert briefing.evaluate("() => reads") == ["/api/operations/briefing"] * 2
            briefing.evaluate("() => {state.me=null; sbcClearRoleBriefing();}")
            assert panel.inner_text() == ""
            assert not errors, errors
            briefing.close()
            print(f"PASS {width}px: local briefing, shared read, disclosure, retry and session clearing")
    finally:
        browser.close()
