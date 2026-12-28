const PDFDocument = require("pdfkit");
const { THEME, FONT, fmtN, fmtNum2, fmtMoney, spaced } = require("./template-report");

function hex(c) { return "#" + (c || "000000").replace("#", ""); }

function createDoc() {
  return new PDFDocument({
    size: "A4",
    margin: 0,
    bufferPages: true,
    info: { Title: "FERMA Achievements Report", Author: "Federal Roads Maintenance Agency" }
  });
}

function txt(doc, text, x, y, opts = {}) {
  const size = opts.size || 10;
  const font = opts.font || (opts.bold ? "Helvetica-Bold" : (opts.italic ? "Helvetica-Oblique" : "Helvetica"));
  doc.font(font).fontSize(size).fillColor(hex(opts.color || THEME.dark));
  doc.text(String(text == null ? "" : text), x, y, {
    width: opts.width,
    align: opts.align || "left",
    lineGap: opts.lineGap || 0,
    characterSpacing: opts.characterSpacing || 0,
    height: opts.height,
    ellipsis: opts.ellipsis,
    lineBreak: opts.lineBreak !== false
  });
  return doc.y;
}

function rect(doc, x, y, w, h, fill, stroke, lineWidth) {
  doc.save();
  if (fill) doc.rect(x, y, w, h).fill(hex(fill));
  if (stroke) doc.rect(x, y, w, h).lineWidth(lineWidth || 1).stroke(hex(stroke));
  doc.restore();
}

function pageNumber(doc, model, opts = {}) {
  const n = doc.bufferedPageRange().count;
  if (n <= 2) return;
  if (opts.top) {
    txt(doc, String(n), 292, 34, { size: 10, align: "center", width: 12 });
  } else {
    txt(doc, String(n), 280, 790, { size: 10, align: "center", width: 36 });
  }
}

function imageInBox(doc, file, x, y, w, h, opts = {}) {
  if (!file) return;
  try {
    if (!require("fs").existsSync(file)) return;
    doc.image(file, x, y, {
      fit: [w, h],
      align: opts.align || "center",
      valign: opts.valign || "center"
    });
  } catch {}
}

function drawSimpleTable(doc, cols, header, rows, y, opts = {}) {
  const x0 = cols[0][0];
  const totalW = cols[cols.length - 1][1] - x0;
  const headH = opts.headH || 16.5;
  const rowH = opts.rowH || 16.5;
  const headFill = opts.headFill || THEME.headerGrey;
  const altFill = opts.altFill || THEME.rowAlt;
  const headSize = opts.headSize || 10;
  const bodySize = opts.bodySize || 10;
  rect(doc, x0, y, totalW, headH, headFill);
  header.forEach((h, i) => {
    txt(doc, h, cols[i][0] + 4, y + (opts.headPad || 2.5), {
      size: headSize, bold: true, width: cols[i][1] - cols[i][0] - 8,
      align: cols[i][2] || "left"
    });
  });
  let cy = y + headH;
  rows.forEach((row, ri) => {
    const cells = Array.isArray(row) ? row : (row.cells || []);
    const isTotal = !Array.isArray(row) && !!row.total;
    const fill = isTotal ? THEME.rowTotal : (ri % 2 === 1 ? altFill : null);
    if (fill) rect(doc, x0, cy, totalW, rowH, fill);
    cells.forEach((cell, i) => {
      txt(doc, safeCell(cell), cols[i][0] + 4, cy + (opts.rowPad || 2.5), {
        size: bodySize, bold: isTotal, width: cols[i][1] - cols[i][0] - 8,
        align: cols[i][2] || "left"
      });
    });
    cy += rowH;
  });
  return cy;
}

function safeCell(v) { return v === null || v === undefined ? "" : String(v); }

