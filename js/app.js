// ════════════════════════════════════════════════════════════
// app.js — SLSSB Social Media Checklist (DB-backed)
// ════════════════════════════════════════════════════════════

const API = {
  members:     'api/members.php',
  completions: 'api/completions.php',
  snapshot:    'api/snapshot.php',
  report:      'api/report.php',
};

const PLATFORMS = [
  {key:'fb',label:'Facebook',cls:'fb-btn',color:'#1877F2',dotCls:'dot-fb'},
  {key:'ig',label:'Instagram',cls:'ig-btn',color:'#E1306C',dotCls:'dot-ig'},
  {key:'li',label:'LinkedIn', cls:'li-btn',color:'#0A66C2',dotCls:'dot-li'},
  {key:'yt',label:'YouTube',  cls:'yt-btn',color:'#FF0000',dotCls:'dot-yt'},
];
const ACTIONS       = ['Like','Comment','Share'];
const TOTAL_ACTIONS = 12; // 4 platforms × 3 actions
const TODAY         = new Date().toISOString().slice(0, 10);

let PEOPLE      = [];   // loaded from DB
let checks      = {};   // { no: { platform: { action: bool } } }
let pendingOnly = false;
let activePlat  = 'all';
let activePeriod= 'weekly';
let myPersonNo  = null;
let rptFilter   = 'all';
const MY_NAME_KEY = 'slssb_myname';

// ─────────────────────────────────────────────
// Utility helpers
// ─────────────────────────────────────────────
function getInitials(name) {
  return name.split(/[\s.]+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('');
}
function getAvatarColor(name) {
  const c=['#1877F2','#E1306C','#0A66C2','#FF0000','#8b5cf6','#059669','#d97706','#db2777'];
  let h=0; for(let x of name) h=(h*31+x.charCodeAt(0))&0xFFFFFF;
  return c[Math.abs(h)%c.length];
}
function personDoneCount(no) {
  let d=0;
  PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{if(checks[no]?.[pl.key]?.[a])d++;}));
  return d;
}
function initChecksForPerson(no) {
  if (!checks[no]) checks[no]={};
  PLATFORMS.forEach(pl=>{
    if(!checks[no][pl.key])checks[no][pl.key]={};
    ACTIONS.forEach(a=>{if(checks[no][pl.key][a]===undefined)checks[no][pl.key][a]=false;});
  });
}

function showToast(msg, isError=false) {
  let t = document.getElementById('toast');
  if (!t) { t=document.createElement('div'); t.id='toast'; t.className='toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.className   = 'toast' + (isError?' error':'');
  void t.offsetWidth;
  t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'), 2500);
}

// ─────────────────────────────────────────────
// Bootstrap: load members + today's completions
// ─────────────────────────────────────────────
async function init() {
  document.getElementById('dateBadge').textContent =
    new Date().toLocaleDateString('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});

  try {
    const [membersRes, completionsRes] = await Promise.all([
      fetch(API.members),
      fetch(API.completions + '?date=' + TODAY),
    ]);
    PEOPLE = await membersRes.json();
    const rawChecks = await completionsRes.json();

    // Build full checks structure
    PEOPLE.forEach(p => {
      initChecksForPerson(p.no);
      // Overlay DB data
      if (rawChecks[p.no]) {
        PLATFORMS.forEach(pl => {
          if (rawChecks[p.no][pl.key]) {
            ACTIONS.forEach(a => {
              if (rawChecks[p.no][pl.key][a] !== undefined) {
                checks[p.no][pl.key][a] = rawChecks[p.no][pl.key][a];
              }
            });
          }
        });
      }
    });

    // Populate filter dropdowns
    const sups  = [...new Set(PEOPLE.map(p=>p.sup_name).filter(Boolean))].sort();
    const dists = [...new Set(PEOPLE.map(p=>p.district))].sort();
    const supSel  = document.getElementById('supFilter');
    const distSel = document.getElementById('distFilter');
    sups.forEach(s=>{const o=document.createElement('option');o.value=s;o.textContent=s;supSel.appendChild(o);});
    dists.forEach(d=>{const o=document.createElement('option');o.value=d;o.textContent=d;distSel.appendChild(o);});

    renderAll();
    initMyTasks();
  } catch(e) {
    console.error(e);
    document.getElementById('listContainer').innerHTML =
      '<div class="empty"><div class="empty-icon">⚠️</div><p>Could not connect to database.<br>Ensure PHP server is running.</p></div>';
  }
}

// ─────────────────────────────────────────────
// Save single toggle to DB
// ─────────────────────────────────────────────
async function persistToggle(no, platform, action, done) {
  try {
    await fetch(API.completions, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({no, date: TODAY, platform, action, completed: done}),
    });
  } catch(e) { console.warn('Auto-save failed', e); }
}

// ─────────────────────────────────────────────
// PAGE SWITCH
// ─────────────────────────────────────────────
function switchPage(page, tab) {
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t=>t.classList.remove('active'));
  document.getElementById('page-'+page).classList.add('active');
  tab.classList.add('active');
  if (page==='summary')  renderSummary();
  if (page==='mytasks')  initMyTasks();
  if (page==='report')   renderReport();
  if (page==='editlist') renderEditList();
}

