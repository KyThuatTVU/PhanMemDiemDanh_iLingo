/**
 * Lớp tiện ích thao tác cơ sở dữ liệu Google Sheets (DB_iLingGO_TraCu).
 * Tối ưu tốc độ với bộ nhớ đệm theo phiên thực thi + CacheService tự làm mới khi có ghi dữ liệu.
 */

let _ssCache_ = null;
const _sheetCache_ = {};
const _memTableCache_ = {};
const TABLE_CACHE_TTL_SECONDS = 120;

function tableCacheKey_(sheetName) {
  return 'TBL_V1_' + String(sheetName || '').trim();
}

function invalidateTableCache_(sheetName) {
  const name = String(sheetName || '').trim();
  if (!name) return;
  delete _memTableCache_[name];
  try {
    CacheService.getScriptCache().remove(tableCacheKey_(name));
  } catch (_e) {}
}

function getSpreadsheet_() {
  if (!_ssCache_) {
    _ssCache_ =
      SpreadsheetApp.getActiveSpreadsheet() ||
      SpreadsheetApp.openById(APP_CONFIG.SPREADSHEET_ID);
  }
  return _ssCache_;
}

function getSheet_(sheetName) {
  if (_sheetCache_[sheetName]) {
    return _sheetCache_[sheetName];
  }
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  _sheetCache_[sheetName] = sheet;
  return sheet;
}

/**
 * Băm mật khẩu SHA-256 (có tiền tố 'sha256:') để không lưu mật khẩu thô.
 */
function hashPassword_(plainText) {
  const raw = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    'iLingGO_TraCu::' + String(plainText),
    Utilities.Charset.UTF_8
  );
  const hex = raw
    .map(function (b) {
      const v = b < 0 ? b + 256 : b;
      return ('0' + v.toString(16)).slice(-2);
    })
    .join('');
  return 'sha256:' + hex;
}

/**
 * Tạo dòng tiêu đề in đậm, nền xanh navy và cố định dòng 1 nếu bảng đang trống.
 * Nếu bảng đã tồn tại nhưng thiếu cột mới, tự động bổ sung cột mới vào cuối dòng 1 (không ảnh hưởng dữ liệu cũ).
 */
function ensureHeaderRow_(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    const headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setValues([headers]);
    headerRange.setFontWeight('bold');
    headerRange.setBackground('#1E3A8A');
    headerRange.setFontColor('#FFFFFF');
    sheet.setFrozenRows(1);
    return true;
  }

  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const existing = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });

  const missing = headers.filter(function (col) {
    return existing.indexOf(col) === -1;
  });

  if (missing.length > 0) {
    const startCol = lastCol + 1;
    const addRange = sheet.getRange(1, startCol, 1, missing.length);
    addRange.setValues([missing]);
    addRange.setFontWeight('bold');
    addRange.setBackground('#1E3A8A');
    addRange.setFontColor('#FFFFFF');
  }
  return false;
}

/**
 * Chuẩn hóa chuỗi ngày ngắn kiểu dd/mm hoặc dd/mm/yyyy thành yyyy-MM-dd (nếu hợp lệ).
 * Với dạng ngắn dd/mm (không ghi năm), tự chọn năm gần ngày hiện tại nhất (trong vòng ±6 tháng)
 * để không bị lỗi khi khóa học vắt qua giao thừa (ví dụ 14/12/2026 -> 03/03/2027).
 */
function normalizeSessionDateIso_(rawDate) {
  const txt = String(rawDate || '').trim();
  if (!txt) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(txt)) return txt;

  const mFull = txt.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (mFull) {
    const d = ('0' + mFull[1]).slice(-2);
    const m = ('0' + mFull[2]).slice(-2);
    let y = mFull[3];
    if (y.length === 2) y = '20' + y;
    return y + '-' + m + '-' + d;
  }

  const mShort = txt.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
  if (mShort) {
    const dayNum = parseInt(mShort[1], 10);
    const monthNum = parseInt(mShort[2], 10);
    if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return '';
    const now = new Date();
    const curYear = parseInt(Utilities.formatDate(now, APP_CONFIG.TIMEZONE, 'yyyy'), 10);
    const candidates = [curYear - 1, curYear, curYear + 1];
    let bestYear = curYear;
    let bestDiff = Infinity;
    candidates.forEach(function (yr) {
      const dt = new Date(yr, monthNum - 1, dayNum);
      const diff = Math.abs(dt.getTime() - now.getTime());
      if (diff < bestDiff) {
        bestDiff = diff;
        bestYear = yr;
      }
    });
    const d = ('0' + dayNum).slice(-2);
    const m = ('0' + monthNum).slice(-2);
    return bestYear + '-' + m + '-' + d;
  }

  return '';
}

/**
 * Phân tích các thứ trong tuần từ chuỗi lịch học (Schedule), ví dụ:
 * "17:45 - 19:15 (T3,T5)", "Thứ 2, Thứ 4 (17h45)", "T2-T4-T6", "T7, CN", "Thứ Ba, Thứ Năm".
 * Trả về mảng các số thứ theo chuẩn JS getUTCDay() (0=CN, 1=T2, ..., 6=T7) đã sắp xếp.
 * Trả về [] nếu lịch học không ghi thứ cụ thể.
 */
function parseScheduleWeekdays_(scheduleStr) {
  const raw = String(scheduleStr || '').trim();
  if (!raw) return [];

  // Loại bỏ giờ phút (17:45, 19:15, 17h45, 17h, 8g30, AM/PM) để tránh nhận nhầm số giờ thành thứ
  let cleaned = raw
    .replace(/\b\d{1,2}\s*[:hg]\s*\d{0,2}\s*(?:am|pm)?\b/gi, ' ')
    .replace(/\b(?:am|pm)\b/gi, ' ')
    .toLowerCase();

  const daySet = {};
  const addDay = function (d) {
    if (d >= 0 && d <= 6) daySet[d] = true;
  };

  // 1. Nhận diện tên thứ tiếng Việt (có/không dấu) và tiếng Anh
  if (/(?:chủ\s*nhật|chu\s*nhat|\bcn\b|\bsun(?:day)?\b)/i.test(cleaned)) addDay(0);
  if (/(?:thứ\s*hai|thu\s*hai|\bmon(?:day)?\b)/i.test(cleaned)) addDay(1);
  if (/(?:thứ\s*ba|thu\s*ba|\btue(?:sday)?\b)/i.test(cleaned)) addDay(2);
  if (/(?:thứ\s*tư|thu\s*tu|\bwed(?:nesday)?\b)/i.test(cleaned)) addDay(3);
  if (/(?:thứ\s*năm|thu\s*nam|\bthu(?:rsday)?\b)/i.test(cleaned)) addDay(4);
  if (/(?:thứ\s*sáu|thu\s*sau|\bfri(?:day)?\b)/i.test(cleaned)) addDay(5);
  if (/(?:thứ\s*bảy|thu\s*bay|\bsat(?:urday)?\b)/i.test(cleaned)) addDay(6);

  // 2. Nhận diện dạng T2, T3, T5, Thứ 2, Thứ 4, T2-4-6, T3,T5, t3và t5
  const groupRe = /(?:^|[^a-z0-9à-ỹ])(?:thứ|thu|t)\s*([2-7](?!\d)(?:\s*(?:[,\/\-&+]|và|va|\s+)\s*(?:(?:thứ|thu|t)\s*)?[2-7](?!\d))*)/gi;
  let m;
  while ((m = groupRe.exec(cleaned)) !== null) {
    const nums = m[1].match(/[2-7]/g);
    if (nums) {
      nums.forEach(function (n) {
        addDay(parseInt(n, 10) - 1);
      });
    }
  }

  // 3. Dự phòng dạng chuỗi số không có tiền tố T như "2-4-6", "3, 5", "(3,5)" (chỉ chạy nếu bước 1-2 chưa ra)
  if (Object.keys(daySet).length === 0) {
    const bareRe = /(?:^|[\s(])([2-7](?:\s*[,\/\-&]\s*[2-7])+)(?=$|[\s)])/g;
    while ((m = bareRe.exec(cleaned)) !== null) {
      const nums = m[1].match(/[2-7]/g);
      if (nums) {
        nums.forEach(function (n) {
          addDay(parseInt(n, 10) - 1);
        });
      }
    }
  }

  return Object.keys(daySet)
    .map(function (k) {
      return parseInt(k, 10);
    })
    .sort(function (a, b) {
      // Sắp xếp T2..T7 trước, CN cuối
      const oa = a === 0 ? 7 : a;
      const ob = b === 0 ? 7 : b;
      return oa - ob;
    });
}

