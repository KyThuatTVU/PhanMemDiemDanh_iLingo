/**
 * Lớp tiện ích thao tác cơ sở dữ liệu Google Sheets (DB_iLingGO_TraCu).
 */

function getSpreadsheet_() {
  return (
    SpreadsheetApp.getActiveSpreadsheet() ||
    SpreadsheetApp.openById(APP_CONFIG.SPREADSHEET_ID)
  );
}

function getSheet_(sheetName) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  return sheet;
}

/**
 * Băm mật khẩu SHA-256 (có tiền tố 'sha256:') để không lưu mật khẩu thô.
 */
function hashPassword_(plainText) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    'iLingGO_TraCu::' + String(plainText),
    Utilities.Charset.UTF_8
  );
  const hex = raw
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
  return 'sha256:' + hex;
}

/**
 * Tạo dòng tiêu đề in đậm, nền xanh navy và cố định dòng 1 nếu bảng đang trống.
 */
function ensureHeaderRow_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#1E3A8A');
    headerRange.setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    return true;
  }
  return false;
}

/**
 * Khởi tạo dòng tiêu đề và nạp dữ liệu mẫu chuẩn cho cả 4 bảng (chỉ nạp khi bảng còn trống,
 * tuyệt đối không ghi đè dữ liệu thật).
 */
function initDatabase() {
  const results = {};

  // 1. Tạo dòng tiêu đề chuẩn cho cả 4 bảng
  Object.keys(APP_CONFIG.HEADERS).forEach(function (sheetName) {
    const sheet = getSheet_(sheetName);
    const created = ensureHeaderRow_(sheet, APP_CONFIG.HEADERS[sheetName]);
    results[sheetName + '_HEADER'] = created ? 'Đã tạo dòng tiêu đề' : 'Đã có tiêu đề';
  });

  // 2. Dữ liệu mẫu bảng USERS (chỉ nạp nếu chưa có dòng dữ liệu nào)
  if (readTable_(APP_CONFIG.SHEETS.USERS).length === 0) {
    const sampleUsers = [
      {
        UserID: 'USR_ADMIN',
        Username: 'admin',
        Password: hashPassword_('admin123'),
        FullName: 'Quản trị viên iLingGO',
        Role: APP_CONFIG.ROLES.ADMIN,
        Status: 'ACTIVE',
      },
      {
        UserID: 'USR_GV01',
        Username: 'gv01',
        Password: hashPassword_('123456'),
        FullName: 'Cô Nguyễn Thị Minh Thư',
        Role: APP_CONFIG.ROLES.TEACHER,
        Status: 'ACTIVE',
      },
      {
        UserID: 'USR_GV02',
        Username: 'gv02',
        Password: hashPassword_('123456'),
        FullName: 'Thầy Trần Quốc Bảo',
        Role: APP_CONFIG.ROLES.TEACHER,
        Status: 'ACTIVE',
      },
    ];
    sampleUsers.forEach(function (u) {
      appendRecord_(APP_CONFIG.SHEETS.USERS, u);
    });
    results.USERS_SEED = 'Đã nạp ' + sampleUsers.length + ' tài khoản mẫu';
  }

  // 3. Dữ liệu mẫu bảng CLASSES
  if (readTable_(APP_CONFIG.SHEETS.CLASSES).length === 0) {
    const sampleClasses = [
      {
        ClassID: 'CLS_ST01',
        ClassName: 'Starters 1 (T2-T4-T6)',
        TeacherID: 'USR_GV01',
        Schedule: '17:30 - 19:00 (T2, T4, T6)',
        Room: 'Phòng 101',
        Status: 'ACTIVE',
      },
      {
        ClassID: 'CLS_MV01',
        ClassName: 'Movers 1 (T3-T5-T7)',
        TeacherID: 'USR_GV01',
        Schedule: '17:30 - 19:00 (T3, T5, T7)',
        Room: 'Phòng 102',
        Status: 'ACTIVE',
      },
      {
        ClassID: 'CLS_IE01',
        ClassName: 'IELTS Foundation (T2-T4-T6)',
        TeacherID: 'USR_GV02',
        Schedule: '19:15 - 20:45 (T2, T4, T6)',
        Room: 'Phòng 201',
        Status: 'ACTIVE',
      },
    ];
    sampleClasses.forEach(function (c) {
      appendRecord_(APP_CONFIG.SHEETS.CLASSES, c);
    });
    results.CLASSES_SEED = 'Đã nạp ' + sampleClasses.length + ' lớp học mẫu';
  }

  // 4. Dữ liệu mẫu bảng STUDENTS
  if (readTable_(APP_CONFIG.SHEETS.STUDENTS).length === 0) {
    const sampleStudents = [
      { StudentID: 'STU_001', FullName: 'Nguyễn Minh Anh', DOB: '2017-04-12', ParentPhone: '0909111222', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_002', FullName: 'Trần Gia Huy', DOB: '2017-08-25', ParentPhone: '0909111333', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_003', FullName: 'Lê Ngọc Hân', DOB: '2016-11-03', ParentPhone: '0909111444', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_004', FullName: 'Phạm Hoàng Nam', DOB: '2015-02-19', ParentPhone: '0918222333', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_005', FullName: 'Võ Thị Bảo Trâm', DOB: '2015-07-08', ParentPhone: '0918222444', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_006', FullName: 'Huỳnh Tấn Phát', DOB: '2015-10-30', ParentPhone: '0918222555', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_007', FullName: 'Đặng Khánh Linh', DOB: '2011-03-15', ParentPhone: '0939333444', ClassID: 'CLS_IE01', Status: 'ACTIVE' },
      { StudentID: 'STU_008', FullName: 'Bùi Đức Thịnh', DOB: '2010-09-21', ParentPhone: '0939333555', ClassID: 'CLS_IE01', Status: 'ACTIVE' },
    ];
    sampleStudents.forEach(function (s) {
      appendRecord_(APP_CONFIG.SHEETS.STUDENTS, s);
    });
    results.STUDENTS_SEED = 'Đã nạp ' + sampleStudents.length + ' học viên mẫu';
  }

  // 5. Dữ liệu mẫu bảng ATTENDANCE (1 buổi điểm danh mẫu ngày hôm nay cho lớp CLS_ST01)
  if (readTable_(APP_CONFIG.SHEETS.ATTENDANCE).length === 0) {
    const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const sampleAttendance = [
      { AttendanceID: 'ATT_SAMPLE_01', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_001', Status: APP_CONFIG.ATTENDANCE_STATUS.PRESENT, Note: '', MarkedBy: 'USR_GV01', Timestamp: nowStr },
      { AttendanceID: 'ATT_SAMPLE_02', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_002', Status: APP_CONFIG.ATTENDANCE_STATUS.LATE, Note: 'Đến trễ 10 phút', MarkedBy: 'USR_GV01', Timestamp: nowStr },
      { AttendanceID: 'ATT_SAMPLE_03', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_003', Status: APP_CONFIG.ATTENDANCE_STATUS.EXCUSED, Note: 'Phụ huynh xin phép nghỉ', MarkedBy: 'USR_GV01', Timestamp: nowStr },
    ];
    sampleAttendance.forEach(function (a) {
      appendRecord_(APP_CONFIG.SHEETS.ATTENDANCE, a);
    });
    results.ATTENDANCE_SEED = 'Đã nạp ' + sampleAttendance.length + ' bản ghi điểm danh mẫu';
  }

  // Tự căn chỉnh độ rộng cột cho dễ nhìn
  Object.keys(APP_CONFIG.HEADERS).forEach(function (sheetName) {
    const sheet = getSheet_(sheetName);
    const colCount = APP_CONFIG.HEADERS[sheetName].length;
    sheet.autoResizeColumns(1, colCount);
  });

  return { ok: true, data: results };
}

/**
 * Đảm bảo cơ sở dữ liệu đã được khởi tạo trước khi đăng nhập lần đầu.
 */
function ensureUsersReady_() {
  const userSheet = getSheet_(APP_CONFIG.SHEETS.USERS);
  if (userSheet.getLastRow() < 2) {
    initDatabase();
  }
}

/**
 * Đọc toàn bộ bảng thành mảng object theo dòng tiêu đề (dòng 1).
 */
function readTable_(sheetName) {
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol === 0) {
    return [];
  }

  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function (h) {
    return String(h).trim();
  });

  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const isEmpty = row.every(function (cell) {
      return cell === '' || cell === null || cell === undefined;
    });
    if (isEmpty) continue;

    const obj = { _rowIndex: i + 1 };
    headers.forEach(function (header, idx) {
      if (!header) return;
      const val = row[idx];
      obj[header] = val instanceof Date
        ? Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : val;
    });
    rows.push(obj);
  }
  return rows;
}

