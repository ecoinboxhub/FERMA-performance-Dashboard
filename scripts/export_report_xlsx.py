import json, sys, os, datetime
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.chart.label import DataLabelList
from openpyxl.chart.series import DataPoint
from openpyxl.drawing.image import Image as XLImage
from openpyxl.drawing.spreadsheet_drawing import OneCellAnchor, AnchorMarker
from openpyxl.utils.units import pixels_to_EMU

BRAND='0A5D33'
GOLD='C7A149'
AMBER='E8F3EC'
HEADER_FILL=PatternFill('solid',fgColor=BRAND)
HEADER_FONT=Font(name='Arial',bold=True,color='FFFFFF',size=11)
BODY_FONT=Font(name='Arial',size=10)
TITLE_FONT=Font(name='Arial',bold=True,color=BRAND,size=14)
SUB_FONT=Font(name='Arial',size=11,color='444444')
THIN=Side(style='thin',color='D1D5DB')
BORDER=Border(left=THIN,right=THIN,top=THIN,bottom=THIN)

def money(v):
    try: return float(v or 0)
    except: return 0.0

def pct(a,b):
    return (a/b) if b else 0

def style_header_row(ws, row=1, max_col=None):
    max_col=max_col or ws.max_column
    for c in range(1,max_col+1):
        cell=ws.cell(row=row,column=c)
        cell.fill=HEADER_FILL; cell.font=HEADER_FONT; cell.alignment=Alignment(horizontal='center',vertical='center',wrap_text=True); cell.border=BORDER
    ws.row_dimensions[row].height=20

def autosize(ws, widths=None):
    for i,col in enumerate(ws.columns,1):
        letter=get_column_letter(i)
        if widths and i-1 < len(widths):
            ws.column_dimensions[letter].width = widths[i-1]
        else:
            max_len=0
            for cell in list(col)[:200]:
                max_len=max(max_len, len(str(cell.value or "")))
            ws.column_dimensions[letter].width=max(10,min(42,max_len+2))

def write_table(ws, headers, rows, start_row=1, widths=None, num_formats=None, pct_cols=None):
    for ci,h in enumerate(headers,1):
        ws.cell(row=start_row,column=ci,value=h)
    style_header_row(ws,start_row,len(headers))
    for ri,row in enumerate(rows, start_row+1):
        for ci,v in enumerate(row,1):
            cell=ws.cell(row=ri,column=ci,value=v)
            cell.font=BODY_FONT; cell.border=BORDER
            if isinstance(v,float):
                cell.number_format = (num_formats.get(ci) if num_formats and ci in num_formats else '#,##0.00')
            if isinstance(v,int) and not isinstance(v,bool):
                # keep ints as ints except big money? money comes as float
                pass
            if pct_cols and ci in pct_cols:
                cell.number_format='0.0%'
                if isinstance(v,(int,float)) and v>1: cell.value = v/100.0
    ws.freeze_panes = ws.cell(row=start_row+1,column=1)
    ws.auto_filter.ref = f"A{start_row}:{get_column_letter(len(headers))}{max(start_row+1,start_row+len(rows))}"
    autosize(ws,widths)
    return start_row + len(rows)

def add_title(ws, title, period, stream, note=None):
    ws.merge_cells('A1:H1')
    c=ws['A1']; c.value=title; c.font=Font(name='Times New Roman',bold=True,color=BRAND,size=16); c.alignment=Alignment(horizontal='center')
    ws.merge_cells('A2:H2'); c=ws['A2']; c.value=f"Reporting Period: {period}   |   Work Stream: {stream}"; c.font=Font(name='Times New Roman',bold=True,size=11,color='1A2B22'); c.alignment=Alignment(horizontal='center')
    ws.merge_cells('A3:H3'); c=ws['A3']; c.value=f"Generated: {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')} | Source: FERMA Main Inputs"; c.font=Font(name='Times New Roman',italic=True,size=9,color='666666'); c.alignment=Alignment(horizontal='center')
    if note:
        ws.merge_cells('A4:H4'); c=ws['A4']; c.value=f"Data availability note: {note}"; c.font=Font(name='Times New Roman',italic=True,size=9,color='8A5A00'); c.fill=PatternFill('solid',fgColor=AMBER); c.alignment=Alignment(horizontal='center')


