"""
Chụp ảnh màn hình thực tế từ giao diện nguồn src/frontend/ của ứng dụng iLINGO
bằng Microsoft Edge Headless (2x HiDPI) kèm khung khoanh tròn đỏ & số thứ tự bước
neo chính xác tuyệt đối vào tọa độ phần tử DOM (getBoundingClientRect).
"""
import os
import re
import json
import subprocess
from PIL import Image

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT, "docs", "images", "guide")
WORK_DIR = os.path.join(ROOT, "docs", "images", "_render_tmp")
EDGE_EXE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"

os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(WORK_DIR, exist_ok=True)


def read_text(rel_path):
    with open(os.path.join(ROOT, rel_path), "r", encoding="utf-8") as f:
        return f.read()


def resolve_includes(html_text):
    def repl(m):
        target = m.group(1)
        rel = os.path.join("src", target + ".html")
        return read_text(rel)

    return re.sub(r"<\?!=\s*include\(['\"]([^'\"]+)['\"]\);\s*\?>", repl, html_text)


OFFLINE_PATCH_CSS = r"""
<style>
  *, *::before, *::after {
    animation: none !important;
    transition: none !important;
  }
  :root {
    --hk-font: 'Segoe UI', system-ui, -apple-system, sans-serif !important;
  }
  body {
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif !important;
    overflow: hidden;
  }
  .bi {
    display: inline-block;
    font-style: normal;
    font-weight: 700;
    line-height: 1;
    vertical-align: -0.05em;
  }
  .bi-list::before { content: "☰"; }
  .bi-geo-alt-fill::before { content: "📍"; font-size: 0.9em; }
  .bi-box-arrow-right::before { content: "↪"; }
  .bi-people-fill::before, .bi-people::before { content: "👥"; font-size: 0.9em; }
  .bi-person-fill::before, .bi-person::before, .bi-person-plus::before { content: "👤"; font-size: 0.9em; }
  .bi-person-check::before, .bi-person-check-fill::before { content: "✓"; }
  .bi-person-badge::before, .bi-person-badge-fill::before { content: "🪪"; font-size: 0.9em; }
  .bi-person-x::before { content: "✕"; }
  .bi-calendar-event::before, .bi-calendar2-week::before, .bi-calendar-check::before, .bi-calendar2-check-fill::before { content: "📅"; font-size: 0.9em; }
  .bi-calendar-x::before, .bi-calendar-x-fill::before { content: "✖"; }
  .bi-calendar-plus::before, .bi-calendar-plus-fill::before, .bi-plus-circle::before, .bi-plus-lg::before { content: "+"; }
  .bi-unlock::before, .bi-unlock-fill::before { content: "🔓"; font-size: 0.88em; }
  .bi-lock-fill::before { content: "🔒"; font-size: 0.85em; }
  .bi-shield-check::before { content: "🛡"; font-size: 0.9em; }
  .bi-check-circle-fill::before, .bi-check2-all::before { content: "✓"; }
  .bi-x-lg::before { content: "✕"; }
  .bi-copy::before { content: "⧉"; }
  .bi-info-circle::before, .bi-info-circle-fill::before { content: "ℹ"; }
  .bi-exclamation-circle-fill::before, .bi-exclamation-triangle-fill::before { content: "⚠"; }
  .bi-arrow-counterclockwise::before { content: "↺"; }
  .bi-arrow-left-right::before { content: "⇄"; }
  .bi-sliders::before { content: "⚙"; }
  .bi-download::before, .bi-file-earmark-excel::before { content: "⬇"; }
  .bi-save::before, .bi-floppy::before { content: "💾"; font-size: 0.9em; }
  .bi-grid-3x3::before, .bi-grid-3x3-gap::before, .bi-table::before { content: "▦"; }
  .bi-phone::before { content: "📱"; font-size: 0.88em; }
  .bi-card-checklist::before { content: "☑"; }
  .bi-house-door::before, .bi-speedometer2::before { content: "⌂"; }
  .bi-mortarboard::before, .bi-journal-bookmark::before, .bi-book::before { content: "📘"; font-size: 0.88em; }
  .bi-bar-chart-line::before, .bi-graph-up::before { content: "📊"; font-size: 0.88em; }
  .bi-eye::before { content: "👁"; font-size: 0.88em; }

  #guide-annot-layer {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 999999;
  }
  .guide-badge {
    position: fixed;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: #DC2626;
    color: #FFFFFF;
    font-family: 'Segoe UI', sans-serif;
    font-size: 12.5px;
    font-weight: 700;
    padding: 4px 10px 4px 5px;
    border-radius: 999px;
    box-shadow: 0 3px 10px rgba(220, 38, 38, 0.42), 0 0 0 2.5px #FFFFFF;
    z-index: 1000000;
    white-space: nowrap;
    line-height: 1.2;
  }
  .guide-badge__num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 21px;
    height: 21px;
    border-radius: 50%;
    background: #FFFFFF;
    color: #DC2626;
    font-size: 12.5px;
    font-weight: 800;
    flex-shrink: 0;
  }
  .guide-ring {
    position: fixed;
    border: 3px solid #DC2626;
    border-radius: 13px;
    background: rgba(220, 38, 38, 0.055);
    box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.95), 0 3px 12px rgba(220, 38, 38, 0.22);
    z-index: 999998;
    pointer-events: none;
  }
  .guide-ring--oval {
    border-radius: 999px;
  }
</style>
"""


