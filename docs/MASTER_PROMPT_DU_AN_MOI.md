# MASTER PROMPT — TẠO DỰ ÁN WEB APP (GOOGLE SHEETS + APPS SCRIPT + NODE.JS CLASP)

> **Cách dùng:** Copy toàn bộ khung Prompt bên dưới, thay các thông tin trong ngoặc vuông `[...]` bằng dự án mới của bạn rồi gửi cho AI.

---

```markdown
Hãy giúp tôi xây dựng một Web App hoàn chỉnh chạy trên nền tảng **Google Drive + Google Sheets (CSDL) + Google Apps Script (Backend & Web App) + Node.js (`clasp`)** theo đúng quy trình chuẩn từng giai đoạn dưới đây.

### THÔNG TIN DỰ ÁN MỚI (TÔI ĐIỀN)
- **Tên ứng dụng:** [Ví dụ: Phần mềm Quản lý Thu Chi / Điểm Danh Cơ Sở 2]
- **Tên thư mục Google Drive:** [Ví dụ: iLingGO_ThuChi]
- **Tên file Google Sheets (CSDL):** [Ví dụ: DB_iLingGO_ThuChi]
- **Tên dự án Apps Script:** [Ví dụ: iLingGO_ThuChi_App]
- **Thư mục mã nguồn trên máy tính:** [Ví dụ: d:\PhanMemThuChi]
- **Danh sách các bảng (trang tính) cần tạo:**
  - `USERS` (Tài khoản & phân quyền)
  - [Bảng 2: ví dụ `CATEGORIES` - Danh mục]
  - [Bảng 3: ví dụ `TRANSACTIONS` - Phiếu thu chi]
  - [Bảng 4: ví dụ `REPORTS` - Báo cáo]
- **Các vai trò người dùng:** [Ví dụ: `ADMIN` (toàn quyền), `STAFF` (chỉ nhập & xem của mình)]
- **Quyền truy cập Web App (Who has access):** [Chọn 1: Bất kỳ ai có tài khoản Google / Bất kỳ ai / Chỉ mình tôi]

---

### QUY TRÌNH BẮT BUỘC THỰC HIỆN THEO ĐÚNG 6 GIAI ĐOẠN

#### GIAI ĐOẠN 1 — Khởi tạo Google Drive & Cơ sở dữ liệu Google Sheets
1. Mở Google Drive trên trình duyệt (nếu chưa đăng nhập Google, tạm dừng yêu cầu tôi tự đăng nhập trước).
2. Tạo thư mục `[Tên thư mục Google Drive]`, mở vào trong và tạo file Google Sheets đặt tên `[Tên file Google Sheets]`.
3. Tạo đúng các trang tính (tab) viết IN HOA theo danh sách tôi đã khai báo.
4. Ghi lại `SPREADSHEET_ID` từ đường dẫn bảng tính.

#### GIAI ĐOẠN 2 — Khởi tạo Google Apps Script & Triển khai Web App lần đầu
1. Từ file Google Sheets vừa tạo, mở `Tiện ích mở rộng → Apps Script` (dạng Container-bound Script) và đổi tên dự án thành `[Tên dự án Apps Script]`.
2. Chuẩn hóa tệp thành `Code.gs` (đổi tên từ `Mã.gs` nếu cần) và tạo `Index.html`.
3. Viết hàm `doGet()` kiểm tra kết nối cơ bản, lưu lại và triển khai `Lần triển khai mới → Ứng dụng web` với:
   - Thực thi dưới dạng: `Tôi`
   - Người có quyền truy cập: đúng mức tôi đã chọn ở trên.
4. Ghi lại 3 mã định danh quan trọng: `SCRIPT_ID`, `SPREADSHEET_ID`, `DEPLOYMENT_ID` và đường dẫn Web App (`/exec`).

#### GIAI ĐOẠN 3 — Dựng cấu trúc mã nguồn chuẩn Frontend / Backend trên máy tính (Node.js + `clasp`)
1. Dựng cấu trúc thư mục rõ ràng tại `[Thư mục mã nguồn trên máy tính]`:
   - `.clasp.json` gắn sẵn `scriptId` và `"rootDir": "src"` (đẩy thẳng nguyên cây thư mục `src/` 1-1 lên Apps Script, KHÔNG gom dồn vào 1 file).
   - `.claspignore` chỉ loại trừ `node_modules/**`, `.git/**`, `docs/**`, `scripts/**`, `*.md`, `package*.json`, `.clasprc.json` (**tuyệt đối KHÔNG đặt dòng `**/**` ở đầu để tránh chặn nhầm thư mục `src/`**).
   - `.gitignore` chặn `node_modules/`, `.clasprc.json`, `.env`.
   - `package.json` chứa đủ các lệnh: `validate`, `clasp:login`, `clasp:status`, `push`, `push:force`, `pull`, `open`, `deploy` (dùng `--deploymentId` cố định để giữ nguyên 1 link Web App duy nhất).
   - `src/appsscript.json` dùng múi giờ `Asia/Ho_Chi_Minh`, runtime `V8`, cấu hình `webapp` khớp quyền truy cập.
   - `src/backend/`: chia rõ `Config.gs` (gắn sẵn `SPREADSHEET_ID`, tên bảng, cột tiêu đề), `Database.gs` (đọc/ghi bảng, `hashPassword_()` SHA-256, `initDatabase()` tự tạo dòng tiêu đề nền xanh navy + chữ trắng + cố định dòng 1 + **nạp sẵn dữ liệu mẫu thực tế cho TẤT CẢ các bảng** chỉ khi bảng còn trống), `Code.gs` (`doGet()` dùng `createTemplateFromFile('frontend/Index')` + `include()`), `AuthService.gs`, và các `*Service.gs` theo từng nghiệp vụ.
   - `src/frontend/`: `Index.html`, `styles/Styles.html`, `components/Navbar.html`, `pages/*.html`, `scripts/Api.html` (Promise wrapper cho `google.script.run` có timeout 20s), `scripts/App.html`.
   - `scripts/validate.mjs`: script Node.js tự kiểm tra JSON, cú pháp mọi tệp `.gs` bằng `vm.Script` và xác minh toàn bộ đường dẫn `include('...')` trước khi push.
   - `docs/DATABASE_SCHEMA.md` và `README.md`.

#### GIAI ĐOẠN 4 — Cài đặt môi trường `clasp`, đồng bộ code & nạp dữ liệu mẫu
1. Nhắc tôi bật **Google Apps Script API** tại `https://script.google.com/home/usersettings` (chỉ làm 1 lần).
2. Chạy `npm install`, `npm run clasp:login` (nếu máy chưa đăng nhập `clasp`), `npm run validate`, `npx clasp status` (xác nhận toàn bộ tệp trong `src/` nằm dưới `Not ignored files`).
3. Chạy `npx clasp push --force` để đẩy toàn bộ `src/` lên Apps Script và chạy `initDatabase()` để cấp quyền Sheets + nạp sẵn tiêu đề và dữ liệu mẫu vào tất cả các bảng trong Google Sheets để tôi có dữ liệu truy vấn ngay.

#### GIAI ĐOẠN 5 — Xây dựng Màn hình Đăng nhập, Phiên làm việc & Phân quyền chuẩn UX Web App
1. **Nguyên tắc UX bắt buộc:**
   - Tách biệt hoàn toàn 3 lớp màn hình: `#screen-boot` (kiểm tra phiên khi F5 chống nhấp nháy), `#screen-login` (màn hình đăng nhập độc lập toàn trang — **KHÔNG hiện thanh Navbar/Menu và KHÔNG đặt nút test kỹ thuật/chữ "Apps Script..."**), `#screen-app` (chỉ hiện sau khi đăng nhập thành công).
   - Màn Login có: tự focus ô tài khoản, nút Hiện/Ẩn mật khẩu, checkbox "Ghi nhớ đăng nhập", trạng thái Loading + khóa nút chống bấm đúp, khung báo lỗi tiếng Việt rõ ràng.
2. **Bảo mật & Phân quyền:**
   - Băm mật khẩu SHA-256 (`sha256:...`), nhưng vẫn tương thích nếu quản trị viên nhập mật khẩu chữ thường trực tiếp trên Google Sheets `USERS`.
   - Lưu Session Token trên `CacheService` (6 giờ), có `apiLogin`, `apiVerifySession`, `apiLogout`, `apiChangePassword` và hàm `requireAuth_(token, allowedRoles)` bảo vệ API.
   - Navbar hiện Avatar, Họ tên, Huy hiệu vai trò, ẩn/hiện menu theo đúng vai trò, có hộp thoại **Đổi mật khẩu** và nút **Đăng xuất**.
3. Triển khai bản Web App mới (`clasp deploy --deploymentId ...`) và gửi tôi link + tài khoản mẫu để kiểm thử ngay.

#### GIAI ĐOẠN 6 — Phát triển từng chức năng nghiệp vụ & Sổ tay Quy trình Word (`.docx`) đồng bộ
- Sau khi tôi xác nhận Giai đoạn 5 hoạt động tốt, tiếp tục làm lần lượt từng màn hình chức năng (CRUD & báo cáo) đọc/ghi trực tiếp vào Google Sheets.
- **Tài liệu hóa đồng nhất ("làm tới đâu ghi tới đó"):** Tạo bộ script Python (`scripts/generate_diagrams.py` + `scripts/build_manual.py`) để xuất quyển **Sổ tay Quy trình Làm Việc dạng Word (`.docx`)** trình bày đẹp, ngôn ngữ dễ hiểu kèm hình ảnh sơ đồ sắc nét cho từng giai đoạn, và tự động cập nhật nối tiếp chương mới mỗi khi hoàn thành thêm 1 giai đoạn!

---

### NGUYÊN TẮC LÀM VIỆC
- Giải thích ngắn gọn, dễ hiểu bằng tiếng Việt để tôi nắm bản chất và tự làm được khi không có AI.
- Hỏi rõ tôi trước khi quyết định những phần chưa chỉ định (như quyền truy cập Web App hoặc chi tiết nghiệp vụ đặc thù).
- Bắt đầu ngay từ **Giai đoạn 1**!
```