def unified_totals(d):
    dl=d.get('directLabourSummary',{}); east=d.get('east',{}).get('annual',[]); west=d.get('west',{}).get('annualContracts',[])
    wy=[r for r in west if str(r.get('Year')).lower()!='combined']
    def s(rows,k): return sum(money(r.get(k)) for r in rows)
    ec=s(east,'Contracts Awarded'); wc=sum(int(r.get('Contracts awarded') or 0) for r in wy)
    ev=s(east,'Total Contract Value (NGN)'); wv=sum(money(r.get('Award value (project rows, NGN)')) for r in wy)
    ex=s(east,'Amount Certified (NGN)'); wx=sum(money(r.get('Certified to date (NGN)')) for r in wy)
    er=s(east,'Federal Maintained Roads (KM)'); wr=sum(money(r.get('Federal Roads Maintained (Km)')) for r in wy)
    ep=s(east,'Federal Potholes Patched (M2)'); wp=sum(money(r.get('Federal Potholes patched (Sqm)')) for r in wy)
    return {
        'totalProjects': int(dl.get('count',0) or 0) + int(ec) + int(wc),
        'totalValue': money(dl.get('approved')) + ev + wv,
        'totalCertOrRelease': money(dl.get('released')) + ex + wx,
        'dlProjects': int(dl.get('count',0) or 0), 'dlCompleted': int(dl.get('completed',0) or 0),
        'dlApproved': money(dl.get('approved')), 'dlReleased': money(dl.get('released')),
        'opsContracts': int(ec) + int(wc), 'eastContracts': int(ec), 'westContracts': int(wc),
        'eastValue': ev, 'westValue': wv, 'roadsKm': er+wr, 'potholesM2': ep+wp
    }

def write_unified_block(ws, d, start_row=6):
    u=unified_totals(d)
    ws.cell(row=start_row,column=1,value='UNIFIED COMBINED KPI (Direct Labour + East + West Operations)').font=Font(name='Times New Roman',bold=True,color=BRAND,size=12)
    ws.cell(row=start_row+1,column=1,value='Combined figures are the sum of the three streams for high-level overview; each stream uses its own reporting basis.').font=Font(name='Times New Roman',italic=True,size=9,color='666666')
    hdr=['Combined Indicator','Value']
    for ci,h in enumerate(hdr,1): ws.cell(row=start_row+2,column=ci,value=h)
    style_header_row(ws,start_row+2,2)
    rows=[
        ['Total Projects / Contracts (All Streams)', u['totalProjects']],
        ['Combined Approved / Awarded Value (NGN)', u['totalValue']],
        ['Combined Released / Certified Value (NGN)', u['totalCertOrRelease']],
        ['Direct Labour Projects / Completed', f"{u['dlProjects']} / {u['dlCompleted']} ({pct(u['dlCompleted'],u['dlProjects'])*100:.1f}%)"],
        ['Operations Contracts (East + West)', u['opsContracts']],
        ['East Operations Contracts / Value (NGN)', f"{u['eastContracts']} / {u['eastValue']:,.2f}"],
        ['West Operations Contracts / Value (NGN)', f"{u['westContracts']} / {u['westValue']:,.2f}"],
        ['Federal Roads Maintained (East + West, KM)', u['roadsKm']],
        ['Potholes Patched (East + West, M2)', u['potholesM2']],
    ]
    for i,(k,v) in enumerate(rows,start_row+3):
        c1=ws.cell(row=i,column=1,value=k); c1.font=Font(name='Times New Roman',bold=True); c1.border=BORDER
        c2=ws.cell(row=i,column=2,value=v); c2.font=Font(name='Times New Roman'); c2.border=BORDER
        if k.endswith('(NGN)'): c2.number_format='#,##0.00'
    return start_row+3+len(rows)

def scaled_image(fp, max_w, max_h):
    pic=XLImage(fp)
    ratio=min(max_w/pic.width, max_h/pic.height, 1)
    pic.width=int(pic.width*ratio); pic.height=int(pic.height*ratio)
    return pic

