/**
 * Quản lý danh sách lớp học (bảng CLASSES).
 */

function apiGetClasses(token) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  const students = readTable_(APP_CONFIG.SHEETS.STUDENTS);

  const userMap = {};
  users.forEach(function (u) {
    userMap[String(u.UserID)] = u.FullName || u.Username;
  });

  const countMap = {};
  students.forEach(function (s) {
    if (String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
      const cid = String(s.ClassID || '');
      countMap[cid] = (countMap[cid] || 0) + 1;
    }
  });

  let enriched = classes.map(function (c) {
    const tMode = getClassTeacherMode_(c);
    const dTeachers = tMode === 'MULTI' ? parseDayTeachersMap_(c.DayTeachers) : {};
    return {
      ClassID: c.ClassID,
      ClassName: c.ClassName,
      TeacherID: c.TeacherID,
      TeacherMode: tMode,
      DayTeachers: dTeachers,
      AssignedTeacherIds: getClassAssignedTeacherIds_(c),
      TeacherName: getClassTeacherSummaryText_(c, userMap),
      Schedule: c.Schedule || '',
      Room: c.Room || '',
      Status: c.Status || 'ACTIVE',
      Course: String(c.Course || '').trim(),
      OpeningDate: String(c.OpeningDate || '').trim(),
      CourseBook: String(c.CourseBook || '').trim(),
      TotalSessions: parseInt(c.TotalSessions, 10) || 16,
      SessionsPerWeek: parseInt(c.SessionsPerWeek, 10) || 2,
      PreparedBy: String(c.PreparedBy || '').trim(),
      DirectorName: String(c.DirectorName || '').trim(),
      SheetNote: String(c.SheetNote || '').trim(),
      StudentCount: countMap[String(c.ClassID)] || 0,
    };
  });

  if (String(auth.user.Role || '').toUpperCase() !== APP_CONFIG.ROLES.ADMIN) {
    enriched = enriched.filter(function (c) {
      return isClassOwnedByUser_(c, auth.user);
    });
  }

  enriched = sortClassesByCenterOrder_(enriched, true);

  return { ok: true, data: enriched };
}

/**
 * Chuẩn hóa & tự tính ngày kết thúc + số buổi/tuần từ Ngày khai giảng, Lịch học (hỗ trợ giờ riêng từng thứ) và Tổng số buổi.
 */
function buildValidatedClassSchedule_(openingDateRaw, scheduleRaw, totalSessionsRaw, sessionsPerWeekRaw, dayTimesRaw) {
  const maxSessions = APP_CONFIG.MAX_CLASS_SESSIONS || 100;
  let totalSessions = parseInt(totalSessionsRaw, 10);
  if (isNaN(totalSessions) || totalSessions < 1) totalSessions = 16;
  if (totalSessions > maxSessions) totalSessions = maxSessions;

  let scheduleStr = String(scheduleRaw || '').trim();
  const openingStr = String(openingDateRaw || '').trim();
  const startIso = parseOpeningStartIso_(openingStr);

  // Nếu client gửi cấu hình giờ chi tiết theo từng thứ (dayTimesRaw = { "1": { start, end }, ... }), chuẩn hóa lại scheduleStr
  if (dayTimesRaw && typeof dayTimesRaw === 'object') {
    const dtDays = Object.keys(dayTimesRaw)
      .map(function (k) {
        return parseInt(k, 10);
      })
      .filter(function (d) {
        return !isNaN(d) && d >= 0 && d <= 6;
      });
    if (dtDays.length > 0) {
      for (let i = 0; i < dtDays.length; i++) {
        const d = dtDays[i];
        const slot = dayTimesRaw[d] || dayTimesRaw[String(d)] || {};
        const st = String(slot.start || '').trim();
        const en = String(slot.end || '').trim();
        if (!st || !en) {
          return {
            ok: false,
            error:
              'Vui lòng nhập đầy đủ Từ giờ và Đến giờ cho ' +
              formatWeekdayVn_(d, false) +
              '.',
          };
        }
        if (en <= st) {
          return {
            ok: false,
            error:
              'Khung giờ học ' +
              formatWeekdayVn_(d, false) +
              ' không hợp lệ: Giờ kết thúc (' +
              en +
              ') phải sau Giờ bắt đầu (' +
              st +
              ').',
          };
        }
      }
      scheduleStr = formatScheduleFromDayTimes_(dtDays, dayTimesRaw);
    }
  }

  const weekdays = parseScheduleWeekdays_(scheduleStr);

  if (!startIso) {
    return {
      ok: false,
      error: 'Vui lòng chọn Ngày khai giảng (bắt đầu khóa học) để hệ thống tự động tính lịch các buổi học.',
    };
  }
  if (weekdays.length === 0) {
    return {
      ok: false,
      error: 'Vui lòng chọn ít nhất 1 thứ học trong tuần (ví dụ T2, T4, T6 hoặc T3, T5) để hệ thống tự tính ngày.',
    };
  }

  // Kiểm tra khung giờ học cho TỪNG thứ đã chọn
  const parsedDayTimes = parseScheduleDayTimes_(scheduleStr);
  for (let i = 0; i < weekdays.length; i++) {
    const d = weekdays[i];
    const slot = parsedDayTimes[d] || {};
    if (slot.start && slot.end && slot.end <= slot.start) {
      return {
        ok: false,
        error:
          'Khung giờ học ' +
          formatWeekdayVn_(d, false) +
          ' không hợp lệ: Giờ kết thúc (' +
          slot.end +
          ') phải sau Giờ bắt đầu (' +
          slot.start +
          ').',
      };
    }
  }

  // Kiểm tra dự phòng nếu người dùng nhập chuỗi giờ tự do trong Schedule
  const timeRangeRe = /(\d{1,2})\s*[:hg]\s*(\d{0,2})\s*(?:-|–|đến)\s*(\d{1,2})\s*[:hg]\s*(\d{0,2})/gi;
  let trMatch;
  while ((trMatch = timeRangeRe.exec(scheduleStr)) !== null) {
    const startMin = parseInt(trMatch[1], 10) * 60 + (trMatch[2] ? parseInt(trMatch[2], 10) : 0);
    const endMin = parseInt(trMatch[3], 10) * 60 + (trMatch[4] ? parseInt(trMatch[4], 10) : 0);
    if (!isNaN(startMin) && !isNaN(endMin) && endMin <= startMin) {
      return {
        ok: false,
        error: 'Khung giờ học không hợp lệ: Giờ kết thúc phải sau Giờ bắt đầu.',
      };
    }
  }

  const generated = generateClassSessionSchedule_(startIso, scheduleStr, totalSessions);
  if (!generated.configured) {
    return {
      ok: false,
      error: 'Không thể tính được lịch học từ Ngày khai giảng và Thứ học đã chọn. Vui lòng kiểm tra lại.',
    };
  }

  let sessionsPerWeek = weekdays.length;
  if (sessionsPerWeek < 1) {
    sessionsPerWeek = parseInt(sessionsPerWeekRaw, 10) || 2;
  }

  return {
    ok: true,
    totalSessions: totalSessions,
    sessionsPerWeek: sessionsPerWeek,
    openingDate: generated.displayRange,
    schedule: scheduleStr,
    generated: generated,
  };
}

