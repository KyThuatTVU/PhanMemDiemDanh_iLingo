/**
 * Quản lý nghiệp vụ nâng cao cho lịch dạy:
 * 1. Phân công dạy thế (Admin) & Nhờ dạy thế / Điểm danh dùm 2 chiều (GV A -> GV B -> Admin hậu kiểm)
 * 2. Khóa ngày nghỉ lễ / Tết / nghỉ đột xuất hàng loạt & tự kéo dài khóa học (HOLIDAY_LOCKS)
 */

function buildUserNameMap_(users) {
  const map = {};
  (users || []).forEach(function (u) {
    const uid = String(u.UserID || '').trim();
    if (uid) map[uid] = String(u.FullName || u.Username || uid).trim();
  });
  return map;
}

/**
 * Helper tạo bản ghi CLASS_SESSIONS đầy đủ giữ nguyên các cột chưa đổi.
 */
function buildSessionUpsertRecord_(cid, sno, effItem, prev, overrides, actorId, nowStr) {
  const p = prev || {};
  const ov = overrides || {};
  const pick = function (key, fallback) {
    return ov[key] !== undefined ? ov[key] : fallback;
  };
  return {
    SessionKey: cid + '::S' + sno,
    ClassID: cid,
    SessionNo: sno,
    SessionDate: pick('SessionDate', effItem && effItem.date ? "'" + effItem.date : String(p.SessionDate || '')),
    SubstituteTeacher: pick('SubstituteTeacher', String(p.SubstituteTeacher || '').trim()),
    UpdatedBy: actorId || '',
    UpdatedAt: nowStr,
    TeacherID: pick('TeacherID', String(p.TeacherID || '').trim()),
    TimeSlot: pick('TimeSlot', effItem ? effItem.timeRange || '' : String(p.TimeSlot || '').trim()),
    DurationHours: pick('DurationHours', effItem ? effItem.durationHours || 0 : parseFloat(p.DurationHours) || 0),
    CustomDateIso: pick('CustomDateIso', String(p.CustomDateIso || '').trim()),
    CustomTimeSlot: pick('CustomTimeSlot', String(p.CustomTimeSlot || '').trim()),
    OverrideNote: pick('OverrideNote', String(p.OverrideNote || '').trim()),
    AllowUnlock: pick('AllowUnlock', String(p.AllowUnlock || '').trim()),
    SessionStatus: pick('SessionStatus', String(p.SessionStatus || '').trim()),
    SubstituteTeacherID: pick('SubstituteTeacherID', String(p.SubstituteTeacherID || '').trim()),
    OriginalTeacherID: pick('OriginalTeacherID', String(p.OriginalTeacherID || '').trim()),
    ProxyType: pick('ProxyType', String(p.ProxyType || '').trim()),
    ProxyStatus: pick('ProxyStatus', String(p.ProxyStatus || '').trim()),
    ProxyNote: pick('ProxyNote', String(p.ProxyNote || '').trim()),
    ProxyRequestedBy: pick('ProxyRequestedBy', String(p.ProxyRequestedBy || '').trim()),
    ProxyRequestedAt: pick('ProxyRequestedAt', String(p.ProxyRequestedAt || '').trim()),
    ProxyApprovedBy: pick('ProxyApprovedBy', String(p.ProxyApprovedBy || '').trim()),
    ProxyApprovedAt: pick('ProxyApprovedAt', String(p.ProxyApprovedAt || '').trim()),
    CancelledBy: pick('CancelledBy', String(p.CancelledBy || '').trim()),
    CancelledAt: pick('CancelledAt', String(p.CancelledAt || '').trim()),
    HolidayLockID: pick('HolidayLockID', String(p.HolidayLockID || '').trim()),
  };
}

/**
 * 1A. Admin phân công dạy thế / điểm danh hộ / GV bản ngữ cho 1 buổi cụ thể (duyệt ngay).
 * payload: { classId, sessionNo, mode: 'INTERNAL' | 'EXTERNAL' | 'CLEAR', substituteTeacherId, externalName, proxyType: 'SUBSTITUTE' | 'MARK_ONLY', creditMainTeacherForExternal, note }
 */