def add_images_sheet(wb, payload):
    if not payload.get('pictures', True): return
    plates=payload.get('plates') or []
    field=payload.get('fieldEvidence') or []
    stream=payload['data'].get('meta',{}).get('streamLabel','All Work Streams')
    label=payload['period']['label']
    note=payload.get('note') or ''
    if plates:
        ws=wb.create_sheet('Before & After')
        add_title(ws,'BEFORE & AFTER — ROAD INTERVENTIONS', label, stream, note)
        green=PatternFill('solid',fgColor=BRAND)
        gold=PatternFill('solid',fgColor=GOLD)
        for idx,p in enumerate(plates,1):
            row=6+(idx-1)*24
            ws.merge_cells(start_row=row,start_column=1,end_row=row,end_column=6)
            c=ws.cell(row=row,column=1,value=f"■ {p.get('zone','')} · {p.get('state','')}" + (f"   |   {p.get('tag','')}" if p.get('tag') else ''))
            c.font=Font(name='Arial',size=9,bold=True,color=BRAND); c.fill=PatternFill('solid',fgColor=AMBER)
            ws.merge_cells(start_row=row+1,start_column=1,end_row=row+1,end_column=6)
            ws.cell(row=row+1,column=1,value=p.get('title','')).font=Font(name='Arial',size=10,bold=True,color='1B1B1B')
            ws.merge_cells(start_row=row+2,start_column=1,end_row=row+2,end_column=3)
            ws.cell(row=row+2,column=1,value='B E F O R E').font=Font(name='Arial',size=8,bold=True,color='FFFFFF'); ws.cell(row=row+2,column=1).fill=green
            ws.merge_cells(start_row=row+2,start_column=4,end_row=row+2,end_column=6)
            ws.cell(row=row+2,column=4,value='A F T E R').font=Font(name='Arial',size=8,bold=True,color='FFFFFF'); ws.cell(row=row+2,column=4).fill=green
            for col,key in ((1,'beforePath'),(4,'afterPath')):
                fp=p.get(key)
                if fp and os.path.exists(fp):
                    try: ws.add_image(scaled_image(fp, 390, 260), f'{get_column_letter(col)}{row+3}')
                    except Exception: pass
            ws.row_dimensions[row+3].height=210
        for col in range(1,7): ws.column_dimensions[get_column_letter(col)].width=26
    if field:
        ws=wb.create_sheet('Field Evidence')
        add_title(ws,'PROGRAMME FIELD EVIDENCE — OSGR', label, stream, note)
        for idx,item in enumerate(field):
            row=6+(idx//2)*21
            col=1 if idx%2==0 else 4
            fp=item.get('filePath')
            if fp and os.path.exists(fp):
                try:
                    ws.add_image(scaled_image(fp, 360, 260), f'{get_column_letter(col)}{row}')
                    ws.row_dimensions[row].height=205
                except Exception: pass
            ws.merge_cells(start_row=row+17,start_column=col,end_row=row+17,end_column=col+2)
            ws.cell(row=row+17,column=col,value=item.get('tag','')).font=Font(name='Arial',size=7,bold=True,color=BRAND)
            ws.merge_cells(start_row=row+18,start_column=col,end_row=row+18,end_column=col+2)
            ws.cell(row=row+18,column=col,value=item.get('caption','')).font=Font(name='Arial',size=8,italic=True,color='5E6A62')
        for col in range(1,7): ws.column_dimensions[get_column_letter(col)].width=26
    images=payload.get('images') or []
    if not plates and not field and images:
        ws=wb.create_sheet('Photo Evidence')
        add_title(ws,'PHOTO EVIDENCE / UPLOADED IMAGES', label, stream, note)
        row=8
        for idx,img in enumerate(images,1):
            fp=img.get('filePath')
            if not fp or not os.path.exists(fp): continue
            ws.cell(row=row,column=1,value=f"{idx}. {img.get('title','')}").font=Font(name='Arial',bold=True,color=BRAND)
            cap=f"{img.get('caption','')}" + (f" ({img.get('reportingYear')})" if img.get('reportingYear') else '')
            if cap: ws.cell(row=row+1,column=1,value=cap).font=Font(name='Arial',italic=True,size=9,color='555555')
            try:
                pic=scaled_image(fp,560,320)
                ws.add_image(pic, f'A{row+2}')
                row += int(pic.height/18)+5
            except Exception:
                row += 4
            row += 2
        ws.column_dimensions['A'].width=70

def build_agency(payload):
    d=payload['data']; period=payload['period']; note=payload.get('note') or ''
    label=period['label']; stream=d.get('meta',{}).get('streamLabel','All Work Streams')
    dl=d.get('directLabourSummary',{}); years=dl.get('byYear',[]); zones=dl.get('byZone',[])
    east=d.get('east',{}).get('annual',[]); west=d.get('west',{}).get('annualContracts',[])
    wb=Workbook()
    # Dashboard
    dash=wb.active; dash.title='Dashboard'
    add_title(dash, 'FERMA PERFORMANCE DASHBOARD (AGENCY)', label, stream, note)
    # KPI block
    kpis=[
        ('Direct Labour Projects', dl.get('count',0)),
        ('Approved Amount (NGN)', money(dl.get('approved'))),
        ('Released Amount (NGN)', money(dl.get('released'))),
        ('Completed Projects', dl.get('completed',0)),
        ('Completion Rate', pct(dl.get('completed',0), dl.get('count',0))),
        ('In Progress', dl.get('inProgress',0)),
    ]
    ur = write_unified_block(dash, d, 6)
    kpi_start = ur + 2
    dash.cell(row=kpi_start,column=1,value='Direct Labour KPI').font=Font(name='Times New Roman',bold=True,color=BRAND)
    dash.cell(row=kpi_start+1,column=1,value='KPI'); dash.cell(row=kpi_start+1,column=2,value='Value'); style_header_row(dash,kpi_start+1,2)
    for i,(k,v) in enumerate(kpis,kpi_start+2):
        dash.cell(row=i,column=1,value=k).font=Font(name='Times New Roman',bold=True)
        cell=dash.cell(row=i,column=2,value=v); cell.font=Font(name='Times New Roman')
        if isinstance(v,float) and k.endswith('(NGN)'): cell.number_format='#,##0.00'
        if k=='Completion Rate': cell.number_format='0.0%'
    dash.column_dimensions['A'].width=34; dash.column_dimensions['B'].width=24

    # DL year chart data
    sr=kpi_start+2+len(kpis)+2
    dash.cell(row=sr,column=1,value='Direct Labour by Year (Chart Data)').font=Font(name='Times New Roman',bold=True,color=BRAND)
    headers=['Year','Projects','Approved (NGN)','Released (NGN)','Completed']
    for ci,h in enumerate(headers,1): dash.cell(row=sr+1,column=ci,value=h)
    style_header_row(dash,sr+1,len(headers))
    for i,y in enumerate(years, sr+2):
        vals=[y.get('year'), y.get('count',0), money(y.get('approved')), money(y.get('released')), y.get('completed',0)]
        for ci,v in enumerate(vals,1):
            cell=dash.cell(row=i,column=ci,value=v); cell.font=BODY_FONT; cell.border=BORDER
            if ci in (3,4): cell.number_format='#,##0.00'
    er = sr+1+len(years)
    if years:
        chart1=BarChart(); chart1.type='col'; chart1.style=10; chart1.title='Direct Labour Approved vs Released by Year'
        chart1.y_axis.title='NGN'; chart1.x_axis.title='Year'
        data=Reference(dash,min_col=3,max_col=4,min_row=sr+1,max_row=er)
        cats=Reference(dash,min_col=1,min_row=sr+2,max_row=er)
        chart1.add_data(data,titles_from_data=True); chart1.set_categories(cats); chart1.shape=4
        chart1.width=18; chart1.height=7
        dash.add_chart(chart1, "E6")

        chart2=LineChart(); chart2.style=12; chart2.title='Direct Labour Projects & Completed by Year'
        chart2.y_axis.title='Count'; chart2.x_axis.title='Year'
        data2=Reference(dash,min_col=2,max_col=2,min_row=sr+1,max_row=er)
        data2b=Reference(dash,min_col=5,max_col=5,min_row=sr+1,max_row=er)
        chart2.add_data(data2,titles_from_data=True); chart2.add_data(data2b,titles_from_data=True); chart2.set_categories(cats)
        chart2.width=18; chart2.height=7
        dash.add_chart(chart2, "E22")

    # Zone chart data
    zr = er + 2
    dash.cell(row=zr,column=1,value='Direct Labour by Zone (Chart Data)').font=Font(name='Times New Roman',bold=True,color=BRAND)
    zheaders=['Zone','Projects','Approved (NGN)','Released (NGN)']
    for ci,h in enumerate(zheaders,1): dash.cell(row=zr+1,column=ci,value=h)
    style_header_row(dash,zr+1,len(zheaders))
    for i,z in enumerate(zones, zr+2):
        vals=[z.get('zone'), z.get('count',0), money(z.get('approved')), money(z.get('released'))]
        for ci,v in enumerate(vals,1):
            cell=dash.cell(row=i,column=ci,value=v); cell.font=BODY_FONT; cell.border=BORDER
            if ci in (3,4): cell.number_format='#,##0.00'
    zer = zr+1+len(zones)
    if zones:
        pie=PieChart(); pie.title='Approved Amount by Zone'
        data=Reference(dash,min_col=3,max_col=3,min_row=zr+1,max_row=zer)
        cats=Reference(dash,min_col=1,min_row=zr+2,max_row=zer)
        pie.add_data(data,titles_from_data=True); pie.set_categories(cats)
        pie.dataLabels = DataLabelList(); pie.dataLabels.showPercent=True
        pie.width=12; pie.height=7
        dash.add_chart(pie, f"E{max(38, er+3)}")

    # DL Annual sheet
    ws=wb.create_sheet('DL Annual')
    add_title(ws,'Direct Labour - Annual Performance', label, stream)
    write_table(ws, ['Year','Projects','Approved (NGN)','Released (NGN)','Completed','In Progress','Completion %'],
                [[y.get('year'),y.get('count',0),money(y.get('approved')),money(y.get('released')),y.get('completed',0),y.get('inProgress',0),pct(y.get('completed',0),y.get('count',0))] for y in years],
                start_row=6, widths=[10,12,22,22,12,12,14], num_formats={3:'#,##0.00',4:'#,##0.00'}, pct_cols={7})

    # DL Zone
    ws=wb.create_sheet('DL By Zone')
    add_title(ws,'Direct Labour - By Geopolitical Zone', label, stream)
    write_table(ws, ['Zone','Projects','Approved (NGN)','Released (NGN)'],
                [[z.get('zone'),z.get('count',0),money(z.get('approved')),money(z.get('released'))] for z in zones],
                start_row=6, widths=[22,12,24,24], num_formats={3:'#,##0.00',4:'#,##0.00'})

    # East
    ws=wb.create_sheet('East Ops Annual')
    add_title(ws,'East Operations - Annual KPI (Federal)', label, stream)
    write_table(ws, ['Year','Contracts Awarded','Total Contract Value (NGN)','Amount Certified (NGN)','Maintained Roads (KM)','Potholes Patched (M2)'],
                [[r.get('Year'),r.get('Contracts Awarded',0),money(r.get('Total Contract Value (NGN)')),money(r.get('Amount Certified (NGN)')),money(r.get('Federal Maintained Roads (KM)')),money(r.get('Federal Potholes Patched (M2)'))] for r in east],
                start_row=6, widths=[10,14,24,24,20,20], num_formats={3:'#,##0.00',4:'#,##0.00',5:'#,##0.00',6:'#,##0.00'})

    # West
    ws=wb.create_sheet('West Ops Annual')
    add_title(ws,'West Operations - Annual Contract Summary', label, stream)
    wrows=[]
    for r in west:
        rate = r.get('Completion rate',0)
        try: rate=float(rate)
        except: rate=0
        wrows.append([r.get('Year'),r.get('Contracts awarded',0),r.get('Completed',0),r.get('Not complete',0),rate, money(r.get('Award value (project rows, NGN)')), money(r.get('Certified to date (NGN)')), money(r.get('Federal Roads Maintained (Km)')), money(r.get('Federal Potholes patched (Sqm)'))])
    write_table(ws, ['Year','Contracts Awarded','Completed','Not Complete','Completion Rate','Award Value (NGN)','Certified to Date (NGN)','Federal Roads (KM)','Potholes (M2)'], wrows,
                start_row=6, widths=[10,12,12,12,14,22,22,16,16], num_formats={6:'#,##0.00',7:'#,##0.00',8:'#,##0.00',9:'#,##0.00'}, pct_cols={5})

    # Ops charts sheet
    ops=wb.create_sheet('Ops Charts')
    add_title(ops,'East & West Operations Charts', label, stream)
    # build combined year table
    year_set=[]
    for r in east:
        y=r.get('Year'); 
        if y not in year_set: year_set.append(y)
    for r in west:
        y=r.get('Year')
        if str(y).lower()=='combined': continue
        if y not in year_set: year_set.append(y)
    # keep numeric order where possible
    def ykey(x):
        try: return int(x)
        except: return 9999
    year_set=sorted(year_set, key=ykey)
    hdrs=['Year','East Contract Value (NGN)','East Certified (NGN)','West Award Value (NGN)','West Certified (NGN)']
    for ci,h in enumerate(hdrs,1): ops.cell(row=6,column=ci,value=h)
    style_header_row(ops,6,len(hdrs))
    for i,y in enumerate(year_set,7):
        erow=next((r for r in east if r.get('Year')==y),{})
        wrow=next((r for r in west if r.get('Year')==y),{})
        vals=[y,money(erow.get('Total Contract Value (NGN)')),money(erow.get('Amount Certified (NGN)')),money(wrow.get('Award value (project rows, NGN)')),money(wrow.get('Certified to date (NGN)'))]
        for ci,v in enumerate(vals,1):
            cell=ops.cell(row=i,column=ci,value=v); cell.font=BODY_FONT; cell.border=BORDER
            if ci>1: cell.number_format='#,##0.00'
    oend=6+len(year_set)
    autosize(ops,[10,26,24,26,24])
    if year_set:
        c1=BarChart(); c1.type='col'; c1.style=10; c1.title='East vs West Contract/Award Value by Year'; c1.y_axis.title='NGN'; c1.x_axis.title='Year'
        data=Reference(ops,min_col=2,max_col=2,min_row=6,max_row=oend); data2=Reference(ops,min_col=4,max_col=4,min_row=6,max_row=oend)
        cats=Reference(ops,min_col=1,min_row=7,max_row=oend)
        c1.add_data(data,titles_from_data=True); c1.add_data(data2,titles_from_data=True); c1.set_categories(cats); c1.width=18; c1.height=7
        ops.add_chart(c1,'A{}'.format(oend+2))
        c2=BarChart(); c2.type='col'; c2.style=12; c2.title='East vs West Certified Amount by Year'; c2.y_axis.title='NGN'; c2.x_axis.title='Year'
        d1=Reference(ops,min_col=3,max_col=3,min_row=6,max_row=oend); d2=Reference(ops,min_col=5,max_col=5,min_row=6,max_row=oend)
        c2.add_data(d1,titles_from_data=True); c2.add_data(d2,titles_from_data=True); c2.set_categories(cats); c2.width=18; c2.height=7
        ops.add_chart(c2,'A{}'.format(oend+18))

    # Notes
    ws=wb.create_sheet('Notes')
    add_title(ws,'Data Availability / Notes', label, stream)
    notes=[
        ['Reporting Period', label],
        ['Work Stream', stream],
        ['Availability Note', note or 'All selected period data available in provided inputs.'],
        ['Direct Labour Source', 'Direct Labour register (631 records).'],
        ['East Operations Source', 'East_Operations_KPI_Annual_Summary_2023-2026.xlsx / East Operations KPI & project register (2023-2025 records present).'],
        ['West Operations Source', 'West_Operations_KPI_Consolidated_2023-2025.xlsx & KPI WEST OPS.xlsx (2023-2025 records present).'],
        ['Important', 'Amount certified is execution evidence/proxy and not verified cash expenditure.'],
        ['Period handling', 'Sources are annual aggregates; custom/partial-year selections are reported with explicit availability notes and no month-splitting inference.'],
    ]
    write_table(ws,['Item','Detail'],notes,start_row=6,widths=[28,100])
    add_images_sheet(wb, payload)
    return wb

def build_public(payload):
    d=payload['data']; period=payload['period']; note=payload.get('note') or ''
    label=period['label']; stream=d.get('meta',{}).get('streamLabel','All Work Streams')
    dl=d.get('directLabourSummary',{}); years=dl.get('byYear',[]); zones=dl.get('byZone',[])
    east=d.get('east',{}).get('annual',[]); west=d.get('west',{}).get('annualContracts',[])
    west_combined = next((r for r in west if str(r.get('Year')).lower()=='combined'), {})
    wb=Workbook()
    ws=wb.active; ws.title='Public Summary'
    add_title(ws,'FERMA ACHIEVEMENTS (PUBLIC SUMMARY)', label, stream, note)
    rows=[
        ['Reporting Period', label],
        ['Direct Labour Projects', dl.get('count',0)],
        ['Projects Completed', dl.get('completed',0)],
        ['Completion Rate', pct(dl.get('completed',0), dl.get('count',0))],
        ['Approved Amount (NGN)', money(dl.get('approved'))],
        ['Funds Released (NGN)', money(dl.get('released'))],
        ['East Operations Contracts', sum(int(r.get('Contracts Awarded') or 0) for r in east)],
        ['West Operations Contracts', west_combined.get('Contracts awarded',0)],
        ['West Completion Rate', float(west_combined.get('Completion rate') or 0)],
    ]
    ws['A6']='Key Result'; ws['B6']='Value'; style_header_row(ws,6,2)
    for i,(k,v) in enumerate(rows,7):
        ws.cell(row=i,column=1,value=k).font=Font(name='Times New Roman',bold=True)
        c=ws.cell(row=i,column=2,value=v); c.font=Font(name='Times New Roman',size=11)
        if 'Rate' in k: c.number_format='0.0%'
        elif isinstance(v,float): c.number_format='#,##0.00'
    ws.column_dimensions['A'].width=38; ws.column_dimensions['B'].width=28

    ur = write_unified_block(ws, d, 20)
    # small chart by year
    sr=ur+2
    ws.cell(row=sr,column=1,value='Direct Labour by Year').font=Font(name='Times New Roman',bold=True,color=BRAND)
    for ci,h in enumerate(['Year','Projects','Completed'],1): ws.cell(row=sr+1,column=ci,value=h)
    style_header_row(ws,sr+1,3)
    for i,y in enumerate(years,sr+2):
        for ci,v in enumerate([y.get('year'),y.get('count',0),y.get('completed',0)],1):
            cell=ws.cell(row=i,column=ci,value=v); cell.font=BODY_FONT; cell.border=BORDER
    er=sr+1+len(years)
    if years:
        chart=BarChart(); chart.type='col'; chart.style=10; chart.title='Direct Labour Projects by Year'
        data=Reference(ws,min_col=2,max_col=3,min_row=sr+1,max_row=er)
        cats=Reference(ws,min_col=1,min_row=sr+2,max_row=er)
        chart.add_data(data,titles_from_data=True); chart.set_categories(cats); chart.width=15; chart.height=7
        ws.add_chart(chart,'D18')

    # zones sheet
    zs=wb.create_sheet('DL By Zone')
    add_title(zs,'Direct Labour by Geopolitical Zone (Public)', label, stream)
    write_table(zs,['Zone','Projects','Approved Amount (NGN)'], [[z.get('zone'),z.get('count',0),money(z.get('approved'))] for z in zones], start_row=6, widths=[24,12,24], num_formats={3:'#,##0.00'})
    # notes
    ns=wb.create_sheet('Notes')
    add_title(ns,'Notes', label, stream)
    add_images_sheet(wb, payload)
    write_table(ns,['Item','Detail'], [['Reporting Period',label],['Work Stream',stream],['Note','Minimal public summary. Detailed agency report available separately.'],['Availability',note or 'Selected period covered by available inputs.']], start_row=6, widths=[24,100])
    return wb

def main():
    inp=sys.argv[1]; out=sys.argv[2]; fmt=sys.argv[3] if len(sys.argv)>3 else 'agency'
    payload=json.load(open(inp,'r',encoding='utf-8'))
    wb = build_public(payload) if fmt=='public' else build_agency(payload)
    wb.save(out)
    print(out)

if __name__=='__main__':
    main()