// ─────────────────────────────────────────────
// MY TASKS (Personal View)
// ─────────────────────────────────────────────
function initMyTasks() {
  document.getElementById('myDateBadge').textContent =
    new Date().toLocaleDateString('en-GB',{weekday:'short',day:'2-digit',month:'short',year:'numeric'});

  const saved = localStorage.getItem(MY_NAME_KEY);
  if (saved) {
    const p = PEOPLE.find(x=>x.no==saved);
    if (p) { selectMyName(p); return; }
  }
  renderNameList('');
}

function filterNames() { renderNameList(document.getElementById('nameSearchBox').value); }

function renderNameList(q) {
  const list  = document.getElementById('nameList');
  const lower = q.toLowerCase();
  const filtered = PEOPLE.filter(p =>
    !lower || p.name.toLowerCase().includes(lower) ||
    p.district.toLowerCase().includes(lower) ||
    (p.sup_name||'').toLowerCase().includes(lower)
  );
  if (!filtered.length) {
    list.innerHTML='<div style="text-align:center;color:var(--muted);padding:30px;">No results found</div>';
    return;
  }
  list.innerHTML = filtered.map(p=>{
    const done = personDoneCount(p.no);
    const isDone=done===TOTAL_ACTIONS, isPartial=done>0&&!isDone;
    const statusColor=isDone?'#22c55e':isPartial?'#f59e0b':'var(--muted)';
    return `<div onclick="selectMyName(PEOPLE.find(x=>x.no===${p.no}))"
      style="background:var(--surface);border:1px solid var(--border);border-radius:10px;
             padding:12px 16px;cursor:pointer;display:flex;align-items:center;gap:12px;transition:border-color .2s;"
      onmouseover="this.style.borderColor='#4b5280'"
      onmouseout="this.style.borderColor='var(--border)'">
      <div style="width:36px;height:36px;border-radius:50%;background:${getAvatarColor(p.name)};
                  display:flex;align-items:center;justify-content:center;font-weight:700;font-size:13px;color:#fff;flex-shrink:0;">
        ${getInitials(p.name)}
      </div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:2px;">${p.occ} · ${p.district} · ${p.sup_name||'—'}</div>
      </div>
      <div style="font-family:'DM Mono',monospace;font-size:12px;font-weight:600;color:${statusColor};flex-shrink:0;">
        ${done}/${TOTAL_ACTIONS}
      </div>
    </div>`;
  }).join('');
}

function selectMyName(p) {
  if (!p) return;
  myPersonNo=p.no;
  localStorage.setItem(MY_NAME_KEY, p.no);
  document.getElementById('nameSelectScreen').style.display='none';
  document.getElementById('myTaskScreen').style.display='block';
  const av=document.getElementById('myAvatar');
  av.style.background=getAvatarColor(p.name); av.style.color='#fff';
  av.textContent=getInitials(p.name);
  document.getElementById('myName').textContent=p.name;
  document.getElementById('myMeta').textContent=p.occ+' · '+p.district+' · Supervisor: '+(p.sup_name||'—');
  renderMyTasks(p.no);
}

function clearMyName() {
  myPersonNo=null;
  localStorage.removeItem(MY_NAME_KEY);
  document.getElementById('nameSelectScreen').style.display='block';
  document.getElementById('myTaskScreen').style.display='none';
  document.getElementById('nameSearchBox').value='';
  renderNameList('');
}

function renderMyTasks(no) {
  const list=document.getElementById('myTaskList');
  const platColors={fb:'#1877F2',ig:'#E1306C',li:'#0A66C2',yt:'#FF0000'};
  list.innerHTML=PLATFORMS.map(pl=>{
    const actBtns=ACTIONS.map(a=>{
      const checked=checks[no]?.[pl.key]?.[a]||false;
      return `<button class="action-btn ${pl.cls}${checked?' checked':''}"
        onclick="toggleMy(${no},'${pl.key}','${a}',this)"
        style="flex:1;justify-content:center;padding:12px 8px;font-size:14px;">
        <span class="tick" style="margin-right:4px;">✓</span>${a}
      </button>`;
    }).join('');
    const platDone=ACTIONS.filter(a=>checks[no]?.[pl.key]?.[a]).length;
    return `<div style="background:var(--surface);border:1px solid var(--border);border-radius:12px;overflow:hidden;">
      <div style="padding:12px 16px;display:flex;align-items:center;gap:10px;border-bottom:1px solid var(--border);">
        <div style="width:10px;height:10px;border-radius:50%;background:${platColors[pl.key]};"></div>
        <div style="font-size:14px;font-weight:700;">${pl.label}</div>
        <div style="margin-left:auto;font-family:'DM Mono',monospace;font-size:12px;
          color:${platDone===3?'#22c55e':'var(--muted)'};">${platDone}/3</div>
      </div>
      <div style="padding:12px 16px;"><div style="display:flex;gap:8px;">${actBtns}</div></div>
    </div>`;
  }).join('');
  updateMyProgress(no);
}

async function toggleMy(no, plat, action, btn) {
  checks[no][plat][action]=!checks[no][plat][action];
  btn.classList.toggle('checked',checks[no][plat][action]);
  await persistToggle(no, plat, action, checks[no][plat][action]);
  updateMyProgress(no);
  renderMyTasks(no);
  const card=document.getElementById('card-'+no);
  if(card){
    const done=personDoneCount(no);
    card.classList.remove('done','partial');
    if(done===TOTAL_ACTIONS)card.classList.add('done');
    else if(done>0)card.classList.add('partial');
    const pill=card.querySelector('.status-pill');
    if(pill)pill.textContent=done+'/'+TOTAL_ACTIONS;
  }
  updateStats();
}

