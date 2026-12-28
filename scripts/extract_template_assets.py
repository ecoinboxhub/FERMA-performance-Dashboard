import json, os, re, sys
from io import BytesIO
import pymupdf
from PIL import Image

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TPL = r"C:\Users\ibrah\Documents\Gemini\Ibrahim\FMA_PR\Dr Emeka Agbasi\Submissions\The Report\Corrected_Updated for Outside Consumption\FERMA Achievements Report October 2023 to October 2026 (Corrected).pdf"
OUT = os.path.join(BASE, "data", "template-assets")
PLATES = os.path.join(OUT, "plates")
FIELD = os.path.join(OUT, "field")
os.makedirs(PLATES, exist_ok=True)
os.makedirs(FIELD, exist_ok=True)


def clean_spaced(s):
    s = re.sub(r"\s+", " ", s).strip()
    return s


def unspace(s):
    return re.sub(r"(?<=\w) (?=\w)", "", s)


def save_image(doc, xref, path, max_dim=1400):
    if os.path.exists(path):
        return
    info = doc.extract_image(xref)
    im = Image.open(BytesIO(info["image"])).convert("RGB")
    if max(im.size) > max_dim:
        im.thumbnail((max_dim, max_dim), Image.LANCZOS)
    im.save(path, "JPEG", quality=86, optimize=True)


def spans_by_page(page):
    out = []
    for b in page.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            for s in l["spans"]:
                t = s["text"].strip()
                if t:
                    out.append({"text": t, "bbox": s["bbox"], "size": s["size"], "font": s["font"], "color": s["color"]})
    return out


def grouped_images(page):
    rows = []
    for img in page.get_images(full=True):
        rects = page.get_image_rects(img[0])
        if not rects:
            continue
        r = rects[0]
        if r.width < 40 or r.height < 30:
            continue
        rows.append({"xref": img[0], "rect": r})
    rows.sort(key=lambda o: (round(o["rect"].y0 / 20), o["rect"].x0))
    grouped = []
    for item in rows:
        placed = False
        for g in grouped:
            if abs(g[0]["rect"].y0 - item["rect"].y0) < 25:
                g.append(item)
                placed = True
                break
        if not placed:
            grouped.append([item])
    for g in grouped:
        g.sort(key=lambda o: o["rect"].x0)
    return grouped


def header_zone(spans):
    txt = re.sub(r"\s+", "", " ".join(s["text"] for s in spans if s["bbox"][1] < 85))
    m = re.search(r"ZONE(\d{2})", txt)
    if m:
        return "zone" + m.group(1)
    if "FLAGSHIP" in txt:
        return "F1"
    return ""


def parse_plate_page(page, spans, zone, idx_start):
    markers = [s for s in spans if "■" in s["text"]]
    items = []
    for m in markers:
        y = m["bbox"][1]
        same = sorted([s for s in spans if abs(s["bbox"][1] - y) < 6 and s["bbox"][0] < 190], key=lambda s: s["bbox"][0])
        state = unspace(clean_spaced(" ".join(s["text"] for s in same).replace("■", "")))
        tag = ""
        for s in spans:
            if abs(s["bbox"][1] - y) < 6 and s["bbox"][0] > 350:
                u = unspace(clean_spaced(s["text"]))
                if any(k in u for k in ("CAPITALPROJECT", "DIRECTLABOUR", "CONTRACT", "FIELDPROGRAMME", "RURALROADS")):
                    tag = u
                    break
        title_spans = sorted([s for s in spans if y + 8 < s["bbox"][1] < y + 42 and 8 <= s["size"] <= 11], key=lambda s: (round(s["bbox"][1]), s["bbox"][0]))
        title = clean_spaced(" ".join(s["text"] for s in title_spans))
        items.append({"state": state, "tag": tag, "title": title, "y": y})
    groups = grouped_images(page)
    plates = []
    for i, g in enumerate(groups[:len(items)]):
        item = items[i]
        pair = []
        for j, entry in enumerate(g[:2]):
            side = "before" if j == 0 else "after"
            fname = f"{zone}_{idx_start + i:02d}_{side}.jpg"
            save_image(doc, entry["xref"], os.path.join(PLATES, fname))
            pair.append({"file": "plates/" + fname, "side": side})
        if len(pair) == 2:
            plates.append({"zone": zone, "state": item["state"], "tag": item["tag"], "title": item["title"], "before": pair[0]["file"], "after": pair[1]["file"], "source": "template"})
    return plates


