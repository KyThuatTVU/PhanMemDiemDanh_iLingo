/**
 * Xử lý nghiệp vụ điểm danh (bảng ATTENDANCE).
 */

function apiGetAttendance(classId, dateStr) {
  const all = readTable_(APP_CONFIG.SHEETS.ATTENDANCE);
  const filtered = all.filter(function (item) {
    const matchClass = !classId || String(item.ClassID) === String(classId);
    const matchDate = !dateStr || String(item.Date) === String(dateStr);
    return matchClass && matchDate;
  });
  return { ok: true, data: filtered };
}

function apiSaveAttendanceBatch(classId, dateStr, items, markedBy) {
  if (!classId || !dateStr || !Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Thiếu thông tin lớp học, ngày hoặc danh sách điểm danh.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const nowStr = Utilities.formatDate(
      new Date(),
      APP_CONFIG.TIMEZONE,
      'yyyy-MM-dd HH:mm:ss'
    );
    const saved = [];

    items.forEach(function (entry) {
      const record = {
        AttendanceID: generateId_('ATT'),
        Date: String(dateStr),
        ClassID: String(classId),
        StudentID: String(entry.StudentID),
        Status: String(entry.Status || APP_CONFIG.ATTENDANCE_STATUS.PRESENT),
        Note: String(entry.Note || ''),
        MarkedBy: String(markedBy || ''),
        Timestamp: nowStr,
      };
      appendRecord_(APP_CONFIG.SHEETS.ATTENDANCE, record);
      saved.push(record);
    });

    return { ok: true, data: saved };
  } finally {
    lock.releaseLock();
  }
}
