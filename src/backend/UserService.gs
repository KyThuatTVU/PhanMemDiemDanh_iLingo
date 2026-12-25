/**
 * Quản lý nhân viên & tài khoản (bảng USERS) — Chỉ dành cho vai trò ADMIN.
 * Hỗ trợ hồ sơ nhân sự đầy đủ, thống kê lớp phụ trách & số buổi dạy, đặt lại mật khẩu và khóa/xóa an toàn.
 */

function normalizeUserStatus_(status) {
  const s = String(status || 'ACTIVE').trim().toUpperCase();
  if (s === 'ON_LEAVE' || s === 'INACTIVE') return s;
  return 'ACTIVE';
}

function formatPhoneText_(raw) {
  let p = String(raw || '').trim();
  if (/^[1-9]\d{8}$/.test(p)) p = '0' + p;
  return p;
}

function apiGetUsers(token, monthFilter) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const targetMonth = String(monthFilter || '').trim(); // yyyy-MM (nếu để trống thì tính toàn bộ)
  const rows = readTable_(APP_CONFIG.SHEETS.USERS);
  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const attendance = readTable_(APP_CONFIG.SHEETS.ATTENDANCE);

  // Thống kê lớp đang phụ trách theo từng TeacherID
  const classByTeacher = {};
  const classOwner = {};
  classes.forEach(function (c) {
    const tid = String(c.TeacherID || '').trim();
    const cid = String(c.ClassID || '').trim();
    if (!tid) return;
    classOwner[cid] = tid;
    if (String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE') {
      if (!classByTeacher[tid]) classByTeacher[tid] = [];
      classByTeacher[tid].push(String(c.ClassName || cid));
    }
  });

  // Thống kê số buổi đã điểm danh (lọc theo tháng yyyy-MM nếu có chọn)
  const taughtSets = {};
  attendance.forEach(function (a) {
    const status = String(a.Status || '').trim();
    if (!status) return;
    if (targetMonth && String(a.Date || '').indexOf(targetMonth) !== 0) return;
    const cid = String(a.ClassID || '').trim();
    const tid = classOwner[cid];
    if (!tid) return;
    const sno = String(a.SessionNo || a.Date || '').trim();
    if (!sno) return;
    if (!taughtSets[tid]) taughtSets[tid] = {};
    taughtSets[tid][cid + '::' + sno] = true;
  });

  const safeUsers = rows.map(function (u) {
    const uid = String(u.UserID || '');
    const assigned = classByTeacher[uid] || [];
    const taughtCount = taughtSets[uid] ? Object.keys(taughtSets[uid]).length : 0;
    let email = String(u.Email || '').trim();
    if (!email && String(u.Username || '').indexOf('@') !== -1) {
      email = String(u.Username || '').trim();
    }
    return {
      UserID: uid,
      Username: String(u.Username || ''),
      FullName: String(u.FullName || ''),
      Role: String(u.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase(),
      Status: normalizeUserStatus_(u.Status),
      Email: email,
      Phone: formatPhoneText_(u.Phone),
      Position: String(u.Position || '').trim(),
      Department: String(u.Department || '').trim(),
      JoinDate: String(u.JoinDate || '').trim(),
      Note: String(u.Note || '').trim(),
      AssignedClasses: assigned,
      ClassCount: assigned.length,
      SessionsTaught: taughtCount,
    };
  });

  return {
    ok: true,
    data: safeUsers,
    resetRequests: getPendingResetRequests_(),
  };
}

