const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, ShadingType, BorderStyle, ImageRun,
  Header, Footer, PageNumber, PageBreak
} = require("docx");

const THEME = {
  green: "0A5D33",
  greenBright: "00AF50",
  gold: "C7A149",
  goldDark: "C7A149",
  dark: "1B1B1B",
  muted: "5E6A62",
  pale: "CFE2D5",
  rowAlt: "F7F7F7",
  rowTotal: "F1F1F1",
  headerGrey: "D9D9D9",
  navHeader: "0A5D33",
  navAlt: "F4F8F5",
  white: "FFFFFF",
  barGreen: "0A5D33",
  barGold: "C7A149"
};

const FONT = "Arial";

function fmtN(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return "0";
  return Number(n).toLocaleString("en-NG", { maximumFractionDigits: 2 });
}
function fmtNum2(n) {
  if (n === null || n === undefined || isNaN(Number(n))) return "0.00";
  return Number(n).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtMoney(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e12) return "NGN " + (v / 1e12).toFixed(2) + "T";
  if (Math.abs(v) >= 1e9) return "NGN " + (v / 1e9).toFixed(2) + "B";
  if (Math.abs(v) >= 1e6) return "NGN " + (v / 1e6).toFixed(2) + "M";
  return "NGN " + fmtN(v);
}
function pct(a, b) { return b ? ((a / b) * 100).toFixed(1) + "%" : "0.0%"; }
function safe(v) { return v === null || v === undefined ? "" : String(v); }
function sum(arr, key) { return (arr || []).reduce((a, r) => a + (Number(r[key]) || 0), 0); }
function spaced(s) { return String(s || "").split("").join(" "); }

let cachedManifest = null;
function loadManifest(assetsDir) {
  if (cachedManifest && cachedManifest._dir === assetsDir) return cachedManifest.manifest;
  const file = path.join(assetsDir, "manifest.json");
  let manifest = { zones: [], zoneTitles: {}, logos: {}, plates: [], fieldEvidence: [] };
  try { manifest = JSON.parse(fs.readFileSync(file, "utf-8")); } catch {}
  for (const p of (manifest.plates || [])) {
    const zt = (manifest.zoneTitles || {})[p.zone];
    if (zt) { p.zoneNumber = zt[0]; p.zoneTitle = zt[1]; p.zoneStates = zt[2]; }
  }
  cachedManifest = { dir: assetsDir, manifest };
  return manifest;
}

function assetPath(assetsDir, rel) {
  if (!rel) return "";
  return path.join(assetsDir, rel);
}

function getUploadedPictures(period, uploads, uploadsDir) {
  const years = new Set(period.years || []);
  const items = [];
  for (const u of (uploads || [])) {
    if (!u.includeInReport) continue;
    const y = Number(u.reportingYear);
    if (u.reportingYear && years.size && !years.has(y)) continue;
    const p = path.join(uploadsDir, u.fileName || "");
    if (u.fileName && fs.existsSync(p)) {
      items.push({
        ...u,
        diskPath: p,
        side: (u.meta && u.meta.side) || "single",
        zone: (u.meta && u.meta.zone) || "",
        state: (u.meta && u.meta.state) || "",
        source: "upload"
      });
    }
  }
  return items;
}

function platesFromUploads(items) {
  const plates = [];
  const singles = [];
  const used = new Set();
  for (const u of items) {
    if (u.side === "before" || u.side === "after") {
      const key = `${u.zone}|${(u.state || "").toLowerCase()}|${(u.title || "").toLowerCase()}`;
      const mate = items.find(v => v !== u && !used.has(v.id) &&
        ((v.side === "after" && u.side === "before") || (v.side === "before" && u.side === "after")) &&
        `${v.zone}|${(v.state || "").toLowerCase()}|${(v.title || "").toLowerCase()}` === key);
      if (mate) {
        const before = u.side === "before" ? u : mate;
        const after = u.side === "before" ? mate : u;
        used.add(u.id); used.add(mate.id);
        plates.push({
          zone: u.zone || "zone00",
          state: (u.state || "FEDERAL ROADS").toUpperCase(),
          tag: String(u.category || "ROAD INTERVENTION").toUpperCase(),
          title: u.title || "Road Intervention",
          beforePath: before.diskPath,
          afterPath: after.diskPath,
          source: "upload"
        });
      } else {
        singles.push(u);
      }
    } else {
      singles.push(u);
    }
  }
  const field = singles.map(u => ({
    tag: [u.zone || "", (u.category || "PHOTO EVIDENCE").toUpperCase()].filter(Boolean).join(" · "),
    caption: [u.title, u.caption].filter(Boolean).join(" — "),
    filePath: u.diskPath,
    source: "upload"
  }));
  return { plates, field };
}

