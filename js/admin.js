// ════════════════════════════════════════════════════════════
// admin.js — SLSSB Admin Panel
// Manages Employees (supervisors) with full CRUD
// ════════════════════════════════════════════════════════════

const API = {
  employees: 'api/employees.php',
  members:   'api/members.php',
};

let employees  = [];
let members    = [];
let editTarget = null;      // { type: 'emp'|'mem', id }
let deleteTarget = null;    // { type, id, name }

// ─────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────
async function init() {
  await Promise.all([loadEmployees(), loadMembers()]);
  renderStats();
  renderEmployeeTable();
  renderMemberTable();
  populateMemberSupFilter();
}

// ─────────────────────────────────────────────
// TAB SWITCH
// ─────────────────────────────────────────────
function switchTab(tab, el) {
  document.querySelectorAll('.admin-tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.admin-section').forEach(s=>s.classList.remove('active'));
  el.classList.add('active');
  document.getElementById('section-'+tab).classList.add('active');
}

// ─────────────────────────────────────────────
// STATS CHIPS
// ─────────────────────────────────────────────
function renderStats() {
  document.getElementById('statEmployees').textContent = employees.length;
  document.getElementById('statMembers').textContent   = members.length;
  const sups = [...new Set(members.map(m=>m.sup_name).filter(Boolean))];
  document.getElementById('statSupervisors').textContent = sups.length;
}

// ─────────────────────────────────────────────
// FETCH
// ─────────────────────────────────────────────
async function loadEmployees() {
  try {
    const res = await fetch(API.employees);
    employees  = await res.json();
  } catch(e) { showToast('❌ Failed to load employees', true); }
}

async function loadMembers() {
  try {
    const res = await fetch(API.members);
    members    = await res.json();
  } catch(e) { showToast('❌ Failed to load members', true); }
}

