"""
Tạo bộ 5 hình ảnh minh họa chất lượng cao (tiếng Việt chuẩn dấu)
cho Sổ tay Quy trình Xây dựng Phần mềm Điểm Danh iLingGO Trà Cú.
"""
import os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = os.path.join(os.getcwd(), "docs", "images")
os.makedirs(OUT_DIR, exist_ok=True)

FONT_REG = r"C:\Windows\Fonts\segoeui.ttf"
FONT_BOLD = r"C:\Windows\Fonts\segoeuib.ttf"
FONT_MONO = r"C:\Windows\Fonts\consola.ttf" if os.path.exists(r"C:\Windows\Fonts\consola.ttf") else FONT_REG
FONT_MONOB = r"C:\Windows\Fonts\consolab.ttf" if os.path.exists(r"C:\Windows\Fonts\consolab.ttf") else FONT_BOLD


def fnt(size, bold=False, mono=False):
    path = (FONT_MONOB if bold else FONT_MONO) if mono else (FONT_BOLD if bold else FONT_REG)
    return ImageFont.truetype(path, size)


# Bảng màu đồng bộ
NAVY = "#1E3A8A"
BLUE = "#2563EB"
BLUE_LIGHT = "#EFF6FF"
BLUE_BORDER = "#BFDBFE"
EMERALD = "#059669"
EMERALD_LIGHT = "#ECFDF5"
EMERALD_BORDER = "#A7F3D0"
AMBER = "#D97706"
AMBER_LIGHT = "#FFFBEB"
AMBER_BORDER = "#FDE68A"
PURPLE = "#7C3AED"
PURPLE_LIGHT = "#F5F3FF"
PURPLE_BORDER = "#DDD6FE"
SLATE_900 = "#0F172A"
SLATE_700 = "#334155"
SLATE_500 = "#64748B"
SLATE_200 = "#E2E8F0"
SLATE_100 = "#F1F5F9"
BG = "#F8FAFC"
WHITE = "#FFFFFF"


def new_canvas(w=1600, h=900, title="", subtitle=""):
    img = Image.new("RGB", (w, h), BG)
    draw = ImageDraw.Draw(img)
    # Thanh tiêu đề trên cùng
    draw.rectangle([0, 0, w, 108], fill=NAVY)
    draw.rectangle([0, 108, w, 114], fill=BLUE)
    draw.text((48, 20), title, fill=WHITE, font=fnt(32, bold=True))
    if subtitle:
        draw.text((48, 64), subtitle, fill="#CBD5E1", font=fnt(20))
    # Nhãn thương hiệu góc phải
    badge_text = "iLingGO Trà Cú"
    bw = draw.textlength(badge_text, font=fnt(20, bold=True)) + 36
    draw.rounded_rectangle([w - bw - 48, 30, w - 48, 76], radius=22, fill=BLUE)
    draw.text((w - bw - 30, 39), badge_text, fill=WHITE, font=fnt(20, bold=True))
    return img, draw


def card(draw, box, fill=WHITE, outline=SLATE_200, radius=18, width=2):
    x1, y1, x2, y2 = box
    # Đổ bóng nhẹ
    draw.rounded_rectangle([x1 + 4, y1 + 6, x2 + 4, y2 + 6], radius=radius, fill="#E2E8F0")
    draw.rounded_rectangle([x1, y1, x2, y2], radius=radius, fill=fill, outline=outline, width=width)


