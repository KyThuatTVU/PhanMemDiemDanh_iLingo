"""
Biên soạn và xuất Sổ tay Quy trình Xây dựng Phần mềm Điểm Danh Học Viên iLingGO Trà Cú
ra tệp Microsoft Word (.docx) trình bày chuyên nghiệp, có hình ảnh minh họa từng giai đoạn.
"""
import os
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import qn, nsdecls

ROOT = os.getcwd()
IMG_DIR = os.path.join(ROOT, "docs", "images")
OUT_DOCX = os.path.join(ROOT, "docs", "QuyTrinh_XayDung_iLingGO_TraCu.docx")

# Bảng màu đồng nhất với hình minh họa
C_NAVY = RGBColor(0x1E, 0x3A, 0x8A)
C_BLUE = RGBColor(0x25, 0x63, 0xEB)
C_EMERALD = RGBColor(0x05, 0x96, 0x69)
C_AMBER = RGBColor(0xB4, 0x53, 0x09)
C_SLATE_900 = RGBColor(0x0F, 0x17, 0x2A)
C_SLATE_700 = RGBColor(0x33, 0x41, 0x55)
C_SLATE_500 = RGBColor(0x64, 0x74, 0x8B)
C_WHITE = RGBColor(0xFF, 0xFF, 0xFF)


def set_cell_shading(cell, fill_hex):
    shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    cell._tc.get_or_add_tcPr().append(shading)


def set_cell_margins(cell, top=110, bottom=110, left=160, right=160):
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


def set_table_borders(table, color="CBD5E1", sz=4):
    tblPr = table._tbl.tblPr
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:left w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:right w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="E2E8F0"/>'
        f'  <w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="E2E8F0"/>'
        f'</w:tblBorders>'
    )
    tblPr.append(borders)


def prevent_row_split(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:cantSplit"))


def repeat_header_row(row):
    trPr = row._tr.get_or_add_trPr()
    trPr.append(OxmlElement("w:tblHeader"))


def add_page_number_field(run):
    fldChar1 = OxmlElement("w:fldChar")
    fldChar1.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.set(qn("xml:space"), "preserve")
    instrText.text = "PAGE"
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "separate")
    fldChar3 = OxmlElement("w:fldChar")
    fldChar3.set(qn("w:fldCharType"), "end")
    run._r.extend([fldChar1, instrText, fldChar2, fldChar3])


def add_numpages_field(run):
    fldChar1 = OxmlElement("w:fldChar")
    fldChar1.set(qn("w:fldCharType"), "begin")
    instrText = OxmlElement("w:instrText")
    instrText.set(qn("xml:space"), "preserve")
    instrText.text = "NUMPAGES"
    fldChar2 = OxmlElement("w:fldChar")
    fldChar2.set(qn("w:fldCharType"), "separate")
    fldChar3 = OxmlElement("w:fldChar")
    fldChar3.set(qn("w:fldCharType"), "end")
    run._r.extend([fldChar1, instrText, fldChar2, fldChar3])


def add_p_bottom_border(paragraph, color="2563EB", sz=12):
    pPr = paragraph._p.get_or_add_pPr()
    pBdr = parse_xml(
        f'<w:pBdr {nsdecls("w")}>'
        f'  <w:bottom w:val="single" w:sz="{sz}" w:space="4" w:color="{color}"/>'
        f'</w:pBdr>'
    )
    pPr.append(pBdr)


def configure_doc():
    doc = Document()
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.2)
    section.right_margin = Cm(2.2)
    section.different_first_page_header_footer = True

    # Style mặc định
    normal = doc.styles["Normal"]
    normal.font.name = "Segoe UI"
    normal.font.size = Pt(10.5)
    normal.font.color.rgb = C_SLATE_900
    normal.paragraph_format.line_spacing = 1.25
    normal.paragraph_format.space_after = Pt(6)

    # Header (từ trang 2 trở đi)
    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    hrun = hp.add_run("iLingGO Trà Cú  |  Sổ tay Quy trình Xây dựng Phần mềm Điểm Danh Học Viên")
    hrun.font.name = "Segoe UI"
    hrun.font.size = Pt(8.5)
    hrun.font.color.rgb = C_SLATE_500
    add_p_bottom_border(hp, color="CBD5E1", sz=4)

    # Footer (từ trang 2 trở đi)
    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r1 = fp.add_run("Tài liệu nội bộ — Cập nhật đồng bộ theo từng giai đoạn     |     Trang ")
    r1.font.name = "Segoe UI"
    r1.font.size = Pt(8.5)
    r1.font.color.rgb = C_SLATE_500
    r_pg = fp.add_run()
    r_pg.font.name = "Segoe UI"
    r_pg.font.size = Pt(8.5)
    r_pg.font.bold = True
    r_pg.font.color.rgb = C_NAVY
    add_page_number_field(r_pg)
    r_of = fp.add_run(" / ")
    r_of.font.name = "Segoe UI"
    r_of.font.size = Pt(8.5)
    r_of.font.color.rgb = C_SLATE_500
    r_tot = fp.add_run()
    r_tot.font.name = "Segoe UI"
    r_tot.font.size = Pt(8.5)
    r_tot.font.color.rgb = C_SLATE_500
    add_numpages_field(r_tot)

    return doc


def add_phase_heading(doc, phase_label, title):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.keep_with_next = True
    r_tag = p.add_run(f"{phase_label}  ")
    r_tag.font.name = "Segoe UI"
    r_tag.font.size = Pt(13)
    r_tag.font.bold = True
    r_tag.font.color.rgb = C_BLUE

    r_title = p.add_run(title)
    r_title.font.name = "Segoe UI"
    r_title.font.size = Pt(15)
    r_title.font.bold = True
    r_title.font.color.rgb = C_NAVY
    add_p_bottom_border(p, color="2563EB", sz=10)
    return p


def add_step_heading(doc, text):
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Segoe UI"
    r.font.size = Pt(12)
    r.font.bold = True
    r.font.color.rgb = C_BLUE
    return p


