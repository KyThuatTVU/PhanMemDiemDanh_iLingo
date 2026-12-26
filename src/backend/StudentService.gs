/**
 * Quản lý danh sách học viên (bảng STUDENTS) — Thêm, sửa, chuyển lớp, bảo lưu, xóa và nhập nhanh từ danh sách.
 */

function apiGetStudents(token, classId) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const isAdmin = String(auth.user.Role || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN;
  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const classMap = {};
  const allowedClassIds = {};
  classes.forEach(function (c) {
    const cid = String(c.ClassID || '').trim();
    classMap[cid] = c.ClassName || cid;
    if (isAdmin || isClassOwnedByUser_(c, auth.user)) {
      allowedClassIds[cid] = true;
    }
  });

  const targetClassId = String(classId || '').trim();
  if (!isAdmin && targetClassId && !allowedClassIds[targetClassId]) {
    return { ok: false, code: 'FORBIDDEN', error: 'Bạn không có quyền xem danh sách học viên của lớp này.' };
  }

  let students = readTable_(APP_CONFIG.SHEETS.STUDENTS)
    .filter(function (s) {
      if (isAdmin) return true;
      return !!allowedClassIds[String(s.ClassID || '').trim()];
    })
    .map(function (s) {
      let phone = String(s.ParentPhone || '').trim();
      if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
      const cid = String(s.ClassID || '').trim();
      return {
        StudentID: String(s.StudentID || ''),
        FullName: String(s.FullName || '').trim(),
        DOB: String(s.DOB || '').trim(),
        ParentPhone: phone,
        ClassID: cid,
        ClassName: classMap[cid] || cid || 'Chưa xếp lớp',
        Status: String(s.Status || 'ACTIVE').toUpperCase(),
        Note: String(s.Note || '').trim(),
      };
    });

  if (targetClassId) {
    students = students.filter(function (s) {
      return String(s.ClassID) === targetClassId;
    });
  }
  return { ok: true, data: students };
}

