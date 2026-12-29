"""
Xuất Báo cáo So sánh Google Apps Script và Phần mềm Chuyên dụng
ra tệp Microsoft Word (.docx) chuẩn báo cáo hành chính Việt Nam — Times New Roman 13pt.
Biên soạn: Nguyễn Huỳnh Kỹ Thuật.
"""
import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LOGO_PATH = os.path.join(ROOT, "src", "frontend", "images", "logo.png")
OUT_DOCX = os.path.join(ROOT, "docs", "BaoCao_SoSanh_AppsScript_vs_PhanMemChuyenDung_iLingGO.docx")

C_BRAND_DARK = RGBColor(0x0D, 0x4F, 0x43)
C_BRAND = RGBColor(0x0F, 0x76, 0x6E)
C_BLUE_DARK = RGBColor(0x1E, 0x3A, 0x8A)
C_AMBER = RGBColor(0x92, 0x40, 0x0E)
C_RED = RGBColor(0xB9, 0x1C, 0x1C)
C_TEXT = RGBColor(0x11, 0x18, 0x27)
C_MUTED = RGBColor(0x4B, 0x55, 0x63)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT_NAME = "Times New Roman"


def set_run_font(run, size=13, bold=False, italic=False, color=C_TEXT):
    run.font.name = FONT_NAME
    run.font.size = Pt(size)
    run.bold = bold
    run.italic = italic
    if color is not None:
        run.font.color.rgb = color
    rPr = run._r.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(attr), FONT_NAME)


def set_cell_shading(cell, fill_hex):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=95, bottom=95, left=140, right=140):
    tcPr = cell._tc.get_or_add_tcPr()
    tcMar = OxmlElement("w:tcMar")
    for side, val in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tcMar.append(node)
    tcPr.append(tcMar)


def set_cell_borders(cell, top=None, bottom=None, left=None, right=None):
    tcPr = cell._tc.get_or_add_tcPr()
    tcBorders = OxmlElement("w:tcBorders")
    for side, spec in [("top", top), ("bottom", bottom), ("left", left), ("right", right)]:
        if spec is None:
            continue
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:val"), spec.get("val", "single"))
        el.set(qn("w:sz"), str(spec.get("sz", 4)))
        el.set(qn("w:space"), "0")
        el.set(qn("w:color"), spec.get("color", "CBD5E1"))
        tcBorders.append(el)
    tcPr.append(tcBorders)


def set_table_borders(table, outer_color="0F766E", inner_color="CBD5E1", outer_sz=8, inner_sz=4):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{outer_sz}" w:space="0" w:color="{outer_color}"/>'
        f'  <w:bottom w:val="single" w:sz="{outer_sz}" w:space="0" w:color="{outer_color}"/>'
        f'  <w:left w:val="single" w:sz="{outer_sz}" w:space="0" w:color="{outer_color}"/>'
        f'  <w:right w:val="single" w:sz="{outer_sz}" w:space="0" w:color="{outer_color}"/>'
        f'  <w:insideH w:val="single" w:sz="{inner_sz}" w:space="0" w:color="{inner_color}"/>'
        f'  <w:insideV w:val="single" w:sz="{inner_sz}" w:space="0" w:color="{inner_color}"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def prevent_row_split(row):
    row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    row._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))


def add_p_bottom_border(paragraph, color="0F766E", sz=10):
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color}"/>'
        f'</w:pBdr>'
    )
    paragraph._p.get_or_add_pPr().append(pBdr)


def add_field(run, field_name):
    fld1 = OxmlElement("w:fldChar")
    fld1.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = field_name
    fld2 = OxmlElement("w:fldChar")
    fld2.set(qn("w:fldCharType"), "separate")
    fld3 = OxmlElement("w:fldChar")
    fld3.set(qn("w:fldCharType"), "end")
    run._r.extend([fld1, instr, fld2, fld3])


def add_runs(p, parts, size=13):
    if isinstance(parts, str):
        r = p.add_run(parts)
        set_run_font(r, size=size)
    else:
        for item in parts:
            txt = item[0]
            b = item[1] if len(item) > 1 else False
            it = item[2] if len(item) > 2 else False
            col = item[3] if len(item) > 3 else C_TEXT
            r = p.add_run(txt)
            set_run_font(r, size=size, bold=b, italic=it, color=col)