function coverPage(doc, model) {
  const p = model.period;
  const title = (p.startYear === 2023 && p.endYear === 2026 && p.startMonth === 10 && p.endMonth === 10)
    ? "Three-Year Report" : "Performance Report";
  txt(doc, "FEDERAL ROADS MAINTENANCE AGENCY (FERMA)", 30, 94, { size: 14, bold: true, align: "center", width: 535 });
  txt(doc, "163, Aminu Kano Crescent, Wuse II, Abuja | www.ferma.gov.ng", 30, 124, { size: 12, align: "center", width: 535 });
  txt(doc, "Improving Safety and Journey Experience on", 30, 179, { size: 22, bold: true, align: "center", width: 535 });
  txt(doc, "Federal Roads", 30, 205, { size: 22, bold: true, align: "center", width: 535 });
  txt(doc, "FERMA ACHIEVEMENTS", 30, 266, { size: 22, bold: true, align: "center", width: 535 });
  txt(doc, `${title}: ${p.label}`, 30, 315, { size: 14, bold: true, align: "center", width: 535 });
  txt(doc, "A report on achievements, activities and projects.", 30, 352, { size: 12, italic: true, align: "center", width: 535 });
  txt(doc, `Federal Roads Maintenance Agency | ${model.monthYear}`, 30, 810, { size: 12, align: "center", width: 535 });
  doc.addPage();
}

function insideCover(doc, model) {
  imageInBox(doc, model.assets.logo, 258, 34, 76, 79);
  txt(doc, "FEDERAL ROADS MAINTENANCE AGENCY", 30, 114, { size: 20, bold: true, color: THEME.greenBright, align: "center", width: 535 });
  txt(doc, "(FERMA)", 30, 137, { size: 20, bold: true, color: THEME.greenBright, align: "center", width: 535 });
  txt(doc, "163, AMINU KANO CRESCENT WUSE II, ABUJA", 30, 159, { size: 12, align: "center", width: 535 });
  txt(doc, "www.ferma.gov.ng", 30, 173, { size: 12, bold: true, align: "center", width: 535 });
  txt(doc, "FERMA ACHIEVEMENTS", 30, 245, { size: 26, bold: true, align: "center", width: 535 });
  txt(doc, model.period.label.toUpperCase(), 30, 294, { size: 15, bold: true, align: "center", width: 535 });
  txt(doc, "A report on achievements, activities and projects.", 30, 340, { size: 12, italic: true, align: "center", width: 535 });
  imageInBox(doc, model.assets.portrait, 198, 451, 200, 224);
  txt(doc, "Engr. Chukwuemeka C. Agbasi, PhD, DIC, FNSE, FNIHTE, FNICE", 30, 681, { size: 12.5, bold: true, align: "center", width: 535 });
  txt(doc, "Managing Director / Chief Executive Officer", 30, 704, { size: 10.6, align: "center", width: 535 });
  pageNumber(doc, model);
  doc.addPage();
}

function frontMatter(doc, model, recordPage) {
  const p = model.period;
  txt(doc, "Preface", 56, 72, { size: 22, bold: true });
  txt(doc, `The Federal Roads Maintenance Agency (FERMA) presents this report on its achievements over the period ${p.label}. Federal roads connect families, farmers, traders and businesses to markets, schools, hospitals and one another. This report presents details of FERMA's achievements, activities and project progress within the period under review.`, 56, 120, { size: 12, width: 483, lineGap: 5 });
  txt(doc, "The report further highlights other strategic initiatives of the Agency within the period, including the delivery of Japanese Government-funded equipment aid worth approximately NGN 3.6 billion.", 56, 232, { size: 12, width: 483, lineGap: 5 });
  if (model.notes) txt(doc, "Data availability note: " + model.notes, 56, 300, { size: 10, color: "8A5A00", width: 483, lineGap: 3 });
  recordPage("Preface", doc.bufferedPageRange().count);

  doc.addPage();
  txt(doc, "Abbreviations", 56, 72, { size: 22, bold: true });
  const abbr = ["DL – Direct Labour", "FCT – Federal Capital Territory", "FERMA – Federal Roads Maintenance Agency", "KPI – Key Performance Indicator", "n.s. – Not stated", "OCYD – Operation Connect Your Destination", "OSGR – Operation Safeguard the Road", "NGN bn – Naira billion", "NGN m – Naira million"];
  txt(doc, abbr.join("\n"), 56, 120, { size: 12, width: 483, lineGap: 6 });
  recordPage("Abbreviations", doc.bufferedPageRange().count);

  doc.addPage();
  txt(doc, "Table of Contents", 56, 72, { size: 22, bold: true });
  const toc = model.toc || {};
  const entries = [
    ["Preface", "Preface"], ["Abbreviations", "Abbreviations"],
    ["Executive Summary", "Executive Summary"], ["1. Introduction and Mandate", "Introduction"],
    ["2. National KPI Scorecard", "National KPI"], ["3. Six Geopolitical Zones", "Zones"],
    ["4. Strategic Initiatives and Interventions", "Initiatives"],
    ["4.1 Operation Safeguard the Road (OSGR)", "OSGR"],
    ["4.2 Japanese Grant Equipment", "Equipment"]
  ];
  if (model.pictures) entries.push(["Picture Speak: Road Interventions", "Picture Speak"]);
  entries.push(["5. Summary", "Summary"]);
  let ty = 120;
  for (const [label, key] of entries) {
    txt(doc, label, 56, ty, { size: 11.5, width: 390 });
    const page = toc[key];
    if (page) {
      const dots = Math.max(4, Math.round((460 - 56 - label.length * 6.1 - 20) / 3.6));
      txt(doc, ".".repeat(dots), 56 + label.length * 6.1 + 8, ty, { size: 10, color: "999999", width: 430 - label.length * 6.1 });
      txt(doc, String(page), 460, ty, { size: 11, align: "right", width: 80 });
    }
    ty += 24;
  }
  pageNumber(doc, model);
  doc.addPage();
}