/**
 * Thêm một dòng mới dựa theo danh sách cột chuẩn trong APP_CONFIG.HEADERS.
 */
function appendRecord_(sheetName, record) {
  const sheet = getSheet_(sheetName);
  const headers = APP_CONFIG.HEADERS[sheetName];
  ensureHeaderRow_(sheet, headers);
  const row = headers.map(function (col) {
    return record[col] !== undefined && record[col] !== null ? record[col] : '';
  });
  sheet.appendRow(row);
  return record;
}

/**
 * Cập nhật một ô cụ thể theo số dòng (_rowIndex) và tên cột.
 */
function updateCellByRow_(sheetName, rowIndex, columnName, newValue) {
  const sheet = getSheet_(sheetName);
  const headers = sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return String(h).trim();
    });
  const colIdx = headers.indexOf(columnName);
  if (colIdx === -1) {
    throw new Error('Không tìm thấy cột ' + columnName + ' trong bảng ' + sheetName);
  }
  sheet.getRange(rowIndex, colIdx + 1).setValue(newValue);
}

/**
 * Sinh mã ID đơn giản theo tiền tố + timestamp.
 */
function generateId_(prefix) {
  const now = Utilities.formatDate(
    new Date(),
    APP_CONFIG.TIMEZONE,
    'yyyyMMddHHmmss'
  );
  const rand = Math.floor(100 + Math.random() * 900);
  return prefix + '_' + now + '_' + rand;
}
