const express = require("express");
const cors = require("cors");
const path = require("path");
const fs = require("fs");
const os = require("os");
const { spawnSync } = require("child_process");
const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, ShadingType, Header, Footer, PageNumber, NumberFormat, ImageRun } = require("docx");
const ExcelJS = require("exceljs");
const PDFDocument = require("pdfkit");
const templateReport = require("./template-report");
const { renderTemplatePdf, computeToc } = require("./template-report-pdf");
const { buildTemplateDocx } = require("./template-report-docx");

const app = express();
app.use(cors());
app.use(express.json({ limit: "30mb" }));

const ROOT = path.join(__dirname, "..");
const DATA_PATH = path.join(ROOT, "data", "ferma-data.json");
const UPLOADS_META = process.env.VERCEL ? path.join(os.tmpdir(), "ferma-uploads.json") : path.join(ROOT, "data", "uploads.json");
const UPLOADS_DIR = process.env.VERCEL ? path.join(os.tmpdir(), "ferma-uploads") : path.join(ROOT, "data", "uploads");
const CLIENT = path.join(ROOT, "client");
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(CLIENT, "public");
for (const dir of [UPLOADS_DIR, path.join(PUBLIC, "uploads")]) { try { fs.mkdirSync(dir,{recursive:true}); } catch {} }
if (!fs.existsSync(UPLOADS_META)) { try { fs.writeFileSync(UPLOADS_META,"[]"); } catch {} }

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const MONTH_NAMES = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const PRESET_PERIODS = {
  "all-2023-2026": { key:"all-2023-2026", label: "Oct 2023 - Oct 2026 (Full Period)", startMonth:10,startYear:2023,endMonth:10,endYear:2026 },
  "2023":          { key:"2023", label: "Jan 2023 - Dec 2023", startMonth:1,startYear:2023,endMonth:12,endYear:2023 },
  "2022-2023":     { key:"2022-2023", label: "Feb 2022 - Dec 2023", startMonth:2,startYear:2022,endMonth:12,endYear:2023 },
  "2024":          { key:"2024", label: "Jan 2024 - Dec 2024", startMonth:1,startYear:2024,endMonth:12,endYear:2024 },
  "2024-jan-may":  { key:"2024-jan-may", label: "Jan 2024 - May 2024", startMonth:1,startYear:2024,endMonth:5,endYear:2024 },
  "2025":          { key:"2025", label: "Jan 2025 - Dec 2025", startMonth:1,startYear:2025,endMonth:12,endYear:2025 },
  "2026":          { key:"2026", label: "Jan 2026 - Oct 2026", startMonth:1,startYear:2026,endMonth:10,endYear:2026 }
};
function monthLabel(m,y){ const mi=Math.max(1,Math.min(12,Number(m)||1)); return MONTHS[mi-1]+" "+y; }
function yearsForRange(sy,sm,ey,em){
  const out=[]; for(let y=sy;y<=ey;y++) out.push(y); return out;
}
function buildPeriod({startMonth,startYear,endMonth,endYear,key}){
  let sm=Number(startMonth)||1, sy=Number(startYear)||2023, em=Number(endMonth)||12, ey=Number(endYear)||2026;
  if (sy>ey || (sy===ey && sm>em)) { const t=[sy,sm]; sy=ey; sm=em; ey=t[0]; em=t[1]; }
  const years=yearsForRange(sy,sm,ey,em);
  const label = monthLabel(sm,sy) + " - " + monthLabel(em,ey);
  const notes=[];
  if (sy < 2023) notes.push("No 2022 (or earlier) source records were found in the main inputs; available data starts from 2023.");
  if (ey > 2026 || (ey===2026 && em>10)) notes.push("Data beyond Oct 2026 is not available in the supplied main inputs.");
  // month-level slicing warning when data is annual
  const partialYear = (sy===ey && (sm!==1 || em!==12)) || (sm!==1 && sy>=2023) || (em!==12 && ey<=2026 && !(sy===2023&&sm===10&&ey===2026&&em===10));
  // more precise: annual records
  const hasPartial = (sm!==1 || em!==12) && !(sy===2023&&sm===10&&ey===2026&&em===10);
  if (hasPartial) notes.push("Source data is recorded annually; annual records that fall within the selected years are shown. Month-level granularity is not available in the main inputs.");
  // availability by stream
  const hasDL = years.some(y=>y>=2023 && y<=2026);
  const hasEastWest = years.some(y=>y>=2023 && y<=2025);
  if (!hasDL) notes.push("No Direct Labour records are available for the selected period.");
  if (!hasEastWest) notes.push("No East/West Operations records are available for the selected period (operations data covers 2023-2025 only).");
  if (years.includes(2026) && hasEastWest) notes.push("East/West Operations 2026 workbook records were not provided in the main inputs; 2026 operations values are shown as not available.");
  return { key: key||"custom", label, startMonth:sm,startYear:sy,endMonth:em,endYear:ey, years, note: notes.join(" ") };
}
function getPeriod(req){
  const q=req.query||{};
  if (q.startYear || q.endYear || q.startMonth || q.endMonth){
    return buildPeriod({startMonth:q.startMonth,startYear:q.startYear,endMonth:q.endMonth,endYear:q.endYear,key:q.period||"custom"});
  }
  const key=(q.period||"all-2023-2026").toString();
  if (PRESET_PERIODS[key]) {
    const p=PRESET_PERIODS[key];
    return buildPeriod({ ...p, key });
  }
  return buildPeriod({ ...PRESET_PERIODS["all-2023-2026"], key:"all-2023-2026" });
}
function buildDlSummary(rows){
  const s={count:rows.length,approved:0,released:0,completed:0,inProgress:0,other:0,byYear:{},byZone:{},byState:{}};
  for(const r of rows){
    s.approved+=Number(r.approved||0); s.released+=Number(r.released||0);
    if(r.status==='Completed') s.completed++; else if(r.status==='In Progress') s.inProgress++; else s.other++;
    const y=String(r.year); s.byYear[y]=s.byYear[y]||{year:r.year,count:0,approved:0,released:0,completed:0,inProgress:0};
    const a=s.byYear[y]; a.count++; a.approved+=Number(r.approved||0); a.released+=Number(r.released||0); if(r.status==='Completed') a.completed++; if(r.status==='In Progress') a.inProgress++;
    const z=r.zone||'Unknown'; s.byZone[z]=s.byZone[z]||{zone:z,count:0,approved:0,released:0}; const b=s.byZone[z]; b.count++; b.approved+=Number(r.approved||0); b.released+=Number(r.released||0);
    const st=r.state||'Unknown'; s.byState[st]=s.byState[st]||{state:st,zone:r.zone,count:0,approved:0,released:0}; const c=s.byState[st]; c.count++; c.approved+=Number(r.approved||0); c.released+=Number(r.released||0);
  }
  s.byYear=Object.values(s.byYear).sort((a,b)=>a.year-b.year);
  s.byZone=Object.values(s.byZone).sort((a,b)=>b.approved-a.approved);
  s.byState=Object.values(s.byState).sort((a,b)=>b.approved-a.approved);
  return s;
}
function filterByPeriod(data, period){
  const ys = new Set(period.years);
  const d = JSON.parse(JSON.stringify(data));
  d.directLabour = (d.directLabour||[]).filter(r => ys.has(Number(r.year)));
  d.directLabourSummary = buildDlSummary(d.directLabour);
  d.east.annual = (d.east.annual||[]).filter(r => ys.has(Number(r.Year)));
  d.east.stateYear = (d.east.stateYear||[]).filter(r => ys.has(Number(r.Year)));
  d.east.zoneSummary = (d.east.zoneSummary||[]).filter(r => ys.has(Number(r.Year)));
  d.east.projectRegister = (d.east.projectRegister||[]).filter(r => ys.has(Number(r.Year)));
  d.east.allRoad = (d.east.allRoad||[]).filter(r => ys.has(Number(r.Year)));
  const westYears = (d.west.annualContracts||[]).filter(r => ys.has(Number(r.Year)) && String(r.Year).toLowerCase()!=='combined');
  if(westYears.length){
    const sum = (k)=>westYears.reduce((a,r)=>a+Number(r[k]||0),0);
    const combined = {"Year":"Combined","Contracts awarded":sum("Contracts awarded"),"Completed":sum("Completed"),"Not complete":sum("Not complete"),
      "Completion rate": sum("Contracts awarded")? sum("Completed")/sum("Contracts awarded"):0,
      "Award value (project rows, NGN)":sum("Award value (project rows, NGN)"),"Completed award value (NGN)":sum("Completed award value (NGN)"),
      "Certified to date (NGN)":sum("Certified to date (NGN)"),"Paid to date (NGN)":sum("Paid to date (NGN)"),
      "Amount owed/outstanding (NGN)":sum("Amount owed/outstanding (NGN)"),"Contract balance/work retention (NGN)":sum("Contract balance/work retention (NGN)"),
      "Source grand total (NGN)":sum("Source grand total (NGN)"),"Detail less source total (NGN)":sum("Detail less source total (NGN)")};
    d.west.annualContracts = [...westYears, combined];
  } else { d.west.annualContracts = []; }
  d.west.zoneSummary = (d.west.zoneSummary||[]).filter(r => ys.has(Number(r.Year)));
  d.west.stateAnnual = (d.west.stateAnnual||[]).filter(r => ys.has(Number(r.Year)));
  d.west.projectRegister = (d.west.projectRegister||[]).filter(r => ys.has(Number(r.Year)));
  d.meta = { ...d.meta, periodLabel: period.label, periodNote: period.note, periodYears: period.years, startMonth:period.startMonth,startYear:period.startYear,endMonth:period.endMonth,endYear:period.endYear };
  return d;
}
function applyStreamFilter(d, stream){
  const s = (stream||'all').toString();
  if (s === 'dl') { d.east = {annual:[],stateYear:[],zoneSummary:[],projectRegister:[],allRoad:[],kpiAllRoad: d.east.kpiAllRoad||[]}; d.west = {annualKpi:d.west.annualKpi||[],annualContracts:[],zoneSummary:[],stateAnnual:[],projectRegister:[],kpiFederal:d.west.kpiFederal||[],kpiGeneral:d.west.kpiGeneral||[]}; }
  if (s === 'east') { d.directLabour = []; d.directLabourSummary = buildDlSummary([]); d.west = {annualKpi:d.west.annualKpi||[],annualContracts:[],zoneSummary:[],stateAnnual:[],projectRegister:[],kpiFederal:d.west.kpiFederal||[],kpiGeneral:d.west.kpiGeneral||[]}; }
  if (s === 'west') { d.directLabour = []; d.directLabourSummary = buildDlSummary([]); d.east = {annual:[],stateYear:[],zoneSummary:[],projectRegister:[],allRoad:[],kpiAllRoad: d.east.kpiAllRoad||[]}; }
  d.meta.stream = s;
  d.meta.streamLabel = s==='dl'?'Direct Labour':s==='east'?'East Operations':s==='west'?'West Operations':'All Work Streams (Direct Labour + East & West Operations)';
  return d;
}
function getStream(req){ return (req.query.stream||'all').toString(); }
function getFormat(req){ const f=(req.query.format||'agency').toString().toLowerCase(); return f==='public' ? 'public' : 'agency'; }
function loadData() {
  return JSON.parse(fs.readFileSync(DATA_PATH, "utf-8"));
}