function executiveAndBody(doc, model, charts, recordPage) {
  const p = model.period;
  recordPage("Executive Summary", doc.bufferedPageRange().count);
  txt(doc, "Executive Summary", 56, 34, { size: 14, bold: true });
  txt(doc, `Table 1: Project headline figures, ${p.label}`, 56, 62, { size: 12, bold: true });
  rect(doc, 54, 82.7, 148.2, 23.5, THEME.headerGrey);
  rect(doc, 202.7, 82.7, 162.6, 23.5, THEME.headerGrey);
  rect(doc, 365.8, 82.7, 176.7, 23.5, THEME.headerGrey);
  txt(doc, "Awarded", 54, 85.5, { size: 14, bold: true, align: "center", width: 148.2 });
  txt(doc, "Completed", 202.7, 85.5, { size: 14, bold: true, align: "center", width: 162.6 });
  txt(doc, "Performance", 365.8, 85.5, { size: 14, bold: true, align: "center", width: 176.7 });
  txt(doc, fmtN(model.headline.awarded), 54, 109.5, { size: 14, align: "center", width: 148.2 });
  txt(doc, fmtN(model.headline.completed), 202.7, 109.5, { size: 14, align: "center", width: 162.6 });
  txt(doc, model.headline.performance, 365.8, 109.5, { size: 14, align: "center", width: 176.7 });

  imageInBox(doc, charts.figure1, 165, 167, 302, 185);
  txt(doc, `Figure 1: Projects awarded and completed, ${p.label}`, 56, 364, { size: 10.6, bold: true, width: 480 });

  recordPage("Introduction", doc.bufferedPageRange().count);
  txt(doc, "1. Introduction and Mandate", 56, 389, { size: 14, bold: true });
  const intro = "The Federal Roads Maintenance Agency is a statutory Agency of the Federal Government of Nigeria responsible for the maintenance, repair and rehabilitation of federal roads and bridges in Nigeria. Its operations are delivered through 12 operational zones and 38 field offices, covering the 36 states and the Federal Capital Territory, with two field offices in Lagos State. The Agency's mandate covers preventive and corrective maintenance, emergency reinstatement and road asset protection.";
  txt(doc, intro, 56, 421, { size: 12, width: 486, lineGap: 5.5 });
  txt(doc, "Key Achievements and KPIs", 56, 573, { size: 14, bold: true });
  txt(doc, model.kpis.join("\n"), 50, 597, { size: 12, width: 400, lineGap: 4.8 });
  pageNumber(doc, model);

  doc.addPage();
  recordPage("National KPI", doc.bufferedPageRange().count);
  txt(doc, "2. National KPI Scorecard", 56, 30, { size: 14, bold: true });
  txt(doc, "The national scorecard presents combined available totals for the reported output indicators, as shown in Table 2.", 56, 59, { size: 12, width: 486, lineGap: 4 });
  txt(doc, "Table 2: Combined national KPI totals", 56, 110, { size: 12, bold: true });
  const cols2 = [[58, 197.5], [198.1, 282.4, "center"], [283, 327.4, "center"], [327.9, 422.5, "center"], [423, 508.7]];
  drawSimpleTable(doc, cols2, ["Indicator", "Combined Total", "Unit", "Reporting Period", "Coverage"], model.scorecard, 130.7, { headH: 16.4, rowH: 16.9, rowPad: 2.4, headPad: 2.4 });
  txt(doc, "Note: Programme figures relate to the OSGR programme only.", 56, 306, { size: 10, width: 480 });
  pageNumber(doc, model);

  doc.addPage();
  recordPage("Zones", doc.bufferedPageRange().count);
  txt(doc, "3. Six Geopolitical Zones", 50, 48, { size: 14, bold: true });
  txt(doc, "Table 3 presents the number and value of projects by geopolitical zone, while Figure 2 compares project values across zones.", 56, 77, { size: 12, width: 486, lineGap: 4 });
  txt(doc, "Table 3: Project summary by geopolitical zone (values in NGN billion)", 56, 128, { size: 12, bold: true });
  const cols3 = [[58, 184.4], [184.9, 291.8, "center"], [292.2, 402.1, "center"]];
  const zoneTotalCount = model.zoneRows.reduce((a, z) => a + z.count, 0);
  const zoneTotalValue = model.zoneRows.reduce((a, z) => a + z.approved, 0);
  const zoneData = [
    ...model.zoneRows.map(z => [z.zone, fmtN(z.count), fmtNum2(z.approved / 1e9)]),
    { total: true, cells: ["Total", fmtN(zoneTotalCount), fmtNum2(zoneTotalValue / 1e9)] }
  ];
  drawSimpleTable(doc, cols3, ["Zone", "No. of Projects", "Value (NGN bn)"], zoneData, 148.3, { headH: 20.7, rowH: 20.2, rowPad: 4, headPad: 6 });
  imageInBox(doc, charts.figure2, 62, 358, 396, 187);
  txt(doc, "Figure 2: Project value by geopolitical zone (NGN billion)", 56, 568, { size: 10.6, bold: true });

  recordPage("Initiatives", doc.bufferedPageRange().count);
  txt(doc, "4. Strategic Initiatives and Interventions", 56, 628, { size: 14, bold: true });
  txt(doc, "Operation Connect Your Destination (OCYD) is an ongoing programme implemented during the yuletide period each year (2023, 2024 and 2025). Other initiatives include Operation Safeguard the Road (OSGR).", 56, 660, { size: 12, width: 490, lineGap: 1 });
  recordPage("OSGR", doc.bufferedPageRange().count);
  txt(doc, "4.1 Operation Safeguard the Road (OSGR)", 56, 716, { size: 12, bold: true });
  txt(doc, "OSGR is FERMA's Direct Labour intervention on federal road corridors, delivered through community youth engagement along the selected federal road corridor.", 56, 743, { size: 12, width: 486 });
  pageNumber(doc, model);

  doc.addPage();
  txt(doc, "Table 4: OSGR programme indicators", 56, 62, { size: 12, bold: true });
  const cols4 = [[58, 210], [210, 280, "center"], [280, 355, "center"], [355, 520]];
  drawSimpleTable(doc, cols4, ["Indicator", "Unit", "Value", "Basis"], model.osgrRows, 82, { headH: 16.5, rowH: 16.5, rowPad: 2.2, headPad: 2.2 });
  recordPage("Equipment", doc.bufferedPageRange().count);
  txt(doc, "4.2 Japanese Grant Equipment", 56, 290, { size: 12, bold: true });
  txt(doc, "The Japanese Grant provided a construction and maintenance equipment package valued at NGN 3.6 billion, commissioned in August 2025. The package includes:", 56, 315, { size: 12, width: 486, lineGap: 4 });
  txt(doc, model.equipment.map(e => "• " + e).join("\n"), 66, 370, { size: 12, width: 440, lineGap: 6 });
  pageNumber(doc, model);
  doc.addPage();
}

