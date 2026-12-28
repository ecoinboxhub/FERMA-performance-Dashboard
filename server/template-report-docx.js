const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, ShadingType, BorderStyle, ImageRun, PageBreak
} = require("docx");
const { THEME, FONT, fmtN, fmtNum2, fmtMoney, spaced } = require("./template-report");

function R(text, opts = {}) {
  return new TextRun({
    text: String(text == null ? "" : text),
    font: FONT,
    size: Math.round((opts.size || 10) * 2),
    bold: !!opts.bold,
    italics: !!opts.italic,
    color: (opts.color || THEME.dark).replace("#", ""),
    break: opts.break || 0
  });
}
function P(children, opts = {}) {
  const arr = Array.isArray(children) ? children : [children];
  return new Paragraph({
    children: arr,
    alignment: opts.align || AlignmentType.LEFT,
    spacing: opts.spacing || { before: opts.before || 0, after: opts.after || 0, line: opts.line || 276 },
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill.replace("#", ""), color: "auto" } : undefined,
    border: opts.border,
    pageBreakBefore: !!opts.pageBreakBefore,
    indent: opts.indent
  });
}
function textP(text, opts = {}) { return P(R(text, opts), opts); }
function pageBreak() { return P(new PageBreak()); }

function noBorder() {
  const n = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  return { top: n, bottom: n, left: n, right: n, insideHorizontal: n, insideVertical: n };
}
function thinBorder(color = "E5E7EB") {
  const b = { style: BorderStyle.SINGLE, size: 4, color };
  return { top: b, bottom: b, left: b, right: b, insideHorizontal: b, insideVertical: b };
}

function cell(content, width, opts = {}) {
  const children = (Array.isArray(content) ? content : [content]).map(x => typeof x === "string" ? textP(x, { size: opts.size || 10, bold: opts.bold, color: opts.color, align: opts.align }) : x);
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    shading: opts.fill ? { type: ShadingType.CLEAR, fill: opts.fill.replace("#", ""), color: "auto" } : undefined,
    margins: { top: opts.top || 60, bottom: opts.bottom || 60, left: opts.left || 90, right: opts.right || 90 },
    verticalAlign: opts.valign || "center",
    columnSpan: opts.columnSpan,
    children
  });
}
function makeTable(rows, opts = {}) {
  return new Table({
    width: { size: opts.totalWidth || 9638, type: WidthType.DXA },
    columnWidths: opts.widths,
    borders: opts.borders || thinBorder(),
    rows: rows.map((r, ri) => new TableRow({
      tableHeader: opts.headerRow && ri === 0,
      children: r.map((item, ci) => {
        const isHead = opts.headerRow && ri === 0;
        const d = item && item._cell ? item : { content: item };
        return cell(d.content, opts.widths[ci], {
          fill: d.fill || (isHead ? opts.headFill : (opts.altFill && ri > 0 && ri % 2 === 0 ? opts.altFill : (d.total ? THEME.rowTotal : null))),
          bold: !!(d.bold || isHead || d.total),
          color: d.color,
          size: d.size || (isHead ? (opts.headSize || opts.size || 10) : (opts.size || 10)),
          align: d.align || (opts.aligns && opts.aligns[ci]) || AlignmentType.LEFT,
          top: d.top, bottom: d.bottom, left: d.left, right: d.right
        });
      })
    }))
  });
}
function c(content, opts = {}) { return { _cell: true, content, ...(typeof opts === "object" ? opts : {}) }; }

