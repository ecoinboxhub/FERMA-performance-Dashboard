/* FERMA Dashboard App */
const state = { data: null, charts: {}, dlPage: 1, dlPageSize: 25, stream: 'all', uploads: [], currentRecordType: 'directLabour',
  periodKey: 'all-2023-2026',
  period: { startMonth:10,startYear:2023,endMonth:10,endYear:2026, label:'Oct 2023 - Oct 2026 (Full Period)', years:[2023,2024,2025,2026], note:'' }
};

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const PRESET_PERIODS = {
  'all-2023-2026': { key:'all-2023-2026', label:'Oct 2023 - Oct 2026 (Full Period)', startMonth:10,startYear:2023,endMonth:10,endYear:2026 },
  '2023':          { key:'2023', label:'Jan 2023 - Dec 2023', startMonth:1,startYear:2023,endMonth:12,endYear:2023 },
  '2022-2023':     { key:'2022-2023', label:'Feb 2022 - Dec 2023', startMonth:2,startYear:2022,endMonth:12,endYear:2023 },
  '2024':          { key:'2024', label:'Jan 2024 - Dec 2024', startMonth:1,startYear:2024,endMonth:12,endYear:2024 },
  '2024-jan-may':  { key:'2024-jan-may', label:'Jan 2024 - May 2024', startMonth:1,startYear:2024,endMonth:5,endYear:2024 },
  '2025':          { key:'2025', label:'Jan 2025 - Dec 2025', startMonth:1,startYear:2025,endMonth:12,endYear:2025 },
  '2026':          { key:'2026', label:'Jan 2026 - Oct 2026', startMonth:1,startYear:2026,endMonth:10,endYear:2026 }
};