function pictureDivider(doc, model, recordPage) {
  recordPage("Picture Speak", doc.bufferedPageRange().count);
  rect(doc, 0, 0, 595.28, 841.89, THEME.green);
  imageInBox(doc, model.assets.logo, 264, 125, 66, 68);
  txt(doc, "F E D E R A L   R O A D S   M A I N T E N A N C E   A G E N C Y", 60, 214, { size: 8.5, bold: true, color: THEME.green, align: "center", width: 475 });
  txt(doc, "BEFORE", 60, 284, { size: 44, bold: true, color: THEME.green, align: "right", width: 240 });
  txt(doc, "&", 300, 284, { size: 44, bold: true, color: THEME.gold, align: "center", width: 45 });
  txt(doc, "AFTER", 345, 284, { size: 44, bold: true, color: THEME.green, align: "left", width: 190 });
  txt(doc, "Road Interventions under the Renewed Hope Agenda", 60, 343, { size: 15.5, italic: true, color: THEME.green, align: "center", width: 475 });
  const years = spaced(`${model.period.startYear} – ${model.period.endYear}`);
  txt(doc, years, 60, 378, { size: 10.6, bold: true, color: THEME.gold, align: "center", width: 475 });
  txt(doc, "A photographic record of road projects, arranged by the Agency's 12 operational zones and flagship programme.", 80, 453, { size: 10, color: THEME.muted, align: "center", width: 435, lineGap: 4 });
  txt(doc, `F E D E R A L   R O A D S   M A I N T E N A N C E   A G E N C Y  ·  A B U J A`, 60, 713, { size: 7.6, bold: true, color: THEME.muted, align: "center", width: 475 });
  txt(doc, spaced(model.monthYear.toUpperCase()), 60, 729, { size: 7.6, color: THEME.muted, align: "center", width: 475 });
  pageNumber(doc, model);
  doc.addPage();
}