function getIsoWeekday_(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return -1;
  const dt = new Date(Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10)));
  return dt.getUTCDay();
}

function formatWeekdayVn_(dayOfWeek, shortForm) {
  const full = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const short = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  if (dayOfWeek < 0 || dayOfWeek > 6) return '';
  return shortForm ? short[dayOfWeek] : full[dayOfWeek];
}

function normalizeTimeHHMM_(hRaw, mRaw) {
  const hh = parseInt(hRaw, 10);
  const mm = mRaw !== undefined && mRaw !== '' ? parseInt(mRaw, 10) : 0;
  if (isNaN(hh) || hh < 0 || hh > 23 || isNaN(mm) || mm < 0 || mm > 59) return '';
  return ('0' + hh).slice(-2) + ':' + ('0' + mm).slice(-2);
}

function parseSingleDayToken_(tokenStr) {
  const t = String(tokenStr || '').trim().toLowerCase();
  if (!t) return -1;
  if (/^(?:chủ\s*nhật|chu\s*nhat|cn|sun(?:day)?)$/.test(t)) return 0;
  if (/^(?:thứ\s*hai|thu\s*hai|mon(?:day)?)$/.test(t)) return 1;
  if (/^(?:thứ\s*ba|thu\s*ba|tue(?:sday)?)$/.test(t)) return 2;
  if (/^(?:thứ\s*tư|thu\s*tu|wed(?:nesday)?)$/.test(t)) return 3;
  if (/^(?:thứ\s*năm|thu\s*nam|thu(?:rsday)?)$/.test(t)) return 4;
  if (/^(?:thứ\s*sáu|thu\s*sau|fri(?:day)?)$/.test(t)) return 5;
  if (/^(?:thứ\s*bảy|thu\s*bay|sat(?:urday)?)$/.test(t)) return 6;
  const numM = t.match(/^(?:thứ|thu|t)\s*([2-7])$/);
  if (numM) return parseInt(numM[1], 10) - 1;
  return -1;
}

function calcTimeRangeDurationHours_(startStr, endStr) {
  const sm = String(startStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  const em = String(endStr || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!sm || !em) return 0;
  const sMin = parseInt(sm[1], 10) * 60 + parseInt(sm[2], 10);
  const eMin = parseInt(em[1], 10) * 60 + parseInt(em[2], 10);
  if (isNaN(sMin) || isNaN(eMin) || eMin <= sMin) return 0;
  return Math.round(((eMin - sMin) / 60) * 100) / 100;
}

/**
 * Phân tích khung giờ học riêng cho từng thứ trong tuần từ chuỗi Schedule.
 * Hỗ trợ cả định dạng mới theo từng thứ ("T2 (17:30-19:00), T4 (18:00-19:30), CN (08:30-10:00)")
 * lẫn định dạng cũ dùng chung khung giờ ("17:30 - 19:00 (T2, T4, T6)").
 * Trả về map: { [dayOfWeek]: { start: 'HH:MM', end: 'HH:MM' } }
 */
function parseScheduleDayTimes_(scheduleStr) {
  const raw = String(scheduleStr || '').trim();
  const result = {};
  if (!raw) return result;

  const weekdays = parseScheduleWeekdays_(raw);
  const perDayRe =
    /(chủ\s*nhật|chu\s*nhat|\bcn\b|sun(?:day)?|thứ\s*hai|thu\s*hai|mon(?:day)?|thứ\s*ba|thu\s*ba|tue(?:sday)?|thứ\s*tư|thu\s*tu|wed(?:nesday)?|thứ\s*năm|thu\s*nam|thu(?:rsday)?|thứ\s*sáu|thu\s*sau|fri(?:day)?|thứ\s*bảy|thu\s*bay|sat(?:urday)?|(?:thứ|thu|t)\s*[2-7](?!\d))\s*(?::|\(|-)?\s*(\d{1,2})\s*[:hg]\s*(\d{0,2})(?:\s*(?:-|–|đến)\s*(\d{1,2})\s*[:hg]\s*(\d{0,2}))?\s*\)?/gi;

  let matchedPerDay = 0;
  let m;
  while ((m = perDayRe.exec(raw)) !== null) {
    const dow = parseSingleDayToken_(m[1]);
    if (dow === -1) continue;
    const start = normalizeTimeHHMM_(m[2], m[3]);
    const end = m[4] !== undefined ? normalizeTimeHHMM_(m[4], m[5]) : '';
    result[dow] = { start: start, end: end };
    matchedPerDay++;
  }

  let fallback = { start: '', end: '' };
  if (matchedPerDay === 0) {
    const rangeM = raw.match(/(\d{1,2})\s*[:hg]\s*(\d{0,2})\s*(?:-|–|đến)\s*(\d{1,2})\s*[:hg]\s*(\d{0,2})/i);
    if (rangeM) {
      fallback = {
        start: normalizeTimeHHMM_(rangeM[1], rangeM[2]),
        end: normalizeTimeHHMM_(rangeM[3], rangeM[4]),
      };
    } else {
      const singleM = raw.match(/(\d{1,2})\s*[:hg]\s*(\d{0,2})/i);
      if (singleM) {
        fallback = { start: normalizeTimeHHMM_(singleM[1], singleM[2]), end: '' };
      }
    }
  }

  weekdays.forEach(function (d) {
    if (!result[d]) {
      result[d] = matchedPerDay === 0 ? { start: fallback.start, end: fallback.end } : { start: '', end: '' };
    }
  });

  return result;
}

/**
 * Định dạng chuỗi lịch học chuẩn từ danh sách thứ và map giờ theo từng thứ.
 * Nếu các thứ có giờ giống hệt nhau: "17:30 - 19:00 (T2, T4, T6)".
 * Nếu mỗi thứ có giờ khác nhau: "T2 (17:30-19:00), T4 (18:00-19:30), CN (08:30-10:00)".
 */
function formatScheduleFromDayTimes_(weekdays, dayTimesMap) {
  const days = (Array.isArray(weekdays) ? weekdays : [])
    .map(function (d) {
      return parseInt(d, 10);
    })
    .filter(function (d) {
      return !isNaN(d) && d >= 0 && d <= 6;
    })
    .sort(function (a, b) {
      return (a === 0 ? 7 : a) - (b === 0 ? 7 : b);
    });

  if (days.length === 0) return '';
  const map = dayTimesMap || {};

  const slots = days.map(function (d) {
    const item = map[d] || map[String(d)] || {};
    const st = String(item.start || '').trim();
    const en = String(item.end || '').trim();
    const timeStr = st && en ? st + '-' + en : st || en || '';
    return {
      day: d,
      label: formatWeekdayVn_(d, true),
      start: st,
      end: en,
      timeStr: timeStr,
    };
  });

  const nonEmptyTimes = slots.map(function (s) {
    return s.timeStr;
  });
  const allEmpty = nonEmptyTimes.every(function (t) {
    return !t;
  });
  if (allEmpty) {
    return slots
      .map(function (s) {
        return s.label;
      })
      .join(', ');
  }

  const firstTime = slots[0].timeStr;
  const allSame =
    slots.length > 1 &&
    !!firstTime &&
    slots.every(function (s) {
      return s.timeStr === firstTime;
    });

  if (allSame) {
    const niceTime = slots[0].start && slots[0].end ? slots[0].start + ' - ' + slots[0].end : firstTime;
    return (
      niceTime +
      ' (' +
      slots
        .map(function (s) {
          return s.label;
        })
        .join(', ') +
      ')'
    );
  }

  return slots
    .map(function (s) {
      return s.timeStr ? s.label + ' (' + s.timeStr + ')' : s.label;
    })
    .join(', ');
}

function parseAllowedClassIds_(raw) {
  if (Array.isArray(raw)) {
    return raw
      .map(function (x) {
        return String(x || '').trim();
      })
      .filter(Boolean);
  }
  return String(raw || '')
    .split(/[,;|\s]+/)
    .map(function (x) {
      return x.trim();
    })
    .filter(Boolean);
}

/**
 * Phân tích map giáo viên theo từng thứ trong tuần từ chuỗi JSON hoặc object:
 * Ví dụ: '{"1":"USR_01","3":"USR_02"}' -> { 1: 'USR_01', 3: 'USR_02' }.
 */
function parseDayTeachersMap_(raw) {
  const result = {};
  if (!raw) return result;
  let obj = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return result;
    try {
      obj = JSON.parse(trimmed);
    } catch (_e) {
      return result;
    }
  }
  if (!obj || typeof obj !== 'object') return result;
  Object.keys(obj).forEach(function (k) {
    const dow = parseInt(k, 10);
    const tid = String(obj[k] || '').trim();
    if (!isNaN(dow) && dow >= 0 && dow <= 6 && tid) {
      result[dow] = tid;
    }
  });
  return result;
}