def pill(draw, x, y, text, fill, text_color=WHITE, font_size=18, bold=True, mono=False):
    font = fnt(font_size, bold=bold, mono=mono)
    tw = draw.textlength(text, font=font)
    h = font_size + 16
    w = tw + 28
    draw.rounded_rectangle([x, y, x + w, y + h], radius=h // 2, fill=fill)
    draw.text((x + 14, y + 6), text, fill=text_color, font=font)
    return w, h


def arrow_right(draw, x1, y, x2, color=BLUE, label="", label_bg=WHITE):
    draw.line([x1, y, x2 - 14, y], fill=color, width=5)
    draw.polygon([(x2, y), (x2 - 18, y - 11), (x2 - 18, y + 11)], fill=color)
    if label:
        font = fnt(16, bold=True, mono=True)
        tw = draw.textlength(label, font=font)
        mx = (x1 + x2) / 2
        draw.rounded_rectangle([mx - tw / 2 - 10, y - 34, mx + tw / 2 + 10, y - 6], radius=8, fill=label_bg, outline=color, width=2)
        draw.text((mx - tw / 2, y - 30), label, fill=color, font=font)


def arrow_both(draw, x1, y, x2, color=EMERALD, label="", label_bg=WHITE):
    draw.line([x1 + 14, y, x2 - 14, y], fill=color, width=5)
    draw.polygon([(x1, y), (x1 + 18, y - 11), (x1 + 18, y + 11)], fill=color)
    draw.polygon([(x2, y), (x2 - 18, y - 11), (x2 - 18, y + 11)], fill=color)
    if label:
        font = fnt(16, bold=True)
        tw = draw.textlength(label, font=font)
        mx = (x1 + x2) / 2
        draw.rounded_rectangle([mx - tw / 2 - 10, y - 34, mx + tw / 2 + 10, y - 6], radius=8, fill=label_bg, outline=color, width=2)
        draw.text((mx - tw / 2, y - 30), label, fill=color, font=font)


def arrow_down(draw, x, y1, y2, color=PURPLE, label=""):
    draw.line([x, y1, x, y2 - 14], fill=color, width=5)
    draw.polygon([(x, y2), (x - 11, y2 - 18), (x + 11, y2 - 18)], fill=color)
    if label:
        font = fnt(16, bold=True, mono=True)
        tw = draw.textlength(label, font=font)
        my = (y1 + y2) / 2
        draw.rounded_rectangle([x + 14, my - 15, x + 14 + tw + 20, my + 15], radius=8, fill=WHITE, outline=color, width=2)
        draw.text((x + 24, my - 11), label, fill=color, font=font)


def draw_lines(draw, x, y, lines, font_size=19, color=SLATE_700, line_gap=32, bullet="• "):
    font = fnt(font_size)
    cy = y
    for line in lines:
        draw.text((x, cy), f"{bullet}{line}", fill=color, font=font)
        cy += line_gap
    return cy


# ==============================================================================
# HÌNH 1: KIẾN TRÚC TỔNG THỂ HỆ THỐNG
# ==============================================================================
def make_fig1():
    img, draw = new_canvas(
        1600, 900,
        "HÌNH 1: KIẾN TRÚC TỔNG THỂ HỆ THỐNG iLingGO TRÀ CÚ",
        "Cách máy tính cục bộ, Google Apps Script, Google Sheets và Web App kết nối với nhau"
    )

    # Box 1: Máy tính cục bộ
    b1 = (48, 170, 470, 560)
    card(draw, b1, fill=WHITE, outline=BLUE_BORDER, width=3)
    draw.rounded_rectangle([48, 170, 470, 232], radius=16, fill=BLUE)
    draw.rectangle([48, 212, 470, 232], fill=BLUE)
    draw.text((70, 184), "1. MÁY TÍNH CỤC BỘ (DEV)", fill=WHITE, font=fnt(22, bold=True))
    pill(draw, 70, 250, "d:\\PhanMemDiemDanhHocVien", BLUE_LIGHT, NAVY, 16, bold=True, mono=True)
    draw_lines(draw, 70, 305, [
        "src/backend/ (7 tệp .gs)",
        "src/frontend/ (9 tệp .html)",
        "scripts/validate.mjs",
        "Node.js + công cụ clasp",
        "Quản lý lịch sử bằng Git"
    ], font_size=20, line_gap=40)
    draw.rounded_rectangle([70, 505, 448, 542], radius=8, fill=SLATE_100)
    draw.text((84, 513), "Nơi bạn viết & kiểm tra mã nguồn", fill=SLATE_700, font=fnt(17, bold=True))

    # Box 2: Google Apps Script
    b2 = (590, 170, 1020, 560)
    card(draw, b2, fill=WHITE, outline=PURPLE_BORDER, width=3)
    draw.rounded_rectangle([590, 170, 1020, 232], radius=16, fill=PURPLE)
    draw.rectangle([590, 212, 1020, 232], fill=PURPLE)
    draw.text((612, 184), "2. GOOGLE APPS SCRIPT", fill=WHITE, font=fnt(22, bold=True))
    pill(draw, 612, 250, "Dự án: iLingGO_App", PURPLE_LIGHT, PURPLE, 17, bold=True)
    draw_lines(draw, 612, 305, [
        "Lưu mã nguồn trên đám mây",
        "Gắn liền file DB_iLingGO_TraCu",
        "Xử lý đăng nhập & điểm danh",
        "Ghép Index.html qua include()",
        "Phát hành Web App miễn phí"
    ], font_size=20, line_gap=40)
    draw.rounded_rectangle([612, 505, 998, 542], radius=8, fill=PURPLE_LIGHT)
    draw.text((626, 513), "Máy chủ xử lý logic (Serverless)", fill=PURPLE, font=fnt(17, bold=True))

    # Box 3: Google Sheets
    b3 = (1140, 170, 1552, 560)
    card(draw, b3, fill=WHITE, outline=EMERALD_BORDER, width=3)
    draw.rounded_rectangle([1140, 170, 1552, 232], radius=16, fill=EMERALD)
    draw.rectangle([1140, 212, 1552, 232], fill=EMERALD)
    draw.text((1162, 184), "3. GOOGLE SHEETS (CSDL)", fill=WHITE, font=fnt(22, bold=True))
    pill(draw, 1162, 250, "Thư mục Drive: iLingGO_TraCu", EMERALD_LIGHT, EMERALD, 16, bold=True)
    draw_lines(draw, 1162, 305, [
        "File: DB_iLingGO_TraCu",
        "Bảng USERS (Tài khoản)",
        "Bảng CLASSES (Lớp học)",
        "Bảng STUDENTS (Học viên)",
        "Bảng ATTENDANCE (Điểm danh)"
    ], font_size=20, line_gap=40)
    draw.rounded_rectangle([1162, 505, 1530, 542], radius=8, fill=EMERALD_LIGHT)
    draw.text((1176, 513), "Cơ sở dữ liệu trực tuyến 100%", fill=EMERALD, font=fnt(17, bold=True))

    # Mũi tên giữa 1 -> 2 và 2 <-> 3
    arrow_right(draw, 474, 365, 586, color=BLUE, label="npm run push")
    arrow_both(draw, 1024, 365, 1136, color=EMERALD, label="Đọc / Ghi")

    # Box 4: Web App ở dưới
    b4 = (330, 650, 1280, 848)
    card(draw, b4, fill=AMBER_LIGHT, outline=AMBER, width=3)
    draw.rounded_rectangle([330, 650, 1280, 704], radius=16, fill=AMBER)
    draw.rectangle([330, 686, 1280, 704], fill=AMBER)
    draw.text((356, 662), "4. GIAO DIỆN WEB APP (NGƯỜI DÙNG CUỐI — MÁY TÍNH & ĐIỆN THOẠI)", fill=WHITE, font=fnt(22, bold=True))
    draw.text((356, 722), "Đường dẫn chạy ứng dụng:  https://script.google.com/macros/s/AKfycbx1Ga4.../exec", fill=SLATE_900, font=fnt(19, bold=True, mono=True))
    draw.text((356, 762), "• Quyền truy cập: Bất kỳ ai có tài khoản Google   • Thực thi dưới dạng: Tài khoản chủ sở hữu", fill=SLATE_700, font=fnt(19))
    draw.text((356, 798), "• Giáo viên / Quản trị viên chỉ cần mở link trên trình duyệt để đăng nhập và điểm danh — không cần cài app.", fill=SLATE_700, font=fnt(19))

    arrow_down(draw, 805, 564, 646, color=PURPLE, label="npm run deploy")

    img.save(os.path.join(OUT_DIR, "fig1_kien_truc_tong_the.png"))


# ==============================================================================
# HÌNH 2: GIAI ĐOẠN 1 - GOOGLE DRIVE & GOOGLE SHEETS
# ==============================================================================
def make_fig2():
    img, draw = new_canvas(
        1600, 880,
        "HÌNH 2: GIAI ĐOẠN 1 — TẠO THƯ MỤC GOOGLE DRIVE & 4 BẢNG GOOGLE SHEETS",
        "Minh họa thao tác tạo thư mục iLingGO_TraCu và cơ sở dữ liệu DB_iLingGO_TraCu"
    )

    # Cột trái: Google Drive mockup
    card(draw, (48, 155, 570, 830), fill=WHITE, outline=SLATE_200, width=2)
    draw.rounded_rectangle([48, 155, 570, 212], radius=16, fill=SLATE_100)
    draw.rectangle([48, 195, 570, 212], fill=SLATE_100)
    draw.text((70, 170), "Google Drive — drive.google.com", fill=SLATE_900, font=fnt(21, bold=True))

    # Nút + Mới
    draw.rounded_rectangle([76, 236, 216, 290], radius=14, fill=BLUE)
    draw.text((104, 250), "+ Mới", fill=WHITE, font=fnt(22, bold=True))
    draw.text((236, 250), "← Bước 1.1: Tạo thư mục", fill=BLUE, font=fnt(19, bold=True))

    # Menu dropdown giả lập
    card(draw, (76, 306, 496, 446), fill=WHITE, outline=BLUE, width=2, radius=12)
    draw.rounded_rectangle([84, 316, 488, 364], radius=8, fill=BLUE_LIGHT)
    draw.text((100, 326), "1. Thư mục mới  →  iLingGO_TraCu", fill=NAVY, font=fnt(18, bold=True))
    draw.line([92, 376, 480, 376], fill=SLATE_200, width=2)
    draw.rounded_rectangle([84, 386, 488, 434], radius=8, fill=EMERALD_LIGHT)
    draw.text((100, 396), "2. Google Trang tính  →  DB_iLingGO_TraCu", fill=EMERALD, font=fnt(17, bold=True))

    # Nội dung bên trong thư mục
    draw.text((76, 476), "Drive của tôi  >  iLingGO_TraCu", fill=SLATE_700, font=fnt(20, bold=True))
    draw.line([76, 510, 540, 510], fill=SLATE_200, width=2)

    card(draw, (76, 530, 540, 622), fill=EMERALD_LIGHT, outline=EMERALD, width=2, radius=12)
    draw.rounded_rectangle([94, 550, 146, 602], radius=8, fill=EMERALD)
    draw.text((108, 560), "X", fill=WHITE, font=fnt(24, bold=True))
    draw.text((164, 548), "DB_iLingGO_TraCu", fill=SLATE_900, font=fnt(21, bold=True))
    draw.text((164, 580), "Google Trang tính • Cơ sở dữ liệu chính", fill=SLATE_700, font=fnt(16))

    # Hộp ghi chú quan trọng
    draw.rounded_rectangle([76, 654, 540, 800], radius=12, fill=AMBER_LIGHT, outline=AMBER, width=2)
    draw.text((96, 670), "LƯU Ý DỄ NHẦM LẪN:", fill=AMBER, font=fnt(18, bold=True))
    draw.text((96, 702), "Trong thư mục này CHỈ thấy 1 file", fill=SLATE_900, font=fnt(18))
    draw.text((96, 730), "DB_iLingGO_TraCu. Mã nguồn Apps Script", fill=SLATE_900, font=fnt(18))
    draw.text((96, 758), "được Google gắn ngầm bên trong file này!", fill=SLATE_900, font=fnt(18, bold=True))

    # Cột phải: Google Sheets mockup
    card(draw, (615, 155, 1552, 830), fill=WHITE, outline=EMERALD_BORDER, width=3)
    draw.rounded_rectangle([615, 155, 1552, 212], radius=16, fill=EMERALD)
    draw.rectangle([615, 195, 1552, 212], fill=EMERALD)
    draw.text((640, 170), "Google Trang tính — DB_iLingGO_TraCu", fill=WHITE, font=fnt(22, bold=True))

    # Thanh menu Google Sheets
    draw.rectangle([617, 212, 1550, 260], fill=SLATE_100)
    menus = ["Tệp", "Chỉnh sửa", "Xem", "Chèn", "Định dạng", "Dữ liệu", "Công cụ"]
    mx = 636
    for m in menus:
        draw.text((mx, 224), m, fill=SLATE_700, font=fnt(17))
        mx += draw.textlength(m, font=fnt(17)) + 18
    # Highlight "Tiện ích mở rộng"
    ext_text = "Tiện ích mở rộng"
    ew = draw.textlength(ext_text, font=fnt(17, bold=True)) + 22
    draw.rounded_rectangle([mx - 4, 217, mx + ew, 255], radius=8, fill=BLUE)
    draw.text((mx + 7, 224), ext_text, fill=WHITE, font=fnt(17, bold=True))
    draw.text((mx + ew + 10, 225), "← Mở Apps Script", fill=BLUE, font=fnt(16, bold=True))

    # Bảng lưới mẫu dòng tiêu đề của từng sheet
    draw.text((642, 282), "Cấu trúc tiêu đề cột chuẩn (dòng 1) cho 4 trang tính:", fill=NAVY, font=fnt(21, bold=True))

    sheets_info = [
        ("USERS", "Tài khoản đăng nhập", ["UserID", "Username", "Password", "FullName", "Role", "Status"], BLUE),
        ("CLASSES", "Danh sách lớp học", ["ClassID", "ClassName", "TeacherID", "Schedule", "Room", "Status"], PURPLE),
        ("STUDENTS", "Hồ sơ học viên", ["StudentID", "FullName", "DOB", "ParentPhone", "ClassID", "Status"], EMERALD),
        ("ATTENDANCE", "Dữ liệu điểm danh", ["AttendanceID", "Date", "ClassID", "StudentID", "Status", "Note", "MarkedBy", "Timestamp"], AMBER),
    ]

    sy = 326
    for sname, sdesc, cols, col_color in sheets_info:
        draw.rounded_rectangle([642, sy, 1525, sy + 92], radius=12, fill=BG, outline=SLATE_200, width=2)
        pill(draw, 656, sy + 12, sname, col_color, WHITE, 16, bold=True, mono=True)
        draw.text((825, sy + 17), sdesc, fill=SLATE_700, font=fnt(18, bold=True))
        cx = 656
        for c in cols:
            cw = draw.textlength(c, font=fnt(14, mono=True)) + 16
            draw.rounded_rectangle([cx, sy + 52, cx + cw, sy + 80], radius=6, fill=WHITE, outline=SLATE_200, width=1)
            draw.text((cx + 8, sy + 58), c, fill=SLATE_900, font=fnt(14, mono=True))
            cx += cw + 7
        sy += 106

    # Thanh tab dưới cùng của Google Sheets
    draw.rectangle([617, 766, 1550, 828], fill=SLATE_100)
    draw.text((642, 784), "+   ≡", fill=SLATE_700, font=fnt(22, bold=True))
    tabs = [("USERS", True), ("STUDENTS", False), ("CLASSES", False), ("ATTENDANCE", False)]
    tx = 720
    for tname, active in tabs:
        tw = draw.textlength(tname, font=fnt(18, bold=True)) + 36
        draw.rounded_rectangle(
            [tx, 774, tx + tw, 820],
            radius=8,
            fill=WHITE if active else "#E2E8F0",
            outline=EMERALD if active else SLATE_200,
            width=2 if active else 1,
        )
        draw.text((tx + 18, 785), tname, fill=EMERALD if active else SLATE_700, font=fnt(18, bold=True))
        tx += tw + 12
    draw.text((tx + 12, 786), "← 4 tab cần tạo ở Bước 1.2", fill=EMERALD, font=fnt(17, bold=True))

    img.save(os.path.join(OUT_DIR, "fig2_drive_va_sheets.png"))


# ==============================================================================
# HÌNH 3: GIAI ĐOẠN 2 - APPS SCRIPT & TRIỂN KHAI WEB APP
# ==============================================================================
def make_fig3():
    img, draw = new_canvas(
        1600, 880,
        "HÌNH 3: GIAI ĐOẠN 2 — TRÌNH SOẠN THẢO APPS SCRIPT & TRIỂN KHAI WEB APP",
        "Tạo Code.gs, Index.html, kiểm tra hàm doGet() và xuất bản ứng dụng web"
    )

    # Khung trái: Giao diện Apps Script Editor
    card(draw, (48, 155, 930, 830), fill=WHITE, outline=SLATE_200, width=2)
    # Topbar Apps Script
    draw.rounded_rectangle([48, 155, 930, 220], radius=16, fill=SLATE_100)
    draw.rectangle([48, 200, 930, 220], fill=SLATE_100)
    draw.text((74, 174), "iLingGO_App", fill=NAVY, font=fnt(24, bold=True))
    draw.text((250, 179), "(Đổi từ 'Dự án không có tiêu đề')", fill=SLATE_500, font=fnt(17))
    # Nút Triển khai
    draw.rounded_rectangle([760, 166, 906, 208], radius=10, fill=BLUE)
    draw.text((786, 176), "Triển khai", fill=WHITE, font=fnt(18, bold=True))
    draw.polygon([(884, 184), (896, 184), (890, 193)], fill=WHITE)

    # Cột Files bên trái
    draw.rectangle([50, 220, 290, 828], fill="#F8FAFC")
    draw.line([290, 220, 290, 828], fill=SLATE_200, width=2)
    draw.text((70, 240), "Tệp (Files)", fill=SLATE_900, font=fnt(20, bold=True))
    draw.rounded_rectangle([240, 236, 274, 270], radius=8, fill=BLUE_LIGHT, outline=BLUE, width=2)
    draw.text((250, 238), "+", fill=BLUE, font=fnt(22, bold=True))

    draw.rounded_rectangle([64, 290, 276, 336], radius=8, fill=BLUE_LIGHT)
    draw.text((80, 302), "Code.gs", fill=NAVY, font=fnt(18, bold=True, mono=True))
    draw.rounded_rectangle([64, 348, 276, 394], radius=8, fill=WHITE, outline=SLATE_200, width=1)
    draw.text((80, 360), "Index.html", fill=EMERALD, font=fnt(18, bold=True, mono=True))

    draw.rounded_rectangle([64, 425, 276, 560], radius=10, fill=EMERALD_LIGHT, outline=EMERALD, width=2)
    draw.text((76, 438), "Nhấn dấu (+):", fill=EMERALD, font=fnt(17, bold=True))
    draw.text((76, 468), "• Chọn HTML", fill=SLATE_900, font=fnt(17))
    draw.text((76, 496), "• Đặt tên: Index", fill=SLATE_900, font=fnt(17))
    draw.text((76, 524), "→ Tạo Index.html", fill=SLATE_900, font=fnt(17, bold=True))

    # Vùng soạn thảo code
    draw.rounded_rectangle([310, 240, 906, 286], radius=8, fill=SLATE_100)
    draw.text((326, 251), "[Lưu Ctrl+S]   |   [Chạy]   |   [Gỡ lỗi]   |   Hàm: doGet", fill=SLATE_700, font=fnt(17, bold=True))

    code_box = (310, 304, 906, 595)
    draw.rounded_rectangle(code_box, radius=12, fill="#0F172A")
    code_lines = [
        ("1  ", "function doGet() {", "#93C5FD"),
        ("2  ", "  return HtmlService.createHtmlOutput(", "#E2E8F0"),
        ("3  ", "    '<h1>iLingGO Trà Cú</h1>' +", "#86EFAC"),
        ("4  ", "    '<p>Ứng dụng đã kết nối!</p>'", "#86EFAC"),
        ("5  ", "  );", "#E2E8F0"),
        ("6  ", "}", "#93C5FD"),
    ]
    cy = 332
    for ln, txt, col in code_lines:
        draw.text((332, cy), ln, fill="#64748B", font=fnt(19, mono=True))
        draw.text((374, cy), txt, fill=col, font=fnt(19, mono=True))
        cy += 38

    # Ghi chú bên dưới code
    draw.rounded_rectangle([310, 620, 906, 804], radius=12, fill=BLUE_LIGHT, outline=BLUE_BORDER, width=2)
    draw.text((330, 636), "3 CÁCH MỞ LẠI NƠI LƯU TRỮ MÃ NGUỒN TRÊN WEB:", fill=NAVY, font=fnt(18, bold=True))
    draw_lines(draw, 330, 672, [
        "Từ Google Sheets DB_iLingGO_TraCu → Tiện ích mở rộng → Apps Script",
        "Vào trang quản lý chung: https://script.google.com/home",
        "Mở thẳng link dự án iLingGO_App đã lưu dấu trang (Bookmark)"
    ], font_size=17, line_gap=38)

    # Khung phải: Hộp thoại Triển khai Web App
    card(draw, (975, 155, 1552, 830), fill=WHITE, outline=BLUE, width=3)
    draw.rounded_rectangle([975, 155, 1552, 220], radius=16, fill=BLUE)
    draw.rectangle([975, 200, 1552, 220], fill=BLUE)
    draw.text((1000, 174), "Hộp thoại: Lần triển khai mới", fill=WHITE, font=fnt(22, bold=True))

    fields = [
        ("1. Chọn loại (nhấn biểu tượng bánh răng)", "Ứng dụng web (Web app)", BLUE_LIGHT, NAVY),
        ("2. Mô tả phiên bản", "v1 - Kiểm tra kết nối ban đầu", SLATE_100, SLATE_700),
        ("3. Thực thi dưới dạng (Execute as)", "Tôi (nguyenhuynhkithuat84tv@gmail.com)", SLATE_100, SLATE_700),
        ("4. Người có quyền truy cập (Who has access)", "Bất kỳ ai có tài khoản Google", EMERALD_LIGHT, EMERALD),
    ]
    fy = 248
    for label, val, bg_c, tx_c in fields:
        draw.text((1000, fy), label, fill=SLATE_700, font=fnt(17, bold=True))
        draw.rounded_rectangle([1000, fy + 28, 1524, fy + 74], radius=10, fill=bg_c, outline=SLATE_200, width=2)
        draw.text((1018, fy + 40), val, fill=tx_c, font=fnt(17, bold=True))
        fy += 96

    # Nút Triển khai
    draw.rounded_rectangle([1340, 646, 1524, 696], radius=10, fill=BLUE)
    draw.text((1382, 659), "Triển khai", fill=WHITE, font=fnt(20, bold=True))

    # Kết quả URL
    draw.rounded_rectangle([1000, 718, 1524, 806], radius=12, fill=EMERALD_LIGHT, outline=EMERALD, width=2)
    draw.text((1018, 730), "KẾT QUẢ: Đường dẫn Web App chính thức (hoạt động)", fill=EMERALD, font=fnt(17, bold=True))
    draw.text((1018, 762), "https://script.google.com/macros/s/.../exec", fill=SLATE_900, font=fnt(17, bold=True, mono=True))

    img.save(os.path.join(OUT_DIR, "fig3_apps_script_deploy.png"))


# ==============================================================================
# HÌNH 4: GIAI ĐOẠN 3 - CẤU TRÚC THƯ MỤC FRONTEND / BACKEND
# ==============================================================================
def make_fig4():
    img, draw = new_canvas(
        1600, 920,
        "HÌNH 4: GIAI ĐOẠN 3 — CẤU TRÚC THƯ MỤC CHUẨN FRONTEND / BACKEND",
        "Tổ chức mã nguồn sạch sẽ trong d:\\PhanMemDiemDanhHocVien và cơ chế ghép giao diện include()"
    )

    # Trái: Cây thư mục
    card(draw, (48, 150, 820, 875), fill=WHITE, outline=SLATE_200, width=2)
    draw.rounded_rectangle([48, 150, 820, 208], radius=16, fill=NAVY)
    draw.rectangle([48, 190, 820, 208], fill=NAVY)
    draw.text((72, 166), "Cây thư mục: d:\\PhanMemDiemDanhHocVien", fill=WHITE, font=fnt(21, bold=True))

    tree_rows = [
        ("PhanMemDiemDanhHocVien/", SLATE_900, True, ""),
        ("├── .clasp.json", AMBER, True, "Gắn scriptId iLingGO_App"),
        ("├── .claspignore", AMBER, False, "Bỏ qua file không đẩy lên web"),
        ("├── package.json", AMBER, True, "Chứa lệnh validate, push, deploy"),
        ("├── docs/DATABASE_SCHEMA.md", SLATE_500, False, "Tài liệu 4 bảng dữ liệu"),
        ("├── scripts/validate.mjs", PURPLE, True, "Kiểm tra cú pháp trước khi push"),
        ("└── src/  (rootDir đẩy lên Apps Script)", NAVY, True, ""),
        ("    ├── appsscript.json", AMBER, False, "Timezone VN, runtime V8"),
        ("    ├── backend/  (Xử lý dữ liệu .gs)", BLUE, True, ""),
        ("    │   ├── Config.gs & Database.gs", BLUE, False, "Cấu hình + initDatabase()"),
        ("    │   ├── Code.gs", BLUE, True, "doGet(), include(), pingServer()"),
        ("    │   ├── AuthService.gs", BLUE, False, "Đăng nhập bảng USERS"),
        ("    │   ├── ClassService.gs", BLUE, False, "Quản lý lớp (CLASSES)"),
        ("    │   ├── StudentService.gs", BLUE, False, "Quản lý học viên (STUDENTS)"),
        ("    │   └── AttendanceService.gs", BLUE, False, "Lưu & tra cứu điểm danh"),
        ("    └── frontend/  (Giao diện .html)", EMERALD, True, ""),
        ("        ├── Index.html", EMERALD, True, "Khung giao diện chính"),
        ("        ├── styles/Styles.html", EMERALD, False, "CSS định dạng giao diện"),
        ("        ├── components/Navbar.html", EMERALD, False, "Thanh menu điều hướng"),
        ("        ├── pages/ (4 màn hình)", EMERALD, False, "Login, Attendance, Classes, Students"),
        ("        └── scripts/ (Api.html, App.html)", EMERALD, False, "Gọi Backend & điều khiển UI"),
    ]
    ty = 224
    for text, color, bold, note in tree_rows:
        draw.text((70, ty), text, fill=color, font=fnt(17, bold=bold, mono=True))
        if note:
            draw.text((512, ty + 1), note, fill=SLATE_500, font=fnt(15))
        ty += 30

    # Phải: Cơ chế ghép giao diện include()
    card(draw, (860, 150, 1552, 875), fill=WHITE, outline=EMERALD_BORDER, width=3)
    draw.rounded_rectangle([860, 150, 1552, 208], radius=16, fill=EMERALD)
    draw.rectangle([860, 190, 1552, 208], fill=EMERALD)
    draw.text((884, 166), "Cách Frontend & Backend kết hợp khi chạy Web App", fill=WHITE, font=fnt(20, bold=True))

    # Step A
    card(draw, (894, 238, 1518, 344), fill=BLUE_LIGHT, outline=BLUE, width=2, radius=12)
    draw.text((914, 250), "1. Người dùng mở link Web App (/exec)", fill=NAVY, font=fnt(19, bold=True))
    draw.text((914, 282), "Apps Script chạy hàm doGet() trong backend/Code.gs", fill=SLATE_700, font=fnt(17))
    draw.text((914, 308), "→ Tải mẫu giao diện chính: frontend/Index.html", fill=BLUE, font=fnt(17, bold=True, mono=True))

    arrow_down(draw, 1206, 348, 396, color=BLUE)

    # Step B
    card(draw, (894, 400, 1518, 636), fill=EMERALD_LIGHT, outline=EMERALD, width=2, radius=12)
    draw.text((914, 414), "2. Index.html tự động ghép các tệp con qua include()", fill=EMERALD, font=fnt(19, bold=True))
    pills = [
        ("frontend/styles/Styles.html", "CSS giao diện"),
        ("frontend/components/Navbar.html", "Thanh menu"),
        ("frontend/pages/*.html", "4 trang chức năng"),
        ("frontend/scripts/Api.html + App.html", "Logic JS trình duyệt"),
    ]
    py = 454
    for pfile, pdesc in pills:
        draw.rounded_rectangle([914, py, 1280, py + 34], radius=8, fill=WHITE, outline=EMERALD_BORDER, width=1)
        draw.text((926, py + 6), pfile, fill=SLATE_900, font=fnt(15, bold=True, mono=True))
        draw.text((1296, py + 6), f"({pdesc})", fill=SLATE_700, font=fnt(16))
        py += 43

    arrow_down(draw, 1206, 640, 688, color=EMERALD)

    # Step C
    card(draw, (894, 692, 1518, 842), fill=PURPLE_LIGHT, outline=PURPLE, width=2, radius=12)
    draw.text((914, 706), "3. Giao diện gọi Backend an toàn qua Api.call()", fill=PURPLE, font=fnt(19, bold=True))
    draw.text((914, 738), "Ví dụ: await Api.call('apiLogin', user, pass)", fill=SLATE_900, font=fnt(17, bold=True, mono=True))
    draw.text((914, 770), "→ Gọi thẳng hàm trong backend/*.gs → Đọc/Ghi Google Sheets", fill=SLATE_700, font=fnt(17))
    draw.text((914, 800), "Lợi ích: Dễ đọc, dễ sửa từng module, không dồn hàng nghìn dòng vào 1 file!", fill=NAVY, font=fnt(16, bold=True))

    img.save(os.path.join(OUT_DIR, "fig4_cau_truc_thu_muc.png"))


# ==============================================================================
# HÌNH 5: GIAI ĐOẠN 4 - CÀI ĐẶT CLASP & QUY TRÌNH LÀM VIỆC HẰNG NGÀY
# ==============================================================================
def make_fig5():
    img, draw = new_canvas(
        1600, 880,
        "HÌNH 5: GIAI ĐOẠN 4 — THIẾT LẬP CLASP & QUY TRÌNH LÀM VIỆC HẰNG NGÀY",
        "Các lệnh chuẩn để đồng bộ code từ máy tính lên Google Apps Script chỉ trong vài giây"
    )

    # Phần 1: Thiết lập 1 lần duy nhất
    card(draw, (48, 150, 1552, 460), fill=WHITE, outline=BLUE_BORDER, width=3)
    draw.rounded_rectangle([48, 150, 1552, 206], radius=16, fill=NAVY)
    draw.rectangle([48, 188, 1552, 206], fill=NAVY)
    draw.text((74, 164), "PHẦN A — THIẾT LẬP MÔI TRƯỜNG (CHỈ CẦN LÀM 1 LẦN DUY NHẤT)", fill=WHITE, font=fnt(21, bold=True))

    setup_steps = [
        ("1", "Bật Apps Script API", "Vào script.google.com\n/home/usersettings\n→ Bật API = ON", BLUE),
        ("2", "Cài gói Node.js", "Chạy lệnh:\nnpm install\n(cài @google/clasp)", PURPLE),
        ("3", "Đăng nhập Google", "Chạy lệnh:\nnpm run clasp:login\n→ Chọn đúng Gmail", EMERALD),
        ("4", "Đẩy code lên web", "Chạy lệnh:\nnpx clasp push --force\n→ Đồng bộ 17 tệp", AMBER),
        ("5", "Tạo 4 tiêu đề CSDL", "Mở Database.gs\n→ Chọn initDatabase\n→ Nhấn Chạy (Run)", NAVY),
    ]

    sx = 74
    w_box = 266
    gap = 30
    for idx, (num, title, desc, col) in enumerate(setup_steps):
        draw.rounded_rectangle([sx, 232, sx + w_box, 434], radius=14, fill=BG, outline=col, width=2)
        draw.ellipse([sx + 16, 246, sx + 56, 286], fill=col)
        draw.text((sx + 29, 251), num, fill=WHITE, font=fnt(22, bold=True))
        draw.text((sx + 68, 254), title, fill=SLATE_900, font=fnt(18, bold=True))
        dy = 304
        for ln in desc.split("\n"):
            is_cmd = ln.startswith("npm ") or ln.startswith("npx ")
            draw.text((sx + 18, dy), ln, fill=col if is_cmd else SLATE_700, font=fnt(16, bold=is_cmd, mono=is_cmd))
            dy += 30
        if idx < len(setup_steps) - 1:
            arrow_right(draw, sx + w_box + 2, 333, sx + w_box + gap - 2, color=SLATE_500)
        sx += w_box + gap

    # Phần 2: Vòng lặp làm việc hằng ngày
    card(draw, (48, 500, 1552, 835), fill=WHITE, outline=EMERALD_BORDER, width=3)
    draw.rounded_rectangle([48, 500, 1552, 556], radius=16, fill=EMERALD)
    draw.rectangle([48, 538, 1552, 556], fill=EMERALD)
    draw.text((74, 514), "PHẦN B — QUY TRÌNH LÀM VIỆC HẰNG NGÀY KHI THÊM TÍNH NĂNG MỚI", fill=WHITE, font=fnt(21, bold=True))

    daily_steps = [
        ("BƯỚC 1", "Sửa code trên máy", "Chỉnh tệp trong\nsrc/backend/ hoặc\nsrc/frontend/", BLUE, BLUE_LIGHT),
        ("BƯỚC 2", "Kiểm tra lỗi", "npm run validate\nKiểm tra cú pháp .gs\nvà link include()", PURPLE, PURPLE_LIGHT),
        ("BƯỚC 3", "Đẩy lên Apps Script", "npm run push\nTự động kiểm tra và\nđồng bộ lên iLingGO_App", EMERALD, EMERALD_LIGHT),
        ("BƯỚC 4", "Cập nhật Web App", "npm run deploy\nXuất bản bản mới trên\nđúng link /exec cũ!", AMBER, AMBER_LIGHT),
    ]

    dx = 74
    dw = 334
    dgap = 38
    for idx, (tag, title, desc, col, bgc) in enumerate(daily_steps):
        draw.rounded_rectangle([dx, 582, dx + dw, 762], radius=14, fill=bgc, outline=col, width=2)
        pill(draw, dx + 16, 596, tag, col, WHITE, 15, bold=True)
        draw.text((dx + 122, 600), title, fill=SLATE_900, font=fnt(19, bold=True))
        dy = 648
        for ln in desc.split("\n"):
            is_cmd = ln.startswith("npm ")
            draw.text((dx + 18, dy), ln, fill=col if is_cmd else SLATE_700, font=fnt(17, bold=is_cmd, mono=is_cmd))
            dy += 32
        if idx < len(daily_steps) - 1:
            arrow_right(draw, dx + dw + 3, 672, dx + dw + dgap - 3, color=col)
        dx += dw + dgap

    draw.rounded_rectangle([74, 778, 1526, 818], radius=10, fill=SLATE_100)
    draw.text(
        (94, 787),
        "Mẹo: Luôn chạy  npx clasp status  nếu nghi ngờ thiếu tệp, và đảm bảo .claspignore không chặn nhầm thư mục src/.",
        fill=NAVY,
        font=fnt(17, bold=True),
    )

    img.save(os.path.join(OUT_DIR, "fig5_quy_trinh_dong_bo_clasp.png"))


# ==============================================================================
# HÌNH 6: GIAI ĐOẠN 5 - LUỒNG ĐĂNG NHẬP, PHIÊN LÀM VIỆC & PHÂN QUYỀN UX
# ==============================================================================
def make_fig6():
    img, draw = new_canvas(
        1600, 900,
        "HÌNH 6: GIAI ĐOẠN 5 — ĐĂNG NHẬP, BẢO MẬT PHIÊN & PHÂN QUYỀN UX",
        "Tách biệt hoàn toàn màn hình Login khỏi App Shell, mã hóa SHA-256, Session Token và phân quyền"
    )

    # Cột trái: Mockup Màn hình Đăng nhập chuẩn UX
    card(draw, (48, 150, 540, 845), fill=WHITE, outline=BLUE_BORDER, width=3)
    draw.rounded_rectangle([48, 150, 540, 206], radius=16, fill=BLUE)
    draw.rectangle([48, 188, 540, 206], fill=BLUE)
    draw.text((70, 165), "1. #screen-login (Khi chưa đăng nhập)", fill=WHITE, font=fnt(20, bold=True))

    # Thẻ Login giả lập bên trong
    card(draw, (86, 234, 502, 742), fill=BG, outline=SLATE_200, width=2, radius=16)
    draw.rounded_rectangle([264, 254, 324, 314], radius=14, fill=NAVY)
    draw.text((281, 266), "iL", fill=WHITE, font=fnt(26, bold=True))
    draw.text((208, 326), "iLingGO Trà Cú", fill=SLATE_900, font=fnt(23, bold=True))
    draw.text((146, 358), "Hệ thống Quản lý Điểm danh Học viên", fill=SLATE_500, font=fnt(16))

    # Ô input Tên đăng nhập
    draw.text((112, 396), "Tên đăng nhập", fill=SLATE_700, font=fnt(16, bold=True))
    draw.rounded_rectangle([112, 422, 476, 466], radius=10, fill=WHITE, outline=BLUE, width=2)
    draw.text((128, 434), "admin", fill=SLATE_900, font=fnt(17, mono=True))

    # Ô input Mật khẩu
    draw.text((112, 482), "Mật khẩu", fill=SLATE_700, font=fnt(16, bold=True))
    draw.rounded_rectangle([112, 508, 476, 552], radius=10, fill=WHITE, outline=SLATE_200, width=2)
    draw.text((128, 520), "••••••••", fill=SLATE_900, font=fnt(18))
    draw.text((400, 521), "[Hiện/Ẩn]", fill=BLUE, font=fnt(14, bold=True))

    # Checkbox Ghi nhớ
    draw.rounded_rectangle([112, 570, 132, 590], radius=4, fill=BLUE)
    draw.text((142, 569), "Ghi nhớ đăng nhập (localStorage)", fill=SLATE_700, font=fnt(16))

    # Nút Đăng nhập
    draw.rounded_rectangle([112, 608, 476, 656], radius=10, fill=BLUE)
    draw.text((246, 620), "Đăng nhập", fill=WHITE, font=fnt(19, bold=True))
    draw.text((132, 678), "Không hiện Navbar • Không hiện nút test kỹ thuật", fill=SLATE_500, font=fnt(14, bold=True))
    draw.text((138, 702), "Tự khóa nút + spinner chống bấm đúp khi gửi", fill=SLATE_500, font=fnt(14))

    # Hộp tài khoản mẫu
    draw.rounded_rectangle([86, 760, 502, 826], radius=12, fill=EMERALD_LIGHT, outline=EMERALD, width=2)
    draw.text((104, 770), "Tài khoản tự khởi tạo trong USERS:", fill=EMERALD, font=fnt(16, bold=True))
    draw.text((104, 796), "ADMIN: admin / admin123   |   GV: gv01 / 123456", fill=SLATE_900, font=fnt(15, bold=True, mono=True))

    # Cột giữa: Luồng xác thực Backend
    card(draw, (592, 150, 1040, 845), fill=WHITE, outline=PURPLE_BORDER, width=3)
    draw.rounded_rectangle([592, 150, 1040, 206], radius=16, fill=PURPLE)
    draw.rectangle([592, 188, 1040, 206], fill=PURPLE)
    draw.text((614, 165), "2. AuthService.gs (Xác thực máy chủ)", fill=WHITE, font=fnt(20, bold=True))

    steps_auth = [
        ("B1. Đọc & kiểm tra bảng USERS", "Đối chiếu Username không phân biệt hoa/thường.\nKiểm tra trạng thái Status = ACTIVE.", BLUE, BLUE_LIGHT),
        ("B2. Xác minh mật khẩu SHA-256", "So khớp mã băm sha256:... an toàn.\n(Vẫn hỗ trợ mật khẩu nhập tay trong Sheets)", PURPLE, PURPLE_LIGHT),
        ("B3. Tạo Session Token (6 giờ)", "Sinh token ngẫu nhiên, lưu vào CacheService.\nTự xác thực lại khi F5 qua apiVerifySession().", EMERALD, EMERALD_LIGHT),
        ("B4. Bảo vệ API & Đổi mật khẩu", "requireAuth_(token, roles) chặn truy cập trái phép.\napiChangePassword() lưu SHA-256 mới vào Sheets.", AMBER, AMBER_LIGHT),
    ]
    ay = 232
    for stitle, sbody, scol, sbg in steps_auth:
        draw.rounded_rectangle([618, ay, 1014, ay + 132], radius=12, fill=sbg, outline=scol, width=2)
        draw.text((636, ay + 14), stitle, fill=scol, font=fnt(18, bold=True))
        by = ay + 48
        for ln in sbody.split("\n"):
            draw.text((636, by), ln, fill=SLATE_700, font=fnt(15))
            by += 28
        ay += 150

    arrow_right(draw, 544, 495, 588, color=BLUE)
    arrow_right(draw, 1044, 495, 1088, color=EMERALD)

    # Cột phải: App Shell sau khi đăng nhập
    card(draw, (1092, 150, 1552, 845), fill=WHITE, outline=EMERALD_BORDER, width=3)
    draw.rounded_rectangle([1092, 150, 1552, 206], radius=16, fill=EMERALD)
    draw.rectangle([1092, 188, 1552, 206], fill=EMERALD)
    draw.text((1114, 165), "3. #screen-app (Sau khi đăng nhập)", fill=WHITE, font=fnt(20, bold=True))

    # Thanh Navbar giả lập
    draw.rounded_rectangle([1116, 234, 1528, 306], radius=12, fill=SLATE_100, outline=SLATE_200, width=2)
    draw.text((1132, 246), "iLingGO Trà Cú", fill=NAVY, font=fnt(17, bold=True))
    pill(draw, 1132, 272, "Điểm danh", BLUE, WHITE, 13, bold=True)
    pill(draw, 1236, 272, "Lớp học", WHITE, SLATE_700, 13, bold=True)
    pill(draw, 1326, 272, "Học viên (ADMIN)", BLUE_LIGHT, NAVY, 13, bold=True)

    # Thông tin người dùng + nút
    draw.rounded_rectangle([1116, 326, 1528, 430], radius=12, fill=BG, outline=SLATE_200, width=2)
    draw.ellipse([1132, 344, 1180, 392], fill=BLUE_LIGHT, outline=BLUE, width=2)
    draw.text((1144, 355), "QT", fill=NAVY, font=fnt(18, bold=True))
    draw.text((1194, 344), "Quản trị viên iLingGO", fill=SLATE_900, font=fnt(17, bold=True))
    draw.text((1194, 370), "Vai trò: Quản trị viên (ADMIN)", fill=BLUE, font=fnt(15, bold=True))
    pill(draw, 1132, 396, "Đổi mật khẩu", WHITE, SLATE_700, 13, bold=True)
    pill(draw, 1262, 396, "Đăng xuất (hủy phiên)", "#FEE2E2", "#DC2626", 13, bold=True)

    # Bảng phân quyền menu
    draw.text((1116, 456), "Phân quyền hiển thị theo vai trò:", fill=NAVY, font=fnt(18, bold=True))
    roles_info = [
        ("ADMIN (Quản trị viên)", "Thấy đủ: Điểm danh, Lớp học, Học viên\nToàn quyền quản trị hệ thống", BLUE, BLUE_LIGHT),
        ("TEACHER (Giáo viên)", "Chỉ thấy: Điểm danh, Lớp học\nẨn các mục quản trị hệ thống", EMERALD, EMERALD_LIGHT),
    ]
    ry = 492
    for rtitle, rdesc, rcol, rbg in roles_info:
        draw.rounded_rectangle([1116, ry, 1528, ry + 112], radius=12, fill=rbg, outline=rcol, width=2)
        draw.text((1134, ry + 14), rtitle, fill=rcol, font=fnt(17, bold=True))
        dy = ry + 46
        for ln in rdesc.split("\n"):
            draw.text((1134, dy), "• " + ln, fill=SLATE_700, font=fnt(15))
            dy += 28
        ry += 128

    draw.rounded_rectangle([1116, 756, 1528, 826], radius=12, fill=SLATE_100)
    draw.text((1134, 768), "Tải lại trang (F5): Tự giữ trạng thái đăng nhập", fill=NAVY, font=fnt(15, bold=True))
    draw.text((1134, 794), "Nhấn Đăng xuất: Xóa token máy chủ → về Login", fill=SLATE_700, font=fnt(15))

    img.save(os.path.join(OUT_DIR, "fig6_luong_dang_nhap_ux.png"))


if __name__ == "__main__":
    make_fig1()
    make_fig2()
    make_fig3()
    make_fig4()
    make_fig5()
    make_fig6()
    print("Generated 6 diagrams in", OUT_DIR)