def add_h1(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(11)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size=14, bold=True, color=C_BRAND_DARK)
    add_p_bottom_border(p, color="0F766E", sz=8)
    return p


def add_bullet(doc, parts, bullet_char="•"):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.left_indent = Cm(0.65)
    p.paragraph_format.first_line_indent = Cm(-0.4)
    p.paragraph_format.space_before = Pt(1)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.line_spacing = 1.18
    rb = p.add_run(bullet_char + " ")
    set_run_font(rb, size=13, bold=True, color=C_BRAND)
    add_runs(p, parts, size=13)
    return p


def build_report():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(29.7)
    sec.left_margin = Cm(3.0)
    sec.right_margin = Cm(2.0)
    sec.top_margin = Cm(2.0)
    sec.bottom_margin = Cm(2.0)
    sec.header_distance = Cm(1.0)
    sec.footer_distance = Cm(1.0)
    sec.different_first_page_header_footer = True

    # Style mặc định Times New Roman 13pt
    normal = doc.styles["Normal"]
    normal.font.name = FONT_NAME
    normal.font.size = Pt(13)
    normal.font.color.rgb = C_TEXT
    rPr = normal.element.get_or_add_rPr()
    rFonts = rPr.find(qn("w:rFonts"))
    if rFonts is None:
        rFonts = OxmlElement("w:rFonts")
        rPr.insert(0, rFonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rFonts.set(qn(attr), FONT_NAME)
    normal.paragraph_format.line_spacing = 1.18
    normal.paragraph_format.space_after = Pt(4)

    # Header từ trang 2
    hp = sec.header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hp.paragraph_format.space_after = Pt(2)
    hr = hp.add_run("Báo cáo so sánh Google Apps Script & Phần mềm Chuyên dụng  |  iLINGO Trà Cú")
    set_run_font(hr, size=10.5, italic=True, color=C_MUTED)
    add_p_bottom_border(hp, color="CBD5E1", sz=6)

    # Footer từ trang 2
    ftbl = sec.footer.add_table(rows=1, cols=2, width=Cm(16.0))
    ftbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c0, c1 = ftbl.rows[0].cells
    c0.width = Cm(11.5)
    c1.width = Cm(4.5)
    for c in (c0, c1):
        set_cell_margins(c, top=40, bottom=0, left=0, right=0)
        set_cell_borders(c, top={"val": "single", "sz": 6, "color": "CBD5E1"})
    p0 = c0.paragraphs[0]
    p0.paragraph_format.space_after = Pt(0)
    set_run_font(p0.add_run("Biên soạn: Nguyễn Huỳnh Kỹ Thuật — Trung tâm Ngoại ngữ iLINGO"), size=10.5, italic=True, color=C_MUTED)
    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_after = Pt(0)
    set_run_font(p1.add_run("Trang "), size=10.5, color=C_MUTED)
    r_pg = p1.add_run()
    set_run_font(r_pg, size=10.5, bold=True, color=C_BRAND_DARK)
    add_field(r_pg, "PAGE")
    set_run_font(p1.add_run(" / "), size=10.5, color=C_MUTED)
    r_tot = p1.add_run()
    set_run_font(r_tot, size=10.5, color=C_MUTED)
    add_field(r_tot, "NUMPAGES")

    # =========================================================================
    # ĐẦU TRANG BÁO CÁO CHUYÊN NGHIỆP (LOGO + QUỐC HIỆU / ĐƠN VỊ)
    # =========================================================================
    head_tbl = doc.add_table(rows=1, cols=2)
    head_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    hc0, hc1 = head_tbl.rows[0].cells
    hc0.width = Cm(3.2)
    hc1.width = Cm(12.8)
    prevent_row_split(head_tbl.rows[0])
    set_cell_margins(hc0, top=40, bottom=80, left=20, right=80)
    set_cell_margins(hc1, top=40, bottom=80, left=80, right=20)
    set_cell_borders(hc0, bottom={"val": "double", "sz": 8, "color": "0F766E"})
    set_cell_borders(hc1, bottom={"val": "double", "sz": 8, "color": "0F766E"})
    hc0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
    hc1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER

    if os.path.exists(LOGO_PATH):
        plg = hc0.paragraphs[0]
        plg.alignment = WD_ALIGN_PARAGRAPH.CENTER
        plg.paragraph_format.space_after = Pt(0)
        plg.add_run().add_picture(LOGO_PATH, width=Cm(2.5))

    porg = hc1.paragraphs[0]
    porg.alignment = WD_ALIGN_PARAGRAPH.LEFT
    porg.paragraph_format.space_after = Pt(2)
    set_run_font(porg.add_run("TRUNG TÂM NGOẠI NGỮ iLINGO — CƠ SỞ TRÀ CÚ\n"), size=13.5, bold=True, color=C_BRAND_DARK)
    set_run_font(porg.add_run("For A Better Future  •  Báo cáo phân tích giải pháp công nghệ"), size=12, italic=True, color=C_BRAND)

    # Tiêu đề báo cáo
    pt = doc.add_paragraph()
    pt.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pt.paragraph_format.space_before = Pt(14)
    pt.paragraph_format.space_after = Pt(4)
    set_run_font(pt.add_run("BÁO CÁO PHÂN BIỆT VÀ ĐÁNH GIÁ"), size=16, bold=True, color=C_BRAND_DARK)

    pt2 = doc.add_paragraph()
    pt2.alignment = WD_ALIGN_PARAGRAPH.CENTER
    pt2.paragraph_format.space_before = Pt(0)
    pt2.paragraph_format.space_after = Pt(10)
    set_run_font(pt2.add_run("GIỮA GOOGLE APPS SCRIPT VÀ PHẦN MỀM CHUYÊN DỤNG"), size=14.5, bold=True, color=C_TEXT)

    # Dòng thông tin biên soạn
    meta_tbl = doc.add_table(rows=1, cols=2)
    meta_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    mc0, mc1 = meta_tbl.rows[0].cells
    mc0.width = Cm(8.5)
    mc1.width = Cm(7.5)
    prevent_row_split(meta_tbl.rows[0])
    for mc in (mc0, mc1):
        set_cell_shading(mc, "ECFDF5")
        set_cell_margins(mc, top=75, bottom=75, left=130, right=130)
        set_cell_borders(
            mc,
            top={"val": "single", "sz": 4, "color": "A7F3D0"},
            bottom={"val": "single", "sz": 4, "color": "A7F3D0"},
            left={"val": "single", "sz": 4, "color": "A7F3D0"},
            right={"val": "single", "sz": 4, "color": "A7F3D0"},
        )
    pm0 = mc0.paragraphs[0]
    pm0.paragraph_format.space_after = Pt(0)
    add_runs(pm0, [("Biên soạn: ", True, False, C_BRAND_DARK), ("Nguyễn Huỳnh Kỹ Thuật", True, False, C_TEXT)], size=12.5)
    pm1 = mc1.paragraphs[0]
    pm1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    pm1.paragraph_format.space_after = Pt(0)
    add_runs(pm1, [("Ngày lập: ", True, False, C_BRAND_DARK), ("28/12/2026", False, False, C_TEXT)], size=12.5)

    # =========================================================================
    # 1. KHÁI NIỆM NGẮN GỌN
    # =========================================================================
    add_h1(doc, "1. Khái niệm ngắn gọn")

    add_bullet(doc, [
        ("Ứng dụng Google Apps Script ", True, False, C_BRAND_DARK),
        ("(mô hình đang vận hành tại trung tâm): Là phần mềm web chạy trực tiếp trên nền tảng Google Workspace, sử dụng ", False),
        ("Google Sheets", True),
        (" làm cơ sở dữ liệu và máy chủ miễn phí của Google để xử lý các nghiệp vụ quản lý lớp, điểm danh, phân công dạy thế và chấm công.", False),
    ])
    add_bullet(doc, [
        ("Phần mềm chuyên dụng ", True, False, C_BLUE_DARK),
        ("(Web App / App độc lập hoặc phần mềm thuê bao SaaS): Là hệ thống được lập trình riêng với máy chủ độc lập (VPS/Cloud) và cơ sở dữ liệu chuyên biệt (SQL/PostgreSQL…), hoặc phần mềm quản lý giáo dục đóng gói trả phí định kỳ theo tháng/năm.", False),
    ])

    # =========================================================================
    # 2. BẢNG SO SÁNH NHANH
    # =========================================================================
    add_h1(doc, "2. Bảng so sánh theo các tiêu chí quản trị")

    comp_rows = [
        (
            "Chi phí duy trì",
            [("0 đồng ", True, False, C_BRAND_DARK), ("tiền máy chủ, hosting, tên miền (sử dụng hạ tầng miễn phí của Google).", False)],
            "Tốn phí thuê máy chủ, bảo trì định kỳ hoặc phí bản quyền hằng tháng/năm theo số học viên.",
        ),
        (
            "Thời gian triển khai & tùy biến",
            [("Rất nhanh ", True, False, C_BRAND_DARK), ("(tính bằng ngày/tuần), chỉnh sửa linh hoạt 100% sát quy trình thực tế của trung tâm.", False)],
            "Triển khai lâu hơn (nhiều tháng nếu tự viết) hoặc cứng nhắc theo khung có sẵn nếu mua gói ngoài.",
        ),
        (
            "Tốc độ & khả năng chịu tải",
            "Mượt với quy mô vừa & nhỏ (dưới ~50 người dùng đồng thời, vài nghìn học viên); có độ trễ nhẹ 1–2 giây khi lưu.",
            [("Rất nhanh", True, False, C_BLUE_DARK), (", xử lý ổn định hàng trăm đến hàng nghìn người truy cập cùng lúc và dữ liệu nhiều năm.", False)],
        ),
        (
            "Quản lý & sở hữu dữ liệu",
            "Dữ liệu lưu ngay trên Google Sheets của trung tâm, minh bạch, dễ đối soát và xuất Excel bất cứ lúc nào.",
            "Dữ liệu lưu trong cơ sở dữ liệu riêng, phân quyền sâu nhưng cần kỹ thuật viên hỗ trợ khi truy xuất nâng cao.",
        ),
        (
            "Tính năng mở rộng",
            "Tốt cho vận hành nội bộ (điểm danh, lịch dạy, dạy thế, chấm công). Khó làm app điện thoại riêng (iOS/Android) hay thu học phí tự động.",
            "Hỗ trợ đầy đủ app mobile riêng cho phụ huynh/GV, gửi thông báo Zalo/SMS tự động, thu học phí online, quản trị đa chi nhánh.",
        ),
        (
            "Giới hạn & rủi ro",
            "Phụ thuộc hạn mức (quota) của Google và giới hạn hiệu năng Google Sheets khi dữ liệu phình quá lớn.",
            "Ít bị giới hạn kỹ thuật nhưng phụ thuộc ngân sách vận hành và đội ngũ kỹ thuật bảo trì dài hạn.",
        ),
    ]

    tbl = doc.add_table(rows=1 + len(comp_rows), cols=3)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, outer_color="0F766E", inner_color="CBD5E1", outer_sz=8, inner_sz=4)
    col_w = [3.4, 6.3, 6.3]
    hdrs = ["Tiêu chí", "Google Apps Script", "Phần mềm chuyên dụng"]
    repeat_header_row(tbl.rows[0])
    prevent_row_split(tbl.rows[0])
    for i, htxt in enumerate(hdrs):
        c = tbl.rows[0].cells[i]
        c.width = Cm(col_w[i])
        c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(c, "0F5E4E" if i != 2 else "1E3A8A")
        set_cell_margins(c, top=100, bottom=100, left=100, right=100)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        set_run_font(p.add_run(htxt), size=12.5, bold=True, color=C_WHITE)

    for r_idx, (k, v1, v2) in enumerate(comp_rows):
        row = tbl.rows[r_idx + 1]
        prevent_row_split(row)
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate((k, v1, v2)):
            c = row.cells[c_idx]
            c.width = Cm(col_w[c_idx])
            c.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            set_cell_shading(c, bg)
            set_cell_margins(c, top=80, bottom=80, left=100, right=100)
            p = c.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            if c_idx == 0:
                set_run_font(p.add_run(val), size=12.5, bold=True, color=C_BRAND_DARK)
            else:
                add_runs(p, val, size=12.5)

    # =========================================================================
    # 3. TỔNG HỢP ƯU ĐIỂM VÀ NHƯỢC ĐIỂM
    # =========================================================================
    add_h1(doc, "3. Tổng hợp Ưu điểm và Nhược điểm")

    pc_tbl = doc.add_table(rows=3, cols=2)
    pc_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(pc_tbl, outer_color="0F766E", inner_color="CBD5E1", outer_sz=8, inner_sz=4)

    # Hàng tiêu đề 2 nền tảng
    repeat_header_row(pc_tbl.rows[0])
    prevent_row_split(pc_tbl.rows[0])
    for idx, (title, bg_hex) in enumerate([("A. GOOGLE APPS SCRIPT", "0F5E4E"), ("B. PHẦN MỀM CHUYÊN DỤNG", "1E3A8A")]):
        c = pc_tbl.rows[0].cells[idx]
        c.width = Cm(8.0)
        set_cell_shading(c, bg_hex)
        set_cell_margins(c, top=95, bottom=95, left=120, right=120)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(0)
        set_run_font(p.add_run(title), size=12.5, bold=True, color=C_WHITE)

    # Hàng 1: Ưu điểm
    prevent_row_split(pc_tbl.rows[1])
    pros_data = [
        (
            "ƯU ĐIỂM:",
            [
                "Tiết kiệm tối đa chi phí: không tốn phí server, không tốn phí bản quyền hằng năm.",
                "Tùy biến 100% theo quy trình riêng (lớp 2 GV, dạy thế hậu kiểm, chèn buổi bù giữa tuần…) và cập nhật rất nhanh.",
                "Dữ liệu lưu ngay trên Google Drive của trung tâm, minh bạch và dễ sao lưu/xuất Excel.",
            ],
        ),
        (
            "ƯU ĐIỂM:",
            [
                "Hiệu năng mạnh, ổn định dài hạn khi mở rộng nhiều cơ sở và hàng nghìn học viên.",
                "Hỗ trợ app điện thoại riêng (iOS/Android), gửi thông báo tự động cho phụ huynh, quản lý học phí – công nợ đồng bộ.",
                "Bảo mật, phân quyền hệ thống sâu và tự động sao lưu chuyên nghiệp.",
            ],
        ),
    ]
    for idx, (lbl, items) in enumerate(pros_data):
        c = pc_tbl.rows[1].cells[idx]
        c.width = Cm(8.0)
        set_cell_shading(c, "F0FDF4")
        set_cell_margins(c, top=85, bottom=85, left=120, right=120)
        p0 = c.paragraphs[0]
        p0.paragraph_format.space_after = Pt(3)
        set_run_font(p0.add_run(lbl), size=12.5, bold=True, color=C_BRAND_DARK)
        for item in items:
            pi = c.add_paragraph()
            pi.paragraph_format.left_indent = Cm(0.35)
            pi.paragraph_format.first_line_indent = Cm(-0.35)
            pi.paragraph_format.space_after = Pt(2)
            pi.paragraph_format.line_spacing = 1.15
            set_run_font(pi.add_run("+ "), size=12.5, bold=True, color=C_BRAND)
            set_run_font(pi.add_run(item), size=12.5)

    # Hàng 2: Nhược điểm
    prevent_row_split(pc_tbl.rows[2])
    cons_data = [
        (
            "NHƯỢC ĐIỂM:",
            [
                "Tốc độ tải/lưu chậm hơn phần mềm chuyên dụng khi dữ liệu quá lớn hoặc nhiều người lưu cùng 1 giây.",
                "Chịu giới hạn kỹ thuật của Google (thời gian chạy lệnh, hạn mức lượt gọi/ngày).",
                "Không phát hành được app gốc trên App Store / CH Play.",
            ],
        ),
        (
            "NHƯỢC ĐIỂM:",
            [
                "Chi phí đầu tư ban đầu và phí duy trì hằng tháng/năm cao (máy chủ, bảo trì hoặc phí bản quyền).",
                "Phần mềm mua sẵn thường khó sửa theo quy trình đặc thù của trung tâm.",
                "Nếu tự phát triển riêng đòi hỏi thời gian dài và nhân sự kỹ thuật cố định.",
            ],
        ),
    ]
    for idx, (lbl, items) in enumerate(cons_data):
        c = pc_tbl.rows[2].cells[idx]
        c.width = Cm(8.0)
        set_cell_shading(c, "FFFBEB")
        set_cell_margins(c, top=85, bottom=85, left=120, right=120)
        p0 = c.paragraphs[0]
        p0.paragraph_format.space_after = Pt(3)
        set_run_font(p0.add_run(lbl), size=12.5, bold=True, color=C_AMBER)
        for item in items:
            pi = c.add_paragraph()
            pi.paragraph_format.left_indent = Cm(0.35)
            pi.paragraph_format.first_line_indent = Cm(-0.35)
            pi.paragraph_format.space_after = Pt(2)
            pi.paragraph_format.line_spacing = 1.15
            set_run_font(pi.add_run("– "), size=12.5, bold=True, color=C_RED)
            set_run_font(pi.add_run(item), size=12.5)

    # =========================================================================
    # 4. KẾT LUẬN VÀ ĐỀ XUẤT LỘ TRÌNH
    # =========================================================================
    add_h1(doc, "4. Kết luận và Đề xuất lộ trình")

    box = doc.add_table(rows=1, cols=1)
    box.alignment = WD_TABLE_ALIGNMENT.CENTER
    bc = box.rows[0].cells[0]
    bc.width = Cm(16.0)
    prevent_row_split(box.rows[0])
    set_cell_shading(bc, "ECFDF5")
    set_cell_margins(bc, top=105, bottom=105, left=170, right=150)
    set_cell_borders(
        bc,
        top={"val": "single", "sz": 4, "color": "A7F3D0"},
        bottom={"val": "single", "sz": 4, "color": "A7F3D0"},
        right={"val": "single", "sz": 4, "color": "A7F3D0"},
        left={"val": "single", "sz": 24, "color": "0F766E"},
    )
    bp1 = bc.paragraphs[0]
    bp1.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    bp1.paragraph_format.space_after = Pt(5)
    bp1.paragraph_format.line_spacing = 1.18
    add_runs(bp1, [
        ("• Giai đoạn hiện tại (1–2 cơ sở, quy mô vừa): ", True, False, C_BRAND_DARK),
        ("Lựa chọn ", False),
        ("Google Apps Script là phương án kinh tế, linh hoạt và hiệu quả nhất", True, False, C_BRAND_DARK),
        (" — đáp ứng đầy đủ nghiệp vụ điểm danh, lớp 2 giáo viên, dạy thế chấm công và điều chỉnh lịch bù với chi phí hạ tầng 0 đồng, đồng thời giúp trung tâm chuẩn hóa toàn bộ quy trình và dữ liệu.", False),
    ], size=13)

    bp2 = bc.add_paragraph()
    bp2.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    bp2.paragraph_format.space_after = Pt(0)
    bp2.paragraph_format.line_spacing = 1.18
    add_runs(bp2, [
        ("• Giai đoạn mở rộng dài hạn (nhiều cơ sở, dữ liệu lớn, cần app phụ huynh & thu học phí tự động): ", True, False, C_BLUE_DARK),
        ("Khi quy mô vượt ngưỡng tối ưu của Google Sheets, trung tâm có thể ", False),
        ("chuyển đổi nâng cấp lên phần mềm chuyên dụng", True),
        (" một cách thuận lợi và không lãng phí công sức, vì toàn bộ quy trình vận hành và cấu trúc dữ liệu đã được chuẩn hóa sẵn từ giai đoạn Apps Script.", False),
    ], size=13)

    # Khối ký tên cuối báo cáo
    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(8)
    sp.paragraph_format.space_after = Pt(2)

    sign_tbl = doc.add_table(rows=1, cols=2)
    sign_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    sl, sr = sign_tbl.rows[0].cells
    sl.width = Cm(8.0)
    sr.width = Cm(8.0)
    prevent_row_split(sign_tbl.rows[0])
    for c in (sl, sr):
        set_cell_margins(c, top=80, bottom=40, left=40, right=40)

    psl = sl.paragraphs[0]
    psl.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(psl.add_run("XÁC NHẬN CỦA BAN GIÁM ĐỐC\n"), size=13, bold=True, color=C_BRAND_DARK)
    set_run_font(psl.add_run("(Ký và ghi rõ họ tên)"), size=12, italic=True, color=C_MUTED)

    psr = sr.paragraphs[0]
    psr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_run_font(psr.add_run("Trà Cú, ngày 28 tháng 12 năm 2026\n"), size=12, italic=True, color=C_MUTED)
    set_run_font(psr.add_run("NGƯỜI BIÊN SOẠN\n\n\n\n"), size=13, bold=True, color=C_BRAND_DARK)
    set_run_font(psr.add_run("Nguyễn Huỳnh Kỹ Thuật"), size=13, bold=True, color=C_TEXT)

    doc.save(OUT_DOCX)
    print(f"OK -> Saved {OUT_DOCX} ({os.path.getsize(OUT_DOCX):,} bytes)")


if __name__ == "__main__":
    build_report()
