/**
 * Xử lý nghiệp vụ điểm danh (bảng ATTENDANCE) và thống kê Tổng quan Dashboard.
 */

function apiGetDashboardData(token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const classesRes = apiGetClasses(token);
  const allAllowedClasses = classesRes.ok ? classesRes.data : [];
  const activeClasses = allAllowedClasses.filter(function (c) {
    return String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
  });
  const allowedClassIds = {};
  activeClasses.forEach(function (c) {
    allowedClassIds[String(c.ClassID)] = true;
  });

  const activeStudentKeys = {};
  const allStudents = readTable_(APP_CONFIG.SHEETS.STUDENTS).filter(function (s) {
    const active = String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
    if (!active) return false;
    const cid = String(s.ClassID || '');
    if (!allowedClassIds[cid]) return false;
    activeStudentKeys[cid + '::' + String(s.StudentID || '')] = true;
    return true;
  });

  const allAttendance = readTable_(APP_CONFIG.SHEETS.ATTENDANCE).filter(function (a) {
    return !!allowedClassIds[String(a.ClassID)];
  });

  // Lọc điểm danh hôm nay (chỉ tính học viên đang học; nếu trùng học viên cùng ngày, lấy bản ghi mới nhất)
  const todayLatest = {};
  allAttendance.forEach(function (a) {
    const key = String(a.ClassID) + '::' + String(a.StudentID);
    if (String(a.Date) === today && activeStudentKeys[key]) {
      todayLatest[key] = a;
    }
  });

  let presentToday = 0;
  let lateToday = 0;
  let absentToday = 0;
  Object.keys(todayLatest).forEach(function (k) {
    const st = String(todayLatest[k].Status || '').trim();
    if (!st) return;
    if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT) presentToday++;
    else if (st === APP_CONFIG.ATTENDANCE_STATUS.LATE) lateToday++;
    else if (
      st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED ||
      st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT
    ) {
      absentToday++;
    }
  });

  // Thống kê theo từng lớp đang mở (dùng cho biểu đồ & bảng tóm tắt lớp)
  const classSummary = activeClasses.map(function (c) {
    let cPresent = 0;
    let cAbsent = 0;
    Object.keys(todayLatest).forEach(function (k) {
      const rec = todayLatest[k];
      if (String(rec.ClassID) !== String(c.ClassID)) return;
      const st = String(rec.Status || '').trim();
      if (!st) return;
      if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT || st === APP_CONFIG.ATTENDANCE_STATUS.LATE) {
        cPresent++;
      } else if (
        st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED ||
        st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT
      ) {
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

  const pendingResetCount =
    auth.user.Role === APP_CONFIG.ROLES.ADMIN ? getPendingResetRequests_().length : 0;

  return {
    ok: true,
    data: {
      today: today,
      pendingResetCount: pendingResetCount,
      classes: allAllowedClasses,
      kpi: {
        totalStudents: allStudents.length,
        totalClasses: activeClasses.length,
        presentToday: presentToday + lateToday,
        lateToday: lateToday,
        absentToday: absentToday,
      },
      classSummary: classSummary,
    },
  };
}

/**
 * Gom toàn bộ dữ liệu làm việc (Tổng quan, Danh sách lớp, Lưới điểm danh của mọi lớp, Học viên, Nhân viên)
 * trong 1 lần gọi máy chủ duy nhất — giúp chuyển trang và đổi lớp trên giao diện đạt 0ms tức thì.
 */
function buildWorkspaceData_(user) {
  const isAdmin = String(user.Role || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN;
  const uid = String(user.UserID || '');
  const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');

  const allUsers = readTable_(APP_CONFIG.SHEETS.USERS);
  const allClasses = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const allStudents = readTable_(APP_CONFIG.SHEETS.STUDENTS);
  const allSessions = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS);
  const allNotes = readTable_(APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES);
  const allAttendance = readTable_(APP_CONFIG.SHEETS.ATTENDANCE);
  const resetRequests = isAdmin ? getPendingResetRequests_() : [];

  const userNameMap = {};
  allUsers.forEach(function (u) {
    userNameMap[String(u.UserID)] = u.FullName || u.Username;
  });

  // Đếm học viên ACTIVE theo lớp + nhóm học viên ACTIVE theo lớp
  const activeCountByClass = {};
  const activeStudentsByClass = {};
  const activeStudentKeys = {};
  allStudents.forEach(function (s) {
    const cid = String(s.ClassID || '').trim();
    if (String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
      activeCountByClass[cid] = (activeCountByClass[cid] || 0) + 1;
      if (!activeStudentsByClass[cid]) activeStudentsByClass[cid] = [];
      activeStudentsByClass[cid].push(s);
      activeStudentKeys[cid + '::' + String(s.StudentID || '')] = true;
    }
  });

  // Danh sách lớp (lọc theo giáo viên nếu không phải Admin)
  const classNameMap = {};
  const classOwner = {};
  const classesByTeacher = {};
  let classes = allClasses.map(function (c) {
    const cid = String(c.ClassID || '');
    const tid = String(c.TeacherID || '').trim();
    const cname = String(c.ClassName || '').trim();
    classNameMap[cid] = cname || cid;
    if (tid) {
      classOwner[cid] = tid;
      if (String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
        if (!classesByTeacher[tid]) classesByTeacher[tid] = [];
        classesByTeacher[tid].push(cname || cid);
      }
    }
    return {
      ClassID: cid,
      ClassName: cname,
      TeacherID: tid,
      TeacherName: userNameMap[tid] || tid || 'Chưa phân công',
      Schedule: String(c.Schedule || '').trim(),
      Room: String(c.Room || '').trim(),
      Status: String(c.Status || 'ACTIVE'),
      Course: String(c.Course || '').trim(),
      OpeningDate: String(c.OpeningDate || '').trim(),
      CourseBook: String(c.CourseBook || '').trim(),
      TotalSessions: parseInt(c.TotalSessions, 10) || 16,
      SessionsPerWeek: parseInt(c.SessionsPerWeek, 10) || 2,
      PreparedBy: String(c.PreparedBy || '').trim(),
      DirectorName: String(c.DirectorName || '').trim(),
      StudentCount: activeCountByClass[cid] || 0,
    };
  });

  if (!isAdmin) {
    classes = classes.filter(function (c) {
      return String(c.TeacherID) === uid;
    });
  }

  const allowedClassIds = {};
  classes.forEach(function (c) {
    allowedClassIds[c.ClassID] = true;
  });

  // Index sessions, notes, attendance theo ClassID trong 1 lượt quét duy nhất
  const sessionsByClass = {};
  allSessions.forEach(function (r) {
    const cid = String(r.ClassID || '');
    if (!allowedClassIds[cid]) return;
    if (!sessionsByClass[cid]) sessionsByClass[cid] = [];
    sessionsByClass[cid].push(r);
  });

  const notesByClass = {};
  allNotes.forEach(function (r) {
    const cid = String(r.ClassID || '');
    if (!allowedClassIds[cid]) return;
    if (!notesByClass[cid]) notesByClass[cid] = {};
    notesByClass[cid][String(r.StudentID)] = String(r.Note || '');
  });

  const marksByClass = {};
  const todayLatest = {};
  const taughtSets = {};

  allAttendance.forEach(function (a) {
    const cid = String(a.ClassID || '');
    const st = String(a.Status || '').trim();
    const sid = String(a.StudentID || '');
    const sno = parseInt(a.SessionNo, 10);

    // Thống kê số buổi dạy cho trang Nhân viên (Admin)
    if (isAdmin && st && classOwner[cid]) {
      const tid = classOwner[cid];
      const keySno = String(a.SessionNo || a.Date || '').trim();
      if (keySno) {
        if (!taughtSets[tid]) taughtSets[tid] = {};
        taughtSets[tid][cid + '::' + keySno] = true;
      }
    }

    if (!allowedClassIds[cid]) return;

    if (!isNaN(sno) && sno >= 1) {
      if (!marksByClass[cid]) marksByClass[cid] = {};
      if (!marksByClass[cid][sid]) marksByClass[cid][sid] = {};
      marksByClass[cid][sid][sno] = st;
    }

    if (String(a.Date) === today && activeStudentKeys[cid + '::' + sid]) {
      todayLatest[cid + '::' + sid] = a;
    }
  });

  const activeClasses = classes.filter(function (c) {
    return String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE';
  });
  const activeClassIdSet = {};
  activeClasses.forEach(function (c) {
    activeClassIdSet[c.ClassID] = true;
  });

  // Tính KPI tổng quan hôm nay (chỉ tính lớp đang mở)
  let presentToday = 0;
  let lateToday = 0;
  let absentToday = 0;
  Object.keys(todayLatest).forEach(function (k) {
    const rec = todayLatest[k];
    if (!activeClassIdSet[String(rec.ClassID)]) return;
    const st = String(rec.Status || '').trim();
    if (!st) return;
    if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT) presentToday++;
    else if (st === APP_CONFIG.ATTENDANCE_STATUS.LATE) lateToday++;
    else if (
      st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED ||
      st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT
    ) {
      absentToday++;
    }
  });

  let totalActiveStudents = 0;
  const classSummary = activeClasses.map(function (c) {
    totalActiveStudents += c.StudentCount || 0;
    let cPresent = 0;
    let cAbsent = 0;
    Object.keys(todayLatest).forEach(function (k) {
      const rec = todayLatest[k];
      if (String(rec.ClassID) !== c.ClassID) return;
      const st = String(rec.Status || '').trim();
      if (!st) return;
      if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT || st === APP_CONFIG.ATTENDANCE_STATUS.LATE) {
        cPresent++;
      } else if (
        st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED ||
        st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT
      ) {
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

  // Dựng sẵn lưới điểm danh cho mọi lớp được phép truy cập (ngày học tự động tính từ OpeningDate + Schedule)
  const grids = {};
  classes.forEach(function (c) {
    const cid = c.ClassID;
    const totalSessions = c.TotalSessions || 16;
    const autoSched = generateClassSessionSchedule_(c.OpeningDate, c.Schedule, totalSessions);
    const sessionsPerWeek = autoSched.weekdays.length || c.SessionsPerWeek || 2;
    const subMap = {};
    (sessionsByClass[cid] || []).forEach(function (r) {
      const sno = parseInt(r.SessionNo, 10);
      if (!isNaN(sno) && sno >= 1 && sno <= totalSessions) {
        subMap[sno] = String(r.SubstituteTeacher || '').trim();
      }
    });

    const sessions = {};
    for (let s = 1; s <= totalSessions; s++) {
      const autoItem = autoSched.configured ? autoSched.sessions[s] : null;
      sessions[s] = {
        sessionNo: s,
        date: autoItem ? autoItem.date : '',
        isoDate: autoItem ? autoItem.isoDate : '',
        substitute: subMap[s] || '',
      };
    }

    const cNotes = notesByClass[cid] || {};
    const cMarks = marksByClass[cid] || {};
    const gridStudents = (activeStudentsByClass[cid] || []).map(function (s, idx) {
      const sid = String(s.StudentID);
      let phone = String(s.ParentPhone || '').trim();
      if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
      return {
        index: idx + 1,
        StudentID: sid,
        FullName: String(s.FullName || '').trim(),
        ParentPhone: phone,
        Note: cNotes[sid] || '',
        marks: cMarks[sid] || {},
      };
    });

    const gridClassInfo = Object.assign({}, c, {
      OpeningDate: autoSched.configured && autoSched.displayRange ? autoSched.displayRange : c.OpeningDate,
      SessionsPerWeek: sessionsPerWeek,
    });

    grids[cid] = {
      classInfo: gridClassInfo,
      totalSessions: totalSessions,
      sessionsPerWeek: sessionsPerWeek,
      scheduleConfigured: autoSched.configured,
      openingStartIso: autoSched.startIso,
      openingEndIso: autoSched.endIso,
      scheduleLabel: autoSched.scheduleLabel,
      sessions: sessions,
      students: gridStudents,
    };
  });

  // Danh sách học viên & nhân viên đầy đủ cho Admin
  const studentsList = isAdmin
    ? allStudents.map(function (s) {
        let phone = String(s.ParentPhone || '').trim();
        if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
        const cid = String(s.ClassID || '').trim();
        return {
          StudentID: String(s.StudentID || ''),
          FullName: String(s.FullName || '').trim(),
          DOB: String(s.DOB || '').trim(),
          ParentPhone: phone,
          ClassID: cid,
          ClassName: classNameMap[cid] || cid || 'Chưa xếp lớp',
          Status: String(s.Status || 'ACTIVE').toUpperCase(),
          Note: String(s.Note || '').trim(),
        };
      })
    : [];

  const usersList = isAdmin
    ? allUsers.map(function (u) {
        const uId = String(u.UserID || '');
        const assigned = classesByTeacher[uId] || [];
        let email = String(u.Email || '').trim();
        if (!email && String(u.Username || '').indexOf('@') !== -1) {
          email = String(u.Username || '').trim();
        }
        let phone = String(u.Phone || '').trim();
        if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
        return {
          UserID: uId,
          Username: String(u.Username || ''),
          FullName: String(u.FullName || ''),
          Role: String(u.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase(),
          Status: normalizeUserStatus_(u.Status),
          Email: email,
          Phone: phone,
          Position: String(u.Position || '').trim(),
          Department: String(u.Department || '').trim(),
          JoinDate: String(u.JoinDate || '').trim(),
          Note: String(u.Note || '').trim(),
          AssignedClasses: assigned,
          ClassCount: assigned.length,
          SessionsTaught: taughtSets[uId] ? Object.keys(taughtSets[uId]).length : 0,
        };
      })
    : [];

  const todayShort = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM');
  const todayDisplay = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM/yyyy');

  return {
    serverTodayIso: today,
    serverTodayShort: todayShort,
    serverTodayDisplay: todayDisplay,
    dashboard: {
      today: today,
      pendingResetCount: resetRequests.length,
      classes: classes,
      kpi: {
        totalStudents: totalActiveStudents,
        totalClasses: activeClasses.length,
        presentToday: presentToday + lateToday,
        lateToday: lateToday,
        absentToday: absentToday,
      },
      classSummary: classSummary,
    },
    classes: classes,
    grids: grids,
    students: studentsList,
    users: usersList,
    resetRequests: resetRequests,
  };
}

/**
 * Gộp kiểm tra phiên đăng nhập + tải trọn gói không gian làm việc trong 1 lần gọi duy nhất.
 */
function apiBootstrap(token) {
  const user = getSessionUser_(token);
  if (!user) {
    return { ok: false, code: 'UNAUTHORIZED', error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' };
  }

  try {
    ensureUsersReady_();
    const users = readTable_(APP_CONFIG.SHEETS.USERS);
    const fresh = users.find(function (u) {
      return String(u.UserID) === String(user.UserID);
    });
    if (fresh) {
      const freshName = String(fresh.FullName || fresh.Username || user.FullName);
      const freshRole = String(fresh.Role || user.Role).toUpperCase();
      if (freshName !== user.FullName || freshRole !== user.Role) {
        user.FullName = freshName;
        user.Role = freshRole;
        CacheService.getScriptCache().put(
          sessionKey_(token),
          JSON.stringify(user),
          APP_CONFIG.SESSION_TTL_SECONDS
        );
      }
    }
  } catch (_e) {}

  return {
    ok: true,
    data: {
      user: user,
      workspace: buildWorkspaceData_(user),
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
  const todayIsoCheck = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  if (String(dateStr) !== todayIsoCheck) {
    return { ok: false, error: 'Chỉ được phép điểm danh cho ngày hôm nay. Không thể điểm danh tiến hoặc lùi.' };
  }
  const batchCls = readTable_(APP_CONFIG.SHEETS.CLASSES).find(function (c) {
    return String(c.ClassID) === String(classId);
  });
  if (batchCls) {
    const batchAuto = generateClassSessionSchedule_(
      batchCls.OpeningDate,
      batchCls.Schedule,
      parseInt(batchCls.TotalSessions, 10) || 16
    );
    if (!batchAuto.configured) {
      return { ok: false, error: 'Lớp học chưa có Ngày khai giảng và lịch học — chưa thể điểm danh.' };
    }
    const hasTodayMatch = Object.keys(batchAuto.sessions).some(function (k) {
      return batchAuto.sessions[k] && batchAuto.sessions[k].isoDate === todayIsoCheck;
    });
    if (!hasTodayMatch) {
      return {
        ok: false,
        error: 'Hôm nay không trùng buổi học nào trong lịch của lớp (' + batchAuto.scheduleLabel + '). Không thể điểm danh.',
      };
    }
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

/**
 * Tải toàn bộ Phiếu điểm danh dạng lưới theo khóa (TUẦN / BUỔI / NGÀY / GV THAY / HỌC VIÊN / SỐ BUỔI VẮNG / GHI CHÚ).
 */
function apiGetAttendanceGrid(token, classId) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const cid = String(classId || '').trim();
  if (!cid) {
    return { ok: false, error: 'Thiếu mã lớp học.' };
  }

  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const cls = classes.find(function (c) {
    return String(c.ClassID) === cid;
  });
  if (!cls) {
    return { ok: false, error: 'Không tìm thấy lớp học.' };
  }

  if (
    auth.user.Role === APP_CONFIG.ROLES.TEACHER &&
    String(cls.TeacherID) !== String(auth.user.UserID)
  ) {
    return { ok: false, error: 'Bạn không phụ trách lớp học này.' };
  }

  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  const teacher = users.find(function (u) {
    return String(u.UserID) === String(cls.TeacherID);
  });

  const totalSessions = parseInt(cls.TotalSessions, 10) || 16;
  const autoSched = generateClassSessionSchedule_(cls.OpeningDate, cls.Schedule, totalSessions);
  const sessionsPerWeek = autoSched.weekdays.length || parseInt(cls.SessionsPerWeek, 10) || 2;

  // Đọc GV dạy thay từng buổi từ CLASS_SESSIONS; ngày học luôn tự động tính từ OpeningDate + Schedule
  const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS).filter(function (r) {
    return String(r.ClassID) === cid;
  });
  const subMap = {};
  sessionRows.forEach(function (r) {
    const sno = parseInt(r.SessionNo, 10);
    if (!isNaN(sno) && sno >= 1 && sno <= totalSessions) {
      subMap[sno] = String(r.SubstituteTeacher || '').trim();
    }
  });
  const sessions = {};
  for (let s = 1; s <= totalSessions; s++) {
    const autoItem = autoSched.configured ? autoSched.sessions[s] : null;
    sessions[s] = {
      sessionNo: s,
      date: autoItem ? autoItem.date : '',
      isoDate: autoItem ? autoItem.isoDate : '',
      substitute: subMap[s] || '',
    };
  }

  // Đọc ghi chú theo khóa của từng học viên (cột NOTE)
  const noteRows = readTable_(APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES).filter(function (r) {
    return String(r.ClassID) === cid;
  });
  const noteMap = {};
  noteRows.forEach(function (r) {
    noteMap[String(r.StudentID)] = String(r.Note || '');
  });

  // Đọc điểm danh các buổi của lớp
  const attRows = readTable_(APP_CONFIG.SHEETS.ATTENDANCE).filter(function (a) {
    return String(a.ClassID) === cid;
  });
  const marksMap = {};
  attRows.forEach(function (a) {
    const sno = parseInt(a.SessionNo, 10);
    if (isNaN(sno) || sno < 1 || sno > totalSessions) return;
    const sid = String(a.StudentID);
    if (!marksMap[sid]) marksMap[sid] = {};
    marksMap[sid][sno] = String(a.Status || '').trim();
  });

  // Danh sách học viên đang học của lớp
  const students = readTable_(APP_CONFIG.SHEETS.STUDENTS)
    .filter(function (s) {
      return (
        String(s.ClassID) === cid &&
        String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
      );
    })
    .map(function (s, idx) {
      const sid = String(s.StudentID);
      let phone = String(s.ParentPhone || '').trim();
      if (/^[1-9]\d{8}$/.test(phone)) {
        phone = '0' + phone;
      }
      return {
        index: idx + 1,
        StudentID: sid,
        FullName: String(s.FullName || '').trim(),
        ParentPhone: phone,
        Note: noteMap[sid] || '',
        marks: marksMap[sid] || {},
      };
    });

  const todayIso = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const todayShort = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM');
  const todayDisplay = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM/yyyy');

  return {
    ok: true,
    data: {
      serverTodayIso: todayIso,
      serverTodayShort: todayShort,
      serverTodayDisplay: todayDisplay,
      classInfo: {
        ClassID: cid,
        ClassName: String(cls.ClassName || '').trim(),
        TeacherID: String(cls.TeacherID || '').trim(),
        TeacherName: teacher ? teacher.FullName || teacher.Username : String(cls.TeacherID || 'Chưa phân công'),
        Schedule: String(cls.Schedule || '').trim(),
        Room: String(cls.Room || '').trim(),
        Status: String(cls.Status || 'ACTIVE').toUpperCase(),
        Course: String(cls.Course || '').trim(),
        OpeningDate: autoSched.configured && autoSched.displayRange ? autoSched.displayRange : String(cls.OpeningDate || '').trim(),
        CourseBook: String(cls.CourseBook || '').trim(),
        TotalSessions: totalSessions,
        SessionsPerWeek: sessionsPerWeek,
        PreparedBy: String(cls.PreparedBy || '').trim(),
        DirectorName: String(cls.DirectorName || '').trim(),
      },
      totalSessions: totalSessions,
      sessionsPerWeek: sessionsPerWeek,
      scheduleConfigured: autoSched.configured,
      openingStartIso: autoSched.startIso,
      openingEndIso: autoSched.endIso,
      scheduleLabel: autoSched.scheduleLabel,
      sessions: sessions,
      students: students,
    },
  };
}

/**
 * Lưu hàng loạt thay đổi trên Phiếu điểm danh lưới (các ô điểm danh, ngày/GV thay của từng buổi, ghi chú học viên).
 */
function apiSaveAttendanceGrid(token, payload) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  if (!cid) {
    return { ok: false, error: 'Thiếu mã lớp học.' };
  }

  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const cls = classes.find(function (c) {
    return String(c.ClassID) === cid;
  });
  if (!cls) {
    return { ok: false, error: 'Không tìm thấy lớp học.' };
  }
  if (
    auth.user.Role === APP_CONFIG.ROLES.TEACHER &&
    String(cls.TeacherID) !== String(auth.user.UserID)
  ) {
    return { ok: false, error: 'Bạn chỉ có thể điểm danh lớp mình phụ trách.' };
  }

  if (String(cls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
    return {
      ok: false,
      error: 'Lớp học này đã đóng sổ — chỉ xem lịch sử, không thể điểm danh thêm.',
    };
  }

  const sessionsInput = Array.isArray(payload.sessions) ? payload.sessions : [];
  const cellsInput = Array.isArray(payload.cells) ? payload.cells : [];
  const notesInput = Array.isArray(payload.notes) ? payload.notes : [];

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const now = new Date();
    const nowStr = Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const todayIso = Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const todayDisplay = Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'dd/MM/yyyy');
    const isAdmin = String(auth.user.Role || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN;

    const totalSessions = parseInt(cls.TotalSessions, 10) || 16;
    const autoSched = generateClassSessionSchedule_(cls.OpeningDate, cls.Schedule, totalSessions);

    // Quy tắc bắt buộc:
    // 1. Lớp phải có Ngày khai giảng + Thứ học (tự tính lịch) mới được điểm danh.
    // 2. CHỈ được điểm danh đúng buổi có ngày học trùng với ngày hiện tại (không điểm danh tiến hoặc lùi).
    for (let i = 0; i < cellsInput.length; i++) {
      const c = cellsInput[i];
      const sno = parseInt(c.sessionNo, 10);
      const stVal = String(c.status || '').trim();
      if (isAdmin && stVal === '') continue;

      if (!autoSched.configured) {
        return {
          ok: false,
          error:
            'Lớp học chưa cập nhật đầy đủ Ngày khai giảng và Thứ học — chưa thể mở sổ điểm danh. Vui lòng cập nhật trong mục Thông tin khóa.',
        };
      }

      const autoItem = autoSched.sessions[sno] || null;
      const sIso = autoItem ? autoItem.isoDate : '';
      if (!sIso || sIso !== todayIso) {
        if (sIso && sIso < todayIso) {
          return {
            ok: false,
            error:
              'Buổi ' +
              sno +
              ' (' +
              formatIsoToVnDate_(sIso) +
              ') đã qua ngày — chỉ được điểm danh ngày hiện hành (' +
              todayDisplay +
              '), không thể điểm danh lùi.',
          };
        }
        if (sIso && sIso > todayIso) {
          return {
            ok: false,
            error:
              'Buổi ' +
              sno +
              ' (' +
              formatIsoToVnDate_(sIso) +
              ') chưa đến ngày học — chỉ được điểm danh ngày hiện hành (' +
              todayDisplay +
              '), không thể điểm danh trước.',
          };
        }
        return {
          ok: false,
          error: 'Chỉ được điểm danh buổi học trùng ngày hôm nay (' + todayDisplay + ').',
        };
      }
    }

    // 1. Lưu thông tin GV dạy thay (ngày học luôn lấy chuẩn từ lịch tự động tính, không cho nhập tay lệch lịch)
    if (sessionsInput.length > 0) {
      const sessionRecords = [];
      sessionsInput.forEach(function (s) {
        const sno = parseInt(s.sessionNo, 10);
        if (isNaN(sno) || sno < 1 || sno > totalSessions) return;
        const autoItem = autoSched.configured ? autoSched.sessions[sno] : null;
        if (!isAdmin && (!autoItem || autoItem.isoDate !== todayIso)) return;
        sessionRecords.push({
          SessionKey: cid + '::S' + sno,
          ClassID: cid,
          SessionNo: sno,
          SessionDate: autoItem ? "'" + autoItem.date : '',
          SubstituteTeacher: String(s.substitute || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
        });
      });
      if (sessionRecords.length > 0) {
        upsertRecordsBatch_(
          APP_CONFIG.SHEETS.CLASS_SESSIONS,
          function (r) {
            return String(r.SessionKey || '').trim();
          },
          sessionRecords
        );
      }
    }

    // 2. Lưu các ô điểm danh thay đổi vào ATTENDANCE
    if (cellsInput.length > 0) {
      const attRecords = cellsInput.map(function (c) {
        const sno = parseInt(c.sessionNo, 10);
        const sid = String(c.studentId || '').trim();
        const autoItem = autoSched.configured ? autoSched.sessions[sno] : null;
        return {
          AttendanceID: generateId_('ATT'),
          Date: autoItem ? autoItem.isoDate : '',
          ClassID: cid,
          StudentID: sid,
          Status: String(c.status || '').trim(),
          Note: '',
          MarkedBy: auth.user.UserID,
          Timestamp: nowStr,
          SessionNo: sno,
        };
      });

      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.ATTENDANCE,
        function (r) {
          const sno = parseInt(r.SessionNo, 10);
          if (!r.ClassID || !r.StudentID || isNaN(sno)) return '';
          return String(r.ClassID) + '::S' + sno + '::' + String(r.StudentID);
        },
        attRecords
      );
    }

    // 3. Lưu ghi chú từng học viên (cột NOTE) vào STUDENT_COURSE_NOTES
    if (notesInput.length > 0) {
      const noteRecords = notesInput.map(function (n) {
        const sid = String(n.studentId || '').trim();
        return {
          NoteKey: cid + '::' + sid,
          ClassID: cid,
          StudentID: sid,
          Note: String(n.note || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
        };
      });
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES,
        function (r) {
          return String(r.NoteKey || '').trim();
        },
        noteRecords
      );
    }

    return {
      ok: true,
      data: {
        savedCells: cellsInput.length,
        savedSessions: sessionsInput.length,
        savedNotes: notesInput.length,
        timestamp: nowStr,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Xóa toàn bộ ngày học và dữ liệu điểm danh của một buổi bị mở nhầm (chỉ dành cho Quản trị viên).
 */
function apiClearAttendanceSession(token, classId, sessionNo) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String(classId || '').trim();
  const sno = parseInt(sessionNo, 10);
  if (!cid || isNaN(sno) || sno < 1) {
    return { ok: false, error: 'Thiếu mã lớp học hoặc số buổi cần xóa.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const deletedSessions = deleteRowsByPredicate_(APP_CONFIG.SHEETS.CLASS_SESSIONS, function (r) {
      return String(r.ClassID) === cid && parseInt(r.SessionNo, 10) === sno;
    });
    const deletedMarks = deleteRowsByPredicate_(APP_CONFIG.SHEETS.ATTENDANCE, function (a) {
      return String(a.ClassID) === cid && parseInt(a.SessionNo, 10) === sno;
    });

    return {
      ok: true,
      data: {
        classId: cid,
        sessionNo: sno,
        deletedSessions: deletedSessions,
        deletedMarks: deletedMarks,
      },
    };
  } finally {
    lock.releaseLock();
  }
}