MOCK_HARNESS_JS = r"""
<script>
(function () {
  const MOCK_USERS = [
    { UserID: 'USR_ADMIN', Username: 'ilingotracu@gmail.com', FullName: 'BPTV - Quản trị viên', Role: 'ADMIN', Status: 'ACTIVE', Position: 'Bộ phận Tư vấn', Email: 'ilingotracu@gmail.com', Phone: '0912345678' },
    { UserID: 'USR_NAVINE', Username: 'navine', FullName: 'Ms NaVine', Role: 'TEACHER', Status: 'ACTIVE', Position: 'Giáo viên tiếng Anh', Email: 'navine@ilingo.vn', Phone: '0901234567' },
    { UserID: 'USR_SANUMI', Username: 'sanumi', FullName: 'Ms Sanumi', Role: 'TEACHER', Status: 'ACTIVE', Position: 'Giáo viên tiếng Anh', Email: 'sanumi@ilingo.vn', Phone: '0907654321' },
    { UserID: 'USR_BAO', Username: 'gv_bao', FullName: 'Thầy Trần Quốc Bảo', Role: 'TEACHER', Status: 'ACTIVE', Position: 'Giáo viên Việt Nam', Email: 'bao@ilingo.vn', Phone: '0908889999' },
    { UserID: 'USR_THU', Username: 'gv_thu', FullName: 'Cô Nguyễn Thị Minh Thư', Role: 'TEACHER', Status: 'ACTIVE', Position: 'Giáo viên Việt Nam', Email: 'thu@ilingo.vn', Phone: '0903334444' }
  ];

  const STUDENTS_STARTERS = [
    { index: 1, StudentID: 'ST01', FullName: 'Nguyễn Minh Khang', ParentPhone: '0912 345 678', Note: 'Học tốt phát âm', marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Có mặt', 4: 'Đi trễ', 5: 'Có mặt' } },
    { index: 2, StudentID: 'ST02', FullName: 'Trần Ngọc Bảo Hân', ParentPhone: '0987 654 321', Note: '', marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Vắng có phép', 4: 'Có mặt', 5: 'Có mặt' } },
    { index: 3, StudentID: 'ST03', FullName: 'Lê Hoàng Gia Bảo', ParentPhone: '0938 112 233', Note: 'Cần kèm thêm từ vựng', marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Có mặt', 4: 'Có mặt', 5: 'Có mặt' } },
    { index: 4, StudentID: 'ST04', FullName: 'Phạm Thùy Dương', ParentPhone: '0909 445 566', Note: '', marks: { 1: 'Có mặt', 2: 'Vắng không phép', 3: 'Có mặt', 4: 'Có mặt', 5: 'Có mặt' } },
    { index: 5, StudentID: 'ST05', FullName: 'Thạch Minh Quân', ParentPhone: '0977 889 900', Note: '', marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Có mặt', 4: 'Có mặt', 5: 'Đi trễ' } },
    { index: 6, StudentID: 'ST06', FullName: 'Võ Thị Thảo Vy', ParentPhone: '0944 223 344', Note: '', marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Có mặt', 4: 'Có mặt', 5: 'Có mặt' } }
  ];

  function buildStartersSessions() {
    const dates = [
      [1, '14/12', '2026-12-14', 1, 'T2', '17:45', '19:15', 'USR_NAVINE', 'Ms NaVine'],
      [2, '20/12', '2026-12-20', 0, 'CN', '08:30', '10:00', 'USR_SANUMI', 'Ms Sanumi'],
      [3, '21/12', '2026-12-21', 1, 'T2', '17:45', '19:15', 'USR_NAVINE', 'Ms NaVine'],
      [4, '27/12', '2026-12-27', 0, 'CN', '08:30', '10:00', 'USR_SANUMI', 'Ms Sanumi'],
      [5, '28/12', '2026-12-28', 1, 'T2', '17:45', '19:15', 'USR_NAVINE', 'Ms NaVine'],
      [6, '03/01', '2027-01-03', 0, 'CN', '08:30', '10:00', 'USR_SANUMI', 'Ms Sanumi'],
      [7, '04/01', '2027-01-04', 1, 'T2', '17:45', '19:15', 'USR_NAVINE', 'Ms NaVine'],
      [8, '10/01', '2027-01-10', 0, 'CN', '08:30', '10:00', 'USR_SANUMI', 'Ms Sanumi'],
      [9, '11/01', '2027-01-11', 1, 'T2', '17:45', '19:15', 'USR_NAVINE', 'Ms NaVine'],
      [10, '17/01', '2027-01-17', 0, 'CN', '08:30', '10:00', 'USR_SANUMI', 'Ms Sanumi']
    ];
    const map = {};
    dates.forEach(([s, d, iso, dow, dl, st, en, tid, tname]) => {
      map[s] = {
        sessionNo: s, date: d, isoDate: iso, autoIsoDate: iso, autoDate: d,
        dayOfWeek: dow, dayLabel: dl, startTime: st, endTime: en,
        timeRange: st + '-' + en, durationHours: 1.5, substitute: '',
        teacherId: s <= 5 ? tid : '', assignedTeacherId: tid, assignedTeacherName: tname,
        effectiveTeacherId: tid, effectiveTeacherName: tname, markerAllowedTeacherId: tid,
        substituteTeacherId: '', substituteTeacherName: '', originalTeacherId: tid, originalTeacherName: tname,
        proxyType: '', proxyStatus: '', proxyNote: '', isActiveSubstitute: false, isMarkOnlyProxy: false,
        isCustomDate: false, isRescheduled: false, allowUnlock: false, isCancelled: false, overrideNote: ''
      };
    });
    return map;
  }

  function buildMoversSessions(mode) {
    const base = [
      [1, '14/12', '2026-12-14', 1, 'T2'],
      [2, '16/12', '2026-12-16', 3, 'T4'],
      [3, '21/12', '2026-12-21', 1, 'T2'],
      [4, '23/12', '2026-12-23', 3, 'T4'],
      [5, '28/12', '2026-12-28', 1, 'T2'],
      [6, '30/12', '2026-12-30', 3, 'T4'],
      [7, '04/01', '2027-01-04', 1, 'T2'],
      [8, '06/01', '2027-01-06', 3, 'T4'],
      [9, '11/01', '2027-01-11', 1, 'T2'],
      [10, '13/01', '2027-01-13', 3, 'T4']
    ];
    const map = {};
    base.forEach(([s, d, iso, dow, dl]) => {
      map[s] = {
        sessionNo: s, date: d, isoDate: iso, autoIsoDate: iso, autoDate: d,
        dayOfWeek: dow, dayLabel: dl, startTime: '17:45', endTime: '19:15',
        timeRange: '17:45-19:15', durationHours: 1.5, substitute: '',
        teacherId: s <= 4 ? 'USR_NAVINE' : '', assignedTeacherId: 'USR_NAVINE', assignedTeacherName: 'Ms NaVine',
        effectiveTeacherId: 'USR_NAVINE', effectiveTeacherName: 'Ms NaVine', markerAllowedTeacherId: 'USR_NAVINE',
        substituteTeacherId: '', substituteTeacherName: '', originalTeacherId: 'USR_NAVINE', originalTeacherName: 'Ms NaVine',
        proxyType: '', proxyStatus: '', proxyNote: '', isActiveSubstitute: false, isMarkOnlyProxy: false,
        isCustomDate: false, isRescheduled: false, allowUnlock: false, isCancelled: false, overrideNote: ''
      };
    });
    if (mode === 'delegated_bao') {
      map[5].substitute = 'Thầy Trần Quốc Bảo';
      map[5].substituteTeacherId = 'USR_BAO';
      map[5].substituteTeacherName = 'Thầy Trần Quốc Bảo';
      map[5].effectiveTeacherId = 'USR_BAO';
      map[5].effectiveTeacherName = 'Thầy Trần Quốc Bảo';
      map[5].markerAllowedTeacherId = 'USR_BAO';
      map[5].proxyType = 'SUBSTITUTE';
      map[5].proxyStatus = 'APPROVED';
      map[5].proxyNote = 'Ms NaVine xin nghỉ phép có báo trước';
      map[5].isActiveSubstitute = true;
    }
    if (mode === 'midweek_makeup') {
      map[5].isCancelled = true;
      map[5].sessionStatus = 'CANCELLED';
      map[5].overrideNote = 'GV có việc bận gia đình';
      map[5].cancelledByName = 'BPTV - Quản trị viên';
      map[11] = {
        sessionNo: 11, date: '31/12', isoDate: '2026-12-31', autoIsoDate: '2027-01-18', autoDate: '18/01',
        dayOfWeek: 4, dayLabel: 'T5', startTime: '17:45', endTime: '19:15',
        timeRange: '17:45-19:15', durationHours: 1.5, substitute: '',
        teacherId: '', assignedTeacherId: 'USR_NAVINE', assignedTeacherName: 'Ms NaVine',
        effectiveTeacherId: 'USR_NAVINE', effectiveTeacherName: 'Ms NaVine', markerAllowedTeacherId: 'USR_NAVINE',
        substituteTeacherId: '', substituteTeacherName: '', originalTeacherId: 'USR_NAVINE', originalTeacherName: 'Ms NaVine',
        proxyType: '', proxyStatus: '', proxyNote: '', isActiveSubstitute: false, isMarkOnlyProxy: false,
        isCustomDate: true, isRescheduled: true, allowUnlock: false, isCancelled: false,
        overrideNote: 'Bù Buổi 5 (nghỉ 28/12) — BGĐ đã duyệt'
      };
    }
    return map;
  }

  function drawAnnotations(items, bounds) {
    const old = document.getElementById('guide-annot-layer');
    if (old) old.remove();
    const layer = document.createElement('div');
    layer.id = 'guide-annot-layer';
    document.body.appendChild(layer);

    const minX = (bounds ? bounds[0] : 0) + 10;
    const minY = (bounds ? bounds[1] : 0) + 10;
    const maxX = (bounds ? bounds[2] : window.innerWidth) - 10;
    const maxY = (bounds ? bounds[3] : window.innerHeight) - 10;

    items.forEach((it) => {
      let rect = null;
      if (it.selectors && Array.isArray(it.selectors)) {
        const rects = it.selectors.map((sel) => {
          const el = document.querySelector(sel);
          return el ? el.getBoundingClientRect() : null;
        }).filter((r) => r && r.width > 0 && r.height > 0);
        if (rects.length) {
          const left = Math.min(...rects.map((r) => r.left));
          const top = Math.min(...rects.map((r) => r.top));
          const right = Math.max(...rects.map((r) => r.right));
          const bottom = Math.max(...rects.map((r) => r.bottom));
          rect = { left, top, right, bottom, width: right - left, height: bottom - top };
        }
      } else if (it.selector) {
        const el = document.querySelector(it.selector);
        if (el) rect = el.getBoundingClientRect();
      }
      if (!rect || rect.width === 0 || rect.height === 0) return;

      const pad = it.pad !== undefined ? it.pad : 5;
      const ring = document.createElement('div');
      ring.className = 'guide-ring' + (it.oval ? ' guide-ring--oval' : '');
      ring.style.left = (rect.left - pad) + 'px';
      ring.style.top = (rect.top - pad) + 'px';
      ring.style.width = (rect.width + pad * 2) + 'px';
      ring.style.height = (rect.height + pad * 2) + 'px';
      layer.appendChild(ring);

      const badge = document.createElement('div');
      badge.className = 'guide-badge';
      badge.innerHTML = `<span class="guide-badge__num">${it.num}</span><span>${it.label}</span>`;
      layer.appendChild(badge);

      const bRect = badge.getBoundingClientRect();
      let bx = rect.left - pad;
      let by = rect.top - pad - bRect.height - 6;
      if (it.pos === 'bottom') {
        by = rect.bottom + pad + 6;
      } else if (it.pos === 'right') {
        bx = rect.right + pad + 8;
        by = rect.top + (rect.height - bRect.height) / 2;
      } else if (it.pos === 'left') {
        bx = rect.left - pad - bRect.width - 8;
        by = rect.top + (rect.height - bRect.height) / 2;
      } else if (it.pos === 'top-right') {
        bx = rect.right + pad - bRect.width;
        by = rect.top - pad - bRect.height - 6;
      } else if (it.pos === 'bottom-right') {
        bx = rect.right + pad - bRect.width;
        by = rect.bottom + pad + 6;
      } else if (it.pos === 'center-top') {
        bx = rect.left + (rect.width - bRect.width) / 2;
        by = rect.top - pad - bRect.height - 6;
      }
      if (it.dx) bx += it.dx;
      if (it.dy) by += it.dy;
      bx = Math.max(minX, Math.min(maxX - bRect.width, bx));
      by = Math.max(minY, Math.min(maxY - bRect.height, by));
      badge.style.left = bx + 'px';
      badge.style.top = by + 'px';
    });
  }

  window.__runGuideScene = async function (sceneName, cropBox) {
    const boot = document.getElementById('screen-boot');
    const login = document.getElementById('screen-login');
    const appShell = document.getElementById('screen-app');
    if (boot) boot.classList.add('hidden');
    if (login) login.classList.add('hidden');
    if (appShell) appShell.classList.remove('hidden');

    const isNavineView = sceneName === 'fig1_2_gv_diem_danh_2gv' || sceneName === 'fig2_2_gv_gui_nho_day_the';
    const isBaoView = sceneName === 'fig2_3_gv_day_the_va_duyet_cong';
    const curUser = isNavineView ? MOCK_USERS[1] : isBaoView ? MOCK_USERS[3] : MOCK_USERS[0];

    App.state.token = 'MOCK_TOKEN';
    App.state.user = curUser;
    App.state.users = MOCK_USERS;
    App.state.teacherDirectory = MOCK_USERS;
    App.state.serverToday = { iso: '2026-12-28', shortStr: '28/12', displayStr: '28/12/2026' };

    const startersCls = {
      ClassID: 'CLS_ST05', ClassName: 'Starters 05', TeacherID: 'USR_NAVINE', TeacherMode: 'MULTI',
      DayTeachers: { 1: 'USR_NAVINE', 0: 'USR_SANUMI' }, AssignedTeacherIds: ['USR_NAVINE', 'USR_SANUMI'],
      TeacherName: 'Ms NaVine (T2) • Ms Sanumi (CN)', Schedule: 'T2 (17:45-19:15), CN (08:30-10:00)',
      Room: 'Phòng 02', Status: 'ACTIVE', Course: 'Starters K12', OpeningDate: '14/12/2026 - 17/01/2027',
      CourseBook: 'Super Minds 1', TotalSessions: 10, SessionsPerWeek: 2, StudentCount: 6
    };

    const isMidweekResult = sceneName === 'fig3_3_bang_diem_danh_sau_chen_bu';
    const moversTotal = isMidweekResult ? 11 : 10;
    const moversSessions = buildMoversSessions(isBaoView ? 'delegated_bao' : isMidweekResult ? 'midweek_makeup' : 'normal');
    const moversCls = {
      ClassID: 'CLS_MV08', ClassName: 'Movers 08', TeacherID: 'USR_NAVINE', TeacherMode: 'SINGLE',
      DayTeachers: {}, AssignedTeacherIds: ['USR_NAVINE'], TeacherName: 'Ms NaVine',
      Schedule: '17:45 - 19:15 (T2, T4)', Room: 'Phòng 03', Status: 'ACTIVE', Course: 'Movers K08',
      OpeningDate: '14/12/2026 - 13/01/2027', CourseBook: 'Fun for Movers', TotalSessions: moversTotal,
      SessionsPerWeek: 2, StudentCount: 6,
      IsDelegatedOnly: isBaoView, DelegatedSessionNos: isBaoView ? [5] : []
    };

    const moversStudents = STUDENTS_STARTERS.map((s) => ({
      ...s,
      ParentPhone: isBaoView ? '' : s.ParentPhone,
      Note: isBaoView ? '' : s.Note,
      marks: { 1: 'Có mặt', 2: 'Có mặt', 3: 'Có mặt', 4: 'Có mặt' }
    }));

    const startersGrid = {
      serverTodayIso: '2026-12-28', serverTodayShort: '28/12', serverTodayDisplay: '28/12/2026',
      classInfo: startersCls, totalSessions: 10, sessionsPerWeek: 2, scheduleConfigured: true,
      openingStartIso: '2026-12-14', openingEndIso: '2027-01-17', scheduleLabel: 'T2, CN',
      hasOverrides: false, cancelledCount: 0, activeSessionCount: 10,
      isDelegatedOnly: false, delegatedSessionNos: [],
      sessions: buildStartersSessions(), students: STUDENTS_STARTERS
    };

    const moversGrid = {
      serverTodayIso: '2026-12-28', serverTodayShort: '28/12', serverTodayDisplay: '28/12/2026',
      classInfo: moversCls, totalSessions: moversTotal, sessionsPerWeek: 2, scheduleConfigured: true,
      openingStartIso: '2026-12-14', openingEndIso: '2027-01-13', scheduleLabel: 'T2, T4',
      hasOverrides: isMidweekResult || isBaoView, cancelledCount: isMidweekResult ? 1 : 0,
      activeSessionCount: 10, isDelegatedOnly: isBaoView, delegatedSessionNos: isBaoView ? [5] : [],
      sessions: moversSessions, students: moversStudents
    };

    App.state.classes = isBaoView ? [moversCls] : [startersCls, moversCls];
    App.state.gridCache = {
      CLS_ST05: { ts: Date.now(), data: startersGrid },
      CLS_MV08: { ts: Date.now(), data: moversGrid }
    };

    // Ẩn nút ADMIN nếu đang ở góc nhìn GV
    if (curUser.Role !== 'ADMIN') {
      document.querySelectorAll('[data-roles="ADMIN"]').forEach((el) => el.classList.add('hidden'));
    }

    const helloEl = document.getElementById('topbar-hello');
    if (helloEl) helloEl.textContent = 'Xin chào, ' + curUser.FullName;
    const dateEl = document.getElementById('topbar-date');
    if (dateEl) dateEl.textContent = 'Thứ Hai, 28/12/2026';
    const userEl = document.getElementById('nav-user-name');
    if (userEl) userEl.textContent = curUser.FullName;
    const avEl = document.getElementById('nav-user-avatar');
    if (avEl) avEl.textContent = isNavineView ? 'NV' : isBaoView ? 'TB' : 'QT';

    document.querySelectorAll('.page').forEach((el) => el.classList.remove('active'));

    const showAttendance = (cid) => {
      const pg = document.getElementById('page-attendance');
      if (pg) pg.classList.add('active');
      App.state.currentPage = 'attendance';
      App.state.selectedClassId = cid;
      App.state.gridData = App.state.gridCache[cid].data;
      App.state.attendanceViewMode = 'grid';
      App.renderClassPills();
      App.renderTodayAttendanceBanner();
      App.renderAttendanceSheetHeader();
      App.renderAttendanceGridTable();
      if (typeof App.renderDelegatedBanner === 'function') App.renderDelegatedBanner();
    };

    const scheduleDraw = (annots) => {
      const redraw = () => drawAnnotations(annots, cropBox);
      window.addEventListener('resize', redraw);
      requestAnimationFrame(() => requestAnimationFrame(redraw));
      setTimeout(redraw, 300);
      setTimeout(redraw, 900);
    };

    if (sceneName === 'fig1_1_tao_lop_2gv') {
      const pg = document.getElementById('page-classes');
      if (pg) pg.classList.add('active');
      App.state.currentPage = 'classes';
      await App.openClassFormModal('CLS_ST05');
      const modalBody = document.querySelector('#modal-class-form .modal-body');
      if (modalBody) modalBody.scrollTop = 105;
      scheduleDraw([
        { num: 1, label: 'Chọn Nhiều giáo viên (theo thứ)', selector: '#modal-class-form .teacher-mode-switch', pos: 'top-right', pad: 4 },
        { num: 2, label: 'Tích chọn T2 và CN', selector: '#cf-days', pos: 'right', pad: 4, dx: 6 },
        { num: 3, label: 'Gán giờ & GV riêng từng thứ (T2: Ms NaVine, CN: Ms Sanumi)', selector: '#cf-day-times-list', pos: 'bottom', pad: 4 },
        { num: 4, label: 'Bấm Cập nhật / Tạo lớp', selector: '#cf-submit-btn', pos: 'left', pad: 4, oval: true }
      ]);
    } else if (sceneName === 'fig1_2_gv_diem_danh_2gv') {
      showAttendance('CLS_ST05');
      scheduleDraw([
        { num: 1, label: 'Thanh tổng hợp tự tách số buổi từng cô', selector: '#att-teacher-summary-bar', pos: 'top-right', pad: 4 },
        { num: 2, label: 'Dòng tên GV hiện rõ theo từng cột buổi', selector: 'tr.grid-teacher-row', pos: 'top', pad: 3, dx: 55 },
        { num: 3, label: 'Thứ 2 (hôm nay): tự mở cho Ms NaVine chấm', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(6)', '#att-grid-table tbody tr:last-child td:nth-child(8)'], pos: 'bottom', pad: 4, dx: -120 },
        { num: 4, label: 'Chủ Nhật của Ms Sanumi: tự động khóa', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(7)', '#att-grid-table thead tr.att-grid__row-date th:nth-child(7)'], pos: 'top', pad: 4, dx: 95, dy: -20 }
      ]);
    } else if (sceneName === 'fig2_1_admin_phan_cong_day_the') {
      showAttendance('CLS_MV08');
      App.openSessionAdjustModal(5, { mode: 'substitute' });
      const subSel = document.getElementById('sa-sub-teacher-id');
      if (subSel) subSel.value = 'USR_BAO';
      const noteEl = document.getElementById('sa-sub-note');
      if (noteEl) noteEl.value = 'Ms NaVine xin nghỉ phép 1 buổi, Thầy Bảo dạy thế';
      App.updateSessionAdjustPreview();
      scheduleDraw([
        { num: 1, label: 'Chọn tab Dạy thế', selector: '#modal-session-adjust .sa-mode-tab[data-mode="substitute"]', pos: 'top', pad: 4 },
        { num: 2, label: 'Chọn GV dạy thế & chế độ tính công', selectors: ['#sa-sub-teacher-id', '#sa-sub-proxy-type'], pos: 'top-right', pad: 5, dy: -14 },
        { num: 3, label: 'Xem trước: cộng 1 buổi dạy thế cho Thầy Bảo', selector: '#sa-preview', pos: 'top-right', pad: 4 },
        { num: 4, label: 'Lưu điều chỉnh (duyệt ngay)', selector: '#sa-submit-btn', pos: 'left', pad: 4, oval: true }
      ]);
    } else if (sceneName === 'fig2_2_gv_gui_nho_day_the') {
      showAttendance('CLS_MV08');
      App.openDelegateSessionModal(5);
      const subSel = document.getElementById('ds-sub-teacher');
      if (subSel) subSel.value = 'USR_BAO';
      const noteEl = document.getElementById('ds-note');
      if (noteEl) noteEl.value = 'Bị ốm đột xuất, nhờ Thầy Bảo dạy thế buổi T2 28/12';
      scheduleDraw([
        { num: 1, label: 'Chọn buổi học cần nhờ', selector: '#ds-session-select', pos: 'top-right', pad: 4 },
        { num: 2, label: 'Chọn đồng nghiệp & loại nhờ', selectors: ['#ds-sub-teacher', '#modal-delegate-session .teacher-mode-switch'], pos: 'top-right', pad: 5 },
        { num: 3, label: 'Nhập lý do để BPTV/Admin hậu kiểm', selector: '#ds-note', pos: 'bottom-right', pad: 4 },
        { num: 4, label: 'Gửi nhờ dạy thế', selector: '#ds-submit-btn', pos: 'left', pad: 4, oval: true }
      ]);
    } else if (sceneName === 'fig2_3_gv_day_the_va_duyet_cong') {
      showAttendance('CLS_MV08');
      scheduleDraw([
        { num: 1, label: 'Chỉ mở đúng 1 cột T2 28/12 cho GV dạy thế chấm', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(6)', '#att-grid-table tbody tr:last-child td:nth-child(8)'], pos: 'top', pad: 4, dx: 45 },
        { num: 2, label: 'Các buổi khác tự động khóa', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(5)', '#att-grid-table thead tr.att-grid__row-date th:nth-child(5)'], pos: 'top', pad: 4, dx: -175 },
        { num: 3, label: 'Tự ẩn SĐT phụ huynh để bảo mật', selectors: ['#att-grid-table thead tr.att-grid__row-cols th:nth-child(3)', '#att-grid-table tbody tr:last-child td:nth-child(3)'], pos: 'bottom', pad: 4 },
        { num: 4, label: 'Tên GV dạy thế hiện rõ trên cột buổi', selector: '#att-grid-table thead tr.grid-teacher-row th:nth-child(6)', pos: 'bottom', pad: 4, dx: 110, dy: 245 }
      ]);
    } else if (sceneName === 'fig3_1_bao_nghi_bu_cuoi_khoa') {
      showAttendance('CLS_MV08');
      App.openSessionAdjustModal(5, { mode: 'holiday_shift' });
      const noteEl = document.getElementById('sa-note-holiday');
      if (noteEl) noteEl.value = 'GV bận việc đột xuất cho lớp nghỉ 28/12';
      App.updateSessionAdjustPreview();
      scheduleDraw([
        { num: 1, label: 'Chọn tab Báo nghỉ / Khóa buổi', selector: '#modal-session-adjust .sa-mode-tab[data-mode="holiday_shift"]', pos: 'top', pad: 4 },
        { num: 2, label: 'Chọn Tự động thêm 1 buổi bù ở cuối khóa', selector: '#sa-cancel-extend-wrap .sa-check-row:nth-of-type(1)', pos: 'top-right', pad: 4 },
        { num: 3, label: 'Xem trước: khóa 28/12 NGHỈ + nối thêm 1 buổi cuối', selector: '#sa-preview', pos: 'top-right', pad: 4 },
        { num: 4, label: 'Lưu điều chỉnh', selector: '#sa-submit-btn', pos: 'left', pad: 4, oval: true }
      ]);
    } else if (sceneName === 'fig3_2_bao_nghi_bu_giua_tuan') {
      showAttendance('CLS_MV08');
      App.openSessionAdjustModal(5, { mode: 'holiday_shift' });
      const rad = document.querySelector('input[name="sa-makeup-mode"][value="custom"]');
      if (rad) rad.checked = true;
      App.handleMakeupModeChange();
      const mkDate = document.getElementById('sa-makeup-date');
      if (mkDate) mkDate.value = '2026-12-31';
      const noteEl = document.getElementById('sa-note-holiday');
      if (noteEl) noteEl.value = 'BGĐ duyệt bù sang Thứ 5 (31/12)';
      App.updateSessionAdjustPreview();
      const modalBody = document.querySelector('#modal-session-adjust .modal-body');
      if (modalBody) modalBody.scrollTop = 215;
      scheduleDraw([
        { num: 1, label: 'Chọn Chèn ngay 1 buổi bù ngày tự chọn trong tuần', selector: '#sa-cancel-extend-wrap .sa-check-row:nth-of-type(2)', pos: 'top-right', pad: 4, dy: -4 },
        { num: 2, label: 'Chọn ngày bù 31/12 & giữ đúng GV buổi nghỉ', selector: '#sa-custom-makeup-box', pos: 'bottom-right', pad: 4, dy: -2 },
        { num: 3, label: 'Xem trước: tự chèn đúng vị trí giữa khóa', selector: '#sa-preview', pos: 'top-right', pad: 4 },
        { num: 4, label: 'Lưu điều chỉnh', selector: '#sa-submit-btn', pos: 'left', pad: 4, oval: true }
      ]);
    } else if (sceneName === 'fig3_3_bang_diem_danh_sau_chen_bu') {
      showAttendance('CLS_MV08');
      scheduleDraw([
        { num: 1, label: 'Cột 28/12 khóa NGHỈ (tắt cảnh báo đỏ)', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(6)', '#att-grid-table thead tr.att-grid__row-date th:nth-child(6)'], pos: 'top', pad: 4, dx: -215 },
        { num: 2, label: 'Buổi 30/12 giữ nguyên vị trí lịch cũ', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(7)', '#att-grid-table tbody tr:last-child td:nth-child(9)'], pos: 'bottom', pad: 4, dx: -170 },
        { num: 3, label: 'Buổi bù 31/12 (Bù) tự chèn đúng giữa 30/12 & 04/01', selectors: ['#att-grid-table thead tr.att-grid__row-session th:nth-child(8)', '#att-grid-table tbody tr:last-child td:nth-child(10)'], pos: 'top', pad: 5, dx: 45 }
      ]);
    }
  };
})();
</script>
"""