/**
 * Chuẩn hóa map giáo viên theo thứ thành chuỗi JSON gọn để lưu vào bảng CLASSES.DayTeachers.
 */
function formatDayTeachersJson_(dayTeachersMap, allowedWeekdays) {
  const map = parseDayTeachersMap_(dayTeachersMap);
  const filterSet = Array.isArray(allowedWeekdays) && allowedWeekdays.length > 0 ? {} : null;
  if (filterSet) {
    allowedWeekdays.forEach(function (d) {
      filterSet[parseInt(d, 10)] = true;
    });
  }
  const clean = {};
  const keys = Object.keys(map)
    .map(function (k) {
      return parseInt(k, 10);
    })
    .filter(function (d) {
      return !filterSet || !!filterSet[d];
    })
    .sort(function (a, b) {
      return (a === 0 ? 7 : a) - (b === 0 ? 7 : b);
    });
  keys.forEach(function (d) {
    clean[String(d)] = map[d];
  });
  return keys.length > 0 ? JSON.stringify(clean) : '';
}

function getClassTeacherMode_(cls) {
  const mode = String((cls && cls.TeacherMode) || '').trim().toUpperCase();
  if (mode === 'MULTI') return 'MULTI';
  const dt = parseDayTeachersMap_(cls && cls.DayTeachers);
  return Object.keys(dt).length > 0 ? 'MULTI' : 'SINGLE';
}

/**
 * Trả về toàn bộ danh sách UserID giáo viên được phân công đứng lớp (gồm GV chính và các GV theo thứ).
 */
function getClassAssignedTeacherIds_(cls) {
  if (!cls) return [];
  const seen = {};
  const list = [];
  const add = function (id) {
    const clean = String(id || '').trim();
    if (clean && !seen[clean]) {
      seen[clean] = true;
      list.push(clean);
    }
  };
  add(cls.TeacherID);
  if (getClassTeacherMode_(cls) === 'MULTI') {
    const dt = parseDayTeachersMap_(cls.DayTeachers);
    Object.keys(dt)
      .map(function (k) {
        return parseInt(k, 10);
      })
      .sort(function (a, b) {
        return (a === 0 ? 7 : a) - (b === 0 ? 7 : b);
      })
      .forEach(function (d) {
        add(dt[d]);
      });
  }
  return list;
}

/**
 * Chuỗi hiển thị tên giáo viên của lớp:
 * - Lớp 1 GV: "Cô Lan"
 * - Lớp nhiều GV: "Cô Lan (T2, T6) • Thầy Minh (T4)"
 */
function getClassTeacherSummaryText_(cls, userNameMap) {
  const map = userNameMap || {};
  const nameOf = function (uid) {
    const clean = String(uid || '').trim();
    return clean ? map[clean] || clean : '';
  };
  if (getClassTeacherMode_(cls) === 'MULTI') {
    const dt = parseDayTeachersMap_(cls.DayTeachers);
    const weekdays = parseScheduleWeekdays_(cls.Schedule);
    const orderedDays = weekdays.length > 0
      ? weekdays
      : Object.keys(dt)
          .map(function (k) {
            return parseInt(k, 10);
          })
          .sort(function (a, b) {
            return (a === 0 ? 7 : a) - (b === 0 ? 7 : b);
          });
    const daysByTeacher = {};
    const order = [];
    orderedDays.forEach(function (d) {
      const tid = dt[d] || String(cls.TeacherID || '').trim();
      if (!tid) return;
      if (!daysByTeacher[tid]) {
        daysByTeacher[tid] = [];
        order.push(tid);
      }
      daysByTeacher[tid].push(formatWeekdayVn_(d, true));
    });
    if (order.length > 0) {
      return order
        .map(function (tid) {
          return nameOf(tid) + ' (' + daysByTeacher[tid].join(', ') + ')';
        })
        .join(' • ');
    }
  }
  return nameOf(cls && cls.TeacherID) || 'Chưa phân công';
}

/**
 * Kiểm tra quyền truy cập lớp học của người dùng:
 * - ADMIN được truy cập toàn bộ lớp.
 * - Giáo viên / Trợ giảng được truy cập các lớp được phân quyền (AllowedClasses, TeacherID chính, hoặc DayTeachers của lớp nhiều GV).
 */
function isClassOwnedByUser_(cls, user) {
  if (!cls || !user) return false;
  const role = String(user.Role || '').trim().toUpperCase();
  if (role === APP_CONFIG.ROLES.ADMIN) return true;

  const cid = String(cls.ClassID || '').trim();
  const allowedList = parseAllowedClassIds_(user.AllowedClasses);
  if (cid && allowedList.indexOf(cid) !== -1) return true;

  const uid = String(user.UserID || '').trim().toLowerCase();
  const uname = String(user.Username || '').trim().toLowerCase();
  const assignedIds = getClassAssignedTeacherIds_(cls);
  for (let i = 0; i < assignedIds.length; i++) {
    const tid = String(assignedIds[i] || '').trim().toLowerCase();
    if (tid && (tid === uid || (!!uname && tid === uname))) return true;
  }
  return false;
}

/**
 * Xây dựng bản đồ các buổi học mà người dùng hiện tại được phân công / gửi nhờ dạy thế hoặc điểm danh hộ:
 * Trả về { [ClassID]: { [SessionNo]: row } }.
 */
function getUserDelegatedSessionsMap_(user, allSessionRows) {
  const result = {};
  if (!user) return result;
  const uid = String(user.UserID || '').trim();
  if (!uid) return result;
  const rows = Array.isArray(allSessionRows) ? allSessionRows : readTable_(APP_CONFIG.SHEETS.CLASS_SESSIONS);
  rows.forEach(function (r) {
    const subId = String(r.SubstituteTeacherID || '').trim();
    const proxyStatus = String(r.ProxyStatus || '').trim().toUpperCase();
    if (!subId || subId !== uid) return;
    if (proxyStatus === 'REJECTED') return;
    const cid = String(r.ClassID || '').trim();
    const sno = parseInt(r.SessionNo, 10);
    if (!cid || isNaN(sno) || sno < 1) return;
    if (!result[cid]) result[cid] = {};
    result[cid][sno] = r;
  });
  return result;
}

/**
 * Lấy tập hợp ngày lễ/nghỉ đang hiệu lực (Status = ACTIVE) áp dụng cho một ClassID cụ thể.
 * Trả về map { 'yyyy-MM-dd': holidayLockObj }.
 */
function getActiveHolidayDateSet_(classId, holidayLockRows) {
  const result = {};
  const cid = String(classId || '').trim();
  const rows = Array.isArray(holidayLockRows) ? holidayLockRows : readTable_(APP_CONFIG.SHEETS.HOLIDAY_LOCKS);
  rows.forEach(function (lock) {
    if (String(lock.Status || 'ACTIVE').trim().toUpperCase() !== 'ACTIVE') return;
    const scope = String(lock.Scope || 'ALL').trim().toUpperCase();
    if (scope !== 'ALL') {
      const ids = parseAllowedClassIds_(lock.ClassIDs);
      if (!cid || ids.indexOf(cid) === -1) return;
    }
    const startIso = normalizeSessionDateIso_(lock.StartDate);
    const endIso = normalizeSessionDateIso_(lock.EndDate) || startIso;
    if (!startIso || !endIso || endIso < startIso) return;
    const parts = startIso.split('-');
    const cursor = new Date(Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)));
    let guard = 0;
    while (guard < 366) {
      const y = cursor.getUTCFullYear();
      const m = ('0' + (cursor.getUTCMonth() + 1)).slice(-2);
      const d = ('0' + cursor.getUTCDate()).slice(-2);
      const iso = y + '-' + m + '-' + d;
      if (iso > endIso) break;
      result[iso] = lock;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      guard++;
    }
  });
  return result;
}