function navigationPage(doc, model, ps) {
  txt(doc, "N A V I G A T I O N", 72, 73, { size: 7.6, bold: true, color: THEME.gold });
  txt(doc, "Picture Speak Contents", 72, 89, { size: 30, bold: true, color: THEME.green, width: 460 });
  txt(doc, "Twelve operational zones, ordered as FERMA delivers across the federation. Each entry opens with a zonal divider stating the states covered, followed by its paired before-and-after plates. The record closes with the Agency's special flagship programme, Operation Safeguard the Road, and a gallery of its programme field evidence.", 72, 144, { size: 10, width: 405, lineGap: 3 });
  const cols = [[63.7, 101.5], [101.5, 250.2], [250.2, 453.6]];
  const navRows = (ps.navigation || []).map((n, i) => ({
    alt: i % 2 === 1,
    cells: [
      { text: n.number, color: THEME.gold, bold: true },
      { text: n.title, color: THEME.green, bold: true },
      { text: n.states, color: THEME.muted, size: 7.6 }
    ]
  }));
  rect(doc, 63.7, 210.3, 389.9, 29.4, THEME.green);
  txt(doc, "Z O N E", 70.2, 220.1, { size: 6, bold: true, color: THEME.white });
  txt(doc, "O P E R A T I O N A L   Z O N E", 113.4, 220.1, { size: 6, bold: true, color: THEME.white });
  txt(doc, "S T A T E S   C O V E R E D", 271.4, 220.1, { size: 6, bold: true, color: THEME.white });
  let y = 239.7;
  navRows.forEach((r) => {
    const h = 36.6;
    if (y + h > 770) { doc.addPage(); y = 72; }
    if (r.alt) rect(doc, 63.7, y, 389.9, h, THEME.navAlt);
    txt(doc, r.cells[0].text, 70.2, y + 11.4, { size: 8, bold: true, color: r.cells[0].color });
    txt(doc, r.cells[1].text, 113.4, y + 11.4, { size: 8, bold: true, color: r.cells[1].color, width: 136 });
    txt(doc, r.cells[2].text, 271.4, y + 11.7, { size: 7.6, color: r.cells[2].color, width: 178 });
    y += h;
  });
  pageNumber(doc, model);
  doc.addPage();
}