const IMAGE_CACHE = new Map();
function imageRun(file, maxW, maxH) {
  if (!file) return null;
  let data = IMAGE_CACHE.get(file);
  if (!data) {
    try { data = fs.readFileSync(file); IMAGE_CACHE.set(file, data); } catch { return null; }
  }
  const info = readImageSizeBuffer(data, file);
  const scale = Math.min(maxW / info.w, maxH / info.h, 1);
  return new ImageRun({
    data,
    transformation: { width: Math.max(1, Math.round(info.w * scale)), height: Math.max(1, Math.round(info.h * scale)) },
    type: info.type
  });
}
function readImageSizeBuffer(buf, file) {
  try {
    if (buf[0] === 0x89 && buf[1] === 0x50) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), type: "png" };
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      while (i < buf.length - 9) {
        if (buf[i] !== 0xff) { i++; continue; }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
        const len = buf.readUInt16BE(i + 2);
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7), type: "jpg" };
        }
        i += 2 + len;
      }
    }
  } catch {}
  return { w: 640, h: 480, type: /\.png$/i.test(file || "") ? "png" : "jpg" };
}
async function preloadImages(model, charts) {
  const files = new Set();
  for (const k of ["logo", "portrait", "osgrBanner"]) if (model.assets && model.assets[k]) files.add(model.assets[k]);
  if (charts) { files.add(charts.figure1); files.add(charts.figure2); }
  const ps = model.pictureSection;
  if (ps) {
    for (const z of (ps.zones || [])) for (const p of z.plates) { files.add(p.beforePath); files.add(p.afterPath); }
    for (const f of (ps.fieldEvidence || [])) files.add(f.filePath);
  }
  await Promise.all([...files].map(async f => {
    if (IMAGE_CACHE.has(f)) return;
    try { IMAGE_CACHE.set(f, await fs.promises.readFile(f)); } catch {}
  }));
}
function imageP(file, maxW, maxH, opts = {}) {
  const run = imageRun(file, maxW, maxH);
  if (!run) return P("", opts);
  return P(run, { align: opts.align || AlignmentType.CENTER, spacing: { before: opts.before || 0, after: opts.after || 0 } });
}

function greenDivider(title, subtitle, opts = {}) {
  const rows = [[c([
    ...(opts.logo ? [imageP(opts.logo, 130, 130, { after: 120 })] : []),
    textP(opts.kicker || "F E D E R A L   R O A D S   M A I N T E N A N C E   A G E N C Y", { size: 8.5, bold: true, color: THEME.gold, align: AlignmentType.CENTER, after: 120 }),
    textP(title, { size: opts.titleSize || 42, bold: true, color: THEME.white, align: AlignmentType.CENTER, after: 100 }),
    textP(subtitle, { size: 10, color: THEME.pale, align: AlignmentType.CENTER, before: 100 })
  ], { fill: THEME.green, top: 400, bottom: 400, left: 220, right: 220 })]];
  return makeTable(rows, { widths: [9638], totalWidth: 9638, borders: noBorder() });
}

function coverPage(doc, model) {
  const p = model.period;
  const title = (p.startYear === 2023 && p.endYear === 2026 && p.startMonth === 10 && p.endMonth === 10)
    ? "Three-Year Report" : "Performance Report";
  doc.push(textP("FEDERAL ROADS MAINTENANCE AGENCY (FERMA)", { size: 14, bold: true, align: AlignmentType.CENTER, before: 900 }));
  doc.push(textP("163, Aminu Kano Crescent, Wuse II, Abuja | www.ferma.gov.ng", { size: 12, align: AlignmentType.CENTER, after: 400 }));
  doc.push(textP("Improving Safety and Journey Experience on", { size: 22, bold: true, align: AlignmentType.CENTER, before: 500 }));
  doc.push(textP("Federal Roads", { size: 22, bold: true, align: AlignmentType.CENTER, after: 450 }));
  doc.push(textP("FERMA ACHIEVEMENTS", { size: 22, bold: true, align: AlignmentType.CENTER, before: 300 }));
  doc.push(textP(`${title}: ${p.label}`, { size: 14, bold: true, align: AlignmentType.CENTER, before: 200 }));
  doc.push(textP("A report on achievements, activities and projects.", { size: 12, italic: true, align: AlignmentType.CENTER, after: 4000 }));
  doc.push(textP(`Federal Roads Maintenance Agency | ${model.monthYear}`, { size: 12, align: AlignmentType.CENTER }));
  doc.push(pageBreak());
}