function apiAssignSubstitute(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const sno = parseInt((payload && payload.sessionNo) || 0, 10);
  const mode = String((payload && payload.mode) || 'INTERNAL').trim().toUpperCase();
  if (!cid || isNaN(sno) || sno < 1) {
    return { ok: false, error: 'Thiếu mã lớp hoặc số buổi cần phân công dạy thế.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readTable_(APP_CONFIG.SHEETS.USERS, true);
    const userMap = buildUserNameMap_(users);
    const cls = readTable_(APP_CONFIG.SHEETS.CLASSES, true).find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!cls) return { ok: false, error: 'Không tìm thấy lớp học.' };
    if (String(cls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return { ok: false, error: 'Lớp học đã đóng sổ — không thể phân công dạy thế.' };
    }
    const totalSessions = parseInt(cls.TotalSessions, 10) || 16;
    if (sno > totalSessions) {
      return { ok: false, error: 'Số buổi không hợp lệ.' };
    }

    const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const prev = sessionRows.find(function (r) {
      return parseInt(r.SessionNo, 10) === sno;
    }) || {};
    const resolved = resolveClassSessions_(cls, sessionRows, userMap);
    const effItem = resolved.sessions[sno] || {};
    if (effItem.isCancelled) {
      return { ok: false, error: 'Buổi ' + sno + ' đã được báo NGHỈ — không thể phân công dạy thế.' };
    }

    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const origTid = String(effItem.originalTeacherId || effItem.assignedTeacherId || cls.TeacherID || '').trim();
    const hasMarks = readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true).some(function (a) {
      return String(a.ClassID) === cid && parseInt(a.SessionNo, 10) === sno && !!String(a.Status || '').trim();
    });

    let overrides = {};
    let msg = '';

    if (mode === 'CLEAR') {
      overrides = {
        SubstituteTeacher: '',
        SubstituteTeacherID: '',
        OriginalTeacherID: origTid,
        ProxyType: '',
        ProxyStatus: '',
        ProxyNote: '',
        ProxyRequestedBy: '',
        ProxyRequestedAt: '',
        ProxyApprovedBy: '',
        ProxyApprovedAt: '',
        TeacherID: hasMarks ? origTid : '',
      };
      msg = 'Đã gỡ phân công dạy thế cho Buổi ' + sno + ' (trả về ' + (userMap[origTid] || 'GV phụ trách') + ').';
    } else if (mode === 'EXTERNAL') {
      const extName = String(payload.externalName || '').trim();
      if (!extName) {
        return { ok: false, error: 'Vui lòng nhập tên giáo viên bản ngữ / giáo viên bên ngoài.' };
      }
      const creditMain = payload.creditMainTeacherForExternal === true;
      const note = String(payload.note || '').trim();
      overrides = {
        SubstituteTeacher: extName,
        SubstituteTeacherID: '',
        OriginalTeacherID: origTid,
        ProxyType: creditMain ? 'EXTERNAL_CO_TEACH' : 'EXTERNAL_ONLY',
        ProxyStatus: 'APPROVED',
        ProxyNote: note,
        ProxyRequestedBy: auth.user.UserID,
        ProxyRequestedAt: nowStr,
        ProxyApprovedBy: auth.user.UserID,
        ProxyApprovedAt: nowStr,
        TeacherID: creditMain ? origTid : (hasMarks ? 'EXTERNAL::' + extName : ''),
      };
      msg =
        'Đã ghi nhận GV ngoài / bản ngữ "' +
        extName +
        '" cho Buổi ' +
        sno +
        (creditMain ? ' (vẫn tính công trợ giảng cho ' + (userMap[origTid] || 'GV chính') + ')' : ' (không tính công GV chính nghỉ buổi này)') +
        '.';
    } else {
      const subId = String(payload.substituteTeacherId || '').trim();
      if (!subId) {
        return { ok: false, error: 'Vui lòng chọn giáo viên dạy thế trong danh sách.' };
      }
      const subUser = users.find(function (u) {
        return String(u.UserID || '').trim() === subId;
      });
      if (!subUser) {
        return { ok: false, error: 'Không tìm thấy tài khoản giáo viên dạy thế đã chọn.' };
      }
      if (subId === origTid) {
        return { ok: false, error: 'Giáo viên được chọn đang là giáo viên phụ trách chính của buổi này.' };
      }

      const pType = String(payload.proxyType || 'SUBSTITUTE').trim().toUpperCase() === 'MARK_ONLY'
        ? 'MARK_ONLY'
        : 'SUBSTITUTE';
      const note = String(payload.note || '').trim();
      const subName = String(subUser.FullName || subUser.Username || subId).trim();

      overrides = {
        SubstituteTeacher: subName,
        SubstituteTeacherID: subId,
        OriginalTeacherID: origTid,
        ProxyType: pType,
        ProxyStatus: 'APPROVED',
        ProxyNote: note,
        ProxyRequestedBy: auth.user.UserID,
        ProxyRequestedAt: nowStr,
        ProxyApprovedBy: auth.user.UserID,
        ProxyApprovedAt: nowStr,
        TeacherID: pType === 'SUBSTITUTE' ? subId : (hasMarks ? origTid : ''),
      };
      msg =
        pType === 'SUBSTITUTE'
          ? 'Đã phân công ' + subName + ' dạy thế & điểm danh Buổi ' + sno + ' (thay ' + (userMap[origTid] || 'GV chính') + ').'
          : 'Đã phân công ' + subName + ' điểm danh hộ Buổi ' + sno + ' (vẫn tính công cho ' + (userMap[origTid] || 'GV chính') + ').';
    }

    const rec = buildSessionUpsertRecord_(cid, sno, effItem, prev, overrides, auth.user.UserID, nowStr);
    upsertRecordsBatch_(
      APP_CONFIG.SHEETS.CLASS_SESSIONS,
      function (r) {
        return String(r.SessionKey || '').trim();
      },
      [rec]
    );

    return { ok: true, data: { classId: cid, sessionNo: sno, message: msg } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 1B. Giáo viên phụ trách buổi (GV A) chủ động gửi nhờ đồng nghiệp (GV B) dạy thế hoặc điểm danh dùm (hoặc thu hồi lời nhờ).
 * payload: { classId, sessionNo, action: 'delegate' | 'withdraw', substituteTeacherId, proxyType: 'SUBSTITUTE' | 'MARK_ONLY', note }
 */
function apiDelegateSession(token, payload) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const sno = parseInt((payload && payload.sessionNo) || 0, 10);
  const action = String((payload && payload.action) || 'delegate').trim().toLowerCase();
  if (!cid || isNaN(sno) || sno < 1) {
    return { ok: false, error: 'Thiếu thông tin lớp học hoặc buổi học.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readTable_(APP_CONFIG.SHEETS.USERS, true);
    const userMap = buildUserNameMap_(users);
    const cls = readTable_(APP_CONFIG.SHEETS.CLASSES, true).find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!cls) return { ok: false, error: 'Không tìm thấy lớp học.' };
    if (String(cls.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') {
      return { ok: false, error: 'Lớp học này đã đóng sổ.' };
    }

    const isAdmin = String(auth.user.Role || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN;
    if (!isAdmin && !isClassOwnedByUser_(cls, auth.user)) {
      return { ok: false, code: 'FORBIDDEN', error: 'Bạn không phụ trách lớp học này.' };
    }

    const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const prev = sessionRows.find(function (r) {
      return parseInt(r.SessionNo, 10) === sno;
    }) || {};
    const resolved = resolveClassSessions_(cls, sessionRows, userMap);
    const effItem = resolved.sessions[sno];
    if (!effItem) return { ok: false, error: 'Không tìm thấy thông tin Buổi ' + sno + '.' };
    if (effItem.isCancelled) {
      return { ok: false, error: 'Buổi ' + sno + ' đã báo NGHỈ — không thể gửi nhờ dạy thế.' };
    }

    const uid = String(auth.user.UserID || '').trim();
    const assignedTid = String(effItem.originalTeacherId || effItem.assignedTeacherId || cls.TeacherID || '').trim();
    if (!isAdmin && assignedTid && assignedTid !== uid) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        error: 'Buổi ' + sno + ' thuộc lịch dạy của ' + (userMap[assignedTid] || 'giáo viên khác') + ' — chỉ giáo viên phụ trách buổi này mới được gửi nhờ dạy thế.',
      };
    }

    const hasMarks = readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true).some(function (a) {
      return String(a.ClassID) === cid && parseInt(a.SessionNo, 10) === sno && !!String(a.Status || '').trim();
    });
    if (hasMarks) {
      return { ok: false, error: 'Buổi ' + sno + ' đã có dữ liệu điểm danh — vui lòng liên hệ Quản trị viên nếu cần điều chỉnh.' };
    }

    const todayIso = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    if (action !== 'withdraw' && effItem.isoDate && effItem.isoDate < todayIso && !effItem.allowUnlock) {
      return { ok: false, error: 'Buổi ' + sno + ' đã qua ngày — không thể gửi nhờ dạy thế.' };
    }

    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    let overrides = {};
    let msg = '';

    if (action === 'withdraw') {
      overrides = {
        SubstituteTeacher: '',
        SubstituteTeacherID: '',
        OriginalTeacherID: assignedTid,
        ProxyType: '',
        ProxyStatus: '',
        ProxyNote: '',
        ProxyRequestedBy: '',
        ProxyRequestedAt: '',
        ProxyApprovedBy: '',
        ProxyApprovedAt: '',
      };
      msg = 'Đã thu hồi lời nhờ dạy thế cho Buổi ' + sno + '.';
    } else {
      const subId = String(payload.substituteTeacherId || '').trim();
      const note = String(payload.note || '').trim();
      if (!subId) {
        return { ok: false, error: 'Vui lòng chọn giáo viên bạn muốn nhờ dạy thế / điểm danh dùm.' };
      }
      if (subId === uid) {
        return { ok: false, error: 'Bạn không thể tự nhờ chính mình.' };
      }
      const subUser = users.find(function (u) {
        return String(u.UserID || '').trim() === subId && normalizeUserStatus_(u.Status) === 'ACTIVE';
      });
      if (!subUser) {
        return { ok: false, error: 'Không tìm thấy giáo viên đang làm việc phù hợp.' };
      }
      if (!note) {
        return { ok: false, error: 'Vui lòng nhập lý do nhờ dạy thế / điểm danh dùm để Quản trị viên nắm thông tin.' };
      }

      const pType = String(payload.proxyType || 'SUBSTITUTE').trim().toUpperCase() === 'MARK_ONLY'
        ? 'MARK_ONLY'
        : 'SUBSTITUTE';
      const subName = String(subUser.FullName || subUser.Username || subId).trim();

      overrides = {
        SubstituteTeacher: subName,
        SubstituteTeacherID: subId,
        OriginalTeacherID: assignedTid || uid,
        ProxyType: pType,
        ProxyStatus: isAdmin ? 'APPROVED' : 'PENDING',
        ProxyNote: note,
        ProxyRequestedBy: uid,
        ProxyRequestedAt: nowStr,
        ProxyApprovedBy: isAdmin ? uid : '',
        ProxyApprovedAt: isAdmin ? nowStr : '',
      };
      msg =
        pType === 'SUBSTITUTE'
          ? 'Đã gửi nhờ ' + subName + ' dạy thế & điểm danh Buổi ' + sno + '. ' + subName + ' sẽ thấy ngay buổi này trên màn hình điểm danh.'
          : 'Đã gửi nhờ ' + subName + ' điểm danh hộ Buổi ' + sno + ' (buổi dạy vẫn tính công cho bạn).';
    }

    const rec = buildSessionUpsertRecord_(cid, sno, effItem, prev, overrides, uid, nowStr);
    upsertRecordsBatch_(
      APP_CONFIG.SHEETS.CLASS_SESSIONS,
      function (r) {
        return String(r.SessionKey || '').trim();
      },
      [rec]
    );

    return { ok: true, data: { classId: cid, sessionNo: sno, message: msg } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 1C. Giáo viên được nhờ (GV B) từ chối lời nhờ dạy thế (trả buổi lại cho GV A nếu chưa điểm danh).
 */
function apiRespondDelegation(token, payload) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const sno = parseInt((payload && payload.sessionNo) || 0, 10);
  if (!cid || isNaN(sno) || sno < 1) {
    return { ok: false, error: 'Thiếu thông tin lớp học hoặc số buổi.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const uid = String(auth.user.UserID || '').trim();
    const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const prev = sessionRows.find(function (r) {
      return parseInt(r.SessionNo, 10) === sno;
    });
    if (!prev || String(prev.SubstituteTeacherID || '').trim() !== uid) {
      return { ok: false, error: 'Lời nhờ này không còn hiệu lực hoặc không thuộc tài khoản của bạn.' };
    }

    const hasMarks = readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true).some(function (a) {
      return String(a.ClassID) === cid && parseInt(a.SessionNo, 10) === sno && !!String(a.Status || '').trim();
    });
    if (hasMarks) {
      return { ok: false, error: 'Buổi này đã có dữ liệu điểm danh nên không thể từ chối.' };
    }

    const cls = readTable_(APP_CONFIG.SHEETS.CLASSES, true).find(function (c) {
      return String(c.ClassID) === cid;
    });
    const resolved = cls ? resolveClassSessions_(cls, sessionRows) : { sessions: {} };
    const effItem = resolved.sessions[sno] || {};
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');

    const rec = buildSessionUpsertRecord_(
      cid,
      sno,
      effItem,
      prev,
      {
        SubstituteTeacher: '',
        SubstituteTeacherID: '',
        ProxyType: '',
        ProxyStatus: 'REJECTED',
        ProxyNote: 'GV được nhờ từ chối (' + (auth.user.FullName || auth.user.Username) + ')',
      },
      uid,
      nowStr
    );
    upsertRecordsBatch_(
      APP_CONFIG.SHEETS.CLASS_SESSIONS,
      function (r) {
        return String(r.SessionKey || '').trim();
      },
      [rec]
    );

    return { ok: true, data: { classId: cid, sessionNo: sno, message: 'Đã từ chối lời nhờ và trả Buổi ' + sno + ' lại cho giáo viên phụ trách.' } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 1D. Quản trị viên duyệt / chuyển đổi / từ chối các buổi dạy thế & điểm danh hộ đang chờ duyệt (PENDING).
 * decision: 'APPROVE_SUBSTITUTE' | 'CONVERT_MARK_ONLY' | 'REJECT'
 */
function apiReviewProxySession(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const cid = String((payload && payload.classId) || '').trim();
  const sno = parseInt((payload && payload.sessionNo) || 0, 10);
  const decision = String((payload && payload.decision) || 'APPROVE_SUBSTITUTE').trim().toUpperCase();
  if (!cid || isNaN(sno) || sno < 1) {
    return { ok: false, error: 'Thiếu thông tin lớp học hoặc số buổi cần duyệt.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const users = readTable_(APP_CONFIG.SHEETS.USERS, true);
    const userMap = buildUserNameMap_(users);
    const cls = readTable_(APP_CONFIG.SHEETS.CLASSES, true).find(function (c) {
      return String(c.ClassID) === cid;
    });
    if (!cls) return { ok: false, error: 'Không tìm thấy lớp học.' };

    const sessionRows = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true).filter(function (r) {
      return String(r.ClassID) === cid;
    });
    const prev = sessionRows.find(function (r) {
      return parseInt(r.SessionNo, 10) === sno;
    });
    if (!prev) return { ok: false, error: 'Không tìm thấy thông tin buổi học.' };

    const resolved = resolveClassSessions_(cls, sessionRows, userMap);
    const effItem = resolved.sessions[sno] || {};
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const subId = String(prev.SubstituteTeacherID || '').trim();
    const origTid = String(prev.OriginalTeacherID || effItem.assignedTeacherId || cls.TeacherID || '').trim();
    const subName = userMap[subId] || String(prev.SubstituteTeacher || '').trim() || subId;
    const origName = userMap[origTid] || origTid;

    let overrides = {};
    let msg = '';

    if (decision === 'APPROVE_SUBSTITUTE') {
      if (!subId) return { ok: false, error: 'Buổi học chưa có giáo viên dạy thế.' };
      overrides = {
        ProxyType: 'SUBSTITUTE',
        ProxyStatus: 'APPROVED',
        TeacherID: subId,
        ProxyApprovedBy: auth.user.UserID,
        ProxyApprovedAt: nowStr,
      };
      msg = 'Đã duyệt tính công dạy thế Buổi ' + sno + ' (' + cls.ClassName + ') cho ' + subName + '.';
    } else if (decision === 'CONVERT_MARK_ONLY') {
      overrides = {
        ProxyType: 'MARK_ONLY',
        ProxyStatus: 'APPROVED',
        TeacherID: origTid,
        ProxyApprovedBy: auth.user.UserID,
        ProxyApprovedAt: nowStr,
      };
      msg = 'Đã xác nhận Buổi ' + sno + ' là Điểm danh hộ — tính công cho ' + origName + '.';
    } else if (decision === 'REJECT') {
      overrides = {
        SubstituteTeacher: '',
        SubstituteTeacherID: '',
        ProxyType: '',
        ProxyStatus: 'REJECTED',
        TeacherID: origTid,
        ProxyApprovedBy: auth.user.UserID,
        ProxyApprovedAt: nowStr,
      };
      msg = 'Đã từ chối yêu cầu dạy thế Buổi ' + sno + ' và trả công về ' + origName + '.';
    } else {
      return { ok: false, error: 'Thao tác duyệt không hợp lệ.' };
    }

    const rec = buildSessionUpsertRecord_(cid, sno, effItem, prev, overrides, auth.user.UserID, nowStr);
    upsertRecordsBatch_(
      APP_CONFIG.SHEETS.CLASS_SESSIONS,
      function (r) {
        return String(r.SessionKey || '').trim();
      },
      [rec]
    );

    return { ok: true, data: { classId: cid, sessionNo: sno, decision: decision, message: msg } };
  } finally {
    lock.releaseLock();
  }
}

/**
 * 2. QUẢN LÝ KHÓA NGÀY NGHỈ LỄ / TẾT / ĐỘT XUẤT TOÀN TRUNG TÂM HOẶC CHỌN NHIỀU LỚP
 */

function expandDateRangeToMap_(startIso, endIso) {
  const map = {};
  if (!startIso || !endIso || endIso < startIso) return map;
  const parts = startIso.split('-');
  const cursor = new Date(Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
  let guard = 0;
  while (guard < 120) {
    const y = cursor.getUTCFullYear();
    const m = ('0' + (cursor.getUTCMonth() + 1)).slice(-2);
    const d = ('0' + cursor.getUTCDate()).slice(-2);
    const iso = y + '-' + m + '-' + d;
    if (iso > endIso) break;
    map[iso] = true;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return map;
}

/**
 * Mô phỏng tác động của 1 kỳ nghỉ lễ/Tết lên danh sách lớp để vừa dùng cho Xem trước (Preview) vừa dùng khi Áp dụng.
 */
function simulateHolidayLockForClasses_(payload, preloaded) {
  const startIso = normalizeSessionDateIso_(payload && payload.startDate);
  const endIso = normalizeSessionDateIso_((payload && payload.endDate) || startIso);
  if (!startIso || !endIso) {
    return { ok: false, error: 'Vui lòng chọn Ngày bắt đầu và Ngày kết thúc hợp lệ.' };
  }
  if (endIso < startIso) {
    return { ok: false, error: 'Ngày kết thúc không được nhỏ hơn Ngày bắt đầu.' };
  }
  const rangeMap = expandDateRangeToMap_(startIso, endIso);
  const dayCount = Object.keys(rangeMap).length;
  if (dayCount > 60) {
    return { ok: false, error: 'Khoảng ngày khóa tối đa là 60 ngày cho mỗi lần tạo.' };
  }

  const scope = String((payload && payload.scope) || 'ALL').trim().toUpperCase() === 'SELECTED' ? 'SELECTED' : 'ALL';
  const selectedIds = scope === 'SELECTED' ? parseAllowedClassIds_(payload && payload.classIds) : [];
  if (scope === 'SELECTED' && selectedIds.length === 0) {
    return { ok: false, error: 'Vui lòng chọn ít nhất 1 lớp học để khóa ngày nghỉ.' };
  }
  const mode = String((payload && payload.mode) || 'SHIFT').trim().toUpperCase() === 'CANCEL_EXTEND'
    ? 'CANCEL_EXTEND'
    : 'SHIFT';

  const tables = preloaded || {};
  const allClasses = tables.classes || readTable_(APP_CONFIG.SHEETS.CLASSES, true);
  const allSessions = tables.sessions || readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true);
  const allAttendance = tables.attendance || readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true);
  const allLocks = tables.holidayLocks || readTable_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS, true);

  const sessionsByClass = {};
  allSessions.forEach(function (r) {
    const cid = String(r.ClassID || '').trim();
    if (!cid) return;
    if (!sessionsByClass[cid]) sessionsByClass[cid] = [];
    sessionsByClass[cid].push(r);
  });

  const markedSessionsByClass = {};
  allAttendance.forEach(function (a) {
    if (!String(a.Status || '').trim()) return;
    const cid = String(a.ClassID || '').trim();
    const sno = parseInt(a.SessionNo, 10);
    if (!cid || isNaN(sno) || sno < 1) return;
    if (!markedSessionsByClass[cid]) markedSessionsByClass[cid] = {};
    markedSessionsByClass[cid][sno] = true;
  });

  const targetClasses = allClasses.filter(function (c) {
    if (String(c.Status || 'ACTIVE').toUpperCase() !== 'ACTIVE') return false;
    if (scope === 'SELECTED') {
      return selectedIds.indexOf(String(c.ClassID || '').trim()) !== -1;
    }
    return true;
  });

  const maxSessions = APP_CONFIG.MAX_CLASS_SESSIONS || 100;
  const affectedList = [];
  const skippedAlreadyMarked = [];
  let totalImpactedSessions = 0;

  targetClasses.forEach(function (cls) {
    const cid = String(cls.ClassID || '').trim();
    const totalSessions = parseInt(cls.TotalSessions, 10) || 16;
    const clsSessionRows = sessionsByClass[cid] || [];
    const resolved = resolveClassSessions_(cls, clsSessionRows);
    if (!resolved.configured) return;

    const markedMap = markedSessionsByClass[cid] || {};
    const overlapping = [];
    const overlappingMarked = [];

    for (let s = 1; s <= totalSessions; s++) {
      const so = resolved.sessions[s];
      if (!so || so.isCancelled || !so.isoDate) continue;
      if (rangeMap[so.isoDate]) {
        if (markedMap[s]) {
          overlappingMarked.push(s);
        } else {
          overlapping.push(s);
        }
      }
    }

    if (overlappingMarked.length > 0) {
      skippedAlreadyMarked.push({
        ClassID: cid,
        ClassName: String(cls.ClassName || cid),
        markedSessionNos: overlappingMarked,
      });
    }
    if (overlapping.length === 0) return;

    const firstOverlapSno = overlapping[0];
    let hasMarkedAfterFirst = false;
    for (let s = firstOverlapSno + 1; s <= totalSessions; s++) {
      if (markedMap[s]) {
        hasMarkedAfterFirst = true;
        break;
      }
    }

    // Nếu chọn SHIFT nhưng có buổi sau đã điểm danh -> tự chuyển an toàn sang CANCEL_EXTEND cho lớp này để bảo toàn điểm danh đã chấm
    const effectiveMode = mode === 'SHIFT' && hasMarkedAfterFirst ? 'CANCEL_EXTEND' : mode;

    // Tập ngày nghỉ loại trừ (kỳ nghỉ mới + các kỳ nghỉ đang hiệu lực)
    const excludedDates = Object.assign({}, getActiveHolidayDateSet_(cid, allLocks), rangeMap);
    const oldEndIso = resolved.endIso || resolved.autoEndIso || '';
    let newEndIso = oldEndIso;
    let newTotalSessions = totalSessions;
    const shiftPlan = {};
    const cancelExtendDates = [];

    if (effectiveMode === 'SHIFT') {
      // Dời tất cả các buổi từ firstOverlapSno đến totalSessions (giữ nguyên các buổi đã CANCELLED trước đó)
      const snosToShift = [];
      for (let s = firstOverlapSno; s <= totalSessions; s++) {
        const so = resolved.sessions[s];
        if (so && !so.isCancelled) {
          snosToShift.push(s);
        }
      }
      // Tìm ngày bắt đầu sinh lịch mới: ngay sau ngày trước firstOverlapSno (hoặc sau endIso nếu firstOverlapSno trùng trong khoảng nghỉ)
      const prevSession = firstOverlapSno > 1 ? resolved.sessions[firstOverlapSno - 1] : null;
      let anchorBeforeIso = '';
      if (prevSession && prevSession.isoDate) {
        anchorBeforeIso = prevSession.isoDate;
      } else {
        // Ngày trước ngày đầu tiên của buổi firstOverlapSno
        const firstIso = resolved.sessions[firstOverlapSno].isoDate;
        const p = firstIso.split('-');
        const dt = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)));
        dt.setUTCDate(dt.getUTCDate() - 1);
        anchorBeforeIso =
          dt.getUTCFullYear() +
          '-' +
          ('0' + (dt.getUTCMonth() + 1)).slice(-2) +
          '-' +
          ('0' + dt.getUTCDate()).slice(-2);
      }

      const newDates = generateNextScheduledDates_(anchorBeforeIso, resolved.weekdays, snosToShift.length, 0, excludedDates);
      for (let i = 0; i < snosToShift.length; i++) {
        if (newDates[i]) {
          shiftPlan[snosToShift[i]] = newDates[i];
          if (newDates[i] > newEndIso) newEndIso = newDates[i];
        }
      }
    } else {
      // CANCEL_EXTEND: giữ các buổi trùng là CANCELLED, nối thêm đúng overlapping.length buổi cuối khóa
      const canAdd = Math.min(overlapping.length, Math.max(0, maxSessions - totalSessions));
      if (canAdd > 0 && oldEndIso) {
        const extraDates = generateNextScheduledDates_(oldEndIso, resolved.weekdays, canAdd, 0, excludedDates);
        extraDates.forEach(function (d) {
          cancelExtendDates.push(d);
          if (d > newEndIso) newEndIso = d;
        });
        newTotalSessions = totalSessions + cancelExtendDates.length;
      }
    }

    totalImpactedSessions += overlapping.length;
    affectedList.push({
      ClassID: cid,
      ClassName: String(cls.ClassName || cid),
      Room: String(cls.Room || ''),
      Schedule: String(cls.Schedule || ''),
      overlapCount: overlapping.length,
      overlapSessionNos: overlapping,
      overlapDates: overlapping.map(function (s) {
        return resolved.sessions[s].date;
      }),
      effectiveMode: effectiveMode,
      fallbackToCancelExtend: mode === 'SHIFT' && effectiveMode === 'CANCEL_EXTEND',
      oldTotalSessions: totalSessions,
      newTotalSessions: newTotalSessions,
      oldEndIso: oldEndIso,
      oldEndDisplay: formatIsoToVnDate_(oldEndIso) || '—',
      newEndIso: newEndIso,
      newEndDisplay: formatIsoToVnDate_(newEndIso) || '—',
      shiftPlan: shiftPlan,
      cancelExtendDates: cancelExtendDates,
      _cls: cls,
      _resolved: resolved,
      _existingRows: clsSessionRows,
    });
  });

  return {
    ok: true,
    startIso: startIso,
    endIso: endIso,
    dayCount: dayCount,
    scope: scope,
    selectedIds: selectedIds,
    mode: mode,
    totalImpactedClasses: affectedList.length,
    totalImpactedSessions: totalImpactedSessions,
    affectedList: affectedList,
    skippedAlreadyMarked: skippedAlreadyMarked,
  };
}

function apiGetHolidayLocks(token) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  const userMap = buildUserNameMap_(users);
  const rows = readTable_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS);

  const list = rows
    .map(function (r) {
      const startIso = normalizeSessionDateIso_(r.StartDate);
      const endIso = normalizeSessionDateIso_(r.EndDate) || startIso;
      return {
        LockID: String(r.LockID || ''),
        Title: String(r.Title || ''),
        StartDate: startIso,
        EndDate: endIso,
        DateRangeDisplay:
          startIso && endIso && startIso !== endIso
            ? formatIsoToVnDate_(startIso) + ' - ' + formatIsoToVnDate_(endIso)
            : formatIsoToVnDate_(startIso) || String(r.StartDate || ''),
        Scope: String(r.Scope || 'ALL').toUpperCase(),
        ClassIDs: parseAllowedClassIds_(r.ClassIDs),
        Mode: String(r.Mode || 'SHIFT').toUpperCase(),
        Status: String(r.Status || 'ACTIVE').toUpperCase(),
        AffectedSummary: String(r.AffectedSummary || ''),
        CreatedBy: String(r.CreatedBy || ''),
        CreatedByName: userMap[String(r.CreatedBy || '').trim()] || String(r.CreatedBy || ''),
        CreatedAt: String(r.CreatedAt || ''),
        RevokedByName: userMap[String(r.RevokedBy || '').trim()] || String(r.RevokedBy || ''),
        RevokedAt: String(r.RevokedAt || ''),
      };
    })
    .reverse();

  return { ok: true, data: list };
}