function zoneDivider(doc, model, z, recordPage) {
  rect(doc, 64, 72, 467, 706, THEME.green);
  rect(doc, 63, 105, 469, 674, THEME.gold);
  rect(doc, 63, 72, 469, 33.4, THEME.gold);
  txt(doc, "Z O N E", 279, 299, { size: 8, bold: true, color: THEME.gold, align: "center", width: 60 });
  txt(doc, z.number === "F1" ? "01" : z.number, 240, 309, { size: 78, bold: true, color: THEME.gold, align: "center", width: 115 });
  txt(doc, z.title, 90, 401, { size: 25, bold: true, color: THEME.white, align: "center", width: 415 });
  txt(doc, spaced(z.states.toUpperCase()), 130, 481, { size: 9, color: THEME.pale, align: "center", width: 335 });
  pageNumber(doc, model);
  doc.addPage();
}

function plateStripHeader(doc, model, z) {
  rect(doc, 63, 62, 469, 18, THEME.white);
  txt(doc, `${(z.key === "F1" ? "F L A G S H I P 0 1  ·  O S G R" : "Z O N E " + spaced(z.number) + "  ·  " + spaced(z.title))}`, 72, 72.3, { size: 6.5, bold: true, color: THEME.green, width: 300 });
  txt(doc, "B E F O R E  &  A F T E R", 420, 72.3, { size: 6.5, bold: true, color: THEME.muted, width: 105, align: "right" });
  pageNumber(doc, model, { top: true });
}

function plateBlock(doc, plate, y) {
  const leftX = 68, rightX = 316, imgW = 211, barY = y + 38;
  rect(doc, 72, y + 2, 4, 4, THEME.gold);
  txt(doc, spaced(plate.state.toUpperCase()), 77.7, y - 0.5, { size: 7, bold: true, color: THEME.green, width: 220 });
  if (plate.tag) txt(doc, spaced(plate.tag.toUpperCase()), 440, y + 0.5, { size: 6, bold: true, color: THEME.muted, width: 84, align: "right" });
  txt(doc, plate.title, 72, y + 12.4, { size: 9.5, bold: true, color: THEME.dark, width: 455, height: 24 });
  rect(doc, 69.4, barY, 214, 11, THEME.green);
  rect(doc, 316.9, barY, 213.9, 11, THEME.green);
  txt(doc, "B E F O R E", 71.1, barY + 2.2, { size: 6, bold: true, color: THEME.white });
  txt(doc, "A F T E R", 318.5, barY + 2.2, { size: 6, bold: true, color: THEME.white });
  imageInBox(doc, plate.beforePath, leftX, barY + 11, imgW, 280);
  imageInBox(doc, plate.afterPath, rightX, barY + 11, imgW, 280);
  return barY + 11 + 282;
}

function platePages(doc, model, z) {
  let onPage = false;
  let y = 96;
  for (const plate of z.plates) {
    if (!onPage) {
      plateStripHeader(doc, model, z);
      onPage = true;
      y = 96;
    } else if (y + 330 > 770) {
      pageNumber(doc, model);
      doc.addPage();
      plateStripHeader(doc, model, z);
      y = 96;
    }
    y = plateBlock(doc, plate, y);
  }
  if (onPage) pageNumber(doc, model);
}

function flagshipDivider(doc, model) {
  doc.addPage();
  rect(doc, 64, 73, 467, 467, THEME.green);
  rect(doc, 63.6, 72.5, 468.1, 468.2, null, THEME.gold, 1);
  imageInBox(doc, model.assets.osgrBanner, 64, 73, 467, 467);
  txt(doc, "S P E C I A L   F L A G S H I P   P R O G R A M M E", 150, 181, { size: 8, bold: true, color: THEME.gold, width: 295, align: "center" });
  txt(doc, "01", 230, 191, { size: 78, bold: true, color: THEME.gold, align: "center", width: 135 });
  txt(doc, "SAFEGUARD THE ROAD", 120, 282, { size: 25, bold: true, color: THEME.white, align: "center", width: 355 });
  txt(doc, "O S G R  ·  C O M M U N I T Y   V E G E T A T I O N   C O N T R O L   A N D   D R A I N   D E S I L T I N G", 90, 362, { size: 9, color: THEME.pale, align: "center", width: 415 });
  pageNumber(doc, model);
}