function fmtN(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return "0";
  return Number(n).toLocaleString("en-NG", { maximumFractionDigits: 2 });
}
function fmtMoney(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return "NGN 0";
  const v = Number(n);
  if (Math.abs(v) >= 1e12) return "NGN " + (v / 1e12).toFixed(2) + "T";
  if (Math.abs(v) >= 1e9) return "NGN " + (v / 1e9).toFixed(2) + "B";
  if (Math.abs(v) >= 1e6) return "NGN " + (v / 1e6).toFixed(2) + "M";
  return "NGN " + fmtN(v);
}
function fmtMoneyFull(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return "NGN 0.00";
  return "NGN " + Number(n).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function pct(a, b) { return b ? ((a / b) * 100).toFixed(1) + "%" : "0%"; }
function safe(v) { return v === null || v === undefined ? "" : String(v); }

app.get("/api/data", (req, res) => {
  try { res.json(loadData()); } catch (e) { res.status(500).json({ error: e.message }); }
});

function loadUploads(){
  try { return JSON.parse(fs.readFileSync(UPLOADS_META,'utf-8')); } catch { return []; }
}
function saveUploads(list){ fs.writeFileSync(UPLOADS_META, JSON.stringify(list, null, 2)); }
function safeName(name='file'){ return String(name).replace(/[^a-zA-Z0-9._-]+/g,'_').slice(0,120) || 'file'; }
function normalizeUpload(u){
  return {
    id: u.id,
    type: u.type || 'document', // image | document | data
    category: u.category || 'General',
    title: u.title || u.originalName || 'Untitled',
    caption: u.caption || '',
    reportingYear: u.reportingYear ? Number(u.reportingYear) : '',
    reportingPeriod: u.reportingPeriod || '',
    includeInReport: !!u.includeInReport,
    originalName: u.originalName || '',
    mimeType: u.mimeType || '',
    size: u.size || 0,
    fileName: u.fileName || '',
    url: u.url || '',
    createdAt: u.createdAt || new Date().toISOString(),
    meta: u.meta || {}
  };
}
function parseDataUrl(dataUrl=''){
  const m = String(dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!m) return null;
  return { mimeType: m[1], buffer: Buffer.from(m[2], 'base64') };
}
function extFromMime(mime, fallback='bin'){
  const map = {'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/webp':'webp','application/pdf':'pdf','text/csv':'csv','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'xlsx','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/json':'json','text/plain':'txt'};
  return map[mime] || fallback;
}
function periodYears(period){ return period.years || yearsForRange(period.startYear||2023, 1, period.endYear||2026, 12); }
function getUploadsForReport(period){
  const years = periodYears(period);
  return loadUploads().filter(u => {
    if (!u.includeInReport) return false;
    const y = Number(u.reportingYear);
    if (u.reportingYear && years.length) return years.includes(y);
    // no year means include (user marked for report)
    return true;
  });
}

app.get("/api/uploads", (req,res)=>{
  try { res.json(loadUploads().map(normalizeUpload)); } catch(e){ res.status(500).json({error:e.message}); }
});

app.post("/api/uploads", (req,res)=>{
  try {
    const body = req.body || {};
    const dataUrl = body.dataUrl || body.fileData;
    if (!dataUrl) return res.status(400).json({error:"file dataUrl is required"});
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) return res.status(400).json({error:"Invalid file dataUrl"});
    const mimeType = body.mimeType || parsed.mimeType;
    const ext = extFromMime(mimeType, (String(body.originalName||'').split('.').pop() || 'bin'));
    const id = Date.now().toString(36) + '_' + Math.random().toString(36).slice(2,8);
    const fileName = `${id}_${safeName(body.originalName || body.title || 'upload')}`.replace(new RegExp(`\\.${ext}$`,'i'),'') + '.' + ext;
    const diskPath = path.join(UPLOADS_DIR, fileName);
    fs.writeFileSync(diskPath, parsed.buffer);
    // copy to public for browser preview
    try { fs.copyFileSync(diskPath, path.join(PUBLIC, 'uploads', fileName)); } catch {}
    const item = normalizeUpload({
      id,
      type: body.type || (mimeType.startsWith('image/') ? 'image' : (mimeType.includes('sheet')||mimeType.includes('excel')||mimeType==='text/csv'||mimeType==='application/json' ? 'data' : 'document')),
      category: body.category || 'General',
      title: body.title || body.originalName || 'Untitled',
      caption: body.caption || '',
      reportingYear: body.reportingYear || '',
      reportingPeriod: body.reportingPeriod || '',
      includeInReport: body.includeInReport !== false,
      originalName: body.originalName || fileName,
      mimeType,
      size: parsed.buffer.length,
      fileName,
      url: `/public/uploads/${fileName}`,
      createdAt: new Date().toISOString(),
      meta: body.meta || {}
    });
    const list = loadUploads();
    list.unshift(item);
    saveUploads(list);
    res.json({ ok:true, item });
  } catch(e){ console.error(e); res.status(500).json({error:e.message}); }
});

app.patch("/api/uploads/:id", (req,res)=>{
  try {
    const id=req.params.id; const body=req.body||{};
    const list=loadUploads(); const item=list.find(x=>x.id===id);
    if(!item) return res.status(404).json({error:'Not found'});
    if (body.includeInReport !== undefined) item.includeInReport = !!body.includeInReport;
    if (body.title !== undefined) item.title = String(body.title);
    if (body.caption !== undefined) item.caption = String(body.caption);
    saveUploads(list);
    res.json({ok:true, item:normalizeUpload(item)});
  } catch(e){ res.status(500).json({error:e.message}); }
});

app.delete("/api/uploads/:id", (req,res)=>{
  try {
    const id = req.params.id;
    const list = loadUploads();
    const item = list.find(x=>x.id===id);
    const next = list.filter(x=>x.id!==id);
    saveUploads(next);
    if (item && item.fileName) {
      for (const p of [path.join(UPLOADS_DIR,item.fileName), path.join(PUBLIC,'uploads',item.fileName)]) { try { fs.unlinkSync(p); } catch {} }
    }
    res.json({ok:true});
  } catch(e){ res.status(500).json({error:e.message}); }
});

app.post("/api/records", (req,res)=>{
  try {
    const body = req.body || {};
    const recordType = body.recordType;
    const record = body.record || {};
    const data = loadData();
    let addedTo = null;
    if (recordType === 'directLabour') {
      const row = {
        sn: (data.directLabour||[]).length + 1,
        year: Number(record.year),
        zone: String(record.zone||'').trim(),
        state: String(record.state||'').trim(),
        roadOrBridge: String(record.roadOrBridge||'').trim(),
        budgetHead: String(record.budgetHead||'').trim(),
        contractor: String(record.contractor||'').trim(),
        approvedAmount: Number(record.approvedAmount||0),
        amountReleased: Number(record.amountReleased||0),
        status: String(record.status||'Other').trim(),
        sourceSheet: 'Manual Input',
        remarks: String(record.remarks||'').trim()
      };
      if (!row.year || !row.zone || !row.roadOrBridge) return res.status(400).json({error:'year, zone, and road/project are required'});
      data.directLabour = data.directLabour || [];
      data.directLabour.push(row);
      data.directLabourSummary = buildDlSummary(data.directLabour);
      addedTo = 'directLabour';
    } else if (recordType === 'eastAnnual') {
      const map = {
        'Contracts Awarded': record.contractsAwarded,
        'Total Contract Value (NGN)': record.contractValue,
        'Amount Certified (NGN)': record.amountCertified,
        'Federal Maintained Roads (KM)': record.roadsKm,
        'Federal Potholes Patched (M2)': record.potholesM2,
        'Bridges/Culverts': record.bridges,
        'Jobs': record.jobs,
        'Roads Rehabilitated (KM)': record.rehabKm,
        'Notes': record.notes !== undefined ? String(record.notes).trim() : undefined
      };
      const patch = { Year: Number(record.year) };
      for (const [k,v] of Object.entries(map)) if (v !== undefined && v !== '') patch[k] = (k==='Notes') ? v : Number(v||0);
      if (!patch.Year) return res.status(400).json({error:'year is required'});
      data.east = data.east || {}; data.east.annual = data.east.annual || [];
      const idx = data.east.annual.findIndex(r => Number(r.Year) === patch.Year);
      if (idx >= 0) data.east.annual[idx] = { ...data.east.annual[idx], ...patch };
      else data.east.annual.push({ Year:patch.Year, 'Federal Maintained Roads (KM)':0, 'Federal Roads Made Motorable (KM)':0, 'Federal Potholes Patched (M2)':0, 'Federal Drains/Culverts (KM)':0, 'Federal Washouts Reinstated':0, 'Federal Bridges Maintained':0, 'Federal Bridges Constructed':0, 'Federal Jobs Created':0, 'Contracts Awarded':0, 'Total Contract Value (NGN)':0, 'Amount Certified (NGN)':0, 'Physically Complete (100%)':0, 'In Progress (<100%)':0, 'Completion Not Reported':0, 'Coverage':'Available', ...patch });
      data.east.annual.sort((a,b)=>Number(a.Year)-Number(b.Year));
      addedTo = 'east.annual';
    } else if (recordType === 'westAnnual') {
      const patch = { Year: Number(record.year) };
      const wmap = {
        'Contracts awarded': record.contractsAwarded,
        'Completed': record.completed,
        'Not complete': record.notComplete,
        'Award value (project rows, NGN)': record.awardValue,
        'Certified to date (NGN)': record.amountCertified,
        'Federal Roads Maintained (Km)': record.roadsKm,
        'Federal Potholes patched (Sqm)': record.potholesM2,
        'Road length rehabilitated (km)': record.rehabKm,
        'Bridges/Culverts works (no.)': record.bridges,
        'Jobs created': record.jobs
      };
      for (const [k,v] of Object.entries(wmap)) if (v !== undefined && v !== '') patch[k] = Number(v||0);
      if (record.notes !== undefined) patch['Notes'] = String(record.notes).trim();
      if (patch['Completed'] !== undefined || patch['Not complete'] !== undefined || patch['Contracts awarded'] !== undefined) {
        const existing = data.west?.annualContracts?.find(r => Number(r.Year) === patch.Year) || {};
        const completed = patch['Completed'] !== undefined ? patch['Completed'] : Number(existing['Completed']||0);
        const notComplete = patch['Not complete'] !== undefined ? patch['Not complete'] : Number(existing['Not complete']||0);
        const awarded = patch['Contracts awarded'] !== undefined ? patch['Contracts awarded'] : (completed + notComplete);
        patch['Contracts awarded'] = awarded; patch['Completed'] = completed; patch['Not complete'] = notComplete;
        patch['Completion rate'] = awarded ? (completed/awarded) : 0;
      }
      if (!patch.Year) return res.status(400).json({error:'year is required'});
      data.west = data.west || {}; data.west.annualContracts = data.west.annualContracts || [];
      const idx = data.west.annualContracts.findIndex(r => Number(r.Year) === patch.Year);
      if (idx >= 0) data.west.annualContracts[idx] = { ...data.west.annualContracts[idx], ...patch };
      else data.west.annualContracts.push({ Year:patch.Year, 'Contracts awarded':0, 'Completed':0, 'Not complete':0, 'Completion rate':0, 'Award value (project rows, NGN)':0, 'Certified to date (NGN)':0, 'Federal Roads Maintained (Km)':0, 'Federal Potholes patched (Sqm)':0, 'General Roads Maintained (Km)':0, 'General Potholes patched (Sqm)':0, ...patch });
      const years = data.west.annualContracts.filter(r=>String(r.Year).toLowerCase()!=='combined');
      const combined = { Year:'Combined', 'Contracts awarded':0, Completed:0, 'Not complete':0, 'Completion rate':0, 'Award value (project rows, NGN)':0, 'Certified to date (NGN)':0, 'Federal Roads Maintained (Km)':0, 'Federal Potholes patched (Sqm)':0 };
      years.forEach(r=>{ ['Contracts awarded','Completed','Not complete','Award value (project rows, NGN)','Certified to date (NGN)','Federal Roads Maintained (Km)','Federal Potholes patched (Sqm)'].forEach(k=>combined[k]+=Number(r[k]||0)); });
      combined['Completion rate'] = combined['Contracts awarded'] ? combined.Completed/combined['Contracts awarded'] : 0;
      data.west.annualContracts = [...years.sort((a,b)=>Number(a.Year)-Number(b.Year)), combined];
      addedTo = 'west.annualContracts';
    } else if (recordType === 'generalNote') {
      data.notes = data.notes || [];
      data.notes.unshift({ id: Date.now().toString(36), title: String(record.title||'Note'), period: String(record.period||''), category: String(record.category||'General'), details: String(record.details||''), createdAt: new Date().toISOString() });
      addedTo = 'notes';
    } else {
      return res.status(400).json({error:'Unsupported recordType'});
    }
    data.meta = data.meta || {}; data.meta.lastUpdated = new Date().toISOString();
    fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2));
    res.json({ ok:true, addedTo });
  } catch(e){ console.error(e); res.status(500).json({error:e.message}); }
});