function insideCover(doc, model) {
  doc.push(imageP(model.assets.logo, 120, 130, { before: 60, after: 120 }));
  doc.push(textP("FEDERAL ROADS MAINTENANCE AGENCY", { size: 20, bold: true, color: THEME.greenBright, align: AlignmentType.CENTER }));
  doc.push(textP("(FERMA)", { size: 20, bold: true, color: THEME.greenBright, align: AlignmentType.CENTER, after: 140 }));
  doc.push(textP("163, AMINU KANO CRESCENT WUSE II, ABUJA", { size: 12, align: AlignmentType.CENTER }));
  doc.push(textP("www.ferma.gov.ng", { size: 12, bold: true, align: AlignmentType.CENTER, after: 600 }));
  doc.push(textP("FERMA ACHIEVEMENTS", { size: 26, bold: true, align: AlignmentType.CENTER }));
  doc.push(textP(model.period.label.toUpperCase(), { size: 15, bold: true, align: AlignmentType.CENTER, before: 120 }));
  doc.push(textP("A report on achievements, activities and projects.", { size: 12, italic: true, align: AlignmentType.CENTER, after: 1200 }));
  doc.push(imageP(model.assets.portrait, 270, 300, { after: 160 }));
  doc.push(textP("Engr. Chukwuemeka C. Agbasi, PhD, DIC, FNSE, FNIHTE, FNICE", { size: 12.5, bold: true, align: AlignmentType.CENTER }));
  doc.push(textP("Managing Director / Chief Executive Officer", { size: 10.6, align: AlignmentType.CENTER }));
  doc.push(pageBreak());
}

function frontMatter(doc, model) {
  const p = model.period;
  doc.push(textP("Preface", { size: 22, bold: true, after: 200 }));
  doc.push(textP(`The Federal Roads Maintenance Agency (FERMA) presents this report on its achievements over the period ${p.label}. Federal roads connect families, farmers, traders and businesses to markets, schools, hospitals and one another. This report presents details of FERMA's achievements, activities and project progress within the period under review.`, { size: 12, after: 160 }));
  doc.push(textP("The report further highlights other strategic initiatives of the Agency within the period, including the delivery of Japanese Government-funded equipment aid worth approximately NGN 3.6 billion.", { size: 12 }));
  if (model.notes) doc.push(textP("Data availability note: " + model.notes, { size: 10, color: "8A5A00", before: 200 }));
  doc.push(pageBreak());

  doc.push(textP("Abbreviations", { size: 22, bold: true, after: 200 }));
  doc.push(textP(["DL – Direct Labour", "FCT – Federal Capital Territory", "FERMA – Federal Roads Maintenance Agency", "KPI – Key Performance Indicator", "n.s. – Not stated", "OCYD – Operation Connect Your Destination", "OSGR – Operation Safeguard the Road", "NGN bn – Naira billion", "NGN m – Naira million"].join("\n"), { size: 12, line: 340 }));
  doc.push(pageBreak());

  doc.push(textP("Table of Contents", { size: 22, bold: true, after: 200 }));
  const toc = model.toc || {};
  const entries = [
    ["Preface", "Preface"], ["Abbreviations", "Abbreviations"], ["Executive Summary", "Executive Summary"],
    ["1. Introduction and Mandate", "Introduction"], ["2. National KPI Scorecard", "National KPI"],
    ["3. Six Geopolitical Zones", "Zones"], ["4. Strategic Initiatives and Interventions", "Initiatives"],
    ["4.1 Operation Safeguard the Road (OSGR)", "OSGR"], ["4.2 Japanese Grant Equipment", "Equipment"]
  ];
  if (model.pictures) entries.push(["Picture Speak: Road Interventions", "Picture Speak"]);
  entries.push(["5. Summary", "Summary"]);
  for (const [label, key] of entries) {
    const pg = toc[key];
    const dots = pg ? ".".repeat(Math.max(2, 66 - label.length)) + "  " + pg : "";
    doc.push(textP(label + "  " + dots, { size: 11.5, after: 100 }));
  }
  doc.push(pageBreak());
}