function apiPreviewHolidayLock(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const sim = simulateHolidayLockForClasses_(payload);
  if (!sim.ok) return sim;

  return {
    ok: true,
    data: {
      startIso: sim.startIso,
      endIso: sim.endIso,
      startDisplay: formatIsoToVnDate_(sim.startIso),
      endDisplay: formatIsoToVnDate_(sim.endIso),
      dayCount: sim.dayCount,
      scope: sim.scope,
      mode: sim.mode,
      totalImpactedClasses: sim.totalImpactedClasses,
      totalImpactedSessions: sim.totalImpactedSessions,
      skippedAlreadyMarked: sim.skippedAlreadyMarked,
      classes: sim.affectedList.map(function (item) {
        return {
          ClassID: item.ClassID,
          ClassName: item.ClassName,
          Room: item.Room,
          Schedule: item.Schedule,
          overlapCount: item.overlapCount,
          overlapSessionNos: item.overlapSessionNos,
          overlapDates: item.overlapDates,
          effectiveMode: item.effectiveMode,
          fallbackToCancelExtend: item.fallbackToCancelExtend,
          oldTotalSessions: item.oldTotalSessions,
          newTotalSessions: item.newTotalSessions,
          oldEndDisplay: item.oldEndDisplay,
          newEndDisplay: item.newEndDisplay,
        };
      }),
    },
  };
}

