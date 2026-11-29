/* DadTube family report: opt-in, device-local, aggregate channel totals only.
 * Never sends activity over the network. No video IDs, titles or user identifiers
 * are persisted. A parent can disable reporting or clear totals in the Parent Dashboard.
 */
(function () {
  "use strict";
  const KEY = "dadtube_family_channel_totals_v1";
  const ENABLED = "dadtube_family_report_enabled_v1";
  const names = Object.freeze({
    "UCxlJ45KjG4XVcQ_hd8j227A": "Dr. Binocs",
    "UCj_-bWUM8fK-PEQCNFwWq8w": "ChessKid",
    "UCPlwvN0w4qFSP1FllALB92w": "Numberblocks",
    "UC_qs3c0ehDvZkbiEbOj6Drg": "Alphablocks",
    "UCQkuKPaVlYK7QCIVTb0lV2Q": "Colourblocks",
    "UC2ri4rEb8abnNwXvTjg5ARw": "Khan Academy Kids",
    "UCFI-ZMZvsgmrymuQRzmBPTg": "Mojo Swoptops",
    "UCIxvRaulNcRhT4ZNtqJNMpw": "Learn Lithuanian",
    "UCAP1c-KiFvR77PAN42PTyLw": "LRT Vaikai",
    "UCC552Sd-3nyi_tk2BudLUzA": "AsapSCIENCE",
    "UCONtPx56PSebXJOxbFv-2jQ": "Crash Course Kids",
    "UCRFIPG2u1DxKLNuE3y2SjHA": "SciShow Kids",
    "UCUHW94eEFW7hkUMVaZz4eDg": "MinutePhysics",
    "UCc_-hy0u9-oKlNdMKHBudcQ": "TheDadLab",
    "UCebMFnw6WxozGmqGekJHOJg": "FreeSchool",
    "UCfPyVJEBD7Di1YYjTdS2v8g": "Homeschool Pop",
    "UCsbfPM5Wd1REwCIBYJFIyOw": "funsciencedemos",
    "UCsooa4yRKGN_zEE8iknghZA": "TED-Ed",
    "unknown": "Other / unassigned"
  });
  const zone = "America/Los_Angeles";
  const formatter = new Intl.DateTimeFormat("en-US", {timeZone:zone, year:"numeric", month:"2-digit", day:"2-digit"});
  function dayKey(date) {
    const p = Object.fromEntries(formatter.formatToParts(date).map(x=>[x.type,x.value]));
    return p.year+"-"+p.month+"-"+p.day;
  }
  function moveDay(key,n) {
    const d=new Date(key+"T12:00:00Z"); d.setUTCDate(d.getUTCDate()+n);
    return d.toISOString().slice(0,10);
  }
  function enabled() { try { return localStorage.getItem(ENABLED)==="yes"; } catch { return false; } }
  function setEnabled(value) { flush(); try { localStorage.setItem(ENABLED,value?"yes":"no"); last=null; flush(); return true; } catch {return false;} }
  function read() {
    try { const v=JSON.parse(localStorage.getItem(KEY)||"{}"); return v && typeof v==="object" && !Array.isArray(v) ? v : {}; } catch {return {};}
  }
  function clear() { flush(); try { localStorage.removeItem(KEY); last=null; flush(); return true; } catch {return false;} }
  function add(channel,ms) {
    if (!enabled() || !Number.isFinite(ms) || ms<=0) return;
    try {
      const data=read(), today=dayKey(new Date()), cutoff=moveDay(today,-364);
      for (const date of Object.keys(data)) if(date<cutoff) delete data[date];
      const id=Object.prototype.hasOwnProperty.call(names,channel)?channel:"unknown";
      const row=data[today] ||= {};
      row[id]=(Number(row[id])||0)+Math.round(ms);
      localStorage.setItem(KEY,JSON.stringify(data));
    } catch {}
  }
  let active=null, playing=false, last=null;
  function flush() {
    const now=performance.now();
    if(active && playing && last!==null && enabled()) {
      // Ignore suspended timers, e.g. device asleep. Count elapsed real time,
      // not video position or skipped portions.
      const elapsed=now-last;
      if(elapsed>=0 && elapsed<=8000) add(active,elapsed);
    }
    last=active && playing && !document.hidden && enabled()?now:null;
  }
  function select(channel) {
    flush(); playing=false; last=null; active=channel||"unknown";
  }
  function state(isPlaying) {
    flush(); playing=Boolean(isPlaying);
    last=active && playing && !document.hidden && enabled()?performance.now():null;
  }
  function stop() {flush(); active=null; playing=false; last=null;}
  document.addEventListener("visibilitychange",flush);
  window.addEventListener("pagehide",()=>{flush();last=null;});
  window.addEventListener("pageshow",()=>{last=null;flush();});
  setInterval(flush,5000);
  function summarize(start,end) {
    flush(); const totals={}, data=read();
    for(const [date,row] of Object.entries(data)) {
      if(date<start||date>end||date<moveDay(dayKey(new Date()),-364)||!row||typeof row!=="object") continue;
      for(const [id,ms] of Object.entries(row)) {
        if(!Number.isFinite(ms)||ms<0) continue;
        const name=names[id]||names.unknown;
        totals[name]=(totals[name]||0)+ms;
      }
    }
    const total=Object.values(totals).reduce((a,b)=>a+b,0);
    return {total,rows:Object.entries(totals).sort((a,b)=>b[1]-a[1]).map(([name,ms])=>({name,ms,share:total?ms/total*100:0}))};
  }
  window.DadTubeFamilyReport=Object.freeze({select,state,stop,enabled,setEnabled,clear,summarize,dayKey,moveDay});
  // The PIN is a casual on-device gate, not authentication or encryption.
  const pinHash="c722adac36c853917b77b2c30e7ef33cd886fcd82b9863b91403fb25eb796d01";
  async function validPin(value) {
    if(!/^\d{4}$/.test(value)) return false;
    const bytes=new TextEncoder().encode("dadtube-parent-v1:"+value);
    const hash=await crypto.subtle.digest("SHA-256",bytes);
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("")===pinHash;
  }
  function duration(ms) {
    const sec=Math.floor(ms/1000), h=Math.floor(sec/3600), m=Math.floor(sec/60)%60;
    return h?h+"h "+m+"m":m?m+"m":sec+"s";
  }
  function installDashboard() {
    const counter=document.getElementById("meta");
    if(!counter||document.getElementById("dadParentModal")) return;
    const style=document.createElement("style");
    style.textContent=`
      #dadParentModal[hidden],#dadParentGate[hidden],#dadParentStats[hidden]{display:none!important}
      #dadParentModal{position:fixed;inset:0;z-index:5000;background:#000a;display:flex;justify-content:center;align-items:center;padding:16px;box-sizing:border-box}
      #dadParentModal .dadPanel{width:min(640px,100%);max-height:90vh;max-height:90dvh;overflow:auto;background:#101b30;color:#e6e9ef;border:1px solid #344561;border-radius:16px;padding:18px;box-sizing:border-box;box-shadow:0 15px 60px #0008}
      #dadParentModal .dadHead{display:flex;justify-content:space-between;align-items:center;gap:12px}
      #dadParentModal h2{margin:0;font-size:22px} #dadParentModal h3{font-size:15px;margin:18px 0 8px}
      #dadParentModal p{font-size:14px;line-height:1.5;color:#aebcd3}
      #dadParentModal button,#dadParentModal select,#dadParentModal input{font:inherit;background:#21304c;color:#eef3ff;border:1px solid #405373;border-radius:9px;padding:10px;box-sizing:border-box}
      #dadParentModal input{width:120px;-webkit-user-select:auto;user-select:auto;font-size:18px}
      #dadParentModal button{cursor:pointer} #dadParentModal button:disabled{opacity:.5}
      #dadParentModal .dadControls{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
      #dadParentModal .dadTotal{font-size:30px;font-weight:800;margin:12px 0 4px}
      #dadParentModal table{width:100%;border-collapse:collapse;font-size:14px;margin:10px 0}
      #dadParentModal th,#dadParentModal td{padding:9px 4px;text-align:left;border-bottom:1px solid #293952}
      #dadParentModal th:nth-child(n+2),#dadParentModal td:nth-child(n+2){text-align:right;white-space:nowrap}
      #dadParentModal th{color:#b8c8df;font-size:12px}
      #dadParentModal .dadBar{height:4px;background:#759be1;border-radius:5px;margin-top:5px}
      #dadParentModal .dadMuted{color:#aebcd3;font-size:13px}
    `;
    document.head.appendChild(style);
    const modal=document.createElement("section");
    modal.id="dadParentModal"; modal.hidden=true;
    modal.setAttribute("role","dialog"); modal.setAttribute("aria-modal","true"); modal.setAttribute("aria-labelledby","dadParentTitle");
    modal.innerHTML=`
      <div class="dadPanel">
        <div class="dadHead"><h2 id="dadParentTitle">Parent Dashboard</h2><button type="button" id="dadParentClose" aria-label="Close dashboard">✕</button></div>
        <div id="dadParentGate">
          <p>Enter your four-digit parent PIN.</p>
          <form id="dadPinForm" class="dadControls"><input id="dadPin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" aria-label="Parent PIN" required><button type="submit">Unlock</button></form>
          <p id="dadPinError" role="status"></p>
        </div>
        <div id="dadParentStats" hidden>
          <p id="dadReportingStatus" role="status"></p>
          <div class="dadControls"><button type="button" id="dadToggle"></button><label for="dadPeriod">Period</label><select id="dadPeriod"><option value="1">Today</option><option value="7" selected>Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="180">Last 180 days</option><option value="365">Last 12 months (365 days)</option><option value="prev">Previous 7 days</option></select></div>
          <div class="dadTotal" id="dadTotal"></div><div class="dadMuted" id="dadDates"></div>
          <p id="dadComparison"></p>
          <table><thead><tr><th>Channel</th><th>Watch time</th><th>Share</th></tr></thead><tbody id="dadRows"></tbody></table>
          <h3>Daily watch time · last 7 days</h3>
          <table><tbody id="dadDaily"></tbody></table>
          <p>Approximate foreground playback time. Older videos without channel metadata appear as Other / unassigned. Totals stay in this browser on this device; no email or network reporting. Rolling 365-day retention.</p>
          <button type="button" id="dadClear">Clear all recorded totals</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const el=id=>document.getElementById(id);
    const gate=el("dadParentGate"), stats=el("dadParentStats"), pin=el("dadPin"), err=el("dadPinError"), period=el("dadPeriod");
    let taps=0,lastTap=0,unlocked=false,generation=0,failures=0,lockedUntil=0;
    function close(){generation++;unlocked=false;modal.hidden=true;stats.hidden=true;gate.hidden=false;pin.value="";err.textContent="";el("dadRows").replaceChildren();el("dadDaily").replaceChildren();el("dadTotal").textContent="";el("dadComparison").textContent="";el("dadDates").textContent="";}
    function open(){
      if(!modal.hidden)return;
      unlocked=false;modal.hidden=false;stats.hidden=true;gate.hidden=false;pin.value="";err.textContent="";
      try { if(typeof pauseVideoIfPlaying==="function") pauseVideoIfPlaying(); } catch {}
      pin.focus();
    }
    counter.style.touchAction="manipulation";
    counter.addEventListener("click",()=>{
      const now=Date.now();taps=now-lastTap>2200?1:taps+1;lastTap=now;
      if(taps>=5){taps=0;open();}
    });
    el("dadParentClose").addEventListener("click",close);
    modal.addEventListener("click",e=>{if(e.target===modal)close();});
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!modal.hidden)close();});
    document.addEventListener("visibilitychange",()=>{if(document.hidden&&!modal.hidden)close();});
    window.addEventListener("pagehide",close);
    el("dadPinForm").addEventListener("submit",async e=>{
      e.preventDefault();
      if(Date.now()<lockedUntil){err.textContent="Too many attempts. Try again in a minute.";return;}
      const g=generation, value=pin.value;pin.value="";
      let ok=false;try{ok=await validPin(value);}catch{err.textContent="PIN verification unavailable in this browser.";return;}
      if(g!==generation||modal.hidden)return;
      if(!ok){failures++;if(failures>=5){lockedUntil=Date.now()+60000;failures=0;}err.textContent="Incorrect PIN.";return;}
      failures=0;unlocked=true;gate.hidden=true;stats.hidden=false;
      render();
    });
    function cell(row,value){const td=document.createElement("td");td.textContent=value;row.appendChild(td);return td;}
    function render(){
      if(!unlocked||modal.hidden)return;
      const today=dayKey(new Date()), prevEnd=moveDay(today,-7), prevStart=moveDay(today,-13);
      const start=period.value==="prev"?prevStart:moveDay(today,1-Number(period.value));
      const end=period.value==="prev"?prevEnd:today;
      const result=summarize(start,end);
      el("dadReportingStatus").textContent=enabled()?"Reporting enabled on this device.":"Reporting is off. Enable it once to begin recording on this device.";
      el("dadToggle").textContent=enabled()?"Pause reporting":"Enable reporting";
      el("dadTotal").textContent=duration(result.total);
      el("dadDates").textContent=start+" to "+end;
      const current=summarize(moveDay(today,-6),today).total,previous=summarize(prevStart,prevEnd).total;
      el("dadComparison").textContent="Last 7 days: "+duration(current)+" · Previous 7 days: "+duration(previous)+(previous?" · "+((current-previous)/previous*100>=0?"+":"")+Math.round((current-previous)/previous*100)+"%":"");
      const rows=el("dadRows");rows.replaceChildren();
      if(!result.rows.length){const tr=document.createElement("tr");const td=cell(tr,"No recorded activity for this period.");td.colSpan=3;rows.appendChild(tr);}
      for(const item of result.rows){
        const tr=document.createElement("tr"),name=cell(tr,item.name);
        const bar=document.createElement("div");bar.className="dadBar";bar.style.width=item.share+"%";name.appendChild(bar);
        cell(tr,duration(item.ms));cell(tr,item.share.toFixed(1)+"%");rows.appendChild(tr);
      }
      const daily=el("dadDaily");daily.replaceChildren();
      for(let n=0;n<7;n++){const date=moveDay(today,-n),tr=document.createElement("tr");cell(tr,date);cell(tr,duration(summarize(date,date).total));daily.appendChild(tr);}
    }
    el("dadToggle").addEventListener("click",()=>{if(!unlocked)return;if(!setEnabled(!enabled())){el("dadReportingStatus").textContent="Local storage is unavailable.";return;}render();});
    el("dadClear").addEventListener("click",()=>{if(unlocked&&confirm("Clear all DadTube viewing totals on this device?")){clear();render();}});
    period.addEventListener("change",render);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",installDashboard,{once:true});else installDashboard();
})();