function fieldEvidencePages(doc, model, ps) {
  const items = ps.fieldEvidence || [];
  if (!items.length) return;
  if (!(ps.zones || []).some(z => z.key === "F1")) flagshipDivider(doc, model);
  const cols = [106.8, 308.0];
  const cellW = 180;
  let row = 0, col = 0;
  let y = 110;
  doc.addPage();
  const header = () => {
    txt(doc, "F L A G S H I P 0 1  ·  O S G R", 72, 72.3, { size: 6.5, bold: true, color: THEME.green });
    txt(doc, "P R O G R A M M E   F I E L D   E V I D E N C E", 370, 72.3, { size: 6.5, bold: true, color: THEME.muted, width: 155, align: "right" });
    pageNumber(doc, model, { top: false });
  };
  header();
  txt(doc, "Programme Field Evidence — Operation Safeguard the Road across the Federation", 72, 96, { size: 9.5, bold: true, width: 460 });
  for (const item of items) {
    const x = cols[col];
    imageInBox(doc, item.filePath, x, y, cellW, 132);
    txt(doc, spaced(item.tag.toUpperCase()), x, y + 137, { size: 6, bold: true, color: THEME.green, width: cellW });
    txt(doc, item.caption, x, y + 146, { size: 6.5, color: THEME.muted, width: cellW, height: 16 });
    col++;
    if (col >= 2) { col = 0; row++; }
    if (row >= 4) {
      row = 0; y = 110;
      doc.addPage();
      header();
    } else {
      y = 110 + row * 155;
    }
  }
}

function summaryAndBackCover(doc, model, recordPage) {
  doc.addPage();
  recordPage("Summary", doc.bufferedPageRange().count);
  txt(doc, "5. Summary", 72, 108, { size: 14, bold: true });
  txt(doc, model.summary, 72, 140, { size: 12, width: 455, lineGap: 5 });
  txt(doc, "The Journey Continues", 72, 188, { size: 12 });
  pageNumber(doc, model);

  doc.addPage();
  imageInBox(doc, model.assets.logo, 268, 71, 58, 59);
  txt(doc, "For Good, Safe and Friendly Roads", 60, 326, { size: 23, italic: true, color: THEME.green, align: "center", width: 475 });
  txt(doc, "FERMA ...", 72, 575, { size: 13.6, bold: true, width: 80 });
  txt(doc, "for Good, Safe and Friendly", 138, 575, { size: 13.6, bold: true, italic: true, width: 220 });
  txt(doc, "F E D E R A L   R O A D S   M A I N T E N A N C E   A G E N C Y", 60, 694, { size: 12, bold: true, color: THEME.green, align: "center", width: 475 });
  txt(doc, "163, Aminu Kano Crescent, Wuse II, Abuja · www.ferma.gov.ng", 60, 719, { size: 12, color: THEME.muted, align: "center", width: 475 });
  txt(doc, spaced(model.monthYear.toUpperCase()), 60, 744, { size: 7, bold: true, color: THEME.gold, align: "center", width: 475 });
}

function paintDocument(doc, model, charts, recordPage) {
  coverPage(doc, model);
  insideCover(doc, model);
  frontMatter(doc, model, recordPage);
  executiveAndBody(doc, model, charts, recordPage);
  if (model.pictures && model.pictureSection) {
    const ps = model.pictureSection;
    pictureDivider(doc, model, recordPage);
    navigationPage(doc, model, ps);
    for (const z of ps.zones) {
      zoneDivider(doc, model, z, recordPage);
      platePages(doc, model, z);
    }
    fieldEvidencePages(doc, model, ps);
  }
  summaryAndBackCover(doc, model, recordPage);
}

async function renderTemplatePdf(model, charts) {
  let toc = {};
  let buffer = null;
  for (let pass = 0; pass < 2; pass++) {
    const doc = createDoc();
    const chunks = [];
    doc.on("data", c => chunks.push(c));
    const done = new Promise((resolve, reject) => {
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);
    });
    const recordPage = (key, n) => { toc[key] = n; };
    paintDocument(doc, { ...model, toc }, charts, recordPage);
    doc.end();
    buffer = await done;
  }
  buffer.toc = toc;
  return buffer;
}

function computeToc(model, charts) {
  const doc = createDoc();
  doc.on("data", () => {});
  const toc = {};
  paintDocument(doc, model, charts, (key, n) => { toc[key] = n; });
  doc.end();
  return toc;
}

module.exports = { renderTemplatePdf, computeToc };
