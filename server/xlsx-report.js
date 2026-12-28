const ExcelJS = require("exceljs");
const { THEME, fmtN, fmtNum2, fmtMoney, sum } = require("./template-report");

function fill(color) { return { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + color.replace("#", "") } }; }
function font(opts = {}) {
  return { name: "Arial", size: opts.size || 10, bold: !!opts.bold, italic: !!opts.italic, color: { argb: "FF" + (opts.color || THEME.dark).replace("#", "") } };
}
const THIN = { style: "thin", color: { argb: "FFE5E7EB" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

function titleBlock(ws, title, model) {
  ws.mergeCells("A1:H1");
  ws.getCell("A1").value = title;
  ws.getCell("A1").font = font({ size: 16, bold: true, color: THEME.green });
  ws.getCell("A1").alignment = { horizontal: "center", vertical: "middle" };
  ws.getRow(1).height = 30;
  ws.mergeCells("A2:H2");
  ws.getCell("A2").value = `Reporting Period: ${model.period.label}   |   Work Stream: ${model.streamLabel}`;
  ws.getCell("A2").font = font({ size: 11, bold: true, color: "1A2B22" });
  ws.getCell("A2").alignment = { horizontal: "center" };
  ws.mergeCells("A3:H3");
  ws.getCell("A3").value = `Generated: ${model.monthYear} | Source: FERMA Main Inputs & Corrected Achievements Report Template`;
  ws.getCell("A3").font = font({ size: 9, italic: true, color: THEME.muted });
  ws.getCell("A3").alignment = { horizontal: "center" };
  if (model.notes) {
    ws.mergeCells("A4:H4");
    ws.getCell("A4").value = `Data availability note: ${model.notes}`;
    ws.getCell("A4").font = font({ size: 9, italic: true, color: "8A5A00" });
    ws.getCell("A4").fill = fill("FFF8E1");
    ws.getCell("A4").alignment = { horizontal: "center", wrapText: true };
    ws.getRow(4).height = 28;
  }
}

function styleHeader(row) {
  row.eachCell(c => {
    c.font = font({ bold: true, color: THEME.white });
    c.fill = fill(THEME.green);
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    c.border = BORDER;
  });
  row.height = 22;
}

function addTable(ws, startRow, headers, rows, widths, numCols = []) {
  headers.forEach((h, i) => { ws.getCell(startRow, i + 1).value = h; });
  styleHeader(ws.getRow(startRow));
  rows.forEach((r, ri) => {
    const row = ws.getRow(startRow + 1 + ri);
    r.forEach((v, ci) => {
      const cell = row.getCell(ci + 1);
      cell.value = v;
      cell.font = font();
      cell.border = BORDER;
      if (numCols.includes(ci + 1) && typeof v === "number") cell.numFmt = "#,##0.00";
      if (ri % 2 === 1) cell.fill = fill(THEME.rowAlt);
    });
  });
  if (widths) widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  return startRow + 1 + rows.length;
}

function addImg(wb, ws, file, col, row, w, h, buffers) {
  const buffer = file && buffers.get(file);
  if (!buffer) return;
  try {
    const ext = /\.png$/i.test(file) ? "png" : "jpeg";
    const id = wb.addImage({ buffer, extension: ext });
    ws.addImage(id, { tl: { col, row }, ext: { width: w, height: h } });
  } catch {}
}

async function preloadImages(model, charts) {
  const files = new Set();
  if (charts) { files.add(charts.figure1); files.add(charts.figure2); }
  const ps = model.pictureSection;
  if (ps) {
    for (const z of (ps.zones || [])) for (const p of z.plates) { files.add(p.beforePath); files.add(p.afterPath); }
    for (const f of (ps.fieldEvidence || [])) files.add(f.filePath);
  }
  const buffers = new Map();
  await Promise.all([...files].map(async f => {
    try { buffers.set(f, await require("fs").promises.readFile(f)); } catch {}
  }));
  return buffers;
}

function buildAgencyXlsx(model, charts, buffers) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Federal Roads Maintenance Agency";
  const d = model.d;

  const dash = wb.addWorksheet("Dashboard");
  titleBlock(dash, "FERMA ACHIEVEMENTS — AGENCY PERFORMANCE DASHBOARD", model);
  let r = 6;
  dash.getCell(r, 1).value = "UNIFIED COMBINED KPI (Direct Labour + East + West Operations)";
  dash.getCell(r, 1).font = font({ size: 12, bold: true, color: THEME.green });
  r = addTable(dash, r + 1, ["Indicator", "Value"], [
    ["Projects Awarded", model.headline.awarded],
    ["Projects Completed", model.headline.completed],
    ["Performance", model.headline.performance],
    ["Combined Awarded Value (NGN)", model.headline.value],
    ["Combined Released / Certified (NGN)", model.headline.certified],
    ["Direct Labour Projects", model.dlCount],
    ["Direct Labour Completed", model.dl.completed],
    ["East Operations Contracts", model.eastContracts],
    ["West Operations Contracts", model.westContracts]
  ], [42, 28], [2]);

  r += 2;
  const dlYears = model.dl.byYear || [];
  r = addTable(dash, r, ["Year", "Projects", "Approved (NGN)", "Released (NGN)", "Completed", "In Progress", "Completion %"],
    dlYears.map(y => [y.year, y.count, y.approved, y.released, y.completed, y.inProgress, y.count ? ((y.completed / y.count) * 100).toFixed(1) + "%" : "0.0%"]),
    [12, 12, 22, 22, 12, 12, 14], [3, 4]);

  addImg(wb, dash, charts.figure1, 9, 5, 480, 300, buffers);
  addImg(wb, dash, charts.figure2, 9, 22, 480, 300, buffers);

  const zs = wb.addWorksheet("DL By Zone");
  titleBlock(zs, "DIRECT LABOUR BY GEOPOLITICAL ZONE", model);
  addTable(zs, 6, ["Zone", "Projects", "Approved (NGN)", "Released (NGN)"],
    (model.dl.byZone || []).map(z => [z.zone, z.count, z.approved, z.released]), [28, 14, 24, 24], [3, 4]);

  const es = wb.addWorksheet("East Ops Annual");
  titleBlock(es, "EAST OPERATIONS — ANNUAL KPI SUMMARY", model);
  addTable(es, 6, ["Year", "Contracts Awarded", "Total Contract Value (NGN)", "Amount Certified (NGN)", "Maintained Roads (KM)", "Potholes Patched (M2)"],
    model.east.map(x => [x.Year, x["Contracts Awarded"], x["Total Contract Value (NGN)"] || 0, x["Amount Certified (NGN)"] || 0, x["Federal Maintained Roads (KM)"] || 0, x["Federal Potholes Patched (M2)"] || 0]),
    [10, 16, 24, 24, 20, 20], [3, 4, 5, 6]);

  const ws = wb.addWorksheet("West Ops Annual");
  titleBlock(ws, "WEST OPERATIONS — ANNUAL CONTRACT SUMMARY", model);
  addTable(ws, 6, ["Year", "Contracts Awarded", "Completed", "Not Complete", "Completion Rate", "Award Value (NGN)", "Certified to Date (NGN)"],
    model.west.map(x => [x.Year, x["Contracts awarded"], x.Completed, x["Not complete"], Number(x["Completion rate"]) || 0, x["Award value (project rows, NGN)"] || 0, x["Certified to date (NGN)"] || 0]),
    [10, 16, 14, 14, 16, 24, 24], [6, 7]);
  ws.getColumn(5).numFmt = "0.0%";

  const ops = wb.addWorksheet("Ops Charts");
  titleBlock(ops, "NATIONAL KPI & VALUE CHARTS", model);
  addTable(ops, 6, ["Indicator", "Combined Total", "Unit", "Reporting Period", "Coverage"],
    model.scorecard.map(x => x.map(String)), [30, 18, 14, 20, 18]);
  addImg(wb, ops, charts.figure1, 6, 5, 480, 300, buffers);
  addImg(wb, ops, charts.figure2, 6, 22, 480, 300, buffers);

  const ns = wb.addWorksheet("Notes");
  titleBlock(ns, "DATA AVAILABILITY / NOTES", model);
  addTable(ns, 6, ["Item", "Detail"], [
    ["Reporting Period", model.period.label],
    ["Work Stream", model.streamLabel],
    ["Availability Note", model.notes || "All selected period data available in provided inputs."],
    ["Source", "Direct Labour, East Operations and West Operations main inputs; corrected FERMA Achievements Report template."],
    ["Important", "Amount certified is execution evidence/proxy and not verified cash expenditure."]
  ], [28, 100]);

  addPictureSheets(wb, model, buffers);
  return wb;
}

function buildPublicXlsx(model, charts, buffers) {
  const wb = new ExcelJS.Workbook();
  const ps = wb.addWorksheet("Public Summary");
  titleBlock(ps, "FERMA ACHIEVEMENTS — PUBLIC SUMMARY", model);
  addTable(ps, 6, ["Key Result", "Value"], [
    ["Reporting Period", model.period.label],
    ["Projects Awarded", model.headline.awarded],
    ["Projects Completed", model.headline.completed],
    ["Performance", model.headline.performance],
    ["Combined Awarded Value (NGN)", model.headline.value],
    ["Roads Maintained (km)", fmtN(model.scorecard[0][1])],
    ["Potholes Patched (m²)", fmtN(model.scorecard[1][1])]
  ], [40, 28]);
  addTable(ps, 16, ["Zone", "No. of Projects", "Value (NGN bn)"],
    model.zoneRows.map(z => [z.zone, z.count, Number((z.approved / 1e9).toFixed(2))]), [28, 18, 20], [3]);
  addImg(wb, ps, charts.figure1, 5, 5, 460, 290, buffers);
  const ns = wb.addWorksheet("Notes");
  titleBlock(ns, "NOTES", model);
  addTable(ns, 6, ["Item", "Detail"], [
    ["Reporting Period", model.period.label],
    ["Work Stream", model.streamLabel],
    ["Note", "Minimal public summary. Detailed agency report available separately."]
  ], [24, 100]);
  addPictureSheets(wb, model, buffers);
  return wb;
}

function addPictureSheets(wb, model, buffers) {
  const ps = model.pictureSection;
  if (!ps) return;
  if ((ps.zones || []).some(z => z.plates.length)) {
    const ws = wb.addWorksheet("Before & After");
    titleBlock(ws, "BEFORE & AFTER — ROAD INTERVENTIONS", model);
    const plates = ps.zones.flatMap(z => z.plates);
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i];
      const row = 6 + i * 20;
      ws.mergeCells(row, 1, row, 6);
      const c = ws.getCell(row, 1);
      c.value = `■ ${p.zoneNumber ? "ZONE " + p.zoneNumber + " · " : ""}${p.state}   |   ${p.tag}`;
      c.font = font({ size: 9, bold: true, color: THEME.green });
      c.fill = fill("E8F3EC");
      ws.mergeCells(row + 1, 1, row + 1, 6);
      ws.getCell(row + 1, 1).value = p.title;
      ws.getCell(row + 1, 1).font = font({ size: 10, bold: true });
      for (const [col, val] of [[1, "B E F O R E"], [4, "A F T E R"]]) {
        ws.mergeCells(row + 2, col, row + 2, col + 2);
        const bc = ws.getCell(row + 2, col);
        bc.value = val;
        bc.font = font({ size: 8, bold: true, color: THEME.white });
        bc.fill = fill(THEME.green);
        bc.alignment = { horizontal: "center" };
      }
      addImg(wb, ws, p.beforePath, 0, row + 2, 360, 240, buffers);
      addImg(wb, ws, p.afterPath, 3, row + 2, 360, 240, buffers);
      ws.getRow(row + 3).height = 195;
    }
    for (let col = 1; col <= 6; col++) ws.getColumn(col).width = 26;
  }
  if ((ps.fieldEvidence || []).length) {
    const ws = wb.addWorksheet("Field Evidence");
    titleBlock(ws, "PROGRAMME FIELD EVIDENCE — OSGR", model);
    const items = ps.fieldEvidence;
    for (let i = 0; i < items.length; i++) {
      const row = 6 + Math.floor(i / 2) * 21;
      const col = i % 2 === 0 ? 0 : 3;
      const item = items[i];
      addImg(wb, ws, item.filePath, col, row - 1, 340, 230, buffers);
      ws.getRow(row).height = 190;
      if (i % 2 === 0 || i === items.length - 1) {
        const tagCell = ws.getCell(row + 16, col + 1);
        tagCell.value = item.tag;
        tagCell.font = font({ size: 7, bold: true, color: THEME.green });
        const capCell = ws.getCell(row + 17, col + 1);
        capCell.value = item.caption;
        capCell.font = font({ size: 8, italic: true, color: THEME.muted });
      }
    }
    for (let col = 1; col <= 6; col++) ws.getColumn(col).width = 26;
  }
}

async function buildXlsx(model, charts) {
  const buffers = await preloadImages(model, charts);
  const wb = model.format === "public" ? buildPublicXlsx(model, charts, buffers) : buildAgencyXlsx(model, charts, buffers);
  return wb.xlsx.writeBuffer();
}

module.exports = { buildXlsx };
