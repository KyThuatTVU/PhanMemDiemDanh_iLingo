/**
 * Cấu hình chung cho ứng dụng iLingGO Trà Cú.
 */
const APP_CONFIG = {
  APP_NAME: 'Trung tâm Ngoại ngữ iLINGO',
  APP_SUBTITLE: 'For A Better Future',
  APP_SLOGAN: 'For A Better Future',
  TIMEZONE: 'Asia/Ho_Chi_Minh',
  SPREADSHEET_ID: '1xTtoyYD9wqEuYNFvdksEGCBBlHNWhd6N0obgENmJ4xc',
  SESSION_TTL_SECONDS: 21600, // 6 giờ (tối đa của CacheService)
  MAX_CLASS_SESSIONS: 100,
  SHEETS: {
    USERS: 'USERS',
    STUDENTS: 'STUDENTS',
    CLASSES: 'CLASSES',
    ATTENDANCE: 'ATTENDANCE',
    CLASS_SESSIONS: 'CLASS_SESSIONS',
    STUDENT_COURSE_NOTES: 'STUDENT_COURSE_NOTES',
    RESET_REQUESTS: 'RESET_REQUESTS',
    HOLIDAY_LOCKS: 'HOLIDAY_LOCKS',
  },
  HEADERS: {
    USERS: [
      'UserID',
      'Username',
      'Password',
      'FullName',
      'Role',
      'Status',
      'Email',
      'Phone',
      'Position',
      'Department',
      'JoinDate',
      'Note',
      'AllowedClasses',
    ],
    CLASSES: [
      'ClassID',
      'ClassName',
      'TeacherID',
      'Schedule',
      'Room',
      'Status',
      'Course',
      'OpeningDate',
      'CourseBook',
      'TotalSessions',
      'SessionsPerWeek',
      'PreparedBy',
      'DirectorName',
      'TeacherMode',
      'DayTeachers',
      'SheetNote',
    ],
    STUDENTS: ['StudentID', 'FullName', 'DOB', 'ParentPhone', 'ClassID', 'Status', 'Note'],
    ATTENDANCE: [
      'AttendanceID',
      'Date',
      'ClassID',
      'StudentID',
      'Status',
      'Note',
      'MarkedBy',
      'Timestamp',
      'SessionNo',
    ],
    CLASS_SESSIONS: [
      'SessionKey',
      'ClassID',
      'SessionNo',
      'SessionDate',
      'SubstituteTeacher',
      'UpdatedBy',
      'UpdatedAt',
      'TeacherID',
      'TimeSlot',
      'DurationHours',
      'CustomDateIso',
      'CustomTimeSlot',
      'OverrideNote',
      'AllowUnlock',
      'SessionStatus',
      'SubstituteTeacherID',
      'OriginalTeacherID',
      'ProxyType',
      'ProxyStatus',
      'ProxyNote',
      'ProxyRequestedBy',
      'ProxyRequestedAt',
      'ProxyApprovedBy',
      'ProxyApprovedAt',
      'CancelledBy',
      'CancelledAt',
      'HolidayLockID',
    ],
    STUDENT_COURSE_NOTES: [
      'NoteKey',
      'ClassID',
      'StudentID',
      'Note',
      'UpdatedBy',
      'UpdatedAt',
    ],
    RESET_REQUESTS: [
      'RequestID',
      'UserID',
      'Username',
      'FullName',
      'ContactNote',
      'Status',
      'RequestedAt',
      'ResolvedBy',
      'ResolvedAt',
    ],
    HOLIDAY_LOCKS: [
      'LockID',
      'Title',
      'StartDate',
      'EndDate',
      'Scope',
      'ClassIDs',
      'Mode',
      'Status',
      'AffectedSummary',
      'SnapshotJson',
      'CreatedBy',
      'CreatedAt',
      'RevokedBy',
      'RevokedAt',
    ],
  },
  ROLES: {
    ADMIN: 'ADMIN',
    TEACHER: 'TEACHER',
  },
  PRIMARY_ADMIN_ID: 'USR_ADMIN',
  PRIMARY_ADMIN_EMAIL: 'ilingotracu@gmail.com',
  ATTENDANCE_STATUS: {
    PRESENT: 'Có mặt',
    LATE: 'Đi trễ',
    EXCUSED: 'Vắng có phép',
    ABSENT: 'Vắng không phép',
  },
  CLASS_LEVELS: [
    { key: 'PRE_SCHOOL', label: 'Pre-School', rank: 0 },
    { key: 'KIDS', label: 'Kids', rank: 1 },
    { key: 'PRE_STARTERS', label: 'Pre-Starters', rank: 2 },
    { key: 'STARTERS', label: 'Starters', rank: 3 },
    { key: 'MOVERS', label: 'Movers', rank: 4 },
    { key: 'FLYERS', label: 'Flyers', rank: 5 },
    { key: 'BEGINNERS', label: 'Beginners', rank: 6 },
    { key: 'PRE_KET', label: 'Pre-KET', rank: 7 },
    { key: 'KET', label: 'KET', rank: 8 },
    { key: 'PET', label: 'PET', rank: 9 },
    { key: 'IELTS', label: 'IELTS', rank: 10 },
    { key: 'ONE_ON_ONE', label: 'One on One', rank: 11 },
  ],
};