function updateMyProgress(no) {
  const done=personDoneCount(no), pct=Math.round(done/TOTAL_ACTIONS*100);
  document.getElementById('myProgressBar').style.width=pct+'%';
  document.getElementById('myProgressText').textContent=done+' / '+TOTAL_ACTIONS+' tasks';
  document.getElementById('myProgressPct').textContent=pct+'%';
}

async function saveMyTasks() {
  await saveDay();
  const btn=document.querySelector('#myTaskScreen button[onclick="saveMyTasks()"]');
  if(btn){btn.textContent='✅ Saved!';setTimeout(()=>btn.textContent='💾 Save My Tasks',1800);}
}

// ─────────────────────────────────────────────
// CHECKLIST RENDER
// ─────────────────────────────────────────────
function renderAll() {
  const q     =document.getElementById('searchBox').value.toLowerCase();
  const supF  =document.getElementById('supFilter').value;
  const distF =document.getElementById('distFilter').value;
  const filtered=PEOPLE.filter(p=>{
    if(supF && p.sup_name!==supF) return false;
    if(distF && p.district!==distF) return false;
    if(q && !p.name.toLowerCase().includes(q) && !p.district.toLowerCase().includes(q)) return false;
    if(pendingOnly && personDoneCount(p.no)===TOTAL_ACTIONS) return false;
    return true;
  });
  const container=document.getElementById('listContainer');
  container.innerHTML='';
  if(!filtered.length){
    container.innerHTML='<div class="empty"><div class="empty-icon">🔍</div><p>No results found</p></div>';
  } else {
    filtered.forEach(p=>container.appendChild(buildCard(p)));
  }
  updateStats();
}

function buildCard(p) {
  const done=personDoneCount(p.no), isDone=done===TOTAL_ACTIONS, isPartial=done>0&&!isDone;
  const card=document.createElement('div');
  card.className='person-card'+(isDone?' done':(isPartial?' partial':''));
  card.id='card-'+p.no;
  const platsToShow=activePlat==='all'?PLATFORMS:PLATFORMS.filter(pl=>pl.key===activePlat);
  let bodyHTML='';
  platsToShow.forEach(pl=>{
    const actionsHTML=ACTIONS.map(a=>{
      const checked=checks[p.no]?.[pl.key]?.[a]||false;
      return `<button class="action-btn ${pl.cls}${checked?' checked':''}" onclick="toggle(${p.no},'${pl.key}','${a}',this)">
        <span class="tick">✓</span>${a}</button>`;
    }).join('');
    bodyHTML+=`<div class="plat-section"><div class="plat-label"><span class="dot ${pl.dotCls}"></span>${pl.label}</div><div class="actions-row">${actionsHTML}</div></div>`;
  });
  card.innerHTML=`
    <div class="card-top" onclick="toggleCard(${p.no})">
      <div class="avatar" style="background:${getAvatarColor(p.name)}">${getInitials(p.name)}</div>
      <div class="card-info">
        <div class="card-name">${p.name}</div>
        <div class="card-meta">${p.occ} · ${p.district} · ${p.sup_name||'—'}</div>
      </div>
      <div class="card-status">
        <span class="status-pill">${done}/${TOTAL_ACTIONS}</span>
        <span class="chevron">▼</span>
      </div>
    </div>
    <div class="card-body">${bodyHTML}</div>`;
  return card;
}

function toggleCard(no){document.getElementById('card-'+no).classList.toggle('open');}

async function toggle(no, plat, action, btn) {
  checks[no][plat][action]=!checks[no][plat][action];
  btn.classList.toggle('checked',checks[no][plat][action]);
  const done=personDoneCount(no), card=document.getElementById('card-'+no);
  card.classList.remove('done','partial');
  if(done===TOTAL_ACTIONS)card.classList.add('done');
  else if(done>0)card.classList.add('partial');
  const pill=card.querySelector('.status-pill');
  if(pill)pill.textContent=done+'/'+TOTAL_ACTIONS;
  updateStats();
  await persistToggle(no, plat, action, checks[no][plat][action]);
}

function updateStats() {
  let fb=0,ig=0,li=0,yt=0,full=0;
  PEOPLE.forEach(p=>{
    let d=0;
    PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{
      if(checks[p.no]?.[pl.key]?.[a]){d++;
        if(pl.key==='fb')fb++;if(pl.key==='ig')ig++;
        if(pl.key==='li')li++;if(pl.key==='yt')yt++;
      }
    }));
    if(d===TOTAL_ACTIONS)full++;
  });
  document.getElementById('fbCount').textContent=fb;
  document.getElementById('igCount').textContent=ig;
  document.getElementById('liCount').textContent=li;
  document.getElementById('ytCount').textContent=yt;
  document.getElementById('fullCount').textContent=full;
  const pct=Math.round(full/(PEOPLE.length||1)*100);
  document.getElementById('progressBar').style.width=pct+'%';
  document.getElementById('progressText').textContent=full+' / '+PEOPLE.length+' completed';
  document.getElementById('progressPct').textContent=pct+'%';
}

function applyFilters(){renderAll();}
function togglePending(){pendingOnly=!pendingOnly;document.getElementById('pendingBtn').classList.toggle('active',pendingOnly);renderAll();}
function setPlatTab(el){document.querySelectorAll('.plat-tab').forEach(t=>t.classList.remove('active'));el.classList.add('active');activePlat=el.dataset.p;renderAll();}