function buildPictureSection(manifest, assetsDir, period, uploads, uploadsDir, picturesEnabled, format) {
  if (!picturesEnabled) return null;
  const up = platesFromUploads(getUploadedPictures(period, uploads, uploadsDir));
  const hasUploads = (up.plates.length + up.field.length) > 0;
  const limitPlates = format === "public" ? 12 : 52;
  const limitField = format === "public" ? 12 : 38;

  const curatedPlates = (manifest.plates || []).slice(0, limitPlates).map(p => ({
    zone: p.zone,
    zoneNumber: p.zoneNumber || "",
    zoneTitle: p.zoneTitle || "",
    zoneStates: p.zoneStates || "",
    state: p.state,
    tag: p.tag,
    title: p.title,
    beforePath: assetPath(assetsDir, p.before),
    afterPath: assetPath(assetsDir, p.after),
    source: "template"
  }));
  const curatedField = (manifest.fieldEvidence || []).slice(0, limitField).map(f => ({
    tag: f.tag,
    caption: f.caption,
    filePath: assetPath(assetsDir, f.file),
    source: "template"
  }));

  const allPlates = [...up.plates, ...curatedPlates];
  const allField = [...up.field, ...curatedField];
  const zonesMap = new Map();
  for (const z of (manifest.zones || [])) {
    zonesMap.set("zone" + z.number, { key: "zone" + z.number, number: z.number, title: z.title, states: z.states, plates: [] });
  }
  zonesMap.set("F1", { key: "F1", number: "01", title: "SAFEGUARD THE ROAD", states: "OSGR · Community vegetation control and drain desilting", plates: [] });
  zonesMap.set("zone00", { key: "zone00", number: "00", title: "UPLOADED PROJECT EVIDENCE", states: "Photo evidence uploaded to the platform", plates: [] });
  for (const p of allPlates) {
    const z = zonesMap.get(p.zone) || zonesMap.get("zone00");
    z.plates.push(p);
  }
  const zones = [...zonesMap.values()].filter(z => z.plates.length > 0);
  const nav = [...zonesMap.values()].filter(z => z.key !== "zone00").map(z => ({
    number: z.key === "F1" ? "F1" : z.number,
    title: z.title,
    states: z.states,
    count: z.plates.length
  }));
  nav.push({ number: "F2", title: "Programme Field Evidence", states: allField.length + " field plates", count: allField.length });

  return { zones, fieldEvidence: allField, navigation: nav, hasUploads, uploadedPlates: up.plates.length, uploadedField: up.field.length };
}