// ─────────────────────────────────────────────
// EMPLOYEES TABLE
// ─────────────────────────────────────────────
function renderEmployeeTable(q='') {
  const tbody = document.getElementById('empTbody');
  const lower = q.toLowerCase();
  const filtered = employees.filter(e=>
    !lower || e.name.toLowerCase().includes(lower) ||
    (e.email||'').toLowerCase().includes(lower)
  );

  if (!filtered.length) {
    tbody.innerHTML=`<tr class="empty-row"><td colspan="5">No employees found</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered.map(e=>`
    <tr>
      <td style="font-weight:600;">${e.name}</td>
      <td style="color:var(--muted);">${e.email||'—'}</td>
      <td style="color:var(--muted);">${e.phone||'—'}</td>
      <td><span class="badge ${e.member_count>0?'green':''}">${e.member_count}</span></td>
      <td>
        <div class="action-btns">
          <button class="btn-edit" onclick="openEditEmployee(${e.id})">✏️ Edit</button>
          <button class="btn-del"  onclick="openDeleteConfirm('emp',${e.id},'${escHtml(e.name)}')">🗑 Delete</button>
        </div>
      </td>
    </tr>`).join('');
}

function searchEmployees() {
  renderEmployeeTable(document.getElementById('empSearch').value);
}

// ─── Add Employee ────────────────────────────
function openAddEmployee() {
  editTarget = null;
  document.getElementById('empModalTitle').textContent = 'Add Employee';
  document.getElementById('empId').value = '';
  document.getElementById('empOldName').value = '';
  ['empName','empEmail','empPhone'].forEach(id=>document.getElementById(id).value='');
  openModal('empModal');
}

// ─── Edit Employee ───────────────────────────
function openEditEmployee(id) {
  const e = employees.find(x=>x.id===id);
  if (!e) return;
  editTarget = {type:'emp', id};
  document.getElementById('empModalTitle').textContent = 'Edit Employee';
  document.getElementById('empId').value       = id;
  document.getElementById('empOldName').value  = e.name;
  document.getElementById('empName').value     = e.name;
  document.getElementById('empEmail').value    = e.email||'';
  document.getElementById('empPhone').value    = e.phone||'';
  openModal('empModal');
}

async function saveEmployee() {
  const id      = document.getElementById('empId').value;
  const oldName = document.getElementById('empOldName').value;
  const name    = document.getElementById('empName').value.trim();
  const email   = document.getElementById('empEmail').value.trim();
  const phone   = document.getElementById('empPhone').value.trim();

  if (!name) { showToast('❌ Name is required', true); return; }

  try {
    let res;
    if (id) {
      res = await fetch(API.employees+'?id='+id, {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({old_name:oldName, name, email, phone})
      });
    } else {
      res = await fetch(API.employees, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name, email, phone})
      });
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error||'Save failed');

    closeModal('empModal');
    await Promise.all([loadEmployees(), loadMembers()]);
    renderStats();
    renderEmployeeTable();
    renderMemberTable();
    populateMemberSupFilter();
    showToast(id ? '✅ Employee updated!' : '✅ Employee added!');
  } catch(e) { showToast('❌ '+e.message, true); }
}

// ─────────────────────────────────────────────
// MEMBERS TABLE
// ─────────────────────────────────────────────
function populateMemberSupFilter() {
  const sel = document.getElementById('memSupFilter');
  const current = sel.value;
  const sups = [...new Set(members.map(m=>m.sup_name).filter(Boolean))].sort();
  sel.innerHTML = '<option value="">All Supervisors</option>' +
    sups.map(s=>`<option value="${escHtml(s)}"${s===current?' selected':''}>${s}</option>`).join('');
}

function renderMemberTable() {
  const q   = (document.getElementById('memSearch')?.value||'').toLowerCase();
  const sup = document.getElementById('memSupFilter')?.value||'';
  const tbody = document.getElementById('memTbody');

  const filtered = members.filter(m=>
    (!sup || m.sup_name===sup) &&
    (!q ||
      m.name.toLowerCase().includes(q) ||
      m.district.toLowerCase().includes(q) ||
      (m.sup_name||'').toLowerCase().includes(q))
  );

  document.getElementById('memCount').textContent = filtered.length + ' members';

  if (!filtered.length) {
    tbody.innerHTML=`<tr class="empty-row"><td colspan="6">No members found</td></tr>`;
    return;
  }
  tbody.innerHTML = filtered.map(m=>`
    <tr>
      <td style="font-family:'DM Mono',monospace;color:var(--muted);font-size:12px;">${m.no}</td>
      <td style="font-weight:600;">${m.name}</td>
      <td><span class="occ occ-${m.occ}">${m.occ}</span></td>
      <td style="color:var(--muted);">${m.district}</td>
      <td style="color:var(--muted);">${m.sup_name||'—'}</td>
      <td>
        <div class="action-btns">
          <button class="btn-edit" onclick="openEditMember(${m.id})">✏️ Edit</button>
          <button class="btn-del"  onclick="openDeleteConfirm('mem',${m.id},'${escHtml(m.name)}')">🗑 Del</button>
        </div>
      </td>
    </tr>`).join('');
}

function searchMembers() { renderMemberTable(); }
function filterMembersBySup() { renderMemberTable(); }

// ─── Add/Edit Member ─────────────────────────
function openAddMember() {
  editTarget = null;
  document.getElementById('memModalTitle').textContent = 'Add Member';
  document.getElementById('memId').value = '';
  ['memName','memDist','memPhone'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('memOcc').value = 'DO';
  populateMemSupSelect('');
  openModal('memModal');
}

function openEditMember(id) {
  const m = members.find(x=>x.id===id);
  if (!m) return;
  editTarget = {type:'mem', id};
  document.getElementById('memModalTitle').textContent = 'Edit Member';
  document.getElementById('memId').value    = id;
  document.getElementById('memName').value  = m.name;
  document.getElementById('memDist').value  = m.district;
  document.getElementById('memPhone').value = m.phone||'';
  document.getElementById('memOcc').value   = m.occ||'DO';
  populateMemSupSelect(m.sup_name||'');
  openModal('memModal');
}

function populateMemSupSelect(selected) {
  const sel = document.getElementById('memSup');
  const sups = employees.map(e=>e.name).sort();
  sel.innerHTML = '<option value="">— No supervisor —</option>' +
    sups.map(s=>`<option value="${escHtml(s)}"${s===selected?' selected':''}>${s}</option>`).join('');
}

async function saveMember() {
  const id    = document.getElementById('memId').value;
  const name  = document.getElementById('memName').value.trim();
  const dist  = document.getElementById('memDist').value.trim();
  const occ   = document.getElementById('memOcc').value;
  const sup   = document.getElementById('memSup').value.trim();
  const phone = document.getElementById('memPhone').value.trim();

  if (!name || !dist) { showToast('❌ Name and District are required', true); return; }

  try {
    let res;
    if (id) {
      res = await fetch(API.members+'?id='+id, {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name, district:dist, occ, sup_name:sup, phone})
      });
    } else {
      res = await fetch(API.members, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({name, district:dist, occ, sup_name:sup, phone})
      });
    }
    const data = await res.json();
    if (!res.ok) throw new Error(data.error||'Save failed');

    closeModal('memModal');
    await Promise.all([loadMembers()]);
    renderStats();
    renderMemberTable();
    populateMemberSupFilter();
    showToast(id ? '✅ Member updated!' : '✅ Member added!');
  } catch(e) { showToast('❌ '+e.message, true); }
}

// ─────────────────────────────────────────────
// DELETE CONFIRM
// ─────────────────────────────────────────────
function openDeleteConfirm(type, id, name) {
  deleteTarget = {type, id};
  document.getElementById('deleteMsg').textContent =
    `Are you sure you want to delete "${name}"? This action cannot be undone.`;
  if (type==='emp') {
    document.getElementById('deleteMsg').textContent +=
      ' All members assigned to this employee will lose their supervisor.';
  }
  openModal('deleteModal');
}

async function confirmDelete() {
  if (!deleteTarget) return;
  const {type, id} = deleteTarget;
  const url = (type==='emp' ? API.employees : API.members) + '?id=' + id;
  try {
    const res  = await fetch(url, {method:'DELETE'});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error||'Delete failed');

    closeModal('deleteModal');
    deleteTarget = null;
    await Promise.all([loadEmployees(), loadMembers()]);
    renderStats();
    renderEmployeeTable();
    renderMemberTable();
    populateMemberSupFilter();
    showToast('✅ Deleted successfully');
  } catch(e) { showToast('❌ '+e.message, true); }
}

// ─────────────────────────────────────────────
// MODAL HELPERS
// ─────────────────────────────────────────────
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

// Close on overlay click
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
  }
});

// ─────────────────────────────────────────────
// TOAST
// ─────────────────────────────────────────────
function showToast(msg, isError=false) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className   = 'toast' + (isError?' error':'');
  void t.offsetWidth;
  t.classList.add('show');
  setTimeout(()=>t.classList.remove('show'), 2500);
}

// ─────────────────────────────────────────────
// UTIL
// ─────────────────────────────────────────────
function escHtml(str) {
  return (str||'').replace(/'/g,"\\'").replace(/"/g,'&quot;');
}

// ─────────────────────────────────────────────
// START
// ─────────────────────────────────────────────
init();
