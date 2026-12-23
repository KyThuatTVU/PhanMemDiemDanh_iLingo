/**
 * Cấu hình chung cho ứng dụng iLingGO Trà Cú.
 */
const APP_CONFIG = {
  APP_NAME: 'iLingGO Trà Cú',
  APP_SUBTITLE: 'Hệ thống Quản lý Điểm danh Học viên',
  TIMEZONE: 'Asia/Ho_Chi_Minh',
  SPREADSHEET_ID: '1xTtoyYD9wqEuYNFvdksEGCBBlHNWhd6N0obgENmJ4xc',
  SESSION_TTL_SECONDS: 21600, // 6 giờ (tối đa của CacheService)
  SHEETS: {
    USERS: 'USERS',
    STUDENTS: 'STUDENTS',
    CLASSES: 'CLASSES',
    ATTENDANCE: 'ATTENDANCE',
  },
  HEADERS: {
    USERS: ['UserID', 'Username', 'Password', 'FullName', 'Role', 'Status'],
    CLASSES: ['ClassID', 'ClassName', 'TeacherID', 'Schedule', 'Room', 'Status'],
    STUDENTS: ['StudentID', 'FullName', 'DOB', 'ParentPhone', 'ClassID', 'Status'],
    ATTENDANCE: [
      'AttendanceID',
      'Date',
      'ClassID',
      'StudentID',
      'Status',
      'Note',
      'MarkedBy',
      'Timestamp',
    ],
  },
  ROLES: {
    ADMIN: 'ADMIN',
    TEACHER: 'TEACHER',
  },
  ATTENDANCE_STATUS: {
    PRESENT: 'Có mặt',
    LATE: 'Đi trễ',
    EXCUSED: 'Vắng có phép',
    ABSENT: 'Vắng không phép',
  },
};