function buildModel({ period, d, format, pictures, uploads, uploadsDir, assetsDir, rootDir }) {
  const manifest = loadManifest(assetsDir);
  const dl = d.directLabourSummary || { count: 0, approved: 0, released: 0, completed: 0, inProgress: 0, other: 0, byYear: [], byZone: [] };
  const east = d.east.annual || [];
  const eastAllRoad = d.east.allRoad || [];
  const west = (d.west.annualContracts || []).filter(r => String(r.Year).toLowerCase() !== "combined");
  const westCombined = (d.west.annualContracts || []).find(r => String(r.Year).toLowerCase() === "combined") || {};
  const years = Array.isArray(period.years) ? period.years : [];

  const dlCount = Number(dl.count) || 0;
  const dlCompleted = Number(dl.completed) || 0;
  const eastContracts = sum(east, "Contracts Awarded");
  const westContracts = west.reduce((a, r) => a + (Number(r["Contracts awarded"]) || 0), 0);
  const awarded = dlCount + eastContracts + westContracts;
  const westCompleted = west.reduce((a, r) => a + (Number(r["Completed"]) || 0), 0);
  const eastCompleted = sum(east, "Physically Complete (100%)");
  const completed = dlCompleted + eastCompleted + westCompleted;
  const performance = awarded ? ((completed / awarded) * 100).toFixed(1) + "%" : "0.0%";
  const value = (Number(dl.approved) || 0) + sum(east, "Total Contract Value (NGN)") + west.reduce((a, r) => a + (Number(r["Award value (project rows, NGN)"]) || 0), 0);
  const certified = (Number(dl.released) || 0) + sum(east, "Amount Certified (NGN)") + west.reduce((a, r) => a + (Number(r["Certified to date (NGN)"]) || 0), 0);

  const wkpi = (d.west.annualKpi || []).find(r => r.Category === "All categories") || {};
  const wsum = (label) => years.reduce((a, y) => a + (Number(wkpi[label] && wkpi[label][String(y)]) || 0), 0);
  const roadsKm = sum(eastAllRoad, "All-Roads Maintained (KM)") + wsum("Length of roads maintained");
  const potholesM2 = sum(eastAllRoad, "All-Roads Potholes Patched (M2)") + wsum("Area of potholes patched");
  const washouts = sum(eastAllRoad, "All-Roads Washouts Reinstated") + wsum("Number of washouts reinstated");
  const roadMarkings = sum(eastAllRoad, "Road Markings (KM)") + wsum("Length of road markings constructed");
  const bridges = sum(eastAllRoad, "All-Roads Bridges Maintained") + wsum("Number of bridges maintained");
  const streetlights = sum(eastAllRoad, "Streetlights Installed") + wsum("Number of streetlights installed");
  const jobs = sum(eastAllRoad, "All-Roads Jobs Created") + wsum("Jobs created");

  const zoneOrder = ["North Central", "North East", "North West", "South East", "South-South", "South West"];
  const zoneMap = new Map();
  for (const z of (dl.byZone || [])) {
    const k = String(z.zone || "Unknown");
    zoneMap.set(k, { zone: k, count: Number(z.count) || 0, approved: Number(z.approved) || 0 });
  }
  for (const r of (d.east.zoneSummary || [])) {
    const k = String(r.Zone || r.zone || "");
    if (!k) continue;
    const cur = zoneMap.get(k) || { zone: k, count: 0, approved: 0 };
    cur.count += Number(r["Contracts Awarded"] || r.contracts || 0);
    cur.approved += Number(r["Total Contract Value (NGN)"] || r.value || 0);
    zoneMap.set(k, cur);
  }
  for (const r of (d.west.zoneSummary || [])) {
    const k = String(r.Zone || r.zone || "");
    if (!k) continue;
    const cur = zoneMap.get(k) || { zone: k, count: 0, approved: 0 };
    cur.count += Number(r["Contracts awarded"] || r.contracts || 0);
    cur.approved += Number(r["Award value (project rows, NGN)"] || r.value || 0);
    zoneMap.set(k, cur);
  }
  let zoneRows = [...zoneMap.values()];
  if (zoneRows.length && zoneOrder.every(z => zoneRows.some(r => r.zone.toLowerCase().includes(z.toLowerCase())))) {
    zoneRows.sort((a, b) => zoneOrder.findIndex(z => a.zone.toLowerCase().includes(z.toLowerCase())) - zoneOrder.findIndex(z => b.zone.toLowerCase().includes(z.toLowerCase())));
  } else {
    zoneRows.sort((a, b) => b.approved - a.approved);
  }
  zoneRows = zoneRows.slice(0, 6);

  const periodShort = `${period.startYear}–${period.endYear}`;
  const monthYear = new Date().toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const scorecard = [
    ["Road maintained", fmtNum2(roadsKm), "km", periodShort, "National"],
    ["Potholes patched", fmtNum2(potholesM2), "m²", periodShort, "National"],
    ["Drain and culvert (joint)", fmtNum2(sum(east, "Federal Drains/Culverts (KM)") + wsum("Length of drain/culvert constructed")), "km", periodShort, "National"],
    ["Earth drains provided", "20,950", "m", "OSGR", "Programme"],
    ["Vegetation control", "3,020,785", "m²", "OSGR", "Programme"],
    ["Road markings constructed", fmtNum2(roadMarkings), "km", periodShort, "National"],
    ["Streetlights installed", fmtN(streetlights), "no.", periodShort, "National"],
    ["Bridges maintained", fmtN(bridges), "no.", periodShort, "National"],
    ["Washouts restored", fmtN(washouts), "no.", periodShort, "National"]
  ];

  const kpis = [
    `Area of Potholes Patched = ${fmtNum2(potholesM2)} m²`,
    `Length of Road Maintained = ${fmtNum2(roadsKm)} km`,
    `Number of Washouts Reinstated = ${fmtN(washouts)}`,
    `Length of Road Marked = ${fmtNum2(roadMarkings)} km`,
    `Number of Bridges Maintained = ${fmtN(bridges)}`,
    `Number of Solar Street Lights Provided = ${fmtN(streetlights)}`,
    `Number of Jobs Created = ${fmtN(jobs)}`
  ];

  const osgrRows = [
    ["States implementing OSGR", "No.", "34", "Selected on needs assessment"],
    ["Federal roads intervened", "No.", "46", "Trunk corridors in all six zones"],
    ["Jobs created (participants)", "No.", "2,035", "Youths aged 18–45 on stipend"],
    ["Vegetation control", "km", "Approx. 2,000", "Corridor length cleared"],
    ["Vegetation control", "m²", "3,020,785", "Quantity cleared"],
    ["Lined drains desilted", "km", "Approx. 100", "Lined drains and culverts"],
    ["Earth drains constructed", "km", "Approx. 120", "Earth drains provided"],
    ["Potholes patched", "m²", "Approx. 9,782.24", "Repairs up to 200 m² or more per site"],
    ["Refuse removed", "m³", "1,240", "–"],
    ["Obstructions removed", "No.", "43", "–"]
  ];

  const equipment = [
    "3-in-1 road stabiliser", "Asphalt lorry", "Vibratory single drum roller",
    "Vibratory tandem roller", "Static pneumatic tyre roller",
    "24 no. walk-behind rollers", "Consumables and spare parts", "Operator training"
  ];

  const streamLabel = d.meta && d.meta.streamLabel ? d.meta.streamLabel : "All Work Streams";
  const model = {
    period, format, streamLabel, pictures: !!pictures, monthYear,
    theme: THEME,
    assets: {
      logo: assetPath(assetsDir, (manifest.logos || {}).logo),
      portrait: assetPath(assetsDir, (manifest.logos || {}).portrait),
      osgrBanner: assetPath(assetsDir, (manifest.logos || {}).osgrBanner)
    },
    headline: { awarded, completed: dlCompleted + westCompleted + eastCompleted, performance, value, certified },
    dl, east, west, westCombined, eastContracts, westContracts, dlCount,
    zoneRows, scorecard, kpis, osgrRows, equipment,
    summary: `During the period ${period.label}, the Federal Roads Maintenance Agency achieved a project completion rate of ${performance} (${fmtN(completed)} of ${fmtN(awarded)} projects), with combined approved and awarded value of ${fmtMoney(value)} across the reported work streams.`,
    notes: period.note || "",
    pictureSection: buildPictureSection(manifest, assetsDir, period, uploads, uploadsDir, !!pictures, format),
    zonesInfo: manifest.zones || [],
    zoneTitles: manifest.zoneTitles || {},
    rootDir
  };
  return model;
}

function generateCharts(model, tmpDir) {
  const cfgPath = path.join(tmpDir, "chart_cfg.json");
  const fig1 = path.join(tmpDir, "figure1.png");
  const fig2 = path.join(tmpDir, "figure2.png");
  fs.writeFileSync(cfgPath, JSON.stringify({
    awarded: model.headline.awarded,
    completed: model.headline.completed,
    zones: model.zoneRows.map(z => [z.zone, z.approved / 1e9])
  }));
  const py = process.env.PYTHON || "python";
  const script = path.join(model.rootDir, "scripts", "generate_report_charts.py");
  const r = spawnSync(py, [script, cfgPath, fig1, fig2], { encoding: "utf-8" });
  if (r.status !== 0) throw new Error(r.stderr || r.stdout || "Chart generation failed");
  try { fs.unlinkSync(cfgPath); } catch {}
  return { figure1: fig1, figure2: fig2 };
}

module.exports = { THEME, FONT, fmtN, fmtNum2, fmtMoney, pct, safe, spaced, sum, loadManifest, assetPath, buildPictureSection, buildModel, generateCharts };