/**
 * Kiểm tra một ngày yyyy-MM-dd có khớp thứ trong lịch học của lớp hay không.
 */
function checkDateMatchesSchedule_(isoDate, scheduleStr) {
  const scheduleDays = parseScheduleWeekdays_(scheduleStr);
  const dow = getIsoWeekday_(isoDate);
  const dayLabel = formatWeekdayVn_(dow, false);
  const scheduleLabel = scheduleDays
    .map(function (d) {
      return formatWeekdayVn_(d, true);
    })
    .join(', ');

  if (scheduleDays.length === 0 || dow === -1) {
    return {
      hasSchedule: false,
      allowed: true,
      dayOfWeek: dow,
      dayLabel: dayLabel,
      scheduleDays: scheduleDays,
      scheduleLabel: scheduleLabel,
    };
  }

  return {
    hasSchedule: true,
    allowed: scheduleDays.indexOf(dow) !== -1,
    dayOfWeek: dow,
    dayLabel: dayLabel,
    scheduleDays: scheduleDays,
    scheduleLabel: scheduleLabel,
  };
}

/**
 * Lấy ngày bắt đầu khóa học (yyyy-MM-dd) từ chuỗi OpeningDate (ví dụ "20/10/2026 - 28/01/2027" hoặc "2026-10-20").
 */
function parseOpeningStartIso_(openingDateStr) {
  const txt = String(openingDateStr || '').trim();
  if (!txt) return '';

  const isoM = txt.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoM) {
    return isoM[1] + '-' + isoM[2] + '-' + isoM[3];
  }

  const vnM = txt.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (vnM) {
    const d = ('0' + parseInt(vnM[1], 10)).slice(-2);
    const m = ('0' + parseInt(vnM[2], 10)).slice(-2);
    let y = vnM[3];
    if (y.length === 2) y = '20' + y;
    const dayNum = parseInt(d, 10);
    const monNum = parseInt(m, 10);
    if (monNum >= 1 && monNum <= 12 && dayNum >= 1 && dayNum <= 31) {
      return y + '-' + m + '-' + d;
    }
  }
  return '';
}

function formatIsoToVnDate_(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : '';
}

function formatIsoToShortDate_(isoDate) {
  const m = String(isoDate || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] : '';
}

/**
 * Tự động tính danh sách ngày học cho toàn bộ các buổi 1..totalSessions
 * dựa trên Ngày khai giảng (OpeningDate) + Thứ học trong tuần (Schedule) + Tổng số buổi.
 */