function apiCreateStudent(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  if (!payload || !String(payload.FullName || '').trim()) {
    return { ok: false, error: 'Họ tên học viên không được để trống.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.STUDENTS);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.STUDENTS);

    let phone = String(payload.ParentPhone || '').trim();
    if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;

    const record = {
      StudentID: payload.StudentID || generateId_('STU'),
      FullName: String(payload.FullName).trim(),
      DOB: String(payload.DOB || '').trim(),
      ParentPhone: phone,
      ClassID: String(payload.ClassID || '').trim(),
      Status: String(payload.Status || 'ACTIVE').toUpperCase(),
      Note: String(payload.Note || '').trim(),
    };

    appendRecord_(APP_CONFIG.SHEETS.STUDENTS, record);
    return { ok: true, data: record };
  } finally {
    lock.releaseLock();
  }
}

function apiUpdateStudent(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const studentId = String((payload && payload.StudentID) || '').trim();
  const fullName = String((payload && payload.FullName) || '').trim();
  if (!studentId || !fullName) {
    return { ok: false, error: 'Thiếu mã học viên hoặc họ tên.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.STUDENTS);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.STUDENTS);

    const rows = readTable_(APP_CONFIG.SHEETS.STUDENTS);
    const target = rows.find(function (s) {
      return String(s.StudentID) === studentId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy học viên cần cập nhật.' };
    }

    let phone = String(payload.ParentPhone !== undefined ? payload.ParentPhone : target.ParentPhone || '').trim();
    if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;

    const updates = {
      FullName: fullName,
      DOB: String(payload.DOB !== undefined ? payload.DOB : target.DOB || '').trim(),
      ParentPhone: phone,
      ClassID: String(payload.ClassID !== undefined ? payload.ClassID : target.ClassID || '').trim(),
      Status: String(payload.Status || 'ACTIVE').toUpperCase(),
      Note: String(payload.Note !== undefined ? payload.Note : target.Note || '').trim(),
    };

    updateRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, target._rowIndex, updates);

    return { ok: true, data: { StudentID: studentId } };
  } finally {
    lock.releaseLock();
  }
}

function apiDeleteStudent(token, studentId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const sid = String(studentId || '').trim();
  if (!sid) return { ok: false, error: 'Thiếu mã học viên.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.STUDENTS, true);
    const target = rows.find(function (s) {
      return String(s.StudentID) === sid;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy học viên.' };
    }

    // Admin được quyền xóa hẳn học viên khỏi danh sách và dọn dữ liệu điểm danh / ghi chú đi kèm
    deleteRowByIndex_(APP_CONFIG.SHEETS.STUDENTS, target._rowIndex);

    const deletedAttendance = deleteRowsByPredicate_(APP_CONFIG.SHEETS.ATTENDANCE, function (a) {
      return String(a.StudentID) === sid;
    });
    const deletedNotes = deleteRowsByPredicate_(APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES, function (n) {
      return String(n.StudentID) === sid;
    });

    return {
      ok: true,
      data: {
        StudentID: sid,
        deletedAttendance: deletedAttendance,
        deletedNotes: deletedNotes,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Nhập hàng loạt học viên vào một lớp (từ danh sách dán nhanh hoặc file CSV).
 */
function apiImportStudentsBatch(token, classId, items) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String(classId || '').trim();
  if (!cid) return { ok: false, error: 'Vui lòng chọn lớp học để thêm học viên.' };
  if (!Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Danh sách học viên đang trống.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.STUDENTS);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.STUDENTS);

    const lastCol = sheet.getLastColumn();
    const sheetHeaders = sheet
      .getRange(1, 1, 1, lastCol)
      .getValues()[0]
      .map(function (h) {
        return String(h || '').trim();
      });

    const phoneColIdx = sheetHeaders.indexOf('ParentPhone');
    if (phoneColIdx !== -1) {
      sheet.getRange(2, phoneColIdx + 1, Math.max(sheet.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    }

    // Chống trùng học viên trong cùng lớp (so theo họ tên chuẩn hóa)
    const existingNames = {};
    readTable_(APP_CONFIG.SHEETS.STUDENTS, true).forEach(function (s) {
      if (String(s.ClassID) === cid) {
        const key = String(s.FullName || '').trim().toLowerCase().replace(/\s+/g, ' ');
        if (key) existingNames[key] = true;
      }
    });

    const rowsToAdd = [];
    let skippedCount = 0;
    const baseTs = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyyMMddHHmmss');

    items.forEach(function (item, idx) {
      const name = String((item && item.FullName) || '').trim().replace(/\s+/g, ' ');
      if (!name) return;
      const normKey = name.toLowerCase();
      if (existingNames[normKey]) {
        skippedCount++;
        return;
      }
      existingNames[normKey] = true;

      let phone = String((item && item.ParentPhone) || '').trim();
      if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
      const rec = {
        StudentID: 'STU_' + baseTs + '_' + String(idx + 1).padStart(2, '0'),
        FullName: name,
        DOB: String((item && item.DOB) || '').trim(),
        ParentPhone: phone ? "'" + phone : '',
        ClassID: cid,
        Status: 'ACTIVE',
        Note: String((item && item.Note) || '').trim(),
      };
      rowsToAdd.push(
        sheetHeaders.map(function (h) {
          return rec[h] !== undefined && rec[h] !== null ? rec[h] : '';
        })
      );
    });

    if (rowsToAdd.length === 0) {
      return {
        ok: false,
        error:
          skippedCount > 0
            ? 'Tất cả ' + skippedCount + ' học viên trong danh sách đã có trong lớp này rồi.'
            : 'Không có dòng học viên hợp lệ nào.',
      };
    }

    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAdd.length, lastCol).setValues(rowsToAdd);
    invalidateTableCache_(APP_CONFIG.SHEETS.STUDENTS);
    return { ok: true, data: { importedCount: rowsToAdd.length, skippedCount: skippedCount } };
  } finally {
    lock.releaseLock();
  }
}