SCENES = [
    ("fig1_1_tao_lop_2gv", 1220, 840, (210, 12, 1010, 828)),
    ("fig1_2_gv_diem_danh_2gv", 1340, 1180, (240, 345, 1320, 1155)),
    ("fig2_1_admin_phan_cong_day_the", 1220, 840, (245, 10, 975, 830)),
    ("fig2_2_gv_gui_nho_day_the", 1220, 780, (265, 20, 955, 765)),
    ("fig2_3_gv_day_the_va_duyet_cong", 1340, 1180, (240, 345, 1320, 1155)),
    ("fig3_1_bao_nghi_bu_cuoi_khoa", 1220, 840, (245, 10, 975, 830)),
    ("fig3_2_bao_nghi_bu_giua_tuan", 1220, 860, (245, 10, 975, 850)),
    ("fig3_3_bang_diem_danh_sau_chen_bu", 1340, 1160, (240, 390, 1320, 1140)),
]


def build_base_html():
    raw = read_text(os.path.join("src", "frontend", "Index.html"))
    raw = re.sub(r'<link[^>]+https?://[^>]+>', '', raw)
    raw = re.sub(r'<script[^>]+https?://[^>]+></script>', '', raw)
    raw = re.sub(r'<base[^>]+>', '', raw)
    expanded = resolve_includes(raw)
    expanded = expanded.replace(
        "window.addEventListener('DOMContentLoaded', () => App.init());",
        "// disabled for screenshot harness",
    )
    expanded = expanded.replace("</head>", OFFLINE_PATCH_CSS + "\n</head>")
    expanded = expanded.replace("</body>", MOCK_HARNESS_JS + "\n</body>")
    return expanded