function executiveAndBody(doc, model, charts) {
  const p = model.period;
  doc.push(textP("Executive Summary", { size: 14, bold: true, after: 140 }));
  doc.push(textP(`Table 1: Project headline figures, ${p.label}`, { size: 12, bold: true, after: 80 }));
  doc.push(makeTable([
    [c("Awarded", { fill: THEME.headerGrey, bold: true, align: AlignmentType.CENTER }),
     c("Completed", { fill: THEME.headerGrey, bold: true, align: AlignmentType.CENTER }),
     c("Performance", { fill: THEME.headerGrey, bold: true, align: AlignmentType.CENTER })],
    [c(fmtN(model.headline.awarded), { align: AlignmentType.CENTER, size: 14 }),
     c(fmtN(model.headline.completed), { align: AlignmentType.CENTER, size: 14 }),
     c(model.headline.performance, { align: AlignmentType.CENTER, size: 14 })]
  ], { widths: [3213, 3212, 3213], totalWidth: 9638, aligns: [AlignmentType.CENTER, AlignmentType.CENTER, AlignmentType.CENTER], borders: noBorder() }));
  doc.push(imageP(charts.figure1, 600, 370, { before: 160, after: 60 }));
  doc.push(textP(`Figure 1: Projects awarded and completed, ${p.label}`, { size: 10.6, bold: true, after: 220 }));

  doc.push(textP("1. Introduction and Mandate", { size: 14, bold: true, after: 80 }));
  doc.push(textP("The Federal Roads Maintenance Agency is a statutory Agency of the Federal Government of Nigeria responsible for the maintenance, repair and rehabilitation of federal roads and bridges in Nigeria. Its operations are delivered through 12 operational zones and 38 field offices, covering the 36 states and the Federal Capital Territory, with two field offices in Lagos State. The Agency's mandate covers preventive and corrective maintenance, emergency reinstatement and road asset protection.", { size: 12, after: 200 }));
  doc.push(textP("Key Achievements and KPIs", { size: 14, bold: true, after: 80 }));
  doc.push(textP(model.kpis.join("\n"), { size: 12, line: 300 }));
  doc.push(pageBreak());

  doc.push(textP("2. National KPI Scorecard", { size: 14, bold: true, after: 80 }));
  doc.push(textP("The national scorecard presents combined available totals for the reported output indicators, as shown in Table 2.", { size: 12, after: 160 }));
  doc.push(textP("Table 2: Combined national KPI totals", { size: 12, bold: true, after: 60 }));
  const cols2 = [2750, 1700, 900, 1900, 2388];
  doc.push(makeTable([
    ["Indicator", c("Combined Total", { align: AlignmentType.CENTER }), c("Unit", { align: AlignmentType.CENTER }), c("Reporting Period", { align: AlignmentType.CENTER }), "Coverage"],
    ...model.scorecard.map(r => r.map(String))
  ], { widths: cols2, totalWidth: 9638, headerRow: true, altFill: THEME.rowAlt, aligns: [AlignmentType.LEFT, AlignmentType.CENTER, AlignmentType.CENTER, AlignmentType.CENTER, AlignmentType.LEFT], size: 10 }));
  doc.push(textP("Note: Programme figures relate to the OSGR programme only.", { size: 10, before: 100, after: 200 }));
  doc.push(pageBreak());

  doc.push(textP("3. Six Geopolitical Zones", { size: 14, bold: true, after: 80 }));
  doc.push(textP("Table 3 presents the number and value of projects by geopolitical zone, while Figure 2 compares project values across zones.", { size: 12, after: 160 }));
  doc.push(textP("Table 3: Project summary by geopolitical zone (values in NGN billion)", { size: 12, bold: true, after: 60 }));
  const zoneTotalCount = model.zoneRows.reduce((a, z) => a + z.count, 0);
  const zoneTotalValue = model.zoneRows.reduce((a, z) => a + z.approved, 0);
  const zRows = [
    ...model.zoneRows.map(z => [z.zone, c(fmtN(z.count), { align: AlignmentType.CENTER }), c(fmtNum2(z.approved / 1e9), { align: AlignmentType.CENTER })]),
    [c("Total", { total: true }), c(fmtN(zoneTotalCount), { total: true, align: AlignmentType.CENTER }), c(fmtNum2(zoneTotalValue / 1e9), { total: true, align: AlignmentType.CENTER })]
  ];
  doc.push(makeTable([
    ["Zone", c("No. of Projects", { align: AlignmentType.CENTER }), c("Value (NGN bn)", { align: AlignmentType.CENTER })],
    ...zRows
  ], { widths: [3212, 3213, 3213], totalWidth: 9638, headerRow: true, altFill: THEME.rowAlt, size: 10 }));
  doc.push(imageP(charts.figure2, 790, 370, { before: 160, after: 60 }));
  doc.push(textP("Figure 2: Project value by geopolitical zone (NGN billion)", { size: 10.6, bold: true, after: 180 }));

  doc.push(textP("4. Strategic Initiatives and Interventions", { size: 14, bold: true, after: 80 }));
  doc.push(textP("Operation Connect Your Destination (OCYD) is an ongoing programme implemented during the yuletide period each year (2023, 2024 and 2025). Other initiatives include Operation Safeguard the Road (OSGR).", { size: 12, after: 140 }));
  doc.push(textP("4.1 Operation Safeguard the Road (OSGR)", { size: 12, bold: true, after: 60 }));
  doc.push(textP("OSGR is FERMA's Direct Labour intervention on federal road corridors, delivered through community youth engagement along the selected federal road corridor.", { size: 12 }));
  doc.push(pageBreak());

  doc.push(textP("Table 4: OSGR programme indicators", { size: 12, bold: true, after: 60 }));
  doc.push(makeTable([
    ["Indicator", c("Unit", { align: AlignmentType.CENTER }), c("Value", { align: AlignmentType.CENTER }), "Basis"],
    ...model.osgrRows.map(r => r.map(String))
  ], { widths: [3212, 1400, 1500, 3526], totalWidth: 9638, headerRow: true, altFill: THEME.rowAlt, size: 10 }));
  doc.push(textP("4.2 Japanese Grant Equipment", { size: 12, bold: true, before: 240, after: 80 }));
  doc.push(textP("The Japanese Grant provided a construction and maintenance equipment package valued at NGN 3.6 billion, commissioned in August 2025. The package includes:", { size: 12, after: 80 }));
  doc.push(textP(model.equipment.map(e => "• " + e).join("\n"), { size: 12, line: 300 }));
  doc.push(pageBreak());
}

