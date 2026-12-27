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

/**
 * Kiểm tra xem tài khoản có phải Quản trị viên chính (tài khoản mail chính ilingotracu@gmail.com / USR_ADMIN) hay không.
 * Các tài khoản ADMIN khác do mail chính tạo ra có toàn quyền quản trị NHƯNG không được xóa lớp học
 * và không được can thiệp vào tài khoản Quản trị viên chính.
 */
function isPrimaryAdmin_(userObj) {
  if (!userObj) return false;
  if (String(userObj.Role || '').trim().toUpperCase() !== APP_CONFIG.ROLES.ADMIN) return false;
  const uid = String(userObj.UserID || '').trim().toUpperCase();
  const uname = String(userObj.Username || '').trim().toLowerCase();
  const email = String(userObj.Email || '').trim().toLowerCase();
  const primaryId = String(APP_CONFIG.PRIMARY_ADMIN_ID || 'USR_ADMIN').trim().toUpperCase();
  const primaryEmail = String(APP_CONFIG.PRIMARY_ADMIN_EMAIL || 'ilingotracu@gmail.com').trim().toLowerCase();
  return uid === primaryId || uname === primaryEmail || (!!email && email === primaryEmail);
}

/**
 * Lấy danh sách mã lớp đang mở (ACTIVE) mà giáo viên được phân quyền (qua AllowedClasses hoặc TeacherID của lớp).
 */
function getTeacherActiveClassIds_(userObj) {
  if (!userObj) return [];
  const role = String(userObj.Role || '').trim().toUpperCase();
  if (role === APP_CONFIG.ROLES.ADMIN) return ['*'];
  const classes = readTable_(APP_CONFIG.SHEETS.CLASSES);
  const result = [];
  classes.forEach(function (c) {
    if (String(c.Status || 'ACTIVE').trim().toUpperCase() !== 'ACTIVE') return;
    if (isClassOwnedByUser_(c, userObj)) {
      const cid = String(c.ClassID || '').trim();
      if (cid) result.push(cid);
    }
  });
  return result;
}

