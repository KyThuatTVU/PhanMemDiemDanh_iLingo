/**
 * Quản lý danh sách học viên (bảng STUDENTS).
 */

function apiGetStudents(classId) {
  let students = readTable_(APP_CONFIG.SHEETS.STUDENTS);
  if (classId) {
    students = students.filter(function (s) {
      return String(s.ClassID) === String(classId);
    });
  }
  return { ok: true, data: students };
}

function apiCreateStudent(payload) {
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