function plateBlockDocx(doc, plate) {
  doc.push(textP([
    R("■ ", { size: 6.5, bold: true, color: THEME.gold }),
    R(spaced(plate.state.toUpperCase()), { size: 7, bold: true, color: THEME.green }),
    R("      " + (plate.tag ? spaced(plate.tag.toUpperCase()) : ""), { size: 6, color: THEME.muted })
  ], { after: 40 }));
  doc.push(textP(plate.title, { size: 9.5, bold: true, after: 60 }));
  doc.push(makeTable([
    [c("B E F O R E", { fill: THEME.green, color: THEME.white, bold: true, size: 6, align: AlignmentType.CENTER }),
     c("A F T E R", { fill: THEME.green, color: THEME.white, bold: true, size: 6, align: AlignmentType.CENTER })]
  ], { widths: [4819, 4819], totalWidth: 9638, borders: noBorder() }));
  doc.push(makeTable([[
    c(imageP(plate.beforePath, 420, 560), 4819),
    c(imageP(plate.afterPath, 420, 560), 4819)
  ]], { widths: [4819, 4819], totalWidth: 9638, borders: noBorder() }));
  doc.push(textP("", { after: 120 }));
}

function pictureSectionDocx(doc, model) {
  if (!model.pictures || !model.pictureSection) return;
  const ps = model.pictureSection;
  doc.push(greenDivider("BEFORE", "Road Interventions under the Renewed Hope Agenda", {
    kicker: "", logo: model.assets.logo, titleSize: 46,
    subtitle: `${spaced(`${model.period.startYear} – ${model.period.endYear}`)}  ·  ${model.monthYear.toUpperCase()}`
  }));
  doc.push(pageBreak());

  doc.push(textP("N A V I G A T I O N", { size: 7.6, bold: true, color: THEME.gold, after: 60 }));
  doc.push(textP("Picture Speak Contents", { size: 30, bold: true, color: THEME.green, after: 120 }));
  doc.push(textP("Twelve operational zones, ordered as FERMA delivers across the federation. Each entry opens with a zonal divider stating the states covered, followed by its paired before-and-after plates. The record closes with the Agency's special flagship programme, Operation Safeguard the Road, and a gallery of its programme field evidence.", { size: 10, color: THEME.muted, after: 140 }));
  const navRows = [[
    c("Z O N E", { fill: THEME.green, color: THEME.white, bold: true, size: 6 }),
    c("O P E R A T I O N A L   Z O N E", { fill: THEME.green, color: THEME.white, bold: true, size: 6 }),
    c("S T A T E S   C O V E R E D", { fill: THEME.green, color: THEME.white, bold: true, size: 6 })
  ]];
  for (const n of (ps.navigation || [])) {
    navRows.push([
      c(n.number, { color: THEME.gold, bold: true, size: 8 }),
      c(n.title, { color: THEME.green, bold: true, size: 8 }),
      c(n.states, { color: THEME.muted, size: 7.6 })
    ]);
  }
  doc.push(makeTable(navRows, { widths: [1250, 2750, 5638], totalWidth: 9638, borders: noBorder(), altFill: THEME.navAlt }));
  doc.push(pageBreak());

  for (const z of ps.zones) {
    doc.push(greenDivider(z.number === "F1" ? "01" : z.number, z.title, {
      kicker: "Z O N E", subtitle: spaced(z.states.toUpperCase()), titleSize: 48
    }));
    doc.push(pageBreak());
    for (const plate of z.plates) plateBlockDocx(doc, plate);
    doc.push(pageBreak());
  }

  if ((ps.fieldEvidence || []).length) {
    if (!(ps.zones || []).some(z => z.key === "F1")) {
      doc.push(greenDivider("SAFEGUARD THE ROAD", "O S G R  ·  C O M M U N I T Y   V E G E T A T I O N   C O N T R O L   A N D   D R A I N   D E S I L T I N G", {
        kicker: "S P E C I A L   F L A G S H I P   P R O G R A M M E", logo: model.assets.osgrBanner, titleSize: 34
      }));
      doc.push(pageBreak());
    }
    doc.push(textP("Programme Field Evidence — Operation Safeguard the Road across the Federation", { size: 9.5, bold: true, after: 100 }));
    const fe = ps.fieldEvidence || [];
    for (let i = 0; i < fe.length; i += 8) {
      const chunk = fe.slice(i, i + 8);
      const rows = [];
      for (let r = 0; r < 4; r++) {
        const left = chunk[r * 2], right = chunk[r * 2 + 1];
        const mk = (item) => item ? c([
          imageP(item.filePath, 360, 265, { after: 30 }),
          textP(spaced(item.tag.toUpperCase()), { size: 6, bold: true, color: THEME.green, after: 20 }),
          textP(item.caption, { size: 6.5, color: THEME.muted })
        ]) : c("");
        rows.push([mk(left), mk(right)]);
      }
      doc.push(makeTable(rows, { widths: [4819, 4819], totalWidth: 9638, borders: noBorder() }));
      if (i + 8 < fe.length) doc.push(pageBreak());
    }
    doc.push(pageBreak());
  }
}