function createSession_(userObj) {
  const token = Utilities.getUuid().replace(/-/g, '') + '_' + Date.now();
  const sessionData = {
    UserID: String(userObj.UserID),
    Username: String(userObj.Username),
    Email: String(userObj.Email || '').trim(),
    FullName: String(userObj.FullName || userObj.Username),
    Role: String(userObj.Role || APP_CONFIG.ROLES.TEACHER).toUpperCase(),
    IsPrimaryAdmin: isPrimaryAdmin_(userObj),
    AllowedClasses: parseAllowedClassIds_(userObj.AllowedClasses),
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
 * Hàm bảo vệ API: yêu cầu token hợp lệ, kiểm tra trạng thái tài khoản/quyền mới nhất trong USERS và (tuỳ chọn) đúng vai trò.
 */
function requireAuth_(token, allowedRoles) {
  const user = getSessionUser_(token);
  if (!user) {
    return { ok: false, code: 'UNAUTHORIZED', error: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.' };
  }

  // Đồng bộ trực tiếp trạng thái & vai trò từ bảng USERS (đọc từ cache RAM/CacheService rất nhanh)
  // để khi Quản lý khóa tài khoản hoặc đổi quyền thì có hiệu lực ngay lập tức.
  try {
    const users = readTable_(APP_CONFIG.SHEETS.USERS);
    const live = users.find(function (u) {
      return String(u.UserID || '').trim() === String(user.UserID || '').trim();
    });
    if (!live || String(live.Status || 'ACTIVE').trim().toUpperCase() !== 'ACTIVE') {
      CacheService.getScriptCache().remove(sessionKey_(token));
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Tài khoản của bạn đã tạm nghỉ hoặc bị khóa. Vui lòng liên hệ quản lý trung tâm.',
      };
    }
    const liveRole = String(live.Role || APP_CONFIG.ROLES.TEACHER).trim().toUpperCase();
    if (liveRole !== APP_CONFIG.ROLES.ADMIN && getTeacherActiveClassIds_(live).length === 0) {
      CacheService.getScriptCache().remove(sessionKey_(token));
      return {
        ok: false,
        code: 'UNAUTHORIZED',
        error: 'Tài khoản giáo viên của bạn chưa được phân quyền lớp học đang mở nào. Vui lòng liên hệ Quản lý trung tâm để được phân lớp dạy.',
      };
    }
    const liveName = String(live.FullName || live.Username || user.FullName);
    const liveEmail = String(live.Email || '').trim();
    const liveIsPrimary = isPrimaryAdmin_(live);
    const liveAllowed = parseAllowedClassIds_(live.AllowedClasses);
    const prevAllowed = parseAllowedClassIds_(user.AllowedClasses);
    if (
      liveRole !== user.Role ||
      liveName !== user.FullName ||
      liveEmail !== String(user.Email || '') ||
      liveIsPrimary !== user.IsPrimaryAdmin ||
      liveAllowed.join(',') !== prevAllowed.join(',')
    ) {
      user.Role = liveRole;
      user.FullName = liveName;
      user.Email = liveEmail;
      user.IsPrimaryAdmin = liveIsPrimary;
      user.AllowedClasses = liveAllowed;
      CacheService.getScriptCache().put(
        sessionKey_(token),
        JSON.stringify(user),
        APP_CONFIG.SESSION_TTL_SECONDS
      );
    }
  } catch (_e) {}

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
    const found = findUserByIdentifier_(u);

    if (!found || !verifyPassword_(p, found.Password)) {
      return { ok: false, error: 'Tên đăng nhập hoặc mật khẩu không đúng.' };
    }

    const status = String(found.Status || 'ACTIVE').trim().toUpperCase();
    if (status !== 'ACTIVE') {
      return { ok: false, error: 'Tài khoản này đang tạm nghỉ hoặc bị khóa. Vui lòng liên hệ quản lý trung tâm.' };
    }

    const foundRole = String(found.Role || APP_CONFIG.ROLES.TEACHER).trim().toUpperCase();
    if (foundRole !== APP_CONFIG.ROLES.ADMIN && getTeacherActiveClassIds_(found).length === 0) {
      return {
        ok: false,
        error: 'Tài khoản của bạn chưa được Quản trị viên phân quyền lớp học đang mở nào. Vui lòng liên hệ Quản lý trung tâm để phân lớp dạy trước khi đăng nhập.',
      };
    }

    const session = createSession_(found);
    let workspace = null;
    try {
      workspace = buildWorkspaceData_(session.user);
    } catch (_e) {}

    return {
      ok: true,
      data: {
        token: session.token,
        user: session.user,
        workspace: workspace,
      },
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

function findUserByIdentifier_(identifier) {
  const id = String(identifier || '').trim().toLowerCase();
  if (!id) return null;
  const users = readTable_(APP_CONFIG.SHEETS.USERS);
  return (
    users.find(function (u) {
      const uname = String(u.Username || '').trim().toLowerCase();
      const email = String(u.Email || '').trim().toLowerCase();
      return uname === id || (email && email === id);
    }) || null
  );
}

/**
 * Gửi yêu cầu cấp lại mật khẩu tới Quản lý trung tâm:
 * - Lưu thông báo vào bảng RESET_REQUESTS để Quản lý thấy ngay trong phần mềm (kèm nút Đặt lại MK).
 * - Đồng thời gửi email thông báo tới email của các Quản lý đang hoạt động (nếu đã cấp quyền gửi thư).
 */
function apiSubmitPasswordResetRequest(identifier, contactNote) {
  try {
    const id = String(identifier || '').trim();
    const note = String(contactNote || '').trim();
    if (!id) {
      return { ok: false, error: 'Vui lòng nhập tên đăng nhập hoặc họ tên của bạn.' };
    }

    ensureUsersReady_();
    const users = readTable_(APP_CONFIG.SHEETS.USERS);
    const idLower = id.toLowerCase();

    const matched = users.find(function (u) {
      const uname = String(u.Username || '').trim().toLowerCase();
      const email = String(u.Email || '').trim().toLowerCase();
      const fname = String(u.FullName || '').trim().toLowerCase();
      return uname === idLower || (email && email === idLower) || fname === idLower;
    });

    if (!matched) {
      return {
        ok: false,
        error: 'Không tìm thấy tài khoản phù hợp. Vui lòng kiểm tra lại tên đăng nhập hoặc báo trực tiếp quản lý trung tâm.',
      };
    }

    const status = String(matched.Status || 'ACTIVE').trim().toUpperCase();
    if (status !== 'ACTIVE') {
      return {
        ok: false,
        error: 'Tài khoản này hiện đang tạm nghỉ hoặc bị khóa. Vui lòng liên hệ trực tiếp quản lý trung tâm.',
      };
    }

    const cache = CacheService.getScriptCache();
    const cdKey = 'RESET_REQ_CD_' + String(matched.UserID);
    if (cache.get(cdKey)) {
      return {
        ok: false,
        error: 'Yêu cầu của bạn vừa được gửi rồi. Vui lòng chờ quản lý trung tâm xử lý nhé.',
      };
    }

    const nowStr = Utilities.formatDate(
      new Date(),
      APP_CONFIG.TIMEZONE,
      'dd/MM/yyyy HH:mm'
    );

    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      const sheet = getSheet_(APP_CONFIG.SHEETS.RESET_REQUESTS);
      ensureHeaderRow_(sheet, APP_CONFIG.HEADERS.RESET_REQUESTS);

      appendRecord_(APP_CONFIG.SHEETS.RESET_REQUESTS, {
        RequestID: generateId_('REQ'),
        UserID: String(matched.UserID),
        Username: String(matched.Username),
        FullName: String(matched.FullName || matched.Username),
        ContactNote: note,
        Status: 'PENDING',
        RequestedAt: nowStr,
        ResolvedBy: '',
        ResolvedAt: '',
      });
    } finally {
      lock.releaseLock();
    }

    cache.put(cdKey, '1', 60);

    // Tự động gửi email thông báo tới Quản lý trung tâm (nếu đã cấp quyền gửi thư, không chặn luồng chính nếu chưa cấp)
    let emailSent = false;
    try {
      const adminEmails = [];
      users.forEach(function (u) {
        if (
          String(u.Role || '').toUpperCase() === APP_CONFIG.ROLES.ADMIN &&
          String(u.Status || 'ACTIVE').toUpperCase() === 'ACTIVE'
        ) {
          let em = String(u.Email || '').trim();
          if (!em && String(u.Username || '').indexOf('@') !== -1) {
            em = String(u.Username || '').trim();
          }
          if (em && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em) && adminEmails.indexOf(em) === -1) {
            adminEmails.push(em);
          }
        }
      });

      if (adminEmails.length > 0) {
        const subject = '[Trung tâm Ngoại ngữ iLINGO] Yêu cầu cấp lại mật khẩu - ' + (matched.FullName || matched.Username);
        const htmlBody =
          '<div style="font-family: Arial, sans-serif; max-width: 520px; color: #172d27;">' +
          '<h3 style="color: #0b4239; margin-bottom: 4px;">Trung tâm Ngoại ngữ iLINGO</h3>' +
          '<div style="font-size: 12px; font-style: italic; color: #d97706; margin-bottom: 12px;">For A Better Future</div>' +
          '<p>Nhân viên <strong>' + (matched.FullName || matched.Username) + '</strong> (tài khoản: <code>' + matched.Username + '</code>) vừa gửi yêu cầu cấp lại mật khẩu lúc <strong>' + nowStr + '</strong>.</p>' +
          (note ? '<p><strong>Lời nhắn / SĐT liên hệ:</strong> ' + note + '</p>' : '') +
          '<p style="font-size: 13px; color: #5b6e68;">Vui lòng mở phần mềm Điểm danh Trung tâm Ngoại ngữ iLINGO → mục <strong>Nhân viên &amp; Tài khoản</strong> để đặt lại mật khẩu và gửi lại cho nhân viên.</p>' +
          '</div>';

        MailApp.sendEmail({
          to: adminEmails.join(','),
          subject: subject,
          htmlBody: htmlBody,
        });
        emailSent = true;
      }
    } catch (_mailErr) {
      // Vẫn giữ thông báo trong phần mềm hoạt động bình thường dù chưa cấp quyền MailApp
    }

    return {
      ok: true,
      data: {
        fullName: String(matched.FullName || matched.Username),
        emailSent: emailSent,
        requestedAt: nowStr,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: 'Không gửi được yêu cầu (' + err.message + '). Vui lòng nhắn trực tiếp quản lý trung tâm.',
    };
  }
}

/**
 * Chạy hàm này 1 lần trong Google Apps Script Editor để bật gửi email thông báo tới Quản lý (không bắt buộc vì trong phần mềm vẫn có thông báo sẵn).
 */
function authorizeMailPermission() {
  return { ok: true, remainingDailyQuota: MailApp.getRemainingDailyQuota() };
}