const fmtN = (n) => Number(n||0).toLocaleString('en-NG', {maximumFractionDigits:2});
const fmtMoney = (n) => {
  const v = Number(n||0); const a=Math.abs(v);
  if (a>=1e12) return 'NGN ' + (v/1e12).toFixed(2)+'T';
  if (a>=1e9) return 'NGN ' + (v/1e9).toFixed(2)+'B';
  if (a>=1e6) return 'NGN ' + (v/1e6).toFixed(2)+'M';
  return 'NGN ' + fmtN(v);
};
const fmtMoneyFull = (n) => 'NGN ' + Number(n||0).toLocaleString('en-NG',{minimumFractionDigits:2,maximumFractionDigits:2});
const pct = (a,b) => b ? ((a/b)*100).toFixed(1)+'%' : '0%';
const safe = (v) => (v===null||v===undefined) ? '' : String(v);
const num = (v) => { const n=Number(v); return isFinite(n)?n:0; };
function esc(v){ return safe(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function trunc(s,n){ s=safe(s); return s.length>n ? s.slice(0,n-1)+'...' : s; }
function pctRate(v){ if(v===null||v===undefined||v==='') return '-'; const n=Number(v); return isFinite(n)? (n*100).toFixed(1)+'%':'-'; }

function palette() {
  return { green:'#1F6B3A', green2:'#3FA86A', orange:'#E67E22', yellow:'#F4C542', teal:'#0F766E', blue:'#3B82F6', red:'#DC2626', gray:'#94A3A0',
    zones:['#1F6B3A','#E67E22','#F4C542','#0F766E','#7C5C2E','#4C8C6A'] };
}
function destroyChart(id){ if(state.charts[id]){ state.charts[id].destroy(); delete state.charts[id]; } }
function makeChart(id, config){
  destroyChart(id);
  const ctx = document.getElementById(id);
  if(!ctx) return null;
  const c = new Chart(ctx, config);
  state.charts[id]=c; return c;
}
const commonOpts = () => ({
  responsive:true, maintainAspectRatio:false,
  plugins:{ legend:{ labels:{ usePointStyle:true, boxWidth:8, font:{family:"'Times New Roman', Times, serif", size:12} } } },
  scales:{ x:{ ticks:{ font:{family:"'Times New Roman', Times, serif"} }, grid:{display:false} }, y:{ ticks:{ font:{family:"'Times New Roman', Times, serif"} }, grid:{color:'#EDF2EE'} } }
});

function monthLabel(m,y){ return MONTHS[(Math.max(1,Math.min(12,Number(m)||1)))-1] + ' ' + y; }
function yearsForRange(sy,sm,ey,em){ const out=[]; for(let y=sy;y<=ey;y++) out.push(y); return out; }
function buildPeriod(startMonth,startYear,endMonth,endYear,key){
  let sm=Number(startMonth)||1, sy=Number(startYear)||2023, em=Number(endMonth)||12, ey=Number(endYear)||2026;
  if (sy>ey || (sy===ey && sm>em)) { const t=[sy,sm]; sy=ey; sm=em; ey=t[0]; em=t[1]; }
  const years=yearsForRange(sy,sm,ey,em);
  const label = monthLabel(sm,sy) + ' - ' + monthLabel(em,ey);
  const notes=[];
  if (sy < 2023) notes.push('No 2022 (or earlier) source records were found in the main inputs; available data starts from 2023.');
  if (ey > 2026 || (ey===2026 && em>10)) notes.push('Data beyond Oct 2026 is not available in the supplied main inputs.');
  const isFullDefault = (sy===2023&&sm===10&&ey===2026&&em===10);
  const hasPartial = (sm!==1 || em!==12) && !isFullDefault;
  if (hasPartial) notes.push('Source data is recorded annually; annual records that fall within the selected years are shown. Month-level granularity is not available in the main inputs.');
  const hasDL = years.some(y=>y>=2023 && y<=2026);
  const hasEastWest = years.some(y=>y>=2023 && y<=2025);
  if (!hasDL) notes.push('No Direct Labour records are available for the selected period.');
  if (!hasEastWest) notes.push('No East/West Operations records are available for the selected period (operations data covers 2023-2025 only).');
  if (years.includes(2026) && hasEastWest) notes.push('East/West Operations 2026 workbook records were not provided in the main inputs; 2026 operations values are shown as not available.');
  return { key:key||'custom', startMonth:sm,startYear:sy,endMonth:em,endYear:ey, years, label, note: notes.join(' ') };
}
function getPeriod(){ return state.period; }
function periodYears(){ return state.period.years; }
function inPeriod(year){ return periodYears().includes(Number(year)); }

function periodQuery(){
  const p=state.period;
  const params = new URLSearchParams();
  params.set('period', state.periodKey || 'custom');
  params.set('startMonth', p.startMonth); params.set('startYear', p.startYear);
  params.set('endMonth', p.endMonth); params.set('endYear', p.endYear);
  params.set('stream', state.stream || 'all');
  const fmt = (document.getElementById('reportFormat')||{}).value || 'agency';
  params.set('format', fmt);
  const pics = (document.getElementById('reportPictures')||{}).value || 'with';
  params.set('pictures', pics);
  return params.toString();
}
function syncPeriodUI(){
  document.querySelectorAll('.period-select').forEach(sel => {
    if (sel.id === 'startMonth' || sel.id==='endMonth' || sel.id==='startYear' || sel.id==='endYear') return;
    // ensure custom option exists
    if (!Array.from(sel.options).some(o=>o.value==='custom')) {
      const o=document.createElement('option'); o.value='custom'; o.textContent='Custom period...'; sel.appendChild(o);
    }
    sel.value = PRESET_PERIODS[state.periodKey] ? state.periodKey : 'custom';
  });
  // custom inputs
  const sm=document.getElementById('startMonth'); if(sm) sm.value=String(state.period.startMonth);
  const sy=document.getElementById('startYear'); if(sy) sy.value=String(state.period.startYear);
  const em=document.getElementById('endMonth'); if(em) em.value=String(state.period.endMonth);
  const ey=document.getElementById('endYear'); if(ey) ey.value=String(state.period.endYear);
  const details=document.getElementById('customPeriodDetails');
  if(details) details.open = (state.periodKey==='custom');

  const label = state.period.label;
  const hero = document.getElementById('heroPeriodLabel'); if(hero) hero.textContent = label.replace('(Full Period)','').trim();
  const ctx = `Showing: ${label}${state.period.note ? ' | Note: ' + state.period.note : ''}`;
  const dashCtx = document.getElementById('dashboardPeriodContext'); if(dashCtx) dashCtx.textContent = ctx;
  const dlCtx = document.getElementById('dlPeriodContext'); if(dlCtx) dlCtx.textContent = ctx;
  // export links
  const q = '?' + periodQuery();
  const docx=document.getElementById('btnDocx'); if(docx) docx.href='/api/export/docx'+q;
  const xlsx=document.getElementById('btnXlsx'); if(xlsx) xlsx.href='/api/export/xlsx'+q;
  const pdf=document.getElementById('btnPdf'); if(pdf) pdf.href='/api/export/pdf'+q;
}
function setPeriodByKey(key){
  if (key === 'custom') {
    state.periodKey = 'custom';
    state.period = buildPeriodFromInputs('custom');
  } else if (PRESET_PERIODS[key]) {
    state.periodKey = key;
    const p = PRESET_PERIODS[key];
    state.period = buildPeriod(p.startMonth,p.startYear,p.endMonth,p.endYear,key);
  } else { return; }
  state.dlPage=1;
  syncPeriodUI();
  renderAll();
}
function buildPeriodFromInputs(key){
  const sm=Number((document.getElementById('startMonth')||{}).value||10);
  const sy=Number((document.getElementById('startYear')||{}).value||2023);
  const em=Number((document.getElementById('endMonth')||{}).value||10);
  const ey=Number((document.getElementById('endYear')||{}).value||2026);
  return buildPeriod(sm,sy,em,ey,key||'custom');
}
function applyCustomPeriod(){
  state.periodKey='custom';
  state.period = buildPeriodFromInputs('custom');
  state.dlPage=1;
  syncPeriodUI();
  renderAll();
}
function setStream(val){
  state.stream = val || 'all';
  syncPeriodUI();
  renderDashboard();
}

async function load(){
  const res = await fetch('/api/data');
  state.data = await res.json();
  initFilters();
  // set default period
  setPeriodByKey('all-2023-2026');
}
function renderAll(){ renderHome(); renderDashboard(); renderDirectLabour(); renderOperations(); renderUnifiedKpis(); renderUploadsUI(); }

function navigate(page){
  document.querySelectorAll('.nav-link').forEach(a=>a.classList.toggle('active', a.dataset.page===page));
  document.querySelectorAll('.page').forEach(p=>p.classList.toggle('active', p.id==='page-'+page));
  const titles = {
    home:['Performance Overview','Federal Emergency Road Maintenance Agency - MD/CEO Performance Report'],
    about:['About FERMA','Mandate, vision, and dashboard overview'],
    dashboard:['Consolidated KPI Dashboard','Performance across Direct Labour, East Operations, and West Operations'],
    'direct-labour':['Direct Labour Projects','Project-level register with filters and status tracking'],
    operations:['East & West Operations','Operational performance from East and West work streams'],
    inputs:['Input & Upload Centre','Add structured performance records, pictures and documents']
  };
  const t=titles[page]||titles.home;
  document.getElementById('pageTitle').textContent=t[0];
  document.getElementById('pageSubtitle').textContent=t[1];
  window.location.hash = page;
  setTimeout(()=>Object.values(state.charts).forEach(c=>{try{c.resize();}catch(e){}}), 60);
}
window.navigate = navigate;

function initFilters(){
  const zones = [...new Set((state.data.directLabour||[]).map(r=>r.zone).filter(Boolean))].sort();
  const zoneOpts = zones.map(z=>`<option value="${esc(z)}">${esc(z)}</option>`).join('');
  const filterZone = document.getElementById('filterZone');
  const dlZone = document.getElementById('dlZone');
  if(filterZone) filterZone.innerHTML = '<option value="all">All Zones</option>'+zoneOpts;
  if(dlZone) dlZone.innerHTML = '<option value="all">All Zones</option>'+zoneOpts;
  populateDlStates();
  document.querySelectorAll('.nav-link').forEach(a=>a.addEventListener('click', (e)=>{e.preventDefault(); navigate(a.dataset.page); document.querySelector('.sidebar').classList.remove('open');}));
  document.getElementById('mobileMenu').addEventListener('click', ()=>document.querySelector('.sidebar').classList.toggle('open'));

  // month/year inputs
  const monthOpts = MONTHS.map((m,i)=>`<option value="${i+1}">${m}</option>`).join('');
  ['startMonth','endMonth'].forEach(id=>{ const el=document.getElementById(id); if(el) el.innerHTML = monthOpts; });
  const yearOpts = [2022,2023,2024,2025,2026].map(y=>`<option value="${y}">${y}</option>`).join('');
  ['startYear','endYear'].forEach(id=>{ const el=document.getElementById(id); if(el) el.innerHTML = yearOpts; });
  const sm=document.getElementById('startMonth'); if(sm) sm.value='10';
  const sy=document.getElementById('startYear'); if(sy) sy.value='2023';
  const em=document.getElementById('endMonth'); if(em) em.value='10';
  const ey=document.getElementById('endYear'); if(ey) ey.value='2026';
  const applyBtn=document.getElementById('applyCustomPeriod'); if(applyBtn) applyBtn.addEventListener('click', applyCustomPeriod);
  const fmt=document.getElementById('reportFormat'); if(fmt) fmt.addEventListener('change', ()=>{ syncPeriodUI(); });
const pics=document.getElementById('reportPictures'); if(pics) pics.addEventListener('change', ()=>{ syncPeriodUI(); });
  initInputCentre();

  document.querySelectorAll('.period-select').forEach(sel=>{
    if (['startMonth','endMonth','startYear','endYear'].includes(sel.id)) return;
    sel.addEventListener('change', (e)=> setPeriodByKey(e.target.value));
  });

  ['filterZone','filterStatus'].forEach(id=>{ const el=document.getElementById(id); if(el) el.addEventListener('change', renderDashboard); });
  const streamEl = document.getElementById('filterStream'); if(streamEl) streamEl.addEventListener('change', (e)=> setStream(e.target.value));
  const reset = document.getElementById('resetFilters');
  if(reset) reset.addEventListener('click', ()=>{ 
    const z=document.getElementById('filterZone'); if(z) z.value='all';
    const s=document.getElementById('filterStatus'); if(s) s.value='all';
    const st=document.getElementById('filterStream'); if(st) st.value='all';
    state.stream='all';
    setPeriodByKey('all-2023-2026');
  });
  ['dlZone','dlState','dlStatus'].forEach(id=>{ const el=document.getElementById(id); if(el) el.addEventListener('change', ()=>{ if(id==='dlZone') populateDlStates(); state.dlPage=1; renderDirectLabour(); }); });
  const dlSearch = document.getElementById('dlSearch'); if(dlSearch) dlSearch.addEventListener('input', ()=>{ state.dlPage=1; renderDirectLabour(); });
  document.getElementById('dlPrev').addEventListener('click', ()=>{ if(state.dlPage>1){state.dlPage--; renderDlTable();} });
  document.getElementById('dlNext').addEventListener('click', ()=>{ state.dlPage++; renderDlTable(); });
  document.querySelectorAll('.tab').forEach(tab=>tab.addEventListener('click', ()=>{
    document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
    document.querySelectorAll('.ops-panel').forEach(p=>p.classList.remove('active'));
    tab.classList.add('active');
    document.getElementById('ops-'+tab.dataset.ops).classList.add('active');
    setTimeout(()=>Object.values(state.charts).forEach(c=>{try{c.resize();}catch(e){}}), 50);
  }));
  const hash = (location.hash||'').replace('#','');
  if(hash && document.getElementById('page-'+hash)) navigate(hash);
}

function populateDlStates(){
  const zoneEl = document.getElementById('dlZone');
  const stateEl = document.getElementById('dlState');
  if(!zoneEl || !stateEl) return;
  const zone = zoneEl.value;
  const states = [...new Set((state.data.directLabour||[]).filter(r=>zone==='all'||r.zone===zone).map(r=>r.state).filter(Boolean))].sort();
  const cur = stateEl.value;
  stateEl.innerHTML = '<option value="all">All States</option>' + states.map(s=>`<option value="${esc(s)}">${esc(s)}</option>`).join('');
  if(states.includes(cur)) stateEl.value = cur;
}

function renderHome(){
  const years = periodYears();
  const dlRows = (state.data.directLabour||[]).filter(r=>years.includes(Number(r.year)));
  const dlCount = dlRows.length;
  const dlApproved = dlRows.reduce((a,r)=>a+num(r.approved),0);
  const dlReleased = dlRows.reduce((a,r)=>a+num(r.released),0);
  const dlCompleted = dlRows.filter(r=>r.status==='Completed').length;

  const ea = (state.data.east.annual||[]).filter(r=>years.includes(Number(r.Year)));
  const wa = (state.data.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined');
  const eastCount = ea.reduce((a,r)=>a+num(r['Contracts Awarded']),0);
  const westCount = wa.reduce((a,r)=>a+num(r['Contracts awarded']),0);
  const eastValue = ea.reduce((a,r)=>a+num(r['Total Contract Value (NGN)']),0);
  const westValue = wa.reduce((a,r)=>a+num(r['Award value (project rows, NGN)']),0);

  document.getElementById('kpiTotalProjects').textContent = fmtN(dlCount + eastCount + westCount);
  document.getElementById('kpiTotalValue').textContent = fmtMoney(dlApproved + eastValue + westValue);
  document.getElementById('kpiCompletion').textContent = pct(dlCompleted, dlCount);
  document.getElementById('kpiCompletionNote').textContent = `${fmtN(dlCompleted)} of ${fmtN(dlCount)} Direct Labour projects`;
  document.getElementById('kpiReleased').textContent = fmtMoney(dlReleased);
  document.getElementById('kpiReleasedNote').textContent = `${pct(dlReleased, dlApproved)} of approved amount`;

  const p = palette();
  makeChart('chartHomeStreams', {
    type:'bar',
    data:{ labels:['Direct Labour','East Operations','West Operations'], datasets:[{label:'Approved / Awarded Value (NGN)', data:[dlApproved, eastValue, westValue], backgroundColor:[p.green,p.orange,p.yellow], borderRadius:6}] },
    options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>' '+fmtMoneyFull(ctx.raw)}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:(v)=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}}
  });

  const byYearMap = {};
  dlRows.forEach(r=>{ const y=Number(r.year); byYearMap[y]=byYearMap[y]||{year:y,count:0,completed:0,inProgress:0,other:0}; byYearMap[y].count++; if(r.status==='Completed') byYearMap[y].completed++; else if(r.status==='In Progress') byYearMap[y].inProgress++; else byYearMap[y].other++; });
  const yearList = years;
  makeChart('chartHomeDlYear', {
    type:'bar',
    data:{ labels: yearList, datasets:[
      {label:'Completed', data:yearList.map(y=>(byYearMap[y]?.completed||0)), backgroundColor:p.green, borderRadius:5},
      {label:'In Progress', data:yearList.map(y=>(byYearMap[y]?.inProgress||0)), backgroundColor:p.orange, borderRadius:5},
      {label:'Other', data:yearList.map(y=>(byYearMap[y]?.other||0)), backgroundColor:'#C9D9D0', borderRadius:5}
    ]},
    options:{...commonOpts(), scales:{x:{stacked:true,grid:{display:false}}, y:{stacked:true,grid:{color:'#EDF2EE'}}}}
  });

  const zoneMap = {};
  dlRows.forEach(r=>{ const z=r.zone||'Unknown'; zoneMap[z]=(zoneMap[z]||0)+num(r.approved); });
  const zLabels = Object.keys(zoneMap).sort((a,b)=>zoneMap[b]-zoneMap[a]);
  makeChart('chartHomeZones', {
    type:'bar',
    data:{ labels: zLabels, datasets:[{label:'Approved (NGN)', data:zLabels.map(z=>zoneMap[z]), backgroundColor:p.zones, borderRadius:6}]},
    options:{...commonOpts(), indexAxis:'y', plugins:{...commonOpts().plugins, legend:{display:false}, tooltip:{callbacks:{label:(ctx)=>' '+fmtMoneyFull(ctx.raw)}}}, scales:{x:{ticks:{callback:(v)=>fmtMoney(v)},grid:{color:'#EDF2EE'}}, y:{grid:{display:false}}}}
  });
}

