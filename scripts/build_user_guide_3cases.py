"""
Biên soạn Tài liệu Hướng dẫn Nghiệp vụ xử lý 3 tình huống (Lớp 2 GV, Dạy thế & Chấm công,
Báo nghỉ & Học bù cuối khóa / giữa tuần) ra tệp Microsoft Word (.docx)
chuẩn báo cáo hành chính Việt Nam — Font Times New Roman cỡ 13pt, kèm 8 hình ảnh thực tế
có khoanh tròn đỏ từng bước.
"""
import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
IMG_DIR = os.path.join(ROOT, "docs", "images", "guide")
LOGO_PATH = os.path.join(ROOT, "src", "frontend", "images", "logo.png")
OUT_DOCX = os.path.join(ROOT, "docs", "HuongDan_NghiepVu_DiemDanh_iLingGO.docx")

# Bảng màu đồng bộ thương hiệu Trung tâm Ngoại ngữ iLINGO
C_BRAND_DARK = RGBColor(0x0D, 0x4F, 0x43)   # Xanh ngọc đậm tiêu đề
C_BRAND = RGBColor(0x0F, 0x76, 0x6E)        # Xanh ngọc thương hiệu
C_RED = RGBColor(0xB9, 0x1C, 0x1C)          # Đỏ nhấn lưu ý / khoanh tròn
C_AMBER = RGBColor(0x92, 0x40, 0x0E)        # Cam đậm
C_TEXT = RGBColor(0x11, 0x18, 0x27)         # Chữ chính đậm rõ
C_MUTED = RGBColor(0x4B, 0x55, 0x63)        # Chú thích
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


def set_cell_margins(cell, top=100, bottom=100, left=150, right=150):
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
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def add_p_bottom_border(paragraph, color="0F766E", sz=12):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color}"/>'
        f'</w:pBdr>'
    )
    pPr.append(pBdr)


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


def set_page_border_first_page_only(doc):
    """Đóng khung trang bìa trang trọng chuẩn báo cáo."""
    sec = doc.sections[0]
    pgBorders = parse_xml(
        f'<w:pgBorders {nsdecls("w")} w:offsetFrom="page" w:display="firstPage">'
        f'  <w:top w:val="double" w:sz="12" w:space="20" w:color="0F766E"/>'
        f'  <w:bottom w:val="double" w:sz="12" w:space="20" w:color="0F766E"/>'
        f'  <w:left w:val="double" w:sz="12" w:space="20" w:color="0F766E"/>'
        f'  <w:right w:val="double" w:sz="12" w:space="20" w:color="0F766E"/>'
        f'</w:pgBorders>'
    )
    sec._sectPr.append(pgBorders)


def configure_doc():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21.0)
    sec.page_height = Cm(29.7)
    # Lề chuẩn báo cáo Việt Nam (Nghị định 30): Trái 3cm, Phải/Trên/Dưới 2cm
    sec.left_margin = Cm(3.0)
    sec.right_margin = Cm(2.0)
    sec.top_margin = Cm(2.0)
    sec.bottom_margin = Cm(2.0)
    sec.header_distance = Cm(1.0)
    sec.footer_distance = Cm(1.0)
    sec.different_first_page_header_footer = True

    set_page_border_first_page_only(doc)

    # Style Normal mặc định: Times New Roman 13pt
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
    normal.paragraph_format.line_spacing = 1.2
    normal.paragraph_format.space_after = Pt(4)

    # Header từ trang 2
    hdr = sec.header
    hp = hdr.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hp.paragraph_format.space_after = Pt(2)
    hrun = hp.add_run("Trung tâm Ngoại ngữ iLINGO  |  Hướng dẫn nghiệp vụ Phần mềm Điểm danh Học viên")
    set_run_font(hrun, size=10.5, italic=True, color=C_MUTED)
    add_p_bottom_border(hp, color="CBD5E1", sz=6)

    # Footer từ trang 2 (2 cột không viền: Trái tên trung tâm, Phải Trang X/Y)
    ftr = sec.footer
    ftbl = ftr.add_table(rows=1, cols=2, width=Cm(16.0))
    ftbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c0, c1 = ftbl.rows[0].cells
    c0.width = Cm(11.5)
    c1.width = Cm(4.5)
    for c in (c0, c1):
        set_cell_margins(c, top=40, bottom=0, left=0, right=0)
        set_cell_borders(c, top={"val": "single", "sz": 6, "color": "CBD5E1"})
    p0 = c0.paragraphs[0]
    p0.paragraph_format.space_after = Pt(0)
    r0 = p0.add_run("Tài liệu hướng dẫn lưu hành nội bộ — iLINGO Trà Cú")
    set_run_font(r0, size=10.5, italic=True, color=C_MUTED)

    p1 = c1.paragraphs[0]
    p1.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p1.paragraph_format.space_after = Pt(0)
    r_pre = p1.add_run("Trang ")
    set_run_font(r_pre, size=10.5, color=C_MUTED)
    r_pg = p1.add_run()
    set_run_font(r_pg, size=10.5, bold=True, color=C_BRAND_DARK)
    add_field(r_pg, "PAGE")
    r_sep = p1.add_run(" / ")
    set_run_font(r_sep, size=10.5, color=C_MUTED)
    r_tot = p1.add_run()
    set_run_font(r_tot, size=10.5, color=C_MUTED)
    add_field(r_tot, "NUMPAGES")

    return doc


def add_body_p(doc, parts, align=WD_ALIGN_PARAGRAPH.JUSTIFY, space_before=0, space_after=5, left_indent=0, keep_with_next=False):
    """parts: chuỗi hoặc list tuple (text, bold, italic, color)."""
    p = doc.add_paragraph()
    p.alignment = align
    p.paragraph_format.space_before = Pt(space_before)
    p.paragraph_format.space_after = Pt(space_after)
    p.paragraph_format.line_spacing = 1.2
    if left_indent:
        p.paragraph_format.left_indent = Cm(left_indent)
    if keep_with_next:
        p.paragraph_format.keep_with_next = True

    if isinstance(parts, str):
        r = p.add_run(parts)
        set_run_font(r, size=13)
    else:
        for item in parts:
            txt = item[0]
            b = item[1] if len(item) > 1 else False
            it = item[2] if len(item) > 2 else False
            col = item[3] if len(item) > 3 else C_TEXT
            r = p.add_run(txt)
            set_run_font(r, size=13, bold=b, italic=it, color=col)
    return p