def main():
    base_html = build_base_html()
    prof_dir = os.path.join(WORK_DIR, "edge_prof")
    os.makedirs(prof_dir, exist_ok=True)

    for name, w, h, crop_box in SCENES:
        html_path = os.path.join(WORK_DIR, f"{name}.html")
        raw_png = os.path.join(WORK_DIR, f"{name}_raw.png")
        out_png = os.path.join(OUT_DIR, f"{name}.png")

        scene_html = base_html.replace(
            "</body>",
            f"<script>window.addEventListener('DOMContentLoaded', function(){{ window.__runGuideScene('{name}', {json.dumps(list(crop_box))}); }});</script>\n</body>",
        )
        with open(html_path, "w", encoding="utf-8") as f:
            f.write(scene_html)

        file_url = "file:///" + html_path.replace("\\", "/")
        cmd = [
            EDGE_EXE,
            "--headless=new",
            "--disable-gpu",
            "--no-sandbox",
            "--force-device-scale-factor=2",
            "--virtual-time-budget=2500",
            f"--user-data-dir={prof_dir}",
            f"--window-size={w},{h}",
            f"--screenshot={raw_png}",
            file_url,
        ]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0 or not os.path.exists(raw_png):
            raise RuntimeError(f"Failed capturing {name}: rc={res.returncode}, stderr={res.stderr}")

        im = Image.open(raw_png)
        scale = im.width / float(w)
        c_left, c_top, c_right, c_bot = [int(round(v * scale)) for v in crop_box]
        c_left = max(0, c_left)
        c_top = max(0, c_top)
        c_right = min(im.width, c_right)
        c_bot = min(im.height, c_bot)
        cropped = im.crop((c_left, c_top, c_right, c_bot))
        cropped.save(out_png, "PNG", optimize=True)
        print(f"OK {name}.png -> {cropped.size[0]}x{cropped.size[1]}")


if __name__ == "__main__":
    main()