/**
 * Đồng bộ toàn bộ ngày học & khung giờ theo từng thứ tự động tính của lớp xuống bảng CLASS_SESSIONS.
 * - Giữ nguyên GV dạy thay và GV đã dạy.
 * - Khi preserveOverrides = true (không đổi Ngày khai giảng gốc và Thứ học, ví dụ chỉ tăng Tổng số buổi từ 16 -> 18):
 *   giữ nguyên các buổi đã đổi ngày học bù / đẩy lịch nghỉ lễ / Admin mở khóa, và tự nối các buổi mới tăng thêm
 *   liền sau ngày kết thúc thực tế để không bị trùng ngày với buổi đã đẩy lịch.
 */
function syncClassSessionDates_(classId, generated, totalSessions, userId, options) {
  if (!generated || !generated.configured) return { displayRange: '' };
  const cid = String(classId || '').trim();
  if (!cid) return { displayRange: '' };

  const opts = options || {};
  const preserveOverrides = !!opts.preserveOverrides;
  const oldTotal = parseInt(opts.oldTotalSessions, 10) || 0;

  const existingMeta = {};
  readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS).forEach(function (r) {
    if (String(r.ClassID) === cid) {
      const sno = parseInt(r.SessionNo, 10);
      if (!isNaN(sno)) {
        existingMeta[sno] = {
          substitute: String(r.SubstituteTeacher || '').trim(),
          teacherId: String(r.TeacherID || '').trim(),
          customDateIso: normalizeSessionDateIso_(r.CustomDateIso),
          customTimeSlot: String(r.CustomTimeSlot || '').trim(),
          overrideNote: String(r.OverrideNote || '').trim(),
          allowUnlock: String(r.AllowUnlock || '').trim().toUpperCase() === 'TRUE' ? 'TRUE' : '',
          sessionStatus: String(r.SessionStatus || '').trim().toUpperCase(),
          substituteTeacherId: String(r.SubstituteTeacherID || '').trim(),
          originalTeacherId: String(r.OriginalTeacherID || '').trim(),
          proxyType: String(r.ProxyType || '').trim().toUpperCase(),
          proxyStatus: String(r.ProxyStatus || '').trim().toUpperCase(),
          proxyNote: String(r.ProxyNote || '').trim(),
          proxyRequestedBy: String(r.ProxyRequestedBy || '').trim(),
          proxyRequestedAt: String(r.ProxyRequestedAt || '').trim(),
          proxyApprovedBy: String(r.ProxyApprovedBy || '').trim(),
          proxyApprovedAt: String(r.ProxyApprovedAt || '').trim(),
          cancelledBy: String(r.CancelledBy || '').trim(),
          cancelledAt: String(r.CancelledAt || '').trim(),
          holidayLockId: String(r.HolidayLockID || '').trim(),
        };
      }
    }
  });

  // Nếu giữ override và lớp vừa tăng Tổng số buổi: tính ngày nối tiếp cho các buổi mới thêm vào cuối khóa (tự né ngày lễ đã khóa)
  const extendedIsoBySno = {};
  if (preserveOverrides && oldTotal > 0 && totalSessions > oldTotal) {
    const holidayDates = getActiveHolidayDateSet_(cid);
    let lastEffectiveIso = '';
    for (let s = 1; s <= oldTotal; s++) {
      const autoItem = generated.sessions[s];
      const prev = existingMeta[s] || {};
      const effIso = prev.customDateIso || (autoItem ? autoItem.isoDate : '');
      if (effIso && effIso > lastEffectiveIso) {
        lastEffectiveIso = effIso;
      }
    }
    const autoLastOld = generated.sessions[oldTotal] ? generated.sessions[oldTotal].isoDate : '';
    const hasHolidayLock = Object.keys(holidayDates).length > 0;
    if (lastEffectiveIso && ((autoLastOld && lastEffectiveIso > autoLastOld) || hasHolidayLock)) {
      const extraDates = generateNextScheduledDates_(
        lastEffectiveIso,
        generated.weekdays,
        totalSessions - oldTotal,
        0,
        holidayDates
      );
      for (let i = 0; i < extraDates.length; i++) {
        extendedIsoBySno[oldTotal + 1 + i] = extraDates[i];
      }
    }
  }

  const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
  const records = [];
  const effectiveIsoBySno = {};
  let maxEffectiveIso = '';

  for (let s = 1; s <= totalSessions; s++) {
    const item = generated.sessions[s];
    if (!item) continue;
    const prev = existingMeta[s] || {};

    let customDateIso = '';
    let customTimeSlot = '';
    let overrideNote = '';
    let allowUnlock = '';
    let sessionStatus = '';
    let cancelledBy = '';
    let cancelledAt = '';
    let holidayLockId = '';

    if (preserveOverrides && s <= oldTotal) {
      customDateIso = prev.customDateIso && prev.customDateIso !== item.isoDate ? prev.customDateIso : '';
      customTimeSlot = prev.customTimeSlot || '';
      overrideNote = prev.overrideNote || '';
      allowUnlock = prev.allowUnlock || '';
      sessionStatus = prev.sessionStatus || '';
      cancelledBy = prev.cancelledBy || '';
      cancelledAt = prev.cancelledAt || '';
      holidayLockId = prev.holidayLockId || '';
    } else if (preserveOverrides && extendedIsoBySno[s]) {
      customDateIso = extendedIsoBySno[s] !== item.isoDate ? extendedIsoBySno[s] : '';
      overrideNote = customDateIso ? 'Nối tiếp sau lịch đã đẩy' : '';
    }

    const effIso = customDateIso || item.isoDate;
    effectiveIsoBySno[s] = effIso;
    if (effIso && effIso > maxEffectiveIso) maxEffectiveIso = effIso;

    const effDow = getIsoWeekday_(effIso);
    let effTimeRange = item.timeRange || '';
    let effDuration = item.durationHours || 0;
    if (customTimeSlot) {
      const parsedCustom = parseTimeSlotRange_(customTimeSlot);
      effTimeRange = parsedCustom.timeRange || effTimeRange;
      effDuration = parsedCustom.durationHours || effDuration;
    } else if (customDateIso && effDow !== -1 && generated.dayTimes && generated.dayTimes[effDow]) {
      const dtSlot = generated.dayTimes[effDow];
      if (dtSlot.start || dtSlot.end) {
        effTimeRange = dtSlot.start && dtSlot.end ? dtSlot.start + '-' + dtSlot.end : dtSlot.start || dtSlot.end;
        effDuration = calcTimeRangeDurationHours_(dtSlot.start, dtSlot.end);
      }
    }

    records.push({
      SessionKey: cid + '::S' + s,
      ClassID: cid,
      SessionNo: s,
      SessionDate: "'" + formatIsoToShortDate_(effIso),
      SubstituteTeacher: prev.substitute || '',
      UpdatedBy: userId || '',
      UpdatedAt: nowStr,
      TeacherID: prev.teacherId || '',
      TimeSlot: effTimeRange,
      DurationHours: effDuration,
      CustomDateIso: customDateIso,
      CustomTimeSlot: customTimeSlot,
      OverrideNote: overrideNote,
      AllowUnlock: allowUnlock,
      SessionStatus: sessionStatus,
      SubstituteTeacherID: prev.substituteTeacherId || '',
      OriginalTeacherID: prev.originalTeacherId || '',
      ProxyType: prev.proxyType || '',
      ProxyStatus: prev.proxyStatus || '',
      ProxyNote: prev.proxyNote || '',
      ProxyRequestedBy: prev.proxyRequestedBy || '',
      ProxyRequestedAt: prev.proxyRequestedAt || '',
      ProxyApprovedBy: prev.proxyApprovedBy || '',
      ProxyApprovedAt: prev.proxyApprovedAt || '',
      CancelledBy: cancelledBy,
      CancelledAt: cancelledAt,
      HolidayLockID: holidayLockId,
    });
  }

  if (records.length > 0) {
    upsertRecordsBatch_(
      APP_CONFIG.SHEETS.CLASS_SESSIONS,
      function (r) {
        return String(r.SessionKey || '').trim();
      },
      records
    );
  }

  // Xóa các buổi dư nếu tổng số buổi bị giảm xuống
  deleteRowsByPredicate_(APP_CONFIG.SHEETS.CLASS_SESSIONS, function (r) {
    return String(r.ClassID) === cid && parseInt(r.SessionNo, 10) > totalSessions;
  });

  // Đồng bộ lại cột Date trong ATTENDANCE cho các bản ghi hiện có để KPI tổng quan luôn khớp lịch hiệu lực
  const existingAtt = readTable_(APP_CONFIG.SHEETS.ATTENDANCE).filter(function (a) {
    const sno = parseInt(a.SessionNo, 10);
    return String(a.ClassID) === cid && !isNaN(sno) && sno >= 1 && sno <= totalSessions;
  });
  if (existingAtt.length > 0) {
    const attUpdates = [];
    existingAtt.forEach(function (a) {
      const sno = parseInt(a.SessionNo, 10);
      const effIso = effectiveIsoBySno[sno];
      if (effIso && String(a.Date || '') !== effIso) {
        attUpdates.push({
          ClassID: cid,
          StudentID: String(a.StudentID),
          SessionNo: sno,
          Date: effIso,
        });
      }
    });
    if (attUpdates.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.ATTENDANCE,
        function (r) {
          const sno = parseInt(r.SessionNo, 10);
          if (!r.ClassID || !r.StudentID || isNaN(sno)) return '';
          return String(r.ClassID) + '::S' + sno + '::' + String(r.StudentID);
        },
        attUpdates
      );
    }
  }

  const finalRange =
    generated.startIso && maxEffectiveIso
      ? formatIsoToVnDate_(generated.startIso) + ' - ' + formatIsoToVnDate_(maxEffectiveIso)
      : generated.displayRange;

  return { displayRange: finalRange, endIso: maxEffectiveIso || generated.endIso };
}