/**
 * Chuẩn hóa chuỗi tên lớp (bỏ dấu tiếng Việt, chữ thường) để nhận diện cấp độ trung tâm.
 */
function normalizeClassLevelText_(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

/**
 * Nhận diện cấp độ lớp theo đúng lộ trình 12 cấp độ của Trung tâm iLINGO:
 * Pre-School -> Kids -> Pre-Starters -> Starters -> Movers -> Flyers -> Beginners -> Pre-KET -> KET -> PET -> IELTS -> One on One.
 */
function detectClassLevel_(className, course) {
  const matchOne = function (rawText) {
    const txt = normalizeClassLevelText_(rawText);
    if (!txt) return null;

    // 1. Mẫu One on One rõ ràng (ưu tiên trước để "One on One - IELTS" vẫn thuộc nhóm One on One)
    const explicitOneRe =
      /(?:^|[^a-z0-9])(one[\s._-]*(?:on|to)[\s._-]*one|1[\s._-]*(?:on|to)[\s._-]*1|1\s*kem\s*1|1\s*:\s*1)(?=$|[^a-z0-9])/;
    let m = txt.match(explicitOneRe);
    if (m) {
      return {
        key: 'ONE_ON_ONE',
        label: 'One on One',
        rank: 11,
        isPreVariant: false,
        restText: txt
          .replace(m[1], ' ')
          .replace(/^[\s._\-–—:/|]+|[\s._\-–—:/|]+$/g, '')
          .replace(/\s+/g, ' '),
      };
    }

    // 2. 11 cấp độ chuẩn (Pre-* kiểm tra trước bản chính để không bắt nhầm)
    const rules = [
      { key: 'PRE_SCHOOL', label: 'Pre-School', rank: 0, re: /(?:^|[^a-z])(pre[\s._-]*schools?)(?=$|[^a-z])/ },
      { key: 'KIDS', label: 'Kids', rank: 1, re: /(?:^|[^a-z])(kids?)(?=$|[^a-z])/ },
      { key: 'PRE_STARTERS', label: 'Pre-Starters', rank: 2, re: /(?:^|[^a-z])(pre[\s._-]*starters?)(?=$|[^a-z])/ },
      { key: 'STARTERS', label: 'Starters', rank: 3, re: /(?:^|[^a-z])(starters?)(?=$|[^a-z])/ },
      { key: 'MOVERS', label: 'Movers', rank: 4, re: /(?:^|[^a-z])(movers?)(?=$|[^a-z])/ },
      { key: 'FLYERS', label: 'Flyers', rank: 5, re: /(?:^|[^a-z])(flyers?)(?=$|[^a-z])/ },
      { key: 'BEGINNERS', label: 'Beginners', rank: 6, re: /(?:^|[^a-z])(beginners?)(?=$|[^a-z])/ },
      { key: 'PRE_KET', label: 'Pre-KET', rank: 7, re: /(?:^|[^a-z])(pre[\s._-]*ket)(?=$|[^a-z])/ },
      { key: 'KET', label: 'KET', rank: 8, re: /(?:^|[^a-z])(ket)(?=$|[^a-z])/ },
      { key: 'PET', label: 'PET', rank: 9, re: /(?:^|[^a-z])(pet)(?=$|[^a-z])/ },
      { key: 'IELTS', label: 'IELTS', rank: 10, re: /(?:^|[^a-z])(ielts)(?=$|[^a-z])/ },
    ];

    for (let i = 0; i < rules.length; i++) {
      const rule = rules[i];
      m = txt.match(rule.re);
      if (m) {
        const isPreVariant =
          rule.key !== 'PRE_SCHOOL' &&
          rule.key !== 'PRE_STARTERS' &&
          rule.key !== 'PRE_KET' &&
          new RegExp('(?:^|[^a-z])pre[\\s._-]*' + m[1]).test(txt);
        const stripped = txt
          .replace(isPreVariant ? new RegExp('pre[\\s._-]*' + m[1]) : m[1], ' ')
          .replace(/^[\s._\-–—:/|]+|[\s._\-–—:/|]+$/g, '')
          .replace(/\s+/g, ' ');
        return {
          key: rule.key,
          label: rule.label,
          rank: rule.rank,
          isPreVariant: isPreVariant,
          restText: stripped,
        };
      }
    }

    // 3. Dự phòng dạng ngắn "1-1" khi tên lớp không thuộc 11 cấp độ trên
    const shortOneRe = /(?:^|[^a-z0-9])(1\s*-\s*1)(?=$|[^a-z0-9])/;
    m = txt.match(shortOneRe);
    if (m) {
      return {
        key: 'ONE_ON_ONE',
        label: 'One on One',
        rank: 11,
        isPreVariant: false,
        restText: txt
          .replace(m[1], ' ')
          .replace(/^[\s._\-–—:/|]+|[\s._\-–—:/|]+$/g, '')
          .replace(/\s+/g, ' '),
      };
    }

    return null;
  };

  const found = matchOne(className) || matchOne(course);
  if (found) return found;
  return {
    key: 'OTHER',
    label: 'Cấp độ khác',
    rank: 99,
    isPreVariant: false,
    restText: normalizeClassLevelText_(className),
  };
}

function compareClassesByLevel_(a, b) {
  const nameA = String((a && a.ClassName) || '');
  const nameB = String((b && b.ClassName) || '');
  const lvlA = detectClassLevel_(nameA, a && a.Course);
  const lvlB = detectClassLevel_(nameB, b && b.Course);
  if (lvlA.rank !== lvlB.rank) return lvlA.rank - lvlB.rank;
  if (lvlA.isPreVariant !== lvlB.isPreVariant) return lvlA.isPreVariant ? -1 : 1;
  const cmpRest = String(lvlA.restText || '').localeCompare(String(lvlB.restText || ''), 'vi', {
    numeric: true,
    sensitivity: 'base',
  });
  if (cmpRest !== 0) return cmpRest;
  const cmpName = nameA.localeCompare(nameB, 'vi', { numeric: true, sensitivity: 'base' });
  if (cmpName !== 0) return cmpName;
  const courseA = String((a && a.Course) || '');
  const courseB = String((b && b.Course) || '');
  const cmpCourse = courseA.localeCompare(courseB, 'vi', { numeric: true, sensitivity: 'base' });
  if (cmpCourse !== 0) return cmpCourse;
  return String((a && a.ClassID) || '').localeCompare(String((b && b.ClassID) || ''));
}

function sortClassesByCenterOrder_(list, activeFirst) {
  return (list || []).slice().sort(function (a, b) {
    if (activeFirst) {
      const aAct = String((a && a.Status) || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 0 : 1;
      const bAct = String((b && b.Status) || 'ACTIVE').toUpperCase() === 'ACTIVE' ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
    }
    return compareClassesByLevel_(a, b);
  });
}
