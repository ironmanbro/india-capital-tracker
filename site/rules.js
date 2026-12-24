const KEY="sb_publishable_zSo8W_FfT_fZEcfMWoumOw_Yv9mmVWB",B="/sb/rest/v1/stories?select=id,title,summary,regulator,issued_on,effective_on,doc_type,url,reg_status,verified_on&event_type=eq.regulation&order=issued_on.desc&limit=1000&instruments=cs.%7B";
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
// Same wording as the Regulation tab: nothing reads "Superseded", "As amended" or "In force" unless it was verified.
const stat=e=>{const v=!!e.verified_on,s=e.reg_status;return s==="superseded"?(v?"Superseded":"Possibly superseded"):s==="amended"?(v?"As amended":"Possibly amended"):s==="current"&&v?"In force":"Status not checked"};
const rev=e=>e.verified_on?"Verified "+e.verified_on.split("-").reverse().join("/"):"Auto-reviewed";
const safe=u=>/^https:\/\//.test(u||"")?u:"#";
async function get(i){const go=async b=>{let r;try{r=await fetch(b+i+"%7D",{headers:{apikey:KEY}});if(!r.ok&&r.status!==400)throw 0}catch{r=await fetch("https://urpphqybqmxlwhjghsmf.supabase.co"+b.slice(3)+i+"%7D",{headers:{apikey:KEY}})}return r};
let r=await go(B);if(r.status===400)r=await go(B.replace(",reg_status,verified_on",""));return r.json()}
const row=e=>`<div class="chg"><b><a href="${esc(safe(e.url))}" target="_blank" rel="noopener">${esc(e.title)}</a></b><div class="d">${esc(e.regulator)} · ${esc(e.doc_type||"")} · issued ${esc(e.issued_on||"")}${e.effective_on?" · effective "+esc(e.effective_on):""} · <b>${esc(stat(e))}</b> · ${esc(rev(e))}</div>${e.summary?`<p>${esc(e.summary)}</p>`:""}</div>`;
for(const i of ["FPI","FDI","FVCI"]){get(i).then(rows=>{const el=document.getElementById("chg-"+i);el.className="";
 if(!rows.length){el.innerHTML="<p class=m>No items yet.</p>";return}
 const yrs={};rows.forEach(e=>{const y=(e.issued_on||"").slice(0,4)||"Undated";(yrs[y]||(yrs[y]=[])).push(e)});
 el.innerHTML=rows.slice(0,8).map(row).join("")+`<details class="all"><summary>Show all ${rows.length} ${i} documents, newest first</summary><input type="search" placeholder="Search ${i} documents: KYC, custodian, limit…" aria-label="Search ${i} documents"><div class="list"></div></details>`;
 const d=el.querySelector("details"),inp=d.querySelector("input"),box=d.querySelector(".list");
 const draw=()=>{const q=inp.value.trim().toLowerCase();let n=0;box.innerHTML=Object.keys(yrs).sort().reverse().map(y=>{const r=yrs[y].filter(e=>!q||((e.title||"")+" "+(e.summary||"")).toLowerCase().includes(q));n+=r.length;return r.length?`<h4>${esc(y)} (${r.length})</h4>`+r.map(row).join(""):""}).join("")||"<p class=m>No match.</p>"};
 inp.oninput=draw;d.addEventListener("toggle",()=>{if(d.open&&!box.innerHTML)draw()})}).catch(()=>{document.getElementById("chg-"+i).innerHTML='<p class="m">Could not load. See <a href="/?tab=regulation">the Regulation tab</a>.</p>'})}