/**
 * Kiểm tra nếu lớp đã có điểm danh đến buổi maxMarked thì không cho giảm TotalSessions xuống thấp hơn.
 */
function checkCanReduceTotalSessions_(classId, newTotalSessions) {
  const cid = String(classId || '').trim();
  let maxMarked = 0;
  readTable_(APP_CONFIG.SHEETS.ATTENDANCE).forEach(function (a) {
    if (String(a.ClassID) !== cid) return;
    if (!String(a.Status || '').trim()) return;
    const sno = parseInt(a.SessionNo, 10);
    if (!isNaN(sno) && sno > maxMarked) maxMarked = sno;
  });
  if (maxMarked > newTotalSessions) {
    return {
      ok: false,
      error:
        'Lớp này đã có dữ liệu điểm danh đến Buổi ' +
        maxMarked +
        ', không thể giảm Tổng số buổi xuống ' +
        newTotalSessions +
        '.',
    };
  }
  return { ok: true };
}

/**
 * Chuẩn hóa cấu hình giáo viên cho lớp (1 GV cố định hoặc Nhiều GV theo từng thứ).
 */
function normalizeClassTeacherConfig_(payload, weekdays, fallbackCls) {
  const hasMode = payload && payload.TeacherMode !== undefined;
  const hasDayTeachers = payload && payload.DayTeachers !== undefined;
  let teacherMode = hasMode
    ? String(payload.TeacherMode || 'SINGLE').trim().toUpperCase()
    : (fallbackCls ? getClassTeacherMode_(fallbackCls) : 'SINGLE');
  if (teacherMode !== 'MULTI') teacherMode = 'SINGLE';

  let primaryTeacherId =
    payload && payload.TeacherID !== undefined
      ? String(payload.TeacherID || '').trim()
      : String((fallbackCls && fallbackCls.TeacherID) || '').trim();

  let dayTeachersMap = {};
  if (teacherMode === 'MULTI') {
    const rawMap = hasDayTeachers ? payload.DayTeachers : (fallbackCls ? fallbackCls.DayTeachers : {});
    dayTeachersMap = parseDayTeachersMap_(rawMap);

    // Kiểm tra từng thứ học phải có giáo viên phụ trách (nếu trống mà có GV chính thì fallback GV chính)
    const missingDays = [];
    (weekdays || []).forEach(function (d) {
      if (!dayTeachersMap[d] && primaryTeacherId) {
        dayTeachersMap[d] = primaryTeacherId;
      }
      if (!dayTeachersMap[d]) {
        missingDays.push(formatWeekdayVn_(d, false));
      }
    });
    if (missingDays.length > 0) {
      return {
        ok: false,
        error:
          'Chế độ Lớp nhiều giáo viên: vui lòng chọn giáo viên phụ trách cho ' +
          missingDays.join(', ') +
          '.',
      };
    }
    if (!primaryTeacherId && weekdays && weekdays.length > 0 && dayTeachersMap[weekdays[0]]) {
      primaryTeacherId = dayTeachersMap[weekdays[0]];
    }
  }

  const dayTeachersJson = teacherMode === 'MULTI' ? formatDayTeachersJson_(dayTeachersMap, weekdays) : '';
  const fakeCls = {
    TeacherID: primaryTeacherId,
    TeacherMode: teacherMode,
    DayTeachers: dayTeachersJson,
  };

  return {
    ok: true,
    teacherMode: teacherMode,
    dayTeachersMap: dayTeachersMap,
    dayTeachersJson: dayTeachersJson,
    primaryTeacherId: primaryTeacherId,
    assignedTeacherIds: getClassAssignedTeacherIds_(fakeCls),
  };
}