def add_body(doc, text, bold_prefix=None, space_after=5):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(space_after)
    if bold_prefix:
        rb = p.add_run(bold_prefix)
        rb.font.name = "Segoe UI"
        rb.font.size = Pt(10.5)
        rb.font.bold = True
        rb.font.color.rgb = C_SLATE_900
    r = p.add_run(text)
    r.font.name = "Segoe UI"
    r.font.size = Pt(10.5)
    r.font.color.rgb = C_SLATE_900
    return p


def add_bullet(doc, text, bold_prefix=None):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.space_after = Pt(3)
    p.paragraph_format.line_spacing = 1.2
    if bold_prefix:
        rb = p.add_run(bold_prefix)
        rb.font.name = "Segoe UI"
        rb.font.size = Pt(10.2)
        rb.font.bold = True
        rb.font.color.rgb = C_SLATE_900
    r = p.add_run(text)
    r.font.name = "Segoe UI"
    r.font.size = Pt(10.2)
    r.font.color.rgb = C_SLATE_700
    return p


def add_callout(doc, title, lines, kind="info"):
    styles = {
        "info": ("EFF6FF", "2563EB", C_NAVY),
        "tip": ("ECFDF5", "059669", C_EMERALD),
        "warn": ("FFFBEB", "D97706", C_AMBER),
    }
    bg_hex, accent_hex, title_rgb = styles.get(kind, styles["info"])

    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    cell = tbl.cell(0, 0)
    cell.width = Cm(16.6)
    set_cell_shading(cell, bg_hex)
    set_cell_margins(cell, top=120, bottom=120, left=200, right=180)
    set_cell_borders(
        cell,
        top={"val": "single", "sz": 4, "color": "E2E8F0"},
        bottom={"val": "single", "sz": 4, "color": "E2E8F0"},
        right={"val": "single", "sz": 4, "color": "E2E8F0"},
        left={"val": "single", "sz": 24, "color": accent_hex},
    )
    prevent_row_split(tbl.rows[0])

    p0 = cell.paragraphs[0]
    p0.paragraph_format.space_after = Pt(3)
    rt = p0.add_run(title)
    rt.font.name = "Segoe UI"
    rt.font.size = Pt(10.5)
    rt.font.bold = True
    rt.font.color.rgb = title_rgb

    for idx, line in enumerate(lines):
        p = cell.add_paragraph()
        p.paragraph_format.space_after = Pt(2 if idx < len(lines) - 1 else 0)
        p.paragraph_format.line_spacing = 1.2
        r = p.add_run(line)
        r.font.name = "Segoe UI"
        r.font.size = Pt(9.8)
        r.font.color.rgb = C_SLATE_700

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)


def add_code_block(doc, code_text, caption=None):
    if caption:
        pc = doc.add_paragraph()
        pc.paragraph_format.space_before = Pt(4)
        pc.paragraph_format.space_after = Pt(2)
        pc.paragraph_format.keep_with_next = True
        rc = pc.add_run(caption)
        rc.font.name = "Segoe UI"
        rc.font.size = Pt(9.5)
        rc.font.bold = True
        rc.font.color.rgb = C_SLATE_500

    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    cell = tbl.cell(0, 0)
    cell.width = Cm(16.6)
    set_cell_shading(cell, "F1F5F9")
    set_cell_margins(cell, top=100, bottom=100, left=180, right=180)
    set_cell_borders(
        cell,
        top={"val": "single", "sz": 4, "color": "CBD5E1"},
        bottom={"val": "single", "sz": 4, "color": "CBD5E1"},
        right={"val": "single", "sz": 4, "color": "CBD5E1"},
        left={"val": "single", "sz": 16, "color": "1E3A8A"},
    )
    prevent_row_split(tbl.rows[0])

    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.15
    r = p.add_run(code_text.strip("\n"))
    r.font.name = "Consolas"
    r.font.size = Pt(9.2)
    r.font.color.rgb = C_SLATE_900

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(4)


def add_styled_table(doc, headers, rows, col_widths_cm):
    tbl = doc.add_table(rows=1 + len(rows), cols=len(headers))
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    set_table_borders(tbl)

    # Header row
    hdr_row = tbl.rows[0]
    repeat_header_row(hdr_row)
    prevent_row_split(hdr_row)
    for j, text in enumerate(headers):
        cell = hdr_row.cells[j]
        cell.width = Cm(col_widths_cm[j])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, "1E3A8A")
        set_cell_margins(cell, top=95, bottom=95, left=120, right=120)
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        r.font.name = "Segoe UI"
        r.font.size = Pt(9.8)
        r.font.bold = True
        r.font.color.rgb = C_WHITE

    # Data rows
    for i, rdata in enumerate(rows):
        row = tbl.rows[i + 1]
        prevent_row_split(row)
        bg = "F8FAFC" if i % 2 == 1 else "FFFFFF"
        for j, val in enumerate(rdata):
            cell = row.cells[j]
            cell.width = Cm(col_widths_cm[j])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            set_cell_shading(cell, bg)
            set_cell_margins(cell, top=80, bottom=80, left=120, right=120)
            p = cell.paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.15
            r = p.add_run(str(val))
            r.font.name = "Consolas" if (j == 0 and str(val).startswith(("src/", "npm ", "npx ", ".", "USERS", "CLASSES", "STUDENTS", "ATTENDANCE"))) else "Segoe UI"
            r.font.size = Pt(9.3)
            if j == 0:
                r.font.bold = True
                r.font.color.rgb = C_NAVY
            else:
                r.font.color.rgb = C_SLATE_700

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(5)


def add_figure(doc, filename, caption):
    img_path = os.path.join(IMG_DIR, filename)
    p_img = doc.add_paragraph()
    p_img.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_img.paragraph_format.space_before = Pt(6)
    p_img.paragraph_format.space_after = Pt(3)
    p_img.paragraph_format.keep_with_next = True
    p_img.add_run().add_picture(img_path, width=Cm(16.4))

    p_cap = doc.add_paragraph()
    p_cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_cap.paragraph_format.space_after = Pt(8)
    rc = p_cap.add_run(caption)
    rc.font.name = "Segoe UI"
    rc.font.size = Pt(9.3)
    rc.font.italic = True
    rc.font.color.rgb = C_SLATE_500


