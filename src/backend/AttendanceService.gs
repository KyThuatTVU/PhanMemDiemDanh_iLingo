/**
 * Xử lý nghiệp vụ điểm danh (bảng ATTENDANCE), thống kê buổi dạy giáo viên và Tổng quan Dashboard.
 */

/**
 * Tính toán thống kê buổi dạy giáo viên từ dữ liệu điểm danh thực tế (ATTENDANCE + CLASS_SESSIONS + CLASSES).
 * - Khi giáo viên điểm danh học viên cho lớp mình phụ trách, buổi đó tự động được ghi nhận & thống kê.
 * - Phân quyền nghiêm ngặt: Giáo viên chỉ xem được thống kê buổi dạy của chính mình & lớp mình phụ trách.
 */
function computeTeachingStats_(viewerUser, monthFilter, teacherFilter, classFilter, preloadedTables) {
  const isAdmin = String((viewerUser && viewerUser.Role) || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN;
  const viewerUid = String((viewerUser && viewerUser.UserID) || '').trim();
  const targetMonth = String(monthFilter || '').trim(); // yyyy-MM hoặc '' (toàn bộ)
  const targetClassId = String(classFilter || '').trim();
  const effectiveTeacherId = isAdmin ? String(teacherFilter || '').trim() : viewerUid;

  const tables = preloadedTables || {};
  const allUsers = tables.users || readTable_(APP_CONFIG.SHEETS.USERS);
  const allClasses = tables.classes || readTable_(APP_CONFIG.SHEETS.CLASSES);
  const allStudents = tables.students || readTable_(APP_CONFIG.SHEETS.STUDENTS);
  const allSessions = tables.sessions || readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS);
  const allAttendance = tables.attendance || readTable_(APP_CONFIG.SHEETS.ATTENDANCE);

  const userById = {};
  const userByUsername = {};
  allUsers.forEach(function (u) {
    const uid = String(u.UserID || '').trim();
    const uname = String(u.Username || '').trim().toLowerCase();
    if (uid) userById[uid] = u;
    if (uname) userByUsername[uname] = u;
  });

  const resolveTeacherId = function (rawId) {
    const txt = String(rawId || '').trim();
    if (!txt) return '';
    if (userById[txt]) return txt;
    const byU = userByUsername[txt.toLowerCase()];
    return byU ? String(byU.UserID || '').trim() : txt;
  };

  // Bản đồ lớp & sĩ số đang học + lịch tự sinh theo từng lớp
  const activeCountByClass = {};
  allStudents.forEach(function (s) {
    if (String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
      const cid = String(s.ClassID || '').trim();
      activeCountByClass[cid] = (activeCountByClass[cid] || 0) + 1;
    }
  });

  // Bản đồ metadata từng buổi từ CLASS_SESSIONS (gom theo ClassID để hợp nhất lịch điều chỉnh/học bù)
  const sessionMetaMap = {};
  const sessionsByClassStats = {};
  allSessions.forEach(function (r) {
    const cid = String(r.ClassID || '').trim();
    const sno = parseInt(r.SessionNo, 10);
    if (!cid || isNaN(sno) || sno < 1) return;
    sessionMetaMap[cid + '::S' + sno] = r;
    if (!sessionsByClassStats[cid]) sessionsByClassStats[cid] = [];
    sessionsByClassStats[cid].push(r);
  });

  const classById = {};
  const autoSchedByClass = {};
  const allowedClasses = [];
  const allowedClassSet = {};
  allClasses.forEach(function (c) {
    const cid = String(c.ClassID || '').trim();
    if (!cid) return;
    classById[cid] = c;
    autoSchedByClass[cid] = resolveClassSessions_(c, sessionsByClassStats[cid] || []);
    if (isAdmin || isClassOwnedByUser_(c, viewerUser)) {
      allowedClasses.push(c);
      allowedClassSet[cid] = true;
    }
  });

  // Gom toàn bộ dòng điểm danh hợp lệ theo từng buổi học duy nhất (ClassID + SessionNo hoặc ClassID + Date)
  const sessionGroups = {};
  allAttendance.forEach(function (a) {
    const status = String(a.Status || '').trim();
    if (!status) return;
    const cid = String(a.ClassID || '').trim();
    if (!cid) return;
    const cls = classById[cid];
    if (!cls) return;

    const sno = parseInt(a.SessionNo, 10);
    const hasSno = !isNaN(sno) && sno >= 1;
    const rawDateIso = normalizeSessionDateIso_(a.Date) || String(a.Date || '').trim();
    const groupKey = hasSno ? cid + '::S' + sno : cid + '::D' + rawDateIso;
    if (!groupKey) return;

    if (!sessionGroups[groupKey]) {
      sessionGroups[groupKey] = {
        classId: cid,
        sessionNo: hasSno ? sno : 0,
        dateIso: rawDateIso,
        latestByStudent: {},
        markedBy: String(a.MarkedBy || '').trim(),
        timestamp: String(a.Timestamp || '').trim(),
      };
    }

    const grp = sessionGroups[groupKey];
    const sid = String(a.StudentID || '').trim();
    if (sid) {
      grp.latestByStudent[sid] = status;
    }
    if (a.Timestamp && String(a.Timestamp) >= String(grp.timestamp || '')) {
      grp.timestamp = String(a.Timestamp);
      if (a.MarkedBy) grp.markedBy = String(a.MarkedBy).trim();
    }
    if (!grp.dateIso && rawDateIso) grp.dateIso = rawDateIso;
  });

  const sessionList = [];
  const teacherAgg = {};
  const classAgg = {};

  // Khởi tạo trước các giáo viên trong phạm vi quyền xem (kể cả khi 0 buổi trong tháng đang chọn)
  allUsers.forEach(function (u) {
    const uid = String(u.UserID || '').trim();
    if (!uid) return;
    if (!isAdmin && uid !== viewerUid) return;
    if (effectiveTeacherId && uid !== effectiveTeacherId) return;

    const assignedCls = allowedClasses.filter(function (c) {
      return (
        resolveTeacherId(c.TeacherID) === uid &&
        String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
      );
    });
    const isTeacherRole = String(u.Role || '').toUpperCase() === APP_CONFIG.ROLES.TEACHER;
    if (isAdmin && !isTeacherRole && assignedCls.length === 0) return;

    teacherAgg[uid] = {
      TeacherID: uid,
      TeacherName: String(u.FullName || u.Username || uid),
      Username: String(u.Username || ''),
      Position: String(u.Position || (isTeacherRole ? 'Giáo viên' : 'Quản lý')),
      Status: normalizeUserStatus_(u.Status),
      AssignedClassCount: assignedCls.length,
      AssignedClassNames: assignedCls.map(function (c) {
        return String(c.ClassName || c.ClassID);
      }),
      SessionsTaught: 0,
      TotalHours: 0,
      LastTaughtDate: '',
      _classMap: {},
    };
  });

  // Khởi tạo trước bảng theo lớp cho phạm vi được xem
  allowedClasses.forEach(function (c) {
    const cid = String(c.ClassID || '').trim();
    const cTid = resolveTeacherId(c.TeacherID);
    if (isAdmin && effectiveTeacherId && cTid !== effectiveTeacherId) return;
    if (targetClassId && cid !== targetClassId) return;
    const tUser = userById[cTid];
    classAgg[cid] = {
      ClassID: cid,
      ClassName: String(c.ClassName || cid),
      Course: String(c.Course || '').trim(),
      Schedule: String(c.Schedule || '').trim(),
      Room: String(c.Room || '').trim(),
      Status: String(c.Status || 'ACTIVE').toUpperCase(),
      TeacherID: cTid,
      TeacherName: tUser ? String(tUser.FullName || tUser.Username) : cTid || 'Chưa phân công',
      TotalCourseSessions: parseInt(c.TotalSessions, 10) || 16,
      StudentCount: activeCountByClass[cid] || 0,
      SessionsTaught: 0,
      TotalHours: 0,
      LastTaughtDate: '',
    };
  });

  let totalPresentSum = 0;
  let totalMarkedSum = 0;

  Object.keys(sessionGroups).forEach(function (gk) {
    const grp = sessionGroups[gk];
    const cid = grp.classId;
    const cls = classById[cid];
    if (!cls) return;

    // Kiểm tra quyền lớp
    if (!isAdmin && !allowedClassSet[cid]) return;
    if (targetClassId && cid !== targetClassId) return;

    // Xác định ngày chuẩn của buổi học (ưu tiên lịch tự sinh của buổi -> fallback ngày lưu trong ATTENDANCE)
    const autoSched = autoSchedByClass[cid];
    const autoItem = grp.sessionNo > 0 && autoSched && autoSched.sessions ? autoSched.sessions[grp.sessionNo] : null;
    const dateIso = (autoItem && autoItem.isoDate) || grp.dateIso || '';

    // Lọc theo tháng yyyy-MM nếu có chọn
    if (targetMonth && (!dateIso || dateIso.indexOf(targetMonth) !== 0)) return;

    // Xác định giáo viên dạy buổi này:
    // Ưu tiên TeacherID lưu tại thời điểm điểm danh trong CLASS_SESSIONS -> GV phụ trách lớp (CLASSES.TeacherID) -> người điểm danh
    const meta = grp.sessionNo > 0 ? sessionMetaMap[cid + '::S' + grp.sessionNo] : null;
    const metaTid = meta ? resolveTeacherId(meta.TeacherID) : '';
    const ownerTid = resolveTeacherId(cls.TeacherID);
    const markerTid = resolveTeacherId(grp.markedBy);
    const teacherId = metaTid || ownerTid || markerTid;
    if (!teacherId) return;

    if (isAdmin && effectiveTeacherId && teacherId !== effectiveTeacherId) return;

    // Đếm chuyên cần của buổi
    let presentCount = 0;
    let lateCount = 0;
    let excusedCount = 0;
    let absentCount = 0;
    const studentIds = Object.keys(grp.latestByStudent);
    let markedCount = 0;
    studentIds.forEach(function (sid) {
      const st = String(grp.latestByStudent[sid] || '').trim();
      if (!st) return;
      markedCount++;
      if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT) presentCount++;
      else if (st === APP_CONFIG.ATTENDANCE_STATUS.LATE) lateCount++;
      else if (st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED) excusedCount++;
      else if (st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT) absentCount++;
    });
    if (markedCount === 0) return;

    // Khung giờ & số giờ dạy của buổi theo đúng thứ học
    const dow = getIsoWeekday_(dateIso);
    const dayLabel = dow !== -1 ? formatWeekdayVn_(dow, true) : (autoItem ? autoItem.dayLabel : '');
    let timeSlot = (meta && String(meta.TimeSlot || '').trim()) || (autoItem && autoItem.timeRange) || '';
    let durationHours =
      (meta && parseFloat(meta.DurationHours)) || (autoItem && autoItem.durationHours) || 0;
    if (!timeSlot && dow !== -1) {
      const dtMap = parseScheduleDayTimes_(cls.Schedule);
      const slot = dtMap[dow];
      if (slot && (slot.start || slot.end)) {
        timeSlot = slot.start && slot.end ? slot.start + '-' + slot.end : slot.start || slot.end;
        durationHours = calcTimeRangeDurationHours_(slot.start, slot.end);
      }
    }
    if (!durationHours && timeSlot) {
      const tm = timeSlot.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
      if (tm) durationHours = calcTimeRangeDurationHours_(tm[1], tm[2]);
    }
    durationHours = Math.round((durationHours || 0) * 100) / 100;

    const totalStudents = Math.max(activeCountByClass[cid] || 0, markedCount);
    const attended = presentCount + lateCount;
    const rate = totalStudents > 0 ? Math.round((attended / totalStudents) * 100) : 0;
    totalPresentSum += attended;
    totalMarkedSum += totalStudents;

    const tUser = userById[teacherId];
    const teacherName = tUser ? String(tUser.FullName || tUser.Username) : teacherId;
    const mUser = userById[markerTid];
    const markedByName = mUser ? String(mUser.FullName || mUser.Username) : grp.markedBy || '';
    const subTeacher = meta ? String(meta.SubstituteTeacher || '').trim() : '';

    sessionList.push({
      ClassID: cid,
      ClassName: String(cls.ClassName || cid),
      Room: String(cls.Room || '').trim(),
      TeacherID: teacherId,
      TeacherName: teacherName,
      SessionNo: grp.sessionNo,
      DateIso: dateIso,
      DateDisplay: formatIsoToVnDate_(dateIso) || dateIso || '—',
      DayLabel: dayLabel,
      TimeSlot: timeSlot,
      DurationHours: durationHours,
      PresentCount: attended,
      LateCount: lateCount,
      ExcusedCount: excusedCount,
      AbsentCount: excusedCount + absentCount,
      MarkedCount: markedCount,
      TotalStudents: totalStudents,
      AttendanceRate: rate,
      MarkedByName: markedByName,
      SubstituteTeacher: subTeacher,
      Timestamp: grp.timestamp || '',
    });

    // Cộng dồn theo giáo viên
    if (!teacherAgg[teacherId]) {
      const assignedCls = allowedClasses.filter(function (c) {
        return (
          resolveTeacherId(c.TeacherID) === teacherId &&
          String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
        );
      });
      teacherAgg[teacherId] = {
        TeacherID: teacherId,
        TeacherName: teacherName,
        Username: tUser ? String(tUser.Username || '') : '',
        Position: tUser ? String(tUser.Position || 'Giáo viên') : 'Giáo viên',
        Status: tUser ? normalizeUserStatus_(tUser.Status) : 'ACTIVE',
        AssignedClassCount: assignedCls.length,
        AssignedClassNames: assignedCls.map(function (c) {
          return String(c.ClassName || c.ClassID);
        }),
        SessionsTaught: 0,
        TotalHours: 0,
        LastTaughtDate: '',
        _classMap: {},
      };
    }

    const tRow = teacherAgg[teacherId];
    tRow.SessionsTaught++;
    tRow.TotalHours = Math.round((tRow.TotalHours + durationHours) * 100) / 100;
    if (dateIso && (!tRow.LastTaughtDate || dateIso > tRow.LastTaughtDate)) {
      tRow.LastTaughtDate = dateIso;
    }
    if (!tRow._classMap[cid]) {
      tRow._classMap[cid] = {
        ClassID: cid,
        ClassName: String(cls.ClassName || cid),
        TotalCourseSessions: parseInt(cls.TotalSessions, 10) || 16,
        SessionsTaught: 0,
        TotalHours: 0,
      };
    }
    tRow._classMap[cid].SessionsTaught++;
    tRow._classMap[cid].TotalHours = Math.round((tRow._classMap[cid].TotalHours + durationHours) * 100) / 100;

    // Cộng dồn theo lớp
    if (!classAgg[cid]) {
      classAgg[cid] = {
        ClassID: cid,
        ClassName: String(cls.ClassName || cid),
        Course: String(cls.Course || '').trim(),
        Schedule: String(cls.Schedule || '').trim(),
        Room: String(cls.Room || '').trim(),
        Status: String(cls.Status || 'ACTIVE').toUpperCase(),
        TeacherID: teacherId,
        TeacherName: teacherName,
        TotalCourseSessions: parseInt(cls.TotalSessions, 10) || 16,
        StudentCount: activeCountByClass[cid] || 0,
        SessionsTaught: 0,
        TotalHours: 0,
        LastTaughtDate: '',
      };
    }
    classAgg[cid].SessionsTaught++;
    classAgg[cid].TotalHours = Math.round((classAgg[cid].TotalHours + durationHours) * 100) / 100;
    if (dateIso && (!classAgg[cid].LastTaughtDate || dateIso > classAgg[cid].LastTaughtDate)) {
      classAgg[cid].LastTaughtDate = dateIso;
    }
  });

  // Sắp xếp danh sách buổi dạy mới nhất trước
  sessionList.sort(function (a, b) {
    if (a.DateIso !== b.DateIso) return a.DateIso < b.DateIso ? 1 : -1;
    if (a.SessionNo !== b.SessionNo) return b.SessionNo - a.SessionNo;
    return String(a.ClassName).localeCompare(String(b.ClassName));
  });

  const byTeacher = Object.keys(teacherAgg)
    .map(function (uid) {
      const t = teacherAgg[uid];
      const breakdown = Object.keys(t._classMap).map(function (cid) {
        return t._classMap[cid];
      });
      return {
        TeacherID: t.TeacherID,
        TeacherName: t.TeacherName,
        Username: t.Username,
        Position: t.Position,
        Status: t.Status,
        AssignedClassCount: t.AssignedClassCount,
        AssignedClassNames: t.AssignedClassNames,
        SessionsTaught: t.SessionsTaught,
        TotalHours: t.TotalHours,
        LastTaughtDate: formatIsoToVnDate_(t.LastTaughtDate) || '',
        ClassesBreakdown: breakdown,
      };
    })
    .sort(function (a, b) {
      if (b.SessionsTaught !== a.SessionsTaught) return b.SessionsTaught - a.SessionsTaught;
      return String(a.TeacherName).localeCompare(String(b.TeacherName));
    });

  const byClass = Object.keys(classAgg)
    .map(function (cid) {
      const c = classAgg[cid];
      return Object.assign({}, c, {
        LastTaughtDate: formatIsoToVnDate_(c.LastTaughtDate) || '',
      });
    })
    .sort(function (a, b) {
      if (b.SessionsTaught !== a.SessionsTaught) return b.SessionsTaught - a.SessionsTaught;
      return String(a.ClassName).localeCompare(String(b.ClassName));
    });

  let totalHoursAll = 0;
  const activeClassTaughtSet = {};
  const activeTeacherTaughtSet = {};
  sessionList.forEach(function (s) {
    totalHoursAll += s.DurationHours || 0;
    activeClassTaughtSet[s.ClassID] = true;
    activeTeacherTaughtSet[s.TeacherID] = true;
  });
  totalHoursAll = Math.round(totalHoursAll * 100) / 100;

  return {
    monthFilter: targetMonth,
    teacherFilter: effectiveTeacherId,
    classFilter: targetClassId,
    isAdmin: isAdmin,
    summary: {
      totalSessions: sessionList.length,
      totalHours: totalHoursAll,
      activeTeachersCount: Object.keys(activeTeacherTaughtSet).length,
      activeClassesCount: Object.keys(activeClassTaughtSet).length,
      avgAttendanceRate: totalMarkedSum > 0 ? Math.round((totalPresentSum / totalMarkedSum) * 100) : 0,
    },
    byTeacher: byTeacher,
    byClass: byClass,
    sessions: sessionList,
  };
}