function confirmReset(){
  if(!confirm('Reset ALL checks for today?'))return;
  PEOPLE.forEach(p=>{PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{checks[p.no][pl.key][a]=false;}));});
  // Persist bulk reset
  fetch(API.completions+'?bulk=1',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({date:TODAY,checks})});
  renderAll();
}

// ─────────────────────────────────────────────
// SAVE DAY TO DB SNAPSHOT
// ─────────────────────────────────────────────
async function saveDay() {
  let fb=0,ig=0,li=0,yt=0,full=0;
  const supData={};
  PEOPLE.forEach(p=>{
    let d=0;
    PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{
      if(checks[p.no]?.[pl.key]?.[a]){d++;
        if(pl.key==='fb')fb++;if(pl.key==='ig')ig++;
        if(pl.key==='li')li++;if(pl.key==='yt')yt++;
      }
    }));
    if(d===TOTAL_ACTIONS){full++;
      if(!supData[p.sup_name])supData[p.sup_name]=0;
      supData[p.sup_name]++;
    }
  });

  try {
    // Save completions bulk first
    await fetch(API.completions+'?bulk=1',{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({date:TODAY,checks})});
    // Then save snapshot
    await fetch(API.snapshot,{method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({date:TODAY,fb,ig,li,yt,full,supData})});
    showToast('✅ Saved to database!');
    const btn=document.querySelector('.save-btn');
    if(btn){btn.textContent='✅ Saved!';setTimeout(()=>btn.textContent='💾 Save Day',1500);}
  } catch(e) {
    showToast('❌ Save failed — check server', true);
  }
}

// ─────────────────────────────────────────────
// EDIT NAME LIST
// ─────────────────────────────────────────────
function renderEditList() {
  const q=(document.getElementById('editSearch')?.value||'').toLowerCase();
  const filtered=PEOPLE.filter(p=>
    !q||p.name.toLowerCase().includes(q)||p.district.toLowerCase().includes(q)||(p.sup_name||'').toLowerCase().includes(q)
  );
  document.getElementById('editPeopleList').innerHTML=filtered.map(p=>
    `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:11px 14px;display:flex;align-items:center;gap:10px;">
      <div style="width:34px;height:34px;border-radius:50%;background:${getAvatarColor(p.name)};display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;color:#fff;flex-shrink:0;">${getInitials(p.name)}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;">${p.name}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:1px;">${p.occ} · ${p.district} · ${p.sup_name||'—'}</div>
      </div>
      <button onclick="editPerson(${p.id})" style="background:var(--surface2);border:1px solid var(--border);border-radius:6px;padding:5px 10px;color:var(--muted);font-size:12px;cursor:pointer;margin-right:4px;">Edit</button>
      <button onclick="deletePerson(${p.id})" style="background:#2d1a1a;border:1px solid #5c2626;border-radius:6px;padding:5px 10px;color:#f87171;font-size:12px;cursor:pointer;">Del</button>
    </div>`
  ).join('');
}