app.get("/api/summary", (req, res) => {
  try {
    const period = getPeriod(req);
    const stream = getStream(req);
    const d = applyStreamFilter(filterByPeriod(loadData(), period), stream);
    const dl = d.directLabourSummary;
    const eastAnnual = d.east.annual || [];
    const westAnnual = d.west.annualContracts || [];
    const eastContracts = eastAnnual.reduce((a, r) => a + (Number(r["Contracts Awarded"]) || 0), 0);
    const eastValue = eastAnnual.reduce((a, r) => a + (Number(r["Total Contract Value (NGN)"]) || 0), 0);
    const eastCertified = eastAnnual.reduce((a, r) => a + (Number(r["Amount Certified (NGN)"]) || 0), 0);
    const westYears = westAnnual.filter(r => String(r["Year"]).toLowerCase() !== "combined");
    const westContracts = westYears.reduce((a,r)=>a+(Number(r["Contracts awarded"])||0),0);
    const westValue = westYears.reduce((a,r)=>a+(Number(r["Award value (project rows, NGN)"])||0),0);
    const westCertified = westYears.reduce((a,r)=>a+(Number(r["Certified to date (NGN)"])||0),0);
    const westCompleted = westYears.reduce((a,r)=>a+(Number(r["Completed"])||0),0);
    const unified = unifiedTotals(d);
    res.json({
      meta: d.meta,
      directLabour: dl,
      east: { contracts: eastContracts, value: eastValue, certified: eastCertified, annual: eastAnnual },
      west: { contracts: westContracts, value: westValue, certified: westCertified, completed: westCompleted, annual: westAnnual },
      unified,
      totals: {
        allProjects: unified.totalProjects,
        allValue: unified.totalValue,
        allCertifiedOrReleased: unified.totalCertOrRelease,
        completionRate: ((dl.completed + westCompleted) / (dl.count + westContracts)) * 100
      }
    });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

function buildDLRows(d) {
  return (d.directLabour || []).map(r => [r.year, r.state, r.zone, r.approval, r.description, r.approved, r.released, r.pct, r.status]);
}
const DL_HEADERS = ["Year","State","Zone","Approval No.","Description","Approved (NGN)","Released (NGN)","%","Status"];

function makeDocTable(headers, rows, widths) {
  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map(h => new TableCell({
      shading: { type: ShadingType.CLEAR, fill: "1F6B3A", color: "auto" },
      children: [new Paragraph({ children: [new TextRun({ text: h, bold: true, color: "FFFFFF", size: 16, font: "Times New Roman" })] })],
      margins: { top: 60, bottom: 60, left: 80, right: 80 }
    }))
  });
  const safeRows = rows && rows.length ? rows : [headers.map((_,i)=> i===0 ? "No data available for the selected period/stream." : "")];
  const dataRows = safeRows.map((row, idx) => new TableRow({
    children: row.map((cell, i) => new TableCell({
      shading: { type: ShadingType.CLEAR, fill: idx % 2 === 0 ? "F7FAF7" : "FFFFFF", color: "auto" },
      width: widths && widths[i] ? { size: widths[i], type: WidthType.PERCENTAGE } : undefined,
      children: [new Paragraph({ children: [new TextRun({ text: safe(cell), size: 16, font: "Times New Roman" })] })],
      margins: { top: 40, bottom: 40, left: 60, right: 60 }
    }))
  }));
  return new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [headerRow, ...dataRows] });
}