function summaryAndBackCover(doc, model) {
  doc.push(textP("5. Summary", { size: 14, bold: true, before: 300, after: 120 }));
  doc.push(textP(model.summary, { size: 12, after: 140 }));
  doc.push(textP("The Journey Continues", { size: 12 }));
  doc.push(pageBreak());

  doc.push(imageP(model.assets.logo, 115, 120, { before: 80, after: 3600 }));
  doc.push(textP("For Good, Safe and Friendly Roads", { size: 23, italic: true, color: THEME.green, align: AlignmentType.CENTER, after: 3200 }));
  doc.push(textP([R("FERMA ... ", { size: 13.6, bold: true }), R("for Good, Safe and Friendly", { size: 13.6, bold: true, italic: true })], { after: 1100 }));
  doc.push(textP("F E D E R A L   R O A D S   M A I N T E N A N C E   A G E N C Y", { size: 12, bold: true, color: THEME.green, align: AlignmentType.CENTER }));
  doc.push(textP("163, Aminu Kano Crescent, Wuse II, Abuja · www.ferma.gov.ng", { size: 12, color: THEME.muted, align: AlignmentType.CENTER }));
  doc.push(textP(spaced(model.monthYear.toUpperCase()), { size: 7, bold: true, color: THEME.gold, align: AlignmentType.CENTER }));
}

async function buildTemplateDocx(model, charts) {
  await preloadImages(model, charts);
  const children = [];
  coverPage(children, model);
  insideCover(children, model);
  frontMatter(children, model);
  executiveAndBody(children, model, charts);
  pictureSectionDocx(children, model);
  summaryAndBackCover(children, model);

  const doc = new Document({
    creator: "Federal Roads Maintenance Agency",
    title: `FERMA Achievements Report — ${model.period.label}`,
    styles: { default: { document: { run: { font: FONT, size: 22 } } } },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 }
        }
      },
      children
    }]
  });
  return Packer.toBuffer(doc);
}

module.exports = { buildTemplateDocx };