function generateStaffUsernameFromName_(fullName, existingUsers) {
  const cleaned = String(fullName || '')
    .trim()
    .replace(/^(cô|thầy|thay|co|ms\.?|mrs\.?|mr\.?|anh|chị|chi|em)\s+/i, '');
  const ascii = cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
  const words = ascii
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) return '';
  let base;
  if (words.length === 1) {
    base = words[0];
  } else {
    const firstName = words[words.length - 1];
    const initials = words
      .slice(0, -1)
      .map(function (w) {
        return w.charAt(0);
      })
      .join('');
    base = firstName + '.' + initials;
  }

  const taken = {};
  (existingUsers || []).forEach(function (u) {
    const un = String(u.Username || '').trim().toLowerCase();
    if (un) taken[un] = true;
  });

  if (!taken[base]) return base;
  let seq = 2;
  while (taken[base + seq]) seq++;
  return base + seq;
}

function apiCreateUser(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  let username = String((payload && payload.Username) || '').trim();
  const password = String((payload && payload.Password) || '').trim();
  const fullName = String((payload && payload.FullName) || '').trim();
  const role = String((payload && payload.Role) || APP_CONFIG.ROLES.TEACHER).toUpperCase();
  const status = normalizeUserStatus_(payload && payload.Status);
  let email = String((payload && payload.Email) || '').trim();
  const phone = formatPhoneText_(payload && payload.Phone);
  const position = String((payload && payload.Position) || '').trim();
  const department = String((payload && payload.Department) || '').trim();
  const joinDate = String((payload && payload.JoinDate) || '').trim();
  const note = String((payload && payload.Note) || '').trim();

  if (!fullName) {
    return { ok: false, error: 'Vui lòng nhập họ và tên nhân viên.' };
  }
  if (username && /\s/.test(username)) {
    return { ok: false, error: 'Tên đăng nhập không được chứa khoảng trắng.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Địa chỉ email không đúng định dạng.' };
  }
  if (role !== APP_CONFIG.ROLES.ADMIN && role !== APP_CONFIG.ROLES.TEACHER) {
    return { ok: false, error: 'Vai trò không hợp lệ.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.USERS);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.USERS);

    const existing = readTable_(APP_CONFIG.SHEETS.USERS, true);
    if (!username) {
      username = generateStaffUsernameFromName_(fullName, existing);
    }
    if (!username) {
      return { ok: false, error: 'Không tạo được tên đăng nhập tự động. Vui lòng nhập tên đăng nhập.' };
    }
    if (!email) {
      email = username.indexOf('@') !== -1 ? username : username + '@ilingo.edu.vn';
    }

    const duplicatedUser = existing.some(function (u) {
      return String(u.Username || '').trim().toLowerCase() === username.toLowerCase();
    });
    if (duplicatedUser) {
      return { ok: false, error: 'Tên đăng nhập "' + username + '" đã tồn tại.' };
    }

    if (email) {
      const duplicatedEmail = existing.some(function (u) {
        return String(u.Email || '').trim().toLowerCase() === email.toLowerCase();
      });
      if (duplicatedEmail) {
        return { ok: false, error: 'Email "' + email + '" đã được dùng cho nhân viên khác.' };
      }
    }

    const record = {
      UserID: generateId_('USR'),
      Username: username,
      Password: hashPassword_(password),
      FullName: fullName,
      Role: role,
      Status: status,
      Email: email,
      Phone: phone,
      Position: position || (role === APP_CONFIG.ROLES.ADMIN ? 'Quản lý trung tâm' : 'Giáo viên Việt Nam'),
      Department: department || (role === APP_CONFIG.ROLES.ADMIN ? 'Ban quản lý' : 'Giảng dạy'),
      JoinDate: joinDate,
      Note: note,
    };

    appendRecord_(APP_CONFIG.SHEETS.USERS, record);

    return {
      ok: true,
      data: {
        UserID: record.UserID,
        Username: record.Username,
        Email: record.Email,
        FullName: record.FullName,
        Role: record.Role,
        Status: record.Status,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function apiUpdateUser(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const userId = String((payload && payload.UserID) || '').trim();
  const fullName = String((payload && payload.FullName) || '').trim();
  const role = String((payload && payload.Role) || '').toUpperCase();
  const status = normalizeUserStatus_(payload && payload.Status);
  const email = String((payload && payload.Email) || '').trim();
  const phone = formatPhoneText_(payload && payload.Phone);
  const position = String((payload && payload.Position) || '').trim();
  const department = String((payload && payload.Department) || '').trim();
  const joinDate = String((payload && payload.JoinDate) || '').trim();
  const note = String((payload && payload.Note) || '').trim();

  if (!userId || !fullName) {
    return { ok: false, error: 'Thiếu mã nhân viên hoặc họ tên.' };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Địa chỉ email không đúng định dạng.' };
  }
  if (role !== APP_CONFIG.ROLES.ADMIN && role !== APP_CONFIG.ROLES.TEACHER) {
    return { ok: false, error: 'Vai trò không hợp lệ.' };
  }

  // Chống tự khóa hoặc tự hạ quyền tài khoản đang đăng nhập
  if (userId === String(auth.user.UserID)) {
    if (status !== 'ACTIVE') {
      return { ok: false, error: 'Không thể tự khóa hoặc đổi sang tạm nghỉ cho tài khoản đang đăng nhập.' };
    }
    if (role !== APP_CONFIG.ROLES.ADMIN) {
      return { ok: false, error: 'Không thể tự hạ quyền quản trị của chính bạn.' };
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet_(APP_CONFIG.SHEETS.USERS);
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.USERS);

    const rows = readTable_(APP_CONFIG.SHEETS.USERS);
    const target = rows.find(function (u) {
      return String(u.UserID) === userId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy nhân viên cần cập nhật.' };
    }

    if (email) {
      const dupEmail = rows.some(function (u) {
        return (
          String(u.UserID) !== userId &&
          String(u.Email || '').trim().toLowerCase() === email.toLowerCase()
        );
      });
      if (dupEmail) {
        return { ok: false, error: 'Email "' + email + '" đã được dùng cho nhân viên khác.' };
      }
    }

    const updates = {
      FullName: fullName,
      Role: role,
      Status: status,
      Email: email,
      Phone: phone,
      Position: position,
      Department: department,
      JoinDate: joinDate,
      Note: note,
    };

    updateRowByIndex_(APP_CONFIG.SHEETS.USERS, target._rowIndex, updates);

    return { ok: true, data: { UserID: userId } };
  } finally {
    lock.releaseLock();
  }
}

function apiToggleUserStatus(token, userId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const targetId = String(userId || '').trim();
  if (targetId === String(auth.user.UserID)) {
    return { ok: false, error: 'Không thể tự khóa tài khoản đang đăng nhập.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.USERS);
    const target = rows.find(function (u) {
      return String(u.UserID) === targetId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy nhân viên.' };
    }

    const current = normalizeUserStatus_(target.Status);
    const nextStatus = current === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    updateCellByRow_(APP_CONFIG.SHEETS.USERS, target._rowIndex, 'Status', nextStatus);

    const activeClasses = readTable_(APP_CONFIG.SHEETS.CLASSES).filter(function (c) {
      return (
        String(c.TeacherID) === targetId &&
        String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
      );
    }).length;

    return {
      ok: true,
      data: {
        UserID: targetId,
        Status: nextStatus,
        activeClasses: activeClasses,
      },
    };
  } finally {
    lock.releaseLock();
  }
}

function apiDeleteUser(token, userId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const targetId = String(userId || '').trim();
  if (!targetId) {
    return { ok: false, error: 'Thiếu mã nhân viên.' };
  }
  if (targetId === String(auth.user.UserID)) {
    return { ok: false, error: 'Không thể tự xóa tài khoản đang đăng nhập.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const activeClasses = readTable_(APP_CONFIG.SHEETS.CLASSES).filter(function (c) {
      return (
        String(c.TeacherID) === targetId &&
        String(c.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
      );
    });
    if (activeClasses.length > 0) {
      const names = activeClasses.map(function (c) {
        return c.ClassName;
      }).join(', ');
      return {
        ok: false,
        error: 'Nhân viên đang phụ trách ' + activeClasses.length + ' lớp (' + names + '). Vui lòng chuyển giáo viên phụ trách trước khi xóa.',
      };
    }

    const rows = readTable_(APP_CONFIG.SHEETS.USERS);
    const target = rows.find(function (u) {
      return String(u.UserID) === targetId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy nhân viên cần xóa.' };
    }

    deleteRowByIndex_(APP_CONFIG.SHEETS.USERS, target._rowIndex);
    return { ok: true, data: { UserID: targetId } };
  } finally {
    lock.releaseLock();
  }
}

function apiResetUserPassword(token, userId, newPassword) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const targetId = String(userId || '').trim();
  const pass = String(newPassword || '').trim();
  if (!targetId) {
    return { ok: false, error: 'Thiếu mã nhân viên.' };
  }
  if (pass.length < 6) {
    return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.USERS);
    const target = rows.find(function (u) {
      return String(u.UserID) === targetId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy nhân viên.' };
    }

    updateCellByRow_(
      APP_CONFIG.SHEETS.USERS,
      target._rowIndex,
      'Password',
      hashPassword_(pass)
    );

    // Tự động đánh dấu đã xử lý mọi yêu cầu cấp lại mật khẩu đang chờ của nhân viên này
    resolvePendingResetRequestsForUser_(targetId, auth.user.FullName || auth.user.Username);

    return { ok: true, data: { UserID: targetId } };
  } finally {
    lock.releaseLock();
  }
}

function getPendingResetRequests_() {
  const rows = readTable_(APP_CONFIG.SHEETS.RESET_REQUESTS);
  return rows
    .filter(function (r) {
      return String(r.Status || '').trim().toUpperCase() === 'PENDING';
    })
    .map(function (r) {
      return {
        RequestID: String(r.RequestID || ''),
        UserID: String(r.UserID || ''),
        Username: String(r.Username || ''),
        FullName: String(r.FullName || ''),
        ContactNote: String(r.ContactNote || ''),
        RequestedAt: String(r.RequestedAt || ''),
      };
    })
    .reverse();
}

function resolvePendingResetRequestsForUser_(userId, resolverName) {
  const rows = readTable_(APP_CONFIG.SHEETS.RESET_REQUESTS);
  const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
  rows.forEach(function (r) {
    if (
      String(r.UserID) === String(userId) &&
      String(r.Status || '').trim().toUpperCase() === 'PENDING'
    ) {
      updateCellByRow_(APP_CONFIG.SHEETS.RESET_REQUESTS, r._rowIndex, 'Status', 'RESOLVED');
      updateCellByRow_(APP_CONFIG.SHEETS.RESET_REQUESTS, r._rowIndex, 'ResolvedBy', resolverName);
      updateCellByRow_(APP_CONFIG.SHEETS.RESET_REQUESTS, r._rowIndex, 'ResolvedAt', nowStr);
    }
  });
}

function apiGetResetRequests(token) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;
  return { ok: true, data: getPendingResetRequests_() };
}

function apiDismissResetRequest(token, requestId) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const rid = String(requestId || '').trim();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.RESET_REQUESTS);
    const target = rows.find(function (r) {
      return String(r.RequestID) === rid;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy yêu cầu.' };
    }
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'dd/MM/yyyy HH:mm');
    updateCellByRow_(APP_CONFIG.SHEETS.RESET_REQUESTS, target._rowIndex, 'Status', 'DISMISSED');
    updateCellByRow_(
      APP_CONFIG.SHEETS.RESET_REQUESTS,
      target._rowIndex,
      'ResolvedBy',
      auth.user.FullName || auth.user.Username
    );
    updateCellByRow_(APP_CONFIG.SHEETS.RESET_REQUESTS, target._rowIndex, 'ResolvedAt', nowStr);
    return { ok: true, data: { RequestID: rid } };
  } finally {
    lock.releaseLock();
  }
}
