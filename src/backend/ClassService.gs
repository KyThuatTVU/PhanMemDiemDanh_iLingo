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
    return {
      ClassID: c.ClassID,
      ClassName: c.ClassName,
      TeacherID: c.TeacherID,
      TeacherName: userMap[String(c.TeacherID)] || c.TeacherID || 'Chưa phân công',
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
      StudentCount: countMap[String(c.ClassID)] || 0,
    };
  });

  if (String(auth.user.Role || '').toUpperCase() !== APP_CONFIG.ROLES.ADMIN) {
    enriched = enriched.filter(function (c) {
      return isClassOwnedByUser_(c, auth.user);
    });
  }

  return { ok: true, data: enriched };
}

/**
 * Chuẩn hóa & tự tính ngày kết thúc + số buổi/tuần từ Ngày khai giảng, Lịch học (hỗ trợ giờ riêng từng thứ) và Tổng số buổi.
 */
function buildValidatedClassSchedule_(openingDateRaw, scheduleRaw, totalSessionsRaw, sessionsPerWeekRaw, dayTimesRaw) {
  let totalSessions = parseInt(totalSessionsRaw, 10);
  if (isNaN(totalSessions) || totalSessions < 1) totalSessions = 16;
  if (totalSessions > 60) totalSessions = 60;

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
        };
      }
    }
  });

  // Nếu giữ override và lớp vừa tăng Tổng số buổi: tính ngày nối tiếp cho các buổi mới thêm vào cuối khóa
  const extendedIsoBySno = {};
  if (preserveOverrides && oldTotal > 0 && totalSessions > oldTotal) {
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
    if (lastEffectiveIso && autoLastOld && lastEffectiveIso > autoLastOld) {
      const extraDates = generateNextScheduledDates_(
        lastEffectiveIso,
        generated.weekdays,
        totalSessions - oldTotal,
        0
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

    if (preserveOverrides && s <= oldTotal) {
      customDateIso = prev.customDateIso && prev.customDateIso !== item.isoDate ? prev.customDateIso : '';
      customTimeSlot = prev.customTimeSlot || '';
      overrideNote = prev.overrideNote || '';
      allowUnlock = prev.allowUnlock || '';
      sessionStatus = prev.sessionStatus || '';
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
 * Đồng bộ hai chiều: khi Admin gán hoặc đổi Giáo viên phụ trách ở trang Lớp học,
 * tự cập nhật danh sách AllowedClasses tương ứng trong bảng USERS.
 */
function syncClassTeacherToUserAllowed_(classId, oldTeacherId, newTeacherId) {
  const cid = String(classId || '').trim();
  const oldTid = String(oldTeacherId || '').trim();
  const newTid = String(newTeacherId || '').trim();
  if (!cid) return;

  const userSheet = getSheet_(APP_CONFIG.SHEETS.USERS);
  ensureHeaderRow_(userSheet, APP_CONFIG.HEADERS.USERS);
  const users = readTable_(APP_CONFIG.SHEETS.USERS, true);

  if (oldTid && oldTid !== newTid) {
    const oldUser = users.find(function (u) {
      return String(u.UserID || '').trim() === oldTid;
    });
    if (oldUser) {
      const nextList = parseAllowedClassIds_(oldUser.AllowedClasses).filter(function (x) {
        return x !== cid;
      });
      updateCellByRow_(APP_CONFIG.SHEETS.USERS, oldUser._rowIndex, 'AllowedClasses', nextList.join(','));
    }
  }

  if (newTid) {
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
  }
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

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const classId = payload.ClassID || generateId_('CLS');
    const record = {
      ClassID: classId,
      ClassName: String(payload.ClassName).trim(),
      TeacherID: String(payload.TeacherID || '').trim(),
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
    syncClassTeacherToUserAllowed_(classId, '', record.TeacherID);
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

    const updates = {
      ClassName: String(payload.ClassName || target.ClassName || '').trim(),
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

    return { ok: true, data: updates };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Cập nhật đầy đủ lớp học (dành cho Quản trị viên — bao gồm đổi giáo viên phụ trách và trạng thái lớp).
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

    const updates = {
      ClassName: className,
      TeacherID: String(payload.TeacherID !== undefined ? payload.TeacherID : target.TeacherID || '').trim(),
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
    syncClassTeacherToUserAllowed_(classId, String(target.TeacherID || '').trim(), updates.TeacherID);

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

    const newClassId = generateId_('CLS');
    const newClassRecord = {
      ClassID: newClassId,
      ClassName: newClassName,
      TeacherID: String(payload.TeacherID || sourceCls.TeacherID || '').trim(),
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
    syncClassTeacherToUserAllowed_(newClassId, '', newClassRecord.TeacherID);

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