function generateClassSessionSchedule_(openingDateStr, scheduleStr, totalSessions) {
  const total = Math.max(1, parseInt(totalSessions, 10) || 16);
  const startIso = parseOpeningStartIso_(openingDateStr);
  const weekdays = parseScheduleWeekdays_(scheduleStr);
  const dayTimes = parseScheduleDayTimes_(scheduleStr);
  const scheduleLabel = weekdays
    .map(function (d) {
      return formatWeekdayVn_(d, true);
    })
    .join(', ');

  if (!startIso || weekdays.length === 0) {
    return {
      configured: false,
      startIso: startIso,
      endIso: '',
      displayRange: '',
      weekdays: weekdays,
      dayTimes: dayTimes,
      scheduleLabel: scheduleLabel,
      sessions: {},
    };
  }

  const parts = startIso.split('-');
  const cursor = new Date(
    Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
  );

  const sessions = {};
  let count = 0;
  let guard = 0;
  let firstSessionIso = '';
  let lastSessionIso = '';

  while (count < total && guard < 1500) {
    const dow = cursor.getUTCDay();
    if (weekdays.indexOf(dow) !== -1) {
      count++;
      const y = cursor.getUTCFullYear();
      const m = ('0' + (cursor.getUTCMonth() + 1)).slice(-2);
      const d = ('0' + cursor.getUTCDate()).slice(-2);
      const iso = y + '-' + m + '-' + d;
      if (!firstSessionIso) firstSessionIso = iso;
      lastSessionIso = iso;
      const slot = dayTimes[dow] || { start: '', end: '' };
      const startTime = slot.start || '';
      const endTime = slot.end || '';
      const timeRange = startTime && endTime ? startTime + '-' + endTime : startTime || endTime || '';
      sessions[count] = {
        sessionNo: count,
        isoDate: iso,
        date: d + '/' + m,
        dayOfWeek: dow,
        dayLabel: formatWeekdayVn_(dow, true),
        startTime: startTime,
        endTime: endTime,
        timeRange: timeRange,
        durationHours: calcTimeRangeDurationHours_(startTime, endTime),
      };
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }

  const displayRange =
    firstSessionIso && lastSessionIso
      ? formatIsoToVnDate_(firstSessionIso) + ' - ' + formatIsoToVnDate_(lastSessionIso)
      : '';

  return {
    configured: count === total,
    startIso: firstSessionIso || startIso,
    endIso: lastSessionIso,
    displayRange: displayRange,
    weekdays: weekdays,
    dayTimes: dayTimes,
    scheduleLabel: scheduleLabel,
    sessions: sessions,
  };
}

/**
 * Tách chuỗi khung giờ "HH:MM-HH:MM" hoặc "HH:MM - HH:MM" thành { start, end, timeRange, durationHours }.
 */
function parseTimeSlotRange_(slotStr) {
  const raw = String(slotStr || '').trim();
  if (!raw) return { start: '', end: '', timeRange: '', durationHours: 0 };
  const m = raw.match(/^(\d{1,2})\s*[:hg]\s*(\d{0,2})\s*(?:-|–|đến)\s*(\d{1,2})\s*[:hg]\s*(\d{0,2})$/i);
  if (m) {
    const start = normalizeTimeHHMM_(m[1], m[2]);
    const end = normalizeTimeHHMM_(m[3], m[4]);
    const timeRange = start && end ? start + '-' + end : start || end || '';
    return {
      start: start,
      end: end,
      timeRange: timeRange,
      durationHours: calcTimeRangeDurationHours_(start, end),
    };
  }
  return { start: '', end: '', timeRange: raw, durationHours: 0 };
}

/**
 * Tìm danh sách N ngày tiếp theo khớp thứ học trong tuần (weekdays) bắt đầu SAU ngày afterIso,
 * có thể bỏ qua skipCount buổi trùng thứ đầu tiên và tự động né các ngày lễ nằm trong excludedDateSet.
 */
function generateNextScheduledDates_(afterIso, weekdays, countNeeded, skipCount, excludedDateSet) {
  const result = [];
  if (!afterIso || !Array.isArray(weekdays) || weekdays.length === 0 || countNeeded < 1) {
    return result;
  }
  const parts = String(afterIso).split('-');
  if (parts.length !== 3) return result;
  const cursor = new Date(
    Date.UTC(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
  );
  cursor.setUTCDate(cursor.getUTCDate() + 1); // bắt đầu từ ngày kế tiếp sau afterIso

  let skipped = 0;
  const needSkip = Math.max(0, parseInt(skipCount, 10) || 0);
  const excl = excludedDateSet && typeof excludedDateSet === 'object' ? excludedDateSet : null;
  let guard = 0;
  while (result.length < countNeeded && guard < 2500) {
    const dow = cursor.getUTCDay();
    if (weekdays.indexOf(dow) !== -1) {
      const y = cursor.getUTCFullYear();
      const m = ('0' + (cursor.getUTCMonth() + 1)).slice(-2);
      const d = ('0' + cursor.getUTCDate()).slice(-2);
      const iso = y + '-' + m + '-' + d;
      if (excl && excl[iso]) {
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        guard++;
        continue;
      }
      if (skipped < needSkip) {
        skipped++;
      } else {
        result.push(iso);
      }
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard++;
  }
  return result;
}

/**
 * Hợp nhất lịch tự sinh của lớp (CLASSES) với các điều chỉnh riêng từng buổi (CLASS_SESSIONS):
 * - Đổi ngày / học bù (CustomDateIso, CustomTimeSlot)
 * - Nghỉ lễ đẩy lùi lịch / Khóa buổi nghỉ (SessionStatus = CANCELLED, CancelledBy, HolidayLockID)
 * - Lớp nhiều giáo viên theo thứ (TeacherMode = MULTI, DayTeachers)
 * - Phân công dạy thế / Nhờ điểm danh dùm (SubstituteTeacherID, ProxyType, ProxyStatus, ProxyNote)
 * - Admin mở khóa điểm danh bổ sung (AllowUnlock = 'TRUE')
 * Là nguồn chân lý duy nhất cho lưới điểm danh, khóa điểm danh, giám sát GV và thống kê buổi dạy.
 */
function resolveClassSessions_(cls, classSessionRows, userNameMap) {
  const totalSessions = Math.max(1, parseInt((cls && cls.TotalSessions) || 16, 10) || 16);
  const autoSched = generateClassSessionSchedule_(
    cls ? cls.OpeningDate : '',
    cls ? cls.Schedule : '',
    totalSessions
  );
  const nameMap = userNameMap || {};
  const nameOf = function (uid) {
    const clean = String(uid || '').trim();
    return clean ? nameMap[clean] || clean : '';
  };

  const teacherMode = getClassTeacherMode_(cls);
  const dayTeachersMap = teacherMode === 'MULTI' ? parseDayTeachersMap_(cls && cls.DayTeachers) : {};
  const defaultClassTeacherId = String((cls && cls.TeacherID) || '').trim();

  const metaBySno = {};
  (Array.isArray(classSessionRows) ? classSessionRows : []).forEach(function (r) {
    const sno = parseInt(r.SessionNo, 10);
    if (!isNaN(sno) && sno >= 1 && sno <= totalSessions) {
      metaBySno[sno] = r;
    }
  });

  // Khung giờ dự phòng của lớp khi học bù sang thứ khác (ví dụ lớp T3-T5 bù sang T7)
  let fallbackSlot = { start: '', end: '' };
  if (autoSched.weekdays && autoSched.weekdays.length > 0) {
    for (let i = 0; i < autoSched.weekdays.length; i++) {
      const candidate = autoSched.dayTimes[autoSched.weekdays[i]];
      if (candidate && (candidate.start || candidate.end)) {
        fallbackSlot = candidate;
        break;
      }
    }
  }

  const sessions = {};
  let minIso = '';
  let maxIso = '';
  let hasOverrides = false;
  let cancelledCount = 0;

  for (let s = 1; s <= totalSessions; s++) {
    const autoItem = autoSched.configured ? autoSched.sessions[s] : null;
    const meta = metaBySno[s] || null;

    const customIsoRaw = meta ? String(meta.CustomDateIso || '').trim() : '';
    const customIso = customIsoRaw ? normalizeSessionDateIso_(customIsoRaw) : '';
    const effectiveIso = customIso || (autoItem ? autoItem.isoDate : '');
    const isRescheduled = !!(customIso && (!autoItem || customIso !== autoItem.isoDate));

    const dow = effectiveIso ? getIsoWeekday_(effectiveIso) : (autoItem ? autoItem.dayOfWeek : -1);
    const dayLabel = dow !== -1 ? formatWeekdayVn_(dow, true) : (autoItem ? autoItem.dayLabel : '');

    // Xác định khung giờ & thời lượng hiệu lực cho buổi học
    const customSlotRaw = meta ? String(meta.CustomTimeSlot || '').trim() : '';
    let startTime = '';
    let endTime = '';
    let timeRange = '';
    let durationHours = 0;

    if (customSlotRaw) {
      const parsedCustom = parseTimeSlotRange_(customSlotRaw);
      startTime = parsedCustom.start;
      endTime = parsedCustom.end;
      timeRange = parsedCustom.timeRange;
      durationHours = parsedCustom.durationHours;
    } else if (isRescheduled && dow !== -1 && autoSched.dayTimes[dow] && (autoSched.dayTimes[dow].start || autoSched.dayTimes[dow].end)) {
      startTime = autoSched.dayTimes[dow].start || '';
      endTime = autoSched.dayTimes[dow].end || '';
      timeRange = startTime && endTime ? startTime + '-' + endTime : startTime || endTime || '';
      durationHours = calcTimeRangeDurationHours_(startTime, endTime);
    } else if (autoItem && (autoItem.startTime || autoItem.endTime)) {
      startTime = autoItem.startTime || '';
      endTime = autoItem.endTime || '';
      timeRange = autoItem.timeRange || '';
      durationHours = autoItem.durationHours || 0;
    } else if (fallbackSlot.start || fallbackSlot.end) {
      startTime = fallbackSlot.start || '';
      endTime = fallbackSlot.end || '';
      timeRange = startTime && endTime ? startTime + '-' + endTime : startTime || endTime || '';
      durationHours = calcTimeRangeDurationHours_(startTime, endTime);
    }

    const sessionStatus = meta ? String(meta.SessionStatus || '').trim().toUpperCase() : '';
    const isCancelled = sessionStatus === 'CANCELLED';
    const allowUnlock = isCancelled ? false : (meta ? String(meta.AllowUnlock || '').trim().toUpperCase() === 'TRUE' : false);
    const overrideNote = meta ? String(meta.OverrideNote || '').trim() : '';
    const substitute = meta ? String(meta.SubstituteTeacher || '').trim() : '';
    const storedTeacherId = meta ? String(meta.TeacherID || '').trim() : '';
    const substituteTeacherId = meta ? String(meta.SubstituteTeacherID || '').trim() : '';
    const originalTeacherIdRaw = meta ? String(meta.OriginalTeacherID || '').trim() : '';
    const proxyType = meta ? String(meta.ProxyType || '').trim().toUpperCase() : '';
    const proxyStatus = meta ? String(meta.ProxyStatus || '').trim().toUpperCase() : '';
    const proxyNote = meta ? String(meta.ProxyNote || '').trim() : '';
    const proxyRequestedBy = meta ? String(meta.ProxyRequestedBy || '').trim() : '';
    const proxyRequestedAt = meta ? String(meta.ProxyRequestedAt || '').trim() : '';
    const proxyApprovedBy = meta ? String(meta.ProxyApprovedBy || '').trim() : '';
    const proxyApprovedAt = meta ? String(meta.ProxyApprovedAt || '').trim() : '';
    const cancelledBy = meta ? String(meta.CancelledBy || '').trim() : '';
    const cancelledAt = meta ? String(meta.CancelledAt || '').trim() : '';
    const holidayLockId = meta ? String(meta.HolidayLockID || '').trim() : '';

    // Giáo viên theo lịch cố định của buổi (ưu tiên DayTeachers[dow] nếu lớp nhiều GV)
    const dayTeacherId = dow !== -1 && dayTeachersMap[dow] ? dayTeachersMap[dow] : '';
    const assignedTeacherId = originalTeacherIdRaw || dayTeacherId || defaultClassTeacherId;

    // Giáo viên được phép chấm điểm danh cho buổi này
    const hasActiveDelegation = !!(substituteTeacherId && proxyStatus !== 'REJECTED');
    const isActiveSubstitute = hasActiveDelegation && (proxyType === 'SUBSTITUTE' || !proxyType);
    const isMarkOnlyProxy = hasActiveDelegation && proxyType === 'MARK_ONLY';

    const markerAllowedTeacherId = hasActiveDelegation ? substituteTeacherId : (storedTeacherId || assignedTeacherId);
    const effectiveTeacherId = isActiveSubstitute
      ? substituteTeacherId
      : (storedTeacherId || assignedTeacherId);

    if (isCancelled) {
      cancelledCount++;
    }
    if (isRescheduled || !!customSlotRaw || allowUnlock || isCancelled || hasActiveDelegation) {
      hasOverrides = true;
    }
    if (effectiveIso) {
      if (!minIso || effectiveIso < minIso) minIso = effectiveIso;
      if (!maxIso || effectiveIso > maxIso) maxIso = effectiveIso;
    }

    sessions[s] = {
      sessionNo: s,
      date: effectiveIso ? formatIsoToShortDate_(effectiveIso) : '',
      isoDate: effectiveIso,
      autoIsoDate: autoItem ? autoItem.isoDate : '',
      autoDate: autoItem ? autoItem.date : '',
      dayOfWeek: dow,
      dayLabel: dayLabel,
      startTime: startTime,
      endTime: endTime,
      timeRange: timeRange,
      durationHours: durationHours,
      substitute: substitute,
      teacherId: storedTeacherId,
      assignedTeacherId: assignedTeacherId,
      assignedTeacherName: nameOf(assignedTeacherId),
      effectiveTeacherId: effectiveTeacherId,
      effectiveTeacherName: nameOf(effectiveTeacherId),
      markerAllowedTeacherId: markerAllowedTeacherId,
      substituteTeacherId: substituteTeacherId,
      substituteTeacherName: nameOf(substituteTeacherId) || substitute,
      originalTeacherId: originalTeacherIdRaw || assignedTeacherId,
      originalTeacherName: nameOf(originalTeacherIdRaw || assignedTeacherId),
      proxyType: proxyType,
      proxyStatus: proxyStatus,
      proxyNote: proxyNote,
      proxyRequestedBy: proxyRequestedBy,
      proxyRequestedByName: nameOf(proxyRequestedBy),
      proxyRequestedAt: proxyRequestedAt,
      proxyApprovedBy: proxyApprovedBy,
      proxyApprovedByName: nameOf(proxyApprovedBy),
      proxyApprovedAt: proxyApprovedAt,
      isActiveSubstitute: isActiveSubstitute,
      isMarkOnlyProxy: isMarkOnlyProxy,
      cancelledBy: cancelledBy,
      cancelledByName: nameOf(cancelledBy),
      cancelledAt: cancelledAt,
      holidayLockId: holidayLockId,
      isCustomDate: !!customIso,
      isRescheduled: isRescheduled,
      customTimeSlot: customSlotRaw,
      overrideNote: overrideNote,
      allowUnlock: allowUnlock,
      sessionStatus: sessionStatus,
      isCancelled: isCancelled,
    };
  }

  const orderedSessionNos = [];
  for (let s = 1; s <= totalSessions; s++) {
    orderedSessionNos.push(s);
  }
  orderedSessionNos.sort(function (a, b) {
    const isoA = (sessions[a] && sessions[a].isoDate) || '';
    const isoB = (sessions[b] && sessions[b].isoDate) || '';
    if (isoA && isoB && isoA !== isoB) {
      return isoA < isoB ? -1 : 1;
    }
    if (isoA && !isoB) return -1;
    if (!isoA && isoB) return 1;
    return a - b;
  });

  const displayRange =
    minIso && maxIso
      ? formatIsoToVnDate_(minIso) + ' - ' + formatIsoToVnDate_(maxIso)
      : autoSched.displayRange;

  return {
    configured: autoSched.configured,
    autoStartIso: autoSched.startIso,
    autoEndIso: autoSched.endIso,
    startIso: minIso || autoSched.startIso,
    endIso: maxIso || autoSched.endIso,
    displayRange: displayRange,
    weekdays: autoSched.weekdays,
    dayTimes: autoSched.dayTimes,
    dayTeachers: dayTeachersMap,
    teacherMode: teacherMode,
    scheduleLabel: autoSched.scheduleLabel,
    sessions: sessions,
    orderedSessionNos: orderedSessionNos,
    hasOverrides: hasOverrides,
    cancelledCount: cancelledCount,
    activeSessionCount: Math.max(0, totalSessions - cancelledCount),
  };
}

/**
 * Ghi đè hàng loạt nhiều dòng theo bảng (upsert theo khóa), tối ưu tốc độ trên Google Sheets.
 */
function upsertRecordsBatch_(sheetName, keyFn, records) {
  if (!Array.isArray(records) || records.length === 0) return;

  const headers = APP_CONFIG.HEADERS[sheetName];
  const sheet = getSheet_(sheetName);
  ensureHeaderRow_(sheet, headers);

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const sheetHeaders = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });

  let dataRows = [];
  if (lastRow >= 2) {
    dataRows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  }

  const indexByKey = {};
  for (let i = 0; i < dataRows.length; i++) {
    const obj = {};
    for (let c = 0; c < sheetHeaders.length; c++) {
      const h = sheetHeaders[c];
      if (!h) continue;
      const val = dataRows[i][c];
      obj[h] = val instanceof Date
        ? Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : val;
    }
    const k = keyFn(obj);
    if (k) indexByKey[k] = i;
  }

  let modifiedExisting = false;
  const rowsToAppend = [];
  const appendIndexByKey = {};

  records.forEach(function (rec) {
    const k = keyFn(rec);
    if (!k) return;
    if (indexByKey[k] !== undefined) {
      const rowIdx = indexByKey[k];
      const existingRow = dataRows[rowIdx];
      Object.keys(rec).forEach(function (col) {
        const colIdx = sheetHeaders.indexOf(col);
        if (colIdx !== -1 && rec[col] !== undefined) {
          existingRow[colIdx] = rec[col];
        }
      });
      modifiedExisting = true;
    } else if (appendIndexByKey[k] !== undefined) {
      const appendRow = rowsToAppend[appendIndexByKey[k]];
      Object.keys(rec).forEach(function (col) {
        const colIdx = sheetHeaders.indexOf(col);
        if (colIdx !== -1 && rec[col] !== undefined) {
          appendRow[colIdx] = rec[col];
        }
      });
    } else {
      const newRow = sheetHeaders.map(function (h) {
        return rec[h] !== undefined && rec[h] !== null ? rec[h] : '';
      });
      appendIndexByKey[k] = rowsToAppend.length;
      rowsToAppend.push(newRow);
    }
  });

  if (modifiedExisting && dataRows.length > 0) {
    sheet.getRange(2, 1, dataRows.length, lastCol).setValues(dataRows);
  }
  if (rowsToAppend.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, lastCol).setValues(rowsToAppend);
  }
  invalidateTableCache_(sheetName);
}