/**
 * Đồng bộ hai chiều cho 1 hoặc nhiều giáo viên của lớp xuống cột AllowedClasses trong bảng USERS.
 */
function syncClassTeachersToUserAllowed_(classId, oldTeacherIds, newTeacherIds) {
  const cid = String(classId || '').trim();
  if (!cid) return;

  const toList = function (v) {
    if (Array.isArray(v)) {
      return v
        .map(function (x) {
          return String(x || '').trim();
        })
        .filter(Boolean);
    }
    const s = String(v || '').trim();
    return s ? [s] : [];
  };

  const oldSet = {};
  toList(oldTeacherIds).forEach(function (id) {
    oldSet[id] = true;
  });
  const newSet = {};
  toList(newTeacherIds).forEach(function (id) {
    newSet[id] = true;
  });

  const userSheet = getSheet_(APP_CONFIG.SHEETS.USERS);
  ensureHeaderRow_(userSheet, APP_CONFIG.HEADERS.USERS);
  const users = readTable_(APP_CONFIG.SHEETS.USERS, true);

  Object.keys(oldSet).forEach(function (oldTid) {
    if (newSet[oldTid]) return;
    const oldUser = users.find(function (u) {
      return String(u.UserID || '').trim() === oldTid;
    });
    if (oldUser) {
      const nextList = parseAllowedClassIds_(oldUser.AllowedClasses).filter(function (x) {
        return x !== cid;
      });
      updateCellByRow_(APP_CONFIG.SHEETS.USERS, oldUser._rowIndex, 'AllowedClasses', nextList.join(','));
    }
  });

  Object.keys(newSet).forEach(function (newTid) {
    const newUser = users.find(function (u) {
      return String(u.UserID || '').trim() === newTid;
    });
    if (newUser && String(newUser.Role || '').toUpperCase() !== APP_CONFIG.ROLES.ADMIN) {
      const curList = parseAllowedClassIds_(newUser.AllowedClasses);
      if (curList.indexOf(cid) === -1) {
        curList.push(cid);
        updateCellByRow_(APP_CONFIG.SHEETS.USERS, newUser._rowIndex, 'AllowedClasses', curList.join(','));
      }
    }
  });
}

function syncClassTeacherToUserAllowed_(classId, oldTeacherId, newTeacherId) {
  syncClassTeachersToUserAllowed_(classId, oldTeacherId ? [oldTeacherId] : [], newTeacherId ? [newTeacherId] : []);
}