function showAddForm() {
  document.getElementById('editFormTitle').textContent='Add new person';
  document.getElementById('efId').value='';
  ['efName','efDist','efSup','efPhone'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('efOcc').value='DO';
  document.getElementById('editForm').style.display='block';
  document.getElementById('efName').focus();
}

function editPerson(id) {
  const p=PEOPLE.find(x=>x.id===id);
  if(!p)return;
  document.getElementById('editFormTitle').textContent='Edit: '+p.name;
  document.getElementById('efId').value=id;
  document.getElementById('efName').value=p.name;
  document.getElementById('efDist').value=p.district;
  document.getElementById('efSup').value=p.sup_name||'';
  document.getElementById('efPhone').value=p.phone||'';
  document.getElementById('efOcc').value=p.occ||'DO';
  document.getElementById('editForm').style.display='block';
  document.getElementById('efName').focus();
}

function cancelEdit(){document.getElementById('editForm').style.display='none';}

async function savePerson() {
  const name=document.getElementById('efName').value.trim();
  const dist=document.getElementById('efDist').value.trim();
  if(!name||!dist){alert('Name and District are required!');return;}

  const id    = document.getElementById('efId').value;
  const occ   = document.getElementById('efOcc').value;
  const sup   = document.getElementById('efSup').value.trim();
  const phone = document.getElementById('efPhone').value.trim();
  const body  = JSON.stringify({name,district:dist,occ,sup_name:sup,phone});

  try {
    let res;
    if(id){
      res=await fetch(API.members+'?id='+id,{method:'PUT',headers:{'Content-Type':'application/json'},body});
    } else {
      res=await fetch(API.members,{method:'POST',headers:{'Content-Type':'application/json'},body});
    }
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Save failed');

    // Refresh people from DB
    const r=await fetch(API.members);
    PEOPLE=await r.json();
    PEOPLE.forEach(p=>initChecksForPerson(p.no));

    document.getElementById('editForm').style.display='none';
    renderEditList();
    showToast(id?'✅ Updated!':'✅ Added!');
  } catch(e){showToast('❌ '+e.message,true);}
}

async function deletePerson(id) {
  if(!confirm('Delete this person? This cannot be undone.'))return;
  try {
    const res=await fetch(API.members+'?id='+id,{method:'DELETE'});
    const data=await res.json();
    if(!res.ok)throw new Error(data.error||'Delete failed');
    PEOPLE=PEOPLE.filter(x=>x.id!==id);
    renderEditList();
    showToast('✅ Deleted');
  } catch(e){showToast('❌ '+e.message,true);}
}

// ─────────────────────────────────────────────
// DAILY REPORT
// ─────────────────────────────────────────────
function setRptFilter(f) {
  rptFilter=f;
  document.querySelectorAll('[id^="rf"]').forEach(b=>{b.style.background='var(--surface2)';b.style.color='var(--muted)';});
  const active=document.getElementById('rf'+f.charAt(0).toUpperCase()+f.slice(1));
  if(active){active.style.background='var(--fb)';active.style.color='#fff';}
  renderReportMemberList();
}

async function renderReport() {
  const d=new Date();
  document.getElementById('rptTitle').textContent='Daily Report — '+d.toLocaleDateString('en-GB',{day:'2-digit',month:'long',year:'numeric'});
  document.getElementById('rptDate').textContent=d.toLocaleDateString('en-GB',{weekday:'long'});
  // Use in-memory checks (same as already loaded)
  renderReportFromChecks();
}

function renderReportFromChecks() {
  let fb=0,ig=0,li=0,yt=0,full=0,partial=0;
  PEOPLE.forEach(p=>{
    const d=personDoneCount(p.no);
    if(d===TOTAL_ACTIONS)full++;
    else if(d>0)partial++;
    PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{
      if(checks[p.no]?.[pl.key]?.[a]){
        if(pl.key==='fb')fb++;if(pl.key==='ig')ig++;
        if(pl.key==='li')li++;if(pl.key==='yt')yt++;
      }
    }));
  });
  const total=PEOPLE.length, pending=total-full-partial;
  const cards=[
    {label:'Total members',val:total,color:'#60a5fa'},
    {label:'Fully completed',val:full,color:'#4ade80'},
    {label:'In progress',val:partial,color:'#fbbf24'},
    {label:'Not started',val:pending,color:'#f87171'},
    {label:'Completion rate',val:Math.round(full/total*100)+'%',color:'#a78bfa'},
    {label:'Total actions',val:fb+ig+li+yt,color:'#34d399'},
  ];
  document.getElementById('rptStatCards').style.gridTemplateColumns='repeat(3,1fr)';
  document.getElementById('rptStatCards').innerHTML=cards.map(c=>
    `<div style="background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:12px 14px;">
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;margin-bottom:6px;">${c.label}</div>
      <div style="font-size:22px;font-weight:700;font-family:'DM Mono',monospace;color:${c.color};">${c.val}</div>
    </div>`
  ).join('');

  document.getElementById('rptPlatBreakdown').innerHTML=
    '<div style="font-size:13px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.6px;margin-bottom:12px;">Platform actions</div>'+
    [{k:'fb',l:'Facebook',c:'#1877F2',v:fb},{k:'ig',l:'Instagram',c:'#E1306C',v:ig},{k:'li',l:'LinkedIn',c:'#0A66C2',v:li},{k:'yt',l:'YouTube',c:'#FF0000',v:yt}].map(p=>{
      const max=Math.max(fb,ig,li,yt,1), w=Math.round(p.v/max*100);
      return `<div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;">
        <div style="width:9px;height:9px;border-radius:50%;background:${p.c};flex-shrink:0;"></div>
        <div style="font-size:13px;width:80px;flex-shrink:0;">${p.l}</div>
        <div style="flex:1;height:20px;background:var(--surface2);border-radius:4px;overflow:hidden;">
          <div style="height:100%;background:${p.c};width:${w}%;border-radius:4px;display:flex;align-items:center;padding-left:6px;">
            ${w>15?`<span style="font-size:11px;color:#fff;font-weight:600;">${p.v}</span>`:''}
          </div>
        </div>
        <div style="font-size:12px;font-family:DM Mono,monospace;color:var(--muted);width:30px;text-align:right;">${p.v}</div>
      </div>`;
    }).join('');

  const supMap={};
  PEOPLE.forEach(p=>{
    const s=p.sup_name||'—';
    if(!supMap[s])supMap[s]={total:0,done:0,fb:0,ig:0,li:0,yt:0};
    supMap[s].total++;
    const dc=personDoneCount(p.no);
    if(dc===TOTAL_ACTIONS)supMap[s].done++;
    PLATFORMS.forEach(pl=>ACTIONS.forEach(a=>{if(checks[p.no]?.[pl.key]?.[a])supMap[s][pl.key]++;}));
  });
  const rows=Object.entries(supMap).sort((a,b)=>b[1].done-a[1].done).map(([sup,d])=>{
    const pct=Math.round(d.done/d.total*100);
    return `<tr style="border-top:1px solid var(--border);">
      <td style="padding:9px 14px;font-size:13px;font-weight:600;">${sup}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:var(--muted);">${d.total}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:#4ade80;">${d.done}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:#1877F2;">${d.fb}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:#E1306C;">${d.ig}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:#0A66C2;">${d.li}</td>
      <td style="padding:9px 14px;font-size:12px;text-align:center;color:#FF0000;">${d.yt}</td>
      <td style="padding:9px 14px;">
        <div style="font-size:12px;font-weight:600;color:${pct===100?'#4ade80':pct>50?'#fbbf24':'#f87171'};">${pct}%</div>
        <div style="height:3px;background:var(--surface2);border-radius:2px;margin-top:3px;">
          <div style="height:100%;background:${pct===100?'#22c55e':pct>50?'#f59e0b':'#ef4444'};width:${pct}%;border-radius:2px;"></div>
        </div>
      </td>
    </tr>`;
  }).join('');
  document.getElementById('rptSupTable').innerHTML=`
    <table style="width:100%;border-collapse:collapse;">
      <thead><tr style="background:var(--surface2);">
        <th style="padding:9px 14px;text-align:left;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;">Supervisor</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:var(--muted);">Team</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:#4ade80;">Done</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:#1877F2;">FB</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:#E1306C;">IG</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:#0A66C2;">LI</th>
        <th style="padding:9px 14px;text-align:center;font-size:11px;color:#FF0000;">YT</th>
        <th style="padding:9px 14px;text-align:left;font-size:11px;color:var(--muted);">% Done</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;

  renderReportMemberList();
}

function renderReportMemberList() {
  let filtered=PEOPLE;
  if(rptFilter==='done')filtered=PEOPLE.filter(p=>personDoneCount(p.no)===TOTAL_ACTIONS);
  else if(rptFilter==='pending')filtered=PEOPLE.filter(p=>personDoneCount(p.no)<TOTAL_ACTIONS);
  document.getElementById('rptMemberList').innerHTML=filtered.map((p,i)=>{
    const d=personDoneCount(p.no), isDone=d===TOTAL_ACTIONS, isPartial=d>0&&!isDone;
    const bg=isDone?'#0d2e14':isPartial?'#2a1d00':'var(--surface)';
    const tc=isDone?'#4ade80':isPartial?'#fbbf24':'var(--muted)';
    const platIcons=PLATFORMS.map(pl=>{
      const plDone=ACTIONS.filter(a=>checks[p.no]?.[pl.key]?.[a]).length;
      const col=plDone===3?({fb:'#1877F2',ig:'#E1306C',li:'#0A66C2',yt:'#FF0000'}[pl.key]):'var(--border)';
      return `<span style="width:20px;height:20px;border-radius:4px;background:${col};display:inline-flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;color:#fff;">${pl.label.slice(0,2).toUpperCase()}</span>`;
    }).join('');
    return `<div style="display:flex;align-items:center;gap:10px;padding:9px 14px;background:${bg};border-top:${i>0?'1px solid var(--border)':'none'};">
      <div style="font-size:12px;color:var(--muted);width:24px;text-align:right;font-family:'DM Mono',monospace;">${p.no}</div>
      <div style="flex:1;min-width:0;">
        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${p.name}</div>
        <div style="font-size:11px;color:var(--muted);margin-top:1px;">${p.occ} · ${p.district}</div>
      </div>
      <div style="display:flex;gap:3px;">${platIcons}</div>
      <div style="font-family:'DM Mono',monospace;font-size:12px;font-weight:600;color:${tc};width:32px;text-align:right;">${d}/12</div>
    </div>`;
  }).join('');
}

function exportReportPDF(){window.print();}

function exportReportExcel() {
  const d=new Date(), dateStr=d.toLocaleDateString('en-GB');
  let html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
  <head><meta charset="UTF-8"><style>td,th{font-family:Arial;font-size:11pt;padding:6px 10px;border:1px solid #ccc;}
  .h{background:#1A73E8;color:#fff;font-weight:bold;}.g{background:#F8F9FA;}.done{background:#dcfce7;}.part{background:#fef3c7;}</style>
  </head><body><table>
  <tr><td class="h" colspan="10">SLSSB Daily Report — ${dateStr}</td></tr>
  <tr><td colspan="10"></td></tr>
  <tr class="h"><td>#</td><td>Name</td><td>Occ</td><td>District</td><td>Supervisor</td><td>Facebook</td><td>Instagram</td><td>LinkedIn</td><td>YouTube</td><td>Status</td></tr>`;
  PEOPLE.forEach((p,i)=>{
    const done=personDoneCount(p.no);
    const fb=ACTIONS.filter(a=>checks[p.no]?.['fb']?.[a]).length;
    const ig=ACTIONS.filter(a=>checks[p.no]?.['ig']?.[a]).length;
    const li=ACTIONS.filter(a=>checks[p.no]?.['li']?.[a]).length;
    const yt=ACTIONS.filter(a=>checks[p.no]?.['yt']?.[a]).length;
    const cls=done===12?'done':done>0?'part':'';
    const status=done===12?'Completed':done>0?'In Progress':'Pending';
    html+=`<tr class="${cls} ${i%2===0?'g':''}">
      <td>${p.no}</td><td>${p.name}</td><td>${p.occ}</td><td>${p.district}</td><td>${p.sup_name||'—'}</td>
      <td style="text-align:center;">${fb}/3</td><td style="text-align:center;">${ig}/3</td>
      <td style="text-align:center;">${li}/3</td><td style="text-align:center;">${yt}/3</td>
      <td>${status}</td></tr>`;
  });
  html+=`</table></body></html>`;
  const blob=new Blob([html],{type:'application/vnd.ms-excel;charset=utf-8'});
  const url=URL.createObjectURL(blob), a=document.createElement('a');
  a.href=url; a.download='SLSSB_Daily_Report_'+new Date().toISOString().slice(0,10)+'.xls';
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