/**
 * Khởi tạo dòng tiêu đề và nạp dữ liệu mẫu chuẩn cho cả 4 bảng (chỉ nạp khi bảng còn trống,
 * tuyệt đối không ghi đè dữ liệu thật).
 */
function initDatabase() {
  const results = {};

  // 1. Tạo dòng tiêu đề chuẩn cho cả 4 bảng
  Object.keys(APP_CONFIG.HEADERS).forEach(function (sheetName) {
    const sheet = getSheet_(sheetName);
    const created = ensureHeaderRow_(sheet, APP_CONFIG.HEADERS[sheetName]);
    results[sheetName + '_HEADER'] = created ? 'Đã tạo dòng tiêu đề' : 'Đã có tiêu đề';
  });

  // 2. Dữ liệu mẫu bảng USERS (chỉ nạp nếu chưa có dòng dữ liệu nào)
  if (readTable_(APP_CONFIG.SHEETS.USERS).length === 0) {
    const sampleUsers = [
      {
        UserID: 'USR_ADMIN',
        Username: 'ilingotracu@gmail.com',
        Password: hashPassword_('ilingotracu@gmail.com'),
        FullName: 'Quản trị viên iLINGO',
        Role: APP_CONFIG.ROLES.ADMIN,
        Status: 'ACTIVE',
        Email: 'ilingotracu@gmail.com',
        Phone: '',
        Position: 'Quản lý trung tâm',
        Department: 'Ban quản lý',
        JoinDate: '',
        Note: '',
      },
      {
        UserID: 'USR_GV01',
        Username: 'gv01',
        Password: hashPassword_('123456'),
        FullName: 'Cô Nguyễn Thị Minh Thư',
        Role: APP_CONFIG.ROLES.TEACHER,
        Status: 'ACTIVE',
        Email: '',
        Phone: '',
        Position: 'Giáo viên Việt Nam',
        Department: 'Giảng dạy',
        JoinDate: '',
        Note: '',
      },
      {
        UserID: 'USR_GV02',
        Username: 'gv02',
        Password: hashPassword_('123456'),
        FullName: 'Thầy Trần Quốc Bảo',
        Role: APP_CONFIG.ROLES.TEACHER,
        Status: 'ACTIVE',
        Email: '',
        Phone: '',
        Position: 'Giáo viên Việt Nam',
        Department: 'Giảng dạy',
        JoinDate: '',
        Note: '',
      },
    ];
    sampleUsers.forEach(function (u) {
      appendRecord_(APP_CONFIG.SHEETS.USERS, u);
    });
    results.USERS_SEED = 'Đã nạp ' + sampleUsers.length + ' tài khoản mẫu';
  }

  // 3. Dữ liệu mẫu bảng CLASSES
  if (readTable_(APP_CONFIG.SHEETS.CLASSES).length === 0) {
    const sampleClasses = [
      {
        ClassID: 'CLS_ST01',
        ClassName: 'Starters 1 (T2-T4-T6)',
        TeacherID: 'USR_GV01',
        Schedule: '17:30 - 19:00 (T2, T4, T6)',
        Room: 'Phòng 101',
        Status: 'ACTIVE',
        Course: '1',
        OpeningDate: '07/12/2026 - 29/01/2027',
        CourseBook: 'Super Minds Starter',
        TotalSessions: 24,
        SessionsPerWeek: 3,
      },
      {
        ClassID: 'CLS_MV01',
        ClassName: 'Movers 1 (T3-T5-T7)',
        TeacherID: 'USR_GV01',
        Schedule: '17:30 - 19:00 (T3, T5, T7)',
        Room: 'Phòng 102',
        Status: 'ACTIVE',
        Course: '1',
        OpeningDate: '08/12/2026 - 30/01/2027',
        CourseBook: 'Super Minds 2',
        TotalSessions: 24,
        SessionsPerWeek: 3,
      },
      {
        ClassID: 'CLS_IE01',
        ClassName: 'IELTS Foundation (T2-T4-T6)',
        TeacherID: 'USR_GV02',
        Schedule: '19:15 - 20:45 (T2, T4, T6)',
        Room: 'Phòng 201',
        Status: 'ACTIVE',
        Course: '1',
        OpeningDate: '14/12/2026 - 20/01/2027',
        CourseBook: 'Mindset for IELTS',
        TotalSessions: 16,
        SessionsPerWeek: 3,
      },
    ];
    sampleClasses.forEach(function (c) {
      appendRecord_(APP_CONFIG.SHEETS.CLASSES, c);
    });
    results.CLASSES_SEED = 'Đã nạp ' + sampleClasses.length + ' lớp học mẫu';
  }

  // 4. Dữ liệu mẫu bảng STUDENTS
  if (readTable_(APP_CONFIG.SHEETS.STUDENTS).length === 0) {
    const sampleStudents = [
      { StudentID: 'STU_001', FullName: 'Nguyễn Minh Anh', DOB: '2017-04-12', ParentPhone: '0909111222', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_002', FullName: 'Trần Gia Huy', DOB: '2017-08-25', ParentPhone: '0909111333', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_003', FullName: 'Lê Ngọc Hân', DOB: '2016-11-03', ParentPhone: '0909111444', ClassID: 'CLS_ST01', Status: 'ACTIVE' },
      { StudentID: 'STU_004', FullName: 'Phạm Hoàng Nam', DOB: '2015-02-19', ParentPhone: '0918222333', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_005', FullName: 'Võ Thị Bảo Trâm', DOB: '2015-07-08', ParentPhone: '0918222444', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_006', FullName: 'Huỳnh Tấn Phát', DOB: '2015-10-30', ParentPhone: '0918222555', ClassID: 'CLS_MV01', Status: 'ACTIVE' },
      { StudentID: 'STU_007', FullName: 'Đặng Khánh Linh', DOB: '2011-03-15', ParentPhone: '0939333444', ClassID: 'CLS_IE01', Status: 'ACTIVE' },
      { StudentID: 'STU_008', FullName: 'Bùi Đức Thịnh', DOB: '2010-09-21', ParentPhone: '0939333555', ClassID: 'CLS_IE01', Status: 'ACTIVE' },
    ];
    sampleStudents.forEach(function (s) {
      appendRecord_(APP_CONFIG.SHEETS.STUDENTS, s);
    });
    results.STUDENTS_SEED = 'Đã nạp ' + sampleStudents.length + ' học viên mẫu';
  }

  // 5. Dữ liệu mẫu bảng ATTENDANCE (1 buổi điểm danh mẫu ngày hôm nay cho lớp CLS_ST01)
  if (readTable_(APP_CONFIG.SHEETS.ATTENDANCE).length === 0) {
    const today = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd');
    const nowStr = Utilities.formatDate(new Date(), APP_CONFIG.TIMEZONE, 'yyyy-MM-dd HH:mm:ss');
    const sampleAttendance = [
      { AttendanceID: 'ATT_SAMPLE_01', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_001', Status: APP_CONFIG.ATTENDANCE_STATUS.PRESENT, Note: '', MarkedBy: 'USR_GV01', Timestamp: nowStr },
      { AttendanceID: 'ATT_SAMPLE_02', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_002', Status: APP_CONFIG.ATTENDANCE_STATUS.LATE, Note: 'Đến trễ 10 phút', MarkedBy: 'USR_GV01', Timestamp: nowStr },
      { AttendanceID: 'ATT_SAMPLE_03', Date: today, ClassID: 'CLS_ST01', StudentID: 'STU_003', Status: APP_CONFIG.ATTENDANCE_STATUS.EXCUSED, Note: 'Phụ huynh xin phép nghỉ', MarkedBy: 'USR_GV01', Timestamp: nowStr },
    ];
    sampleAttendance.forEach(function (a) {
      appendRecord_(APP_CONFIG.SHEETS.ATTENDANCE, a);
    });
    results.ATTENDANCE_SEED = 'Đã nạp ' + sampleAttendance.length + ' bản ghi điểm danh mẫu';
  }

  // Tự căn chỉnh độ rộng cột cho dễ nhìn
  Object.keys(APP_CONFIG.HEADERS).forEach(function (sheetName) {
    const sheet = getSheet_(sheetName);
    const colCount = APP_CONFIG.HEADERS[sheetName].length;
    sheet.autoResizeColumns(1, colCount);
  });

  return { ok: true, data: results };
}

/**
 * Đảm bảo cơ sở dữ liệu đã được khởi tạo trước khi đăng nhập lần đầu,
 * và tự động chuyển tài khoản quản trị mặc định sang ilingotracu@gmail.com (chỉ chạy 1 lần).
 */
function ensureUsersReady_() {
  const props = PropertiesService.getScriptProperties();
  if (
    props.getProperty('MIGRATED_ADMIN_ILINGOTRACU_V1') === '1' &&
    props.getProperty('MIGRATED_ADMIN_NAME_ILINGO_V3') === '1'
  ) {
    if (readTable_(APP_CONFIG.SHEETS.USERS).length > 0) {
      return;
    }
  }

  const userSheet = getSheet_(APP_CONFIG.SHEETS.USERS);
  if (userSheet.getLastRow() < 2) {
    initDatabase();
  }

  if (props.getProperty('MIGRATED_ADMIN_ILINGOTRACU_V1') !== '1') {
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      if (props.getProperty('MIGRATED_ADMIN_ILINGOTRACU_V1') !== '1') {
        const users = readTable_(APP_CONFIG.SHEETS.USERS);
        const targetUsername = 'ilingotracu@gmail.com';
        const alreadyExists = users.some(function (u) {
          return String(u.Username || '').trim().toLowerCase() === targetUsername;
        });

        if (!alreadyExists) {
          const defaultAdmin = users.find(function (u) {
            return (
              String(u.Username || '').trim().toLowerCase() === 'admin' &&
              String(u.Role || '').trim().toUpperCase() === APP_CONFIG.ROLES.ADMIN
            );
          });

          if (defaultAdmin) {
            updateCellByRow_(APP_CONFIG.SHEETS.USERS, defaultAdmin._rowIndex, 'Username', targetUsername);
            updateCellByRow_(APP_CONFIG.SHEETS.USERS, defaultAdmin._rowIndex, 'Password', hashPassword_(targetUsername));
            updateCellByRow_(APP_CONFIG.SHEETS.USERS, defaultAdmin._rowIndex, 'FullName', 'Quản trị viên iLINGO');
            updateCellByRow_(APP_CONFIG.SHEETS.USERS, defaultAdmin._rowIndex, 'Status', 'ACTIVE');
          } else {
            appendRecord_(APP_CONFIG.SHEETS.USERS, {
              UserID: 'USR_ADMIN',
              Username: targetUsername,
              Password: hashPassword_(targetUsername),
              FullName: 'Quản trị viên iLINGO',
              Role: APP_CONFIG.ROLES.ADMIN,
              Status: 'ACTIVE',
            });
          }
        }

        props.setProperty('MIGRATED_ADMIN_ILINGOTRACU_V1', '1');
      }
    } finally {
      lock.releaseLock();
    }
  }

  // Đồng bộ tên hiển thị Quản trị viên cũ ("Quản trị viên iLingGO Trà Cú") sang "Quản trị viên iLINGO" (chạy 1 lần)
  if (props.getProperty('MIGRATED_ADMIN_NAME_ILINGO_V3') !== '1') {
    const lock2 = LockService.getScriptLock();
    lock2.waitLock(10000);
    try {
      if (props.getProperty('MIGRATED_ADMIN_NAME_ILINGO_V3') !== '1') {
        const allUsers = readTable_(APP_CONFIG.SHEETS.USERS, true);
        allUsers.forEach(function (u) {
          const name = String(u.FullName || '').trim();
          const lower = name.toLowerCase();
          if (lower.indexOf('trà cú') !== -1 || name.indexOf('iLingGO') !== -1) {
            const cleaned = name
              .replace(/iLingGO\s*Trà\s*Cú/gi, 'iLINGO')
              .replace(/iLINGO\s*Trà\s*Cú/gi, 'iLINGO')
              .replace(/\s*Trà\s*Cú/gi, '')
              .replace(/iLingGO/g, 'iLINGO')
              .replace(/\s+/g, ' ')
              .trim();
            updateCellByRow_(
              APP_CONFIG.SHEETS.USERS,
              u._rowIndex,
              'FullName',
              cleaned || 'Quản trị viên iLINGO'
            );
          }
        });
        props.setProperty('MIGRATED_ADMIN_NAME_ILINGO_V3', '1');
      }
    } finally {
      lock2.releaseLock();
    }
  }
}

/**
 * Đọc toàn bộ bảng thành mảng object theo dòng tiêu đề (dòng 1).
 * Dùng cache RAM + CacheService (120s) để tăng tốc tải gấp 5–10 lần, tự hủy cache mỗi khi ghi.
 */
function readTable_(sheetName, skipCache) {
  if (!skipCache && _memTableCache_[sheetName]) {
    return _memTableCache_[sheetName];
  }

  const cacheKey = tableCacheKey_(sheetName);
  if (!skipCache) {
    try {
      const cachedJson = CacheService.getScriptCache().get(cacheKey);
      if (cachedJson) {
        const parsed = JSON.parse(cachedJson);
        _memTableCache_[sheetName] = parsed;
        return parsed;
      }
    } catch (_e) {}
  }

  const sheet = getSheet_(sheetName);
  const values = sheet.getDataRange().getValues();
  if (!values || values.length < 2) {
    _memTableCache_[sheetName] = [];
    return [];
  }

  const headers = values[0].map(function (h) {
    return String(h || '').trim();
  });

  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const isEmpty = row.every(function (cell) {
      return cell === '' || cell === null || cell === undefined;
    });
    if (isEmpty) continue;

    const obj = { _rowIndex: i + 1 };
    for (let c = 0; c < headers.length; c++) {
      const header = headers[c];
      if (!header) continue;
      const val = row[c];
      obj[header] = val instanceof Date
        ? Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : val;
    }
    rows.push(obj);
  }

  _memTableCache_[sheetName] = rows;
  try {
    const serialized = JSON.stringify(rows);
    if (serialized.length < 95000) {
      CacheService.getScriptCache().put(cacheKey, serialized, TABLE_CACHE_TTL_SECONDS);
    }
  } catch (_e) {}

  return rows;
}