function docSectionTitle(text) {
  return new Paragraph({ spacing: { before: 260, after: 120 }, children: [new TextRun({ text, bold: true, color: "1F6B3A", size: 28, font: "Times New Roman" })] });
}
function docSub(text) {
  return new Paragraph({ spacing: { before: 120, after: 80 }, children: [new TextRun({ text, bold: true, color: "D97706", size: 22, font: "Times New Roman" })] });
}
function docPara(text, opts={}) {
  return new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text, size: 22, font: "Times New Roman", ...opts })] });
}


function periodMetaLine(period, d) {
  return `Reporting Period: ${period.label} | Work Stream: ${d.meta.streamLabel || "All Work Streams"}`;
}

function makeCoverChildren(period, d, subtitle) {
  const children = [
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: "FEDERAL ROADS MAINTENANCE AGENCY (FERMA)", bold: true, color: "1F6B3A", size: 30, font: "Times New Roman" })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: "163, Aminu Kano Crescent, Wuse II, Abuja | www.ferma.gov.ng", size: 18, color: "555555", font: "Times New Roman" })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, children: [new TextRun({ text: subtitle, bold: true, color: "D97706", size: 30, font: "Times New Roman" })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: "Reporting Period: " + period.label, bold: true, size: 24, color: "1A2B22", font: "Times New Roman" })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 60 }, children: [new TextRun({ text: "Work Stream: " + (d.meta.streamLabel || "All Work Streams"), size: 20, color: "444444", font: "Times New Roman" })] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 180 }, children: [new TextRun({ text: "Generated from Main Inputs (Direct Labour, East Operations, West Operations)", size: 17, color: "666666", font: "Times New Roman", italics: true })] }),
  ];
  if (period.note) {
    children.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 120 }, shading:{type:ShadingType.CLEAR, fill:"FFF8E1", color:"auto"}, children: [new TextRun({ text: "Data availability note: " + period.note, size: 16, color: "8A5A00", font: "Times New Roman", italics: true })] }));
  }
  return children;
}

function sum(arr, key){ return (arr||[]).reduce((a,r)=>a + (Number(r[key])||0), 0); }

function getReportImages(d, period, limit=6){
  const uploads = getUploadsForReport(period).filter(u=>u.type==='image');
  // only include images that exist on disk
  const items = [];
  for (const u of uploads) {
    const p = path.join(UPLOADS_DIR, u.fileName || '');
    if (u.fileName && fs.existsSync(p)) items.push({ ...u, diskPath: p });
    if (items.length >= limit) break;
  }
  return items;
}
function docImageParagraphs(images, title='Photo Evidence / Uploaded Images') {
  if (!images.length) return [];
  const out = [docSectionTitle(title), docPara('Selected images uploaded for the reporting period (included in report).')];
  images.forEach((img, idx) => {
    try {
      const data = fs.readFileSync(img.diskPath);
      const dims = { width: 520, height: 300 };
      out.push(new Paragraph({ spacing:{before:120, after:60}, children:[new ImageRun({ data, transformation: dims })] }));
      out.push(new Paragraph({ spacing:{after:120}, children:[new TextRun({ text: `${idx+1}. ${img.title}${img.caption ? ' — ' + img.caption : ''}${img.reportingYear ? ' ('+img.reportingYear+')' : ''}`, italics:true, size:16, color:'555555', font:'Times New Roman' })] }));
    } catch {}
  });
  return out;
}

