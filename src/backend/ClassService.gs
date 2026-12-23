/**
 * Quản lý danh sách lớp học (bảng CLASSES).
 */

function apiGetClasses() {
  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  return { ok: true, data: classes };
}

function apiCreateClass(payload) {
  if (!payload || !payload.ClassName) {
    return { ok: false, error: 'Tên lớp học không được để trống.' };
  }

  const record = {
    ClassID: payload.ClassID || generateId_('CLS'),
    ClassName: String(payload.ClassName).trim(),
    TeacherID: String(payload.TeacherID || '').trim(),
    Schedule: String(payload.Schedule || '').trim(),
    Room: String(payload.Room || '').trim(),
    Status: payload.Status || 'ACTIVE',
  };

  appendRecord_(APP_CONFIG.SHEETS.CLASSES, record);
  return { ok: true, data: record };
}