/**
 * Thêm một dòng mới dựa theo danh sách cột chuẩn trong APP_CONFIG.HEADERS.
 */
function appendRecord_(sheetName, record) {
  const sheet = getSheet_(sheetName);
  const headers = APP_CONFIG.HEADERS[sheetName];
  ensureHeaderRow_(sheet, headers);

  const lastCol = sheet.getLastColumn();
  const sheetHeaders = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });

  const row = sheetHeaders.map(function (col) {
    return record[col] !== undefined && record[col] !== null ? record[col] : '';
  });
  sheet.appendRow(row);
  invalidateTableCache_(sheetName);
  return record;
}

/**
 * Cập nhật một ô cụ thể theo số dòng (_rowIndex) và tên cột.
 */
function updateCellByRow_(sheetName, rowIndex, columnName, newValue) {
  const sheet = getSheet_(sheetName);
  if (APP_CONFIG.HEADERS[sheetName]) {
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS[sheetName]);
  }
  const headers = sheet
    .getRange(1, 1, 1, sheet.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return String(h).trim();
    });
  const colIdx = headers.indexOf(columnName);
  if (colIdx === -1) {
    throw new Error('Không tìm thấy cột ' + columnName + ' trong bảng ' + sheetName);
  }
  sheet.getRange(rowIndex, colIdx + 1).setValue(newValue);
  invalidateTableCache_(sheetName);
}