function unifiedTotals(d) {
  const dl = d.directLabourSummary || buildDlSummary(d.directLabour||[]);
  const east = d.east.annual || [];
  const west = d.west.annualContracts || [];
  const westYears = west.filter(r=>String(r.Year).toLowerCase()!=='combined');
  const eastContracts = sum(east,'Contracts Awarded');
  const westContracts = westYears.reduce((a,r)=>a+(Number(r['Contracts awarded'])||0),0);
  const eastValue = sum(east,'Total Contract Value (NGN)');
  const westValue = westYears.reduce((a,r)=>a+(Number(r['Award value (project rows, NGN)'])||0),0);
  const eastCert = sum(east,'Amount Certified (NGN)');
  const westCert = westYears.reduce((a,r)=>a+(Number(r['Certified to date (NGN)'])||0),0);
  const eastRoads = sum(east,'Federal Maintained Roads (KM)');
  const westRoads = westYears.reduce((a,r)=>a+(Number(r['Federal Roads Maintained (Km)'])||0),0);
  const eastPotholes = sum(east,'Federal Potholes Patched (M2)');
  const westPotholes = westYears.reduce((a,r)=>a+(Number(r['Federal Potholes patched (Sqm)'])||0),0);
  const totalProjects = (dl.count||0) + eastContracts + westContracts;
  const totalValue = (dl.approved||0) + eastValue + westValue;
  const totalCertOrRelease = (dl.released||0) + eastCert + westCert;
  return {
    totalProjects, totalValue, totalCertOrRelease,
    dlProjects: dl.count||0, dlApproved: dl.approved||0, dlReleased: dl.released||0, dlCompleted: dl.completed||0,
    opsContracts: eastContracts+westContracts, eastContracts, westContracts,
    eastValue, westValue, eastCert, westCert,
    roadsKm: eastRoads+westRoads, potholesM2: eastPotholes+westPotholes
  };
}
function buildUnifiedScorecardNodes(d){
  const u = unifiedTotals(d);
  return [
    docSub("Unified Combined KPI (Direct Labour + East + West Operations)"),
    docPara("Combined figures are the arithmetic sum of the three work streams and are presented for high-level overview; each stream uses its own reporting basis (see Section 6 notes).", {italics:true, size:17, color:'666666'}),
    makeDocTable(["Combined Indicator","Value"], [
      ["Total Projects / Contracts (All Streams)", fmtN(u.totalProjects)],
      ["Combined Approved / Awarded Value", fmtMoneyFull(u.totalValue)],
      ["Combined Released / Certified Value", fmtMoneyFull(u.totalCertOrRelease)],
      ["Direct Labour Projects / Completed", `${fmtN(u.dlProjects)} / ${fmtN(u.dlCompleted)} (${pct(u.dlCompleted, u.dlProjects)})`],
      ["Operations Contracts (East + West)", fmtN(u.opsContracts)],
      ["East Operations Contracts / Value", `${fmtN(u.eastContracts)} / ${fmtMoneyFull(u.eastValue)}`],
      ["West Operations Contracts / Value", `${fmtN(u.westContracts)} / ${fmtMoneyFull(u.westValue)}`],
      ["Federal Roads Maintained (East + West)", fmtN(u.roadsKm) + " km"],
      ["Potholes Patched (East + West)", fmtN(u.potholesM2) + " m²"],
    ])
  ];
}

function buildAgencyDoc(period, d) {
  const dl = d.directLabourSummary || buildDlSummary(d.directLabour||[]);
  const east = d.east.annual || [];
  const west = d.west.annualContracts || [];
  const westCombined = west.find(r => String(r.Year).toLowerCase()==='combined') || {};
  const eastTotal = {contracts: sum(east,'Contracts Awarded'), value: sum(east,'Total Contract Value (NGN)'), certified: sum(east,'Amount Certified (NGN)'), roads: sum(east,'Federal Maintained Roads (KM)'), potholes: sum(east,'Federal Potholes Patched (M2)') };

  const yearRows = (dl.byYear||[]).map(y => [y.year, y.count, fmtMoneyFull(y.approved), fmtMoneyFull(y.released), y.completed, y.inProgress, pct(y.completed, y.count)]);
  const zoneRows = (dl.byZone||[]).map(z => [z.zone, z.count, fmtMoneyFull(z.approved), fmtMoneyFull(z.released)]);
  const eastAnnual = east.map(r => [r.Year, r["Contracts Awarded"]??"", fmtMoneyFull(r["Total Contract Value (NGN)"]||0), fmtMoneyFull(r["Amount Certified (NGN)"]||0), fmtN(r["Federal Maintained Roads (KM)"]||0), fmtN(r["Federal Potholes Patched (M2)"]||0)]);
  const westAnnual = west.map(r => [r.Year, r["Contracts awarded"]??"", r["Completed"]??"", r["Not complete"]??"", ((Number(r["Completion rate"])||0)*100).toFixed(1)+"%", fmtMoneyFull(r["Award value (project rows, NGN)"]||0), fmtMoneyFull(r["Certified to date (NGN)"]||0)]);

  return new Document({
    styles: { default: { document: { run: { font: "Times New Roman", size: 22 } } } },
    sections: [{
      properties: { page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "FERMA Performance Report | " + period.label, italics: true, size: 16, color: "666666", font: "Times New Roman" })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Page ", size: 16, font: "Times New Roman" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, font: "Times New Roman" }), new TextRun({ text: " | Federal Roads Maintenance Agency | " + period.label, size: 16, font: "Times New Roman", color: "666666" })] })] }) },
      children: [
        ...makeCoverChildren(period, d, "FERMA ACHIEVEMENTS / PERFORMANCE REPORT"),
        docSectionTitle("1. Preface"),
        docPara("The Federal Roads Maintenance Agency (FERMA) presents this performance report for the selected reporting period. The report consolidates Direct Labour and Operations (East and West) data from the approved main inputs and is intended for management review and decision-making."),
        docPara(periodMetaLine(period,d), {bold:true, color:"1F6B3A"}),
        docSectionTitle("2. Executive Summary"),
        ...buildUnifiedScorecardNodes(d),
        makeDocTable(["Indicator","Value"], [
          ["Reporting Period", period.label],
          ["Work Stream", d.meta.streamLabel || "All Work Streams"],
          ["Direct Labour Projects", fmtN(dl.count)],
          ["Direct Labour Approved Amount", fmtMoneyFull(dl.approved)],
          ["Direct Labour Released Amount", fmtMoneyFull(dl.released)],
          ["Direct Labour Completed", `${fmtN(dl.completed)} (${pct(dl.completed, dl.count)})`],
          ["Direct Labour In Progress / Other", `${fmtN(dl.inProgress)} / ${fmtN(dl.other)}`],
          ["East Operations Contracts (selected period)", fmtN(eastTotal.contracts)],
          ["East Operations Contract Value", fmtMoneyFull(eastTotal.value)],
          ["East Operations Amount Certified", fmtMoneyFull(eastTotal.certified)],
          ["West Operations Contracts (selected period)", fmtN(westCombined["Contracts awarded"]||0)],
          ["West Operations Award Value", fmtMoneyFull(westCombined["Award value (project rows, NGN)"]||0)],
          ["West Operations Amount Certified", fmtMoneyFull(westCombined["Certified to date (NGN)"]||0)],
        ]),
        ...( (d.directLabourSummary.count>0) ? [
          docSectionTitle("3. Direct Labour — Annual Performance"),
          makeDocTable(["Year","Projects","Approved (NGN)","Released (NGN)","Completed","In Progress","Completion %"], yearRows),
          docSub("Direct Labour by Geopolitical Zone"),
          makeDocTable(["Zone","Projects","Approved (NGN)","Released (NGN)"], zoneRows),
        ] : [docSectionTitle("3. Direct Labour"), docPara("No Direct Labour records available for the selected reporting period / work stream.")]),

        ...((d.east.annual||[]).length ? [
          docSectionTitle("4. East Operations — Annual KPI Summary (Federal)"),
          makeDocTable(["Year","Contracts","Contract Value (NGN)","Amount Certified (NGN)","Maintained Roads (KM)","Potholes Patched (M2)"], eastAnnual),
        ] : [docSectionTitle("4. East Operations"), docPara("No East Operations records available for the selected reporting period / work stream.")]),

        ...((d.west.annualContracts||[]).length ? [
          docSectionTitle("5. West Operations — Annual Contract Summary"),
          makeDocTable(["Year","Contracts","Completed","Not Complete","Completion Rate","Award Value (NGN)","Certified (NGN)"], westAnnual),
        ] : [docSectionTitle("5. West Operations"), docPara("No West Operations records available for the selected reporting period / work stream.")]),

        ...docImageParagraphs(getReportImages(d, period, 6), "7. Photo Evidence / Uploaded Images"),
        docSectionTitle("6. Data Availability / Notes"),
        docPara("Reporting period: " + period.label + ". Work stream: " + (d.meta.streamLabel||"All Work Streams") + "."),
        ...(period.note ? [docPara("Availability note: " + period.note)] : []),
        docPara("Direct Labour data source: Direct Labour register (631 project records, 2023-2026)."),
        docPara("East Operations data source: East_Operations_KPI_Annual_Summary_2023-2026.xlsx (federal KPI & project register). 2026 East operations source data not found in inputs."),
        docPara("West Operations data source: West_Operations_KPI_Consolidated_2023-2025.xlsx & KPI WEST OPS.xlsx. 2026 West operations workbook not present in supplied folder."),
        docPara("Amount certified is reported as execution evidence/proxy and is not presented as verified cash expenditure."),
        docPara("Where selected periods extend beyond available source coverage, unavailable values are shown as not available / no records and are not inferred."),
      ]
    }]
  });
}