function getFilteredDL(){
  const years = periodYears();
  const zone = (document.getElementById('filterZone')||{}).value || 'all';
  const status = (document.getElementById('filterStatus')||{}).value || 'all';
  return (state.data.directLabour||[]).filter(r =>
    years.includes(Number(r.year)) &&
    (zone==='all' || r.zone===zone) &&
    (status==='all' || r.status===status)
  );
}

function renderDashboard(){
  const rows = getFilteredDL();
  const years = periodYears();
  const stream = state.stream || 'all';
  const total = rows.length;
  const approved = rows.reduce((a,r)=>a+num(r.approved),0);
  const released = rows.reduce((a,r)=>a+num(r.released),0);
  const completed = rows.filter(r=>r.status==='Completed').length;

  document.getElementById('dKpiProjects').textContent = fmtN(total);
  document.getElementById('dKpiProjectsNote').textContent = `${fmtN(completed)} completed (${pct(completed,total)})`;
  document.getElementById('dKpiApproved').textContent = fmtMoney(approved);
  document.getElementById('dKpiApprovedNote').textContent = `Released: ${fmtMoney(released)}`;

  const ea = (state.data.east.annual||[]).filter(r=>years.includes(Number(r.Year)));
  const wa = (state.data.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined');
  const eastContracts = ea.reduce((a,r)=>a+num(r['Contracts Awarded']),0);
  const westContracts = wa.reduce((a,r)=>a+num(r['Contracts awarded']),0);
  const eastValue = ea.reduce((a,r)=>a+num(r['Total Contract Value (NGN)']),0);
  const westValue = wa.reduce((a,r)=>a+num(r['Award value (project rows, NGN)']),0);
  const eastCert = ea.reduce((a,r)=>a+num(r['Amount Certified (NGN)']),0);
  const westCert = wa.reduce((a,r)=>a+num(r['Certified to date (NGN)']),0);
  const opsContractsTotal = (stream==='dl'?0:(stream==='east'?eastContracts:(stream==='west'?westContracts:eastContracts+westContracts)));
  const opsValueTotal = (stream==='dl'?0:(stream==='east'?eastValue:(stream==='west'?westValue:eastValue+westValue)));
  const opsCertTotal = (stream==='dl'?0:(stream==='east'?eastCert:(stream==='west'?westCert:eastCert+westCert)));
  document.getElementById('dKpiOpsContracts').textContent = fmtN(opsContractsTotal);
  document.getElementById('dKpiOpsContractsNote').textContent = stream==='east'? 'East Operations only' : stream==='west'? 'West Operations only' : `East ${fmtN(eastContracts)} + West ${fmtN(westContracts)}`;
  document.getElementById('dKpiOpsValue').textContent = fmtMoney(opsValueTotal);
  document.getElementById('dKpiOpsValueNote').textContent = `Certified: ${fmtMoney(opsCertTotal)}`;

  // availability note
  const noteEl = document.getElementById('opsAvailabilityNote');
  const noteText = document.getElementById('opsAvailabilityText');
  const notes = [];
  if(state.period.note) notes.push(state.period.note);
  // explicit unavailable markers
  if (stream !== 'dl' && years.length && !years.some(y=>y>=2023 && y<=2025)) notes.push('East/West Operations: no records available for the selected period.');
  if (stream === 'dl') notes.push('Work stream filter applied: showing Direct Labour only. East/West Operations are excluded from this view.');
  if (stream === 'east') notes.push('Work stream filter applied: showing East Operations only.');
  if (stream === 'west') notes.push('Work stream filter applied: showing West Operations only.');
  if(notes.length){ noteEl.style.display='block'; noteText.textContent = notes.join(' '); } else { noteEl.style.display='none'; noteText.textContent=''; }

  const p = palette();
  const zone = (document.getElementById('filterZone')||{}).value || 'all';
  const status = (document.getElementById('filterStatus')||{}).value || 'all';
  const base = (state.data.directLabour||[]).filter(r => years.includes(Number(r.year)) && (zone==='all'||r.zone===zone) && (status==='all'||r.status===status));
  const byY = years.map(y=>{ const rr=base.filter(r=>Number(r.year)===y); return {year:y, approved:rr.reduce((a,r)=>a+num(r.approved),0), released:rr.reduce((a,r)=>a+num(r.released),0)}; });
  makeChart('chartDlTrend', { type:'bar', data:{ labels:years, datasets:[
    {label:'Approved', data:byY.map(x=>x.approved), backgroundColor:p.orange, borderRadius:5},
    {label:'Released', data:byY.map(x=>x.released), backgroundColor:p.green, borderRadius:5}
  ]}, options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>` ${ctx.dataset.label}: ${fmtMoneyFull(ctx.raw)}`}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:v=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}} });

  const statusCounts = {Completed:0,'In Progress':0,Other:0};
  rows.forEach(r=>statusCounts[r.status]=(statusCounts[r.status]||0)+1);
  makeChart('chartDlStatus', { type:'doughnut', data:{ labels:['Completed','In Progress','Other'], datasets:[{data:[statusCounts.Completed,statusCounts['In Progress'],statusCounts.Other], backgroundColor:[p.green,p.orange,'#D7E3DB'], borderWidth:0}] }, options:{responsive:true, maintainAspectRatio:false, plugins:{legend:{position:'bottom'}}} });

  const eaChart = ea.filter(r=>String(r.Year)!=='2026');
  makeChart('chartEastKpi', { type:'bar', data:{ labels:eaChart.map(r=>r.Year), datasets:[
    {label:'Maintained Roads (KM)', data:eaChart.map(r=>num(r['Federal Maintained Roads (KM)'])), backgroundColor:p.green, borderRadius:5, yAxisID:'y'},
    {label:'Potholes Patched (m2)', data:eaChart.map(r=>num(r['Federal Potholes Patched (M2)'])), backgroundColor:p.orange, borderRadius:5, yAxisID:'y1'}
  ]}, options:{responsive:true,maintainAspectRatio:false, plugins:{legend:{position:'bottom'}}, scales:{x:{grid:{display:false}}, y:{type:'linear',position:'left',grid:{color:'#EDF2EE'}, title:{display:true,text:'KM'}}, y1:{type:'linear',position:'right',grid:{drawOnChartArea:false}, title:{display:true,text:'m2'}}}} });

  makeChart('chartWestContracts', { type:'bar', data:{ labels:wa.map(r=>r.Year), datasets:[
    {label:'Award Value', data:wa.map(r=>num(r['Award value (project rows, NGN)'])), backgroundColor:p.teal, borderRadius:5},
    {label:'Certified', data:wa.map(r=>num(r['Certified to date (NGN)'])), backgroundColor:p.yellow, borderRadius:5}
  ]}, options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>` ${ctx.dataset.label}: ${fmtMoneyFull(ctx.raw)}`}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:v=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}} });

  const showDL = stream==='all' || stream==='dl';
  const showEast = stream==='all' || stream==='east';
  const showWest = stream==='all' || stream==='west';
  document.getElementById('chartDlTrend').closest('.panel').style.display = showDL? '':'none';
  document.getElementById('chartDlStatus').closest('.panel').style.display = showDL? '':'none';
  document.getElementById('chartEastKpi').closest('.panel').style.display = showEast? '':'none';
  document.getElementById('chartWestContracts').closest('.panel').style.display = showWest? '':'none';
  // KPI cards visibility
  document.getElementById('dKpiProjects').closest('.kpi-card').style.display = showDL? '':'none';
  document.getElementById('dKpiApproved').closest('.kpi-card').style.display = showDL? '':'none';
  document.getElementById('dKpiOpsContracts').closest('.kpi-card').style.display = (showEast||showWest)? '':'none';
  document.getElementById('dKpiOpsValue').closest('.kpi-card').style.display = (showEast||showWest)? '':'none';

  renderKpiSummaryTable();
}