function apiCreateClass(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  if (!payload || !payload.ClassName) {
    return { ok: false, error: 'Tên lớp học không được để trống.' };
  }

  const sched = buildValidatedClassSchedule_(
    payload.OpeningDate,
    payload.Schedule,
    payload.TotalSessions,
    payload.SessionsPerWeek,
    payload.DayTimes
  );
  if (!sched.ok) return sched;

  const tCfg = normalizeClassTeacherConfig_(payload, sched.generated.weekdays, null);
  if (!tCfg.ok) return tCfg;

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const classId = payload.ClassID || generateId_('CLS');
    const record = {
      ClassID: classId,
      ClassName: String(payload.ClassName).trim(),
      TeacherID: tCfg.primaryTeacherId,
      TeacherMode: tCfg.teacherMode,
      DayTeachers: tCfg.dayTeachersJson,
      Schedule: sched.schedule,
      Room: String(payload.Room || '').trim(),
      Status: payload.Status || 'ACTIVE',
      Course: String(payload.Course || '').trim(),
      OpeningDate: sched.openingDate,
      CourseBook: String(payload.CourseBook || '').trim(),
      TotalSessions: sched.totalSessions,
      SessionsPerWeek: sched.sessionsPerWeek,
      PreparedBy: String(payload.PreparedBy || '').trim(),
      DirectorName: String(payload.DirectorName || '').trim(),
    };

    appendRecord_(APP_CONFIG.SHEETS.CLASSES, record);
    syncClassSessionDates_(classId, sched.generated, sched.totalSessions, auth.user.UserID);
    syncClassTeachersToUserAllowed_(classId, [], tCfg.assignedTeacherIds);
    return { ok: true, data: record };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Cập nhật thông tin đầu phiếu điểm danh của một lớp (chỉ Quản trị viên để đảm bảo không lách khóa lịch điểm danh).
 */
function apiUpdateClassMeta(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const classId = String((payload && payload.ClassID) || '').trim();
  if (!classId) {
    return { ok: false, error: 'Thiếu mã lớp học.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.CLASSES);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.CLASSES);

    const rows = readTable_(APP_CONFIG.SHEETS.CLASSES);
    const target = rows.find(function (c) {
      return String(c.ClassID) === classId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy lớp học.' };
    }

    const nextSchedule = String(payload.Schedule !== undefined ? payload.Schedule : target.Schedule || '').trim();
    const nextOpening = String(payload.OpeningDate !== undefined ? payload.OpeningDate : target.OpeningDate || '').trim();
    const sched = buildValidatedClassSchedule_(
      nextOpening,
      nextSchedule,
      payload.TotalSessions !== undefined ? payload.TotalSessions : target.TotalSessions,
      payload.SessionsPerWeek !== undefined ? payload.SessionsPerWeek : target.SessionsPerWeek,
      payload.DayTimes
    );
    if (!sched.ok) return sched;

    const reduceCheck = checkCanReduceTotalSessions_(classId, sched.totalSessions);
    if (!reduceCheck.ok) return reduceCheck;

    const tCfg = normalizeClassTeacherConfig_(payload, sched.generated.weekdays, target);
    if (!tCfg.ok) return tCfg;

    const oldStartIso = parseOpeningStartIso_(target.OpeningDate);
    const oldWeekdays = parseScheduleWeekdays_(target.Schedule);
    const newStartIso = parseOpeningStartIso_(nextOpening);
    const sameBaseSchedule =
      !!oldStartIso &&
      oldStartIso === newStartIso &&
      oldWeekdays.join(',') === sched.generated.weekdays.join(',');

    const syncRes = syncClassSessionDates_(classId, sched.generated, sched.totalSessions, auth.user.UserID, {
      preserveOverrides: sameBaseSchedule,
      oldTotalSessions: parseInt(target.TotalSessions, 10) || 16,
    });

    const oldAssignedIds = getClassAssignedTeacherIds_(target);
    const updates = {
      ClassName: String(payload.ClassName || target.ClassName || '').trim(),
      TeacherID: tCfg.primaryTeacherId,
      TeacherMode: tCfg.teacherMode,
      DayTeachers: tCfg.dayTeachersJson,
      Schedule: sched.schedule,
      Room: String(payload.Room !== undefined ? payload.Room : target.Room || '').trim(),
      Course: String(payload.Course !== undefined ? payload.Course : target.Course || '').trim(),
      OpeningDate: (syncRes && syncRes.displayRange) || sched.openingDate,
      CourseBook: String(payload.CourseBook !== undefined ? payload.CourseBook : target.CourseBook || '').trim(),
      TotalSessions: sched.totalSessions,
      SessionsPerWeek: sched.sessionsPerWeek,
      PreparedBy: String(payload.PreparedBy !== undefined ? payload.PreparedBy : target.PreparedBy || '').trim(),
      DirectorName: String(payload.DirectorName !== undefined ? payload.DirectorName : target.DirectorName || '').trim(),
    };

    updateRowByIndex_(APP_CONFIG.SHEETS.CLASSES, target._rowIndex, updates);
    syncClassTeachersToUserAllowed_(classId, oldAssignedIds, tCfg.assignedTeacherIds);

    return { ok: true, data: updates };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Cập nhật đầy đủ lớp học (dành cho Quản trị viên — bao gồm đổi giáo viên phụ trách, chế độ nhiều GV và trạng thái lớp).
 */
function apiUpdateClass(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const classId = String((payload && payload.ClassID) || '').trim();
  const className = String((payload && payload.ClassName) || '').trim();
  if (!classId || !className) {
    return { ok: false, error: 'Thiếu mã lớp hoặc tên lớp học.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.CLASSES);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.CLASSES);

    const rows = readTable_(APP_CONFIG.SHEETS.CLASSES);
    const target = rows.find(function (c) {
      return String(c.ClassID) === classId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy lớp học cần sửa.' };
    }

    const nextSchedule = String(payload.Schedule !== undefined ? payload.Schedule : target.Schedule || '').trim();
    const nextOpening = String(payload.OpeningDate !== undefined ? payload.OpeningDate : target.OpeningDate || '').trim();
    const sched = buildValidatedClassSchedule_(
      nextOpening,
      nextSchedule,
      payload.TotalSessions !== undefined ? payload.TotalSessions : target.TotalSessions,
      payload.SessionsPerWeek !== undefined ? payload.SessionsPerWeek : target.SessionsPerWeek,
      payload.DayTimes
    );
    if (!sched.ok) return sched;

    const reduceCheck = checkCanReduceTotalSessions_(classId, sched.totalSessions);
    if (!reduceCheck.ok) return reduceCheck;

    const tCfg = normalizeClassTeacherConfig_(payload, sched.generated.weekdays, target);
    if (!tCfg.ok) return tCfg;

    const status = String(payload.Status || 'ACTIVE').toUpperCase() === 'CLOSED' ? 'CLOSED' : 'ACTIVE';

    const oldStartIso = parseOpeningStartIso_(target.OpeningDate);
    const oldWeekdays = parseScheduleWeekdays_(target.Schedule);
    const newStartIso = parseOpeningStartIso_(nextOpening);
    const sameBaseSchedule =
      !!oldStartIso &&
      oldStartIso === newStartIso &&
      oldWeekdays.join(',') === sched.generated.weekdays.join(',');

    const syncRes = syncClassSessionDates_(classId, sched.generated, sched.totalSessions, auth.user.UserID, {
      preserveOverrides: sameBaseSchedule,
      oldTotalSessions: parseInt(target.TotalSessions, 10) || 16,
    });

    const oldAssignedIds = getClassAssignedTeacherIds_(target);
    const updates = {
      ClassName: className,
      TeacherID: tCfg.primaryTeacherId,
      TeacherMode: tCfg.teacherMode,
      DayTeachers: tCfg.dayTeachersJson,
      Schedule: sched.schedule,
      Room: String(payload.Room !== undefined ? payload.Room : target.Room || '').trim(),
      Status: status,
      Course: String(payload.Course !== undefined ? payload.Course : target.Course || '').trim(),
      OpeningDate: (syncRes && syncRes.displayRange) || sched.openingDate,
      CourseBook: String(payload.CourseBook !== undefined ? payload.CourseBook : target.CourseBook || '').trim(),
      TotalSessions: sched.totalSessions,
      SessionsPerWeek: sched.sessionsPerWeek,
      PreparedBy: String(payload.PreparedBy !== undefined ? payload.PreparedBy : target.PreparedBy || '').trim(),
      DirectorName: String(payload.DirectorName !== undefined ? payload.DirectorName : target.DirectorName || '').trim(),
    };

    updateRowByIndex_(APP_CONFIG.SHEETS.CLASSES, target._rowIndex, updates);
    syncClassTeachersToUserAllowed_(classId, oldAssignedIds, tCfg.assignedTeacherIds);

    return { ok: true, data: updates };
  } finally {
    lock.releaseLock();
  }
}

function apiToggleClassStatus(token, classId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String(classId || '').trim();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.CLASSES);
    const target = rows.find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy lớp học.' };
    }
    const nextStatus = String(target.Status || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 'CLOSED' : 'ACTIVE';
    updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, target._rowIndex, 'Status', nextStatus);
    return { ok: true, data: { ClassID: cid, Status: nextStatus } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Xóa hẳn một lớp học và dọn sạch lịch buổi, điểm danh, ghi chú của lớp (chỉ dành cho Quản trị viên).
 * Các học viên đang thuộc lớp sẽ được gỡ mã lớp về "Chưa xếp lớp" để không làm mất hồ sơ học viên.
 */
function apiDeleteClass(token, classId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  if (!isPrimaryAdmin_(auth.user)) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      error: 'Chỉ tài khoản Quản trị viên chính (email chính) mới có quyền xóa lớp học.',
    };
  }

  const cid = String(classId || '').trim();
  if (!cid) return { ok: false, error: 'Thiếu mã lớp học cần xóa.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const classRows = readTable_(APP_CONFIG.SHEETS.CLASSES, true);
    const target = classRows.find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy lớp học cần xóa.' };
    }

    // 1. Xóa lớp khỏi bảng CLASSES
    deleteRowByIndex_(APP_CONFIG.SHEETS.CLASSES, target._rowIndex);

    // 2. Dọn lịch buổi học, điểm danh và ghi chú khóa của lớp đã xóa
    const deletedSessions = deleteRowsByPredicate_(APP_CONFIG.SHEETS.CLASS_SESSIONS, function (r) {
      return String(r.ClassID) === cid;
    });
    const deletedAttendance = deleteRowsByPredicate_(APP_CONFIG.SHEETS.ATTENDANCE, function (a) {
      return String(a.ClassID) === cid;
    });
    const deletedNotes = deleteRowsByPredicate_(APP_CONFIG.SHEETS.STUDENT_COURSE_NOTES, function (n) {
      return String(n.ClassID) === cid;
    });

    // 3. Gỡ ClassID của học viên thuộc lớp về rỗng ("Chưa xếp lớp") để giữ hồ sơ học viên
    const affectedStudents = readTable_(APP_CONFIG.SHEETS.STUDENTS, true)
      .filter(function (s) {
        return String(s.ClassID) === cid;
      })
      .map(function (s) {
        return {
          StudentID: String(s.StudentID),
          ClassID: '',
        };
      });

    if (affectedStudents.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.STUDENTS,
        function (r) {
          return String(r.StudentID || '').trim();
        },
        affectedStudents
      );
    }

    return {
      ok: true,
      data: {
        ClassID: cid,
        ClassName: String(target.ClassName || ''),
        deletedSessions: deletedSessions,
        deletedAttendance: deletedAttendance,
        deletedNotes: deletedNotes,
        unassignedStudents: affectedStudents.length,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Lên khóa mới cho cả lớp: Tạo lớp khóa mới + chuyển toàn bộ học viên Đang học từ lớp cũ sang lớp mới
 * + (tùy chọn) tự đóng lớp cũ mà vẫn giữ nguyên 100% lịch sử điểm danh cũ.
 */
function apiPromoteClass(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const sourceId = String((payload && payload.SourceClassID) || '').trim();
  const newClassName = String((payload && payload.ClassName) || '').trim();
  if (!sourceId || !newClassName) {
    return { ok: false, error: 'Vui lòng chọn lớp cũ và nhập tên lớp khóa mới.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const classRows = readTable_(APP_CONFIG.SHEETS.CLASSES, true);
    const sourceCls = classRows.find(function (c) {
      return String(c.ClassID) === sourceId;
    });
    if (!sourceCls) {
      return { ok: false, error: 'Không tìm thấy lớp gốc để lên khóa.' };
    }

    const nextSchedule = String(payload.Schedule !== undefined ? payload.Schedule : sourceCls.Schedule || '').trim();
    const sched = buildValidatedClassSchedule_(
      payload.OpeningDate,
      nextSchedule,
      payload.TotalSessions !== undefined ? payload.TotalSessions : sourceCls.TotalSessions,
      payload.SessionsPerWeek !== undefined ? payload.SessionsPerWeek : sourceCls.SessionsPerWeek,
      payload.DayTimes
    );
    if (!sched.ok) return sched;

    const tCfg = normalizeClassTeacherConfig_(payload, sched.generated.weekdays, sourceCls);
    if (!tCfg.ok) return tCfg;

    const newClassId = generateId_('CLS');
    const newClassRecord = {
      ClassID: newClassId,
      ClassName: newClassName,
      TeacherID: tCfg.primaryTeacherId,
      TeacherMode: tCfg.teacherMode,
      DayTeachers: tCfg.dayTeachersJson,
      Schedule: sched.schedule,
      Room: String(payload.Room !== undefined ? payload.Room : sourceCls.Room || '').trim(),
      Status: 'ACTIVE',
      Course: String(payload.Course || '').trim(),
      OpeningDate: sched.openingDate,
      CourseBook: String(payload.CourseBook || '').trim(),
      TotalSessions: sched.totalSessions,
      SessionsPerWeek: sched.sessionsPerWeek,
      PreparedBy: String(payload.PreparedBy !== undefined ? payload.PreparedBy : sourceCls.PreparedBy || '').trim(),
      DirectorName: String(payload.DirectorName !== undefined ? payload.DirectorName : sourceCls.DirectorName || '').trim(),
    };
    appendRecord_(APP_CONFIG.SHEETS.CLASSES, newClassRecord);
    syncClassSessionDates_(newClassId, sched.generated, sched.totalSessions, auth.user.UserID);
    syncClassTeachersToUserAllowed_(newClassId, [], tCfg.assignedTeacherIds);

    // Chuyển hàng loạt toàn bộ học viên Đang học từ lớp cũ sang lớp mới
    const students = readTable_(APP_CONFIG.SHEETS.STUDENTS, true);
    const toMove = students
      .filter(function (s) {
        return (
          String(s.ClassID) === sourceId &&
          String(s.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
        );
      })
      .map(function (s) {
        return {
          StudentID: String(s.StudentID),
          ClassID: newClassId,
        };
      });

    if (toMove.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.STUDENTS,
        function (r) {
          return String(r.StudentID || '').trim();
        },
        toMove
      );
    }

    if (payload.CloseOldClass !== false) {
      updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, sourceCls._rowIndex, 'Status', 'CLOSED');
    }

    return {
      ok: true,
      data: {
        newClassId: newClassId,
        newClassName: newClassName,
        movedStudents: toMove.length,
        closedOldClass: payload.CloseOldClass !== false,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Gia hạn khóa học / Thêm buổi dạy cho lớp (chỉ dành cho Quản trị viên):
 * - mode = 'extend': Nối tiếp addCount buổi theo thứ cố định sau ngày kết thúc thực tế hiện tại (tự né ngày lễ đang khóa).
 * - mode = 'single': Thêm 1 buổi dạy lẻ / học bù / ôn thi tăng cường vào ngày & giờ tự chọn (có thể chỉ định GV riêng).
 */
function apiExtendClassSessions(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const mode = String((payload && payload.mode) || 'extend').trim().toLowerCase();
  if (!cid) return { ok: false, error: 'Thiếu mã lớp học cần gia hạn.' };

  const maxSessions = APP_CONFIG.MAX_CLASS_SESSIONS || 100;
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const classRows = readTable_(APP_CONFIG.SHEETS.CLASSES, true);
    const cls = classRows.find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!cls) return { ok: false, error: 'Không tìm thấy lớp học.' };
    if (String(cls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return { ok: false, error: 'Lớp học này đã đóng sổ — hãy mở lại lớp hoặc dùng chức năng Lên khóa mới.' };
    }

    const totalSessions = parseInt(cls.TotalSessions, 10) || 16;
    const existingRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const resolved = resolveClassSessions_(cls, existingRows);
    if (!resolved.configured) {
      return { ok: false, error: 'Lớp chưa cấu hình Ngày khai giảng và Thứ học — không thể gia hạn tự động.' };
    }

    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const recordsToSave = [];
    const addedSessions = [];
    let nextTotalSessions = totalSessions;
    let summaryMessage = '';

    if (mode === 'single') {
      if (totalSessions >= maxSessions) {
        return { ok: false, error: 'Lớp đã đạt tối đa ' + maxSessions + ' buổi mỗi khóa.' };
      }
      const newDateIso = normalizeSessionDateIso_(payload.newDateIso);
      if (!newDateIso) {
        return { ok: false, error: 'Vui lòng chọn ngày dạy hợp lệ.' };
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
      if (resolved.dayTimes && resolved.dayTimes[dow] && (resolved.dayTimes[dow].start || resolved.dayTimes[dow].end)) {
        fallbackSlot = resolved.dayTimes[dow];
      } else if (resolved.weekdays && resolved.weekdays.length > 0) {
        fallbackSlot = resolved.dayTimes[resolved.weekdays[0]] || { start: '', end: '' };
      }
      const defaultRange = fallbackSlot.start && fallbackSlot.end ? fallbackSlot.start + '-' + fallbackSlot.end : '';
      const inputRange = startTime && endTime ? startTime + '-' + endTime : '';
      const customTimeSlot = inputRange && inputRange !== defaultRange ? inputRange : '';
      const finalRange = inputRange || defaultRange || '';
      const finalHours = finalRange ? parseTimeSlotRange_(finalRange).durationHours : 0;
      const allowUnlock = payload.allowUnlock === true || String(payload.allowUnlock).toUpperCase() === 'TRUE';
      const overrideNote = String(payload.overrideNote || '').trim() || ('Buổi bổ sung ngày ' + formatIsoToShortDate_(newDateIso));
      const overrideTeacherId = String(payload.teacherId || '').trim();
      const assignedTeacherIds = getClassAssignedTeacherIds_(cls);
      const dayTeacherDefault =
        resolved.teacherMode === 'MULTI' && resolved.dayTeachers && resolved.dayTeachers[dow]
          ? resolved.dayTeachers[dow]
          : String(cls.TeacherID || '').trim();
      const isCoTeacher = !!(overrideTeacherId && assignedTeacherIds.indexOf(overrideTeacherId) !== -1);
      const isDifferentTeacher = !!(overrideTeacherId && !isCoTeacher && overrideTeacherId !== dayTeacherDefault);
      const effectiveOriginalTid = isCoTeacher ? overrideTeacherId : dayTeacherDefault;

      recordsToSave.push({
        SessionKey: cid + '::S' + newSno,
        ClassID: cid,
        SessionNo: newSno,
        SessionDate: "'" + formatIsoToShortDate_(newDateIso),
        SubstituteTeacher: '',
        UpdatedBy: auth.user.UserID,
        UpdatedAt: nowStr,
        TeacherID: overrideTeacherId || '',
        TimeSlot: finalRange,
        DurationHours: finalHours,
        CustomDateIso: newDateIso,
        CustomTimeSlot: customTimeSlot,
        OverrideNote: overrideNote,
        AllowUnlock: allowUnlock ? 'TRUE' : '',
        SessionStatus: '',
        SubstituteTeacherID: isDifferentTeacher ? overrideTeacherId : '',
        OriginalTeacherID: effectiveOriginalTid,
        ProxyType: isDifferentTeacher ? 'SUBSTITUTE' : '',
        ProxyStatus: isDifferentTeacher ? 'APPROVED' : '',
        ProxyNote: isDifferentTeacher ? overrideNote : '',
        ProxyRequestedBy: isDifferentTeacher ? auth.user.UserID : '',
        ProxyRequestedAt: isDifferentTeacher ? nowStr : '',
        ProxyApprovedBy: isDifferentTeacher ? auth.user.UserID : '',
        ProxyApprovedAt: isDifferentTeacher ? nowStr : '',
        CancelledBy: '',
        CancelledAt: '',
        HolidayLockID: '',
      });
      addedSessions.push({
        sessionNo: newSno,
        isoDate: newDateIso,
        dateDisplay: formatIsoToVnDate_(newDateIso),
        dayLabel: formatWeekdayVn_(dow, true),
        timeRange: finalRange,
      });
      summaryMessage =
        'Đã thêm Buổi ' +
        newSno +
        ' (' +
        formatWeekdayVn_(dow, true) +
        ' ' +
        formatIsoToVnDate_(newDateIso) +
        ') cho lớp ' +
        cls.ClassName +
        '.';
    } else {
      let addCount = parseInt(payload.addCount, 10);
      if (isNaN(addCount) || addCount < 1) {
        return { ok: false, error: 'Số buổi gia hạn phải lớn hơn hoặc bằng 1.' };
      }
      if (totalSessions + addCount > maxSessions) {
        return {
          ok: false,
          error:
            'Không thể vượt quá ' +
            maxSessions +
            ' buổi/khóa (lớp hiện có ' +
            totalSessions +
            ' buổi, chỉ thêm được tối đa ' +
            Math.max(0, maxSessions - totalSessions) +
            ' buổi). Hãy dùng chức năng Lên khóa mới nếu chuyển sang khóa tiếp theo.',
        };
      }

      let lastEffIso = resolved.endIso || resolved.autoEndIso || '';
      if (!lastEffIso) {
        return { ok: false, error: 'Không xác định được ngày kết thúc hiện tại của lớp.' };
      }

      const holidayDates = getActiveHolidayDateSet_(cid);
      const nextDates = generateNextScheduledDates_(lastEffIso, resolved.weekdays, addCount, 0, holidayDates);
      if (nextDates.length < addCount) {
        return { ok: false, error: 'Không thể tính đủ danh sách ngày gia hạn cho lớp.' };
      }

      const noteReason = String(payload.overrideNote || '').trim() || ('Gia hạn thêm ' + addCount + ' buổi');
      nextTotalSessions = totalSessions + addCount;

      for (let i = 0; i < addCount; i++) {
        const newSno = totalSessions + 1 + i;
        const newIso = nextDates[i];
        const dow = getIsoWeekday_(newIso);
        const daySlot = (resolved.dayTimes && resolved.dayTimes[dow]) || { start: '', end: '' };
        const timeRange =
          daySlot.start && daySlot.end ? daySlot.start + '-' + daySlot.end : daySlot.start || daySlot.end || '';
        const durationHours = calcTimeRangeDurationHours_(daySlot.start, daySlot.end);

        recordsToSave.push({
          SessionKey: cid + '::S' + newSno,
          ClassID: cid,
          SessionNo: newSno,
          SessionDate: "'" + formatIsoToShortDate_(newIso),
          SubstituteTeacher: '',
          UpdatedBy: auth.user.UserID,
          UpdatedAt: nowStr,
          TeacherID: '',
          TimeSlot: timeRange,
          DurationHours: durationHours,
          CustomDateIso: newIso,
          CustomTimeSlot: '',
          OverrideNote: noteReason,
          AllowUnlock: '',
          SessionStatus: '',
          SubstituteTeacherID: '',
          OriginalTeacherID: '',
          ProxyType: '',
          ProxyStatus: '',
          ProxyNote: '',
          ProxyRequestedBy: '',
          ProxyRequestedAt: '',
          ProxyApprovedBy: '',
          ProxyApprovedAt: '',
          CancelledBy: '',
          CancelledAt: '',
          HolidayLockID: '',
        });
        addedSessions.push({
          sessionNo: newSno,
          isoDate: newIso,
          dateDisplay: formatIsoToVnDate_(newIso),
          dayLabel: formatWeekdayVn_(dow, true),
          timeRange: timeRange,
        });
      }

      const lastAdded = addedSessions[addedSessions.length - 1];
      summaryMessage =
        'Đã gia hạn thêm ' +
        addCount +
        ' buổi (Buổi ' +
        (totalSessions + 1) +
        ' → Buổi ' +
        nextTotalSessions +
        ') cho lớp ' +
        cls.ClassName +
        '. Ngày kết thúc mới: ' +
        lastAdded.dateDisplay +
        '.';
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

    updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'TotalSessions', nextTotalSessions);
    cls.TotalSessions = nextTotalSessions;

    const freshSessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const freshResolved = resolveClassSessions_(cls, freshSessionRows);
    const stableOpeningRange =
      freshResolved.autoStartIso && freshResolved.endIso
        ? formatIsoToVnDate_(freshResolved.autoStartIso) + ' - ' + formatIsoToVnDate_(freshResolved.endIso)
        : freshResolved.displayRange;
    if (stableOpeningRange) {
      updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'OpeningDate', stableOpeningRange);
    }

    return {
      ok: true,
      data: {
        classId: cid,
        totalSessions: nextTotalSessions,
        openingDate: stableOpeningRange || freshResolved.displayRange,
        addedSessions: addedSessions,
        message: summaryMessage,
      },
    };
  } finally {
    lock.releaseLock();
  }
}