function buildPublicDoc(period, d) {
  const dl = d.directLabourSummary || buildDlSummary(d.directLabour||[]);
  const east = d.east.annual || [];
  const west = d.west.annualContracts || [];
  const westCombined = west.find(r => String(r.Year).toLowerCase()==='combined') || {};
  const eastTotal = {contracts: sum(east,'Contracts Awarded'), roads: sum(east,'Federal Maintained Roads (KM)'), potholes: sum(east,'Federal Potholes Patched (M2)') };
  const zoneRows = (dl.byZone||[]).slice(0,6).map(z => [z.zone, fmtN(z.count), fmtMoneyFull(z.approved)]);
  return new Document({
    styles: { default: { document: { run: { font: "Times New Roman", size: 22 } } } },
    sections: [{
      properties: { page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } } },
      headers: { default: new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: "FERMA Public Performance Summary | " + period.label, italics: true, size: 16, color: "666666", font: "Times New Roman" })] })] }) },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Page ", size: 16, font: "Times New Roman" }), new TextRun({ children: [PageNumber.CURRENT], size: 16, font: "Times New Roman" }), new TextRun({ text: " | FERMA | " + period.label, size: 16, font: "Times New Roman", color: "666666" })] })] }) },
      children: [
        ...makeCoverChildren(period, d, "FERMA ACHIEVEMENTS (PUBLIC SUMMARY)"),
        docSectionTitle("Executive Summary"),
        docPara("This public summary presents key FERMA achievements for the selected reporting period in a simplified format."),
        ...buildUnifiedScorecardNodes(d),
        makeDocTable(["Key Result","Value"], [
          ["Reporting Period", period.label],
          ["Direct Labour Projects", fmtN(dl.count)],
          ["Direct Labour Projects Completed", `${fmtN(dl.completed)} (${pct(dl.completed, dl.count)})`],
          ["Direct Labour Approved Amount", fmtMoneyFull(dl.approved)],
          ["Direct Labour Funds Released", fmtMoneyFull(dl.released)],
          ["East Operations Contracts", fmtN(eastTotal.contracts)],
          ["Federal Roads Maintained (East, KM)", fmtN(eastTotal.roads)],
          ["Potholes Patched (East, m2)", fmtN(eastTotal.potholes)],
          ["West Operations Contracts", fmtN(westCombined["Contracts awarded"]||0)],
          ["West Operations Completion Rate", ((Number(westCombined["Completion rate"])||0)*100).toFixed(1) + "%"],
        ]),
        docSectionTitle("Direct Labour by Geopolitical Zone"),
        makeDocTable(["Zone","Projects","Approved Amount (NGN)"], zoneRows.length?zoneRows:[["No data available","",""]]),
        ...docImageParagraphs(getReportImages(d, period, 4), "Photo Evidence / Uploaded Images"),
        docSectionTitle("Note"),
        docPara("This is a minimal public report. Detailed operational and financial records are available in the agency report."),
        ...(period.note ? [docPara("Data availability note: " + period.note)] : []),
      ]
    }]
  });
}


function applyDocxResponse(res, buffer, filename) {
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(buffer);
}