function renderKpiSummaryTable(){
  const d = state.data;
  const years = periodYears();
  const has = (y) => years.includes(Number(y));
  const val = (y, v) => has(y) ? v : '-';
  const stream = state.stream || 'all';
  const showDL = stream==='all' || stream==='dl';
  const showEast = stream==='all' || stream==='east';
  const showWest = stream==='all' || stream==='west';

  const dlRows = (d.directLabour||[]).filter(r=>years.includes(Number(r.year)));
  const dlBy = {};
  dlRows.forEach(r=>{ const y=String(r.year); dlBy[y]=dlBy[y]||{count:0,approved:0,released:0,completed:0}; dlBy[y].count++; dlBy[y].approved+=num(r.approved); dlBy[y].released+=num(r.released); if(r.status==='Completed') dlBy[y].completed++; });
  const dlTot = {count:dlRows.length, approved:dlRows.reduce((a,r)=>a+num(r.approved),0), released:dlRows.reduce((a,r)=>a+num(r.released),0), completed:dlRows.filter(r=>r.status==='Completed').length};

  const east = (d.east.annual||[]).filter(r=>years.includes(Number(r.Year)));
  const eBy = Object.fromEntries((d.east.annual||[]).map(r=>[String(r.Year), r]));
  const wBy = Object.fromEntries((d.west.annualContracts||[]).map(r=>[String(r.Year), r]));
  const wFed = d.west.kpiFederal||[];
  const wGen = d.west.kpiGeneral||[];
  const findW = (arr, name) => arr.find(r=> (r.indicator||'').toLowerCase().includes(name.toLowerCase())) || {};
  const wTot = {
    contracts: (d.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined').reduce((a,r)=>a+num(r['Contracts awarded']),0),
    award: (d.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined').reduce((a,r)=>a+num(r['Award value (project rows, NGN)']),0),
    cert: (d.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined').reduce((a,r)=>a+num(r['Certified to date (NGN)']),0),
  };
  const eTot = {
    contracts: east.reduce((a,r)=>a+num(r['Contracts Awarded']),0),
    value: east.reduce((a,r)=>a+num(r['Total Contract Value (NGN)']),0),
    cert: east.reduce((a,r)=>a+num(r['Amount Certified (NGN)']),0),
    roads: east.reduce((a,r)=>a+num(r['Federal Maintained Roads (KM)']),0),
    potholes: east.reduce((a,r)=>a+num(r['Federal Potholes Patched (M2)']),0),
  };
  const rows = [];
  if (showDL) {
    rows.push(['Direct Labour','Projects (count)', val(2023, dlBy['2023']?.count??'-'), val(2024, dlBy['2024']?.count??'-'), val(2025, dlBy['2025']?.count??'-'), val(2026, dlBy['2026']?.count??'-'), fmtN(dlTot.count)+' total']);
    rows.push(['Direct Labour','Approved Amount (NGN)', val(2023, fmtMoney(dlBy['2023']?.approved||0)), val(2024, fmtMoney(dlBy['2024']?.approved||0)), val(2025, fmtMoney(dlBy['2025']?.approved||0)), val(2026, fmtMoney(dlBy['2026']?.approved||0)), fmtMoney(dlTot.approved)]);
    rows.push(['Direct Labour','Released Amount (NGN)', val(2023, fmtMoney(dlBy['2023']?.released||0)), val(2024, fmtMoney(dlBy['2024']?.released||0)), val(2025, fmtMoney(dlBy['2025']?.released||0)), val(2026, fmtMoney(dlBy['2026']?.released||0)), fmtMoney(dlTot.released)]);
    rows.push(['Direct Labour','Completed Projects', val(2023, dlBy['2023']?.completed??'-'), val(2024, dlBy['2024']?.completed??'-'), val(2025, dlBy['2025']?.completed??'-'), val(2026, dlBy['2026']?.completed??'-'), fmtN(dlTot.completed)+' ('+pct(dlTot.completed,dlTot.count)+')']);
  }
  if (showEast) {
    rows.push(['East Operations (Federal)','Contracts Awarded', val(2023,eBy['2023']?.['Contracts Awarded']??'-'), val(2024,eBy['2024']?.['Contracts Awarded']??'-'), val(2025,eBy['2025']?.['Contracts Awarded']??'-'), val(2026,'N/A'), fmtN(eTot.contracts)]);
    rows.push(['East Operations (Federal)','Total Contract Value (NGN)', val(2023,fmtMoney(eBy['2023']?.['Total Contract Value (NGN)']||0)), val(2024,fmtMoney(eBy['2024']?.['Total Contract Value (NGN)']||0)), val(2025,fmtMoney(eBy['2025']?.['Total Contract Value (NGN)']||0)), val(2026,'N/A'), fmtMoney(eTot.value)]);
    rows.push(['East Operations (Federal)','Amount Certified (NGN)', val(2023,fmtMoney(eBy['2023']?.['Amount Certified (NGN)']||0)), val(2024,fmtMoney(eBy['2024']?.['Amount Certified (NGN)']||0)), val(2025,fmtMoney(eBy['2025']?.['Amount Certified (NGN)']||0)), val(2026,'N/A'), fmtMoney(eTot.cert)]);
    rows.push(['East Operations (Federal)','Maintained Roads (KM)', val(2023,num(eBy['2023']?.['Federal Maintained Roads (KM)']).toFixed(2)), val(2024,num(eBy['2024']?.['Federal Maintained Roads (KM)']).toFixed(2)), val(2025,num(eBy['2025']?.['Federal Maintained Roads (KM)']).toFixed(2)), val(2026,'N/A'), eTot.roads.toFixed(2)+' km']);
    rows.push(['East Operations (Federal)','Potholes Patched (m2)', val(2023,fmtN(eBy['2023']?.['Federal Potholes Patched (M2)'])), val(2024,fmtN(eBy['2024']?.['Federal Potholes Patched (M2)'])), val(2025,fmtN(eBy['2025']?.['Federal Potholes Patched (M2)'])), val(2026,'N/A'), fmtN(eTot.potholes)]);
  }
  if (showWest) {
    rows.push(['West Operations','Contracts Awarded', val(2023,wBy['2023']?.['Contracts awarded']??'-'), val(2024,wBy['2024']?.['Contracts awarded']??'-'), val(2025,wBy['2025']?.['Contracts awarded']??'-'), val(2026,'N/A'), fmtN(wTot.contracts)]);
    rows.push(['West Operations','Award Value (NGN)', val(2023,fmtMoney(wBy['2023']?.['Award value (project rows, NGN)']||0)), val(2024,fmtMoney(wBy['2024']?.['Award value (project rows, NGN)']||0)), val(2025,fmtMoney(wBy['2025']?.['Award value (project rows, NGN)']||0)), val(2026,'N/A'), fmtMoney(wTot.award)]);
    rows.push(['West Operations','Amount Certified (NGN)', val(2023,fmtMoney(wBy['2023']?.['Certified to date (NGN)']||0)), val(2024,fmtMoney(wBy['2024']?.['Certified to date (NGN)']||0)), val(2025,fmtMoney(wBy['2025']?.['Certified to date (NGN)']||0)), val(2026,'N/A'), fmtMoney(wTot.cert)]);
    rows.push(['West Operations','Completion Rate', val(2023,pctRate(wBy['2023']?.['Completion rate'])), val(2024,pctRate(wBy['2024']?.['Completion rate'])), val(2025,pctRate(wBy['2025']?.['Completion rate'])), val(2026,'N/A'), (years.some(y=>[2023,2024,2025].includes(y))? pct(wTot.contracts? ( (d.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year))&&String(r.Year).toLowerCase()!=='combined').reduce((a,r)=>a+num(r.Completed),0) ):0, wTot.contracts):'-')]);
    rows.push(['West Ops (Federal KPI)','Roads Maintained (KM)', val(2023,fmtN(findW(wFed,'Length of roads maintained')['2023'])), val(2024,fmtN(findW(wFed,'Length of roads maintained')['2024'])), val(2025,fmtN(findW(wFed,'Length of roads maintained')['2025'])), val(2026,'N/A'), (has(2023)||has(2024)||has(2025))?'Source total shown':'N/A']);
    rows.push(['West Ops (Federal KPI)','Potholes Patched (m2)', val(2023,fmtN(findW(wFed,'Area of potholes patched')['2023'])), val(2024,fmtN(findW(wFed,'Area of potholes patched')['2024'])), val(2025,fmtN(findW(wFed,'Area of potholes patched')['2025'])), val(2026,'N/A'), ((has(2023)||has(2024)||has(2025))?'Source total shown':'N/A')]);
  }
  const tb = document.getElementById('tbodyKpiSummary');
  tb.innerHTML = rows.map(r=>`<tr><td><strong>${esc(r[0])}</strong></td><td>${esc(r[1])}</td><td class="num">${esc(r[2])}</td><td class="num">${esc(r[3])}</td><td class="num">${esc(r[4])}</td><td class="num">${esc(r[5])}</td><td class="num">${esc(r[6])}</td></tr>`).join('')
    || `<tr><td colspan="7" style="padding:20px;text-align:center;color:#6B7C73">No data available for the selected period/work stream.</td></tr>`;
}

function getDlFiltered(){
  const years = periodYears();
  const zone = (document.getElementById('dlZone')||{}).value || 'all';
  const st = (document.getElementById('dlState')||{}).value || 'all';
  const status = (document.getElementById('dlStatus')||{}).value || 'all';
  const q = ((document.getElementById('dlSearch')||{}).value||'').toLowerCase().trim();
  return (state.data.directLabour||[]).filter(r =>
    years.includes(Number(r.year)) &&
    (zone==='all' || r.zone===zone) &&
    (st==='all' || r.state===st) &&
    (status==='all' || r.status===status) &&
    (!q || [r.description,r.approval,r.state,r.zone,r.statusRaw].join(' ').toLowerCase().includes(q))
  );
}
function renderDirectLabour(){
  const rows = getDlFiltered();
  state._dlFiltered = rows;
  const approved = rows.reduce((a,r)=>a+num(r.approved),0);
  const released = rows.reduce((a,r)=>a+num(r.released),0);
  const completed = rows.filter(r=>r.status==='Completed').length;
  document.getElementById('dlCount').textContent = fmtN(rows.length);
  document.getElementById('dlApproved').textContent = fmtMoney(approved);
  document.getElementById('dlReleased').textContent = fmtMoney(released);
  document.getElementById('dlCompleted').textContent = fmtN(completed);

  const p = palette();
  const years=periodYears();
  const byY = years.map(y=>{ const rr=rows.filter(r=>Number(r.year)===y); return {y, approved:rr.reduce((a,r)=>a+num(r.approved),0), released:rr.reduce((a,r)=>a+num(r.released),0)}; });
  makeChart('chartDlYearBar', {type:'bar', data:{labels:years, datasets:[
    {label:'Approved', data:byY.map(x=>x.approved), backgroundColor:p.orange, borderRadius:5},
    {label:'Released', data:byY.map(x=>x.released), backgroundColor:p.green, borderRadius:5}
  ]}, options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>` ${ctx.dataset.label}: ${fmtMoneyFull(ctx.raw)}`}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:v=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}}});

  const zoneMap = {};
  rows.forEach(r=>{ const z=r.zone||'Unknown'; zoneMap[z]=(zoneMap[z]||0)+1; });
  const zLabels = Object.keys(zoneMap);
  makeChart('chartDlZonePie', {type:'doughnut', data:{labels:zLabels, datasets:[{data:zLabels.map(k=>zoneMap[k]), backgroundColor:p.zones, borderWidth:0}]}, options:{responsive:true, maintainAspectRatio:false, plugins:{legend:{position:'bottom'}}}});

  const maxPage = Math.max(1, Math.ceil(rows.length/state.dlPageSize));
  if(state.dlPage>maxPage) state.dlPage=maxPage;
  renderDlTable();
}
function renderDlTable(){
  const rows = state._dlFiltered || [];
  const maxPage = Math.max(1, Math.ceil(rows.length/state.dlPageSize));
  if(state.dlPage>maxPage) state.dlPage=maxPage;
  const start=(state.dlPage-1)*state.dlPageSize;
  const pageRows = rows.slice(start, start+state.dlPageSize);
  document.getElementById('dlTableMeta').textContent = `Showing ${rows.length?start+1:0}-${Math.min(start+state.dlPageSize, rows.length)} of ${fmtN(rows.length)} records`;
  document.getElementById('dlPageInfo').textContent = `${state.dlPage} / ${maxPage}`;
  const tb = document.getElementById('tbodyDl');
  tb.innerHTML = pageRows.map(r=>{
    const cls = r.status==='Completed'?'completed':(r.status==='In Progress'?'progress':'other');
    return `<tr>
      <td>${esc(r.year)}</td>
      <td>${esc(r.state)}</td>
      <td>${esc(r.zone)}</td>
      <td>${esc(r.approval)}</td>
      <td title="${esc(r.description)}">${esc(trunc(r.description,120))}</td>
      <td class="num">${fmtMoneyFull(r.approved)}</td>
      <td class="num">${fmtMoneyFull(r.released)}</td>
      <td class="num">${num(r.pct).toFixed(0)}%</td>
      <td><span class="badge ${cls}">${esc(r.status)}</span></td>
    </tr>`;
  }).join('') || `<tr><td colspan="9" style="padding:28px;text-align:center;color:#6B7C73">No records match the selected reporting period or filters.</td></tr>`;
}

