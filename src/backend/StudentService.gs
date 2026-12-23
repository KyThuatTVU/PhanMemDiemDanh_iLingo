/**
 * Quản lý danh sách học viên (bảng STUDENTS).
 */

function apiGetStudents(token, classId) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const classMap = {};
  classes.forEach(function (c) {
    classMap[String(c.ClassID)] = c.ClassName || c.ClassID;
  });

  let students = readTable_(APP_CONFIG.SHEETS.STUDENTS).map(function (s) {
    return {
      StudentID: s.StudentID,
      FullName: s.FullName,
      DOB: s.DOB || '',
      ParentPhone: s.ParentPhone || '',
      ClassID: s.ClassID || '',
      ClassName: classMap[String(s.ClassID)] || s.ClassID || 'Chưa xếp lớp',
      Status: s.Status || 'ACTIVE',
    };
  });

  if (classId) {
    students = students.filter(function (s) {
      return String(s.ClassID) === String(classId);
    });
  }
  return { ok: true, data: students };
}

function apiCreateStudent(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  if (!payload || !payload.FullName) {
    return { ok: false, error: 'Họ tên học viên không được để trống.' };
  }

  const record = {
    StudentID: payload.StudentID || generateId_('STU'),
    FullName: String(payload.FullName).trim(),
    DOB: String(payload.DOB || '').trim(),
    ParentPhone: String(payload.ParentPhone || '').trim(),
    ClassID: String(payload.ClassID || '').trim(),
    Status: payload.Status || 'ACTIVE',
  };

  appendRecord_(APP_CONFIG.SHEETS.STUDENTS, record);
  return { ok: true, data: record };
}