def build_cover_page(doc):
    # Dải màu trên cùng
    banner = doc.add_table(rows=1, cols=1)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    banner.autofit = False
    c = banner.cell(0, 0)
    c.width = Cm(16.6)
    set_cell_shading(c, "1E3A8A")
    set_cell_margins(c, top=180, bottom=180, left=220, right=220)
    p = c.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    r = p.add_run("TRUNG TÂM ANH NGỮ iLingGO TRÀ CÚ   •   TÀI LIỆU QUY TRÌNH CHUẨN")
    r.font.name = "Segoe UI"
    r.font.size = Pt(10.5)
    r.font.bold = True
    r.font.color.rgb = C_WHITE

    for _ in range(3):
        doc.add_paragraph()

    # Nhãn phân loại
    ptag = doc.add_paragraph()
    ptag.paragraph_format.space_after = Pt(6)
    rtag = ptag.add_run("SỔ TAY HƯỚNG DẪN THỰC HÀNH TỪNG BƯỚC")
    rtag.font.name = "Segoe UI"
    rtag.font.size = Pt(11.5)
    rtag.font.bold = True
    rtag.font.color.rgb = C_BLUE

    # Tiêu đề chính
    pt = doc.add_paragraph()
    pt.paragraph_format.space_after = Pt(10)
    pt.paragraph_format.line_spacing = 1.15
    rt = pt.add_run("QUY TRÌNH XÂY DỰNG\nPHẦN MỀM ĐIỂM DANH HỌC VIÊN")
    rt.font.name = "Segoe UI"
    rt.font.size = Pt(25)
    rt.font.bold = True
    rt.font.color.rgb = C_NAVY

    # Phụ đề
    psub = doc.add_paragraph()
    psub.paragraph_format.space_after = Pt(18)
    rsub = psub.add_run(
        "Hệ thống iLingGO Trà Cú — Ứng dụng Google Drive, Google Sheets,\n"
        "Google Apps Script & Node.js (clasp) theo cấu trúc Frontend / Backend"
    )
    rsub.font.name = "Segoe UI"
    rsub.font.size = Pt(12.5)
    rsub.font.color.rgb = C_SLATE_500
    add_p_bottom_border(psub, color="2563EB", sz=18)

    doc.add_paragraph()

    # Bảng thông tin dự án
    meta_rows = [
        ("Tên dự án", "Phần mềm Điểm Danh Học Viên — iLingGO Trà Cú"),
        ("Phiên bản tài liệu", "v1.1 (Cập nhật đồng bộ từ Giai đoạn 1 đến Giai đoạn 5)"),
        ("Ngày cập nhật", "23/12/2026"),
        ("Thư mục mã nguồn trên máy", "d:\\PhanMemDiemDanhHocVien"),
        ("Cơ sở dữ liệu (Google Sheets)", "DB_iLingGO_TraCu (trong thư mục Drive iLingGO_TraCu)"),
        ("Dự án mã nguồn trên web", "iLingGO_App (Google Apps Script — đồng bộ qua clasp)"),
        ("Tài khoản Google triển khai", "nguyenhuynhkithuat84tv@gmail.com"),
    ]
    add_styled_table(doc, ["Thông tin dự án", "Giá trị hiện hành"], meta_rows, [5.6, 11.0])

    doc.add_paragraph()

    add_callout(
        doc,
        "Mục tiêu của quyển sổ tay này",
        [
            "• Ghi lại chính xác, đồng nhất mọi bước đã thực hiện từ lúc khởi tạo trắng cho tới giai đoạn hiện tại.",
            "• Trình bày bằng ngôn ngữ đơn giản, dễ hiểu kèm sơ đồ minh họa trực quan cho từng giai đoạn.",
            "• Giúp bạn tự nắm vững kiến trúc, tự vận hành, tự sao lưu và tự phát triển thêm tính năng ngay cả khi làm việc độc lập.",
        ],
        kind="tip",
    )

    doc.add_page_break()