function renderOperations(){
  const d = state.data;
  const p = palette();
  const years = periodYears();
  const eaAll = (d.east.annual||[]);
  const ea = eaAll.filter(r=>years.includes(Number(r.Year)));
  const eTotal = {
    contracts: ea.reduce((a,r)=>a+num(r['Contracts Awarded']),0),
    value: ea.reduce((a,r)=>a+num(r['Total Contract Value (NGN)']),0),
    certified: ea.reduce((a,r)=>a+num(r['Amount Certified (NGN)']),0),
    roads: ea.reduce((a,r)=>a+num(r['Federal Maintained Roads (KM)']),0)
  };
  document.getElementById('eastContracts').textContent = fmtN(eTotal.contracts);
  document.getElementById('eastValue').textContent = fmtMoney(eTotal.value);
  document.getElementById('eastCertified').textContent = fmtMoney(eTotal.certified);
  document.getElementById('eastRoads').textContent = fmtN(eTotal.roads.toFixed(2)) + ' km';

  const eaChart = ea.filter(r=>String(r.Year)!=='2026');
  makeChart('chartEastValue', {type:'bar', data:{labels:eaChart.map(r=>r.Year), datasets:[
    {label:'Contract Value', data:eaChart.map(r=>num(r['Total Contract Value (NGN)'])), backgroundColor:p.green, borderRadius:5},
    {label:'Amount Certified', data:eaChart.map(r=>num(r['Amount Certified (NGN)'])), backgroundColor:p.orange, borderRadius:5}
  ]}, options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>` ${ctx.dataset.label}: ${fmtMoneyFull(ctx.raw)}`}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:v=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}}});

  makeChart('chartEastIndicators', {type:'line', data:{labels:eaChart.map(r=>r.Year), datasets:[
    {label:'Potholes Patched (m2)', data:eaChart.map(r=>num(r['Federal Potholes Patched (M2)'])), borderColor:p.orange, backgroundColor:'rgba(230,126,34,.1)', tension:.35, fill:true, yAxisID:'y'},
    {label:'Jobs Created', data:eaChart.map(r=>num(r['Federal Jobs Created'])), borderColor:p.green, backgroundColor:'rgba(31,107,58,.08)', tension:.35, fill:true, yAxisID:'y1'}
  ]}, options:{responsive:true,maintainAspectRatio:false, plugins:{legend:{position:'bottom'}}, scales:{x:{grid:{display:false}}, y:{type:'linear',position:'left',grid:{color:'#EDF2EE'}}, y1:{type:'linear',position:'right',grid:{drawOnChartArea:false}}}}});

  document.getElementById('tbodyEastAnnual').innerHTML = (ea.length?ea:[]).map(r=>`<tr>
    <td>${esc(r.Year)}</td>
    <td class="num">${fmtN(r['Federal Maintained Roads (KM)'])}</td>
    <td class="num">${fmtN(r['Federal Roads Made Motorable (KM)'])}</td>
    <td class="num">${fmtN(r['Federal Potholes Patched (M2)'])}</td>
    <td class="num">${fmtN(r['Federal Drains/Culverts (KM)'])}</td>
    <td class="num">${fmtN(r['Federal Washouts Reinstated'])}</td>
    <td class="num">${fmtN(r['Federal Bridges Maintained'])}</td>
    <td class="num">${fmtN(r['Federal Bridges Constructed'])}</td>
    <td class="num">${fmtN(r['Federal Jobs Created'])}</td>
    <td class="num">${fmtN(r['Contracts Awarded'])}</td>
    <td class="num">${fmtMoneyFull(r['Total Contract Value (NGN)'])}</td>
    <td class="num">${fmtMoneyFull(r['Amount Certified (NGN)'])}</td>
  </tr>`).join('') || `<tr><td colspan="12" style="padding:20px;text-align:center;color:#6B7C73">No East Operations records available for the selected reporting period.</td></tr>`;

  const ez = (d.east.zoneSummary||[]).filter(r=>years.includes(Number(r.Year)));
  document.getElementById('tbodyEastZone').innerHTML = ez.map(r=>`<tr>
    <td>${esc(r.Year)}</td><td>${esc(r['Geopolitical Zone'])}</td><td class="num">${fmtN(r['States in Zone'])}</td>
    <td class="num">${fmtN(r['Contracts Awarded'])}</td><td class="num">${fmtMoneyFull(r['Total Contract Value (NGN)'])}</td>
    <td class="num">${fmtMoneyFull(r['Amount Certified (NGN)'])}</td><td class="num">${fmtN(r['Physically Complete (100%)'])}</td>
    <td class="num">${fmtN(r['In Progress (<100%)'])}</td><td class="num">${fmtN(r['Maintained Federal Roads (KM)'])}</td>
    <td class="num">${fmtN(r['Federal Potholes Patched (M2)'])}</td>
  </tr>`).join('') || `<tr><td colspan="10" style="padding:20px;text-align:center;color:#6B7C73">No East Operations zone records available for the selected reporting period.</td></tr>`;

  const waAll = (d.west.annualContracts||[]);
  const wa = waAll.filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined');
  const westCombined = {
    contracts: wa.reduce((a,r)=>a+num(r['Contracts awarded']),0),
    completed: wa.reduce((a,r)=>a+num(r.Completed),0),
    award: wa.reduce((a,r)=>a+num(r['Award value (project rows, NGN)']),0),
    cert: wa.reduce((a,r)=>a+num(r['Certified to date (NGN)']),0),
  };
  document.getElementById('westContracts').textContent = fmtN(westCombined.contracts);
  document.getElementById('westValue').textContent = fmtMoney(westCombined.award);
  document.getElementById('westCertified').textContent = fmtMoney(westCombined.cert);
  document.getElementById('westRate').textContent = pct(westCombined.completed, westCombined.contracts);
  document.getElementById('westRateNote').textContent = `${fmtN(westCombined.completed)} of ${fmtN(westCombined.contracts)} completed`;

  makeChart('chartWestMoney', {type:'bar', data:{labels:wa.map(r=>r.Year), datasets:[
    {label:'Award Value', data:wa.map(r=>num(r['Award value (project rows, NGN)'])), backgroundColor:p.green, borderRadius:5},
    {label:'Certified', data:wa.map(r=>num(r['Certified to date (NGN)'])), backgroundColor:p.orange, borderRadius:5},
    {label:'Paid', data:wa.map(r=>num(r['Paid to date (NGN)'])), backgroundColor:p.yellow, borderRadius:5}
  ]}, options:{...commonOpts(), plugins:{...commonOpts().plugins, tooltip:{callbacks:{label:(ctx)=>` ${ctx.dataset.label}: ${fmtMoneyFull(ctx.raw)}`}}}, scales:{x:{grid:{display:false}}, y:{ticks:{callback:v=>fmtMoney(v)}, grid:{color:'#EDF2EE'}}}}});

  const wf = d.west.kpiFederal||[];
  const pick = ['Length of roads maintained (Km)','Area of potholes patched (m2)','Length of drain/culvert constructed ','Number of streetlights installed (No.)'];
  const wfPick = pick.map(name=>wf.find(r=>(r.indicator||'').trim().toLowerCase()===name.trim().toLowerCase())).filter(Boolean);
  const westYears = [2023,2024,2025].filter(y=>years.includes(y));
  const westDs = [];
  if(westYears.includes(2023)) westDs.push({label:'2023', data:wfPick.map(r=>num(r['2023'])), backgroundColor:p.green, borderRadius:4});
  if(westYears.includes(2024)) westDs.push({label:'2024', data:wfPick.map(r=>num(r['2024'])), backgroundColor:p.orange, borderRadius:4});
  if(westYears.includes(2025)) westDs.push({label:'2025', data:wfPick.map(r=>num(r['2025'])), backgroundColor:p.yellow, borderRadius:4});
  makeChart('chartWestKpi', {type:'bar', data:{labels:wfPick.map(r=> (r.indicator||'').replace('(Km)','KM').replace('(m2)','m2').replace('(No.)','').trim()), datasets:westDs.length?westDs:[{label:'No data for selected period',data:wfPick.map(()=>0),backgroundColor:'#ddd'}]}, options:{...commonOpts(), scales:{x:{grid:{display:false}, ticks:{maxRotation:0,minRotation:0,autoSkip:false,callback:function(v,i){const l=this.getLabelForValue(v); return l.length>22? l.slice(0,22)+'...':l;}}}, y:{grid:{color:'#EDF2EE'}}}}});

  document.getElementById('tbodyWestAnnual').innerHTML = wa.map(r=>`<tr>
    <td>${esc(r.Year)}</td><td class="num">${fmtN(r['Contracts awarded'])}</td><td class="num">${fmtN(r.Completed)}</td>
    <td class="num">${fmtN(r['Not complete'])}</td><td class="num">${pctRate(r['Completion rate'])}</td>
    <td class="num">${fmtMoneyFull(r['Award value (project rows, NGN)'])}</td><td class="num">${fmtMoneyFull(r['Completed award value (NGN)'])}</td>
    <td class="num">${fmtMoneyFull(r['Certified to date (NGN)'])}</td><td class="num">${fmtMoneyFull(r['Paid to date (NGN)'])}</td>
    <td class="num">${fmtMoneyFull(r['Amount owed/outstanding (NGN)'])}</td>
  </tr>`).join('') || `<tr><td colspan="10" style="padding:20px;text-align:center;color:#6B7C73">No West Operations records available for the selected reporting period.</td></tr>`;

  const wkRows = [];
  (d.west.kpiFederal||[]).forEach(r=>wkRows.push(['Federal Road', r.indicator, years.includes(2023)?r['2023']:'-', years.includes(2024)?r['2024']:'-', years.includes(2025)?r['2025']:'-', r['TOTAL']]));
  (d.west.kpiGeneral||[]).forEach(r=>wkRows.push(['General', r.indicator, years.includes(2023)?r['2023']:'-', years.includes(2024)?r['2024']:'-', years.includes(2025)?r['2025']:'-', r['TOTAL']]));
  document.getElementById('tbodyWestKpi').innerHTML = wkRows.map(r=>`<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td><td class="num">${fmtN(r[2])}</td><td class="num">${fmtN(r[3])}</td><td class="num">${fmtN(r[4])}</td><td class="num">${fmtN(r[5])}</td></tr>`).join('');
}