/**
 * Cập nhật nhiều cột của cùng một dòng chỉ trong 1 lần ghi duy nhất (nhanh gấp ~8 lần so với ghi từng ô).
 */
function updateRowByIndex_(sheetName, rowIndex, updatesObj) {
  const sheet = getSheet_(sheetName);
  if (APP_CONFIG.HEADERS[sheetName]) {
    ensureHeaderRow_(sheet, APP_CONFIG.HEADERS[sheetName]);
  }
  const lastCol = sheet.getLastColumn();
  const headers = sheet
    .getRange(1, 1, 1, lastCol)
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });

  const rowRange = sheet.getRange(rowIndex, 1, 1, lastCol);
  const rowVals = rowRange.getValues()[0];

  Object.keys(updatesObj || {}).forEach(function (col) {
    const colIdx = headers.indexOf(col);
    if (colIdx !== -1 && updatesObj[col] !== undefined) {
      rowVals[colIdx] = updatesObj[col];
    }
  });

  rowRange.setValues([rowVals]);
  invalidateTableCache_(sheetName);
}

/**
 * Xóa một dòng theo _rowIndex và tự động làm mới cache bảng.
 */
function deleteRowByIndex_(sheetName, rowIndex) {
  getSheet_(sheetName).deleteRow(rowIndex);
  invalidateTableCache_(sheetName);
}

/**
 * Xóa tất cả các dòng thỏa điều kiện predicateFn(rowObj) trong một bảng.
 * Gom các dòng liền kề và xóa từ dưới lên để giữ đúng chỉ số dòng và tối ưu tốc độ.
 */
function deleteRowsByPredicate_(sheetName, predicateFn) {
  const sheet = getSheet_(sheetName);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const lastCol = sheet.getLastColumn();
  if (lastCol < 1) return 0;

  const values = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = values[0].map(function (h) {
    return String(h || '').trim();
  });

  const rowsToDelete = [];
  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const isEmpty = row.every(function (cell) {
      return cell === '' || cell === null || cell === undefined;
    });
    if (isEmpty) continue;
    const obj = { _rowIndex: i + 1 };
    for (let c = 0; c < headers.length; c++) {
      const h = headers[c];
      if (!h) continue;
      const val = row[c];
      obj[h] = val instanceof Date
        ? Utilities.formatDate(val, APP_CONFIG.TIMEZONE, 'yyyy-MM-dd')
        : val;
    }
    if (predicateFn(obj)) {
      rowsToDelete.push(i + 1);
    }
  }

  if (rowsToDelete.length === 0) return 0;

  let idx = rowsToDelete.length - 1;
  while (idx >= 0) {
    const endRow = rowsToDelete[idx];
    let startRow = endRow;
    while (idx > 0 && rowsToDelete[idx - 1] === startRow - 1) {
      idx--;
      startRow = rowsToDelete[idx];
    }
    sheet.deleteRows(startRow, endRow - startRow + 1);
    idx--;
  }

  invalidateTableCache_(sheetName);
  return rowsToDelete.length;
}

/**
 * Sinh mã ID đơn giản theo tiền tố + timestamp.
 */
function generateId_(prefix) {
  const now = Utilities.formatDate(
    new Date(),
    APP_CONFIG.TIMEZONE,
    'yyyyMMddHHmmss'
  );
  const rand = Math.floor(100 + Math.random() * 900);
  return prefix + '_' + now + '_' + rand;
}