def parse_field_page(page, spans, idx_start):
    groups = grouped_images(page)
    entries = []
    for i, g in enumerate(groups):
        for j, entry in enumerate(g):
            r = entry["rect"]
            below = [s for s in spans if s["bbox"][1] >= r.y1 - 8 and s["bbox"][1] < r.y1 + 32 and r.x0 - 8 <= s["bbox"][0] < r.x1 + 10]
            below.sort(key=lambda s: (round(s["bbox"][1] / 4), s["bbox"][0]))
            tag_parts = [s["text"] for s in below if s["size"] <= 6.2 and s["font"].endswith("BoldMT")]
            cap_parts = [s["text"] for s in below if s["size"] > 6.2 or not s["font"].endswith("BoldMT")]
            tag = unspace(clean_spaced(" ".join(tag_parts)))
            caption = clean_spaced(" ".join(cap_parts))
            fname = f"field_{idx_start + i}_{j}.jpg"
            save_image(doc, entry["xref"], os.path.join(FIELD, fname))
            entries.append({"tag": tag, "caption": caption, "file": "field/" + fname, "source": "template"})
    return entries


doc = pymupdf.open(TPL)
zones = []
plate_entries = []
field_entries = []

zone_titles = {
    "zone01": ("01", "NORTH CENTRAL I", "FCT · Niger · Kogi"),
    "zone02": ("02", "NORTH WEST I", "Kaduna · Kano · Katsina"),
    "zone03": ("03", "NORTH WEST II", "Sokoto · Kebbi · Zamfara"),
    "zone04": ("04", "SOUTH WEST I", "Oyo · Osun · Ekiti · Kwara"),
    "zone05": ("05", "SOUTH WEST II", "Lagos · Ogun"),
    "zone06": ("06", "NORTH CENTRAL II", "Benue · Plateau · Nasarawa · Taraba"),
    "zone07": ("07", "NORTH EAST I", "Yobe · Borno · Jigawa"),
    "zone08": ("08", "NORTH EAST II", "Bauchi · Gombe · Adamawa"),
    "zone09": ("09", "SOUTH EAST I", "Enugu · Anambra · Imo"),
    "zone10": ("10", "SOUTH EAST II", "Ebonyi · Abia · Cross River"),
    "zone11": ("11", "SOUTH-SOUTH I", "Rivers · Akwa Ibom · Bayelsa"),
    "zone12": ("12", "SOUTH-SOUTH II", "Edo · Delta · Ondo"),
    "F1": ("01", "SAFEGUARD THE ROAD", "OSGR · Community vegetation control and drain desilting"),
}