/**
 * Tổng hợp dữ liệu giám sát giáo viên dành cho Quản trị viên:
 * - Danh sách giáo viên và các lớp đang giảng dạy
 * - Kiểm tra trạng thái điểm danh từng lớp & từng buổi (đặc biệt cảnh báo ĐỎ khi tới ngày dạy / hôm nay hoặc đã qua ngày mà chưa điểm danh).
 */
function computeTeacherMonitoring_(preloadedTables) {
  const tables = preloadedTables || {};
  const allUsers = tables.users || readTable_(APP_CONFIG.SHEETS.USERS);
  const allClasses = tables.classes || readTable_(APP_CONFIG.SHEETS.CLASSES);
  const allStudents = tables.students || readTable_(APP_CONFIG.SHEETS.STUDENTS);
  const allSessions = tables.sessions || readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS);
  const allAttendance = tables.attendance || readTable_(APP_CONFIG.SHEETS.ATTENDANCE);

  const now = new Date();
  const todayIso = Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const todayDisplay = Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'dd/MM/yyyy');
  const todayDow = getIsoWeekday_(todayIso);
  const todayDayLabel = formatWeekdayVn_(todayDow, false);

  // Đếm sĩ số đang học theo lớp
  const activeCountByClass = {};
  allStudents.forEach(function (s) {
    if (String(s.Status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE') {
      const cid = String(s.ClassID || '').trim();
      if (cid) activeCountByClass[cid] = (activeCountByClass[cid] || 0) + 1;
    }
  });

  // Gom session metadata theo ClassID
  const sessionsByClass = {};
  allSessions.forEach(function (r) {
    const cid = String(r.ClassID || '').trim();
    if (!cid) return;
    if (!sessionsByClass[cid]) sessionsByClass[cid] = [];
    sessionsByClass[cid].push(r);
  });

  // Gom dữ liệu điểm danh hợp lệ theo ClassID -> SessionNo -> StudentID -> Status
  const marksByClassSession = {};
  allAttendance.forEach(function (a) {
    const cid = String(a.ClassID || '').trim();
    const sid = String(a.StudentID || '').trim();
    const sno = parseInt(a.SessionNo, 10);
    const st = String(a.Status || '').trim();
    if (!cid || !sid || isNaN(sno) || sno < 1 || !st) return;
    if (!marksByClassSession[cid]) marksByClassSession[cid] = {};
    if (!marksByClassSession[cid][sno]) marksByClassSession[cid][sno] = {};
    marksByClassSession[cid][sno][sid] = st;
  });

  // Phân tích trạng thái điểm danh chi tiết cho từng lớp
  const classDetailById = {};
  const ownerClassIdsByTeacher = {};
  allClasses.forEach(function (c) {
    const cid = String(c.ClassID || '').trim();
    if (!cid) return;
    const tid = String(c.TeacherID || '').trim();
    const isActive = String(c.Status || 'ACTIVE').trim().toUpperCase() === 'ACTIVE';
    if (tid) {
      if (!ownerClassIdsByTeacher[tid]) ownerClassIdsByTeacher[tid] = [];
      ownerClassIdsByTeacher[tid].push(cid);
    }

    const totalSessions = parseInt(c.TotalSessions, 10) || 16;
    const resolved = resolveClassSessions_(c, sessionsByClass[cid] || []);
    const studentCount = activeCountByClass[cid] || 0;
    const classMarks = marksByClassSession[cid] || {};

    const sessionList = [];
    let todaySession = null;
    const missingPastSessions = [];
    let nextSession = null;
    let markedSessionsCount = 0;
    let activeScheduledCount = 0;

    for (let s = 1; s <= totalSessions; s++) {
      const so = resolved.sessions[s] || {};
      const stMap = classMarks[s] || {};
      const studentIds = Object.keys(stMap);
      let markedCount = 0;
      let presentCount = 0;
      let absentCount = 0;
      studentIds.forEach(function (sid) {
        const st = stMap[sid];
        if (!st) return;
        markedCount++;
        if (st === APP_CONFIG.ATTENDANCE_STATUS.PRESENT || st === APP_CONFIG.ATTENDANCE_STATUS.LATE) {
          presentCount++;
        } else if (st === APP_CONFIG.ATTENDANCE_STATUS.EXCUSED || st === APP_CONFIG.ATTENDANCE_STATUS.ABSENT) {
          absentCount++;
        }
      });

      const isMarked = markedCount > 0;
      const isCancelled = !!so.isCancelled;
      const isoDate = so.isoDate || '';
      if (!isCancelled) activeScheduledCount++;
      if (isMarked) markedSessionsCount++;

      let state = 'upcoming';
      if (isCancelled) {
        state = 'cancelled';
      } else if (isoDate && isoDate === todayIso) {
        state = isMarked ? 'today_done' : 'today_missing';
      } else if (isoDate && isoDate < todayIso) {
        state = isMarked ? 'past_done' : 'past_missing';
      }

      const item = {
        sessionNo: s,
        date: so.date || '',
        isoDate: isoDate,
        dayLabel: so.dayLabel || '',
        timeRange: so.timeRange || '',
        isCancelled: isCancelled,
        isRescheduled: !!so.isRescheduled,
        allowUnlock: !!so.allowUnlock,
        overrideNote: so.overrideNote || '',
        isMarked: isMarked,
        markedCount: markedCount,
        presentCount: presentCount,
        absentCount: absentCount,
        state: state,
      };
      sessionList.push(item);

      if (!isCancelled && isoDate) {
        if (isoDate === todayIso && !todaySession) {
          todaySession = item;
        } else if (isoDate < todayIso && !isMarked) {
          missingPastSessions.push(item);
        } else if (isoDate > todayIso && !nextSession) {
          nextSession = item;
        }
      }
    }

    const missingToday = !!(isActive && todaySession && !todaySession.isMarked);
    const doneToday = !!(isActive && todaySession && todaySession.isMarked);
    const missingPastCount = isActive ? missingPastSessions.length : 0;
    const isAlertRed = isActive && (missingToday || missingPastCount > 0);

    let statusCode = 'NO_CLASS_TODAY';
    let statusLabel = 'Hôm nay không có lịch';
    if (!isActive) {
      statusCode = 'CLOSED';
      statusLabel = 'Lớp đã đóng sổ';
    } else if (!resolved.configured) {
      statusCode = 'UNCONFIGURED';
      statusLabel = 'Chưa cấu hình lịch học';
    } else if (missingToday) {
      statusCode = 'TODAY_MISSING';
      statusLabel = 'Hôm nay chưa điểm danh';
    } else if (missingPastCount > 0) {
      statusCode = 'PAST_MISSING';
      statusLabel = 'Thiếu điểm danh ' + missingPastCount + ' buổi';
    } else if (doneToday) {
      statusCode = 'TODAY_DONE';
      statusLabel = 'Đã điểm danh hôm nay';
    } else if (!nextSession) {
      statusCode = 'COMPLETED';
      statusLabel = 'Đã hoàn thành lịch học';
    }

    classDetailById[cid] = {
      ClassID: cid,
      ClassName: String(c.ClassName || cid).trim(),
      Course: String(c.Course || '').trim(),
      Room: String(c.Room || '').trim(),
      Schedule: String(c.Schedule || '').trim(),
      OpeningDate: resolved.configured && resolved.displayRange ? resolved.displayRange : String(c.OpeningDate || '').trim(),
      Status: isActive ? 'ACTIVE' : 'CLOSED',
      TeacherID: tid,
      StudentCount: studentCount,
      TotalSessions: totalSessions,
      ActiveScheduledCount: activeScheduledCount,
      MarkedSessionsCount: markedSessionsCount,
      ScheduleConfigured: resolved.configured,
      HasTodaySession: !!(isActive && todaySession),
      TodaySession: todaySession,
      MissingToday: missingToday,
      DoneToday: doneToday,
      MissingPastCount: missingPastCount,
      MissingPastSessions: missingPastSessions,
      NextSession: nextSession,
      IsAlertRed: isAlertRed,
      StatusCode: statusCode,
      StatusLabel: statusLabel,
      Sessions: sessionList,
    };
  });

  // Tổng hợp theo từng giáo viên (bao gồm mọi user vai trò TEACHER hoặc ADMIN đang trực tiếp phụ trách lớp)
  const teachers = [];
  let totalActiveTeachers = 0;
  let teachersWithClassToday = 0;
  let teachersAlertRed = 0;
  let teachersTodayDoneAll = 0;
  let totalMissingTodayClasses = 0;
  let totalMissingPastSessions = 0;

  allUsers.forEach(function (u) {
    const uid = String(u.UserID || '').trim();
    if (!uid) return;
    const role = String(u.Role || APP_CONFIG.ROLES.TEACHER).trim().toUpperCase();
    const status = normalizeUserStatus_(u.Status);
    const uname = String(u.Username || '').trim();

    const explicitIds = role === APP_CONFIG.ROLES.ADMIN ? [] : parseAllowedClassIds_(u.AllowedClasses);
    const ownedIds = ownerClassIdsByTeacher[uid] || [];
    const mergedSet = {};
    explicitIds.concat(ownedIds).forEach(function (cid) {
      if (classDetailById[cid]) mergedSet[cid] = true;
    });
    const classIds = Object.keys(mergedSet);
    const activeClasses = classIds
      .map(function (cid) {
        return classDetailById[cid];
      })
      .filter(function (c) {
        return c.Status === 'ACTIVE';
      })
      .sort(function (a, b) {
        const rank = function (x) {
          if (x.StatusCode === 'TODAY_MISSING') return 0;
          if (x.StatusCode === 'PAST_MISSING') return 1;
          if (x.StatusCode === 'TODAY_DONE') return 2;
          return 3;
        };
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return String(a.ClassName).localeCompare(String(b.ClassName));
      });
    const closedClassesCount = classIds.length - activeClasses.length;

    // Bỏ qua Admin không đứng lớp nào (chỉ hiển thị GV và các tài khoản có phân công lớp)
    if (role === APP_CONFIG.ROLES.ADMIN && activeClasses.length === 0) return;

    let todayClassesCount = 0;
    let todayMissingCount = 0;
    let todayDoneCount = 0;
    let pastMissingCount = 0;
    let totalMarkedSessions = 0;

    activeClasses.forEach(function (cls) {
      if (cls.HasTodaySession) todayClassesCount++;
      if (cls.MissingToday) todayMissingCount++;
      if (cls.DoneToday) todayDoneCount++;
      pastMissingCount += cls.MissingPastCount || 0;
      totalMarkedSessions += cls.MarkedSessionsCount || 0;
    });

    const isActiveUser = status === 'ACTIVE';
    const isAlertRed = isActiveUser && (todayMissingCount > 0 || pastMissingCount > 0);
    let statusCode = 'OK';
    let statusLabel = 'Đủ điểm danh';
    let sortPriority = 4;

    if (!isActiveUser) {
      statusCode = 'INACTIVE';
      statusLabel = status === 'ON_LEAVE' ? 'Tạm nghỉ' : 'Đã khóa';
      sortPriority = 6;
    } else if (todayMissingCount > 0) {
      statusCode = 'TODAY_MISSING';
      statusLabel = 'Hôm nay chưa điểm danh (' + todayMissingCount + ' lớp)';
      sortPriority = 0;
    } else if (pastMissingCount > 0) {
      statusCode = 'PAST_MISSING';
      statusLabel = 'Thiếu điểm danh ' + pastMissingCount + ' buổi';
      sortPriority = 1;
    } else if (todayClassesCount > 0 && todayDoneCount === todayClassesCount) {
      statusCode = 'TODAY_DONE';
      statusLabel = 'Đã điểm danh đủ hôm nay';
      sortPriority = 2;
    } else if (activeClasses.length === 0) {
      statusCode = 'UNASSIGNED';
      statusLabel = 'Chưa phân lớp dạy';
      sortPriority = 5;
    } else {
      statusCode = 'OK';
      statusLabel = 'Hôm nay không có lịch';
      sortPriority = 3;
    }

    if (isActiveUser) {
      totalActiveTeachers++;
      if (todayClassesCount > 0) teachersWithClassToday++;
      if (isAlertRed) teachersAlertRed++;
      if (todayClassesCount > 0 && todayMissingCount === 0 && pastMissingCount === 0) {
        teachersTodayDoneAll++;
      }
      totalMissingTodayClasses += todayMissingCount;
      totalMissingPastSessions += pastMissingCount;
    }

    let email = String(u.Email || '').trim();
    if (!email && uname.indexOf('@') !== -1) email = uname;
    let phone = String(u.Phone || '').trim();
    if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;

    teachers.push({
      UserID: uid,
      Username: uname,
      FullName: String(u.FullName || uname || uid).trim(),
      Role: role,
      Status: status,
      Position: String(u.Position || (role === APP_CONFIG.ROLES.ADMIN ? 'Quản lý' : 'Giáo viên')).trim(),
      Email: email,
      Phone: phone,
      ActiveClassCount: activeClasses.length,
      ClosedClassCount: closedClassesCount,
      TodayClassesCount: todayClassesCount,
      TodayMissingCount: todayMissingCount,
      TodayDoneCount: todayDoneCount,
      PastMissingCount: pastMissingCount,
      TotalMarkedSessions: totalMarkedSessions,
      IsAlertRed: isAlertRed,
      StatusCode: statusCode,
      StatusLabel: statusLabel,
      _sortPriority: sortPriority,
      Classes: activeClasses,
    });
  });

  teachers.sort(function (a, b) {
    if (a._sortPriority !== b._sortPriority) return a._sortPriority - b._sortPriority;
    if (b.TodayMissingCount !== a.TodayMissingCount) return b.TodayMissingCount - a.TodayMissingCount;
    if (b.PastMissingCount !== a.PastMissingCount) return b.PastMissingCount - a.PastMissingCount;
    return String(a.FullName).localeCompare(String(b.FullName));
  });

  teachers.forEach(function (t) {
    delete t._sortPriority;
  });

  return {
    todayIso: todayIso,
    todayDisplay: todayDisplay,
    todayDayLabel: todayDayLabel,
    summary: {
      totalTeachers: teachers.length,
      activeTeachers: totalActiveTeachers,
      teachersWithClassToday: teachersWithClassToday,
      teachersAlertRed: teachersAlertRed,
      teachersTodayDoneAll: teachersTodayDoneAll,
      totalMissingTodayClasses: totalMissingTodayClasses,
      totalMissingPastSessions: totalMissingPastSessions,
    },
    teachers: teachers,
  };
}