function unifiedNumbers(){
  const rows = getFilteredDL();
  const years = periodYears();
  const dlProjects = rows.length;
  const dlApproved = rows.reduce((a,r)=>a+num(r.approved),0);
  const dlReleased = rows.reduce((a,r)=>a+num(r.released),0);
  const dlCompleted = rows.filter(r=>r.status==='Completed').length;
  const ea = (state.data.east.annual||[]).filter(r=>years.includes(Number(r.Year)));
  const wa = (state.data.west.annualContracts||[]).filter(r=>years.includes(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined');
  const sum=(arr,k)=>arr.reduce((a,r)=>a+num(r[k]),0);
  const eastContracts=sum(ea,'Contracts Awarded'), westContracts=sum(wa,'Contracts awarded');
  const eastValue=sum(ea,'Total Contract Value (NGN)'), westValue=sum(wa,'Award value (project rows, NGN)');
  const eastCert=sum(ea,'Amount Certified (NGN)'), westCert=sum(wa,'Certified to date (NGN)');
  const eastRoads=sum(ea,'Federal Maintained Roads (KM)'), westRoads=sum(wa,'Federal Roads Maintained (Km)');
  const eastPotholes=sum(ea,'Federal Potholes Patched (M2)'), westPotholes=sum(wa,'Federal Potholes patched (Sqm)');
  return {
    dlProjects, dlApproved, dlReleased, dlCompleted,
    eastContracts, westContracts, eastValue, westValue, eastCert, westCert,
    totalProjects: dlProjects + eastContracts + westContracts,
    totalValue: dlApproved + eastValue + westValue,
    totalCert: dlReleased + eastCert + westCert,
    roadsKm: eastRoads + westRoads, potholesM2: eastPotholes + westPotholes
  };
}
function renderUnifiedKpis(){
  const u = unifiedNumbers();
  const set=(id,v)=>{const el=document.getElementById(id); if(el) el.textContent=v;};
  set('uKpiProjects', fmtN(u.totalProjects));
  set('uKpiProjectsNote', `DL ${fmtN(u.dlProjects)} + East ${fmtN(u.eastContracts)} + West ${fmtN(u.westContracts)}`);
  set('uKpiValue', fmtMoney(u.totalValue));
  set('uKpiValueNote', `DL approved ${fmtMoney(u.dlApproved)} + Ops awarded ${fmtMoney(u.eastValue+u.westValue)}`);
  set('uKpiCert', fmtMoney(u.totalCert));
  set('uKpiCertNote', `DL released ${fmtMoney(u.dlReleased)} + Ops certified ${fmtMoney(u.eastCert+u.westCert)}`);
  set('uKpiPhysical', fmtN(u.roadsKm)+' km');
  set('uKpiPhysicalNote', `${fmtN(u.potholesM2)} m² potholes patched (East + West)`);
  const bd=document.getElementById('unifiedBreakdown');
  if(bd) bd.innerHTML = [
    `<div class="unified-chip">Direct Labour Completed: <strong>${fmtN(u.dlCompleted)} / ${fmtN(u.dlProjects)} (${pct(u.dlCompleted,u.dlProjects)})</strong></div>`,
    `<div class="unified-chip">East Operations Contracts: <strong>${fmtN(u.eastContracts)}</strong> · Value <strong>${fmtMoney(u.eastValue)}</strong></div>`,
    `<div class="unified-chip">West Operations Contracts: <strong>${fmtN(u.westContracts)}</strong> · Value <strong>${fmtMoney(u.westValue)}</strong></div>`,
    `<div class="unified-chip">Combined Release / Certification Basis: <strong>${fmtMoney(u.totalCert)}</strong></div>`
  ].join('');
}

async function loadUploads(){
  try { const r=await fetch('/api/uploads'); state.uploads = await r.json(); } catch { state.uploads=[]; }
  renderUploadsUI();
}
function renderUploadsUI(){
  const pics = (state.uploads||[]).filter(u=>u.type==='image');
  const docs = (state.uploads||[]).filter(u=>u.type!=='image');
  const pg=document.getElementById('pictureGallery');
  if(pg){
    pg.innerHTML = pics.length ? pics.map(u=>`<div class="media-card" data-id="${esc(u.id)}">
      <img class="media-thumb" src="${esc(u.url)}" alt="${esc(u.title)}" onclick="window.open('${esc(u.url)}','_blank')" />
      <div class="media-body">
        <div class="media-title">${esc(u.title)}</div>
        <div class="media-meta">${esc(u.category||'')}${u.reportingYear?' · '+esc(u.reportingYear):''} · ${esc(u.caption||'')}</div>
        <div class="media-actions">
          <label><input type="checkbox" class="include-toggle" ${u.includeInReport?'checked':''} /> Include in reports</label>
          <button class="btn-link delete-upload" data-id="${esc(u.id)}">Remove</button>
        </div>
      </div></div>`).join('') : '<div class="media-empty">No pictures uploaded yet. Add project photographs above to embed them in reports.</div>';
    pg.querySelectorAll('.delete-upload').forEach(b=>b.addEventListener('click',()=>deleteUpload(b.dataset.id)));
    pg.querySelectorAll('.include-toggle').forEach(c=>c.addEventListener('change',()=>toggleUploadInclude(c.closest('.media-card').dataset.id, c.checked)));
  }
  const dl=document.getElementById('documentList');
  if(dl){
    dl.innerHTML = docs.length ? docs.map(u=>`<tr>
      <td>${esc(u.title)}</td><td>${esc(u.category||'')}</td><td>${esc(u.reportingYear||'All')}</td>
      <td><a href="${esc(u.url)}" target="_blank">${esc(u.originalName||u.fileName)}</a></td>
      <td><input type="checkbox" class="doc-include-toggle" data-id="${esc(u.id)}" ${u.includeInReport?'checked':''} /></td>
      <td><button class="btn-link delete-upload" data-id="${esc(u.id)}">Remove</button></td>
    </tr>`).join('') : '<tr><td colspan="6" style="text-align:center;color:#7a8a80;padding:20px">No documents or data files uploaded yet.</td></tr>';
    dl.querySelectorAll('.delete-upload').forEach(b=>b.addEventListener('click',()=>deleteUpload(b.dataset.id)));
    dl.querySelectorAll('.doc-include-toggle').forEach(c=>c.addEventListener('change',()=>toggleUploadInclude(c.dataset.id,c.checked)));
  }
}
async function deleteUpload(id){
  if(!confirm('Remove this uploaded item?')) return;
  try { await fetch('/api/uploads/'+encodeURIComponent(id),{method:'DELETE'}); await loadUploads(); } catch(e){ alert('Failed to remove upload'); }
}
async function toggleUploadInclude(id, include){
  const item=(state.uploads||[]).find(u=>u.id===id); if(!item) return;
  try {
    await fetch('/api/uploads/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({includeInReport:include})});
    await loadUploads();
  } catch(e){ alert('Failed to update'); }
}

const RECORD_SCHEMAS = {
  directLabour: [
    ['year','Year','number','2025'], ['zone','Geopolitical Zone','select','North Central'],
    ['state','State','text',''], ['roadOrBridge','Road / Project Name','text',''],
    ['budgetHead','Budget Head','text',''], ['contractor','Contractor','text',''],
    ['approvedAmount','Approved Amount (NGN)','number','0'], ['amountReleased','Released Amount (NGN)','number','0'],
    ['status','Status','select','Completed'], ['remarks','Remarks','text','']
  ],
  eastAnnual: [
    ['year','Year','number','2025'], ['contractsAwarded','Contracts Awarded','number','0'],
    ['contractValue','Total Contract Value (NGN)','number','0'], ['amountCertified','Amount Certified (NGN)','number','0'],
    ['roadsKm','Federal Maintained Roads (KM)','number','0'], ['potholesM2','Federal Potholes Patched (M2)','number','0'],
    ['bridges','Bridges / Culverts','number','0'], ['jobs','Jobs Created','number','0'], ['notes','Notes','text','']
  ],
  westAnnual: [
    ['year','Year','number','2025'], ['contractsAwarded','Contracts Awarded','number','0'],
    ['completed','Completed','number','0'], ['notComplete','Not Complete','number','0'],
    ['awardValue','Award Value (NGN)','number','0'], ['amountCertified','Certified to Date (NGN)','number','0'],
    ['roadsKm','Federal Roads Maintained (KM)','number','0'], ['potholesM2','Federal Potholes Patched (M2)','number','0'],
    ['notes','Notes','text','']
  ],
  generalNote: [
    ['title','Title','text',''], ['period','Reporting Period','text',''], ['category','Category','text','Intervention'],
    ['details','Details','textarea','']
  ]
};
function renderRecordFields(){
  const type=state.currentRecordType; const schema=RECORD_SCHEMAS[type]||[];
  const zones=[...new Set((state.data?.directLabour||[]).map(r=>r.zone).filter(Boolean))].sort();
  const html=schema.map(([key,label,inputType,def])=>{
    if(inputType==='select'){
      const opts = key==='zone' ? zones.map(z=>`<option>${esc(z)}</option>`).join('') : ['Completed','In Progress','Other'].map(o=>`<option>${o}</option>`).join('');
      return `<label class="field"><span>${esc(label)}</span><select name="${key}">${opts}</select></label>`;
    }
    if(inputType==='textarea') return `<label class="field field-full"><span>${esc(label)}</span><textarea name="${key}" rows="3"></textarea></label>`;
    return `<label class="field"><span>${esc(label)}</span><input type="${inputType}" name="${key}" ${inputType==='number'?'step="any"':''} placeholder="${esc(def||'')}" /></label>`;
  }).join('');
  const box=document.getElementById('recordFields'); if(box) box.innerHTML='<div class="form-grid">'+html+'</div>';
}
function readFileAsDataUrl(file){ return new Promise((resolve,reject)=>{ const r=new FileReader(); r.onload=()=>resolve(r.result); r.onerror=reject; r.readAsDataURL(file); }); }
function setupDropzone(dropId, inputId, labelId){
  const dz=document.getElementById(dropId), inp=document.getElementById(inputId), lab=document.getElementById(labelId);
  if(!dz||!inp||!lab) return;
  dz.addEventListener('click',()=>inp.click());
  inp.addEventListener('change',()=>{ lab.textContent = inp.files[0] ? inp.files[0].name : 'Select a file'; });
  dz.addEventListener('dragover',e=>{e.preventDefault(); dz.classList.add('dragover');});
  dz.addEventListener('dragleave',()=>dz.classList.remove('dragover'));
  dz.addEventListener('drop',e=>{e.preventDefault(); dz.classList.remove('dragover'); if(e.dataTransfer.files.length){ inp.files=e.dataTransfer.files; lab.textContent=e.dataTransfer.files[0].name; }});
}
function initInputCentre(){
  document.querySelectorAll('.inputs-tabs .tab').forEach(t=>t.addEventListener('click',()=>{
    document.querySelectorAll('.inputs-tabs .tab').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.inputs-panel').forEach(p=>p.classList.remove('active'));
    t.classList.add('active');
    const el=document.getElementById('inputs-'+t.dataset.inputs); if(el) el.classList.add('active');
  }));
  document.querySelectorAll('.record-type-tabs .tab').forEach(t=>t.addEventListener('click',()=>{
    document.querySelectorAll('.record-type-tabs .tab').forEach(x=>x.classList.remove('active'));
    t.classList.add('active'); state.currentRecordType=t.dataset.record; renderRecordFields();
  }));
  setupDropzone('pictureDropzone','pictureFile','pictureFileName');
  setupDropzone('documentDropzone','documentFile','documentFileName');
  renderRecordFields();
  loadUploads();

  const pf=document.getElementById('pictureUploadForm');
  if(pf) pf.addEventListener('submit', async(e)=>{
    e.preventDefault();
    const msg=document.getElementById('pictureMsg'); msg.textContent='Uploading...'; msg.className='form-msg';
    try{
      const file=document.getElementById('pictureFile').files[0]; if(!file) throw new Error('Select an image');
      const dataUrl=await readFileAsDataUrl(file);
      const payload={ dataUrl, type:'image', originalName:file.name, mimeType:file.type,
        title:document.getElementById('pictureTitle').value.trim()||file.name,
        caption:document.getElementById('pictureCaption').value.trim(),
        category:document.getElementById('pictureCategory').value,
        reportingYear:document.getElementById('pictureYear').value,
        includeInReport:document.getElementById('pictureInclude').checked,
        meta:{ side:document.getElementById('pictureSide').value, zone:document.getElementById('pictureZone').value, state:document.getElementById('pictureState').value.trim() } };
      const r=await fetch('/api/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const j=await r.json(); if(!r.ok) throw new Error(j.error||'Upload failed');
      msg.textContent='Picture uploaded successfully'; msg.className='form-msg ok'; pf.reset();
      document.getElementById('pictureFileName').textContent='Click to select or drag & drop images (JPG, PNG, WEBP, GIF)';
      await loadUploads();
    }catch(err){ msg.textContent=err.message; msg.className='form-msg err'; }
  });

  const df=document.getElementById('documentUploadForm');
  if(df) df.addEventListener('submit', async(e)=>{
    e.preventDefault();
    const msg=document.getElementById('documentMsg'); msg.textContent='Uploading...'; msg.className='form-msg';
    try{
      const file=document.getElementById('documentFile').files[0]; if(!file) throw new Error('Select a file');
      const dataUrl=await readFileAsDataUrl(file);
      const payload={ dataUrl, type:(/\\.(xlsx|xls|csv|json)$/i.test(file.name)?'data':'document'), originalName:file.name, mimeType:file.type||'application/octet-stream',
        title:document.getElementById('documentTitle').value.trim()||file.name,
        category:document.getElementById('documentCategory').value,
        reportingYear:document.getElementById('documentYear').value,
        caption:document.getElementById('documentCaption').value.trim(),
        includeInReport:document.getElementById('documentInclude').checked };
      const r=await fetch('/api/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      const j=await r.json(); if(!r.ok) throw new Error(j.error||'Upload failed');
      msg.textContent='File uploaded successfully'; msg.className='form-msg ok'; df.reset();
      document.getElementById('documentFileName').textContent='Click to select or drag & drop files (XLSX, XLS, CSV, PDF, DOCX, JSON, TXT)';
      await loadUploads();
    }catch(err){ msg.textContent=err.message; msg.className='form-msg err'; }
  });

  const rf=document.getElementById('recordForm');
  if(rf) rf.addEventListener('submit', async(e)=>{
    e.preventDefault();
    const msg=document.getElementById('recordMsg'); msg.textContent='Saving...'; msg.className='form-msg';
    try{
      const fd=new FormData(rf); const record={};
      for(const [k,v] of fd.entries()) record[k]=v;
      const r=await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({recordType:state.currentRecordType,record})});
      const j=await r.json(); if(!r.ok) throw new Error(j.error||'Save failed');
      msg.textContent='Record saved and dashboard updated'; msg.className='form-msg ok';
      const loaded=await fetch('/api/data'); state.data=await loaded.json();
      initFilters(); renderAll(); renderRecordFields();
    }catch(err){ msg.textContent=err.message; msg.className='form-msg err'; }
  });
}

window.addEventListener('DOMContentLoaded', () => {
  load().catch(err => {
    console.error(err);
    document.body.insertAdjacentHTML('beforeend', `<div style="position:fixed;bottom:16px;right:16px;background:#B91C1C;color:#fff;padding:12px 16px;border-radius:10px;z-index:999">Failed to load data: ${esc(err.message)}</div>`);
  });
});