function getPictures(req) {
  const v = String((req.query && req.query.pictures) || "with").toLowerCase();
  return !["without", "none", "0", "false", "no"].includes(v);
}
function buildTemplateContext(req) {
  const period = getPeriod(req);
  const stream = getStream(req);
  const format = getFormat(req);
  const pictures = getPictures(req);
  const d = applyStreamFilter(filterByPeriod(loadData(), period), stream);
  const tmpDir = path.join(os.tmpdir(), `ferma_tpl_${Date.now()}_${Math.random().toString(16).slice(2)}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const model = templateReport.buildModel({
    period, d, format, pictures,
    uploads: getUploadsForReport(period),
    uploadsDir: UPLOADS_DIR,
    assetsDir: path.join(ROOT, "data", "template-assets"),
    rootDir: ROOT
  });
  const charts = templateReport.generateCharts(model, tmpDir);
  return { period, stream, format, pictures, model, charts, tmpDir };
}
function cleanupTmp(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }

app.get("/api/export/docx", async (req, res) => {
  let ctx = null;
  try {
    ctx = buildTemplateContext(req);
    ctx.model.toc = computeToc(ctx.model, ctx.charts);
    const buffer = await buildTemplateDocx(ctx.model, ctx.charts);
    const name = `FERMA_Achievements_Report_${ctx.period.key || "custom"}_${ctx.pictures ? "with" : "without"}_pictures.docx`;
    applyDocxResponse(res, buffer, name);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to build DOCX report", detail: String(e.message || e) });
  } finally {
    if (ctx) cleanupTmp(ctx.tmpDir);
  }
});

function addTitleSheet(ws, title, subtitleLines) {
  ws.mergeCells("A1:H1"); ws.getCell("A1").value = title;
  ws.getCell("A1").font = { name: "Times New Roman", bold: true, size: 16, color: { argb: "FF1F6B3A" } };
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 28;
  subtitleLines.forEach((line, i) => {
    const row = 3 + i;
    ws.mergeCells(`A${row}:H${row}`);
    ws.getCell(`A${row}`).value = line;
    ws.getCell(`A${row}`).font = { name: "Times New Roman", size: 11, italic: i>1, color: { argb: i===0?"FF1A2B22":"FF555555" } };
    ws.getCell(`A${row}`).alignment = { horizontal: "center" };
  });
}

function styleHeaderRow(row) {
  row.eachCell(c => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Times New Roman", size: 11 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F6B3A" } };
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    c.border = { top:{style:'thin'}, left:{style:'thin'}, bottom:{style:'thin'}, right:{style:'thin'} };
  });
  row.height = 20;
}
function addTableSheet(wb, name, headers, rows, opts={}) {
  const ws = wb.addWorksheet(name);
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.columns = headers.map((h, i) => ({ header: h, key: `c${i}`, width: opts.widths?.[i] || Math.max(14, Math.min(28, String(h).length + 6)) }));
  styleHeaderRow(ws.getRow(1));
  rows.forEach(r => {
    const row = ws.addRow(r);
    row.eachCell((c, colNumber) => {
      c.font = { name: "Times New Roman", size: 10 };
      c.border = { top:{style:'thin',color:{argb:'FFE5E7EB'}}, left:{style:'thin',color:{argb:'FFE5E7EB'}}, bottom:{style:'thin',color:{argb:'FFE5E7EB'}}, right:{style:'thin',color:{argb:'FFE5E7EB'}} };
      const v = row.getCell(colNumber).value;
      if (typeof v === 'number') c.numFmt = opts.numFmt?.[colNumber-1] || '#,##0.00';
    });
  });
  if (opts.totals) {
    const tr = ws.addRow(opts.totals);
    tr.eachCell(c => { c.font={name:"Times New Roman",bold:true,size:10}; c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFFFF8E1'}}; c.border={top:{style:'thin'},left:{style:'thin'},bottom:{style:'thin'},right:{style:'thin'}}; });
  }
  ws.autoFilter = { from: {row:1,column:1}, to: {row:1,column:headers.length} };
  return ws;
}

function pctNum(a,b){ return b ? (a/b) : 0; }

function buildXlsxWithPython(d, period, format, pictures) {
  const tmp = path.join(os.tmpdir(), `ferma_xlsx_${Date.now()}_${Math.random().toString(16).slice(2)}.json`);
  const out = path.join(os.tmpdir(), `ferma_${format}_${Date.now()}_${Math.random().toString(16).slice(2)}.xlsx`);
  const assetsDir = path.join(ROOT, 'data', 'template-assets');
  const manifest = templateReport.loadManifest(assetsDir);
  const ps = templateReport.buildPictureSection(manifest, assetsDir, period, getUploadsForReport(period), UPLOADS_DIR, pictures, format);
  const plates = ps ? ps.zones.flatMap(z => z.plates.map(p => ({
    zone: z.title, state: p.state, tag: p.tag, title: p.title,
    beforePath: p.beforePath, afterPath: p.afterPath, source: p.source
  }))) : [];
  const payload = {
    data: d,
    period: { label: period.label, key: period.key||'custom' },
    note: period.note || '',
    pictures: !!pictures,
    uploadsDir: UPLOADS_DIR,
    images: getReportImages(d, period, 6).map(i=>({ title:i.title, caption:i.caption, reportingYear:i.reportingYear, filePath:i.diskPath, fileName:i.fileName })),
    plates,
    fieldEvidence: ps ? ps.fieldEvidence : []
  };
  fs.writeFileSync(tmp, JSON.stringify(payload));
  const script = path.join(ROOT, 'scripts', 'export_report_xlsx.py');
  const py = process.env.PYTHON || 'python';
  const res = spawnSync(py, [script, tmp, out, format], { encoding: 'utf-8' });
  try { fs.unlinkSync(tmp); } catch {}
  if (res.error) throw res.error;
  if (res.status !== 0) throw new Error(res.stderr || res.stdout || 'Python XLSX export failed');
  return out;
}

app.get("/api/export/xlsx", async (req, res) => {
  try {
    const period = getPeriod(req);
    const stream = getStream(req);
    const format = getFormat(req);
    const pictures = getPictures(req);
    const d = applyStreamFilter(filterByPeriod(loadData(), period), stream);
    const name = `FERMA_Achievements_Report_${period.key||"custom"}_${pictures ? "with" : "without"}_pictures.xlsx`;
    const outPath = buildXlsxWithPython(d, period, format, pictures);
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    const buf = fs.readFileSync(outPath);
    res.send(buf);
    try { fs.unlinkSync(outPath); } catch {}
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to build XLSX report", detail: String(e.message||e) });
  }
});

function pdfHeader(doc, period, d, subtitle) {
  doc.fillColor("#1F6B3A").fontSize(16).font("Times-Bold").text("FEDERAL ROADS MAINTENANCE AGENCY (FERMA)", { align: "center" });
  doc.moveDown(0.2); doc.fillColor("#D97706").fontSize(13).text(subtitle, { align: "center" });
  doc.moveDown(0.3); doc.fillColor("#1A2B22").fontSize(10).font("Times-Bold").text(`Reporting Period: ${period.label}`, { align: "center" });
  doc.font("Times-Roman").fillColor("#444444").text(`Work Stream: ${d.meta.streamLabel || "All Work Streams"}`, { align: "center" });
  doc.moveDown(0.2); doc.fillColor("#666666").fontSize(8).text("Generated from Main Inputs (Direct Labour, East Operations, West Operations)", { align: "center" });
  if (period.note) { doc.moveDown(0.2); doc.fillColor("#8A5A00").fontSize(8).text(`Data availability note: ${period.note}`, { align: "center" }); }
  doc.moveDown(0.8);
}
function pdfSection(doc, title) { doc.moveDown(0.5); doc.fillColor("#1F6B3A").fontSize(12).font("Times-Bold").text(title); doc.moveDown(0.15); doc.moveTo(doc.page.margins.left, doc.y).lineTo(doc.page.width - doc.page.margins.right, doc.y).strokeColor("#D9A441").lineWidth(1).stroke(); doc.moveDown(0.3); }
function pdfLine(doc, text, opts={}) { doc.fillColor(opts.color||"#1A2B22").fontSize(opts.size||9).font(opts.bold?"Times-Bold":"Times-Roman").text(text, { align: opts.align||"left" }); }
function pdfKV(doc, items) { items.forEach(([k,v])=>{ doc.font("Times-Bold").fillColor("#1A2B22").fontSize(9).text(`${k}: `,{continued:true}); doc.font("Times-Roman").fillColor("#333333").text(String(v)); }); }
function checkPage(doc, needed=80) { if (doc.y > doc.page.height - doc.page.margins.bottom - needed) doc.addPage(); }

function pdfUnifiedScorecard(doc, d){
  const u = unifiedTotals(d);
  pdfLine(doc, "Unified Combined KPI (Direct Labour + East + West Operations)", {bold:true, color:'#1F6B3A'});
  doc.moveDown(0.15);
  pdfKV(doc, [
    ["Total Projects / Contracts (All Streams)", fmtN(u.totalProjects)],
    ["Combined Approved / Awarded Value", fmtMoneyFull(u.totalValue)],
    ["Combined Released / Certified Value", fmtMoneyFull(u.totalCertOrRelease)],
    ["Direct Labour Projects / Completed", `${fmtN(u.dlProjects)} / ${fmtN(u.dlCompleted)} (${pct(u.dlCompleted, u.dlProjects)})`],
    ["Operations Contracts (East + West)", fmtN(u.opsContracts)],
    ["Federal Roads Maintained (East + West)", fmtN(u.roadsKm) + " km"],
    ["Potholes Patched (East + West)", fmtN(u.potholesM2) + " m2"],
  ]);
  doc.moveDown(0.2);
}
function pdfImages(doc, period, d, limit=6){
  const images = getReportImages(d, period, limit);
  if (!images.length) return;
  checkPage(doc, 120);
  pdfSection(doc, "Photo Evidence / Uploaded Images");
  images.forEach((img, idx)=>{
    try {
      checkPage(doc, 220);
      doc.image(img.diskPath, { fit: [420, 230], align: 'center' });
      doc.moveDown(0.2);
      pdfLine(doc, `${idx+1}. ${img.title}${img.caption ? ' — ' + img.caption : ''}${img.reportingYear ? ' ('+img.reportingYear+')' : ''}`, {size:8, color:'#555555'});
      doc.moveDown(0.35);
    } catch {}
  });
}

function buildAgencyPdf(doc, period, d) {
  const dl = d.directLabourSummary || buildDlSummary(d.directLabour||[]);
  const east = d.east.annual || [];
  const west = d.west.annualContracts || [];
  const westCombined = west.find(r => String(r.Year).toLowerCase()==='combined') || {};
  const eastTotal = {contracts: sum(east,'Contracts Awarded'), value: sum(east,'Total Contract Value (NGN)'), certified: sum(east,'Amount Certified (NGN)') };
  pdfHeader(doc, period, d, "FERMA ACHIEVEMENTS / PERFORMANCE REPORT");
  pdfSection(doc, "1. Preface");
  pdfLine(doc, "The Federal Roads Maintenance Agency (FERMA) presents this performance report for the selected reporting period. The report consolidates Direct Labour and Operations (East and West) data from the approved main inputs and is intended for management review and decision-making.");
  pdfSection(doc, "2. Executive Summary");
  pdfUnifiedScorecard(doc, d);
  pdfKV(doc, [
    ["Reporting Period", period.label], ["Work Stream", d.meta.streamLabel||"All Work Streams"],
    ["Direct Labour Projects", fmtN(dl.count)], ["Direct Labour Approved Amount", fmtMoneyFull(dl.approved)],
    ["Direct Labour Released Amount", fmtMoneyFull(dl.released)], ["Direct Labour Completed", `${fmtN(dl.completed)} (${pct(dl.completed, dl.count)})`],
    ["Direct Labour In Progress / Other", `${fmtN(dl.inProgress)} / ${fmtN(dl.other)}`],
    ["East Operations Contracts (selected period)", fmtN(eastTotal.contracts)], ["East Operations Contract Value", fmtMoneyFull(eastTotal.value)], ["East Operations Amount Certified", fmtMoneyFull(eastTotal.certified)],
    ["West Operations Contracts (selected period)", fmtN(westCombined["Contracts awarded"]||0)], ["West Operations Award Value", fmtMoneyFull(westCombined["Award value (project rows, NGN)"]||0)], ["West Operations Amount Certified", fmtMoneyFull(westCombined["Certified to date (NGN)"]||0)],
  ]);

  pdfSection(doc, "3. Direct Labour — Annual Performance");
  if ((dl.byYear||[]).length===0) pdfLine(doc, "No Direct Labour records available for the selected reporting period / work stream.");
  (dl.byYear||[]).forEach(y => { checkPage(doc); pdfLine(doc, `• ${y.year}: ${y.count} projects | Approved ${fmtMoneyFull(y.approved)} | Released ${fmtMoneyFull(y.released)} | Completed ${y.completed} (${pct(y.completed, y.count)})`); });
  checkPage(doc); pdfLine(doc, "Direct Labour by Geopolitical Zone", {bold:true}); doc.moveDown(0.2);
  (dl.byZone||[]).forEach(z => { checkPage(doc); pdfLine(doc, `• ${z.zone}: ${z.count} projects | Approved ${fmtMoneyFull(z.approved)} | Released ${fmtMoneyFull(z.released)}`); });

  pdfSection(doc, "4. East Operations — Annual KPI Summary (Federal)");
  if (east.length===0) pdfLine(doc, "No East Operations records available for the selected reporting period / work stream.");
  east.forEach(r => { checkPage(doc); pdfLine(doc, `• ${r.Year}: ${r["Contracts Awarded"]} contracts | Value ${fmtMoneyFull(r["Total Contract Value (NGN)"]||0)} | Certified ${fmtMoneyFull(r["Amount Certified (NGN)"]||0)} | Roads ${fmtN(r["Federal Maintained Roads (KM)"]||0)} km | Potholes ${fmtN(r["Federal Potholes Patched (M2)"]||0)} m²`); });

  pdfSection(doc, "5. West Operations — Annual Contract Summary");
  if (west.length===0) pdfLine(doc, "No West Operations records available for the selected reporting period / work stream.");
  west.forEach(r => { checkPage(doc); pdfLine(doc, `• ${r.Year}: ${r["Contracts awarded"]} contracts | Completed ${r["Completed"]} | Rate ${((Number(r["Completion rate"])||0)*100).toFixed(1)}% | Award ${fmtMoneyFull(r["Award value (project rows, NGN)"]||0)} | Certified ${fmtMoneyFull(r["Certified to date (NGN)"]||0)}`); });

  pdfImages(doc, period, d, 6);
  pdfSection(doc, "6. Data Availability / Notes");
  pdfLine(doc, `Reporting period: ${period.label}. Work stream: ${d.meta.streamLabel||"All Work Streams"}.`);
  if (period.note) pdfLine(doc, `Availability note: ${period.note}`, {color:'#8A5A00'});
  pdfLine(doc, "Sources: Direct Labour register (data.json), East_Operations_KPI_Annual_Summary_2023-2026.xlsx, West_Operations_KPI_Consolidated_2023-2025.xlsx & KPI WEST OPS.xlsx.");
  pdfLine(doc, "2026 East/West operations source workbooks not present in supplied inputs. Amount certified is execution evidence/proxy, not verified cash expenditure.");
  pdfLine(doc, "Where selected periods extend beyond available source coverage, unavailable values are shown as not available / no records and are not inferred.");
}

function buildPublicPdf(doc, period, d) {
  const dl = d.directLabourSummary || buildDlSummary(d.directLabour||[]);
  const east = d.east.annual || [];
  const west = d.west.annualContracts || [];
  const westCombined = west.find(r => String(r.Year).toLowerCase()==='combined') || {};
  const eastTotal = {contracts: sum(east,'Contracts Awarded'), roads: sum(east,'Federal Maintained Roads (KM)'), potholes: sum(east,'Federal Potholes Patched (M2)') };
  pdfHeader(doc, period, d, "FERMA ACHIEVEMENTS (PUBLIC SUMMARY)");
  pdfSection(doc, "Executive Summary");
  pdfLine(doc, "This public summary presents key FERMA achievements for the selected reporting period in a simplified format.");
  pdfUnifiedScorecard(doc, d);
  doc.moveDown(0.3);
  pdfKV(doc, [
    ["Reporting Period", period.label],
    ["Direct Labour Projects", fmtN(dl.count)],
    ["Direct Labour Projects Completed", `${fmtN(dl.completed)} (${pct(dl.completed, dl.count)})`],
    ["Direct Labour Approved Amount", fmtMoneyFull(dl.approved)],
    ["Direct Labour Funds Released", fmtMoneyFull(dl.released)],
    ["East Operations Contracts", fmtN(eastTotal.contracts)],
    ["Federal Roads Maintained (East, KM)", fmtN(eastTotal.roads)],
    ["Potholes Patched (East, m2)", fmtN(eastTotal.potholes)],
    ["West Operations Contracts", fmtN(westCombined["Contracts awarded"]||0)],
    ["West Operations Completion Rate", ((Number(westCombined["Completion rate"])||0)*100).toFixed(1) + "%"],
  ]);
  pdfSection(doc, "Direct Labour by Geopolitical Zone");
  (dl.byZone||[]).forEach(z => { checkPage(doc); pdfLine(doc, `• ${z.zone}: ${fmtN(z.count)} projects | Approved ${fmtMoneyFull(z.approved)}`); });
  pdfImages(doc, period, d, 4);
  pdfSection(doc, "Note");
  pdfLine(doc, "This is a minimal public report. Detailed operational and financial records are available in the agency report.");
  if (period.note) pdfLine(doc, `Data availability note: ${period.note}`, {color:'#8A5A00'});
}

app.get("/api/export/pdf", async (req, res) => {
  let ctx = null;
  try {
    ctx = buildTemplateContext(req);
    const buffer = await renderTemplatePdf(ctx.model, ctx.charts);
    const name = `FERMA_Achievements_Report_${ctx.period.key || "custom"}_${ctx.pictures ? "with" : "without"}_pictures.pdf`;
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
    res.send(buffer);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "Failed to build PDF report", detail: String(e.message || e) });
  } finally {
    if (ctx) cleanupTmp(ctx.tmpDir);
  }
});

app.use("/public", express.static(PUBLIC));
app.use(express.static(CLIENT));
app.get("/", (req, res) => res.sendFile(path.join(CLIENT, "index.html")));
app.get("/:page", (req, res) => {
  const file = path.join(CLIENT, req.params.page);
  if (fs.existsSync(file) && fs.statSync(file).isFile()) return res.sendFile(file);
  res.sendFile(path.join(CLIENT, "index.html"));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`FERMA dashboard running at http://localhost:${PORT}`);
  });
}

module.exports = app;