def add_section_h1(doc, text, page_break_before=False):
    if page_break_before:
        doc.add_page_break()
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(12 if not page_break_before else 2)
    p.paragraph_format.space_after = Pt(8)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size=14.5, bold=True, color=C_BRAND_DARK)
    add_p_bottom_border(p, color="0F766E", sz=10)
    return p


def add_section_h2(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(5)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    set_run_font(r, size=13.5, bold=True, color=C_BRAND)
    return p


def add_callout_box(doc, title, lines, fill_hex="ECFDF5", border_hex="0F766E", title_color=C_BRAND_DARK):
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.rows[0].cells[0]
    cell.width = Cm(16.0)
    prevent_row_split(tbl.rows[0])
    set_cell_shading(cell, fill_hex)
    set_cell_margins(cell, top=110, bottom=110, left=180, right=160)
    set_cell_borders(
        cell,
        top={"val": "single", "sz": 4, "color": "D1FAE5" if border_hex == "0F766E" else "FDE68A"},
        bottom={"val": "single", "sz": 4, "color": "D1FAE5" if border_hex == "0F766E" else "FDE68A"},
        right={"val": "single", "sz": 4, "color": "D1FAE5" if border_hex == "0F766E" else "FDE68A"},
        left={"val": "single", "sz": 24, "color": border_hex},
    )
    p0 = cell.paragraphs[0]
    p0.paragraph_format.space_before = Pt(0)
    p0.paragraph_format.space_after = Pt(4)
    p0.paragraph_format.line_spacing = 1.2
    rt = p0.add_run(title)
    set_run_font(rt, size=13, bold=True, color=title_color)

    for idx, line in enumerate(lines):
        pl = cell.add_paragraph()
        pl.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        pl.paragraph_format.space_before = Pt(1)
        pl.paragraph_format.space_after = Pt(2 if idx < len(lines) - 1 else 0)
        pl.paragraph_format.line_spacing = 1.18
        if isinstance(line, str):
            r = pl.add_run(line)
            set_run_font(r, size=13)
        else:
            for item in line:
                txt = item[0]
                b = item[1] if len(item) > 1 else False
                it = item[2] if len(item) > 2 else False
                col = item[3] if len(item) > 3 else C_TEXT
                r = pl.add_run(txt)
                set_run_font(r, size=13, bold=b, italic=it, color=col)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(4)


def add_step_list(doc, steps):
    """steps: list of (step_label, parts_list)."""
    for label, parts in steps:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.left_indent = Cm(0.7)
        p.paragraph_format.first_line_indent = Cm(-0.7)
        p.paragraph_format.space_before = Pt(1)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.2
        rl = p.add_run(label + " ")
        set_run_font(rl, size=13, bold=True, color=C_RED if label.startswith("Bước") else C_BRAND_DARK)
        if isinstance(parts, str):
            r = p.add_run(parts)
            set_run_font(r, size=13)
        else:
            for item in parts:
                txt = item[0]
                b = item[1] if len(item) > 1 else False
                it = item[2] if len(item) > 2 else False
                col = item[3] if len(item) > 3 else C_TEXT
                r = p.add_run(txt)
                set_run_font(r, size=13, bold=b, italic=it, color=col)


def add_figure(doc, filename, caption, width_cm=14.6):
    img_path = os.path.join(IMG_DIR, filename)
    if not os.path.exists(img_path):
        raise FileNotFoundError(f"Thiếu hình minh họa: {img_path}")

    # Đặt hình trong bảng 1 ô có viền mảnh gọn đẹp, chống tách hình khỏi chú thích
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell = tbl.rows[0].cells[0]
    cell.width = Cm(width_cm + 0.4)
    prevent_row_split(tbl.rows[0])
    set_cell_margins(cell, top=60, bottom=60, left=60, right=60)
    set_cell_borders(
        cell,
        top={"val": "single", "sz": 6, "color": "CBD5E1"},
        bottom={"val": "single", "sz": 6, "color": "CBD5E1"},
        left={"val": "single", "sz": 6, "color": "CBD5E1"},
        right={"val": "single", "sz": 6, "color": "CBD5E1"},
    )
    set_cell_shading(cell, "FFFFFF")
    p_img = cell.paragraphs[0]
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(0)
    p_img.paragraph_format.space_after = Pt(0)
    p_img.paragraph_format.keep_with_next = True
    run_img = p_img.add_run()
    run_img.add_picture(img_path, width=Cm(width_cm))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_before = Pt(4)
    p_cap.paragraph_format.space_after = Pt(10)
    p_cap.paragraph_format.line_spacing = 1.15
    rc = p_cap.add_run(caption)
    set_run_font(rc, size=12, italic=True, color=C_MUTED)


def add_styled_table(doc, headers, rows, col_widths_cm):
    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(tbl, outer_color="0F766E", inner_color="CBD5E1", outer_sz=8, inner_sz=4)

    # Dòng tiêu đề
    hdr_row = tbl.rows[0]
    repeat_header_row(hdr_row)
    prevent_row_split(hdr_row)
    for i, htxt in enumerate(headers):
        c = hdr_row.cells[i]
        c.width = Cm(col_widths_cm[i])
        c.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(c, "0F5E4E")
        set_cell_margins(c, top=110, bottom=110, left=110, right=110)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        p.paragraph_format.line_spacing = 1.15
        r = p.add_run(htxt)
        set_run_font(r, size=12.5, bold=True, color=C_WHITE)

    # Các dòng dữ liệu
    for r_idx, rdata in enumerate(rows):
        row = tbl.rows[r_idx + 1]
        prevent_row_split(row)
        bg = "F8FAFC" if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(rdata):
            c = row.cells[c_idx]
            c.width = Cm(col_widths_cm[c_idx])
            c.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            set_cell_shading(c, bg)
            set_cell_margins(c, top=90, bottom=90, left=110, right=110)
            p = c.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.18
            if isinstance(val, str):
                r = p.add_run(val)
                set_run_font(r, size=12.5, bold=(c_idx == 0))
            else:
                for item in val:
                    txt = item[0]
                    b = item[1] if len(item) > 1 else False
                    it = item[2] if len(item) > 2 else False
                    col = item[3] if len(item) > 3 else C_TEXT
                    r = p.add_run(txt)
                    set_run_font(r, size=12.5, bold=b, italic=it, color=col)

    sp = doc.add_paragraph()
    sp.paragraph_format.space_before = Pt(0)
    sp.paragraph_format.space_after = Pt(6)


def build_cover(doc):
    # Quốc hiệu / Đơn vị ban hành (theo chuẩn báo cáo trung tâm)
    p_org = doc.add_paragraph()
    p_org.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_org.paragraph_format.space_before = Pt(14)
    p_org.paragraph_format.space_after = Pt(2)
    r1 = p_org.add_run("TRUNG TÂM NGOẠI NGỮ iLINGO — CƠ SỞ TRÀ CÚ")
    set_run_font(r1, size=14, bold=True, color=C_BRAND_DARK)

    p_sub = doc.add_paragraph()
    p_sub.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_sub.paragraph_format.space_before = Pt(0)
    p_sub.paragraph_format.space_after = Pt(18)
    r2 = p_sub.add_run("For A Better Future")
    set_run_font(r2, size=13, italic=True, color=C_BRAND)

    # Logo thương hiệu chính thức
    if os.path.exists(LOGO_PATH):
        p_logo = doc.add_paragraph()
        p_logo.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p_logo.paragraph_format.space_before = Pt(10)
        p_logo.paragraph_format.space_after = Pt(22)
        p_logo.add_run().add_picture(LOGO_PATH, width=Cm(4.2))

    # Nhãn loại văn bản
    p_kind = doc.add_paragraph()
    p_kind.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_kind.paragraph_format.space_before = Pt(8)
    p_kind.paragraph_format.space_after = Pt(8)
    rk = p_kind.add_run("BÁO CÁO & TÀI LIỆU HƯỚNG DẪN NGHIỆP VỤ")
    set_run_font(rk, size=16, bold=True, color=C_BRAND)

    # Tiêu đề chính
    p_title = doc.add_paragraph()
    p_title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_title.paragraph_format.space_before = Pt(4)
    p_title.paragraph_format.space_after = Pt(10)
    p_title.paragraph_format.line_spacing = 1.25
    rt = p_title.add_run(
        "XỬ LÝ LỚP 2 GIÁO VIÊN, DẠY THẾ CHẤM CÔNG\n"
        "VÀ ĐIỀU CHỈNH BUỔI NGHỈ — HỌC BÙ"
    )
    set_run_font(rt, size=19, bold=True, color=C_BRAND_DARK)

    p_app = doc.add_paragraph()
    p_app.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_app.paragraph_format.space_before = Pt(0)
    p_app.paragraph_format.space_after = Pt(26)
    ra = p_app.add_run("(Áp dụng trực tiếp trên Phần mềm Điểm danh Học viên iLINGO Trà Cú)")
    set_run_font(ra, size=13, italic=True, color=C_MUTED)

    # Hộp thông tin tài liệu trang trọng
    meta_tbl = doc.add_table(rows=5, cols=2)
    meta_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    set_table_borders(meta_tbl, outer_color="0F766E", inner_color="D1FAE5", outer_sz=8, inner_sz=4)
    meta_rows = [
        ("Đơn vị áp dụng:", "Trung tâm Ngoại ngữ iLINGO — Cơ sở Trà Cú"),
        ("Đối tượng sử dụng:", "Ban Giám đốc (BGĐ), Bộ phận Tư vấn / Quản trị viên (Admin), Giáo viên"),
        ("Phạm vi hướng dẫn:", "03 tình huống nghiệp vụ: (1) Lớp 2 GV theo thứ; (2) Dạy thế & Chấm công; (3) Nghỉ đột xuất & Bù cuối khóa / chen giữa tuần"),
        ("Hình thức trình bày:", "Hướng dẫn từng bước kèm ảnh chụp thực tế có khoanh tròn đánh số"),
        ("Phiên bản & Ngày lập:", "Phiên bản 1.2 — Ngày 28 tháng 12 năm 2026"),
    ]
    for idx, (k, v) in enumerate(meta_rows):
        row = meta_tbl.rows[idx]
        prevent_row_split(row)
        c0, c1 = row.cells
        c0.width = Cm(5.0)
        c1.width = Cm(10.6)
        set_cell_shading(c0, "ECFDF5")
        set_cell_shading(c1, "FFFFFF")
        set_cell_margins(c0, top=100, bottom=100, left=140, right=120)
        set_cell_margins(c1, top=100, bottom=100, left=140, right=140)
        p0 = c0.paragraphs[0]
        p0.paragraph_format.space_after = Pt(0)
        r0 = p0.add_run(k)
        set_run_font(r0, size=13, bold=True, color=C_BRAND_DARK)
        p1 = c1.paragraphs[0]
        p1.paragraph_format.space_after = Pt(0)
        p1.paragraph_format.line_spacing = 1.18
        r1 = p1.add_run(v)
        set_run_font(r1, size=13)

    # Dòng chân trang bìa
    p_loc = doc.add_paragraph()
    p_loc.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_loc.paragraph_format.space_before = Pt(58)
    p_loc.paragraph_format.space_after = Pt(0)
    rloc = p_loc.add_run("Trà Cú, tháng 12 năm 2026")
    set_run_font(rloc, size=13, bold=True, italic=True, color=C_BRAND_DARK)


def build_document():
    doc = configure_doc()
    build_cover(doc)

    # =========================================================================
    # PHẦN I. TỔNG QUAN PHÂN QUYỀN — AI LÀ NGƯỜI THỰC HIỆN?
    # =========================================================================
    add_section_h1(doc, "PHẦN I. TỔNG QUAN PHÂN QUYỀN — AI LÀ NGƯỜI THỰC HIỆN?", page_break_before=True)

    add_body_p(doc, [
        ("Tài liệu này hướng dẫn chi tiết cách xử lý ", False),
        ("03 tình huống nghiệp vụ thường gặp nhất ", True, False, C_BRAND_DARK),
        ("tại Trung tâm Ngoại ngữ iLINGO trên Phần mềm Điểm danh Học viên. Để vận hành đồng bộ, tránh sửa nhầm lịch học và đảm bảo tính lương chính xác, hệ thống phân chia rõ trách nhiệm của từng vị trí như bảng dưới đây:", False),
    ])

    add_styled_table(
        doc,
        headers=["Tình huống nghiệp vụ", "Ban Giám đốc (BGĐ)", "Bộ phận Tư vấn / Admin", "Giáo viên (GV)"],
        col_widths_cm=[3.8, 3.0, 4.9, 4.3],
        rows=[
            [
                "1. Lớp có 2 GV dạy theo thứ\n(VD: T2 Ms NaVine, CN Ms Sanumi)",
                "Phân công lịch dạy 2 GV cho lớp.",
                [
                    ("Thao tác chính (1 lần): ", True, False, C_BRAND_DARK),
                    ("Tạo 1 lớp duy nhất, bật chế độ Nhiều giáo viên và gán đúng GV cho từng thứ.", False),
                ],
                "Mỗi GV tự đăng nhập điểm danh đúng ngày của mình; ngày của GV kia tự động khóa.",
            ],
            [
                "2. GV khác dạy thế 1 buổi khi GV chính nghỉ",
                "Nắm thông tin nghỉ phép / phê duyệt (nếu cần).",
                [
                    ("Thao tác chính: ", True, False, C_BRAND_DARK),
                    ("Phân công GV dạy thế (duyệt ngay), hoặc bấm Duyệt nếu GV tự nhờ đột xuất.", False),
                ],
                "GV chính báo nghỉ (hoặc bấm Nhờ dạy thế khi gấp). GV dạy thế đăng nhập chấm đúng 1 buổi đó.",
            ],
            [
                "3(1). Nghỉ đột xuất (28/12) → Bù cuối khóa",
                "Nắm thông báo nghỉ lớp.",
                [
                    ("Thao tác duy nhất: ", True, False, C_BRAND_DARK),
                    ("Bấm Báo nghỉ tại 28/12 + chọn Tự động bù cuối khóa.", False),
                ],
                "Chỉ báo nghỉ cho BPTV, không tự sửa lịch. Cuối khóa dạy & điểm danh buổi bù.",
            ],
            [
                "3(2). Nghỉ 28/12 → Bù 1 ngày bất kỳ giữa tuần (VD: T5 31/12)",
                [
                    ("Duyệt lịch bù ", True, False, C_BRAND_DARK),
                    ("vào ngày trong tuần theo đề xuất của GV.", False),
                ],
                [
                    ("Thao tác duy nhất: ", True, False, C_BRAND_DARK),
                    ("Bấm Báo nghỉ tại 28/12 + chọn Chèn buổi bù ngày tự chọn (31/12).", False),
                ],
                "Xin phép BGĐ ngày bù. Đến đúng ngày 31/12 mở lớp điểm danh bình thường.",
            ],
        ],
    )

    add_callout_box(
        doc,
        "Ghi chú về tài khoản Bộ phận Tư vấn (BPTV / Admin):",
        [
            [
                ("Trên phần mềm, mọi thao tác tạo lớp, phân công dạy thế và điều chỉnh lịch nghỉ/bù đều thuộc quyền tài khoản ", False),
                ("Quản trị viên (Admin)", True, False, C_BRAND_DARK),
                (" — do nhân sự Bộ phận Tư vấn (BPTV) hoặc Giáo vụ quản lý. Giáo viên chỉ có quyền điểm danh đúng buổi được giao và gửi yêu cầu nhờ dạy thế khi đột xuất.", False),
            ]
        ],
        fill_hex="ECFDF5",
        border_hex="0F766E",
    )

    # =========================================================================
    # PHẦN II. TÌNH HUỐNG 1 — LỚP HỌC CÓ 2 GIÁO VIÊN DẠY THEO THỨ
    # =========================================================================
    add_section_h1(doc, "PHẦN II. TÌNH HUỐNG 1 — LỚP HỌC CÓ 2 GIÁO VIÊN DẠY THEO THỨ", page_break_before=True)

    add_body_p(doc, [
        ("Bài toán thực tế: ", True, False, C_BRAND_DARK),
        ("Một lớp học có 2 buổi/tuần do 2 giáo viên khác nhau phụ trách — ví dụ lớp ", False),
        ("Starters 05", True),
        (" học Thứ Hai (17:45–19:15, ", False),
        ("Ms NaVine", True),
        (") và Chủ Nhật (08:30–10:00, ", False),
        ("Ms Sanumi", True),
        ("). Hướng giải quyết tối ưu nhất là ", False),
        ("tạo 01 lớp duy nhất ở chế độ Nhiều giáo viên (theo từng thứ)", True, False, C_BRAND_DARK),
        (", tuyệt đối không tách thành 2 lớp rời rạc.", False),
    ])

    add_callout_box(
        doc,
        "Ai là người thực hiện?",
        [
            [("• Bộ phận Tư vấn / Admin: ", True, False, C_BRAND_DARK), ("Cài đặt 1 lần duy nhất lúc tạo lớp hoặc chỉnh sửa lớp.", False)],
            [("• Giáo viên (Ms NaVine & Ms Sanumi): ", True, False, C_BRAND_DARK), ("Không cần cài đặt thêm — chỉ cần đăng nhập tài khoản cá nhân là tự thấy lớp và điểm danh đúng ngày của mình.", False)],
        ],
    )

    add_section_h2(doc, "2.1. Hướng dẫn thiết lập lớp 2 giáo viên (Bộ phận Tư vấn / Admin thực hiện)")

    add_step_list(doc, [
        ("Bước 1:", [("Vào menu ", False), ("Quản lý lớp học", True), (" → bấm ", False), ("Tạo lớp mới", True), (" (hoặc bấm nút ", False), ("Sửa", True), (" trên lớp có sẵn). Tại mục ", False), ("Chế độ giáo viên đứng lớp", True), (", tích chọn ", False), ("Nhiều giáo viên (theo từng thứ)", True, False, C_BRAND_DARK), (" (khoanh tròn số ①).", False)]),
        ("Bước 2:", [("Tại mục ", False), ("Thứ học trong tuần", True), (", tích chọn các thứ học của lớp — ví dụ tích ", False), ("T2", True), (" và ", False), ("CN", True), (" (khoanh tròn số ②).", False)]),
        ("Bước 3:", [("Tại bảng ", False), ("Khung giờ học theo từng thứ", True), (", nhập khung giờ 24h và chọn đúng tên giáo viên cho từng thứ: ", False), ("Thứ 2 → Ms NaVine", True), (", ", False), ("Chủ nhật → Ms Sanumi", True), (" (khoanh tròn số ③). Phần mềm tự tính số giờ dạy (1.5 giờ).", False)]),
        ("Bước 4:", [("Kiểm tra lại Ngày khai giảng, Tổng số buổi rồi bấm ", False), ("Cập nhật lớp / Tạo lớp học", True, False, C_BRAND_DARK), (" (khoanh tròn số ④).", False)]),
    ])

    add_figure(
        doc,
        "fig1_1_tao_lop_2gv.png",
        "Hình 1: BPTV / Admin thiết lập lớp Starters 05 theo chế độ Nhiều giáo viên (Thứ 2: Ms NaVine, Chủ nhật: Ms Sanumi).",
        width_cm=13.4,
    )

    add_section_h2(doc, "2.2. Trải nghiệm khi Giáo viên đăng nhập và điểm danh")

    add_body_p(doc, [
        ("Sau khi BPTV lưu lại, cả ", False),
        ("Ms NaVine", True),
        (" và ", False),
        ("Ms Sanumi", True),
        (" khi đăng nhập tài khoản của mình đều ", False),
        ("tự động thấy đúng lớp Starters 05", True, False, C_BRAND_DARK),
        (" (không cần cấp quyền thủ công thêm; các giáo viên khác không dạy lớp này sẽ không thấy):", False),
    ])

    add_step_list(doc, [
        ("① Thống kê tách riêng từng cô:", [("Ngay đầu bảng điểm danh hiển thị số buổi thực dạy riêng của từng giáo viên (VD: ", False), ("Ms NaVine: 3 buổi • Ms Sanumi: 2 buổi", True), ("), đồng bộ trực tiếp sang Bảng chấm công cuối tháng.", False)]),
        ("② Hiện rõ tên GV từng cột:", [("Dòng ", False), ("GIÁO VIÊN BUỔI", True), (" ghi rõ cột nào của Ms NaVine, cột nào của Ms Sanumi để cả hai dễ theo dõi tiến độ lớp.", False)]),
        ("③ Đúng ngày của ai người đó chấm:", [("Vào ngày Thứ 2 (28/12), hệ thống tự mở sáng cột Buổi 5 cho ", False), ("Ms NaVine", True), (" bấm điểm danh (có nút ", False), ("✓", True), (" đánh dấu có mặt cả lớp).", False)]),
        ("④ Khóa chéo chống chấm nhầm:", [("Các cột Chủ Nhật của ", False), ("Ms Sanumi", True), (" hiển thị biểu tượng ổ khóa trên màn hình của Ms NaVine (chỉ xem tình hình đi học của học viên, không bấm nhầm được). Nếu Thứ 2 Ms NaVine quên điểm danh, cảnh báo đỏ chỉ nhắc đúng Ms NaVine.", False)]),
    ])

    add_figure(
        doc,
        "fig1_2_gv_diem_danh_2gv.png",
        "Hình 2: Màn hình bảng điểm danh lớp Starters 05 khi Ms NaVine đăng nhập vào Thứ 2 (28/12) — tự mở đúng buổi của mình và khóa buổi của Ms Sanumi.",
        width_cm=15.0,
    )

    # =========================================================================
    # PHẦN III. TÌNH HUỐNG 2 — GIÁO VIÊN KHÁC DẠY THẾ & CHẤM CÔNG
    # =========================================================================
    add_section_h1(doc, "PHẦN III. TÌNH HUỐNG 2 — DẠY THẾ 1 BUỔI BẤT KỲ & CHẤM CÔNG", page_break_before=True)

    add_body_p(doc, [
        ("Bài toán thực tế: ", True, False, C_BRAND_DARK),
        ("Khi giáo viên phụ trách chính xin nghỉ 1 buổi (VD: Ms NaVine nghỉ buổi Thứ 2 ngày 28/12 lớp ", False),
        ("Movers 08", True),
        (") và một giáo viên khác (VD: ", False),
        ("Thầy Trần Quốc Bảo", True),
        (") vào dạy thế, hệ thống cho phép chuyển quyền điểm danh duy nhất 1 buổi đó và tự động tính công cho đúng người trực tiếp đứng lớp.", False),
    ])

    add_callout_box(
        doc,
        "Ai là người thực hiện? (2 luồng linh hoạt)",
        [
            [("• Luồng A — Chuẩn nhất (Khuyên dùng): ", True, False, C_BRAND_DARK), ("GV chính báo xin nghỉ → ", False), ("BPTV / Admin phân công GV dạy thế", True), (" (duyệt ngay) → ", False), ("GV dạy thế vào điểm danh.", True)],
            [("• Luồng B — Khi đột xuất gấp: ", True, False, C_AMBER), ("GV chính tự bấm nút ", False), ("Nhờ dạy thế", True), (" → GV dạy thế vào chấm điểm danh trước → ", False), ("BPTV / Admin vào bấm Duyệt", True), (" ở màn hình Giám sát GV để chốt công.", False)],
        ],
    )

    add_section_h2(doc, "3.1. Luồng A — BPTV / Admin phân công dạy thế trước (Khuyên dùng)")

    add_step_list(doc, [
        ("Bước 1:", [("Vào ", False), ("Điểm danh → chọn lớp Movers 08 → bấm trực tiếp vào ô ngày 28/12", True), (" để mở hộp thoại Điều chỉnh lịch buổi học, sau đó chọn tab ", False), ("Dạy thế", True, False, C_BRAND_DARK), (" (khoanh tròn số ①).", False)]),
        ("Bước 2:", [("Chọn loại giáo viên (", False), ("GV trong trung tâm", True), (" nếu có tài khoản, hoặc ", False), ("GV bản ngữ / bên ngoài", True), ("). Chọn tên GV dạy thế (", False), ("Thầy Trần Quốc Bảo", True), (") và chọn Hình thức ", False), ("Dạy thế & tính công cho GV dạy thế", True), (" (khoanh tròn số ②).", False)]),
        ("Bước 3:", [("Nhập ngắn gọn lý do và kiểm tra khung xem trước màu xanh xác nhận cộng 1 buổi DẠY THẾ cho Thầy Bảo, không cộng cho Ms NaVine (khoanh tròn số ③).", False)]),
        ("Bước 4:", [("Bấm ", False), ("Lưu điều chỉnh", True, False, C_BRAND_DARK), (" (khoanh tròn số ④). Phân công do Admin thực hiện được duyệt hiệu lực ngay lập tức.", False)]),
    ])

    add_figure(
        doc,
        "fig2_1_admin_phan_cong_day_the.png",
        "Hình 3: BPTV / Admin phân công Thầy Trần Quốc Bảo dạy thế Buổi 5 (28/12) cho lớp Movers 08.",
        width_cm=13.2,
    )

    add_section_h2(doc, "3.2. Luồng B — Giáo viên chính tự gửi nhờ khi có việc đột xuất")

    add_body_p(doc, "Trong trường hợp sát giờ dạy chưa kịp báo BPTV phân công trước, giáo viên chính có thể tự mở lớp, bấm nút Nhờ dạy thế ở thanh công cụ phía trên và thực hiện 4 bước:")

    add_step_list(doc, [
        ("Bước 1:", [("Chọn buổi học cần nhờ trong danh sách (khoanh tròn số ①).", False)]),
        ("Bước 2:", [("Chọn tên đồng nghiệp được nhờ và chọn hình thức (", False), ("Dạy thế & điểm danh dùm", True), (" hoặc ", False), ("Chỉ nhờ điểm danh hộ", True), (") (khoanh tròn số ②).", False)]),
        ("Bước 3:", [("Nhập rõ lý do gửi nhờ để BPTV / Admin nắm thông tin hậu kiểm (khoanh tròn số ③).", False)]),
        ("Bước 4:", [("Bấm ", False), ("Gửi nhờ dạy thế", True, False, C_BRAND_DARK), (" (khoanh tròn số ④). Sau khi đồng nghiệp chấm xong, ", False), ("BPTV / Admin vào mục Giám sát GV bấm Duyệt", True, False, C_RED), (" để chốt công chính thức.", False)]),
    ])

    add_figure(
        doc,
        "fig2_2_gv_gui_nho_day_the.png",
        "Hình 4: Giáo viên chính (Ms NaVine) chủ động gửi yêu cầu nhờ đồng nghiệp dạy thế trong trường hợp đột xuất.",
        width_cm=12.8,
    )

    add_section_h2(doc, "3.3. Thao tác của Giáo viên dạy thế khi đăng nhập điểm danh")

    add_body_p(doc, [
        ("Khi ", False),
        ("Thầy Trần Quốc Bảo", True),
        (" đăng nhập tài khoản cá nhân, lớp ", False),
        ("Movers 08", True),
        (" tự động hiện lên trên màn hình Điểm danh với cơ chế bảo mật chặt chẽ:", False),
    ])

    add_step_list(doc, [
        ("① Chỉ mở duy nhất 1 cột buổi được giao:", [("Chỉ cột Buổi 5 (28/12) được mở sáng cho Thầy Bảo bấm chấm điểm danh học viên và lưu.", False)]),
        ("② Khóa toàn bộ các buổi khác:", [("Các buổi còn lại của lớp đều bị khóa để tránh sửa nhầm dữ liệu cũ.", False)]),
        ("③ Tự động ẩn SĐT phụ huynh & ghi chú lớp:", [("Cột ", False), ("PHONE", True), (" và ", False), ("NOTE", True), (" tự động để trống để bảo mật thông tin phụ huynh đối với giáo viên dạy thế tạm thời.", False)]),
        ("④ Ghi nhận rõ tên người dạy thế:", [("Dòng GIÁO VIÊN BUỔI hiển thị nhãn vàng ", False), ("Quốc Bảo", True), (" và tự động cộng buổi dạy vào bảng thống kê chấm công.", False)]),
    ])

    add_figure(
        doc,
        "fig2_3_gv_day_the_va_duyet_cong.png",
        "Hình 5: Màn hình điểm danh khi Thầy Trần Quốc Bảo (GV dạy thế) đăng nhập — chỉ mở đúng Buổi 5 và tự động ẩn SĐT phụ huynh.",
        width_cm=15.0,
    )

    add_section_h2(doc, "3.4. Ảnh hưởng đến Bảng chấm công & Tính lương Giáo viên")

    add_styled_table(
        doc,
        headers=["Chế độ chọn trên phần mềm", "Tình huống thực tế", "Ai được cộng công buổi dạy?"],
        col_widths_cm=[4.6, 5.4, 6.0],
        rows=[
            [
                "Dạy thế & điểm danh\n(SUBSTITUTE)",
                "GV chính xin nghỉ; GV dạy thế trực tiếp đứng lớp giảng dạy và điểm danh.",
                [
                    ("Cộng công cho GV dạy thế ", True, False, C_BRAND_DARK),
                    ("(tách riêng cột Buổi dạy thế); ", False),
                    ("KHÔNG cộng cho GV chính.", True, False, C_RED),
                ],
            ],
            [
                "Chỉ điểm danh hộ\n(MARK_ONLY)",
                "GV chính vẫn đứng lớp dạy nhưng quên điện thoại / mất mạng nên nhờ đồng nghiệp bấm hộ.",
                [
                    ("Vẫn cộng công cho GV chính", True, False, C_BRAND_DARK),
                    (" (người bấm hộ không bị cộng nhầm công).", False),
                ],
            ],
            [
                "GV bản ngữ / GV bên ngoài\n(EXTERNAL)",
                "GV bên ngoài không có tài khoản đứng lớp thay hoặc dạy tăng cường.",
                "Không cộng vào công GV nội bộ (trừ khi BPTV tích chọn mục GV chính vẫn đứng trợ giảng buổi này).",
            ],
        ],
    )

    add_callout_box(
        doc,
        "Cơ chế kiểm soát chống lệch công (Chờ duyệt hậu kiểm):",
        [
            "Nếu buổi dạy thế xuất phát từ việc GV chính tự gửi nhờ (Luồng B), buổi đó sau khi chấm sẽ hiển thị ở trạng thái CHỜ DUYỆT và chưa cộng vào tổng công chính thức. Chỉ khi BPTV / Admin kiểm tra đúng thực tế và bấm Duyệt, hệ thống mới cộng công vào bảng lương của GV dạy thế."
        ],
        fill_hex="FFFBEB",
        border_hex="D97706",
        title_color=C_AMBER,
    )

    # =========================================================================
    # PHẦN IV. TÌNH HUỐNG 3 — XỬ LÝ BUỔI NGHỈ ĐỘT XUẤT & HỌC BÙ
    # =========================================================================
    add_section_h1(doc, "PHẦN IV. TÌNH HUỐNG 3 — XỬ LÝ BUỔI NGHỈ ĐỘT XUẤT & HỌC BÙ", page_break_before=True)

    add_body_p(doc, [
        ("Bài toán thực tế: ", True, False, C_BRAND_DARK),
        ("Lớp ", False),
        ("Movers 08", True),
        (" chạy lịch tự động Thứ Hai – Thứ Tư cho đến đủ 24 hoặc 30 buổi. Hôm ", False),
        ("Thứ Hai, 28/12", True),
        (" giáo viên bận đột xuất cho lớp nghỉ nên không điểm danh. Phần mềm hỗ trợ trọn vẹn cả ", False),
        ("02 phương án học bù", True, False, C_BRAND_DARK),
        (": (1) Tự nối thêm 1 buổi bù ở cuối khóa; hoặc (2) Chèn ngay 1 buổi bù vào 1 ngày bất kỳ giữa tuần sau khi được BGĐ duyệt.", False),
    ])

    add_callout_box(
        doc,
        "Ai là người thực hiện?",
        [
            [("• Giáo viên: ", True, False, C_BRAND_DARK), ("Báo nghỉ lớp; nếu muốn bù vào ngày bất kỳ trong tuần thì xin phép BGĐ duyệt ngày bù trước.", False)],
            [("• Ban Giám đốc (BGĐ): ", True, False, C_BRAND_DARK), ("Phê duyệt chủ trương nghỉ / ngày dạy bù giữa tuần.", False)],
            [("• Bộ phận Tư vấn / Admin (Người thao tác duy nhất trên phần mềm): ", True, False, C_RED), ("Thực hiện khóa buổi nghỉ và tạo buổi bù theo 1 trong 2 trường hợp bên dưới.", False)],
        ],
    )

    add_section_h2(doc, "4.1. Trường hợp (1) — Khóa buổi nghỉ 28/12 và tự động bù thêm 1 buổi cuối khóa")

    add_step_list(doc, [
        ("Bước 1:", [("BPTV / Admin mở ", False), ("Điểm danh → chọn lớp → bấm vào ô ngày 28/12", True), (" → chọn tab ", False), ("Báo nghỉ / Khóa buổi", True, False, C_BRAND_DARK), (" (khoanh tròn số ①).", False)]),
        ("Bước 2:", [("Giữ lựa chọn ", False), ("Khóa cột NGHỈ (dấu Admin) + Tùy chọn buổi bù", True), (" và tích phương án ", False), ("Tự động kéo dài thêm 1 buổi bù ở cuối khóa (khuyên dùng)", True, False, C_BRAND_DARK), (" (khoanh tròn số ②).", False)]),
        ("Bước 3:", [("Nhập lý do nghỉ và kiểm tra khung xem trước: phần mềm tự động tính ngày bù kế tiếp sau buổi cuối khóa theo đúng chu kỳ Thứ 2 – Thứ 4, đồng thời tự né các ngày lễ đã khóa (khoanh tròn số ③).", False)]),
        ("Bước 4:", [("Bấm ", False), ("Lưu điều chỉnh", True, False, C_BRAND_DARK), (" (khoanh tròn số ④). Cột 28/12 sẽ hiện chữ ", False), ("NGHỈ", True), (" (tắt hoàn toàn cảnh báo đỏ thiếu điểm danh) và khóa học vẫn đủ đúng 24/30 buổi thực học.", False)]),
    ])

    add_figure(
        doc,
        "fig3_1_bao_nghi_bu_cuoi_khoa.png",
        "Hình 6: BPTV / Admin khóa buổi nghỉ 28/12 và tự động nối thêm 1 buổi bù vào cuối khóa học.",
        width_cm=13.2,
    )

    add_section_h2(doc, "4.2. Trường hợp (2) — Khóa nghỉ 28/12 và chèn ngay 1 buổi bù vào ngày bất kỳ giữa tuần")

    add_body_p(doc, [
        ("Khi giáo viên được ", False),
        ("Ban Giám đốc duyệt dạy bù vào một ngày bất kỳ trong tuần", True, False, C_BRAND_DARK),
        (" (ví dụ nghỉ Thứ 2 ngày ", False),
        ("28/12", True),
        (", dạy bù vào Thứ 5 ngày ", False),
        ("31/12", True),
        (" — nằm chính giữa buổi Thứ 4 ", False),
        ("30/12", True),
        (" và Thứ 2 ", False),
        ("04/01", True),
        ("), BPTV / Admin thực hiện ngay trong cùng hộp thoại Báo nghỉ:", False),
    ])

    add_step_list(doc, [
        ("Bước 1:", [("Tại tab ", False), ("Báo nghỉ / Khóa buổi", True), (" của buổi 28/12, tích chọn phương án ", False), ("Chèn ngay 1 buổi bù vào ngày tự chọn trong tuần (tự xếp đúng vị trí giữa khóa)", True, False, C_BRAND_DARK), (" (khoanh tròn số ①).", False)]),
        ("Bước 2:", [("Chọn ", False), ("Ngày học bù trong tuần", True), (" (VD: ", False), ("31/12/2026", True), ("), nhập khung giờ nếu khác giờ cũ. Mục ", False), ("Giáo viên dạy buổi bù", True), (" tự động giữ đúng giáo viên của buổi bị nghỉ — rất chuẩn kể cả trên lớp có 2 giáo viên (khoanh tròn số ②).", False)]),
        ("Bước 3:", [("Nhập lý do (VD: ", False), ("BGĐ duyệt bù sang Thứ 5 31/12", True), (") và xem trước kết quả xác nhận (khoanh tròn số ③).", False)]),
        ("Bước 4:", [("Bấm ", False), ("Lưu điều chỉnh", True, False, C_BRAND_DARK), (" (khoanh tròn số ④).", False)]),
    ])

    add_figure(
        doc,
        "fig3_2_bao_nghi_bu_giua_tuan.png",
        "Hình 7: BPTV / Admin chọn chèn ngay 1 buổi bù vào Thứ 5 (31/12) ngay trong hộp thoại Báo nghỉ của buổi 28/12.",
        width_cm=13.2,
    )

    add_body_p(doc, [
        ("Kết quả trực quan trên Bảng điểm danh lưới (và khi xuất file Excel): ", True, False, C_BRAND_DARK),
        ("Cột ngày ", False),
        ("28/12", True),
        (" giữ nguyên dấu ", False),
        ("NGHỈ", True, False, C_RED),
        (" để lưu lịch sử đối chiếu (khoanh tròn số ①), buổi ", False),
        ("30/12", True),
        (" giữ nguyên vị trí không bị xáo trộn dữ liệu (khoanh tròn số ②), và cột buổi bù ", False),
        ("31/12 (nhãn Bù)", True, False, C_BRAND_DARK),
        (" được ", False),
        ("tự động chèn vào đúng giữa ngày 30/12 và 04/01", True, False, C_BRAND_DARK),
        (" (khoanh tròn số ③). Đến đúng ngày 31/12, giáo viên vào mở lớp điểm danh và nhận công bình thường.", False),
    ])

    add_figure(
        doc,
        "fig3_3_bang_diem_danh_sau_chen_bu.png",
        "Hình 8: Bảng điểm danh sau khi lưu — cột 28/12 khóa NGHỈ và buổi bù 31/12 (nhãn Bù) tự động nằm đúng giữa 30/12 và 04/01.",
        width_cm=15.0,
    )

    add_callout_box(
        doc,
        "Mẹo lựa chọn thêm (Cách gọn bảng — Đổi ngày trực tiếp):",
        [
            [
                ("Nếu trung tâm muốn bảng điểm danh gọn đúng 24/30 cột mà không cần giữ riêng cột 28/12 ghi chữ NGHỈ, BPTV / Admin có thể bấm vào buổi 28/12 → chọn tab ", False),
                ("Đổi ngày / Học bù", True, False, C_BRAND_DARK),
                (" → sửa thẳng ngày 28/12 sang 31/12 → ", False),
                ("Lưu điều chỉnh", True),
                (". Phần mềm vẫn giữ đúng giáo viên gốc của buổi đó và tự sắp lại cột theo thứ tự ngày tăng dần.", False),
            ]
        ],
        fill_hex="ECFDF5",
        border_hex="0F766E",
    )

    # =========================================================================
    # PHẦN V. BẢNG TÓM TẮT TRA CỨU NHANH CHO VĂN PHÒNG
    # =========================================================================
    add_section_h1(doc, "PHẦN V. BẢNG TÓM TẮT TRA CỨU NHANH", page_break_before=True)

    add_body_p(doc, "Bảng tổng hợp dưới đây dùng để Bộ phận Tư vấn và Giáo viên tra cứu nhanh trong quá trình vận hành hằng ngày:")

    add_styled_table(
        doc,
        headers=["Tình huống cần xử lý", "Người bấm trên phần mềm", "Đường dẫn thao tác nhanh", "Kết quả & Chấm công"],
        col_widths_cm=[3.6, 3.0, 4.8, 4.6],
        rows=[
            [
                "Lớp có 2 GV dạy 2 thứ khác nhau",
                "BPTV / Admin (cài 1 lần)\nGV tự điểm danh",
                "Quản lý lớp → Sửa lớp → Nhiều giáo viên (theo thứ) → Gán GV từng thứ → Lưu.",
                "Cả 2 GV đều thấy lớp; tới ngày ai người đó chấm; chấm công & cảnh báo tự tách riêng.",
            ],
            [
                "Phân công GV dạy thế trước buổi học",
                "BPTV / Admin (phân công)\nGV dạy thế (chấm bài)",
                "Điểm danh → Bấm vào ngày buổi học → Tab Dạy thế → Chọn GV & chế độ → Lưu.",
                "GV dạy thế chỉ mở đúng 1 buổi (ẩn SĐT HV); công cộng cho GV dạy thế, duyệt ngay.",
            ],
            [
                "GV đột xuất tự gửi nhờ đồng nghiệp",
                "GV chính (gửi nhờ)\nBPTV / Admin (duyệt)",
                "GV bấm nút Nhờ dạy thế → chọn đồng nghiệp + lý do. BPTV vào Giám sát GV bấm Duyệt.",
                "Buổi chấm nằm ở Chờ duyệt; chỉ cộng công chính thức sau khi BPTV / Admin bấm Duyệt.",
            ],
            [
                "Nghỉ 28/12 → Bù thêm 1 buổi cuối khóa",
                "BPTV / Admin",
                "Điểm danh → Bấm ngày 28/12 → Tab Báo nghỉ → Tích Tự động thêm 1 buổi bù cuối khóa → Lưu.",
                "Cột 28/12 khóa NGHỈ (tắt cảnh báo đỏ); tự nối 1 buổi cuối khóa để đủ 24/30 buổi.",
            ],
            [
                "Nghỉ 28/12 → Bù ngày bất kỳ giữa tuần (BGĐ duyệt)",
                "BPTV / Admin\n(sau khi BGĐ duyệt)",
                "Điểm danh → Bấm ngày 28/12 → Tab Báo nghỉ → Chọn Chèn buổi bù ngày tự chọn (31/12) → Lưu.",
                "Giữ cột 28/12 NGHỈ; buổi bù 31/12 tự chèn đúng giữa bảng theo ngày; giữ đúng GV gốc.",
            ],
        ],
    )

    # Khối ký xác nhận ban hành cuối báo cáo
    sign_tbl = doc.add_table(rows=1, cols=2)
    sign_tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    c_left, c_right = sign_tbl.rows[0].cells
    c_left.width = Cm(8.0)
    c_right.width = Cm(8.0)
    prevent_row_split(sign_tbl.rows[0])
    for c in (c_left, c_right):
        set_cell_margins(c, top=160, bottom=60, left=60, right=60)

    pl = c_left.paragraphs[0]
    pl.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rl1 = pl.add_run("NGƯỜI LẬP TÀI LIỆU\n")
    set_run_font(rl1, size=13, bold=True, color=C_BRAND_DARK)
    rl2 = pl.add_run("(Bộ phận Kỹ thuật / Tư vấn)")
    set_run_font(rl2, size=12, italic=True, color=C_MUTED)

    pr = c_right.paragraphs[0]
    pr.alignment = WD_ALIGN_PARAGRAPH.CENTER
    rr1 = pr.add_run("PHÊ DUYỆT CỦA BAN GIÁM ĐỐC\n")
    set_run_font(rr1, size=13, bold=True, color=C_BRAND_DARK)
    rr2 = pr.add_run("(Ký và ghi rõ họ tên)")
    set_run_font(rr2, size=12, italic=True, color=C_MUTED)

    doc.save(OUT_DOCX)
    print(f"OK -> Saved {OUT_DOCX} ({os.path.getsize(OUT_DOCX):,} bytes)")


if __name__ == "__main__":
    build_document()