// ─────────────────────────────────────────────
// SUMMARY (from DB snapshots)
// ─────────────────────────────────────────────
function setPeriod(p,tab){
  activePeriod=p;
  document.querySelectorAll('.period-tab').forEach(t=>t.classList.remove('active'));
  tab.classList.add('active');
  renderSummary();
}

function getWeekKey(dateStr){const d=new Date(dateStr);const day=d.getDay()||7;d.setDate(d.getDate()-day+1);return d.toISOString().slice(0,10);}
function getMonthKey(dateStr){return dateStr.slice(0,7);}
function fmtWeek(key){const d=new Date(key);const end=new Date(d);end.setDate(d.getDate()+6);const fmt=dt=>dt.toLocaleDateString('en-GB',{day:'2-digit',month:'short'});return fmt(d)+' – '+fmt(end);}
function fmtMonth(key){return new Date(key+'-01').toLocaleDateString('en-GB',{month:'long',year:'numeric'});}

async function renderSummary() {
  const container=document.getElementById('summaryContent');
  container.innerHTML='<div class="loading"><div class="spinner"></div><p>Loading...</p></div>';
  try {
    const res=await fetch(API.snapshot);
    const history=await res.json();

    if(!history.length){
      container.innerHTML=`<div class="no-data"><div class="no-data-icon">📭</div>
        <p>No saved data yet.</p>
        <p style="font-size:12px;margin-top:8px;color:var(--muted)">Fill the checklist and click <strong>💾 Save Day</strong> each day.</p>
      </div>`;
      return;
    }

    // Group into weeks/months
    const groups={};
    history.forEach(entry=>{
      const key=activePeriod==='weekly'?getWeekKey(entry.date):getMonthKey(entry.date);
      if(!groups[key])groups[key]={key,days:[],fb:0,ig:0,li:0,yt:0,full:0,supData:{}};
      const g=groups[key];
      g.days.push(entry.date);
      g.fb+=entry.fb_total;g.ig+=entry.ig_total;g.li+=entry.li_total;g.yt+=entry.yt_total;g.full+=entry.fully_completed;
      Object.entries(entry.sup_data||{}).forEach(([sup,cnt])=>{g.supData[sup]=(g.supData[sup]||0)+cnt;});
    });
    const sorted=Object.values(groups).sort((a,b)=>b.key.localeCompare(a.key));
    const total=PEOPLE.length||152;

    let html='';
    sorted.forEach(g=>{
      const label=activePeriod==='weekly'?fmtWeek(g.key):fmtMonth(g.key);
      const daysCount=g.days.length, totalActions=g.fb+g.ig+g.li+g.yt;
      const avgFull=daysCount?Math.round(g.full/daysCount):0;
      const pct=Math.round(g.full/(total*daysCount||1)*100);
      const supRows=Object.entries(g.supData).sort((a,b)=>b[1]-a[1]).map(([sup,cnt])=>{
        const supSize=PEOPLE.filter(p=>p.sup_name===sup).length||1;
        const supPct=Math.round(cnt/(supSize*daysCount||1)*100);
        return `<tr><td>${sup}</td><td style="color:var(--muted);font-size:11px;">${supSize}</td>
          <td style="font-family:'DM Mono',monospace;font-weight:600;">${cnt}</td>
          <td><div style="font-size:12px;font-family:'DM Mono',monospace;">${supPct}%</div>
          <div class="pct-bar"><div class="pct-fill" style="width:${supPct}%"></div></div></td></tr>`;
      }).join('');

      const historyMap={};
      history.forEach(e=>historyMap[e.date]=e);

      html+=`<div style="margin-bottom:24px;">
        <div style="font-size:15px;font-weight:700;margin-bottom:14px;display:flex;align-items:center;gap:10px;">
          <span>${label}</span>
          <span style="font-size:11px;color:var(--muted);background:var(--surface2);padding:3px 8px;border-radius:20px;">${daysCount} day${daysCount!==1?'s':''}</span>
        </div>
        <div class="stat-cards">
          <div class="stat-card"><div class="sc-label">Fully Completed</div><div class="sc-val" style="color:var(--green)">${g.full}</div><div class="sc-sub">${pct}% of team-days</div></div>
          <div class="stat-card"><div class="sc-label">Total Actions</div><div class="sc-val">${totalActions.toLocaleString()}</div><div class="sc-sub">Like + Comment + Share</div></div>
          <div class="stat-card"><div class="sc-label">Avg / Day</div><div class="sc-val" style="color:var(--amber)">${avgFull}</div><div class="sc-sub">people completed</div></div>
          <div class="stat-card"><div class="sc-label">Best Platform</div>
            <div class="sc-val" style="font-size:20px;">${g.fb>=g.ig&&g.fb>=g.li&&g.fb>=g.yt?'<span style="color:#1877F2">FB</span>':g.ig>=g.li&&g.ig>=g.yt?'<span style="color:#E1306C">IG</span>':g.li>=g.yt?'<span style="color:#0A66C2">LI</span>':'<span style="color:#FF0000">YT</span>'}</div>
            <div class="sc-sub">most actions</div></div>
        </div>
        <div class="chart-section"><div class="chart-title">Daily Completions</div><div class="bar-chart">
          ${g.days.map(d=>{const e=historyMap[d];if(!e)return'';const w=Math.round((e.fully_completed/total)*100);
            const shortDate=new Date(d).toLocaleDateString('en-GB',{day:'2-digit',month:'short'});
            return`<div class="bar-row"><div class="bar-label">${shortDate}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${w}%;background:linear-gradient(90deg,#22c55e,#16a34a);"><span>${e.fully_completed}</span></div></div>
              <div class="bar-count">${w}%</div></div>`;}).join('')}
        </div></div>
        <div class="plat-breakdown">
          ${[{k:'fb',l:'Facebook',c:'#1877F2',v:g.fb},{k:'ig',l:'Instagram',c:'#E1306C',v:g.ig},{k:'li',l:'LinkedIn',c:'#0A66C2',v:g.li},{k:'yt',l:'YouTube',c:'#FF0000',v:g.yt}].map(pl=>`
          <div class="pb-card"><div class="pb-top"><span class="pb-dot" style="background:${pl.c}"></span><span class="pb-name">${pl.l}</span></div>
          <div class="pb-actions"><div class="pb-action"><span class="pb-action-name">Total</span><span class="pb-action-val" style="color:${pl.c}">${pl.v}</span></div>
          <div class="pb-action"><span class="pb-action-name">/ day</span><span class="pb-action-val">${daysCount?Math.round(pl.v/daysCount):0}</span></div></div></div>`).join('')}
        </div>
        <div class="sup-table-wrap"><table class="sup-table"><thead><tr>
          <th>Supervisor</th><th>Team</th><th>Done</th><th>% Complete</th>
        </tr></thead><tbody>${supRows}</tbody></table></div>
      </div>`;
    });
    container.innerHTML=html;
  } catch(e){ container.innerHTML='<div class="no-data"><div class="no-data-icon">⚠️</div><p>Could not load summary data.</p></div>'; }
}

async function exportToExcel() {
  try {
    const res=await fetch(API.snapshot);
    const history=await res.json();
    if(!history.length){alert('No saved data yet.\nFill the checklist and click Save Day first.');return;}
    const periodLabel=activePeriod==='weekly'?'Weekly':'Monthly';
    const exportDate=new Date().toLocaleDateString('en-GB');
    const groups={};
    history.forEach(entry=>{
      const key=activePeriod==='weekly'?getWeekKey(entry.date):getMonthKey(entry.date);
      if(!groups[key])groups[key]={key,days:[],fb:0,ig:0,li:0,yt:0,full:0,supData:{}};
      const g=groups[key];
      g.days.push(entry.date);
      g.fb+=entry.fb_total;g.ig+=entry.ig_total;g.li+=entry.li_total;g.yt+=entry.yt_total;g.full+=entry.fully_completed;
      Object.entries(entry.sup_data||{}).forEach(([sup,cnt])=>{g.supData[sup]=(g.supData[sup]||0)+cnt;});
    });
    const sorted=Object.values(groups).sort((a,b)=>b.key.localeCompare(a.key));
    const histMap={};history.forEach(e=>histMap[e.date]=e);
    const total=PEOPLE.length||152;

    let html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="UTF-8"><style>td,th{font-family:Arial;font-size:11pt;padding:6px 10px;border:1px solid #ccc;}
    .hdr{background:#1A73E8;color:#fff;font-weight:bold;}.sub{background:#E8F0FE;font-weight:bold;}
    .grp{background:#F8F9FA;}.num{text-align:center;}.title{font-size:14pt;font-weight:bold;color:#1A73E8;border:none;}</style></head><body>
    <table><tr><td class="title" colspan="10">SLSSB Social Media ${periodLabel} Summary — Exported: ${exportDate}</td></tr>
    <tr><td colspan="10" style="border:none;height:10px;"></td></tr>`;
    sorted.forEach(g=>{
      const label=activePeriod==='weekly'?fmtWeek(g.key):fmtMonth(g.key);
      const daysCount=g.days.length, totalActions=g.fb+g.ig+g.li+g.yt;
      const avgFull=daysCount?Math.round(g.full/daysCount):0;
      const pct=daysCount?(g.full/(total*daysCount)):0;
      html+=`<tr><td class="hdr" colspan="10">${label} (${daysCount} day${daysCount!==1?'s':''})</td></tr>
      <tr class="grp"><td colspan="2">FB Actions</td><td colspan="8" class="num">${g.fb}</td></tr>
      <tr><td colspan="2">IG Actions</td><td colspan="8" class="num">${g.ig}</td></tr>
      <tr class="grp"><td colspan="2">LI Actions</td><td colspan="8" class="num">${g.li}</td></tr>
      <tr><td colspan="2">YT Actions</td><td colspan="8" class="num">${g.yt}</td></tr>
      <tr class="grp"><td colspan="2">Total Actions</td><td colspan="8" class="num">${totalActions}</td></tr>
      <tr><td colspan="2">Fully Completed</td><td colspan="8" class="num">${g.full}</td></tr>
      <tr class="grp"><td colspan="2">Avg / Day</td><td colspan="8" class="num">${avgFull}</td></tr>
      <tr><td colspan="2">Completion Rate</td><td colspan="8" class="num">${(pct*100).toFixed(1)}%</td></tr>
      <tr><td colspan="10" style="border:none;height:16px;"></td></tr>`;
    });
    html+=`</table></body></html>`;
    const blob=new Blob([html],{type:'application/vnd.ms-excel;charset=utf-8'});
    const url=URL.createObjectURL(blob), a=document.createElement('a');
    a.href=url; a.download=`SLSSB_${periodLabel}_Summary_${new Date().toISOString().slice(0,10)}.xls`;
    document.body.appendChild(a);a.click();document.body.removeChild(a);
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  } catch(e){alert('Could not export: '+e.message);}
}

// ─────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────
init();
