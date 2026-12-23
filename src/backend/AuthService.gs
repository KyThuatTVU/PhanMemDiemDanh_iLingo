/**
 * Xử lý đăng nhập, quản lý phiên làm việc (Session Token), đổi mật khẩu và phân quyền.
 */

function sessionKey_(token) {
  return 'SESSION_' + String(token || '').trim();
}

function verifyPassword_(inputPassword, storedPassword) {
  const stored = String(storedPassword || '').trim();
  const input = String(inputPassword || '');
  if (!stored) return false;
  if (stored.indexOf('sha256:') === 0) {
    return hashPassword_(input) === stored;
  }
  // Hỗ trợ trường hợp quản trị viên nhập mật khẩu trực tiếp trong Google Sheets
  return stored === input;
}

function createSession_(userObj) {
  const token = Utilities.getUuid().replace(/-/g, '') + '_' + Date.now();
  const sessionData = {
    UserID: String(userObj.UserID),
    Username: String(userObj.Username),
    FullName: String(userObj.FullName || userObj.Username),
    Role: String(userObj.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase(),
    loginAt: Utilities.formatDate(
      new Date(),
      APP_CONFIG.TIMEZONE,
      'dd/MM/yyyy HH:mm'
    ),
  };

  CacheService.getScriptCache().put(
    sessionKey_(token),
    JSON.stringify(sessionData),
    APP_CONFIG.SESSION_TTL_SECONDS
  );
  return { token: token, user: sessionData };
}

function getSessionUser_(token) {
  if (!token) return null;
  const raw = CacheService.getScriptCache().get(sessionKey_(token));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

/**
 * Hàm bảo vệ API: yêu cầu token hợp lệ và (tuỳ chọn) đúng vai trò.
 */
function requireAuth_(token, allowedRoles) {
  const user = getSessionUser_(token);
  if (!user) {
    return { ok: false, code: 'UNAUTHORIZED', error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
  }
  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    if (allowedRoles.indexOf(user.Role) === -1) {
      return { ok: false, code: 'FORBIDDEN', error: 'Bạn không có quyền thực hiện thao tác này.' };
    }
  }
  return { ok: true, user: user };
}

/**
 * Đăng nhập hệ thống bằng tài khoản trong bảng USERS.
 */
function apiLogin(username, password) {
  try {
    const u = String(username || '').trim();
    const p = String(password || '');
    if (!u || !p) {
      return { ok: false, error: 'Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.' };
    }

    ensureUsersReady_();
    const users = readTable_(APP_CONFIG.SHEETS.USERS);
    const found = users.find(function (item) {
      return String(item.Username || '').trim().toLowerCase() === u.toLowerCase();
    });

    if (!found || !verifyPassword_(p, found.Password)) {
      return { ok: false, error: 'Tên đăng nhập hoặc mật khẩu không đúng.' };
    }

    const status = String(found.Status || 'ACTIVE').trim().toUpperCase();
    if (status !== 'ACTIVE') {
      return { ok: false, error: 'Tài khoản này đang bị tạm khóa. Vui lòng liên hệ quản trị viên.' };
    }

    const session = createSession_(found);
    return {
      ok: true,
      data: session,
    };
  } catch (err) {
    return {
      ok: false,
      error: 'Không thể kết nối cơ sở dữ liệu. Vui lòng thử lại sau. (' + err.message + ')',
    };
  }
}

/**
 * Kiểm tra phiên đăng nhập đang lưu khi người dùng tải lại trang (F5).
 */
function apiVerifySession(token) {
  const user = getSessionUser_(token);
  if (!user) {
    return { ok: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' };
  }
  return { ok: true, data: { user: user } };
}

/**
 * Đăng xuất và hủy phiên làm việc trên máy chủ.
 */
function apiLogout(token) {
  if (token) {
    CacheService.getScriptCache().remove(sessionKey_(token));
  }
  return { ok: true };
}

/**
 * Đổi mật khẩu của người dùng đang đăng nhập.
 */
function apiChangePassword(token, oldPassword, newPassword) {
  const auth = requireAuth_(token);
  if (!auth.ok) return auth;

  const oldP = String(oldPassword || '');
  const newP = String(newPassword || '').trim();
  if (!oldP || !newP) {
    return { ok: false, error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' };
  }
  if (newP.length < 6) {
    return { ok: false, error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' };
  }

  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  const found = users.find(function (item) {
    return String(item.UserID) === String(auth.user.UserID);
  });

  if (!found || !verifyPassword_(oldP, found.Password)) {
    return { ok: false, error: 'Mật khẩu hiện tại không chính xác.' };
  }

  updateCellByRow_(
    APP_CONFIG.SHEETS.USERS,
    found._rowIndex,
    'Password',
    hashPassword_(newP)
  );
  return { ok: true, data: { message: 'Đổi mật khẩu thành công!' } };
}