function apiApplyHolidayLock(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const title = String((payload && payload.title) || '').trim();
  if (!title) {
    return { ok: false, error: 'Vui lòng nhập Tên kỳ nghỉ / Lý do khóa ngày (VD: Nghỉ Tết Nguyên Đán, Nghỉ lễ 30/4...).' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sim = simulateHolidayLockForClasses_(payload);
    if (!sim.ok) return sim;

    const lockId = generateId_('HOL');
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const allSessionUpserts = [];
    const snapshot = [];

    sim.affectedList.forEach(function (item) {
      const cid = item.ClassID;
      const cls = item._cls;
      const resolved = item._resolved;
      const existingBySno = {};
      item._existingRows.forEach(function (r) {
        const n = parseInt(r.SessionNo, 10);
        if (!isNaN(n)) existingBySno[n] = r;
      });

      const autoSched = generateClassSessionSchedule_(cls.OpeningDate, cls.Schedule, item.newTotalSessions);
      const classSnap = {
        ClassID: cid,
        oldTotalSessions: item.oldTotalSessions,
        oldOpeningDate: String(cls.OpeningDate || ''),
        sessions: [],
      };

      if (item.effectiveMode === 'SHIFT') {
        Object.keys(item.shiftPlan).forEach(function (snoStr) {
          const sno = parseInt(snoStr, 10);
          const newIso = item.shiftPlan[sno];
          const prev = existingBySno[sno] || {};
          const effOld = resolved.sessions[sno] || {};
          classSnap.sessions.push({
            SessionNo: sno,
            SessionDate: String(prev.SessionDate || (effOld.date ? "'" + effOld.date : '')),
            CustomDateIso: String(prev.CustomDateIso || ''),
            CustomTimeSlot: String(prev.CustomTimeSlot || ''),
            OverrideNote: String(prev.OverrideNote || ''),
            SessionStatus: String(prev.SessionStatus || ''),
            CancelledBy: String(prev.CancelledBy || ''),
            CancelledAt: String(prev.CancelledAt || ''),
            HolidayLockID: String(prev.HolidayLockID || ''),
          });

          const dow = getIsoWeekday_(newIso);
          const autoItem = autoSched.sessions[sno] || {};
          const daySlot = (autoSched.dayTimes && autoSched.dayTimes[dow]) || {
            start: autoItem.startTime || '',
            end: autoItem.endTime || '',
          };
          const timeRange =
            daySlot.start && daySlot.end ? daySlot.start + '-' + daySlot.end : daySlot.start || daySlot.end || '';
          const durationHours = calcTimeRangeDurationHours_(daySlot.start, daySlot.end);
          const customDateIso = autoItem.isoDate && newIso === autoItem.isoDate ? '' : newIso;

          allSessionUpserts.push(
            buildSessionUpsertRecord_(
              cid,
              sno,
              effOld,
              prev,
              {
                SessionDate: "'" + formatIsoToShortDate_(newIso),
                TimeSlot: timeRange,
                DurationHours: durationHours,
                CustomDateIso: customDateIso,
                CustomTimeSlot: '',
                OverrideNote: title + ' (đẩy lịch)',
                SessionStatus: '',
                HolidayLockID: lockId,
              },
              auth.user.UserID,
              nowStr
            )
          );
        });
      } else {
        // CANCEL_EXTEND
        item.overlapSessionNos.forEach(function (sno) {
          const prev = existingBySno[sno] || {};
          const effOld = resolved.sessions[sno] || {};
          classSnap.sessions.push({
            SessionNo: sno,
            SessionDate: String(prev.SessionDate || (effOld.date ? "'" + effOld.date : '')),
            CustomDateIso: String(prev.CustomDateIso || ''),
            CustomTimeSlot: String(prev.CustomTimeSlot || ''),
            OverrideNote: String(prev.OverrideNote || ''),
            SessionStatus: String(prev.SessionStatus || ''),
            CancelledBy: String(prev.CancelledBy || ''),
            CancelledAt: String(prev.CancelledAt || ''),
            HolidayLockID: String(prev.HolidayLockID || ''),
          });

          allSessionUpserts.push(
            buildSessionUpsertRecord_(
              cid,
              sno,
              effOld,
              prev,
              {
                OverrideNote: title,
                AllowUnlock: '',
                SessionStatus: 'CANCELLED',
                CancelledBy: auth.user.UserID,
                CancelledAt: nowStr,
                HolidayLockID: lockId,
              },
              auth.user.UserID,
              nowStr
            )
          );
        });

        for (let i = 0; i < item.cancelExtendDates.length; i++) {
          const newSno = item.oldTotalSessions + 1 + i;
          const extraIso = item.cancelExtendDates[i];
          const extraDow = getIsoWeekday_(extraIso);
          const extraSlot = (autoSched.dayTimes && autoSched.dayTimes[extraDow]) || { start: '', end: '' };
          const extraTime =
            extraSlot.start && extraSlot.end
              ? extraSlot.start + '-' + extraSlot.end
              : extraSlot.start || extraSlot.end || '';
          const extraHours = calcTimeRangeDurationHours_(extraSlot.start, extraSlot.end);

          allSessionUpserts.push(
            buildSessionUpsertRecord_(
              cid,
              newSno,
              null,
              {},
              {
                SessionDate: "'" + formatIsoToShortDate_(extraIso),
                TimeSlot: extraTime,
                DurationHours: extraHours,
                CustomDateIso: extraIso,
                OverrideNote: 'Kéo dài bù: ' + title,
                HolidayLockID: lockId,
              },
              auth.user.UserID,
              nowStr
            )
          );
        }
      }

      if (item.newTotalSessions !== item.oldTotalSessions) {
        updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'TotalSessions', item.newTotalSessions);
      }
      const nextOpeningRange =
        resolved.autoStartIso && item.newEndIso
          ? formatIsoToVnDate_(resolved.autoStartIso) + ' - ' + formatIsoToVnDate_(item.newEndIso)
          : '';
      if (nextOpeningRange && nextOpeningRange !== String(cls.OpeningDate || '').trim()) {
        updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'OpeningDate', nextOpeningRange);
      }
      snapshot.push(classSnap);
    });

    if (allSessionUpserts.length > 0) {
      upsertRecordsBatch_(
        APP_CONFIG.SHEETS.CLASS_SESSIONS,
        function (r) {
          return String(r.SessionKey || '').trim();
        },
        allSessionUpserts
      );
    }

    const summaryText =
      sim.totalImpactedClasses > 0
        ? sim.totalImpactedClasses + ' lớp • ' + sim.totalImpactedSessions + ' buổi'
        : '0 buổi trùng (đã lưu ngày khóa cho lịch mới)';
    const snapshotJson = JSON.stringify(snapshot);

    appendRecord_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS, {
      LockID: lockId,
      Title: title,
      StartDate: sim.startIso,
      EndDate: sim.endIso,
      Scope: sim.scope,
      ClassIDs: sim.selectedIds.join(','),
      Mode: sim.mode,
      Status: 'ACTIVE',
      AffectedSummary: summaryText,
      SnapshotJson: snapshotJson.length < 45000 ? snapshotJson : '',
      CreatedBy: auth.user.UserID,
      CreatedAt: nowStr,
      RevokedBy: '',
      RevokedAt: '',
    });

    return {
      ok: true,
      data: {
        lockId: lockId,
        title: title,
        totalImpactedClasses: sim.totalImpactedClasses,
        totalImpactedSessions: sim.totalImpactedSessions,
        message:
          'Đã khóa ngày nghỉ "' +
          title +
          '" (' +
          formatIsoToVnDate_(sim.startIso) +
          (sim.endIso !== sim.startIso ? ' - ' + formatIsoToVnDate_(sim.endIso) : '') +
          '): tự động điều chỉnh ' +
          summaryText +
          '.',
      },
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Hủy / Mở khóa một kỳ nghỉ lễ đã tạo (khôi phục lịch các buổi chưa bị điểm danh từ SnapshotJson).
 */
function apiRevokeHolidayLock(token, lockId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const lid = String(lockId || '').trim();
  if (!lid) return { ok: false, error: 'Thiếu mã kỳ nghỉ cần hủy.' };

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const locks = readTable_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS, true);
    const target = locks.find(function (l) {
      return String(l.LockID || '').trim() === lid;
    });
    if (!target) return { ok: false, error: 'Không tìm thấy kỳ nghỉ cần mở khóa.' };
    if (String(target.Status || '').toUpperCase() !== 'ACTIVE') {
      return { ok: false, error: 'Kỳ nghỉ này đã được hủy trước đó.' };
    }

    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    let snapshot = [];
    try {
      if (target.SnapshotJson) snapshot = JSON.parse(String(target.SnapshotJson));
    } catch (_e) {
      snapshot = [];
    }

    const allClasses = readTable_(APP_CONFIG.SHEETS.CLASSES, true);
    const allSessions = readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS, true);
    const allAttendance = readTable_(APP_CONFIG.SHEETS.ATTENDANCE, true);
    const restoreUpserts = [];
    let restoredClasses = 0;

    if (Array.isArray(snapshot) && snapshot.length > 0) {
      snapshot.forEach(function (snap) {
        const cid = String(snap.ClassID || '').trim();
        const cls = allClasses.find(function (c) {
          return String(c.ClassID) === cid;
        });
        if (!cls) return;

        const existingBySno = {};
        allSessions.forEach(function (r) {
          if (String(r.ClassID) === cid) {
            const n = parseInt(r.SessionNo, 10);
            if (!isNaN(n)) existingBySno[n] = r;
          }
        });

        let maxMarked = 0;
        allAttendance.forEach(function (a) {
          if (String(a.ClassID) === cid && String(a.Status || '').trim()) {
            const n = parseInt(a.SessionNo, 10);
            if (!isNaN(n) && n > maxMarked) maxMarked = n;
          }
        });

        (snap.sessions || []).forEach(function (sOld) {
          const sno = parseInt(sOld.SessionNo, 10);
          const cur = existingBySno[sno] || {};
          // Chỉ khôi phục các buổi vẫn đang mang HolidayLockID này
          if (String(cur.HolidayLockID || '').trim() && String(cur.HolidayLockID || '').trim() !== lid) {
            return;
          }
          restoreUpserts.push(
            buildSessionUpsertRecord_(
              cid,
              sno,
              null,
              cur,
              {
                SessionDate: sOld.SessionDate || cur.SessionDate || '',
                CustomDateIso: sOld.CustomDateIso || '',
                CustomTimeSlot: sOld.CustomTimeSlot || '',
                OverrideNote: sOld.OverrideNote || '',
                SessionStatus: sOld.SessionStatus || '',
                CancelledBy: sOld.CancelledBy || '',
                CancelledAt: sOld.CancelledAt || '',
                HolidayLockID: sOld.HolidayLockID || '',
              },
              auth.user.UserID,
              nowStr
            )
          );
        });

        // Xóa các buổi nối thêm cuối khóa do chính kỳ nghỉ này sinh ra (nếu chưa có điểm danh)
        const oldTotal = parseInt(snap.oldTotalSessions, 10) || parseInt(cls.TotalSessions, 10) || 16;
        if (maxMarked <= oldTotal) {
          deleteRowsByPredicate_(APP_CONFIG.SHEETS.CLASS_SESSIONS, function (r) {
            return (
              String(r.ClassID) === cid &&
              parseInt(r.SessionNo, 10) > oldTotal &&
              String(r.HolidayLockID || '').trim() === lid
            );
          });
          if (parseInt(cls.TotalSessions, 10) !== oldTotal) {
            updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'TotalSessions', oldTotal);
          }
          if (snap.oldOpeningDate) {
            updateCellByRow_(APP_CONFIG.SHEETS.CLASSES, cls._rowIndex, 'OpeningDate', snap.oldOpeningDate);
          }
        }
        restoredClasses++;
      });

      if (restoreUpserts.length > 0) {
        upsertRecordsBatch_(
          APP_CONFIG.SHEETS.CLASS_SESSIONS,
          function (r) {
            return String(r.SessionKey || '').trim();
          },
          restoreUpserts
        );
      }
    }

    updateRowByIndex_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS, target._rowIndex, {
      Status: 'REVOKED',
      RevokedBy: auth.user.UserID,
      RevokedAt: nowStr,
    });

    return {
      ok: true,
      data: {
        lockId: lid,
        restoredClasses: restoredClasses,
        message: 'Đã mở khóa kỳ nghỉ "' + target.Title + '" và khôi phục lịch cho ' + restoredClasses + ' lớp.',
      },
    };
  } finally {
    lock.releaseLock();
  }
}
