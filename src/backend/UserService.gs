/**
 * Quản lý tài khoản người dùng (bảng USERS) — Chỉ dành cho vai trò ADMIN.
 */

function apiGetUsers(token) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const rows = readTable_(APP_CONFIG.SHEETS.USERS);
  const safeUsers = rows.map(function (u) {
    return {
      UserID: String(u.UserID || ''),
      Username: String(u.Username || ''),
      FullName: String(u.FullName || ''),
      Role: String(u.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase(),
      Status: String(u.Status || 'ACTIVE').toUpperCase(),
    };
  });

  return { ok: true, data: safeUsers };
}

function apiCreateUser(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  const username = String((payload && payload.Username) || '').trim();
  const password = String((payload && payload.Password) || '').trim();
  const fullName = String((payload && payload.FullName) || '').trim();
  const role = String((payload && payload.Role) || APP_CONFIG.ROLES.TEACHER).toUpperCase();
  const status = String((payload && payload.Status) || 'ACTIVE').toUpperCase();

  if (!username || /\s/.test(username)) {
    return { ok: false, error: 'Tên đăng nhập không được để trống và không chứa khoảng trắng.' };
  }
  if (!fullName) {
    return { ok: false, error: 'Vui lòng nhập họ và tên người dùng.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' };
  }
  if (role !== APP_CONFIG.ROLES.ADMIN && role !== APP_CONFIG.ROLES.TEACHER) {
    return { ok: false, error: 'Vai trò không hợp lệ (chỉ chấp nhận ADMIN hoặc TEACHER).' };
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const existing = readTable_(APP_CONFIG.SHEETS.USERS);
    const duplicated = existing.some(function (u) {
      return String(u.Username || '').trim().toLowerCase() === username.toLowerCase();
    });
    if (duplicated) {
      return { ok: false, error: 'Tên đăng nhập "' + username + '" đã tồn tại.' };
    }

    const record = {
      UserID: generateId_('USR'),
      Username: username,
      Password: hashPassword_(password),
      FullName: fullName,
      Role: role,
      Status: status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE',
    };

    appendRecord_(APP_CONFIG.SHEETS.USERS, record);

    return {
      ok: true,
      data: {
        UserID: record.UserID,
        Username: record.Username,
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
  const status = String((payload && payload.Status) || '').toUpperCase();

  if (!userId || !fullName) {
    return { ok: false, error: 'Thiếu mã tài khoản hoặc họ tên.' };
  }
  if (role !== APP_CONFIG.ROLES.ADMIN && role !== APP_CONFIG.ROLES.TEACHER) {
    return { ok: false, error: 'Vai trò không hợp lệ.' };
  }

  // Chống tự khóa hoặc tự hạ quyền tài khoản đang đăng nhập
  if (userId === String(auth.user.UserID)) {
    if (status === 'INACTIVE') {
      return { ok: false, error: 'Không thể tự khóa tài khoản quản trị đang đăng nhập.' };
    }
    if (role !== APP_CONFIG.ROLES.ADMIN) {
      return { ok: false, error: 'Không thể tự hạ quyền quản trị của chính bạn.' };
    }
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const rows = readTable_(APP_CONFIG.SHEETS.USERS);
    const target = rows.find(function (u) {
      return String(u.UserID) === userId;
    });
    if (!target) {
      return { ok: false, error: 'Không tìm thấy tài khoản cần cập nhật.' };
    }

    updateCellByRow_(APP_CONFIG.SHEETS.USERS, target._rowIndex, 'FullName', fullName);
    updateCellByRow_(APP_CONFIG.SHEETS.USERS, target._rowIndex, 'Role', role);
    updateCellByRow_(
      APP_CONFIG.SHEETS.USERS,
      target._rowIndex,
      'Status',
      status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE'
    );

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
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }

    const current = String(target.Status || 'ACTIVE').toUpperCase();
    const nextStatus = current === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    updateCellByRow_(APP_CONFIG.SHEETS.USERS, target._rowIndex, 'Status', nextStatus);

    return { ok: true, data: { UserID: targetId, Status: nextStatus } };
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
    return { ok: false, error: 'Thiếu mã tài khoản.' };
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
      return { ok: false, error: 'Không tìm thấy tài khoản.' };
    }

    updateCellByRow_(
      APP_CONFIG.SHEETS.USERS,
      target._rowIndex,
      'Password',
      hashPassword_(pass)
    );
    return { ok: true, data: { UserID: targetId } };
  } finally {
    lock.releaseLock();
  }
}
