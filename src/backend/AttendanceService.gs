/**
 * Xử lý nghiệp vụ điểm danh (bảng ATTENDANCE) và thống kê Tổng quan Dashboard.
 */

function apiGetDashboardData(token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const classesRes = apiGetClasses(token);
  const classes = classesRes.ok ? classesRes.data : [];
  const allowedClassIds = {};
  classes.forEach(function (c) {
    allowedClassIds[String(c.ClassID)] = true;
  });

  const allStudents = readTable_(APP_CONFIG.SHEETS.STUDENTS).filter(function (s) {
    const active = String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
    if (!active) return false;
    if (auth.user.Role === APP_CONFIG.ROLES.TEACHER) {
      return !!allowedClassIds[String(s.ClassID)];
    }
    return true;
  });

  const allAttendance = readTable_(APP_CONFIG.SHEETS.ATTENDANCE).filter(function (a) {
    if (auth.user.Role === APP_CONFIG.ROLES.TEACHER) {
      return !!allowedClassIds[String(a.ClassID)];
    }
    return true;
  });

  // Lọc điểm danh hôm nay (nếu trùng học viên cùng ngày, lấy bản ghi mới nhất)
  const todayLatest = {};
  allAttendance.forEach(function (a) {
    if (String(a.Date) === today) {
      todayLatest[String(a.ClassID) + '::' + String(a.StudentID)] = a;
    }
  });

  let presentToday = 0;
  let lateToday = 0;
  let absentToday = 0;
  Object.keys(todayLatest).forEach(function (k) {
    const st = String(todayLatest[k].Status || '');
    if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT) presentToday++;
    else if (st === APP_CONFIG.ATTENDANCE_STATUS.LATE) lateToday++;
    else absentToday++;
  });

  // Thống kê theo từng lớp (dùng cho biểu đồ & bảng tóm tắt lớp)
  const classSummary = classes.map(function (c) {
    let cPresent = 0;
    let cAbsent = 0;
    Object.keys(todayLatest).forEach(function (k) {
      const rec = todayLatest[k];
      if (String(rec.ClassID) !== String(c.ClassID)) return;
      const st = String(rec.Status || '');
      if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT || st === APP_CONFIG.ATTENDANCE_STATUS.LATE) {
        cPresent++;
      } else {
        cAbsent++;
      }
    });
    const total = c.StudentCount || 0;
    const rate = total > 0 ? Math.round((cPresent / total) * 100) : 0;
    return {
      ClassID: c.ClassID,
      ClassName: c.ClassName,
      TeacherName: c.TeacherName,
      Room: c.Room,
      Schedule: c.Schedule,
      StudentCount: total,
      PresentCount: cPresent,
      AbsentCount: cAbsent,
      AttendanceRate: rate,
    };
  });

  return {
    ok: true,
    data: {
      today: today,
      kpi: {
        totalStudents: allStudents.length,
        totalClasses: classes.length,
        presentToday: presentToday + lateToday,
        lateToday: lateToday,
        absentToday: absentToday,
      },
      classSummary: classSummary,
    },
  };
}

function apiGetAttendanceBoard(token, classId, dateStr) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const targetDate = dateStr || Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const students = readTable_(APP_CONFIG.SHEETS.STUDENTS).filter(function (s) {
    return (
      String(s.ClassID) === String(classId) &&
      String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
    );
  });

  const allAtt = readTable_(APP_CONFIG.SHEETS.ATTENDANCE);
  const attMap = {};
  allAtt.forEach(function (a) {
    if (String(a.ClassID) === String(classId) && String(a.Date) === String(targetDate)) {
      attMap[String(a.StudentID)] = a;
    }
  });

  const rows = students.map(function (s, idx) {
    const existing = attMap[String(s.StudentID)];
    return {
      index: idx + 1,
      StudentID: s.StudentID,
      FullName: s.FullName,
      ParentPhone: s.ParentPhone || '',
      Status: existing ? existing.Status : APP_CONFIG.ATTENDANCE_STATUS.PRESENT,
      Note: existing ? existing.Note || '' : '',
      Saved: !!existing,
    };
  });

  return {
    ok: true,
    data: {
      classId: classId,
      date: targetDate,
      rows: rows,
    },
  };
}

function apiSaveAttendanceBatch(token, classId, dateStr, items) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  if (!classId || !dateStr || !Array.isArray(items) || items.length === 0) {
    return { ok: false, error: 'Thiếu thông tin lớp học, ngày hoặc danh sách điểm danh.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.ATTENDANCE);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.ATTENDANCE);
    const existing = readTable_(APP_CONFIG.SHEETS.ATTENDANCE);
    const existingMap = {};
    existing.forEach(function (row) {
      if (String(row.ClassID) === String(classId) && String(row.Date) === String(dateStr)) {
        existingMap[String(row.StudentID)] = row._rowIndex;
      }
    });

    const nowStr = Utilities.formatDate(
      new Date(),
      APP_CONFIG.TIMEZONE,
      'yyyy-MM-dd HH:mm:ss'
    );
    const savedCount = items.length;

    items.forEach(function (entry) {
      const sid = String(entry.StudentID);
      const status = String(entry.Status || APP_CONFIG.ATTENDANCE_STATUS.PRESENT);
      const note = String(entry.Note || '');
      const rowIdx = existingMap[sid];

      if (rowIdx) {
        updateCellByRow_(APP_CONFIG.SHEETS.ATTENDANCE, rowIdx, 'Status', status);
        updateCellByRow_(APP_CONFIG.SHEETS.ATTENDANCE, rowIdx, 'Note', note);
        updateCellByRow_(APP_CONFIG.SHEETS.ATTENDANCE, rowIdx, 'MarkedBy', auth.user.UserID);
        updateCellByRow_(APP_CONFIG.SHEETS.ATTENDANCE, rowIdx, 'Timestamp', nowStr);
      } else {
        appendRecord_(APP_CONFIG.SHEETS.ATTENDANCE, {
          AttendanceID: generateId_('ATT'),
          Date: String(dateStr),
          ClassID: String(classId),
          StudentID: sid,
          Status: status,
          Note: note,
          MarkedBy: auth.user.UserID,
          Timestamp: nowStr,
        });
      }
    });

    return {
      ok: true,
      data: {
        savedCount: savedCount,
        timestamp: nowStr,
      },
    };
  } finally {
    lock.releaseLock();
  }
}