def build_document():
    doc = configure_doc()
    build_cover_page(doc)

    # ==========================================================================
    # PHẦN MỞ ĐẦU: TỔNG QUAN HỆ THỐNG & BẢN ĐỒ 3 ĐƯỜNG DẪN
    # ==========================================================================
    add_phase_heading(doc, "TỔNG QUAN", "Cách hệ thống hoạt động & Bản đồ tài nguyên")
    add_body(
        doc,
        "Trước khi đi vào từng bước thao tác, bạn chỉ cần hình dung hệ thống iLingGO Trà Cú giống như một văn phòng gồm 4 bộ phận phối hợp nhịp nhàng với nhau:",
    )
    add_bullet(doc, "Lưu toàn bộ bảng dữ liệu tài khoản, lớp học, học viên và lịch sử điểm danh (miễn phí, dễ xem như Excel).", "Google Sheets (DB_iLingGO_TraCu) — Tủ hồ sơ dữ liệu: ")
    add_bullet(doc, "Nhận yêu cầu từ người dùng, kiểm tra đăng nhập, đọc/ghi vào Google Sheets và trả về trang web giao diện.", "Google Apps Script (iLingGO_App) — Bộ não xử lý trên đám mây: ")
    add_bullet(doc, "Đường dẫn web cố định (/exec) để quản trị viên và giáo viên mở bằng điện thoại hoặc máy tính mà không cần cài ứng dụng.", "Web App — Giao diện người dùng cuối: ")
    add_bullet(doc, "Chia code gọn gàng thành 2 thư mục frontend/ và backend/, kiểm tra lỗi tự động rồi đẩy lên đám mây bằng 1 lệnh duy nhất.", "Máy tính cục bộ + Node.js (clasp) — Xưởng soạn thảo chuyên nghiệp: ")

    add_figure(doc, "fig1_kien_truc_tong_the.png", "Hình 1: Kiến trúc tổng thể kết nối giữa Máy tính cục bộ, Google Apps Script, Google Sheets và Web App.")

    add_step_heading(doc, "Bản đồ 4 đường dẫn chính của dự án (Nên lưu Dấu trang / Bookmark)")
    add_styled_table(
        doc,
        ["Thành phần", "Chức năng chính", "Đường dẫn trực tiếp"],
        [
            ("Thư mục Drive", "Chứa tệp cơ sở dữ liệu dự án (iLingGO_TraCu)", "https://drive.google.com/drive/folders/1syFpaEgv7KfkAAxDYvq9jvQ-pj1F_1bV"),
            ("Cơ sở dữ liệu", "Google Sheets DB_iLingGO_TraCu (4 bảng dữ liệu)", "https://docs.google.com/spreadsheets/d/1xTtoyYD9wqEuYNFvdksEGCBBlHNWhd6N0obgENmJ4xc/edit"),
            ("Mã nguồn web", "Trình soạn thảo Apps Script iLingGO_App", "https://script.google.com/u/0/home/projects/1giROGv7DR3DRqvseVRkpYhsw_91OVlwiKzJkzVpCQRSq7Pibi1rgdu-J/edit"),
            ("Web App", "Giao diện chạy thực tế cho giáo viên & quản trị", "https://script.google.com/macros/s/AKfycbx1Ga4t1kvEX2T_p5DjBDKgrLwBl165vcmzP8nLD1o3StfwZHYKjQOCBHOJ5Na6qcLp/exec"),
        ],
        [3.1, 5.2, 8.3],
    )

    doc.add_page_break()

    # ==========================================================================
    # GIAI ĐOẠN 1
    # ==========================================================================
    add_phase_heading(doc, "GIAI ĐOẠN 1", "Khởi tạo thư mục Google Drive & Cơ sở dữ liệu Google Sheets")
    add_body(
        doc,
        "Mục tiêu của Giai đoạn 1 là tạo một không gian lưu trữ sạch sẽ trên Google Drive và dựng sẵn 4 trang tính (bảng dữ liệu) nền tảng cho phần mềm điểm danh.",
    )

    add_step_heading(doc, "Bước 1.1 — Tạo thư mục dự án trên Google Drive")
    add_bullet(doc, "Mở trình duyệt, truy cập https://drive.google.com và đăng nhập đúng tài khoản Google quản trị dự án (nguyenhuynhkithuat84tv@gmail.com).")
    add_bullet(doc, "Ở góc trên bên trái, nhấn nút + Mới (New) → chọn Thư mục mới (New folder).")
    add_bullet(doc, "Đặt tên chính xác là iLingGO_TraCu (không dấu, không khoảng trắng để tránh lỗi đường dẫn) rồi nhấn Tạo.")
    add_bullet(doc, "Nhấp đúp để mở vào bên trong thư mục iLingGO_TraCu.")

    add_step_heading(doc, "Bước 1.2 — Tạo file Google Trang tính & 4 bảng dữ liệu")
    add_bullet(doc, "Bên trong thư mục iLingGO_TraCu, nhấn + Mới → chọn Google Trang tính (Google Sheets).")
    add_bullet(doc, "Nhấp vào ô tiêu đề góc trên bên trái ('Bảng tính chưa có tiêu đề') và đổi tên thành DB_iLingGO_TraCu.")
    add_bullet(doc, "Nhấp đúp vào tab Trang tính1 (Sheet1) ở góc dưới bên trái, đổi tên thành USERS.")
    add_bullet(doc, "Nhấn dấu + ở góc dưới bên trái 3 lần để thêm 3 tab mới và đặt tên lần lượt là STUDENTS, CLASSES và ATTENDANCE.")

    add_figure(doc, "fig2_drive_va_sheets.png", "Hình 2: Minh họa thao tác tạo thư mục iLingGO_TraCu trên Google Drive và 4 bảng dữ liệu trong DB_iLingGO_TraCu.")

    add_step_heading(doc, "Bước 1.3 — Thiết kế cấu trúc cột chuẩn cho 4 bảng")
    add_body(
        doc,
        "Dòng số 1 của mỗi trang tính đóng vai trò là tên cột (Header). Mã nguồn trong src/backend/Config.gs được thiết kế đồng nhất theo đúng bảng dưới đây (và có hàm initDatabase() tự điền dòng tiêu đề giúp bạn ở Giai đoạn 4):",
    )
    add_styled_table(
        doc,
        ["Tên trang tính", "Nội dung lưu trữ", "Danh sách cột tiêu đề chuẩn (Dòng 1)"],
        [
            ("USERS", "Tài khoản quản trị & giáo viên", "UserID, Username, Password, FullName, Role, Status"),
            ("CLASSES", "Danh sách các lớp đang mở", "ClassID, ClassName, TeacherID, Schedule, Room, Status"),
            ("STUDENTS", "Hồ sơ học viên theo từng lớp", "StudentID, FullName, DOB, ParentPhone, ClassID, Status"),
            ("ATTENDANCE", "Lịch sử điểm danh từng buổi", "AttendanceID, Date, ClassID, StudentID, Status, Note, MarkedBy, Timestamp"),
        ],
        [3.1, 4.5, 9.0],
    )

    add_callout(
        doc,
        "Lưu ý quan trọng khi đặt tên trang tính & cột",
        [
            "• Tên 4 tab phải viết IN HOA chính xác: USERS, STUDENTS, CLASSES, ATTENDANCE (không dư dấu cách ở đầu/cuối).",
            "• Không sửa tay tên cột dòng 1 sau khi ứng dụng đã chạy vì mã nguồn Backend đọc dữ liệu dựa theo đúng tên cột này.",
        ],
        kind="warn",
    )

    doc.add_page_break()

    # ==========================================================================
    # GIAI ĐOẠN 2
    # ==========================================================================
    add_phase_heading(doc, "GIAI ĐOẠN 2", "Khởi tạo Google Apps Script & Kiểm tra kết nối Web App")
    add_body(
        doc,
        "Giai đoạn 2 giúp mở trình soạn thảo mã nguồn gắn liền với bảng tính DB_iLingGO_TraCu, tạo khung hai tệp cơ bản và xuất bản Web App lần đầu để kiểm chứng kết nối thành công.",
    )

    add_step_heading(doc, "Bước 2.1 — Mở Apps Script & đổi tên dự án")
    add_bullet(doc, "Ngay trên thanh menu của file Google Sheets DB_iLingGO_TraCu, nhấn Tiện ích mở rộng (Extensions) → chọn Apps Script.")
    add_bullet(doc, "Trình duyệt tự mở tab mới là trình soạn thảo Google Apps Script.")
    add_bullet(doc, "Nhấp vào dòng 'Dự án không có tiêu đề' ở góc trên bên trái, đổi tên thành iLingGO_App và nhấn Đổi tên.")

    add_step_heading(doc, "Bước 2.2 — Tạo cặp tệp nền tảng Code.gs và Index.html")
    add_bullet(doc, "Kiểm tra cột Tệp (Files) bên trái: nếu tệp mặc định tên là Mã.gs (do giao diện tiếng Việt), nhấn dấu ba chấm bên cạnh → Đổi tên thành Code (thành Code.gs) cho đồng bộ.")
    add_bullet(doc, "Nhấn nút dấu cộng (+) cạnh chữ Tệp → chọn HTML → nhập tên Index rồi nhấn Enter để tạo tệp Index.html.")

    add_step_heading(doc, "Bước 2.3 — Viết hàm doGet() kiểm tra kết nối")
    add_body(doc, "Mở tệp Code.gs, xóa nội dung mặc định và dán đoạn mã kiểm tra sau rồi nhấn Lưu (Ctrl + S):")
    add_code_block(
        doc,
        """function doGet() {
  return HtmlService.createHtmlOutput(
    '<h1>iLingGO Trà Cú</h1><p>Ứng dụng đã kết nối!</p>'
  );
}""",
        caption="Mã kiểm tra kết nối ban đầu trong Code.gs",
    )

    add_step_heading(doc, "Bước 2.4 — Triển khai Web App lần đầu")
    add_bullet(doc, "Nhấn nút màu xanh Triển khai (Deploy) ở góc trên bên phải → chọn Lần triển khai mới (New deployment).")
    add_bullet(doc, "Nhấn biểu tượng bánh răng cạnh mục Chọn loại → chọn Ứng dụng web (Web app).")
    add_bullet(doc, "Ở mục Thực thi dưới dạng (Execute as): giữ nguyên là Tôi (tài khoản chủ sở hữu).")
    add_bullet(doc, "Ở mục Người có quyền truy cập (Who has access): chọn Bất kỳ ai có tài khoản Google (Anyone with Google account).")
    add_bullet(doc, "Nhấn Triển khai (Deploy). Nếu Google yêu cầu cấp quyền, chọn tài khoản của bạn và nhấn Cho phép.")
    add_bullet(doc, "Sao chép đường dẫn Ứng dụng web (kết thúc bằng /exec) và mở trên tab mới: thấy dòng chữ 'iLingGO Trà Cú — Ứng dụng đã kết nối!' là thành công!")

    add_figure(doc, "fig3_apps_script_deploy.png", "Hình 3: Giao diện trình soạn thảo Apps Script iLingGO_App và hộp thoại cấu hình triển khai Web App.")

    add_callout(
        doc,
        "Giải đáp thắc mắc phổ biến: Vì sao không thấy tệp iLingGO_App trên Google Drive?",
        [
            "• Vì ta tạo Apps Script từ menu 'Tiện ích mở rộng' của Google Sheets, dự án iLingGO_App được Google lưu ngầm gắn liền bên trong file DB_iLingGO_TraCu (gọi là Container-bound Script).",
            "• Do đó trong thư mục Drive iLingGO_TraCu chỉ hiển thị 1 tệp duy nhất là DB_iLingGO_TraCu. Để mở lại mã nguồn trên web, bạn dùng 1 trong 3 cách: (1) Mở DB_iLingGO_TraCu → Tiện ích mở rộng → Apps Script; (2) Vào https://script.google.com/home → Tất cả dự án; hoặc (3) Mở link trực tiếp đã lưu Bookmark.",
        ],
        kind="info",
    )

    doc.add_page_break()

    # ==========================================================================
    # GIAI ĐOẠN 3
    # ==========================================================================
    add_phase_heading(doc, "GIAI ĐOẠN 3", "Dựng cấu trúc mã nguồn chuẩn Frontend / Backend trên máy tính")
    add_body(
        doc,
        "Nếu viết toàn bộ phần mềm hàng nghìn dòng trực tiếp trên trình duyệt Apps Script sẽ rất khó quản lý, dễ sửa nhầm và không lưu được lịch sử phiên bản. Vì vậy ở Giai đoạn 3, ta tổ chức mã nguồn chuyên nghiệp ngay trên máy tính (d:\\PhanMemDiemDanhHocVien) bằng Node.js + clasp theo Mô hình A: tách rõ thư mục backend/ và frontend/, sau đó đẩy đồng bộ lên iLingGO_App.",
    )

    add_step_heading(doc, "Bước 3.1 — Kiểm tra công cụ nền tảng trên máy tính")
    add_body(doc, "Mở PowerShell (hoặc Terminal trong VS Code) tại thư mục dự án và kiểm tra máy đã có Node.js, npm và Git:")
    add_code_block(
        doc,
        """node -v      # Yêu cầu từ v18 trở lên (máy hiện tại: v22.14.0)
npm -v       # Trình quản lý gói của Node.js (máy hiện tại: 11.1.0)
git --version""",
        caption="Kiểm tra môi trường Node.js và Git",
    )

    add_step_heading(doc, "Bước 3.2 — Sơ đồ thư mục chuẩn & Cơ chế ghép giao diện")
    add_figure(doc, "fig4_cau_truc_thu_muc.png", "Hình 4: Cây thư mục chuẩn trong d:\\PhanMemDiemDanhHocVien và cơ chế ghép giao diện include().")

    add_step_heading(doc, "Bước 3.3 — Bảng tra cứu nhiệm vụ từng tệp (Cần sửa gì — Mở đúng file đó)")
    add_styled_table(
        doc,
        ["Đường dẫn tệp", "Nhiệm vụ chính", "Khi nào cần mở sửa?"],
        [
            (".clasp.json", "Lưu scriptId của dự án iLingGO_App và thư mục gốc rootDir = src", "Chỉ cấu hình 1 lần khi tạo dự án"),
            (".claspignore", "Danh sách thư mục/file bỏ qua không đẩy lên Google Apps Script", "Khi muốn loại trừ thêm file cục bộ"),
            ("package.json", "Chứa các lệnh tắt npm run validate, push, deploy, clasp:login", "Khi thêm lệnh tự động mới"),
            ("scripts/validate.mjs", "Kiểm tra lỗi cú pháp file .gs và kiểm tra link include() của HTML", "Tự động chạy trước mỗi lần push"),
            ("src/appsscript.json", "Cấu hình múi giờ Asia/Ho_Chi_Minh, runtime V8, quyền Web App", "Khi đổi múi giờ hoặc quyền truy cập"),
            ("src/backend/Config.gs", "Khai báo ID file Sheets, tên 4 bảng, tên các cột và trạng thái", "Khi thêm cột hoặc thêm bảng mới"),
            ("src/backend/Database.gs", "Hàm dùng chung đọc/ghi bảng tính và hàm initDatabase()", "Khi nâng cấp thao tác dữ liệu"),
            ("src/backend/Code.gs", "Điểm vào doGet(), hàm ghép giao diện include() và pingServer()", "Khi đổi tiêu đề trang web hoặc route"),
            ("src/backend/AuthService.gs", "Xử lý đăng nhập đối chiếu tài khoản trong bảng USERS", "Khi thêm đổi mật khẩu / phân quyền"),
            ("src/backend/ClassService.gs", "Đọc và thêm lớp học vào bảng CLASSES", "Khi làm chức năng Quản lý Lớp học"),
            ("src/backend/StudentService.gs", "Đọc, lọc theo lớp và thêm học viên vào bảng STUDENTS", "Khi làm chức năng Quản lý Học viên"),
            ("src/backend/AttendanceService.gs", "Lưu danh sách điểm danh theo lớp + ngày vào bảng ATTENDANCE", "Khi làm tính năng Điểm danh & Báo cáo"),
            ("src/frontend/Index.html", "Khung HTML chính, ghép Styles, Navbar, 4 Pages và 2 file Scripts", "Khi thêm trang màn hình mới"),
            ("src/frontend/styles/Styles.html", "Toàn bộ CSS màu sắc, nút bấm, khung thẻ giao diện", "Khi chỉnh đẹp màu sắc, bố cục"),
            ("src/frontend/components/Navbar.html", "Thanh menu chuyển trang (Đăng nhập / Điểm danh / Lớp / Học viên)", "Khi thêm nút trên thanh điều hướng"),
            ("src/frontend/pages/*.html", "4 màn hình riêng: Login, Attendance, Classes, Students", "Khi thiết kế giao diện từng chức năng"),
            ("src/frontend/scripts/Api.html", "Hàm Api.call(...) giúp gọi Backend bằng async/await ngắn gọn", "Dùng chung, ít khi phải sửa"),
            ("src/frontend/scripts/App.html", "Quản lý trạng thái đăng nhập, chuyển tab, gọi API xử lý sự kiện", "Khi nối sự kiện nút bấm với Backend"),
        ],
        [4.9, 6.5, 5.2],
    )

    doc.add_page_break()

    # ==========================================================================
    # GIAI ĐOẠN 4
    # ==========================================================================
    add_phase_heading(doc, "GIAI ĐOẠN 4", "Cài đặt môi trường clasp & Đồng bộ mã nguồn lên web")
    add_body(
        doc,
        "clasp (Command Line Apps Script Projects) là công cụ chính chủ của Google giúp bạn đẩy toàn bộ thư mục src/ từ máy tính lên dự án iLingGO_App chỉ bằng 1 dòng lệnh mà không phải copy-paste thủ công từng file.",
    )

    add_step_heading(doc, "Bước 4.1 — Bật Google Apps Script API (Chỉ làm 1 lần duy nhất)")
    add_bullet(doc, "Truy cập trang cài đặt Apps Script: https://script.google.com/home/usersettings")
    add_bullet(doc, "Nhấp vào mục Google Apps Script API và gạt công tắc sang Bật (ON).")

    add_step_heading(doc, "Bước 4.2 — Cài đặt gói môi trường & Đăng nhập clasp")
    add_body(doc, "Mở Terminal tại thư mục d:\\PhanMemDiemDanhHocVien và chạy lần lượt 2 lệnh sau:")
    add_code_block(
        doc,
        """# 1. Cài đặt @google/clasp và bộ gợi ý kiểu Apps Script (chỉ chạy 1 lần)
npm install

# 2. Mở trình duyệt để đăng nhập tài khoản Google cho clasp (chỉ chạy 1 lần)
npm run clasp:login""",
        caption="Lệnh cài đặt và đăng nhập clasp lần đầu",
    )
    add_body(
        doc,
        "Khi trình duyệt hiện trang xác thực của Google, chọn đúng tài khoản nguyenhuynhkithuat84tv@gmail.com và nhấn Cho phép (Allow). Khi cửa sổ dòng lệnh báo 'Authorization successful' và lưu tệp thông tin tại C:\\Users\\ACER\\.clasprc.json là hoàn tất.",
    )

    add_step_heading(doc, "Bước 4.3 — Kiểm tra hợp lệ & Đẩy mã nguồn lên iLingGO_App")
    add_code_block(
        doc,
        """# Kiểm tra cú pháp tất cả tệp .gs và đường dẫn include() của .html
npm run validate

# Xem danh sách tệp clasp sẽ đẩy lên (phải thấy đủ 17 tệp dưới 'Not ignored files')
npx clasp status

# Đẩy toàn bộ 17 tệp từ src/ lên dự án iLingGO_App trên Google Apps Script
npx clasp push --force""",
        caption="Lệnh kiểm tra và đẩy mã nguồn từ máy tính lên Google Apps Script",
    )

    add_callout(
        doc,
        "Kinh nghiệm thực tế đã kiểm chứng về tệp .claspignore",
        [
            "• Khi đã khai báo \"rootDir\": \"src\" trong .clasp.json, tuyệt đối KHÔNG viết dòng **/** ở đầu tệp .claspignore vì sẽ làm clasp bỏ qua toàn bộ thư mục con trong src/.",
            "• Chỉ liệt kê các thư mục/tệp cần loại trừ (node_modules/**, .git/**, docs/**, scripts/**, *.md, package*.json). Luôn kiểm tra nhanh bằng lệnh npx clasp status để chắc chắn thấy đủ 17 tệp trong mục 'Not ignored files'.",
        ],
        kind="warn",
    )

    add_step_heading(doc, "Bước 4.4 — Khởi tạo dòng tiêu đề cho 4 bảng CSDL & Cập nhật Web App")
    add_bullet(doc, "Mở lại tab dự án iLingGO_App trên trình duyệt và nhấn F5 để thấy toàn bộ 17 tệp backend/... và frontend/... vừa đồng bộ.")
    add_bullet(doc, "Mở tệp backend/Database.gs → trên thanh công cụ chọn hàm initDatabase → nhấn Chạy (Run).")
    add_bullet(doc, "Lần chạy đầu tiên Google sẽ hỏi cấp quyền truy cập bảng tính DB_iLingGO_TraCu → bạn chọn tài khoản Google và nhấn Cho phép. Sau vài giây, cả 4 bảng USERS, CLASSES, STUDENTS, ATTENDANCE sẽ tự động có dòng tiêu đề in đậm và cố định dòng 1.")
    add_bullet(doc, "Để cập nhật giao diện mới lên đường dẫn Web App (/exec) mà không bị đổi link, chỉ cần chạy lệnh:")
    add_code_block(doc, "npm run deploy", caption="Cập nhật phiên bản mới lên đúng đường dẫn Web App cũ")

    add_figure(doc, "fig5_quy_trinh_dong_bo_clasp.png", "Hình 5: Tóm tắt 5 bước thiết lập ban đầu và vòng lặp làm việc hằng ngày 4 bước với Node.js + clasp.")

    doc.add_page_break()

    # ==========================================================================
    # GIAI ĐOẠN 5: ĐĂNG NHẬP, PHIÊN LÀM VIỆC & PHÂN QUYỀN CHUẨN UX
    # ==========================================================================
    add_phase_heading(doc, "GIAI ĐOẠN 5", "Xây dựng màn hình Đăng nhập, Phiên làm việc & Phân quyền chuẩn UX")
    add_body(
        doc,
        "Một Web App chuyên nghiệp không bao giờ để lộ thanh menu chức năng trước khi đăng nhập và cũng không đặt nút kiểm tra kỹ thuật trên màn hình người dùng cuối. Giai đoạn 5 nâng cấp toàn diện cả Backend lẫn Frontend theo chuẩn bảo mật và trải nghiệm người dùng hiện đại.",
    )

    add_step_heading(doc, "Bước 5.1 — Nguyên tắc tách biệt 3 lớp màn hình (Auth Guard)")
    add_bullet(doc, "Hiển thị nhanh khi vừa mở trang hoặc nhấn F5 để tự kiểm tra phiên đăng nhập đang lưu (tránh hiện nhấp nháy màn Login).", "#screen-boot (Màn hình khởi động): ")
    add_bullet(doc, "Màn hình đăng nhập độc lập toàn trang — ẩn hoàn toàn thanh Navbar và các trang nghiệp vụ; có ô nhập tài khoản, nút Hiện/Ẩn mật khẩu, ô Ghi nhớ đăng nhập, trạng thái Loading chống bấm đúp và khung báo lỗi rõ ràng.", "#screen-login (Màn hình Đăng nhập): ")
    add_bullet(doc, "Chỉ hiển thị sau khi máy chủ xác nhận đăng nhập hợp lệ; hiện Avatar, Họ tên, Huy hiệu vai trò, nút Đổi mật khẩu, nút Đăng xuất và các tab menu đúng theo quyền hạn.", "#screen-app (Khung ứng dụng chính): ")

    add_step_heading(doc, "Bước 5.2 — Bảo mật mật khẩu SHA-256 & Quản lý phiên máy chủ (AuthService.gs)")
    add_bullet(doc, "Hàm hashPassword_() trong Database.gs băm mật khẩu bằng SHA-256 (tiền tố sha256:). Đồng thời, verifyPassword_() vẫn hỗ trợ trường hợp quản trị viên nhập mật khẩu chữ thường trực tiếp trong Google Sheets USERS.")
    add_bullet(doc, "Khi gọi apiLogin(), nếu bảng USERS chưa có dữ liệu, hệ thống tự động tạo 4 dòng tiêu đề chuẩn và 2 tài khoản khởi đầu: Quản trị viên (admin / admin123) và Giáo viên mẫu (gv01 / 123456).")
    add_bullet(doc, "Đăng nhập thành công sẽ sinh Session Token lưu trên CacheService máy chủ (hiệu lực 6 giờ). Khi F5, Frontend tự gọi apiVerifySession(token) để giữ nguyên trạng thái làm việc; khi nhấn Đăng xuất, apiLogout(token) hủy ngay phiên trên máy chủ.")
    add_bullet(doc, "Tích hợp hộp thoại Đổi mật khẩu (apiChangePassword) cho phép từng giáo viên/quản trị viên tự đổi mật khẩu an toàn ngay trên giao diện Web App.")

    add_figure(doc, "fig6_luong_dang_nhap_ux.png", "Hình 6: Thiết kế màn hình Đăng nhập chuẩn UX, luồng xác thực SHA-256 + Session Token và phân quyền giao diện.")

    add_callout(
        doc,
        "Tài khoản mặc định để đăng nhập kiểm thử ngay sau khi triển khai phiên bản @5",
        [
            "• Tài khoản Quản trị viên (ADMIN — thấy đủ Điểm danh, Lớp học, Học viên):  admin  /  admin123",
            "• Tài khoản Giáo viên mẫu (TEACHER — thấy Điểm danh, Lớp học):  gv01  /  123456",
            "• Khuyến nghị: Ngay sau khi đăng nhập lần đầu, bạn hãy nhấn nút 'Đổi mật khẩu' ở góc trên bên phải để đặt mật khẩu riêng an toàn!",
        ],
        kind="tip",
    )

    doc.add_page_break()

    # ==========================================================================
    # PHỤ LỤC A: NHẬT KÝ TIẾN ĐỘ (LÀM TỚI ĐÂU GHI TỚI ĐÓ)
    # ==========================================================================
    add_phase_heading(doc, "PHỤ LỤC A", "Nhật ký tiến độ dự án (Làm tới đâu — Cập nhật tới đó)")
    add_body(
        doc,
        "Bảng dưới đây dùng để theo dõi đồng bộ giữa tiến độ phát triển phần mềm và nội dung quyển sổ tay này. Mỗi khi hoàn thành thêm một giai đoạn mới, ta bổ sung thêm chương tương ứng vào tài liệu và cập nhật bảng này:",
    )
    add_styled_table(
        doc,
        ["Giai đoạn", "Nội dung công việc", "Trạng thái", "Ngày hoàn thành"],
        [
            ("Giai đoạn 1", "Tạo thư mục Drive iLingGO_TraCu và file DB_iLingGO_TraCu (4 bảng USERS, STUDENTS, CLASSES, ATTENDANCE)", "Hoàn thành", "23/12/2026"),
            ("Giai đoạn 2", "Mở Apps Script iLingGO_App, tạo Code.gs & Index.html, triển khai Web App kiểm tra kết nối", "Hoàn thành", "23/12/2026"),
            ("Giai đoạn 3", "Dựng cấu trúc mã nguồn chuẩn Frontend / Backend trên máy tính + script validate.mjs", "Hoàn thành", "23/12/2026"),
            ("Giai đoạn 4", "Bật Apps Script API, cài Node.js + clasp, đăng nhập và đẩy thành công 17 tệp lên iLingGO_App", "Hoàn thành", "23/12/2026"),
            ("Giai đoạn 5", "Hoàn thiện màn hình Đăng nhập chuẩn UX, mã hóa SHA-256, Session Token, Đổi mật khẩu & Phân quyền (phiên bản @5)", "Hoàn thành", "23/12/2026"),
            ("Giai đoạn 6", "Hoàn thiện chức năng Quản lý Lớp học (CLASSES) & Quản lý Học viên (STUDENTS)", "Tiếp theo", "Đang chờ thực hiện"),
            ("Giai đoạn 7", "Hoàn thiện chức năng Điểm danh hằng ngày (ATTENDANCE), lịch sử & xuất báo cáo", "Kế hoạch", "—"),
        ],
        [2.5, 8.3, 2.7, 3.1],
    )

    # ==========================================================================
    # PHỤ LỤC B: SỔ TAY LỆNH NHANH & XỬ LÝ SỰ CỐ
    # ==========================================================================
    add_phase_heading(doc, "PHỤ LỤC B", "Sổ tay lệnh nhanh & Cách xử lý lỗi thường gặp")

    add_step_heading(doc, "1. Các lệnh Node.js dùng hằng ngày (chạy trong d:\\PhanMemDiemDanhHocVien)")
    add_styled_table(
        doc,
        ["Câu lệnh", "Tác dụng"],
        [
            ("npm run validate", "Kiểm tra cú pháp toàn bộ tệp .gs và kiểm tra liên kết include() của .html trước khi đẩy"),
            ("npx clasp status", "Xem danh sách tệp sẽ được đẩy lên Apps Script (giúp phát hiện nếu bị ignore nhầm)"),
            ("npm run push", "Tự động chạy validate rồi đẩy code từ máy tính lên dự án iLingGO_App"),
            ("npm run push:force", "Đẩy code và ghi đè luôn appsscript.json mà không cần xác nhận thủ công"),
            ("npm run deploy", "Đẩy code mới nhất và xuất bản phiên bản mới lên đúng đường dẫn Web App cũ"),
            ("npm run pull", "Tải ngược mã nguồn từ Google Apps Script về máy (dùng khi bạn lỡ sửa trực tiếp trên web)"),
            ("npm run open", "Mở nhanh trang trình soạn thảo iLingGO_App trên trình duyệt"),
        ],
        [4.8, 11.8],
    )

    add_step_heading(doc, "2. 5 sự cố hay gặp nhất và cách xử lý nhanh")
    add_styled_table(
        doc,
        ["Tình huống / Lỗi gặp phải", "Nguyên nhân phổ biến", "Cách xử lý trong 1 phút"],
        [
            ("Sửa code và chạy push rồi nhưng mở link Web App vẫn thấy giao diện cũ", "Mới đẩy code lên bản nháp, chưa xuất bản phiên bản Web App mới", "Chạy npm run deploy (hoặc vào Apps Script → Triển khai → Quản lý → Sửa → Phiên bản mới)"),
            ("Mở link Drive / Apps Script không thấy dự án iLingGO_App", "Trình duyệt đang đăng nhập nhầm tài khoản Gmail khác", "Chuyển đúng sang tài khoản nguyenhuynhkithuat84tv@gmail.com rồi nhấn F5"),
            ("Chạy clasp push báo lỗi 'User has not enabled the Apps Script API'", "Chưa bật công tắc Google Apps Script API trên tài khoản Google", "Mở https://script.google.com/home/usersettings và bật Google Apps Script API"),
            ("Chạy clasp push báo 'Pushed 0 files' hoặc thiếu tệp", "Tệp .claspignore chặn nhầm thư mục src/", "Chạy npx clasp status để kiểm tra và đảm bảo không có dòng **/** trong .claspignore"),
            ("Lần đầu bấm nút trên Web App báo thiếu quyền truy cập Sheets", "Tài khoản chủ sở hữu chưa cấp quyền OAuth đọc/ghi Google Sheets", "Vào Apps Script, mở backend/Database.gs → chọn initDatabase → nhấn Chạy và bấm Cho phép"),
        ],
        [4.8, 5.2, 6.6],
    )

    add_callout(
        doc,
        "Cách tự động cập nhật lại quyển sổ tay Word này ở các giai đoạn sau",
        [
            "• Mã nguồn tạo hình minh họa nằm tại: scripts/generate_diagrams.py",
            "• Mã nguồn xuất tệp Word nằm tại: scripts/build_manual.py",
            "• Mỗi khi hoàn thành Giai đoạn 5, 6, 7..., chỉ cần bổ sung nội dung chương mới vào script và chạy lại lệnh để xuất ra bản Word cập nhật đồng nhất 100%!",
        ],
        kind="tip",
    )

    try:
        doc.save(OUT_DOCX)
        print("Saved Word manual:", OUT_DOCX)
    except PermissionError:
        alt_path = OUT_DOCX.replace(".docx", "_v1.1.docx")
        doc.save(alt_path)
        print("Primary file locked (open in Word). Saved updated manual:", alt_path)


if __name__ == "__main__":
    build_document()