/**
 * API lấy dữ liệu giám sát giáo viên & trạng thái điểm danh từng lớp (chỉ Quản trị viên).
 */
function apiGetTeacherMonitoring(token) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  return {
    ok: true,
    data: computeTeacherMonitoring_(),
  };
}

/**
 * API lấy thống kê buổi dạy giáo viên (Admin xem toàn trung tâm; Giáo viên chỉ xem đúng của mình).
 */
function apiGetTeachingStats(token, monthFilter, teacherFilter, classFilter) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  return {
    ok: true,
    data: computeTeachingStats_(auth.user, monthFilter, teacherFilter, classFilter),
  };
}

function apiGetDashboardData(token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const currentMonth = today.slice(0, 7);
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

  const monthTeaching = computeTeachingStats_(auth.user, currentMonth, '', '');

  return {
    ok: true,
    data: {
      today: today,
      currentMonth: currentMonth,
      pendingResetCount: pendingResetCount,
      classes: allAllowedClasses,
      kpi: {
        totalStudents: allStudents.length,
        totalClasses: activeClasses.length,
        presentToday: presentToday + lateToday,
        lateToday: lateToday,
        absentToday: absentToday,
        sessionsTaughtMonth: monthTeaching.summary.totalSessions,
        hoursTaughtMonth: monthTeaching.summary.totalHours,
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
      return isClassOwnedByUser_(c, user);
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

  // Dựng sẵn lưới điểm danh cho mọi lớp được phép truy cập (hợp nhất lịch tự động + điều chỉnh nghỉ lễ / học bù / mở khóa)
  const grids = {};
  classes.forEach(function (c) {
    const cid = c.ClassID;
    const totalSessions = c.TotalSessions || 16;
    const resolved = resolveClassSessions_(c, sessionsByClass[cid] || []);
    const sessionsPerWeek = resolved.weekdays.length || c.SessionsPerWeek || 2;
    const sessions = resolved.sessions;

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
      OpeningDate: resolved.configured && resolved.displayRange ? resolved.displayRange : c.OpeningDate,
      SessionsPerWeek: sessionsPerWeek,
    });

    grids[cid] = {
      classInfo: gridClassInfo,
      totalSessions: totalSessions,
      sessionsPerWeek: sessionsPerWeek,
      scheduleConfigured: resolved.configured,
      openingStartIso: resolved.startIso,
      openingEndIso: resolved.endIso,
      scheduleLabel: resolved.scheduleLabel,
      hasOverrides: resolved.hasOverrides,
      cancelledCount: resolved.cancelledCount || 0,
      activeSessionCount: resolved.activeSessionCount || totalSessions,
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

  const currentMonth = today.slice(0, 7);
  const preloaded = {
    users: allUsers,
    classes: allClasses,
    students: allStudents,
    sessions: allSessions,
    attendance: allAttendance,
  };
  const teachingStats = computeTeachingStats_(user, currentMonth, '', '', preloaded);

  // Đồng bộ thống kê buổi dạy & giờ dạy toàn bộ cho danh sách nhân viên (Admin)
  const allTimeStats = isAdmin ? computeTeachingStats_(user, '', '', '', preloaded) : null;
  const userStatsMap = {};
  if (allTimeStats && Array.isArray(allTimeStats.byTeacher)) {
    allTimeStats.byTeacher.forEach(function (t) {
      userStatsMap[t.TeacherID] = {
        sessions: t.SessionsTaught || 0,
        hours: t.TotalHours || 0,
      };
    });
  }

  const classObjById = {};
  const ownerClassIdsByTeacher = {};
  allClasses.forEach(function (c) {
    const cid = String(c.ClassID || '').trim();
    const tid = String(c.TeacherID || '').trim();
    if (!cid) return;
    classObjById[cid] = c;
    if (tid) {
      if (!ownerClassIdsByTeacher[tid]) ownerClassIdsByTeacher[tid] = [];
      ownerClassIdsByTeacher[tid].push(cid);
    }
  });

  const usersList = isAdmin
    ? allUsers.map(function (u) {
        const uId = String(u.UserID || '');
        const uRole = String(u.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase();
        const explicitIds = parseAllowedClassIds_(u.AllowedClasses);
        const ownedIds = ownerClassIdsByTeacher[uId] || [];
        const mergedSet = {};
        explicitIds.concat(ownedIds).forEach(function (cid) {
          if (classObjById[cid]) mergedSet[cid] = true;
        });
        const allowedClassIds = Object.keys(mergedSet);
        const assigned = allowedClassIds
          .filter(function (cid) {
            return String((classObjById[cid] && classObjById[cid].Status) || 'ACTIVE').toUpperCase() === 'ACTIVE';
          })
          .map(function (cid) {
            return String((classObjById[cid] && classObjById[cid].ClassName) || cid);
          });
        let email = String(u.Email || '').trim();
        if (!email && String(u.Username || '').indexOf('@') !== -1) {
          email = String(u.Username || '').trim();
        }
        let phone = String(u.Phone || '').trim();
        if (/^[1-9]\d{8}$/.test(phone)) phone = '0' + phone;
        const stInfo = userStatsMap[uId] || { sessions: 0, hours: 0 };
        return {
          UserID: uId,
          Username: String(u.Username || ''),
          FullName: String(u.FullName || ''),
          Role: uRole,
          IsPrimaryAdmin: isPrimaryAdmin_(u),
          Status: normalizeUserStatus_(u.Status),
          Email: email,
          Phone: phone,
          Position: String(u.Position || '').trim(),
          Department: String(u.Department || '').trim(),
          JoinDate: String(u.JoinDate || '').trim(),
          Note: String(u.Note || '').trim(),
          AllowedClassIds: uRole === APP_CONFIG.ROLES.ADMIN ? [] : allowedClassIds,
          AssignedClasses: assigned,
          ClassCount: assigned.length,
          SessionsTaught: stInfo.sessions,
          HoursTaught: stInfo.hours,
        };
      })
    : [];

  const todayShort = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM');
  const todayDisplay = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM/yyyy');

  const teacherMonitoring = isAdmin ? computeTeacherMonitoring_(preloaded) : null;

  return {
    serverTodayIso: today,
    serverTodayShort: todayShort,
    serverTodayDisplay: todayDisplay,
    dashboard: {
      today: today,
      currentMonth: currentMonth,
      pendingResetCount: resetRequests.length,
      classes: classes,
      kpi: {
        totalStudents: totalActiveStudents,
        totalClasses: activeClasses.length,
        presentToday: presentToday + lateToday,
        lateToday: lateToday,
        absentToday: absentToday,
        sessionsTaughtMonth: teachingStats.summary.totalSessions,
        hoursTaughtMonth: teachingStats.summary.totalHours,
      },
      classSummary: classSummary,
    },
    classes: classes,
    grids: grids,
    students: studentsList,
    users: usersList,
    resetRequests: resetRequests,
    teachingStats: teachingStats,
    teacherMonitoring: teacherMonitoring,
  };
}

/**
 * Gộp kiểm tra phiên đăng nhập + tải trọn gói không gian làm việc trong 1 lần gọi duy nhất.
 */
function apiBootstrap(token) {
  try {
    ensureUsersReady_();
  } catch (_e) {}

  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  return {
    ok: true,
    data: {
      user: auth.user,
      workspace: buildWorkspaceData_(auth.user),
    },
  };
}

function apiGetAttendanceBoard(token, classId, dateStr) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const cid = String(classId || '').trim();
  const cls = readTable_(APP_CONFIG.SHEETS.CLASSES).find(function (c) {
    return String(c.ClassID) === cid;
  });
  if (!cls) {
    return { ok: false, error: 'Không tìm thấy lớp học.' };
  }
  if (!isClassOwnedByUser_(cls, auth.user)) {
    return { ok: false, code: 'FORBIDDEN', error: 'Bạn chỉ có thể xem điểm danh lớp mình phụ trách.' };
  }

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
  if (!batchCls) {
    return { ok: false, error: 'Không tìm thấy lớp học.' };
  }
  if (!isClassOwnedByUser_(batchCls, auth.user)) {
    return { ok: false, code: 'FORBIDDEN', error: 'Bạn chỉ có thể điểm danh lớp mình phụ trách.' };
  }
  if (String(batchCls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
    return { ok: false, error: 'Lớp học này đã đóng sổ — không thể điểm danh thêm.' };
  }

  const batchSessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS).filter(function (r) {
    return String(r.ClassID) === String(classId);
  });
  const batchResolved = resolveClassSessions_(batchCls, batchSessionRows);
  if (!batchResolved.configured) {
    return { ok: false, error: 'Lớp học chưa có Ngày khai giảng và lịch học — chưa thể điểm danh.' };
  }
  let matchedSessionNo = 0;
  Object.keys(batchResolved.sessions).forEach(function (k) {
    const it = batchResolved.sessions[k];
    if (it && !it.isCancelled && (it.isoDate === todayIsoCheck || it.allowUnlock) && !matchedSessionNo) {
      matchedSessionNo = parseInt(k, 10);
    }
  });
  if (!matchedSessionNo) {
    return {
      ok: false,
      error: 'Hôm nay không trùng buổi học nào trong lịch của lớp (' + batchResolved.scheduleLabel + '). Không thể điểm danh.',
    };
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
        if (matchedSessionNo > 0) {
          updateCellByRow_(APP_CONFIG.SHEETS.ATTENDANCE, rowIdx, 'SessionNo', matchedSessionNo);
        }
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
          SessionNo: matchedSessionNo || '',
        });
      }
    });

    // Tự động ghi nhận buổi dạy cho giáo viên phụ trách lớp khi hoàn tất điểm danh
    if (matchedSessionNo > 0) {
      const effItem = batchResolved.sessions[matchedSessionNo] || {};
      const classTeacherId = String(batchCls.TeacherID || '').trim() || String(auth.user.UserID || '');
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.CLASS_SESSIONS,
        function (r) {
          return String(r.SessionKey || '').trim();
        },
        [
          {
            SessionKey: String(classId) + '::S' + matchedSessionNo,
            ClassID: String(classId),
            SessionNo: matchedSessionNo,
            SessionDate: effItem.date ? "'" + effItem.date : '',
            TeacherID: classTeacherId,
            TimeSlot: effItem.timeRange || '',
            DurationHours: effItem.durationHours || 0,
            UpdatedBy: auth.user.UserID,
            UpdatedAt: nowStr,
          },
        ]
      );
    }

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

  if (!isClassOwnedByUser_(cls, auth.user)) {
    return { ok: false, code: 'FORBIDDEN', error: 'Bạn không phụ trách lớp học này.' };
  }

  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  const teacher = users.find(function (u) {
    return String(u.UserID) === String(cls.TeacherID);
  });

  const totalSessions = parseInt(cls.TotalSessions, 10) || 16;

  // Đọc dữ liệu từng buổi từ CLASS_SESSIONS và hợp nhất với lịch tự động (hỗ trợ học bù / nghỉ lễ đẩy lịch / mở khóa)
  const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS).filter(function (r) {
    return String(r.ClassID) === cid;
  });
  const resolved = resolveClassSessions_(cls, sessionRows);
  const sessionsPerWeek = resolved.weekdays.length || parseInt(cls.SessionsPerWeek, 10) || 2;
  const sessions = resolved.sessions;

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
        OpeningDate: resolved.configured && resolved.displayRange ? resolved.displayRange : String(cls.OpeningDate || '').trim(),
        CourseBook: String(cls.CourseBook || '').trim(),
        TotalSessions: totalSessions,
        SessionsPerWeek: sessionsPerWeek,
        PreparedBy: String(cls.PreparedBy || '').trim(),
        DirectorName: String(cls.DirectorName || '').trim(),
      },
      totalSessions: totalSessions,
      sessionsPerWeek: sessionsPerWeek,
      scheduleConfigured: resolved.configured,
      openingStartIso: resolved.startIso,
      openingEndIso: resolved.endIso,
      scheduleLabel: resolved.scheduleLabel,
      hasOverrides: resolved.hasOverrides,
      cancelledCount: resolved.cancelledCount || 0,
      activeSessionCount: resolved.activeSessionCount || totalSessions,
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
  if (!isClassOwnedByUser_(cls, auth.user)) {
    return { ok: false, code: 'FORBIDDEN', error: 'Bạn chỉ có thể điểm danh lớp mình phụ trách.' };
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
    const existingClassSessionRows = [];
    const existingClassSessions = {};
    readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS).forEach(function (r) {
      if (String(r.ClassID) === cid) {
        existingClassSessionRows.push(r);
        const sNum = parseInt(r.SessionNo, 10);
        if (!isNaN(sNum)) existingClassSessions[sNum] = r;
      }
    });
    const resolved = resolveClassSessions_(cls, existingClassSessionRows);

    // Quy tắc bắt buộc:
    // 1. Lớp phải có Ngày khai giảng + Thứ học (tự tính lịch) mới được điểm danh.
    // 2. CHỈ được điểm danh đúng buổi có ngày học hiệu lực trùng ngày hôm nay HOẶC buổi được Admin mở khóa bổ sung (AllowUnlock).
    for (let i = 0; i < cellsInput.length; i++) {
      const c = cellsInput[i];
      const sno = parseInt(c.sessionNo, 10);
      const stVal = String(c.status || '').trim();
      if (isAdmin && stVal === '') continue;

      if (!resolved.configured) {
        return {
          ok: false,
          error:
            'Lớp học chưa cập nhật đầy đủ Ngày khai giảng và Thứ học — chưa thể mở sổ điểm danh. Vui lòng cập nhật trong mục Thông tin khóa.',
        };
      }

      const effItem = resolved.sessions[sno] || null;
      if (effItem && effItem.isCancelled) {
        return {
          ok: false,
          error:
            'Buổi ' +
            sno +
            ' (' +
            (effItem.date || '') +
            ') đã được báo NGHỈ' +
            (effItem.overrideNote ? ' (' + effItem.overrideNote + ')' : '') +
            ' — không thể điểm danh.',
        };
      }
      const sIso = effItem ? effItem.isoDate : '';
      const isUnlocked = !!(effItem && effItem.allowUnlock);
      if (!isUnlocked && (!sIso || sIso !== todayIso)) {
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
              ') hoặc buổi được Quản trị viên mở khóa bổ sung.',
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
              ') hoặc buổi được Quản trị viên mở khóa bổ sung.',
          };
        }
        return {
          ok: false,
          error: 'Chỉ được điểm danh buổi học trùng ngày hôm nay (' + todayDisplay + ') hoặc buổi được Admin mở khóa.',
        };
      }
    }

    const classTeacherId = String(cls.TeacherID || '').trim() || String(auth.user.UserID || '');

    // Kiểm tra học viên thuộc đúng lớp (chống sửa chéo lớp)
    const classStudentIds = {};
    readTable_(APP_CONFIG.SHEETS.STUDENTS).forEach(function (st) {
      if (String(st.ClassID || '').trim() === cid) {
        classStudentIds[String(st.StudentID || '').trim()] = true;
      }
    });

    // 1. Lưu thông tin GV dạy thay + ghi nhận buổi dạy cho GV phụ trách lớp (giữ nguyên cấu hình ngày bù/mở khóa)
    const sessionUpsertMap = {};

    if (sessionsInput.length > 0) {
      sessionsInput.forEach(function (s) {
        const sno = parseInt(s.sessionNo, 10);
        if (isNaN(sno) || sno < 1 || sno > totalSessions) return;
        const effItem = resolved.configured ? resolved.sessions[sno] : null;
        if (!isAdmin && (!effItem || (effItem.isoDate !== todayIso && !effItem.allowUnlock))) return;
        const prev = existingClassSessions[sno] || {};
        sessionUpsertMap[sno] = {
          SessionKey: cid + '::S' + sno,
          ClassID: cid,
          SessionNo: sno,
          SessionDate: effItem ? "'" + effItem.date : '',
          SubstituteTeacher: String(s.substitute || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
          TeacherID: String(prev.TeacherID || '').trim() || classTeacherId,
          TimeSlot: effItem ? effItem.timeRange || '' : '',
          DurationHours: effItem ? effItem.durationHours || 0 : 0,
          CustomDateIso: String(prev.CustomDateIso || '').trim(),
          CustomTimeSlot: String(prev.CustomTimeSlot || '').trim(),
          OverrideNote: String(prev.OverrideNote || '').trim(),
          AllowUnlock: String(prev.AllowUnlock || '').trim(),
          SessionStatus: String(prev.SessionStatus || '').trim(),
        };
      });
    }

    // 2. Lưu các ô điểm danh thay đổi vào ATTENDANCE và tự động ghi nhận buổi dạy cho GV của lớp
    const recordedSessionNos = [];
    if (cellsInput.length > 0) {
      const attRecords = [];
      const touchedTaughtSessions = {};
      cellsInput.forEach(function (c) {
        const sno = parseInt(c.sessionNo, 10);
        const sid = String(c.studentId || '').trim();
        if (!sid || isNaN(sno) || sno < 1 || sno > totalSessions) return;
        if (!isAdmin && !classStudentIds[sid]) return;
        const stVal = String(c.status || '').trim();
        const effItem = resolved.configured ? resolved.sessions[sno] : null;
        attRecords.push({
          AttendanceID: generateId_('ATT'),
          Date: effItem ? effItem.isoDate : '',
          ClassID: cid,
          StudentID: sid,
          Status: stVal,
          Note: '',
          MarkedBy: auth.user.UserID,
          Timestamp: nowStr,
          SessionNo: sno,
        });
        if (stVal) {
          touchedTaughtSessions[sno] = true;
        }
      });

      if (attRecords.length > 0) {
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

      Object.keys(touchedTaughtSessions).forEach(function (snoStr) {
        const sno = parseInt(snoStr, 10);
        recordedSessionNos.push(sno);
        const effItem = resolved.configured ? resolved.sessions[sno] : null;
        const prev = existingClassSessions[sno] || {};
        if (!sessionUpsertMap[sno]) {
          sessionUpsertMap[sno] = {
            SessionKey: cid + '::S' + sno,
            ClassID: cid,
            SessionNo: sno,
            SessionDate: effItem ? "'" + effItem.date : '',
            SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
            UpdatedBy: auth.user.UserID,
            UpdatedAt: nowStr,
            TeacherID: classTeacherId,
            TimeSlot: effItem ? effItem.timeRange || '' : '',
            DurationHours: effItem ? effItem.durationHours || 0 : 0,
            CustomDateIso: String(prev.CustomDateIso || '').trim(),
            CustomTimeSlot: String(prev.CustomTimeSlot || '').trim(),
            OverrideNote: String(prev.OverrideNote || '').trim(),
            AllowUnlock: String(prev.AllowUnlock || '').trim(),
            SessionStatus: String(prev.SessionStatus || '').trim(),
          };
        } else {
          sessionUpsertMap[sno].TeacherID = classTeacherId;
        }
      });
    }

    const sessionRecordsToSave = Object.keys(sessionUpsertMap).map(function (k) {
      return sessionUpsertMap[k];
    });
    if (sessionRecordsToSave.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.CLASS_SESSIONS,
        function (r) {
          return String(r.SessionKey || '').trim();
        },
        sessionRecordsToSave
      );
    }

    // 3. Lưu ghi chú từng học viên (cột NOTE) vào STUDENT_COURSE_NOTES
    if (notesInput.length > 0) {
      const noteRecords = [];
      notesInput.forEach(function (n) {
        const sid = String(n.studentId || '').trim();
        if (!sid) return;
        if (!isAdmin && !classStudentIds[sid]) return;
        noteRecords.push({
          NoteKey: cid + '::' + sid,
          ClassID: cid,
          StudentID: sid,
          Note: String(n.note || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
        });
      });
      if (noteRecords.length > 0) {
        upsertRecordsBatch_(
          APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES,
          function (r) {
            return String(r.NoteKey || '').trim();
          },
          noteRecords
        );
      }
    }

    // 4. Tính nhanh số buổi dạy tháng hiện tại của giáo viên phụ trách lớp để phản hồi tức thì
    let teachingFeedback = null;
    if (recordedSessionNos.length > 0 && classTeacherId) {
      try {
        const curMonth = todayIso.slice(0, 7);
        const teacherStats = computeTeachingStats_(
          { UserID: classTeacherId, Role: APP_CONFIG.ROLES.ADMIN },
          curMonth,
          classTeacherId,
          ''
        );
        const tInfo = teacherStats.byTeacher.find(function (t) {
          return String(t.TeacherID) === String(classTeacherId);
        });
        teachingFeedback = {
          teacherId: classTeacherId,
          teacherName: tInfo ? tInfo.TeacherName : '',
          month: curMonth,
          monthSessions: teacherStats.summary.totalSessions,
          monthHours: teacherStats.summary.totalHours,
          recordedSessionNos: recordedSessionNos,
        };
      } catch (_e) {}
    }

    return {
      ok: true,
      data: {
        savedCells: cellsInput.length,
        savedSessions: sessionsInput.length,
        savedNotes: notesInput.length,
        timestamp: nowStr,
        teachingFeedback: teachingFeedback,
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

/**
 * Điều chỉnh lịch từng buổi học cho Quản trị viên:
 * - action = 'reschedule': Đổi ngày / học bù riêng 1 buổi (có thể đổi khung giờ riêng & bật mở khóa điểm danh)
 * - action = 'holiday_shift': Báo nghỉ lễ / GV nghỉ đột xuất -> đẩy lùi buổi này và toàn bộ buổi sau theo thứ học của lớp (giữ nguyên tổng số buổi)
 * - action = 'toggle_unlock': Mở khóa / khóa lại quyền điểm danh bổ sung cho 1 buổi (không đổi ngày)
 * - action = 'reset_session': Khôi phục 1 buổi về ngày gốc theo lịch tự động
 * - action = 'reset_all': Khôi phục toàn bộ các buổi của lớp về lịch tự động
 */
function apiUpdateClassSessionSchedule(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const action = String((payload && payload.action) || 'reschedule').trim();
  const sno = parseInt((payload && payload.sessionNo) || 0, 10);

  if (!cid) {
    return { ok: false, error: 'Thiếu mã lớp học.' };
  }
  if (action !== 'reset_all' && action !== 'add_makeup_session' && (isNaN(sno) || sno < 1)) {
    return { ok: false, error: 'Thiếu số thứ tự buổi học cần điều chỉnh.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const classRows = readTable_(APP_CONFIG.SHEETS.CLASSES, true);
    const cls = classRows.find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!cls) {
      return { ok: false, error: 'Không tìm thấy lớp học.' };
    }
    if (String(cls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return { ok: false, error: 'Lớp học này đã đóng sổ — không thể điều chỉnh lịch buổi học.' };
    }

    let totalSessions = parseInt(cls.TotalSessions, 10) || 16;
    if (action !== 'reset_all' && action !== 'add_makeup_session' && sno > totalSessions) {
      return { ok: false, error: 'Số buổi không hợp lệ (lớp có ' + totalSessions + ' buổi).' };
    }

    const existingRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const existingBySno = {};
    existingRows.forEach(function (r) {
      const n = parseInt(r.SessionNo, 10);
      if (!isNaN(n)) existingBySno[n] = r;
    });

    const autoSched = generateClassSessionSchedule_(cls.OpeningDate, cls.Schedule, totalSessions);
    if (!autoSched.configured) {
      return { ok: false, error: 'Lớp học chưa cấu hình Ngày khai giảng và Thứ học.' };
    }
    const resolved = resolveClassSessions_(cls, existingRows);
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

    const recordsToSave = [];
    const updatedDateBySno = {};
    let nextTotalSessions = totalSessions;
    let summaryMessage = 'Đã cập nhật lịch buổi học.';

    if (action === 'add_makeup_session') {
      if (totalSessions >= 60) {
        return { ok: false, error: 'Lớp đã đạt tối đa 60 buổi mỗi khóa — không thể thêm buổi mới.' };
      }
      const newDateIso = normalizeSessionDateIso_(payload.newDateIso);
      if (!newDateIso) {
        return { ok: false, error: 'Vui lòng chọn ngày học bù hợp lệ.' };
      }
      const startTime = String(payload.startTime || '').trim();
      const endTime = String(payload.endTime || '').trim();
      if ((startTime && !endTime) || (!startTime && endTime)) {
        return { ok: false, error: 'Vui lòng nhập đầy đủ cả Từ giờ và Đến giờ (hoặc để trống cả hai để giữ giờ mặc định).' };
      }
      if (startTime && endTime && endTime <= startTime) {
        return { ok: false, error: 'Giờ kết thúc (' + endTime + ') phải sau Giờ bắt đầu (' + startTime + ').' };
      }

      const newSno = totalSessions + 1;
      nextTotalSessions = newSno;
      const dow = getIsoWeekday_(newDateIso);

      let fallbackSlot = { start: '', end: '' };
      if (autoSched.dayTimes && autoSched.dayTimes[dow] && (autoSched.dayTimes[dow].start || autoSched.dayTimes[dow].end)) {
        fallbackSlot = autoSched.dayTimes[dow];
      } else if (autoSched.weekdays && autoSched.weekdays.length > 0) {
        fallbackSlot = autoSched.dayTimes[autoSched.weekdays[0]] || { start: '', end: '' };
      }
      const defaultRange =
        fallbackSlot.start && fallbackSlot.end ? fallbackSlot.start + '-' + fallbackSlot.end : '';
      const inputRange = startTime && endTime ? startTime + '-' + endTime : '';
      const customTimeSlot = inputRange && inputRange !== defaultRange ? inputRange : '';
      const finalRange = inputRange || defaultRange || '';
      const finalHours = finalRange ? parseTimeSlotRange_(finalRange).durationHours : 0;
      const allowUnlock = payload.allowUnlock === true || String(payload.allowUnlock).toUpperCase() === 'TRUE';
      const overrideNote = String(payload.overrideNote || '').trim() || ('Buổi học bù / bổ sung ngày ' + formatIsoToShortDate_(newDateIso));

      recordsToSave.push({
        SessionKey: cid + '::S' + newSno,
        ClassID: cid,
        SessionNo: newSno,
        SessionDate: "'" + formatIsoToShortDate_(newDateIso),
        SubstituteTeacher: '',
        UpdatedBy: auth.user.UserID,
        UpdatedAt: nowStr,
        TeacherID: '',
        TimeSlot: finalRange,
        DurationHours: finalHours,
        CustomDateIso: newDateIso,
        CustomTimeSlot: customTimeSlot,
        OverrideNote: overrideNote,
        AllowUnlock: allowUnlock ? 'TRUE' : '',
        SessionStatus: '',
      });
      summaryMessage =
        'Đã mở thêm Buổi ' +
        newSno +
        ' (' +
        formatWeekdayVn_(dow, true) +
        ' ' +
        formatIsoToVnDate_(newDateIso) +
        ') cho lớp' +
        (allowUnlock ? ' và mở khóa điểm danh ngay' : '') +
        '.';
    } else if (action === 'reschedule') {
      const newDateIso = normalizeSessionDateIso_(payload.newDateIso);
      if (!newDateIso) {
        return { ok: false, error: 'Vui lòng chọn ngày học mới hợp lệ.' };
      }
      const startTime = String(payload.startTime || '').trim();
      const endTime = String(payload.endTime || '').trim();
      if ((startTime && !endTime) || (!startTime && endTime)) {
        return { ok: false, error: 'Vui lòng nhập đầy đủ cả Từ giờ và Đến giờ (hoặc để trống cả hai để giữ giờ mặc định).' };
      }
      if (startTime && endTime && endTime <= startTime) {
        return { ok: false, error: 'Giờ kết thúc (' + endTime + ') phải sau Giờ bắt đầu (' + startTime + ').' };
      }

      const autoItem = autoSched.sessions[sno] || {};
      const prev = existingBySno[sno] || {};
      const effCur = resolved.sessions[sno] || {};
      const dow = getIsoWeekday_(newDateIso);

      // Xác định khung giờ mặc định cho thứ mới để biết có phải CustomTimeSlot hay không
      const defaultDaySlot = (autoSched.dayTimes && autoSched.dayTimes[dow]) || {
        start: autoItem.startTime || effCur.startTime || '',
        end: autoItem.endTime || effCur.endTime || '',
      };
      const defaultRange =
        defaultDaySlot.start && defaultDaySlot.end
          ? defaultDaySlot.start + '-' + defaultDaySlot.end
          : '';
      const inputRange = startTime && endTime ? startTime + '-' + endTime : '';
      const customTimeSlot = inputRange && inputRange !== defaultRange ? inputRange : '';
      const finalRange = inputRange || defaultRange || effCur.timeRange || '';
      const finalHours = finalRange
        ? parseTimeSlotRange_(finalRange).durationHours
        : effCur.durationHours || 0;

      const customDateIso = autoItem.isoDate && newDateIso === autoItem.isoDate ? '' : newDateIso;
      const allowUnlock = payload.allowUnlock === true || String(payload.allowUnlock).toUpperCase() === 'TRUE';
      const overrideNote = String(payload.overrideNote || '').trim();

      recordsToSave.push({
        SessionKey: cid + '::S' + sno,
        ClassID: cid,
        SessionNo: sno,
        SessionDate: "'" + formatIsoToShortDate_(newDateIso),
        SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
        UpdatedBy: auth.user.UserID,
        UpdatedAt: nowStr,
        TeacherID: String(prev.TeacherID || '').trim(),
        TimeSlot: finalRange,
        DurationHours: finalHours,
        CustomDateIso: customDateIso,
        CustomTimeSlot: customTimeSlot,
        OverrideNote: overrideNote,
        AllowUnlock: allowUnlock ? 'TRUE' : '',
        SessionStatus: '',
      });
      updatedDateBySno[sno] = newDateIso;
      summaryMessage =
        'Đã đổi Buổi ' +
        sno +
        ' sang ' +
        formatWeekdayVn_(dow, true) +
        ' ' +
        formatIsoToVnDate_(newDateIso) +
        (allowUnlock ? ' (đang mở khóa điểm danh)' : '') +
        '.';
    } else if (action === 'holiday_shift') {
      let shiftCount = parseInt(payload.shiftCount, 10);
      if (isNaN(shiftCount) || shiftCount < 1) shiftCount = 1;
      if (shiftCount > 10) shiftCount = 10;

      // Kiểm tra dữ liệu điểm danh hiện có tại buổi sno và các buổi sau sno
      const attRows = readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true).filter(function (a) {
        return String(a.ClassID) === cid && !!String(a.Status || '').trim();
      });
      let currentHasMarks = false;
      let firstMarkedAfter = 0;
      attRows.forEach(function (a) {
        const n = parseInt(a.SessionNo, 10);
        if (n === sno) currentHasMarks = true;
        if (!isNaN(n) && n > sno && (!firstMarkedAfter || n < firstMarkedAfter)) {
          firstMarkedAfter = n;
        }
      });

      if (currentHasMarks) {
        return {
          ok: false,
          error:
            'Buổi ' +
            sno +
            ' đã có dữ liệu điểm danh nên không thể báo nghỉ. Nếu chấm nhầm, hãy xóa dữ liệu điểm danh của buổi này trước.',
        };
      }

      const baseItem = resolved.sessions[sno];
      const baseIso = baseItem ? baseItem.isoDate : '';
      if (!baseIso) {
        return { ok: false, error: 'Không xác định được ngày hiện tại của Buổi ' + sno + '.' };
      }

      const reasonRaw = String(payload.overrideNote || '').trim();
      const baseShort = formatIsoToShortDate_(baseIso);

      if (firstMarkedAfter > 0) {
        // Trường hợp thực tế: Buổi nghỉ đã qua và GV đã điểm danh buổi sau rồi (VD nghỉ T3 14/04, T5 16/04 đã điểm danh).
        // -> Đánh dấu Buổi sno là NGHỈ (CANCELLED) + tự động nối thêm 1 buổi bù ở cuối khóa theo đúng lịch T3-T5!
        if (totalSessions >= 60) {
          return { ok: false, error: 'Lớp đã đạt tối đa 60 buổi — không thể tự kéo dài thêm buổi bù cuối khóa.' };
        }
        const prevCur = existingBySno[sno] || {};
        recordsToSave.push({
          SessionKey: cid + '::S' + sno,
          ClassID: cid,
          SessionNo: sno,
          SessionDate: "'" + baseShort,
          SubstituteTeacher: String(prevCur.SubstituteTeacher || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
          TeacherID: String(prevCur.TeacherID || '').trim(),
          TimeSlot: baseItem.timeRange || '',
          DurationHours: baseItem.durationHours || 0,
          CustomDateIso: String(prevCur.CustomDateIso || '').trim(),
          CustomTimeSlot: String(prevCur.CustomTimeSlot || '').trim(),
          OverrideNote: reasonRaw || ('Nghỉ ngày ' + baseShort),
          AllowUnlock: '',
          SessionStatus: 'CANCELLED',
        });

        // Tìm ngày kết thúc thực tế lớn nhất hiện tại để nối thêm 1 buổi bù cuối khóa
        let lastEffIso = baseIso;
        for (let s = 1; s <= totalSessions; s++) {
          const it = resolved.sessions[s];
          if (it && it.isoDate && it.isoDate > lastEffIso) lastEffIso = it.isoDate;
        }
        const extraDates = generateNextScheduledDates_(lastEffIso, autoSched.weekdays, 1, 0);
        if (extraDates.length === 0) {
          return { ok: false, error: 'Không thể tính ngày bù cuối khóa cho lớp học này.' };
        }
        const extraIso = extraDates[0];
        const extraDow = getIsoWeekday_(extraIso);
        const extraSlot = (autoSched.dayTimes && autoSched.dayTimes[extraDow]) || {
          start: baseItem.startTime || '',
          end: baseItem.endTime || '',
        };
        const extraTimeRange =
          extraSlot.start && extraSlot.end
            ? extraSlot.start + '-' + extraSlot.end
            : extraSlot.start || extraSlot.end || '';
        const extraHours = calcTimeRangeDurationHours_(extraSlot.start, extraSlot.end);
        const newSno = totalSessions + 1;
        nextTotalSessions = newSno;

        recordsToSave.push({
          SessionKey: cid + '::S' + newSno,
          ClassID: cid,
          SessionNo: newSno,
          SessionDate: "'" + formatIsoToShortDate_(extraIso),
          SubstituteTeacher: '',
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
          TeacherID: '',
          TimeSlot: extraTimeRange,
          DurationHours: extraHours,
          CustomDateIso: extraIso,
          CustomTimeSlot: '',
          OverrideNote: 'Kéo dài bù cho Buổi ' + sno + ' nghỉ ' + baseShort,
          AllowUnlock: '',
          SessionStatus: '',
        });

        summaryMessage =
          'Đã đánh dấu Buổi ' +
          sno +
          ' (' +
          formatIsoToVnDate_(baseIso) +
          ') là NGHỈ và tự động kéo dài thêm 1 buổi cuối khóa (Buổi ' +
          newSno +
          ': ' +
          formatWeekdayVn_(extraDow, true) +
          ' ' +
          formatIsoToVnDate_(extraIso) +
          ').';
      } else {
        // Trường hợp chưa điểm danh các buổi sau -> Đẩy lùi toàn bộ từ buổi sno trở đi theo đúng thứ học cố định
        const countToAssign = totalSessions - sno + 1;
        const shiftedDates = generateNextScheduledDates_(
          baseIso,
          autoSched.weekdays,
          countToAssign,
          shiftCount - 1
        );
        if (shiftedDates.length < countToAssign) {
          return { ok: false, error: 'Không thể tính lịch đẩy lùi cho lớp học này.' };
        }

        const firstNote = reasonRaw || ('Nghỉ ' + baseShort + ' — đẩy lùi lịch');
        const followNote = reasonRaw
          ? reasonRaw + ' (đẩy lịch)'
          : 'Đẩy lịch sau ngày nghỉ ' + baseShort;

        for (let i = 0; i < countToAssign; i++) {
          const curSno = sno + i;
          const newIso = shiftedDates[i];
          const dow = getIsoWeekday_(newIso);
          const autoItem = autoSched.sessions[curSno] || {};
          const prev = existingBySno[curSno] || {};

          const daySlot = (autoSched.dayTimes && autoSched.dayTimes[dow]) || {
            start: autoItem.startTime || '',
            end: autoItem.endTime || '',
          };
          const timeRange =
            daySlot.start && daySlot.end ? daySlot.start + '-' + daySlot.end : daySlot.start || daySlot.end || '';
          const durationHours = calcTimeRangeDurationHours_(daySlot.start, daySlot.end);
          const customDateIso = autoItem.isoDate && newIso === autoItem.isoDate ? '' : newIso;

          recordsToSave.push({
            SessionKey: cid + '::S' + curSno,
            ClassID: cid,
            SessionNo: curSno,
            SessionDate: "'" + formatIsoToShortDate_(newIso),
            SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
            UpdatedBy: auth.user.UserID,
            UpdatedAt: nowStr,
            TeacherID: String(prev.TeacherID || '').trim(),
            TimeSlot: timeRange,
            DurationHours: durationHours,
            CustomDateIso: customDateIso,
            CustomTimeSlot: '',
            OverrideNote: i === 0 ? firstNote : followNote,
            AllowUnlock: String(prev.AllowUnlock || '').trim(),
            SessionStatus: '',
          });
          updatedDateBySno[curSno] = newIso;
        }

        const lastNewIso = shiftedDates[shiftedDates.length - 1];
        summaryMessage =
          'Đã báo nghỉ ' +
          shiftCount +
          ' buổi từ ' +
          formatIsoToVnDate_(baseIso) +
          ': Buổi ' +
          sno +
          ' dời sang ' +
          formatIsoToVnDate_(shiftedDates[0]) +
          ', buổi cuối (' +
          totalSessions +
          ') kết thúc ' +
          formatIsoToVnDate_(lastNewIso) +
          '.';
      }
    } else if (action === 'toggle_unlock') {
      const allowUnlock = payload.allowUnlock === true || String(payload.allowUnlock).toUpperCase() === 'TRUE';
      const effCur = resolved.sessions[sno] || {};
      if (effCur.isCancelled) {
        return {
          ok: false,
          error: 'Buổi ' + sno + ' đang ở trạng thái NGHỈ. Hãy đổi ngày hoặc khôi phục buổi này trước khi mở khóa điểm danh.',
        };
      }
      const prev = existingBySno[sno] || {};
      const noteInput = payload.overrideNote !== undefined ? String(payload.overrideNote || '').trim() : String(prev.OverrideNote || '').trim();

      recordsToSave.push({
        SessionKey: cid + '::S' + sno,
        ClassID: cid,
        SessionNo: sno,
        SessionDate: effCur.date ? "'" + effCur.date : '',
        SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
        UpdatedBy: auth.user.UserID,
        UpdatedAt: nowStr,
        TeacherID: String(prev.TeacherID || '').trim(),
        TimeSlot: effCur.timeRange || '',
        DurationHours: effCur.durationHours || 0,
        CustomDateIso: String(prev.CustomDateIso || '').trim(),
        CustomTimeSlot: String(prev.CustomTimeSlot || '').trim(),
        OverrideNote: noteInput,
        AllowUnlock: allowUnlock ? 'TRUE' : '',
        SessionStatus: '',
      });
      summaryMessage = allowUnlock
        ? 'Đã mở khóa điểm danh bổ sung cho Buổi ' + sno + ' (' + (effCur.date || '—') + ').'
        : 'Đã khóa lại Buổi ' + sno + ' theo quy tắc ngày hiện hành.';
    } else if (action === 'reset_session') {
      const autoItem = autoSched.sessions[sno] || {};
      const prev = existingBySno[sno] || {};
      recordsToSave.push({
        SessionKey: cid + '::S' + sno,
        ClassID: cid,
        SessionNo: sno,
        SessionDate: autoItem.date ? "'" + autoItem.date : '',
        SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
        UpdatedBy: auth.user.UserID,
        UpdatedAt: nowStr,
        TeacherID: String(prev.TeacherID || '').trim(),
        TimeSlot: autoItem.timeRange || '',
        DurationHours: autoItem.durationHours || 0,
        CustomDateIso: '',
        CustomTimeSlot: '',
        OverrideNote: '',
        AllowUnlock: '',
        SessionStatus: '',
      });
      if (autoItem.isoDate) updatedDateBySno[sno] = autoItem.isoDate;
      summaryMessage =
        'Đã khôi phục Buổi ' +
        sno +
        ' về ngày gốc ' +
        (autoItem.isoDate ? formatIsoToVnDate_(autoItem.isoDate) : '—') +
        '.';
    } else if (action === 'reset_all') {
      for (let s = 1; s <= totalSessions; s++) {
        const autoItem = autoSched.sessions[s];
        if (!autoItem) continue;
        const prev = existingBySno[s] || {};
        recordsToSave.push({
          SessionKey: cid + '::S' + s,
          ClassID: cid,
          SessionNo: s,
          SessionDate: "'" + autoItem.date,
          SubstituteTeacher: String(prev.SubstituteTeacher || '').trim(),
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
          TeacherID: String(prev.TeacherID || '').trim(),
          TimeSlot: autoItem.timeRange || '',
          DurationHours: autoItem.durationHours || 0,
          CustomDateIso: '',
          CustomTimeSlot: '',
          OverrideNote: '',
          AllowUnlock: '',
          SessionStatus: '',
        });
        updatedDateBySno[s] = autoItem.isoDate;
      }
      summaryMessage = 'Đã khôi phục toàn bộ ' + totalSessions + ' buổi về lịch gốc ban đầu.';
    } else {
      return { ok: false, error: 'Thao tác điều chỉnh lịch không hợp lệ.' };
    }

    if (recordsToSave.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.CLASS_SESSIONS,
        function (r) {
          return String(r.SessionKey || '').trim();
        },
        recordsToSave
      );
    }

    // Nếu thao tác có thêm buổi bù cuối khóa / thêm buổi bù mới -> cập nhật TotalSessions trên CLASSES
    if (nextTotalSessions !== totalSessions) {
      updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'TotalSessions', nextTotalSessions);
      cls.TotalSessions = nextTotalSessions;
    }

    // Đồng bộ lại cột Date trong ATTENDANCE cho các buổi vừa thay đổi ngày
    const changedSnos = Object.keys(updatedDateBySno);
    if (changedSnos.length > 0) {
      const attUpdates = [];
      readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true).forEach(function (a) {
        if (String(a.ClassID) !== cid) return;
        const n = parseInt(a.SessionNo, 10);
        const newIso = updatedDateBySno[n];
        if (newIso && String(a.Date || '') !== newIso) {
          attUpdates.push({
            ClassID: cid,
            StudentID: String(a.StudentID),
            SessionNo: n,
            Date: newIso,
          });
        }
      });
      if (attUpdates.length > 0) {
        upsertRecordsBatch_(
          APP_CONFIG.SHEETS.ATTENDANCE,
          function (r) {
            const n = parseInt(r.SessionNo, 10);
            if (!r.ClassID || !r.StudentID || isNaN(n)) return '';
            return String(r.ClassID) + '::S' + n + '::' + String(r.StudentID);
          },
          attUpdates
        );
      }
    }

    // Cập nhật phần Ngày kết thúc trên CLASSES.OpeningDate (giữ nguyên Ngày khai giảng gốc để không làm trôi lịch tự sinh)
    const freshSessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const freshResolved = resolveClassSessions_(cls, freshSessionRows);
    const stableOpeningRange =
      freshResolved.autoStartIso && freshResolved.endIso
        ? formatIsoToVnDate_(freshResolved.autoStartIso) + ' - ' + formatIsoToVnDate_(freshResolved.endIso)
        : freshResolved.displayRange;
    if (stableOpeningRange && stableOpeningRange !== String(cls.OpeningDate || '').trim()) {
      updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'OpeningDate', stableOpeningRange);
    }

    return {
      ok: true,
      data: {
        classId: cid,
        action: action,
        message: summaryMessage,
        openingDate: freshResolved.displayRange,
        totalSessions: nextTotalSessions,
        hasOverrides: freshResolved.hasOverrides,
      },
    };
  } finally {
    lock.releaseLock();
  }
}
