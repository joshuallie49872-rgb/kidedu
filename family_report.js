/* DadTube family report: opt-in, device-local, aggregate channel totals only.
 * Never sends activity over the network. No video IDs, titles or user identifiers
 * are persisted. A parent can disable reporting or clear totals on parent_report.html.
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
  function setEnabled(value) { try { localStorage.setItem(ENABLED,value?"yes":"no"); return true; } catch {return false;} }
  function read() {
    try { const v=JSON.parse(localStorage.getItem(KEY)||"{}"); return v && typeof v==="object" && !Array.isArray(v) ? v : {}; } catch {return {};}
  }
  function clear() { try { localStorage.removeItem(KEY); return true; } catch {return false;} }
  function add(channel,ms) {
    if (!enabled() || !Number.isFinite(ms) || ms<=0) return;
    try {
      const data=read(), today=dayKey(new Date()), cutoff=moveDay(today,-34);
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
    const totals={}, data=read();
    for(const [date,row] of Object.entries(data)) {
      if(date<start||date>end||!row||typeof row!=="object") continue;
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
})();
