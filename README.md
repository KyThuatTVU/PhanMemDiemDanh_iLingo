# Phần Mềm Điểm Danh Học Viên — iLingGO Trà Cú

Dự án quản lý điểm danh trung tâm **iLingGO Trà Cú**, sử dụng **Google Sheets** làm cơ sở dữ liệu, **Google Apps Script** làm Web App và **Node.js + `clasp`** để quản lý mã nguồn cục bộ theo cấu trúc `frontend/` & `backend/`.

## Liên kết tài nguyên trên Google
- **Thư mục Drive (`iLingGO_TraCu`):** https://drive.google.com/drive/folders/1syFpaEgv7KfkAAxDYvq9jvQ-pj1F_1bV
- **Cơ sở dữ liệu (`DB_iLingGO_TraCu`):** https://docs.google.com/spreadsheets/d/1xTtoyYD9wqEuYNFvdksEGCBBlHNWhd6N0obgENmJ4xc/edit
- **Dự án Apps Script (`iLingGO_App`):** https://script.google.com/u/0/home/projects/1giROGv7DR3DRqvseVRkpYhsw_91OVlwiKzJkzVpCQRSq7Pibi1rgdu-J/edit
- **Web App đang triển khai:** https://script.google.com/macros/s/AKfycbx1Ga4t1kvEX2T_p5DjBDKgrLwBl165vcmzP8nLD1o3StfwZHYKjQOCBHOJ5Na6qcLp/exec

## Cấu trúc thư mục

```text
PhanMemDiemDanhHocVien/
├── .clasp.json                    # Kết nối trực tiếp với dự án iLingGO_App
├── .claspignore                   # Loại trừ file cục bộ khi đẩy lên Apps Script
├── .gitignore                     # Loại trừ node_modules và token khi dùng Git
├── package.json                   # Lệnh Node.js (validate, push, pull, deploy)
├── README.md
├── docs/
│   └── DATABASE_SCHEMA.md         # Thiết kế 4 bảng USERS, CLASSES, STUDENTS, ATTENDANCE
├── scripts/
│   └── validate.mjs               # Kiểm tra cú pháp .gs và đường dẫn include() trước khi push
└── src/                           # Thư mục gốc đẩy lên Google Apps Script (rootDir)
    ├── appsscript.json            # Cấu hình timezone Việt Nam, runtime V8, quyền Web App
    ├── backend/                   # Mã nguồn máy chủ Apps Script (.gs)
    │   ├── Config.gs              # Hằng số tên bảng, danh sách cột, vai trò
    │   ├── Database.gs            # Đọc/ghi Google Sheets và hàm initDatabase()
    │   ├── Code.gs                # doGet(), include(), pingServer()
    │   ├── AuthService.gs         # Đăng nhập kiểm tra bảng USERS
    │   ├── ClassService.gs        # Quản lý lớp học (CLASSES)
    │   ├── StudentService.gs      # Quản lý học viên (STUDENTS)
    │   └── AttendanceService.gs   # Lưu và tra cứu điểm danh (ATTENDANCE)
    └── frontend/                  # Mã nguồn giao diện Web App (.html)
        ├── Index.html             # Khung giao diện chính, ghép các module con
        ├── styles/
        │   └── Styles.html        # CSS dùng chung
        ├── components/
        │   └── Navbar.html        # Thanh điều hướng
        ├── pages/
        │   ├── LoginPage.html     # Màn hình đăng nhập
        │   ├── AttendancePage.html# Màn hình điểm danh
        │   ├── ClassesPage.html   # Màn hình lớp học
        │   └── StudentsPage.html  # Màn hình học viên
        └── scripts/
            ├── Api.html           # Promise wrapper gọi google.script.run
            └── App.html           # Điều hướng và xử lý sự kiện giao diện
```

## Hướng dẫn đồng bộ lên Google Apps Script (`clasp`)

1. **Bật Google Apps Script API** (chỉ làm 1 lần):
   Truy cập https://script.google.com/home/usersettings và bật **Google Apps Script API**.
2. **Cài gói phụ thuộc Node.js:**
   ```bash
   npm install
   ```
3. **Đăng nhập tài khoản Google cho `clasp`** (chỉ làm 1 lần):
   ```bash
   npm run clasp:login
   ```
4. **Kiểm tra hợp lệ & đẩy toàn bộ mã nguồn từ máy tính lên `iLingGO_App`:**
   ```bash
   npm run push
   ```
5. **Cập nhật phiên bản Web App mới (giữ nguyên đường dẫn cũ):**
   ```bash
   npm run deploy
   ```