plate_counter = 0
field_counter = 0
for pno in range(1, len(doc) + 1):
    page = doc[pno - 1]
    spans = spans_by_page(page)
    if any(s["size"] >= 70 and re.fullmatch(r"\d{2}", s["text"]) for s in spans) and any("Z O N E" in s["text"] for s in spans):
        m = [s for s in spans if re.fullmatch(r"\d{2}", s["text"]) and s["size"] >= 70]
        if m and "Z O N E" in " ".join(s["text"] for s in spans):
            znum = m[0]["text"]
            if "Z O N E" in " ".join(s["text"] for s in spans if s["bbox"][1] < 320) and any("B E F O R E" not in s["text"] for s in spans):
                title_sp = [s for s in spans if 18 <= s["size"] <= 30 and s["color"] == 0xFFFFFF]
                state_sp = [s for s in spans if s["size"] >= 8 and s["color"] == 0xCFE2D5]
                if title_sp:
                    st = re.sub(r"(?<=\w) (?=\w)", "", clean_spaced(state_sp[0]["text"])) if state_sp else ""
                    zones.append({"number": znum, "title": clean_spaced(title_sp[0]["text"]), "states": st, "dividerPage": pno})
        continue
    if pno == 2:
        imgs = page.get_images(full=True)
        if len(imgs) >= 1:
            save_image(doc, imgs[0][0], os.path.join(OUT, "ferma-logo.jpg"))
        if len(imgs) >= 2:
            save_image(doc, imgs[1][0], os.path.join(OUT, "md-portrait.jpg"))
        continue
    if pno == 59:
        imgs = page.get_images(full=True)
        if imgs:
            save_image(doc, imgs[0][0], os.path.join(OUT, "osgr-banner.jpg"))
        continue
    if 13 <= pno <= 58 or pno == 61:
        z = header_zone(spans) or "zone01"
        if pno == 61:
            z = "F1"
        plates = parse_plate_page(page, spans, z, plate_counter)
        plate_counter += len(plates)
        plate_entries.extend(plates)
    elif 60 <= pno <= 66:
        flds = parse_field_page(page, spans, field_counter)
        field_counter += len(flds)
        field_entries.extend(flds)

STATE_WORDS = {"NIGER": "Niger", "KOGI": "Kogi", "FCT": "FCT", "KADUNA": "Kaduna", "KANO": "Kano", "KATSINA": "Katsina", "SOKOTO": "Sokoto", "KEBBI": "Kebbi", "ZAMFARA": "Zamfara", "OYO": "Oyo", "OSUN": "Osun", "EKITI": "Ekiti", "KWARA": "Kwara", "LAGOS": "Lagos", "OGUN": "Ogun", "BENUE": "Benue", "PLATEAU": "Plateau", "NASARAWA": "Nasarawa", "TARABA": "Taraba", "YOBE": "Yobe", "BORNO": "Borno", "JIGAWA": "Jigawa", "BAUCHI": "Bauchi", "GOMBE": "Gombe", "ADAMAWA": "Adamawa", "ENUGU": "Enugu", "ANAMBRA": "Anambra", "IMO": "Imo", "EBONYI": "Ebonyi", "ABIA": "Abia", "CROSSRIVER": "Cross River", "RIVERS": "Rivers", "AKWAIBOM": "Akwa Ibom", "BAYELSA": "Bayelsa", "EDO": "Edo", "DELTA": "Delta", "ONDO": "Ondo"}
TAG_MAP = {"CAPITALPROJECT": "CAPITAL PROJECT", "DIRECTLABOUR": "DIRECT LABOUR", "FIELDPROGRAMME": "FIELD PROGRAMME", "RURALROADS": "RURAL ROADS", "CONTRACT": "CONTRACT"}

for p in plate_entries:
    st = p["state"].upper()
    if st.endswith("STATE"):
        st = st[:-5]
    p["state"] = (STATE_WORDS.get(st, st.title()) + " State").upper()
    p["tag"] = TAG_MAP.get(p["tag"], p["tag"])

manifest = {
    "title": "FERMA Achievements Report October 2023 to October 2026 (Corrected)",
    "period": {"startYear": 2023, "endYear": 2026, "label": "13 October 2023 to October 2026"},
    "zones": zones,
    "zoneTitles": zone_titles,
    "logos": {"logo": "ferma-logo.jpg", "portrait": "md-portrait.jpg", "osgrBanner": "osgr-banner.jpg"},
    "plates": plate_entries,
    "fieldEvidence": field_entries,
}
with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
    json.dump(manifest, f, indent=2, ensure_ascii=False)

print("zones:", len(zones), "plates:", len(plate_entries), "field:", len(field_entries))
print("sample plate:", json.dumps(plate_entries[0], ensure_ascii=False))
print("sample field:", json.dumps(field_entries[0], ensure_ascii=False))
