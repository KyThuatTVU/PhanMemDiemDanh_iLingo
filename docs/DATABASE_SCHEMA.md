# Lược đồ Cơ sở dữ liệu (`DB_iLingGO_TraCu`)

Spreadsheet ID: `1xTtoyYD9wqEuYNFvdksEGCBBlHNWhd6N0obgENmJ4xc`

> Có thể chạy hàm `initDatabase()` trong `src/backend/Database.gs` (trên Apps Script) để tự động tạo dòng tiêu đề chuẩn cho cả 4 bảng nếu bảng đang trống.

## 1. `USERS` (Tài khoản)
| Cột | Ý nghĩa | Ví dụ |
| :--- | :--- | :--- |
| `UserID` | Mã tài khoản | `USR_001` |
| `Username` | Tên đăng nhập | `admin` |
| `Password` | Mật khẩu | `123456` |
| `FullName` | Họ tên hiển thị | `Quản trị iLingGO` |
| `Role` | Vai trò (`ADMIN` / `TEACHER`) | `ADMIN` |
| `Status` | Trạng thái (`ACTIVE` / `INACTIVE`) | `ACTIVE` |

## 2. `CLASSES` (Lớp học)
| Cột | Ý nghĩa | Ví dụ |
| :--- | :--- | :--- |
| `ClassID` | Mã lớp | `CLS_STARTERS_01` |
| `ClassName` | Tên lớp | `Starters 1 - T2/T4/T6` |
| `TeacherID` | Mã giáo viên phụ trách (`UserID`) | `USR_002` |
| `Schedule` | Lịch học | `17:30 - 19:00 (T2, T4, T6)` |
| `Room` | Phòng học | `Phòng 101` |
| `Status` | Trạng thái (`ACTIVE` / `CLOSED`) | `ACTIVE` |

## 3. `STUDENTS` (Học viên)
| Cột | Ý nghĩa | Ví dụ |
| :--- | :--- | :--- |
| `StudentID` | Mã học viên | `STU_001` |
| `FullName` | Họ tên học viên | `Nguyễn Minh Anh` |
| `DOB` | Ngày sinh (`yyyy-MM-dd`) | `2016-05-12` |
| `ParentPhone` | SĐT phụ huynh | `0909123456` |
| `ClassID` | Mã lớp đang theo học (`ClassID`) | `CLS_STARTERS_01` |
| `Status` | Trạng thái (`ACTIVE` / `PAUSED`) | `ACTIVE` |

## 4. `ATTENDANCE` (Điểm danh)
| Cột | Ý nghĩa | Ví dụ |
| :--- | :--- | :--- |
| `AttendanceID` | Mã bản ghi điểm danh | `ATT_20261223_001` |
| `Date` | Ngày học (`yyyy-MM-dd`) | `2026-12-23` |
| `ClassID` | Mã lớp | `CLS_STARTERS_01` |
| `StudentID` | Mã học viên | `STU_001` |
| `Status` | `Có mặt` / `Đi trễ` / `Vắng có phép` / `Vắng không phép` | `Có mặt` |
| `Note` | Ghi chú | `Phụ huynh xin phép` |
| `MarkedBy` | Mã/Tên người điểm danh | `USR_002` |
| `Timestamp` | Thời điểm lưu | `2026-12-23 17:45:00` |
