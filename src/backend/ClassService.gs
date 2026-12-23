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
      StudentCount: countMap[String(c.ClassID)] || 0,
    };
  });

  if (auth.user.Role === APP_CONFIG.ROLES.TEACHER) {
    enriched = enriched.filter(function (c) {
      return String(c.TeacherID) === String(auth.user.UserID);
    });
  }

  return { ok: true, data: enriched };
}

function apiCreateClass(token, payload) {
  const auth = requireAuth_(token, [APP_CONFIG.ROLES.ADMIN]);
  if (!auth.ok) return auth;

  if (!payload || !payload.ClassName) {
    return { ok: false, error: 'Tên lớp học không được để trống.' };
  }

  const record = {
    ClassID: payload.ClassID || generateId_('CLS'),
    ClassName: String(payload.ClassName).trim(),
    TeacherID: String(payload.TeacherID || '').trim(),
    Schedule: String(payload.Schedule || '').trim(),
    Room: String(payload.Room || '').trim(),
    Status: payload.Status || 'ACTIVE',
  };

  appendRecord_(APP_CONFIG.SHEETS.CLASSES, record);
  return { ok: true, data: record };
}
