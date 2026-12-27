/* 강의새김 UI */
(function () {
'use strict';
var C = window.Core;
var LS_KEY = 'lecture-saegim-v1';
var FOLDER_COLORS = ['#22304a', '#a34a3f', '#b08a4f', '#3f7a63', '#5b4a8e', '#2ea8a0', '#ff8fa3', '#4a7dd4'];

function defaultState() {
  var now = Date.now();
  return {
    folders: [
      {id: 'f-yeongyu', name: '영유아', color: FOLDER_COLORS[0], createdAt: now},
      {id: 'f-west', name: '서양사', color: FOLDER_COLORS[1], createdAt: now},
      {id: 'f-korea', name: '한국사', color: FOLDER_COLORS[2], createdAt: now},
      {id: 'f-art', name: '미술사', color: FOLDER_COLORS[3], createdAt: now}
    ],
    lectures: [],
    settings: {
      theme: 'A', titleFont: 'nanum-myeongjo', bodyFont: 'pretendard',
      fontScale: 1, lineHeight: 1.55, backupScope: 'report',
      exportFormats: ['txt', 'pdf', 'docx', 'hwpx'], exportDefault: 'pdf',
      widgetOpacity: 10,
      downloadedFonts: {},
      claudeSync: {url: '', code: '', scope: 'summary', enabled: false,
        lastSyncAt: 0, lastCounts: null}
    }
  };
}
function normalizeState(data) {
  if (!data || typeof data !== 'object') data = defaultState();
  if (!Array.isArray(data.folders)) data.folders = defaultState().folders;
  if (!Array.isArray(data.lectures)) data.lectures = [];
  data.settings = Object.assign(defaultState().settings, data.settings || {});
  var norm = C.normalizeExportFormats(data.settings.exportFormats, data.settings.exportDefault);
  data.settings.exportFormats = norm.selected;
  data.settings.exportDefault = norm.def;
  data.settings.claudeSync = Object.assign(
    {url: '', code: '', scope: 'summary', enabled: false, lastSyncAt: 0, lastCounts: null},
    data.settings.claudeSync || {});
  if (data.settings.claudeSync.scope !== 'script') data.settings.claudeSync.scope = 'summary';
  data.settings.widgetOpacity = Math.max(0, Math.min(100,
    parseInt(data.settings.widgetOpacity, 10) || 0));
  data.folders.forEach(function(f) {
    if (typeof f.terms !== 'string') f.terms = ''; /* 과목 전문용어 */
  });
  data.lectures.forEach(function(l) {
    l.segments = C.normalizeSegments(l.segments); /* 변환 구간, 예전 백업엔 없음 */
    if (typeof l.manualScript !== 'string') l.manualScript = '';
    if (!l.asr || typeof l.asr !== 'object') l.asr = null;
    l.memos = l.memos || []; l.pages = l.pages || [];
    l.keywords = l.keywords || []; l.bookmarks = l.bookmarks || [];
    /* 음성만 지운 강의 표시. 백업 복원으로 음성이 돌아오면 지운 표시 해제 */
    l.audioDeleted = !!l.audioDeleted && !l.audioFile;
  });
  return data;
}
var state;
var stateLoadFailed = false;
var stateRestoredFromFile = false;
function parseStateRaw(raw) {
  if (!raw) return null;
  try {
    var d = JSON.parse(raw);
    return d && typeof d === 'object' ? d : null;
  } catch (e) { return null; }
}
function stateHasRecords(d) {
  if (!d) return false;
  if ((d.lectures || []).length > 0) return true;
  var defaultIds = ['f-yeongyu', 'f-west', 'f-korea', 'f-art'];
  return (d.folders || []).some(function(f) {
    return defaultIds.indexOf(f.id) < 0;
  });
}
(function loadState() {
  var lsRaw = null;
  try { lsRaw = localStorage.getItem(LS_KEY); } catch (e) {}
  var lsData = parseStateRaw(lsRaw);
  var fileData = null;
  if (window.Android && Android.loadStateFile) {
    try {
      var wrapped = parseStateRaw(Android.loadStateFile());
      if (wrapped) fileData = wrapped.state || wrapped;
    } catch (e) {}
  }
  if (lsData && stateHasRecords(lsData)) {
    state = normalizeState(lsData);
  } else if (fileData && stateHasRecords(fileData)) {
    /* localStorage가 비었거나 초기 상태인데 파일 보관본에 기록이 있으면 되살린다. */
    state = normalizeState(fileData);
    stateRestoredFromFile = true;
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  } else if (lsData) {
    state = normalizeState(lsData);
  } else if (fileData) {
    state = normalizeState(fileData);
  } else {
    if (lsRaw) {
      /* 기록을 읽지 못하면 빈 상태로 덮어쓰지 않는다. 원본을 따로 보관한다. */
      stateLoadFailed = true;
      try { localStorage.setItem(LS_KEY + '-backup', lsRaw); } catch (e) {}
    }
    state = normalizeState(null);
  }
})();

var view = {name: 'home', folderId: null, lectureId: null, tab: 'summary'};
var searchQuery = '';
var rec = {active: false, paused: false, lectureId: null, timer: null, amps: []};
var playTimer = null;
var playSpeed = 1;

function save(skipWidgets) {
  if (stateLoadFailed) {
    /* 읽지 못한 원본 기록을 빈 상태로 덮지 않는다 (원본은 백업 키에 보관됨). */
    if (!skipWidgets) updateWidgets();
    return;
  }
  try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {
    toast('저장 공간이 부족합니다. 오래된 강의를 정리해 주세요.');
  }
  if (!skipWidgets) updateWidgets();
  scheduleStateFileSave();
  scheduleDriveAutoBackup();
  scheduleClaudeAutoSync();
}
function folderById(id) { return state.folders.find(function(f){return f.id === id;}); }
function lectureById(id) { return state.lectures.find(function(l){return l.id === id;}); }
function lecturesIn(folderId) {
  return state.lectures.filter(function(l){return l.folderId === folderId;})
    .sort(function(a, b){return b.date - a.date;});
}
function allFonts() { return C.BUNDLED_FONTS.concat(C.DOWNLOAD_FONTS); }
function fontById(id) { return allFonts().find(function(f){return f.id === id;}) || C.BUNDLED_FONTS[0]; }
function fontAvailable(f) {
  return !!f.file || !!state.settings.downloadedFonts[f.id];
}
function updateWidgets() {
  if (!window.Android || !Android.setWidgetInfo) return;
  var recent = state.lectures.slice().sort(function(a, b){return b.date - a.date;})[0];
  var review = '';
  if (recent && recent.summary) {
    var line = recent.summary.split('\n').find(function(s){
      return s.trim() && s.indexOf('■') !== 0;
    });
    review = line ? line.replace(/^-\s*/, '').slice(0, 60) : '';
  }
  var recentMeta = '';
  if (recent) {
    var rf = folderById(recent.folderId);
    recentMeta = (rf ? rf.name : '') +
      (recent.durationMs ? ' · ' + C.fmtTime(recent.durationMs) : '') +
      ' · ' + ((recent.summary && recent.summary.trim()) ? '요약 완료' : '요약 전');
  }
  var folders = state.folders.slice(0, 4).map(function(f) {
    return f.name + '|' + lecturesIn(f.id).length;
  }).join('\n');
  try {
    Android.setWidgetInfo(state.settings.theme,
      state.settings.widgetOpacity,
      recent ? recent.title : '',
      recentMeta,
      review,
      recent && recent.keywords ? recent.keywords.slice(0, 3).join(',') : '',
      folders,
      state.folders[0] ? state.folders[0].name : '');
  } catch (e) {}
}

/* ---------- fonts & theme ---------- */
function injectFontFaces() {
  var css = '';
  C.BUNDLED_FONTS.forEach(function(f) {
    css += "@font-face{font-family:'" + f.family + "';src:url('fonts/" + f.file +
      "') format('woff2');font-display:swap;}";
  });
  C.DOWNLOAD_FONTS.forEach(function(f) {
    var ext = state.settings.downloadedFonts[f.id];
    if (ext) {
      var fsrc = (window.__webFontUrl && window.__webFontUrl(f.id)) ||
        ('https://lecture.local/fonts/' + f.id + '.' + ext);
      css += "@font-face{font-family:'" + f.family + "';src:url('" + fsrc +
        "');font-display:swap;}";
    }
  });
  var el = document.getElementById('fontFaces');
  if (!el) { el = document.createElement('style'); el.id = 'fontFaces'; document.head.appendChild(el); }
  el.textContent = css;
}
function applyAppearance() {
  document.body.dataset.theme = state.settings.theme;
  var tf = fontById(state.settings.titleFont), bf = fontById(state.settings.bodyFont);
  document.body.style.setProperty('--title-font', "'" + tf.family + "'");
  document.body.style.setProperty('--body-font', "'" + bf.family + "'");
  document.body.style.setProperty('--font-scale', state.settings.fontScale);
  document.body.style.setProperty('--line-height', state.settings.lineHeight);
}

/* ---------- small UI helpers ---------- */
var appEl = document.getElementById('app');
function esc(s) { return C.escHtml(s); }
function toast(msg) {
  var old = document.querySelector('.toast'); if (old) old.remove();
  var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(function(){ t.remove(); }, 2600);
  if (window.Android && Android.toast) { /* in-app toast is enough */ }
}
function modal(html) {
  closeModal();
  var bg = document.createElement('div'); bg.className = 'modal-bg'; bg.id = 'modalBg';
  bg.innerHTML = '<div class="modal">' + html + '</div>';
  bg.addEventListener('click', function(e){ if (e.target === bg) closeModal(); });
  document.body.appendChild(bg);
  return bg;
}
function closeModal() {
  var m = document.getElementById('modalBg'); if (m) m.remove();
}
function confirmModal(title, body, okLabel, onOk) {
  var m = modal('<h3>' + esc(title) + '</h3><p class="kv">' + esc(body) + '</p>' +
    '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
    '<button class="btn accent" id="mOk">' + esc(okLabel) + '</button></div>');
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mOk').onclick = function(){ closeModal(); onOk(); };
}
function headerHtml() {
  return '<header class="top"><div><div class="logo title-font">강의<span class="gold">새김</span></div>' +
    '<div class="logo-sub">오늘의 강의를 마음에 새기다</div></div>' +
    '<button class="icon-btn" id="btnSettings" aria-label="설정">⚙️</button></header>';
}
function bindHeader() {
  var b = document.getElementById('btnSettings');
  if (b) b.onclick = function(){ view = {name: 'settings'}; render(); };
}
/* 모든 화면 공통 홈 버튼: 집 아이콘 + '홈' 글자, 누르면 첫 화면으로 */
function homeBtnHtml() {
  return '<button class="home-btn" id="btnHome" aria-label="홈으로 가기">' +
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" ' +
    'stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 11.5 12 3l9 8.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/></svg>' +
    '<span>홈</span></button>';
}
function goHome() {
  if (rec.active) { toast('녹음을 먼저 종료해 주세요.'); return; }
  if (hand) {
    flushHandSave(true);
    var el = document.getElementById('handView'); if (el) el.remove();
    hand = null;
  }
  stopPlayerUi();
  view = {name: 'home'}; render();
}
function bindHomeBtn() {
  var b = document.getElementById('btnHome');
  if (b) b.onclick = goHome;
}

/* ---------- home ---------- */
function lectureCardHtml(l) {
  var folder = folderById(l.folderId);
  var chips = '';
  if (l.summary) chips += '<span class="chip done">요약 완료</span>';
  if ((l.segments || []).length) chips += '<span class="chip done">변환 완료</span>';
  else if (l.script) chips += '<span class="chip">스크립트</span>';
  (l.keywords || []).slice(0, 3).forEach(function(k){
    chips += '<span class="chip">' + esc(k) + '</span>';
  });
  return '<button class="card lecture-card" data-lecture="' + l.id + '">' +
    '<b>' + esc(l.title) + '</b>' +
    '<span class="meta">' + esc(folder ? folder.name : '') + ' · ' + C.fmtDate(l.date) +
    (l.durationMs ? ' · ' + C.fmtTime(l.durationMs) : '') + '</span>' +
    (chips ? '<span class="chips">' + chips + '</span>' : '') + '</button>';
}
function renderHome() {
  var q = searchQuery.trim();
  var html = headerHtml();
  html += '<input class="search" id="search" placeholder="강의, 폴더, 키워드 검색" value="' + esc(q) + '">';
  if (q) {
    var hits = state.lectures.filter(function(l) {
      var folder = folderById(l.folderId);
      return (l.title + ' ' + (folder ? folder.name : '') + ' ' +
        (l.keywords || []).join(' ') + ' ' + (l.summary || '') + ' ' +
        C.scriptTextOf(l)).indexOf(q) >= 0;
    }).sort(function(a, b){return b.date - a.date;});
    html += '<div class="section-head"><h2>검색 결과</h2><div class="line"></div>' +
      '<span class="more">' + hits.length + '개</span></div>';
    html += hits.length ? hits.map(lectureCardHtml).join('')
      : '<div class="empty">찾는 강의가 없습니다.</div>';
  } else {
    html += '<div class="section-head"><h2>과목 폴더</h2><div class="line"></div>' +
      '<button class="btn small" id="btnAddFolder">+ 폴더 추가</button></div>';
    html += '<div class="folder-grid">';
    state.folders.forEach(function(f) {
      var count = lecturesIn(f.id).length;
      html += '<div class="folder-card" data-folder="' + f.id + '">' +
        '<button class="del" data-del-folder="' + f.id + '" aria-label="폴더 삭제">✕</button>' +
        '<div class="spine" style="background:' + f.color + '">' + esc(f.name.slice(0, 1)) + '</div>' +
        '<b>' + esc(f.name) + '</b><span>녹음 ' + count + '개</span></div>';
    });
    html += '</div>';
    var recent = state.lectures.slice().sort(function(a, b){return b.date - a.date;}).slice(0, 5);
    html += '<div class="section-head"><h2>최근 강의</h2><div class="line"></div></div>';
    html += recent.length ? recent.map(lectureCardHtml).join('')
      : '<div class="empty">아직 녹음이 없습니다.<br>아래 녹음 버튼으로 첫 강의를 담아 보세요.</div>';
  }
  html += '<button class="fab home-fab" id="fabRecord"><span class="dot">●</span> 녹음 시작</button>';
  html += '<footer class="home-credit">designed by CHUNO\'S EXHIBITION design studio</footer>';
  appEl.innerHTML = html;
  bindHeader();
  var search = document.getElementById('search');
  search.oninput = function() {
    searchQuery = search.value;
    var pos = search.selectionStart;
    renderHome();
    var s2 = document.getElementById('search');
    s2.focus(); s2.setSelectionRange(pos, pos);
  };
  document.getElementById('fabRecord').onclick = function(){ openRecord(null); };
  var addF = document.getElementById('btnAddFolder');
  if (addF) addF.onclick = addFolderModal;
  appEl.querySelectorAll('[data-folder]').forEach(function(el) {
    el.onclick = function(e) {
      if (e.target.dataset.delFolder) return;
      view = {name: 'folder', folderId: el.dataset.folder}; render();
    };
  });
  appEl.querySelectorAll('[data-del-folder]').forEach(function(el) {
    el.onclick = function(e) {
      e.stopPropagation();
      var f = folderById(el.dataset.delFolder);
      var count = lecturesIn(f.id).length;
      confirmModal('폴더를 삭제할까요?',
        '"' + f.name + '" 폴더와 안의 녹음 ' + count + '개가 모두 삭제됩니다.',
        '삭제', function() {
          lecturesIn(f.id).forEach(function(l){
            if (l.audioFile && window.Android) Android.deleteAudio(l.audioFile);
          });
          state.lectures = state.lectures.filter(function(l){return l.folderId !== f.id;});
          state.folders = state.folders.filter(function(x){return x.id !== f.id;});
          save(); render(); toast('폴더를 삭제했습니다.');
        });
    };
  });
  bindLectureCards();
}
/* ---------- 녹음 폴더 이동 ---------- */
function moveLecture(lec, folderId) {
  var folder = folderById(folderId);
  if (!lec || !folder) return false;
  if (lec.folderId === folderId) {
    toast('이미 \'' + folder.name + '\' 폴더에 있어요.');
    return false;
  }
  if (!C.moveLectureToFolder(state, lec.id, folderId)) return false;
  save(); /* 위젯 갱신 + 드라이브 자동 백업 + Muse 연동 업로드 예약 */
  toast('\'' + lec.title + '\'을(를) \'' + folder.name + '\' 폴더로 옮겼어요.');
  return true;
}
function moveFolderModal(lec) {
  var html = '<h3>어느 폴더로 옮길까요?</h3>' +
    '<p class="desc" style="color:var(--muted);font-size:14.5px;margin:0 0 14px">' +
    '\'' + esc(lec.title) + '\' 녹음을 옮길 폴더를 고르세요. ' +
    '스크립트·요약·메모·손글씨는 그대로 함께 옮겨져요.</p>' +
    '<div class="folder-pick">' + state.folders.map(function(f) {
      var cur = f.id === lec.folderId;
      return '<button class="folder-pick-item" data-move-folder="' + f.id + '">' +
        '<span class="spine" style="background:' + f.color + '">' +
        esc(f.name.slice(0, 1)) + '</span>' +
        '<span class="fp-name">' + esc(f.name) + (cur ? ' (지금 폴더)' : '') + '</span>' +
        '<span class="fp-count">녹음 ' + lecturesIn(f.id).length + '개</span></button>';
    }).join('') + '</div>' +
    '<div class="btn-row"><button class="btn" id="moveCancel" style="flex:1">취소</button></div>';
  var m = modal(html);
  m.querySelector('#moveCancel').onclick = closeModal;
  m.querySelectorAll('[data-move-folder]').forEach(function(el) {
    el.onclick = function() {
      closeModal();
      if (moveLecture(lec, el.dataset.moveFolder)) render();
    };
  });
}
/* 녹음 카드 길게 누르면 드래그: 위에 폴더 목록이 나타나고,
   폴더 카드(홈)나 폴더 목록 위에 놓으면 그 폴더로 옮겨진다. */
var dragState = null;
/* 드래그 중에는 화면 스크롤이 끼어들지 않게 막는다 */
document.addEventListener('touchmove', function(e) {
  if (dragState) e.preventDefault();
}, {passive: false});
function startLectureDrag(lec, cardEl, x, y) {
  var ghost = document.createElement('div');
  ghost.className = 'drag-ghost';
  ghost.innerHTML = '<b>' + esc(lec.title) + '</b><span>옮길 폴더 위에 놓아 주세요</span>';
  document.body.appendChild(ghost);
  var bar = document.createElement('div');
  bar.className = 'drag-folder-bar';
  bar.innerHTML = '<div class="drag-folder-title">어느 폴더로 옮길까요?</div>' +
    '<div class="drag-folder-list">' + state.folders.map(function(f) {
      return '<div class="drag-folder-chip' + (f.id === lec.folderId ? ' current' : '') +
        '" data-drop-folder="' + f.id + '">' +
        '<span class="spine" style="background:' + f.color + '">' +
        esc(f.name.slice(0, 1)) + '</span><span>' + esc(f.name) + '</span></div>';
    }).join('') + '</div>' +
    '<div class="drag-folder-hint">폴더 밖에 놓으면 취소돼요</div>';
  document.body.appendChild(bar);
  cardEl.classList.add('drag-source');
  dragState = {lec: lec, ghost: ghost, bar: bar, cardEl: cardEl, targetId: null};
  moveDragGhost(x, y);
  if (navigator.vibrate) navigator.vibrate(30);
}
function moveDragGhost(x, y) {
  if (!dragState) return;
  dragState.ghost.style.left = x + 'px';
  dragState.ghost.style.top = y + 'px';
  dragState.ghost.style.display = 'none';
  var under = document.elementFromPoint(x, y);
  dragState.ghost.style.display = '';
  var target = under && under.closest
    ? under.closest('[data-drop-folder],[data-folder]') : null;
  var targetId = target
    ? (target.dataset.dropFolder || target.dataset.folder) : null;
  if (targetId !== dragState.targetId) {
    dragState.targetId = targetId;
    dragState.bar.querySelectorAll('.drag-folder-chip').forEach(function(el) {
      el.classList.toggle('drop-on', el.dataset.dropFolder === targetId);
    });
    appEl.querySelectorAll('.folder-card').forEach(function(el) {
      el.classList.toggle('drop-on', el.dataset.folder === targetId);
    });
  }
}
function endLectureDrag(commit) {
  if (!dragState) return;
  var d = dragState;
  dragState = null;
  d.ghost.remove(); d.bar.remove();
  d.cardEl.classList.remove('drag-source');
  appEl.querySelectorAll('.folder-card.drop-on').forEach(function(el) {
    el.classList.remove('drop-on');
  });
  if (commit && d.targetId) {
    if (moveLecture(d.lec, d.targetId)) render();
  } else if (commit) {
    toast('이동을 취소했어요.');
  }
}
function bindLectureCards() {
  appEl.querySelectorAll('[data-lecture]').forEach(function(el) {
    var pressTimer = null, startX = 0, startY = 0, dragged = false;
    el.addEventListener('pointerdown', function(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startX = e.clientX; startY = e.clientY; dragged = false;
      var lec = lectureById(el.dataset.lecture);
      pressTimer = setTimeout(function() {
        pressTimer = null;
        if (!lec) return;
        dragged = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        startLectureDrag(lec, el, e.clientX, e.clientY);
      }, 450);
    });
    el.addEventListener('pointermove', function(e) {
      if (dragState && dragState.cardEl === el) {
        e.preventDefault();
        moveDragGhost(e.clientX, e.clientY);
      } else if (pressTimer &&
          Math.hypot(e.clientX - startX, e.clientY - startY) > 12) {
        clearTimeout(pressTimer); pressTimer = null; /* 스크롤이면 드래그 취소 */
      }
    });
    function finish(e, commit) {
      if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; }
      if (dragState && dragState.cardEl === el) endLectureDrag(commit);
    }
    el.addEventListener('pointerup', function(e) { finish(e, true); });
    el.addEventListener('pointercancel', function(e) { finish(e, false); });
    el.addEventListener('contextmenu', function(e) {
      if (dragged || dragState) e.preventDefault();
    });
    el.onclick = function() {
      if (dragged) { dragged = false; return; } /* 드래그 뒤 클릭은 무시 */
      view = {name: 'detail', lectureId: el.dataset.lecture, tab: 'summary'};
      render();
    };
  });
}
function addFolderModal() {
  var m = modal('<h3>새 폴더</h3><label class="lbl">폴더 이름</label>' +
    '<input class="text" id="folderName" placeholder="예: 인간환경">' +
    '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
    '<button class="btn primary" id="mOk">만들기</button></div>');
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mOk').onclick = function() {
    var name = m.querySelector('#folderName').value.trim();
    if (!name) { toast('폴더 이름을 입력해 주세요.'); return; }
    state.folders.push({
      id: C.uid(), name: name,
      color: FOLDER_COLORS[state.folders.length % FOLDER_COLORS.length],
      createdAt: Date.now()
    });
    save(); closeModal(); render(); toast('폴더를 만들었습니다.');
  };
  m.querySelector('#folderName').focus();
}

/* ---------- folder ---------- */
function renderFolder() {
  var f = folderById(view.folderId);
  if (!f) { view = {name: 'home'}; renderHome(); return; }
  var list = lecturesIn(f.id);
  var html = headerHtml();
  html += '<div class="back-row">' + homeBtnHtml() +
    '<h2>' + esc(f.name) + '</h2><span class="more" style="color:var(--muted)">녹음 ' + list.length + '개</span>' +
    '<button class="btn small" id="btnRenameFolder">이름 바꾸기</button></div>';
  html += list.length ? list.map(lectureCardHtml).join('')
    : '<div class="empty">이 폴더에는 아직 녹음이 없습니다.</div>';
  html += '<button class="fab" id="fabRecord"><span class="dot">●</span> 이 폴더에 녹음</button>';
  appEl.innerHTML = html;
  bindHeader(); bindLectureCards();
  bindHomeBtn();
  document.getElementById('fabRecord').onclick = function(){ openRecord(f.id); };
  document.getElementById('btnRenameFolder').onclick = function() {
    var m = modal('<h3>폴더 이름 바꾸기</h3><label class="lbl">새 이름</label>' +
      '<input class="text" id="folderNewName" value="' + esc(f.name) + '">' +
      '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
      '<button class="btn primary" id="mOk">바꾸기</button></div>');
    m.querySelector('#mCancel').onclick = closeModal;
    m.querySelector('#mOk').onclick = function() {
      var name = m.querySelector('#folderNewName').value.trim();
      if (!name) { toast('폴더 이름을 입력해 주세요.'); return; }
      f.name = name;
      save(); closeModal(); render(); toast('폴더 이름을 바꿨습니다.');
    };
    m.querySelector('#folderNewName').focus();
  };
}

/* ---------- recording ---------- */
function openRecord(folderId, autoStart) {
  if (folderId && folderById(folderId)) {
    view = {name: 'record', folderId: folderId};
    render();
    if (autoStart && window.Android && Android.hasMic() && !rec.active) {
      setTimeout(startRecording, 350);
    }
    return;
  }
  chooseFolderForRecord(autoStart);
}
function chooseFolderForRecord(autoStart) {
  var hasFolders = state.folders.length > 0;
  var html = '<h3>녹음을 저장할 폴더를 선택해 주세요</h3>' +
    '<p class="desc" style="color:var(--muted);font-size:14.5px;margin:0 0 14px">' +
    (hasFolders
      ? '어느 과목 폴더에 저장할까요? 새 폴더를 만들어 바로 녹음할 수도 있습니다.'
      : '아직 폴더가 없습니다. 새 폴더를 만들면 그 폴더에 녹음이 저장됩니다.') +
    '</p>';
  if (hasFolders) {
    html += '<div class="folder-pick">' + state.folders.map(function(f) {
      return '<button class="folder-pick-item" data-pick-folder="' + f.id + '">' +
        '<span class="spine" style="background:' + f.color + '">' +
        esc(f.name.slice(0, 1)) + '</span>' +
        '<span class="fp-name">' + esc(f.name) + '</span>' +
        '<span class="fp-count">녹음 ' + lecturesIn(f.id).length + '개</span></button>';
    }).join('') + '</div>';
  }
  html += '<button class="btn ' + (hasFolders ? 'accent' : 'primary') +
    '" id="pickNewFolder" style="width:100%;margin-top:12px">＋ 새 폴더 만들기</button>' +
    '<div id="pickNewArea" style="display:none">' +
    '<label class="lbl">새 폴더 이름</label>' +
    '<input class="text" id="pickFolderName" placeholder="예: 인간환경">' +
    '<div class="btn-row"><button class="btn" id="pickNewBack">뒤로</button>' +
    '<button class="btn primary" id="pickNewOk">폴더 만들고 녹음하기</button></div></div>' +
    '<div class="btn-row"><button class="btn" id="pickCancel" style="flex:1">취소</button></div>';
  var m = modal(html);
  m.querySelectorAll('[data-pick-folder]').forEach(function(el) {
    el.onclick = function() {
      closeModal();
      openRecord(el.dataset.pickFolder, autoStart);
    };
  });
  m.querySelector('#pickCancel').onclick = closeModal;
  var newArea = m.querySelector('#pickNewArea');
  var newBtn = m.querySelector('#pickNewFolder');
  var nameInput = m.querySelector('#pickFolderName');
  var showNew = function() {
    newArea.style.display = 'block';
    newBtn.style.display = 'none';
    nameInput.focus();
  };
  newBtn.onclick = showNew;
  m.querySelector('#pickNewBack').onclick = function() {
    newArea.style.display = 'none';
    newBtn.style.display = '';
  };
  var createAndGo = function() {
    var name = nameInput.value.trim();
    if (!name) { toast('폴더 이름을 입력해 주세요.'); nameInput.focus(); return; }
    var folder = {
      id: C.uid(), name: name,
      color: FOLDER_COLORS[state.folders.length % FOLDER_COLORS.length],
      createdAt: Date.now()
    };
    state.folders.push(folder);
    save(); closeModal();
    toast('"' + name + '" 폴더를 만들었습니다.');
    openRecord(folder.id, autoStart);
  };
  m.querySelector('#pickNewOk').onclick = createAndGo;
  nameInput.onkeydown = function(e) { if (e.key === 'Enter') createAndGo(); };
  if (!hasFolders) showNew();
}
function renderRecord() {
  var draft = rec.lectureId ? lectureById(rec.lectureId) : null;
  var html = headerHtml();
  html += '<div class="back-row">' + homeBtnHtml() + '<h2>녹음</h2></div>';
  html += '<div class="card"><label class="lbl" style="margin-top:0">폴더</label>' +
    '<select class="folder-sel" id="recFolder">' +
    state.folders.map(function(f){
      return '<option value="' + f.id + '"' +
        (f.id === (draft ? draft.folderId : view.folderId) ? ' selected' : '') + '>' +
        esc(f.name) + '</option>';
    }).join('') + '</select>' +
    '<label class="lbl">제목</label><input class="text" id="recTitle" placeholder="예: 영아의 인지발달" value="' +
    (draft ? esc(draft.title) : '') + '">' +
    '<div class="rec-wrap"><div class="rec-time" id="recTime">00:00</div>' +
    '<div class="rec-status" id="recStatus">녹음 버튼을 누르면 시작합니다</div>' +
    '<p class="desc" style="color:var(--muted);font-size:13.5px;margin:6px 0 0">아이폰 웹에서는 녹음 중 화면을 끄거나 다른 앱으로 가면 녹음이 끊길 수 있어요. 화면을 켠 채로 녹음해 주세요.</p>' +
    '<canvas id="wave" width="640" height="84"></canvas>' +
    '<button class="rec-btn" id="btnRec">●</button>' +
    '<div class="btn-row" style="justify-content:center">' +
    '<button class="btn" id="btnPause" disabled>일시정지</button>' +
    '<button class="btn primary" id="btnStop" disabled>녹음 종료</button>' +
    '<button class="btn danger" id="btnCancel" disabled>취소</button></div>' +
    '<div class="btn-row" style="justify-content:center">' +
    '<button class="btn accent" id="btnHandTop">✏️ 손글씨 노트 열기</button></div></div></div>';
  html += '<div class="card"><h3 style="margin-top:0">녹음 중 메모</h3>' +
    '<p class="desc" style="color:var(--muted);font-size:14px">메모를 남기면 그 순간의 시간이 함께 저장됩니다.</p>' +
    '<input class="text" id="recMemo" placeholder="중요한 내용을 적어 보세요">' +
    '<div class="btn-row"><button class="btn small" id="btnAddMemo">메모 추가</button>' +
    '<button class="btn small" id="btnHand">✏️ 손글씨 노트</button></div>' +
    '<div id="recMemoList"></div></div>';
  appEl.innerHTML = html;
  bindHeader();
  bindHomeBtn();
  document.getElementById('btnRec').onclick = startRecording;
  document.getElementById('btnPause').onclick = togglePause;
  document.getElementById('btnStop').onclick = stopRecording;
  document.getElementById('btnCancel').onclick = cancelRecording;
  document.getElementById('btnAddMemo').onclick = addRecordMemo;
  var openHandFromRecord = function() {
    var lec = ensureDraftLecture();
    if (!lec) return;
    var t = document.getElementById('recTitle').value.trim();
    if (t) lec.title = t;
    lec.folderId = document.getElementById('recFolder').value;
    save();
    openHandwriting(lec.id);
  };
  document.getElementById('btnHand').onclick = openHandFromRecord;
  document.getElementById('btnHandTop').onclick = openHandFromRecord;
  if (draft) renderRecordMemos(draft);
  if (rec.active) {
    var rb = document.getElementById('btnRec');
    rb.disabled = true; rb.style.opacity = '.45';
    document.getElementById('btnPause').disabled = false;
    document.getElementById('btnPause').textContent = rec.paused ? '다시 시작' : '일시정지';
    document.getElementById('btnStop').disabled = false;
    document.getElementById('btnCancel').disabled = false;
    document.getElementById('recStatus').textContent =
      rec.paused ? '일시정지 중입니다' : '녹음 중입니다';
    if (window.Android) {
      document.getElementById('recTime').textContent = C.fmtTime(Android.recordElapsedMs());
    }
  }
  drawWave();
}
function ensureDraftLecture() {
  if (rec.lectureId) return lectureById(rec.lectureId);
  var folderId = document.getElementById('recFolder').value;
  var title = document.getElementById('recTitle').value.trim() ||
    (folderById(folderId).name + ' 강의 ' + C.fmtDate(Date.now()).slice(5, 10));
  var lec = {
    id: C.uid(), folderId: folderId, title: title, date: Date.now(),
    durationMs: 0, audioFile: '', summary: '', script: '', keywords: [],
    memos: [], bookmarks: [], pages: [], segments: [], manualScript: '', asr: null,
    audioDeleted: false
  };
  state.lectures.push(lec);
  rec.lectureId = lec.id;
  save();
  return lec;
}
function startRecording() {
  if (!window.Android) { toast('녹음은 앱에서만 동작합니다.'); return; }
  if (!Android.hasMic()) {
    Android.requestMic();
    toast('마이크 권한을 허용해 주세요.');
    return;
  }
  var lec = ensureDraftLecture();
  var res = JSON.parse(Android.startRecording(lec.id));
  if (!res.ok) { toast('녹음을 시작하지 못했습니다: ' + (res.error || '')); return; }
  lec.audioFile = res.file;
  lec.audioDeleted = false;
  rec.active = true; rec.paused = false; rec.amps = [];
  save();
  document.getElementById('btnRec').disabled = true;
  document.getElementById('btnRec').style.opacity = '.45';
  document.getElementById('btnPause').disabled = false;
  document.getElementById('btnStop').disabled = false;
  document.getElementById('btnCancel').disabled = false;
  document.getElementById('recStatus').textContent = '녹음 중입니다';
  rec.timer = setInterval(tickRecord, 200);
}
window.__micResult = function(ok) {
  if (ok && view.name === 'record' && !rec.active) startRecording();
  else if (!ok) toast('마이크 권한이 없어 녹음할 수 없습니다.');
};
function tickRecord() {
  if (!rec.active || !window.Android) return;
  var el = document.getElementById('recTime');
  if (!el) return;
  el.textContent = C.fmtTime(Android.recordElapsedMs());
  if (!rec.paused) {
    rec.amps.push(Math.min(1, Android.recordAmplitude() / 20000));
    if (rec.amps.length > 72) rec.amps.shift();
    drawWave();
  }
}
function drawWave() {
  var cv = document.getElementById('wave'); if (!cv) return;
  var ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, cv.width, cv.height);
  var accent = getComputedStyle(document.body).getPropertyValue('--accent') || '#a34a3f';
  ctx.fillStyle = accent.trim();
  var n = 72, bw = cv.width / n;
  for (var i = 0; i < n; i++) {
    var v = rec.amps[rec.amps.length - n + i] || 0.04;
    var h = Math.max(4, v * cv.height);
    ctx.beginPath();
    ctx.roundRect(i * bw + 1.5, (cv.height - h) / 2, bw - 3, h, 3);
    ctx.fill();
  }
}
function togglePause() {
  if (!rec.active) return;
  if (rec.paused) {
    if (Android.resumeRecording()) {
      rec.paused = false;
      document.getElementById('btnPause').textContent = '일시정지';
      document.getElementById('recStatus').textContent = '녹음 중입니다';
    }
  } else {
    if (Android.pauseRecording()) {
      rec.paused = true;
      document.getElementById('btnPause').textContent = '다시 시작';
      document.getElementById('recStatus').textContent = '일시정지 중입니다';
    }
  }
}
function stopRecording() {
  if (!rec.active) return;
  var res = JSON.parse(Android.stopRecording());
  clearInterval(rec.timer);
  var lec = lectureById(rec.lectureId);
  if (lec) {
    lec.durationMs = res.durationMs || lec.durationMs;
    var title = document.getElementById('recTitle').value.trim();
    if (title) lec.title = title;
    lec.folderId = document.getElementById('recFolder').value;
  }
  rec.active = false; rec.paused = false;
  var id = rec.lectureId; rec.lectureId = null;
  save();
  toast('녹음을 저장했습니다.');
  view = {name: 'detail', lectureId: id, tab: 'summary'};
  render();
}
function cancelRecording() {
  if (!rec.active) return;
  confirmModal('녹음을 취소할까요?', '지금까지 녹음한 내용이 삭제됩니다.', '녹음 삭제', function() {
    Android.cancelRecording();
    clearInterval(rec.timer);
    state.lectures = state.lectures.filter(function(l){return l.id !== rec.lectureId;});
    rec.active = false; rec.paused = false; rec.lectureId = null;
    save(); view = {name: 'home'}; render();
  });
}
function addRecordMemo() {
  var input = document.getElementById('recMemo');
  var text = input.value.trim();
  if (!text) { toast('메모 내용을 입력해 주세요.'); return; }
  var lec = ensureDraftLecture();
  var t = rec.active && window.Android ? Android.recordElapsedMs() : 0;
  lec.memos.push({id: C.uid(), t: t, text: text});
  input.value = '';
  save(); renderRecordMemos(lec);
}
function renderRecordMemos(lec) {
  var el = document.getElementById('recMemoList'); if (!el) return;
  el.innerHTML = lec.memos.slice().sort(function(a, b){return a.t - b.t;}).map(function(m){
    return '<div class="memo-item"><span class="memo-time">' + C.fmtTime(m.t) + '</span><p>' +
      esc(m.text) + '</p></div>';
  }).join('');
}

/* ---------- 저장공간 ---------- */
function audioSizeOf(lec) {
  if (!lec.audioFile || !window.Android || typeof Android.audioSize !== 'function') return 0;
  try { return Number(Android.audioSize(lec.audioFile)) || 0; } catch (e) { return 0; }
}
function storageInfo() {
  if (!window.Android || typeof Android.storageInfo !== 'function') return null;
  try {
    var v = JSON.parse(Android.storageInfo());
    return (v && typeof v === 'object') ? v : null;
  } catch (e) { return null; }
}

/* ---------- detail ---------- */
/* 녹음 → 글로 변환 → 보고서 만들기 3단계 진행 표시.
   스크립트 저장은 별도 단계가 아니다: 변환이 끝나면 자동 저장된다. */
function flowStepsHtml(lec) {
  var stats = C.reportStats(lec);
  var running = !!(typeof asr !== 'undefined' && asr.running && asr.running.lectureId === lec.id);
  var converted = stats.hasScript;
  var steps = [
    {label: '녹음 완료', state: 'done'},
    {label: '글로 변환', state: converted ? 'done' : 'on'},
    {label: '보고서 만들기', state: converted ? 'on' : ''}
  ];
  var html = '<div class="flow-steps" aria-label="진행 단계">' + steps.map(function(s, i) {
    return '<span class="flow-step' + (s.state ? ' ' + s.state : '') + '">' +
      '<span class="flow-num">' + (s.state === 'done' ? '✓' : (i + 1)) + '</span>' +
      s.label + '</span>';
  }).join('<span class="flow-arrow">›</span>') + '</div>';
  if (running) {
    html += '<div class="btn-row"><button class="btn accent big" id="btnNextStep">' +
      '🎙 변환 중이에요 · 진행 보기</button></div>' +
      '<p class="kv" style="margin:8px 0 0">변환이 끝나면 스크립트가 ' +
      '<b>자동으로 저장</b>돼요. 따로 저장할 필요 없어요.</p>';
  } else if (!converted && lec.audioDeleted) {
    html += '<div class="btn-row"><button class="btn accent big" id="btnNextStep">' +
      '📄 보고서 만들기</button></div>' +
      '<p class="kv" style="margin:8px 0 0">음성은 지웠어요. 재생과 다시 변환은 못 하지만 ' +
      '스크립트·요약·메모·손글씨는 그대로 남아 있어요.</p>';
  } else if (!converted) {
    html += '<div class="btn-row"><button class="btn accent big" id="btnNextStep">' +
      '🎙 음성 변환하기</button></div>' +
      '<p class="kv" style="margin:8px 0 0">녹음을 글자로 바꾸는 단계예요. ' +
      '변환이 끝나면 스크립트가 <b>자동으로 저장</b>돼요. 따로 저장할 필요 없어요.</p>';
  } else {
    html += '<div class="btn-row"><button class="btn accent big" id="btnNextStep">' +
      '📄 보고서 만들기</button></div>' +
      '<p class="kv" style="margin:8px 0 0">스크립트는 <b>자동으로 저장</b>돼 있어요. ' +
      '이제 요약 확인부터 파일 저장까지 순서대로 진행하세요.</p>';
  }
  return html;
}
/* 변환 카드로 부드럽게 스크롤: 상단 고정 헤더와 하단 고정 재생 바에
   가려지지 않는 범위 안에 목표 영역(진행률/모델 선택)이 들어오게 한다. */
function scrollToAsrArea(running) {
  var done = false;
  function attempt() {
    if (done) return;
    done = true;
    /* 모델 선택부터 진행률/시작 버튼까지 한 범위로 보고 함께 보이게 한다 */
    var el = document.getElementById('asrModelChoice') ||
      document.getElementById('asrProgressArea') ||
      document.getElementById('asrCard');
    var endEl = document.getElementById('asrProgressArea') || el;
    if (!el) return;
    var header = document.querySelector('header.top');
    var safeTop = (header ? header.getBoundingClientRect().height : 0) + 10;
    var player = document.querySelector('.player');
    var playerH = 0;
    if (player) {
      var pr = player.getBoundingClientRect();
      /* 재생 바가 화면 아래쪽에 붙어 있을 때만 그 높이를 피한다 */
      if (pr.bottom > window.innerHeight - 40) playerH = pr.height + 24;
    }
    var safeBottom = window.innerHeight - playerH - 12;
    var startRect = el.getBoundingClientRect();
    var endRect = endEl.getBoundingClientRect();
    var rect = {top: startRect.top, bottom: endRect.bottom,
      height: endRect.bottom - startRect.top};
    /* 변환 중이고 범위가 화면보다 크면 진행률 영역을 우선해서 보여 준다 */
    if (running && rect.height > safeBottom - safeTop) {
      rect = {top: endRect.top, bottom: endRect.bottom, height: endRect.height};
    }
    var dy = 0;
    if (rect.height > safeBottom - safeTop || rect.top < safeTop) {
      dy = rect.top - safeTop;
    } else if (rect.bottom > safeBottom) {
      dy = rect.bottom - safeBottom;
    }
    if (Math.abs(dy) > 2) {
      window.scrollBy({top: dy, behavior: 'smooth'});
    }
  }
  /* 레이아웃이 잡힌 뒤 계산한다. rAF가 늦어지는 환경 대비 시간 폴백도 둔다. */
  requestAnimationFrame(attempt);
  setTimeout(attempt, 120);
}
function renderDetail() {
  var lec = lectureById(view.lectureId);
  if (!lec) { view = {name: 'home'}; renderHome(); return; }
  var folder = folderById(lec.folderId);
  var html = headerHtml();
  html += '<div class="back-row">' + homeBtnHtml() +
    '<button class="back-btn" id="btnBack" aria-label="폴더로 돌아가기">‹ 폴더</button>' +
    '<h2>' + esc(lec.title) + '</h2></div>';
  var audioBytes = audioSizeOf(lec);
  html += '<div class="card"><span class="meta" style="color:var(--muted);font-size:13.5px">' +
    esc(folder ? folder.name : '') + ' · ' + C.fmtDate(lec.date) +
    (lec.durationMs ? ' · ' + C.fmtTime(lec.durationMs) : '') +
    (lec.audioFile && audioBytes ? ' · 음성 ' + fmtBytes(audioBytes) : '') +
    (lec.audioDeleted ? ' · 음성 지움' : '') + '</span>';
  if ((lec.keywords || []).length) {
    html += '<div class="chips">' + lec.keywords.map(function(k){
      return '<span class="chip">' + esc(k) + '</span>';
    }).join('') + '</div>';
  }
  html += flowStepsHtml(lec);
  html += '<div class="btn-row">' +
    '<button class="btn small" id="btnExport">파일로 저장</button>' +
    '<button class="btn small" id="btnRename">제목 수정</button>' +
    '<button class="btn small" id="btnMoveFolder">폴더로 이동</button>' +
    (lec.audioFile
      ? '<button class="btn small" id="btnDeleteAudio">음성만 지우기</button>' : '') +
    '<button class="btn small danger" id="btnDeleteLecture">삭제</button></div></div>';
  html += '<div class="tabs">' +
    ['summary|요약', 'memo|메모', 'script|스크립트', 'hand|✏️ 손글씨'].map(function(t) {
      var p = t.split('|');
      return '<button data-tab="' + p[0] + '"' + (view.tab === p[0] ? ' class="on"' : '') + '>' + p[1] + '</button>';
    }).join('') + '</div>';
  html += '<div id="tabBody"></div>';
  html += playerHtml(lec);
  appEl.innerHTML = html;
  bindHeader(); bindHomeBtn();
  document.getElementById('btnBack').onclick = function() {
    stopPlayerUi();
    view = folder ? {name: 'folder', folderId: folder.id} : {name: 'home'};
    render();
  };
  document.getElementById('btnRename').onclick = function() { renameModal(lec); };
  document.getElementById('btnMoveFolder').onclick = function() { moveFolderModal(lec); };
  /* 다음 단계 버튼은 헤더에 하나만 둔다(어느 탭에서든 한 번만 보이게).
     요약 탭에서 고치던 내용이 있으면 먼저 저장하고 넘어간다. */
  function saveSummaryDraftIfAny() {
    var ta = document.getElementById('summaryText');
    if (ta) { noteSummaryEdited(lec, ta.value); save(); }
  }
  document.getElementById('btnNextStep').onclick = function() {
    saveSummaryDraftIfAny();
    if ((C.reportStats(lec).hasScript || lec.audioDeleted) &&
        !(asr.running && asr.running.lectureId === lec.id)) {
      openReportWizard(lec);
    } else {
      var running = !!(asr.running && asr.running.lectureId === lec.id);
      view.tab = 'script'; renderDetail();
      scrollToAsrArea(running);
    }
  };
  document.getElementById('btnExport').onclick = function() {
    saveSummaryDraftIfAny(); exportModal(lec);
  };
  var btnDeleteAudio = document.getElementById('btnDeleteAudio');
  if (btnDeleteAudio) btnDeleteAudio.onclick = function() {
    if (asr.running && asr.running.lectureId === lec.id) {
      toast('변환 중에는 음성을 지울 수 없어요. 변환이 끝나면 지워 주세요.');
      return;
    }
    if (!window.Android) { toast('음성 지우기는 앱에서만 동작합니다.'); return; }
    var converted = C.reportStats(lec).hasScript;
    var sizeText = audioBytes ? ' 음성 ' + fmtBytes(audioBytes) + '만큼 공간이 비워져요.' : '';
    confirmModal('음성만 지울까요?',
      converted
        ? '재생과 다시 변환은 못 해요. 스크립트와 보고서는 그대로 남아요. ' +
          '요약·메모·손글씨도 그대로 남아요.' + sizeText
        : '아직 글로 변환하지 않았어요. 음성을 지우면 재생도 변환도 못 해요. ' +
          '스크립트·요약·메모·손글씨는 그대로 남아요.' + sizeText,
      '음성만 지우기', function() {
        var ok = false;
        try { ok = !!Android.deleteAudio(lec.audioFile); } catch (e) { ok = false; }
        if (!ok && typeof Android.audioExists === 'function' &&
            Android.audioExists(lec.audioFile)) {
          toast('음성을 지우지 못했습니다.');
          return;
        }
        stopPlayerUi();
        lec.audioFile = '';
        lec.audioDeleted = true;
        save(); renderDetail();
        toast('음성만 지웠어요. 스크립트와 보고서는 남아 있어요.');
      });
  };
  document.getElementById('btnDeleteLecture').onclick = function() {
    confirmModal('강의를 삭제할까요?', '"' + lec.title + '" 녹음과 메모, 손글씨가 모두 삭제됩니다.',
      '삭제', function() {
        if (lec.audioFile && window.Android) Android.deleteAudio(lec.audioFile);
        state.lectures = state.lectures.filter(function(l){return l.id !== lec.id;});
        save(); view = {name: 'home'}; render(); toast('삭제했습니다.');
      });
  };
  appEl.querySelectorAll('[data-tab]').forEach(function(el) {
    el.onclick = function(){ view.tab = el.dataset.tab; renderDetail(); };
  });
  renderTab(lec);
  bindPlayer(lec);
}
function renameModal(lec) {
  var m = modal('<h3>제목 수정</h3><input class="text" id="newTitle" value="' + esc(lec.title) + '">' +
    '<label class="lbl">폴더</label><select class="folder-sel" id="moveFolder">' +
    state.folders.map(function(f){
      return '<option value="' + f.id + '"' + (f.id === lec.folderId ? ' selected' : '') + '>' +
        esc(f.name) + '</option>';
    }).join('') + '</select>' +
    '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
    '<button class="btn primary" id="mOk">저장</button></div>');
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mOk').onclick = function() {
    var t = m.querySelector('#newTitle').value.trim();
    if (t) lec.title = t;
    lec.folderId = m.querySelector('#moveFolder').value;
    save(); closeModal(); renderDetail();
  };
}
function renderTab(lec) {
  var el = document.getElementById('tabBody');
  if (view.tab === 'summary') {
    var stats = C.reportStats(lec);
    /* 보고서 만들기/파일로 저장 버튼은 위쪽 헤더에만 있다(중복 방지). */
    el.innerHTML = '<div class="card"><p class="desc" style="color:var(--muted);font-size:14px;margin-top:0">' +
      (stats.hasScript
        ? '변환된 스크립트를 바탕으로 핵심 문장과 키워드, 시험 포인트를 뽑아 요약 초안을 만듭니다. ' +
          '메모와 확정 손글씨를 표시한 시간대도 시험 포인트 후보에 들어가요. 만든 뒤 자유롭게 고칠 수 있어요.'
        : '아직 스크립트가 없습니다. 스크립트 탭에서 음성 변환을 하거나 강의 내용을 넣으면 요약 초안을 만들 수 있어요.') +
      '</p>' +
      '<textarea class="big" id="summaryText" placeholder="아직 요약이 없습니다. 아래 버튼으로 초안을 만들어 보세요.">' +
      esc(lec.summary || '') + '</textarea>' +
      '<div class="btn-row"><button class="btn accent" id="btnMakeSummary">요약 초안 만들기</button>' +
      '<button class="btn primary" id="btnSaveSummary">요약 저장</button></div></div>';
    document.getElementById('btnMakeSummary').onclick = function() {
      if (!C.scriptTextOf(lec).trim()) {
        toast('먼저 스크립트 탭에서 음성 변환을 하거나 강의 내용을 넣어 주세요.');
        view.tab = 'script'; renderDetail(); return;
      }
      setSummaryDraft(lec);
      save(); renderDetail(); toast('요약 초안을 만들었습니다.');
    };
    document.getElementById('btnSaveSummary').onclick = function() {
      noteSummaryEdited(lec, document.getElementById('summaryText').value);
      save(); toast('요약을 저장했습니다.'); renderDetail();
    };
  } else if (view.tab === 'memo') {
    var pages = lec.pages || [];
    var timeline = lec.memos.map(function(m){ return {kind: 'memo', t: m.t, memo: m}; })
      .concat(pages.map(function(pg, i){
        return {kind: 'hand', t: pg.recT, page: pg, idx: i};
      }).filter(function(item){ return C.pageHasContent(item.page); }))
      .sort(function(a, b){
        if (a.t == null && b.t == null) return 0;
        if (a.t == null) return 1;
        if (b.t == null) return -1;
        return a.t - b.t;
      });
    el.innerHTML = '<div class="card"><div style="display:flex;align-items:center;gap:10px">' +
      '<h3 style="margin:0;flex:1">메모 · 손글씨 시간순</h3>' +
      '<button class="btn accent" id="btnOpenHandTop">✏️ 손글씨</button></div>' +
      (timeline.length ? timeline.map(function(item){
        if (item.kind === 'memo') {
          return '<div class="memo-item"><button class="memo-time" data-seek="' + item.memo.t + '">' +
            C.fmtTime(item.memo.t) + '</button><p>' + esc(item.memo.text) + '</p>' +
            '<button class="del" data-del-memo="' + item.memo.id + '">✕</button></div>';
        }
        return '<div class="memo-item"><button class="memo-time" data-hand-open="' + item.idx + '">' +
          pageTimeLabel(item.page) + '</button>' +
          '<p>✏️ 손글씨 ' + (item.idx + 1) + '쪽 · ' + pageStateLabel(item.page) +
          (C.pageIsTemp(item.page) ? ' (보고서 제외)' : '') + '</p>' +
          '<button class="btn small" data-hand-open="' + item.idx + '">열기</button></div>';
      }).join('') : '<div class="empty">메모가 없습니다. 시간을 눌러 해당 구간을 들을 수 있어요.</div>') +
      '<input class="text" id="newMemo" placeholder="지금 듣는 위치에 메모 추가" style="margin-top:12px">' +
      '<div class="btn-row"><button class="btn small" id="btnAddMemo2">메모 추가</button></div></div>' +
      '<div class="card"><h3 style="margin-top:0">손글씨 노트</h3>' +
      '<p class="desc" style="color:var(--muted);font-size:14px">페이지 ' + pages.length +
      '쪽 · 볼펜, 연필, 사인펜, 형광펜과 스티커 30종으로 꾸밀 수 있어요. ' +
      '녹음 중에 쓴 페이지는 시간이 찍혀 그 구간으로 바로 이동할 수 있습니다. ' +
      '손글씨는 임시보관되다가 저장 버튼을 눌러 확정한 페이지만 보고서에 들어가요.</p>' +
      '<div class="btn-row"><button class="btn accent" id="btnOpenHand">✏️ 손글씨 노트 열기</button></div></div>';
    el.querySelectorAll('[data-seek]').forEach(function(b) {
      b.onclick = function(){ playLecture(lec, parseInt(b.dataset.seek, 10)); };
    });
    el.querySelectorAll('[data-hand-open]').forEach(function(b) {
      b.onclick = function(){ openHandPageAt(lec, parseInt(b.dataset.handOpen, 10)); };
    });
    el.querySelectorAll('[data-del-memo]').forEach(function(b) {
      b.onclick = function() {
        lec.memos = lec.memos.filter(function(m){return m.id !== b.dataset.delMemo;});
        save(); renderTab(lec);
      };
    });
    document.getElementById('btnAddMemo2').onclick = function() {
      var input = document.getElementById('newMemo');
      var text = input.value.trim();
      if (!text) { toast('메모 내용을 입력해 주세요.'); return; }
      var t = 0;
      if (window.Android) {
        var st = JSON.parse(Android.playState());
        if (st.file === lec.audioFile) t = st.positionMs;
      }
      lec.memos.push({id: C.uid(), t: t, text: text});
      save(); renderTab(lec);
    };
    document.getElementById('btnOpenHand').onclick = function(){ openHandwriting(lec.id); };
    document.getElementById('btnOpenHandTop').onclick = function(){ openHandwriting(lec.id); };
  } else if (view.tab === 'hand') {
    var hpages = lec.pages || [];
    var confirmedCount = hpages.filter(function(p){ return C.pageConfirmed(p); }).length;
    var tempCount = hpages.filter(function(p){ return C.pageIsTemp(p); }).length;
    el.innerHTML = '<div class="card"><h3 style="margin-top:0">손글씨 노트</h3>' +
      '<p class="desc" style="color:var(--muted);font-size:14px">볼펜, 연필, 사인펜, 형광펜과 지우개, ' +
      '속지 5종(무지·줄·도트·모눈·원고지), 스티커 30종으로 꾸밀 수 있어요. ' +
      'S펜 필압과 손바닥 방지도 됩니다.</p>' +
      '<p class="kv">지금까지 <b>' + hpages.length + '쪽</b>이 있습니다. ' +
      '확정 <b>' + confirmedCount + '쪽</b>은 보고서에 들어가고, ' +
      '임시 <b>' + tempCount + '쪽</b>은 저장 버튼을 눌러 확정해야 보고서에 들어갑니다.</p>' +
      '<div class="btn-row"><button class="btn accent" id="btnOpenHandTab">✏️ 손글씨 노트 열기</button>' +
      '<button class="btn primary" id="btnToKeyboardTab">⌨️ 자판 입력</button></div>' +
      (hpages.length ? '<div class="btn-row">' + hpages.map(function(p, i) {
        return '<button class="btn small" data-hand-page="' + i + '">' + (i + 1) + '쪽 · ' +
          pageTimeLabel(p) + ' · ' + pageStateLabel(p) + ' 열기</button>';
      }).join('') + '</div>' : '') + '</div>';
    document.getElementById('btnOpenHandTab').onclick = function(){ openHandwriting(lec.id); };
    document.getElementById('btnToKeyboardTab').onclick = function() {
      view.tab = 'memo'; renderDetail(); focusMemoInput('newMemo');
    };
    el.querySelectorAll('[data-hand-page]').forEach(function(b) {
      b.onclick = function(){ openHandPageAt(lec, parseInt(b.dataset.handPage, 10)); };
    });
  } else {
    renderScriptTab(lec, el);
  }
}

/* ---------- 음성 변환 (ASR) ---------- */
/* 네이티브 브리지 계약:
   Android.asrStatus() -> JSON {supported, abi, modelReady, modelBytes,
     downloading, downloadPercent, downloadBytes, totalBytes, error}
   Android.asrDownloadModel()/asrCancelDownload()/asrDeleteModel() -> boolean
   Android.asrStart(lectureId, audioFile, prompt, resumeFromMs) -> JSON {ok,error}
   Android.asrPause()/asrResume()/asrCancel() -> boolean
   Android.asrState() -> JSON {running, paused, lectureId, percent, doneMs, totalMs}
   이벤트는 window.__asrEvent(jsonString)로 온다.
   브라우저 등 Android 객체가 없으면 모든 호출을 건너뛰고 안내만 한다. */
var asr = {
  status: null,            // 마지막 asrStatus 결과
  running: null,           // {lectureId, percent, doneMs, totalMs, paused}
  pendingLectureId: null,  // 모델 다운로드 후 이어서 변환할 강의
  pendingResume: false,
  pendingModelId: null,    // 다운로드 안내 중인 모델
  pendingAutoStart: false  // 받은 뒤 바로 변환 시작할지
};
var scriptDraft = {lectureId: null, manual: null, terms: null};

function asrBridge() {
  return (window.Android && typeof Android.asrStatus === 'function') ? Android : null;
}
function asrParse(json, fallback) {
  try {
    var v = (typeof json === 'string') ? JSON.parse(json) : json;
    return (v && typeof v === 'object') ? v : fallback;
  } catch (e) { return fallback; }
}
function refreshAsrStatus() {
  var b = asrBridge();
  if (!b) { asr.status = null; return null; }
  try { asr.status = asrParse(b.asrStatus(), null); } catch (e) { asr.status = null; }
  return asr.status;
}
/* 앱을 다시 열었을 때 변환 상태 복원: 네이티브가 진실, 강의 asr 기록과 맞춤 */
function refreshAsrState() {
  var b = asrBridge();
  if (!b || typeof b.asrState !== 'function') return null;
  var st = null;
  try { st = asrParse(b.asrState(), null); } catch (e) { st = null; }
  if (st && st.running) {
    asr.running = {lectureId: st.lectureId, percent: st.percent || 0,
      doneMs: st.doneMs || 0, totalMs: st.totalMs || 0, paused: !!st.paused};
    var lec = lectureById(st.lectureId);
    if (lec) {
      lec.asr = {status: st.paused ? 'paused' : 'running', percent: st.percent || 0,
        doneMs: st.doneMs || 0, totalMs: st.totalMs || 0, updatedAt: Date.now()};
    }
  }
  /* running=false라고 바로 지우지 않는다: 변환 시작 직후에는 네이티브
     상태 반영이 늦을 수 있고, 종료는 done/error/취소 이벤트가 알린다. */
  return st;
}
function fmtBytes(n) {
  n = Number(n) || 0;
  if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(n >= 100 * 1024 * 1024 ? 0 : 1) + 'MB';
  if (n >= 1024) return Math.round(n / 1024) + 'KB';
  return n + 'B';
}
function syncScriptFromSegments(lec) {
  if ((lec.segments || []).length) lec.script = C.segmentsToText(lec.segments);
}
/* 변환 모델 두 가지: 변환할 때마다 골라 쓸 수 있고 마지막 선택을 기억한다. */
var ASR_MODELS = [
  {id: 'small', name: '기본 · 빠름', sizeLabel: '190MB',
   desc: '1시간 강의 약 6~15분. 평소 변환에 권장해요.'},
  {id: 'turbo', name: '정확도 우선', sizeLabel: '574MB',
   desc: '더 정확하지만 느려요. 1시간 강의 약 25~45분, 충전하면서 변환하는 것을 권해요. 폰이 뜨거워질 수 있습니다.'}
];
function asrModelMeta(id) {
  return ASR_MODELS.find(function(m){ return m.id === id; }) || ASR_MODELS[0];
}
function asrSelectedModelId(st) {
  st = st || asr.status;
  return (st && st.selectedModel) || 'small';
}
function asrModelState(st, id) {
  if (st && Array.isArray(st.models)) {
    var found = st.models.find(function(m){ return m.id === id; });
    if (found) return found;
  }
  /* 예전 상태 형식 대비 */
  if (id === 'small' && st) {
    return {id: 'small', ready: !!st.modelReady, bytes: st.modelBytes || 0,
      totalBytes: st.totalBytes || 190085487, partBytes: 0,
      downloading: !!st.downloading, downloadPercent: st.downloadPercent || 0};
  }
  return {id: id, ready: false, bytes: 0,
    totalBytes: id === 'turbo' ? 574041195 : 190085487, partBytes: 0,
    downloading: false, downloadPercent: 0};
}
function asrModelNoteHtml(modelId) {
  var meta = asrModelMeta(modelId || asrSelectedModelId());
  return '<b>' + esc(meta.name) + ' 모델</b>은 <b>약 ' + meta.sizeLabel + '</b>이고, ' +
    '한 번만 내려받으면 그 뒤로는 인터넷 없이 폰 안에서 무료로 변환합니다. ' +
    '와이파이에서 받는 것을 권해요.<br>' +
    '한 번 받으면 <b>앱이 업데이트돼도 다시 받지 않아도 됩니다.</b> ' +
    '앱을 삭제하거나 앱 데이터를 지울 때만 다시 받으면 돼요.<br>' +
    (meta.id === 'turbo'
      ? '정확도 우선 모델은 변환이 느리고 배터리를 많이 쓰니, <b>충전하면서</b> 변환하는 것을 권해요.<br>'
      : '') +
    '저장 위치는 앱 내부 저장소(폰 저장공간)이며, 지우고 싶으면 ' +
    '설정 &gt; 음성 변환 모델에서 삭제할 수 있습니다.';
}
function updateDownloadUi(percent, downloadBytes, totalBytes) {
  percent = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  document.querySelectorAll('[data-asr-dl-bar]').forEach(function(el) {
    el.style.width = percent + '%';
  });
  document.querySelectorAll('[data-asr-dl-text]').forEach(function(el) {
    el.textContent = '모델 받는 중… ' + percent + '%' +
      (totalBytes ? ' (' + fmtBytes(downloadBytes) + ' / ' + fmtBytes(totalBytes) + ')' : '');
  });
}
function downloadProgressHtml() {
  return '<div class="asr-bar"><i data-asr-dl-bar style="width:0%"></i></div>' +
    '<p class="kv" data-asr-dl-text>모델 받는 중… 0%</p>';
}
/* 모델 다운로드 안내 팝업. autoStart면 받은 뒤 pendingLectureId 변환으로 이어진다. */
function downloadModelModal(pendingLectureId, resume, modelId, autoStart) {
  asr.pendingLectureId = pendingLectureId || null;
  asr.pendingResume = !!resume;
  asr.pendingModelId = modelId || asrSelectedModelId();
  asr.pendingAutoStart = !!autoStart;
  var st = refreshAsrStatus();
  if (!asrBridge()) {
    modal('<h3>음성 변환은 아이폰 웹에서 안 돼요</h3>' +
      '<p class="kv">변환 모델은 안드로이드 앱 전용이라 웹에서는 음성 변환을 쓸 수 없습니다. ' +
      '안드로이드 앱에서 변환하거나 Muse 연동으로 맡겨 주세요. 스크립트 직접 입력은 웹에서도 됩니다.</p>' +
      '<div class="btn-row"><button class="btn primary" id="mOk">확인</button></div>')
      .querySelector('#mOk').onclick = closeModal;
    return;
  }
  if (st && st.supported === false) {
    modal('<h3>이 기기에서는 변환할 수 없어요</h3>' +
      '<p class="kv">음성 변환은 64비트(arm64) 기기에서만 동작합니다. ' +
      '이 기기(' + esc(st.abi || '알 수 없음') + ')에서는 변환 기능을 쓸 수 없어요. ' +
      '스크립트 직접 입력과 요약 만들기는 그대로 쓸 수 있습니다.</p>' +
      '<div class="btn-row"><button class="btn primary" id="mOk">확인</button></div>')
      .querySelector('#mOk').onclick = closeModal;
    return;
  }
  var meta = asrModelMeta(asr.pendingModelId);
  var downloading = !!(st && st.downloading && st.downloadingModel === meta.id);
  var m = modal('<h3>' + esc(meta.name) + ' 모델 받기</h3>' +
    '<p class="kv">' + esc(meta.desc) + '</p>' +
    '<p class="kv">' + asrModelNoteHtml(meta.id) + '</p>' +
    (st && st.error ? '<p class="kv" style="color:#c0392b">지난번 받기 오류: ' +
      esc(st.error) + '</p>' : '') +
    '<div id="asrDlArea">' + (downloading ? downloadProgressHtml() : '') + '</div>' +
    '<div class="btn-row"><button class="btn" id="mCancel">' +
    (downloading ? '받기 취소' : '취소') + '</button>' +
    (downloading ? '' : '<button class="btn primary" id="mDownload">모델 받기 (' + meta.sizeLabel + ')</button>') +
    '</div>');
  if (downloading) {
    updateDownloadUi(st.downloadPercent, st.downloadBytes, st.totalBytes);
  }
  m.querySelector('#mCancel').onclick = function() {
    if (downloading) {
      try { Android.asrCancelDownload(); } catch (e) {}
      asr.pendingLectureId = null;
      toast('모델 받기를 취소했습니다.');
    }
    closeModal();
    refreshAsrStatus();
    if (view.name === 'settings') { renderSettings(); reopenDetails(7); }
  };
  var dlBtn = m.querySelector('#mDownload');
  if (dlBtn) dlBtn.onclick = function() { startModelDownload(meta.id); };
}
function startModelDownload(modelId) {
  var b = asrBridge();
  if (!b) { toast('음성 변환은 앱에서만 가능합니다.'); return; }
  var ok = false;
  try { ok = !!b.asrDownloadModel(modelId || asrSelectedModelId()); } catch (e) { ok = false; }
  if (!ok) { toast('모델 받기를 시작하지 못했습니다. 인터넷 연결을 확인해 주세요.'); return; }
  var area = document.getElementById('asrDlArea');
  if (area) area.innerHTML = downloadProgressHtml();
  var setArea = document.getElementById('asrSetDlArea');
  if (setArea) setArea.innerHTML = downloadProgressHtml();
  var dlBtn = document.getElementById('mDownload');
  if (dlBtn) dlBtn.remove();
  var cancelBtn = document.getElementById('mCancel');
  if (cancelBtn) {
    cancelBtn.textContent = '받기 취소';
    cancelBtn.onclick = function() {
      try { Android.asrCancelDownload(); } catch (e) {}
      asr.pendingLectureId = null;
      closeModal();
      toast('모델 받기를 취소했습니다.');
      refreshAsrStatus();
      if (view.name === 'settings') { renderSettings(); reopenDetails(7); }
    };
  }
  toast('모델을 받기 시작했습니다. 와이파이를 유지해 주세요.');
}
/* 변환 시작 흐름: 녹음 확인 -> 모델 확인 -> 직접 입력 병합/교체 -> 시작 */
function convertFlow(lec, resume) {
  if (!lec.audioFile) { toast('녹음 파일이 없어 변환할 수 없습니다.'); return; }
  if (rec.active) { toast('녹음 중에는 변환할 수 없어요. 녹음을 먼저 종료해 주세요.'); return; }
  if (!asrBridge()) { downloadModelModal(lec.id, resume); return; }
  refreshAsrState();
  if (asr.running && asr.running.lectureId !== lec.id) {
    toast('다른 강의를 변환 중입니다. 끝나거나 취소한 뒤에 시작해 주세요.');
    return;
  }
  if (asr.running && asr.running.lectureId === lec.id) {
    toast(asr.running.paused ? '일시정지 중입니다. 이어하기를 눌러 주세요.' : '이미 변환 중입니다.');
    return;
  }
  var st = refreshAsrStatus();
  if (st && st.supported === false) { downloadModelModal(lec.id, resume); return; }
  var selectedId = asrSelectedModelId(st);
  if (!st || !asrModelState(st, selectedId).ready) {
    downloadModelModal(lec.id, resume, selectedId, true);
    return;
  }
  var hasManual = !(lec.segments || []).length &&
    !!String(lec.script || '').trim();
  if (hasManual && !resume) { manualChoiceModal(lec); return; }
  if (!resume && (lec.segments || []).length) {
    confirmModal('처음부터 다시 변환할까요?',
      '지금까지 변환된 구간 ' + lec.segments.length + '개가 새 결과로 교체됩니다. ' +
      '직접 고친 구간 내용도 함께 바뀝니다.',
      '다시 변환', function() { doStartAsr(lec, false, null); });
    return;
  }
  doStartAsr(lec, resume, null);
}
function manualChoiceModal(lec) {
  var m = modal('<h3>직접 입력한 스크립트가 있어요</h3>' +
    '<p class="kv">변환 결과를 어떻게 할까요?</p>' +
    '<div class="radio-row" style="margin-top:10px">' +
    '<label><input type="radio" name="manualMode" value="merge" checked>' +
    '<span><b>병합</b> · 직접 입력한 글은 메모와 보고서에 따로 보존하고, ' +
    '변환 구간을 스크립트로 씁니다 (권장)</span></label>' +
    '<label><input type="radio" name="manualMode" value="replace">' +
    '<span><b>교체</b> · 직접 입력한 글을 지우고 변환 결과만 씁니다</span></label>' +
    '</div>' +
    '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
    '<button class="btn primary" id="mOk">변환 시작</button></div>');
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mOk').onclick = function() {
    var el = m.querySelector('input[name=manualMode]:checked');
    var mode = el ? el.value : 'merge';
    closeModal();
    doStartAsr(lec, false, mode);
  };
}
function doStartAsr(lec, resume, manualMode) {
  var b = asrBridge();
  if (!b) { toast('음성 변환은 앱에서만 가능합니다.'); return; }
  var folder = folderById(lec.folderId);
  var terms = folder ? (folder.terms || '') : '';
  var prompt = C.buildAsrPrompt(folder ? folder.name : '', terms);
  var resumeFromMs = resume ? C.lastSegmentEndMs(lec.segments) : 0;
  var res = null;
  try {
    res = asrParse(b.asrStart(lec.id, lec.audioFile, prompt, resumeFromMs), null);
  } catch (e) { res = null; }
  if (!res || !res.ok) {
    toast('변환을 시작하지 못했습니다' + (res && res.error ? ': ' + res.error : '.'));
    return;
  }
  if (!resume) {
    if (manualMode === 'merge' && String(lec.script || '').trim()) {
      lec.manualScript = String(lec.script);
      lec.memos = lec.memos || [];
      lec.memos.push({id: C.uid(), t: 0,
        text: '[직접 입력 스크립트 보존]\n' + lec.manualScript});
    } else if (manualMode === 'replace') {
      lec.manualScript = '';
    }
    lec.segments = [];
    lec.script = '';
  }
  lec.asr = {status: 'running', percent: 0, doneMs: resumeFromMs,
    totalMs: lec.durationMs || 0, updatedAt: Date.now()};
  asr.running = {lectureId: lec.id, percent: 0, doneMs: resumeFromMs,
    totalMs: lec.durationMs || 0, paused: false, startedAt: Date.now()};
  scriptDraft = {lectureId: null, manual: null, terms: null};
  save(true);
  toast(resume ? '이어서 변환을 시작했습니다.' : '음성 변환을 시작했습니다. 구간이 되는 대로 아래에 나타나요.');
  if (view.name === 'detail' && view.lectureId === lec.id) {
    view.tab = 'script'; renderDetail();
  }
}
function asrProgressHtml(lec) {
  var run = (asr.running && asr.running.lectureId === lec.id) ? asr.running : null;
  var info = lec.asr || {};
  var percent = Math.max(0, Math.min(100,
    Math.round(Number(run ? run.percent : info.percent) || 0)));
  var doneMs = Number(run ? run.doneMs : info.doneMs) || 0;
  var totalMs = Number(run ? run.totalMs : info.totalMs) || lec.durationMs || 0;
  var remainMs = Math.max(0, totalMs - doneMs);
  var statusText;
  if (run && run.paused) statusText = '일시정지 중 · ' + percent + '%';
  else if (run) statusText = '변환 중 · ' + percent + '%';
  else if (info.status === 'done') statusText = '변환 완료';
  else if (info.status === 'error') statusText = '변환 오류' + (info.error ? ': ' + info.error : '');
  else if ((lec.segments || []).length) statusText = '일부 변환됨 · 이어서 변환할 수 있어요';
  else statusText = '아직 변환하지 않았습니다';
  var elapsedMs = run && run.startedAt ? Date.now() - run.startedAt : 0;
  var html = '<p class="kv" id="asrStatusLine"><b>' + esc(statusText) + '</b>' +
    (totalMs ? ' · ' + C.fmtTime(doneMs) + ' / ' + C.fmtTime(totalMs) +
      (run ? ' · 남은 구간 약 ' + C.fmtTime(remainMs) +
        ' · 경과 <span id="asrElapsed">' + C.fmtTime(elapsedMs) + '</span>' : '') : '') + '</p>' +
    (run && !run.paused
      ? '<p class="desc">구간이 끝날 때마다 진행률이 올라가요. 정확도 우선 모델은 ' +
        '첫 구간이 오래 걸릴 수 있어요.</p>' : '');
  if (run || info.status === 'running' || info.status === 'paused') {
    html += '<div class="asr-bar"><i id="asrBarFill" style="width:' + percent + '%"></i></div>';
  }
  if (lec.audioDeleted && !run) {
    html += '<p class="kv">음성은 지웠어요. 재생과 다시 변환은 못 하지만, ' +
      '변환된 스크립트와 보고서는 그대로 남아 있어요.</p>';
    return html;
  }
  html += '<div class="btn-row" id="asrButtons">';
  if (run && !run.paused) {
    html += '<button class="btn" id="btnAsrPause">일시정지</button>' +
      '<button class="btn danger" id="btnAsrCancel">변환 취소</button>';
  } else if (run && run.paused) {
    html += '<button class="btn primary" id="btnAsrResume">이어하기</button>' +
      '<button class="btn danger" id="btnAsrCancel">변환 취소</button>';
  } else if ((lec.segments || []).length && info.status !== 'done') {
    html += '<button class="btn primary" id="btnAsrResumeFrom">이어서 변환</button>' +
      '<button class="btn" id="btnAsrRestart">처음부터 다시 변환</button>';
  } else if ((lec.segments || []).length) {
    html += '<button class="btn" id="btnAsrRestart">다시 변환하기</button>';
  } else {
    html += '<button class="btn primary" id="btnAsrStart">🎙 음성 변환하기</button>';
  }
  html += '</div>';
  return html;
}
function segmentListHtml(lec) {
  var segs = C.normalizeSegments(lec.segments);
  if (!segs.length) {
    return '<div class="empty">변환된 구간이 아직 없습니다.<br>' +
      '위 버튼으로 변환하면 시간과 함께 여기에 나타나요.</div>';
  }
  return segs.map(function(g, i) {
    return '<div class="segment-item">' +
      '<button class="memo-time" data-seg-play="' + g.startMs + '" ' +
      'aria-label="' + C.fmtTime(g.startMs) + '부터 재생">' + C.fmtTime(g.startMs) + '</button>' +
      '<button class="segment-text" data-seg-edit="' + i + '">' + esc(g.text) + '</button></div>';
  }).join('');
}
function preserveScriptDraft(lec) {
  var manual = document.getElementById('scriptText');
  var terms = document.getElementById('folderTerms');
  if (manual || terms) {
    scriptDraft = {lectureId: lec.id,
      manual: manual ? manual.value : null,
      terms: terms ? terms.value : null};
  }
}
/* 변환이 끝난(또는 일부 변환된) 녹음이면 스크립트 탭 맨 위에
   다음 행동(보고서 만들기/요약 보기/파일로 저장)을 크게 보여 준다. */
function reportDoneCardHtml(lec) {
  var stats = C.reportStats(lec);
  var running = !!(asr.running && asr.running.lectureId === lec.id);
  if (running || !stats.segments) return '';
  var partial = lec.asr && lec.asr.status !== 'done';
  return '<div class="card done-card">' +
    '<h3 style="margin:0 0 6px">' +
    (partial ? '🎙 일부 변환됐어요 · 지금 보고서로 만들 수도 있어요'
             : '✅ 변환 완료 · 이제 보고서로 만들 수 있어요') + '</h3>' +
    '<p class="kv" style="margin:0">시간 표시가 붙은 구간 ' + stats.segments + '개가 자동으로 저장돼 있어요. ' +
    '위쪽 <b>보고서 만들기</b>를 누르면 요약 확인부터 파일 저장까지 순서대로 안내해요.</p>' +
    '<div class="btn-row">' +
    '<button class="btn big" id="btnSummaryDone">요약 보기</button>' +
    '</div></div>';
}

/* 변환 시작 카드의 모델 선택: 변환할 때마다 고를 수 있고 마지막 선택을 기억한다.
   받지 않은 모델을 고르면 다운로드 안내로 이어진다. */
function asrModelChoiceHtml(lec) {
  if (lec.audioDeleted) return '';
  if (!asrBridge()) return '';
  var st = refreshAsrStatus();
  if (st && st.supported === false) return '';
  var selectedId = asrSelectedModelId(st);
  var running = !!(asr.running && asr.running.lectureId === lec.id);
  var html = '<label class="lbl">이번 변환에 쓸 모델</label>' +
    '<div class="radio-row" id="asrModelChoice">';
  ASR_MODELS.forEach(function(meta) {
    var ms = asrModelState(st, meta.id);
    var stateText = ms.ready ? '준비 완료'
      : (ms.downloading ? '받는 중 ' + Math.round(ms.downloadPercent || 0) + '%'
        : '아직 받지 않음 · ' + meta.sizeLabel + ' 받기 필요');
    html += '<label><input type="radio" name="asrModelChoice" value="' + meta.id + '"' +
      (selectedId === meta.id ? ' checked' : '') + (running ? ' disabled' : '') + '>' +
      '<span><b>' + esc(meta.name) + '</b> · ' + esc(meta.desc) +
      '<br><span style="color:var(--muted);font-size:13px">' + stateText + '</span></span></label>';
  });
  html += '</div>' +
    '<div class="btn-row"><button class="btn small" id="btnAsrModelSettings">설정에서 모델 관리</button></div>';
  return html;
}
function bindAsrModelChoice(lec) {
  document.querySelectorAll('input[name=asrModelChoice]').forEach(function(radio) {
    radio.onchange = function() {
      if (!radio.checked) return;
      var b = asrBridge();
      var ok = false;
      try { ok = !!(b && b.asrSelectModel(radio.value)); } catch (e) { ok = false; }
      if (!ok) {
        toast('변환이나 다운로드 중에는 모델을 바꿀 수 없어요.');
        preserveScriptDraft(lec); renderTab(lec);
        return;
      }
      var st = refreshAsrStatus();
      var meta = asrModelMeta(radio.value);
      if (!asrModelState(st, radio.value).ready) {
        preserveScriptDraft(lec);
        downloadModelModal(lec.id, false, radio.value, false);
      } else {
        toast(meta.name + ' 모델로 변환합니다. 다음에도 이 모델이 먼저 선택돼요.');
        preserveScriptDraft(lec); renderTab(lec);
      }
    };
  });
  var settingsBtn = document.getElementById('btnAsrModelSettings');
  if (settingsBtn) settingsBtn.onclick = function() {
    preserveScriptDraft(lec);
    view = {name: 'settings'};
    renderSettings(); reopenDetails(7);
  };
}
function renderScriptTab(lec, el) {
  refreshAsrState();
  var folder = folderById(lec.folderId);
  var draftHere = scriptDraft.lectureId === lec.id;
  var termsVal = draftHere && scriptDraft.terms != null
    ? scriptDraft.terms : (folder ? (folder.terms || '') : '');
  var manualVal = draftHere && scriptDraft.manual != null
    ? scriptDraft.manual : (lec.manualScript || ((lec.segments || []).length ? '' : (lec.script || '')));
  el.innerHTML = reportDoneCardHtml(lec) +
    '<div class="card" id="asrCard"><h3 style="margin-top:0">🎙 음성 변환</h3>' +
    '<p class="desc" style="color:var(--muted);font-size:14px;margin-top:0">' +
    '녹음을 폰 안에서 글자로 바꿉니다. 한 번 모델을 받으면 오프라인으로 무료 변환되고, ' +
    '변환이 끝나면 스크립트가 자동으로 저장돼요. 따로 저장할 필요 없어요. ' +
    '구간 시간을 누르면 그 대목부터 들을 수 있어요. 구간 글을 누르면 고칠 수 있습니다.</p>' +
    asrModelChoiceHtml(lec) +
    '<div id="asrProgressArea">' + asrProgressHtml(lec) + '</div>' +
    '<label class="lbl">과목 전문용어 (' + esc(folder ? folder.name : '') +
    ' 폴더 공통 · 쉼표로 구분)</label>' +
    '<input class="text" id="folderTerms" placeholder="예: 인지발달, 대상영속성, 감각통합" value="' +
    esc(termsVal) + '">' +
    '<p class="kv">자주 나오는 용어를 적어 두면 변환할 때 미리 알려 줘서 더 정확해집니다.</p>' +
    '<div class="btn-row"><button class="btn small" id="btnSaveTerms">전문용어 저장</button></div></div>' +
    '<div class="card"><h3 style="margin-top:0">스크립트 구간</h3>' +
    '<div id="segmentList">' + segmentListHtml(lec) + '</div></div>' +
    '<div class="card"><h3 style="margin-top:0">직접 입력</h3>' +
    '<p class="desc" style="color:var(--muted);font-size:14px;margin-top:0">' +
    '강의 내용을 직접 적거나 붙여넣을 수도 있습니다. 변환 구간이 있으면 요약과 보고서는 ' +
    '변환 구간을 기준으로 만들고, 직접 입력한 글은 따로 보존돼요.</p>' +
    '<textarea class="big" id="scriptText" placeholder="스크립트를 입력하세요">' +
    esc(manualVal) + '</textarea>' +
    '<div class="btn-row"><button class="btn primary" id="btnSaveScript">직접 입력 저장</button>' +
    '<button class="btn" id="btnScriptToSummary">저장하고 요약 만들기</button></div></div>';
  bindScriptTab(lec, el);
}
function bindScriptTab(lec, el) {
  var folder = folderById(lec.folderId);
  bindAsrModelChoice(lec);
  var btnSummaryDone = document.getElementById('btnSummaryDone');
  if (btnSummaryDone) btnSummaryDone.onclick = function() {
    preserveScriptDraft(lec); view.tab = 'summary'; renderDetail();
  };
  function saveTerms() {
    var input = document.getElementById('folderTerms');
    if (folder && input) { folder.terms = input.value.trim(); save(true); }
  }
  var btnTerms = document.getElementById('btnSaveTerms');
  if (btnTerms) btnTerms.onclick = function() {
    saveTerms(); toast('과목 전문용어를 저장했습니다.');
  };
  var start = document.getElementById('btnAsrStart');
  if (start) start.onclick = function() { saveTerms(); convertFlow(lec, false); };
  var restart = document.getElementById('btnAsrRestart');
  if (restart) restart.onclick = function() { saveTerms(); convertFlow(lec, false); };
  var resumeFrom = document.getElementById('btnAsrResumeFrom');
  if (resumeFrom) resumeFrom.onclick = function() { saveTerms(); convertFlow(lec, true); };
  var pause = document.getElementById('btnAsrPause');
  if (pause) pause.onclick = function() {
    var b = asrBridge();
    if (b && b.asrPause()) {
      if (asr.running) asr.running.paused = true;
      if (lec.asr) lec.asr.status = 'paused';
      save(true); preserveScriptDraft(lec); renderTab(lec);
      toast('변환을 일시정지했습니다. 완료된 구간은 저장돼 있어요.');
    }
  };
  var resume = document.getElementById('btnAsrResume');
  if (resume) resume.onclick = function() {
    var b = asrBridge();
    if (b && b.asrResume()) {
      if (asr.running) asr.running.paused = false;
      if (lec.asr) lec.asr.status = 'running';
      save(true); preserveScriptDraft(lec); renderTab(lec);
      toast('변환을 이어서 합니다.');
    }
  };
  var cancel = document.getElementById('btnAsrCancel');
  if (cancel) cancel.onclick = function() {
    confirmModal('변환을 취소할까요?',
      '지금까지 완료된 구간은 그대로 저장되고, 나중에 이어서 변환할 수 있습니다.',
      '변환 취소', function() {
        var b = asrBridge();
        if (b) { try { b.asrCancel(); } catch (e) {} }
        asr.running = null;
        lec.asr = {status: (lec.segments || []).length ? 'partial' : 'idle',
          percent: lec.asr ? lec.asr.percent : 0,
          doneMs: C.lastSegmentEndMs(lec.segments),
          totalMs: lec.durationMs || 0, updatedAt: Date.now()};
        save(true); preserveScriptDraft(lec); renderTab(lec);
        toast('변환을 취소했습니다. 완료된 구간은 보존됐어요.');
      });
  };
  el.querySelectorAll('[data-seg-play]').forEach(function(b) {
    b.onclick = function() { playLecture(lec, parseInt(b.dataset.segPlay, 10)); };
  });
  el.querySelectorAll('[data-seg-edit]').forEach(function(b) {
    b.onclick = function() { editSegmentModal(lec, parseInt(b.dataset.segEdit, 10)); };
  });
  document.getElementById('btnSaveScript').onclick = function() {
    var value = document.getElementById('scriptText').value;
    if ((lec.segments || []).length) lec.manualScript = value;
    else lec.script = value;
    scriptDraft = {lectureId: null, manual: null, terms: null};
    save(); toast('스크립트를 저장했습니다.');
  };
  document.getElementById('btnScriptToSummary').onclick = function() {
    var value = document.getElementById('scriptText').value;
    if ((lec.segments || []).length) lec.manualScript = value;
    else lec.script = value;
    var draft = setSummaryDraft(lec);
    if (!draft.text) { toast('먼저 변환하거나 스크립트를 입력해 주세요.'); return; }
    scriptDraft = {lectureId: null, manual: null, terms: null};
    save(); view.tab = 'summary'; renderDetail(); toast('요약 초안을 만들었습니다.');
  };
}
function editSegmentModal(lec, idx) {
  var segs = C.normalizeSegments(lec.segments);
  var seg = segs[idx];
  if (!seg) return;
  var m = modal('<h3>' + C.fmtTime(seg.startMs) + ' 구간 고치기</h3>' +
    '<textarea class="big" id="segEditText" style="min-height:150px">' +
    esc(seg.text) + '</textarea>' +
    '<div class="btn-row"><button class="btn danger" id="mDelete">구간 삭제</button>' +
    '<button class="btn" id="mCancel">취소</button>' +
    '<button class="btn primary" id="mOk">저장</button></div>');
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mOk').onclick = function() {
    var text = m.querySelector('#segEditText').value.trim();
    if (!text) { toast('내용을 비우려면 구간 삭제를 눌러 주세요.'); return; }
    seg.text = text;
    lec.segments = segs;
    syncScriptFromSegments(lec);
    save(true); closeModal(); preserveScriptDraft(lec); renderTab(lec);
    toast('구간을 고쳤습니다.');
  };
  m.querySelector('#mDelete').onclick = function() {
    segs.splice(idx, 1);
    lec.segments = segs;
    syncScriptFromSegments(lec);
    if (!segs.length) lec.script = lec.manualScript || '';
    save(true); closeModal(); preserveScriptDraft(lec); renderTab(lec);
    toast('구간을 삭제했습니다.');
  };
  m.querySelector('#segEditText').focus();
}
function makeSummaryDraft(lec) {
  var folder = folderById(lec.folderId);
  return C.summaryDraft(C.scriptTextOf(lec), {
    segments: lec.segments, memos: lec.memos, pages: lec.pages,
    terms: folder ? (folder.terms || '') : ''
  });
}
/* 요약 초안을 새로 만들어 넣는다. 직접 수정 플래그는 해제된다. */
function setSummaryDraft(lec) {
  var draft = makeSummaryDraft(lec);
  if (draft.text) {
    lec.summary = draft.text;
    lec.keywords = draft.keywords;
    lec.summaryEdited = false;
  }
  return draft;
}
/* 사용자가 요약 글을 직접 고쳐 저장할 때 호출한다. 내용이 실제로
   바뀌었으면 summaryEdited 플래그를 세워, 재변환 때 자동으로 덮지 않는다. */
function noteSummaryEdited(lec, value) {
  if (value !== (lec.summary || '')) lec.summaryEdited = !!String(value).trim();
  lec.summary = value;
}
/* 변환 이벤트가 올 때 화면 갱신: 입력 중인 글을 잃지 않게 부분 갱신 우선 */
function refreshAsrUi(lec, full) {
  if (view.name !== 'detail' || view.lectureId !== lec.id || view.tab !== 'script') return;
  if (full) { preserveScriptDraft(lec); renderTab(lec); return; }
  var list = document.getElementById('segmentList');
  if (list) {
    list.innerHTML = segmentListHtml(lec);
    list.querySelectorAll('[data-seg-play]').forEach(function(b) {
      b.onclick = function() { playLecture(lec, parseInt(b.dataset.segPlay, 10)); };
    });
    list.querySelectorAll('[data-seg-edit]').forEach(function(b) {
      b.onclick = function() { editSegmentModal(lec, parseInt(b.dataset.segEdit, 10)); };
    });
  }
  var area = document.getElementById('asrProgressArea');
  if (area) {
    var active = document.activeElement;
    if (!active || (active.id !== 'folderTerms' && active.id !== 'scriptText')) {
      preserveScriptDraft(lec);
      renderTab(lec);
    } else {
      var fill = document.getElementById('asrBarFill');
      var run = asr.running;
      if (fill && run) fill.style.width =
        Math.max(0, Math.min(100, Math.round(run.percent || 0))) + '%';
    }
  }
}
window.__asrEvent = function(json) {
  var ev = asrParse(json, null);
  if (!ev || !ev.type) return;
  if (ev.type === 'download') {
    updateDownloadUi(ev.percent, ev.downloadBytes, ev.totalBytes);
    return;
  }
  if (ev.type === 'downloadDone') {
    refreshAsrStatus();
    if (ev.ok) {
      var doneMeta = asrModelMeta(ev.modelId || asr.pendingModelId);
      toast(doneMeta.name + ' 모델을 받았습니다. 이제 오프라인으로 무료 변환할 수 있어요.');
      var pendingId = asr.pendingLectureId;
      var pendingResume = asr.pendingResume;
      var pendingAuto = asr.pendingAutoStart;
      asr.pendingLectureId = null;
      asr.pendingAutoStart = false;
      closeModal();
      if (view.name === 'settings') { renderSettings(); reopenDetails(7); }
      if (pendingId) {
        var plec = lectureById(pendingId);
        if (plec && pendingAuto) convertFlow(plec, pendingResume);
        else if (plec && view.name === 'detail' && view.lectureId === plec.id &&
                 view.tab === 'script') {
          preserveScriptDraft(plec); renderTab(plec);
        }
      }
    } else {
      toast('모델을 받지 못했습니다' + (ev.error ? ': ' + ev.error : '. 인터넷 연결을 확인해 주세요.'));
      if (view.name === 'settings') { renderSettings(); reopenDetails(7); }
      var dlArea = document.getElementById('asrDlArea');
      if (dlArea) dlArea.innerHTML = '';
      var cancelBtn = document.getElementById('mCancel');
      if (cancelBtn) cancelBtn.textContent = '닫기';
    }
    return;
  }
  var lec = ev.lectureId ? lectureById(ev.lectureId) : null;
  if (!lec) return;
  if (ev.type === 'progress') {
    asr.running = {lectureId: lec.id, percent: ev.percent || 0,
      doneMs: ev.doneMs || 0, totalMs: ev.totalMs || lec.durationMs || 0,
      paused: !!(asr.running && asr.running.paused),
      startedAt: (asr.running && asr.running.startedAt) ||
        (ev.elapsedMs ? Date.now() - ev.elapsedMs : Date.now())};
    lec.asr = {status: asr.running.paused ? 'paused' : 'running',
      percent: ev.percent || 0, doneMs: ev.doneMs || 0,
      totalMs: ev.totalMs || lec.durationMs || 0, updatedAt: Date.now()};
    refreshAsrUi(lec, false);
  } else if (ev.type === 'segment') {
    lec.segments = C.upsertSegment(lec.segments, ev.segment);
    syncScriptFromSegments(lec);
    save(true); /* 취소·앱 종료에도 완료 구간 보존 */
    refreshAsrUi(lec, false);
  } else if (ev.type === 'done') {
    asr.running = null;
    lec.segments = C.normalizeSegments(lec.segments);
    syncScriptFromSegments(lec);
    lec.asr = {status: 'done', percent: 100,
      doneMs: C.lastSegmentEndMs(lec.segments),
      totalMs: lec.durationMs || C.lastSegmentEndMs(lec.segments),
      updatedAt: Date.now()};
    /* 재변환이면 기존 요약이 옛 스크립트 기준일 수 있다. 직접 고친
       요약이 아니면 새 스크립트로 자동 재생성하고, 직접 고친 요약이면
       덮지 않고 새로 만들지 물어본다. 화면에 열어 둔 요약 입력칸에
       저장 안 한 수정이 있으면 그것도 직접 수정으로 취급한다. */
    var openSummaryTas = [];
    if (view.name === 'detail' && view.lectureId === lec.id) {
      ['summaryText', 'reportSummary'].forEach(function(id) {
        var ta = document.getElementById(id);
        if (ta) openSummaryTas.push(ta);
      });
    }
    openSummaryTas.forEach(function(ta) {
      if (ta.value !== (lec.summary || '')) noteSummaryEdited(lec, ta.value);
    });
    var hadSummary = !!String(lec.summary || '').trim();
    var summaryNote = '';
    if (hadSummary && !lec.summaryEdited) {
      if (setSummaryDraft(lec).text) {
        summaryNote = ' 요약도 새 스크립트로 다시 만들었어요.';
        openSummaryTas.forEach(function(ta) { ta.value = lec.summary; });
      }
    }
    save();
    toast('음성 변환이 끝났습니다. 이제 보고서로 만들 수 있어요.' + summaryNote);
    refreshAsrUi(lec, true);
    if (hadSummary && lec.summaryEdited) {
      confirmModal('스크립트가 바뀌었어요. 요약 초안을 새로 만들까요?',
        '직접 고친 요약이 있어 그대로 뒀어요. 새로 만들면 지금 요약은 ' +
        '새 스크립트 기준 초안으로 바뀌어요.',
        '새로 만들기', function() {
          setSummaryDraft(lec); save();
          toast('요약 초안을 새로 만들었습니다.');
          if (view.name === 'detail' && view.lectureId === lec.id) renderDetail();
        });
    }
  } else if (ev.type === 'error') {
    asr.running = null;
    lec.asr = {status: 'error', error: ev.error || '알 수 없는 오류',
      percent: lec.asr ? lec.asr.percent : 0,
      doneMs: C.lastSegmentEndMs(lec.segments),
      totalMs: lec.durationMs || 0, updatedAt: Date.now()};
    save(true);
    toast('변환 중 오류가 났습니다: ' + (ev.error || '') +
      ' 완료된 구간은 보존됐으니 이어서 변환할 수 있어요.');
    refreshAsrUi(lec, true);
  } else if (ev.type === 'paused') {
    if (asr.running && asr.running.lectureId === lec.id) asr.running.paused = true;
    else asr.running = {lectureId: lec.id, percent: lec.asr ? lec.asr.percent : 0,
      doneMs: C.lastSegmentEndMs(lec.segments), totalMs: lec.durationMs || 0, paused: true};
    if (lec.asr) lec.asr.status = 'paused';
    save(true);
    toast('변환이 일시정지됐습니다' + (ev.reason ? ' (' + ev.reason + ')' : '') + '.');
    refreshAsrUi(lec, true);
  } else if (ev.type === 'resumed') {
    if (asr.running && asr.running.lectureId === lec.id) asr.running.paused = false;
    if (lec.asr) lec.asr.status = 'running';
    save(true);
    refreshAsrUi(lec, true);
  }
};

/* ---------- player ---------- */
function playerHtml(lec) {
  if (!lec.audioFile) {
    if (lec.audioDeleted) {
      return '<div class="notice">음성은 지웠어요 · 스크립트와 보고서는 남아 있어요</div>';
    }
    return '<div class="notice">이 강의는 녹음 파일이 없습니다. 메모와 손글씨만 저장된 강의예요.</div>';
  }
  return '<div class="player"><div class="times"><span id="playPos">00:00</span>' +
    '<span>' + C.fmtTime(lec.durationMs) + '</span></div>' +
    '<div class="bar" id="playBar"><i id="playFill"></i></div>' +
    '<div class="ctrls"><button id="btnSpeed">' + playSpeed + 'x</button>' +
    '<button id="btnBack5">-5초</button><button class="play" id="btnPlay">▶</button>' +
    '<button id="btnFwd5">+5초</button><button id="btnBookmark">🔖</button></div>' +
    '<div id="bookmarkList" style="margin-top:8px;font-size:13px"></div></div>';
}
function bindPlayer(lec) {
  if (!lec.audioFile) return;
  document.getElementById('btnPlay').onclick = function() {
    if (!window.Android) { toast('재생은 앱에서만 동작합니다.'); return; }
    var st = JSON.parse(Android.playState());
    if (st.playing && st.file === lec.audioFile) {
      Android.pausePlay(); updatePlayerUi(lec);
    } else {
      playLecture(lec, st.file === lec.audioFile ? -1 : 0);
    }
  };
  document.getElementById('btnBack5').onclick = function(){ seekRelative(lec, -5000); };
  document.getElementById('btnFwd5').onclick = function(){ seekRelative(lec, 5000); };
  document.getElementById('btnSpeed').onclick = function() {
    var speeds = [0.75, 1, 1.25, 1.5, 2];
    playSpeed = speeds[(speeds.indexOf(playSpeed) + 1) % speeds.length];
    this.textContent = playSpeed + 'x';
    if (window.Android) Android.setSpeed(playSpeed);
  };
  document.getElementById('btnBookmark').onclick = function() {
    var t = 0;
    if (window.Android) {
      var st = JSON.parse(Android.playState());
      if (st.file === lec.audioFile) t = st.positionMs;
    }
    lec.bookmarks = lec.bookmarks || [];
    lec.bookmarks.push(t);
    lec.bookmarks.sort(function(a, b){return a - b;});
    save(); renderBookmarks(lec); toast('북마크를 표시했습니다.');
  };
  document.getElementById('playBar').onclick = function(e) {
    if (!window.Android || !lec.durationMs) return;
    var rect = this.getBoundingClientRect();
    var ratio = (e.clientX - rect.left) / rect.width;
    playLecture(lec, Math.floor(lec.durationMs * ratio));
  };
  renderBookmarks(lec);
  clearInterval(playTimer);
  playTimer = setInterval(function(){ updatePlayerUi(lec); }, 500);
  updatePlayerUi(lec);
}
function renderBookmarks(lec) {
  var el = document.getElementById('bookmarkList'); if (!el) return;
  var marks = lec.bookmarks || [];
  el.innerHTML = marks.length ? '북마크: ' + marks.map(function(t, i){
    return '<button data-mark="' + t + '" style="background:rgba(255,255,255,.16);border:none;' +
      'color:inherit;border-radius:999px;padding:4px 10px;margin:2px;font-weight:800">' +
      C.fmtTime(t) + '</button>';
  }).join('') : '';
  el.querySelectorAll('[data-mark]').forEach(function(b) {
    b.onclick = function(){ playLecture(lec, parseInt(b.dataset.mark, 10)); };
  });
}
function playLecture(lec, positionMs) {
  if (!window.Android) { toast('재생은 앱에서만 동작합니다.'); return; }
  if (!lec.audioFile) {
    toast(lec.audioDeleted
      ? '음성은 지웠어요. 스크립트는 그대로 볼 수 있어요.'
      : '녹음 파일이 없습니다.');
    return;
  }
  var res = JSON.parse(Android.play(lec.audioFile, positionMs));
  if (!res.ok) { toast(res.error || '재생하지 못했습니다.'); return; }
  if (res.durationMs) lec.durationMs = res.durationMs;
  Android.setSpeed(playSpeed);
  updatePlayerUi(lec);
}
function seekRelative(lec, delta) {
  if (!window.Android) return;
  var st = JSON.parse(Android.playState());
  if (st.file !== lec.audioFile) { playLecture(lec, 0); return; }
  Android.seekPlay(Math.max(0, st.positionMs + delta));
  updatePlayerUi(lec);
}
function updatePlayerUi(lec) {
  var btn = document.getElementById('btnPlay');
  if (!btn || !window.Android) return;
  var st = JSON.parse(Android.playState());
  var mine = st.file === lec.audioFile;
  btn.textContent = mine && st.playing ? '❚❚' : '▶';
  var pos = mine ? st.positionMs : 0;
  var dur = (mine && st.durationMs) || lec.durationMs || 0;
  document.getElementById('playPos').textContent = C.fmtTime(pos);
  document.getElementById('playFill').style.width = dur ? (pos / dur * 100) + '%' : '0';
}
function stopPlayerUi() { clearInterval(playTimer); }
window.__playEnded = function() {
  if (view.name === 'detail') {
    var lec = lectureById(view.lectureId);
    if (lec) updatePlayerUi(lec);
  }
};

/* ---------- settings ---------- */
function fontListHtml(target) {
  var current = target === 'title' ? state.settings.titleFont : state.settings.bodyFont;
  var cats = [];
  C.BUNDLED_FONTS.forEach(function(f){ if (cats.indexOf(f.cat) < 0) cats.push(f.cat); });
  var html = '<div class="font-list">';
  cats.forEach(function(cat) {
    html += '<div style="padding:9px 14px 3px;font-size:12px;font-weight:900;color:var(--muted)">' + esc(cat) + '</div>';
    C.BUNDLED_FONTS.filter(function(f){return f.cat === cat;}).forEach(function(f) {
      html += '<button class="font-opt' + (f.id === current ? ' on' : '') +
        '" data-font-target="' + target + '" data-font-id="' + f.id + '">' +
        '<span><span class="preview" style="font-family:\'' + f.family + '\'">오늘의 강의를 마음에 새기다</span><br>' +
        '<span class="fname">' + esc(f.name) + '</span></span>' +
        (f.id === current ? '<span class="state">사용 중</span>' : '') + '</button>';
    });
  });
  var downloaded = C.DOWNLOAD_FONTS.filter(function(f){return fontAvailable(f);});
  if (downloaded.length) {
    html += '<div style="padding:9px 14px 3px;font-size:12px;font-weight:900;color:var(--muted)">내려받은 글꼴</div>';
    downloaded.forEach(function(f) {
      html += '<button class="font-opt' + (f.id === current ? ' on' : '') +
        '" data-font-target="' + target + '" data-font-id="' + f.id + '">' +
        '<span><span class="preview" style="font-family:\'' + f.family + '\'">오늘의 강의를 마음에 새기다</span><br>' +
        '<span class="fname">' + esc(f.name) + '</span></span>' +
        (f.id === current ? '<span class="state">사용 중</span>' : '') + '</button>';
    });
  }
  return html + '</div>';
}
function asrSettingsStatusHtml(st) {
  if (!asrBridge()) {
    return '<div class="notice">음성 변환은 아이폰 웹에서 안 돼요. 안드로이드 앱에서 변환하거나, ' +
      'Muse 연동으로 스크립트 정리를 맡겨 주세요. 스크립트 직접 입력과 요약 만들기는 웹에서도 됩니다.</div>';
  }
  if (!st) return '<p class="kv">모델 상태를 확인하지 못했습니다.</p>';
  if (st.supported === false) {
    return '<div class="notice">이 기기(' + esc(st.abi || '알 수 없음') +
      ')는 64비트(arm64)가 아니라 음성 변환을 쓸 수 없습니다.</div>';
  }
  var selectedId = asrSelectedModelId(st);
  var html = '<p class="kv">변환할 때마다 스크립트 탭에서 모델을 고를 수 있고, ' +
    '마지막으로 고른 모델이 기억됩니다. 두 모델을 다 받아 두면 전환만으로 바로 쓸 수 있어요. ' +
    '받은 모델은 앱이 업데이트돼도 다시 받지 않아도 됩니다.</p>' +
    (st.error ? '<p class="kv" style="color:#c0392b">지난번 받기 오류: ' +
      esc(st.error) + '</p>' : '');
  ASR_MODELS.forEach(function(meta) {
    var ms = asrModelState(st, meta.id);
    var stateText;
    if (ms.downloading) {
      stateText = '<b>받는 중</b> · ' + Math.round(ms.downloadPercent || 0) + '% (' +
        fmtBytes(st.downloadBytes) + ' / ' + fmtBytes(ms.totalBytes) + ')';
    } else if (ms.ready) {
      stateText = '<b>준비 완료</b> · ' + fmtBytes(ms.bytes) + ' · 인터넷 없이 무료 변환 가능';
    } else if (ms.partBytes > 0) {
      stateText = '<b>받다 멈춤</b> · ' + fmtBytes(ms.partBytes) + ' / ' +
        fmtBytes(ms.totalBytes) + ' · 다시 누르면 이어받아요';
    } else {
      stateText = '<b>모델 없음</b> · 약 ' + meta.sizeLabel + '를 한 번 받으면 오프라인 무료 변환';
    }
    html += '<div class="card" style="margin:10px 0 0">' +
      '<label style="display:flex;gap:10px;align-items:flex-start">' +
      '<input type="radio" name="asrModelSetting" value="' + meta.id + '"' +
      (selectedId === meta.id ? ' checked' : '') + ' style="margin-top:4px">' +
      '<span><b>' + esc(meta.name) + ' 모델</b>' +
      (selectedId === meta.id ? ' · 지금 선택됨' : '') + '<br>' +
      '<span class="kv">' + esc(meta.desc) + '<br>' + stateText + '</span></span></label>' +
      '<div class="btn-row">' +
      (ms.downloading
        ? '<button class="btn danger" data-asr-dl-cancel="' + meta.id + '">받기 취소</button>'
        : (ms.ready
          ? '<button class="btn danger" data-asr-model-delete="' + meta.id + '">모델 삭제 (저장공간 비우기)</button>'
          : '<button class="btn primary" data-asr-model-download="' + meta.id + '">모델 받기 (' + meta.sizeLabel + ')</button>')) +
      '</div></div>';
  });
  return html;
}
function asrSettingsButtonsHtml(st) { return ''; }
function bindAsrSettings() {
  document.querySelectorAll('input[name=asrModelSetting]').forEach(function(radio) {
    radio.onchange = function() {
      if (!radio.checked) return;
      var ok = false;
      try { ok = !!Android.asrSelectModel(radio.value); } catch (e) { ok = false; }
      if (!ok) toast('변환이나 다운로드 중에는 모델을 바꿀 수 없어요.');
      else toast(asrModelMeta(radio.value).name + ' 모델을 선택했습니다.');
      refreshAsrStatus();
      renderSettings(); reopenDetails(7);
    };
  });
  document.querySelectorAll('[data-asr-model-download]').forEach(function(btn) {
    btn.onclick = function() {
      downloadModelModal(null, false, btn.dataset.asrModelDownload, false);
    };
  });
  document.querySelectorAll('[data-asr-dl-cancel]').forEach(function(btn) {
    btn.onclick = function() {
      try { Android.asrCancelDownload(); } catch (e) {}
      asr.pendingLectureId = null;
      toast('모델 받기를 취소했습니다.');
      setTimeout(function() { renderSettings(); reopenDetails(7); }, 300);
    };
  });
  document.querySelectorAll('[data-asr-model-delete]').forEach(function(btn) {
    btn.onclick = function() {
      var meta = asrModelMeta(btn.dataset.asrModelDelete);
      confirmModal(meta.name + ' 모델을 삭제할까요?',
        '저장공간 약 ' + meta.sizeLabel + '가 비워집니다. 다시 쓰려면 모델을 새로 받아야 해요. ' +
        '이미 변환한 스크립트와 다른 모델은 그대로 남아 있습니다.',
        '모델 삭제', function() {
          var ok = false;
          try { ok = !!Android.asrDeleteModel(meta.id); } catch (e) { ok = false; }
          toast(ok ? '모델을 삭제했습니다.' : '모델을 삭제하지 못했습니다.');
          refreshAsrStatus();
          renderSettings(); reopenDetails(7);
        });
    };
  });
  var st = asr.status;
  if (st && st.downloading) {
    updateDownloadUi(st.downloadPercent, st.downloadBytes, st.totalBytes);
  }
}

/* ---------- 기록 이중 보관 · 잃어버린 녹음 찾기 ----------
   기록은 localStorage와 앱 전용 파일(state-backup.json)에 함께 보관한다.
   한쪽이 비거나 깨지면 다른 쪽에서 되살린다. */
var stateFileTimer = null;
function flushStateFile() {
  if (stateFileTimer) { clearTimeout(stateFileTimer); stateFileTimer = null; }
  if (!window.Android || !Android.saveStateFile || stateLoadFailed) return;
  try {
    Android.saveStateFile(JSON.stringify({savedAt: Date.now(), state: state}));
  } catch (e) {}
}
function scheduleStateFileSave() {
  if (!window.Android || !Android.saveStateFile) return;
  if (stateFileTimer) clearTimeout(stateFileTimer);
  stateFileTimer = setTimeout(flushStateFile, 2000);
}
function orphanAudioFiles() {
  if (!window.Android || !Android.listAudioFiles) return [];
  var files = [];
  try { files = JSON.parse(Android.listAudioFiles()) || []; } catch (e) { return []; }
  var used = {};
  state.lectures.forEach(function(l) { if (l.audioFile) used[l.audioFile] = true; });
  return files.filter(function(f) { return f.file && !used[f.file]; });
}
function restoreOrphanAudio(files) {
  var folder = state.folders.find(function(f) { return f.name === '복구된 녹음'; });
  if (!folder) {
    folder = {id: C.uid(), name: '복구된 녹음', color: FOLDER_COLORS[5],
      createdAt: Date.now(), terms: ''};
    state.folders.push(folder);
  }
  files.forEach(function(f) {
    var baseId = String(f.file).replace(/\.m4a$/i, '');
    var id = lectureById(baseId) ? C.uid() : baseId;
    var when = f.modifiedMs || Date.now();
    state.lectures.push({
      id: id, folderId: folder.id,
      title: '복구된 녹음 ' + C.fmtDate(when),
      date: when, durationMs: f.durationMs || 0, audioFile: f.file,
      summary: '', script: '', keywords: [], memos: [], bookmarks: [],
      pages: [], segments: [], manualScript: '', asr: null, audioDeleted: false
    });
  });
  save();
  flushStateFile();
  view = {name: 'home'};
  render();
  toast('녹음 ' + files.length + '개를 ‘복구된 녹음’ 폴더로 되살렸어요.');
}
function checkOrphanAudio(manual) {
  var files = orphanAudioFiles();
  if (!files.length) {
    if (manual) toast('잃어버린 녹음이 없어요. 모든 녹음이 기록과 연결돼 있어요.');
    return;
  }
  var list = files.slice(0, 8).map(function(f) {
    return '· ' + C.fmtDate(f.modifiedMs || Date.now()) +
      (f.durationMs ? ' · ' + C.fmtTime(f.durationMs) : '');
  }).join('<br>');
  if (files.length > 8) list += '<br>· 그 외 ' + (files.length - 8) + '개';
  var m = modal('<h3>잃어버린 녹음을 찾았어요</h3>' +
    '<p class="kv">기록에는 없지만 폰에 남아 있는 녹음 파일이 ' + files.length +
    '개 있어요.<br>' + list + '<br><br>‘복구된 녹음’ 폴더로 되살릴까요? ' +
    '제목과 요약은 새로 만들면 됩니다.</p>' +
    '<div class="btn-row"><button class="btn" id="mOrphanLater">나중에</button>' +
    '<button class="btn accent" id="mOrphanRestore">복원하기</button></div>');
  m.querySelector('#mOrphanLater').onclick = function() { closeModal(); };
  m.querySelector('#mOrphanRestore').onclick = function() {
    closeModal();
    restoreOrphanAudio(files);
  };
}

/* ---------- Muse 연동 (lecture-sync) ----------
   주소·코드는 각자 자기 Muse가 만들어 준 값을 입력한다. 기본 주소 없음.
   음성 파일과 손글씨 그림은 올리지 않는다. */
var claudeSyncBusy = false;
var claudeSyncTimer = null;
var claudeSyncStatusMsg = '';
var claudeLaunchDone = false;
var claudeSyncQuiet = false;
function claudeSyncCfg() {
  if (!state.settings.claudeSync) {
    state.settings.claudeSync = {url: '', code: '', scope: 'summary',
      enabled: false, lastSyncAt: 0, lastCounts: null};
  }
  return state.settings.claudeSync;
}
function claudeSyncReady(cfg) {
  return /^https:\/\/.+/.test(String(cfg.url || '').trim()) &&
    !!String(cfg.code || '').trim();
}
function claudeSyncProblem(cfg) {
  var url = String(cfg.url || '').trim();
  if (!url) return '주소가 비어 있어요. 자기 Muse가 알려 준 주소를 그대로 붙여넣어 주세요.';
  if (!/^https:\/\/.+/.test(url)) {
    return '주소는 https:// 로 시작해야 해요. 자기 Muse가 알려 준 주소를 그대로 붙여넣어 주세요.';
  }
  if (!String(cfg.code || '').trim()) {
    return '연동 코드가 비어 있어요. 자기 Muse가 알려 준 코드를 그대로 붙여넣어 주세요.';
  }
  return '';
}
function claudeSyncUploadNow(quiet) {
  var cfg = claudeSyncCfg();
  if (!window.Android || !Android.lectureSyncUpload) {
    if (!quiet) toast('Muse 연동은 앱에서만 동작합니다.');
    return;
  }
  if (!claudeSyncReady(cfg)) {
    if (!quiet) toast(claudeSyncProblem(cfg));
    return;
  }
  if (claudeSyncBusy) return;
  claudeSyncBusy = true;
  claudeSyncQuiet = !!quiet;
  var payload = C.lectureSyncPayload(state, cfg.scope, 'web-1.0');
  if (!quiet) toast('Muse 연동으로 올리는 중입니다…');
  Android.lectureSyncUpload(String(cfg.url).trim(), String(cfg.code).trim(),
    JSON.stringify(payload));
}
function scheduleClaudeAutoSync() {
  if (!claudeLaunchDone) return;
  var cfg = claudeSyncCfg();
  if (!cfg.enabled || !claudeSyncReady(cfg)) return;
  if (claudeSyncTimer) clearTimeout(claudeSyncTimer);
  claudeSyncTimer = setTimeout(function() {
    claudeSyncTimer = null;
    claudeSyncUploadNow(true);
  }, 30000);
}
function maybeClaudeSyncOnLaunch() {
  var cfg = claudeSyncCfg();
  if (!cfg.enabled || !claudeSyncReady(cfg)) return;
  if (Date.now() - (cfg.lastSyncAt || 0) > 6 * 60 * 60 * 1000) {
    setTimeout(function() { claudeSyncUploadNow(true); }, 3000);
  }
}
window.__lectureSyncResult = function(json) {
  claudeSyncBusy = false;
  var res = null;
  try { res = JSON.parse(json); } catch (e) { res = null; }
  var cfg = claudeSyncCfg();
  if (res && res.ok) {
    cfg.lastSyncAt = Date.now();
    cfg.lastCounts = res.counts || null;
    claudeSyncStatusMsg = '';
    /* 연동 결과 저장이 다시 자동 연동을 예약하지 않게 잠시 막는다 */
    var wasLaunch = claudeLaunchDone;
    claudeLaunchDone = false;
    save(true);
    claudeLaunchDone = wasLaunch;
    if (!claudeSyncQuiet) {
      toast('Muse 연동으로 올렸어요' +
        (res.counts ? ' · 강의 ' + (res.counts.lectures || 0) + '건' : ''));
    }
  } else {
    claudeSyncStatusMsg = (res && res.error) ||
      '연동에 실패했어요. 주소와 코드, 인터넷 연결을 확인해 주세요.';
    if (!claudeSyncQuiet) toast(claudeSyncStatusMsg);
  }
  claudeSyncQuiet = false;
  if (view.name === 'settings') { renderSettings(); reopenDetails(6); }
};
function claudeSyncCardHtml() {
  var cfg = claudeSyncCfg();
  var html = '<p class="desc">자기 Muse와 연결하면 폴더 전체 기말 정리나 시험 문제 만들기를 맡길 수 있어요. ' +
    '폰에서 세 단계면 됩니다.<br>' +
    '① 맨 아래 버튼으로 프롬프트 복사하기 (웹에서는 복사만 돼요)<br>' +
    '② Muse 채팅 입력칸에 붙여넣어 전송하기<br>' +
    '③ 자기 Muse가 알려 주는 주소와 코드를 아래 칸에 넣고 켜기<br>' +
    '기록은 내 저장소에만 올라가고 개발자에게 가지 않아요.</p>' +
    '<label class="lbl">서버 주소 (자기 Muse가 알려 준 주소)</label>' +
    '<input class="text" id="claudeSyncUrl" type="url" autocomplete="off" ' +
    'placeholder="예: https:// 로 시작하는 주소를 그대로 붙여넣으세요" value="' + esc(cfg.url || '') + '">' +
    '<label class="lbl">연동 코드 (자기 Muse가 알려 준 코드)</label>' +
    '<input class="text" id="claudeSyncCode" type="password" autocomplete="off" ' +
    'placeholder="코드를 그대로 붙여넣으세요" value="' + esc(cfg.code || '') + '">' +
    '<label class="lbl">올릴 범위</label><div class="radio-row">' +
    [['summary', '요약만 (기본) · 폴더·제목·날짜·길이·한눈에 보기·핵심·시험 포인트·키워드'],
     ['script', '스크립트까지 · 시간 표시 스크립트 구간과 메모 시간순까지']]
    .map(function(o) {
      return '<label><input type="radio" name="claudeSyncScope" value="' + o[0] + '"' +
        (cfg.scope === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>';
    }).join('') + '</div>' +
    '<p class="desc" style="margin-top:10px">음성 파일과 손글씨 그림은 어떤 범위를 골라도 올라가지 않아요.</p>' +
    '<label class="check-row"><input type="checkbox" id="claudeSyncEnabled"' +
    (cfg.enabled ? ' checked' : '') +
    '><span>연동 켜기 (기록이 바뀌면 잠시 뒤 자동으로 올려요)</span></label>' +
    '<p class="kv" style="margin-top:12px">마지막 연동 · ' + fmtDateTime(cfg.lastSyncAt) +
    (cfg.lastCounts ? '<br>올린 내용 · 폴더 ' + (cfg.lastCounts.folders || 0) +
      '개 · 강의 ' + (cfg.lastCounts.lectures || 0) + '건' +
      (cfg.scope === 'script' ? ' · 스크립트 구간 ' + (cfg.lastCounts.segments || 0) +
        '개 · 메모 ' + (cfg.lastCounts.memos || 0) + '건' : ' · 요약만') : '') +
    '</p>' +
    (claudeSyncStatusMsg ? '<div class="notice">' + esc(claudeSyncStatusMsg) + '</div>' : '') +
    '<div class="btn-row"><button class="btn primary" id="btnClaudeSyncNow">지금 연동</button></div>' +
    '<p class="desc" style="margin-top:14px">아직 주소와 코드가 없으면 ①번부터 하세요. ' +
    '아래 버튼을 누르면 프롬프트가 복사돼요. Muse 앱을 열어 채팅 입력칸에 붙여넣어 주세요.</p>';
  return html;
}
function bindClaudeSyncCard() {
  var cfg = claudeSyncCfg();
  var url = document.getElementById('claudeSyncUrl');
  var code = document.getElementById('claudeSyncCode');
  if (url) url.onchange = function() {
    cfg.url = url.value.trim(); save();
    if (cfg.url && !/^https:\/\/.+/.test(cfg.url)) {
      toast('주소는 https:// 로 시작해야 해요. 자기 Muse가 알려 준 주소를 그대로 붙여넣어 주세요.');
    } else {
      toast('서버 주소를 저장했습니다.');
    }
  };
  if (code) code.onchange = function() {
    cfg.code = code.value.trim(); save();
    toast('연동 코드를 저장했습니다.');
  };
  appEl.querySelectorAll('input[name=claudeSyncScope]').forEach(function(el) {
    el.onchange = function() {
      cfg.scope = el.value; save();
      toast(el.value === 'script' ? '스크립트까지 올립니다.' : '요약만 올립니다.');
      if (cfg.enabled) scheduleClaudeAutoSync();
    };
  });
  var enabled = document.getElementById('claudeSyncEnabled');
  if (enabled) enabled.onchange = function() {
    if (enabled.checked && !claudeSyncReady(cfg)) {
      enabled.checked = false;
      toast(claudeSyncProblem(cfg));
      return;
    }
    cfg.enabled = enabled.checked; save();
    toast(enabled.checked ? 'Muse 연동을 켰습니다.' : 'Muse 연동을 껐습니다.');
    if (enabled.checked) claudeSyncUploadNow(false);
  };
  var now = document.getElementById('btnClaudeSyncNow');
  if (now) now.onclick = function() { claudeSyncUploadNow(false); };
}

/* ---------- 구글드라이브 백업 ---------- */
var driveBusy = false;
var driveAutoTimer = null;
var driveRestorePending = false;
function driveStatus() {
  if (!window.Android || !Android.driveStatus) return null;
  try { return JSON.parse(Android.driveStatus()); } catch (e) { return null; }
}
function fmtDateTime(ms) {
  if (!ms) return '아직 없음';
  var d = new Date(ms);
  function pad(n){ return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}
function driveScopeLabel(scope) {
  return scope === 'all' ? '음성까지 전부'
    : scope === 'text' ? '보고서와 글 기록까지' : '보고서 파일만';
}
function driveUploadNow(force, quiet) {
  if (!window.Android || !Android.driveUpload) {
    if (!quiet) toast('드라이브 백업은 앱에서만 동작합니다.');
    return;
  }
  var st = driveStatus();
  if (!st || !st.connected) {
    if (!quiet) toast('먼저 드라이브에 연결해 주세요.');
    return;
  }
  if (driveBusy) return;
  driveBusy = true;
  var scope = state.settings.backupScope || 'report';
  var payload = C.drivePayload(state, scope, Date.now());
  if (!quiet) toast('드라이브에 백업 중입니다…');
  Android.driveUpload(JSON.stringify(payload), scope === 'all', !!force);
}
function scheduleDriveAutoBackup() {
  if (driveRestorePending) return;
  var st = driveStatus();
  if (!st || !st.connected || !st.auto) return;
  if (driveAutoTimer) clearTimeout(driveAutoTimer);
  driveAutoTimer = setTimeout(function() {
    driveAutoTimer = null;
    driveUploadNow(false, true);
  }, 30000);
}
function driveCardHtml() {
  var st = driveStatus();
  var s = state.settings;
  var html = '<p class="desc">각자 자기 구글드라이브의 앱 전용 공간에 백업합니다. ' +
    '다른 사람은 볼 수 없고, 변환 모델 파일은 백업에 들어가지 않아요. ' +
    '음성파일은 용량이 커서 기본값은 보고서 파일만 백업해요.</p>' +
    '<div class="radio-row">' +
    [['report', '보고서 파일만 (기본)'], ['text', '보고서와 글 기록까지'], ['all', '음성까지 전부']]
    .map(function(o) {
      return '<label><input type="radio" name="backupScope" value="' + o[0] + '"' +
        (s.backupScope === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>';
    }).join('') + '</div>';
  if (!st || st.webNeedsClientId) {
    html += '<div class="notice">아이폰 웹 드라이브 백업은 아직 준비 중이에요. ' +
      '웹용 구글 등록이 끝나면 여기서 연결할 수 있습니다. 지금은 아래 ‘데이터 백업’ 파일로 ' +
      '보관하거나, 안드로이드 앱에서 드라이브 백업을 이용해 주세요.</div>';
    return html;
  }
  if (!st.connected) {
    html += '<div class="btn-row"><button class="btn primary" id="btnDriveConnect">' +
      '구글드라이브 연결하기</button></div>' +
      '<p class="desc">연결하면 자기 구글 계정 허용 화면이 뜹니다. ' +
      '백업은 드라이브의 앱 전용 공간에만 저장돼요.</p>';
    return html;
  }
  html += '<p class="kv"><b>연결됨</b>' +
    (st.email ? ' · ' + esc(st.email) : '') +
    '<br>마지막 백업 · ' + fmtDateTime(st.lastSyncAt) +
    '<br>백업 범위 · ' + driveScopeLabel(s.backupScope) + '</p>';
  if (st.status) html += '<div class="notice">' + esc(st.status) + '</div>';
  html += '<label class="check-row"><input type="checkbox" id="driveAuto"' +
    (st.auto ? ' checked' : '') + '><span>자동 백업 (기록이 바뀌면 잠시 뒤 올려요)</span></label>' +
    '<div class="btn-row">' +
    '<button class="btn primary" id="btnDriveBackupNow">지금 백업</button>' +
    '<button class="btn" id="btnDriveRestore">드라이브에서 복원</button>' +
    '<button class="btn" id="btnDriveDisconnect">연결 해제</button></div>' +
    '<p class="desc">연결을 해제해도 드라이브에 올려 둔 백업은 그대로 남아요. ' +
    '복원할 때는 지금 기록과 합칠지, 백업 내용으로 바꿀지 고를 수 있어요.</p>';
  return html;
}
function bindDriveCard() {
  appEl.querySelectorAll('input[name=backupScope]').forEach(function(el) {
    el.onchange = function() {
      state.settings.backupScope = el.value;
      save(); toast('백업 범위를 저장했습니다.');
      if (view.name === 'settings') { renderSettings(); reopenDetails(5); }
    };
  });
  var connect = document.getElementById('btnDriveConnect');
  if (connect) connect.onclick = function() {
    if (!window.Android || !Android.driveConnect) {
      toast('드라이브 연결은 앱에서만 동작합니다.'); return;
    }
    toast('구글 계정 연결을 확인 중입니다…');
    Android.driveConnect();
  };
  var auto = document.getElementById('driveAuto');
  if (auto) auto.onchange = function() {
    if (window.Android && Android.driveSetAuto) Android.driveSetAuto(auto.checked);
    toast(auto.checked ? '자동 백업을 켰습니다.' : '자동 백업을 껐습니다.');
    if (auto.checked) scheduleDriveAutoBackup();
  };
  var now = document.getElementById('btnDriveBackupNow');
  if (now) now.onclick = function() { driveUploadNow(false, false); };
  var restore = document.getElementById('btnDriveRestore');
  if (restore) restore.onclick = function() {
    confirmModal('드라이브에서 복원할까요?',
      '드라이브 백업을 가져옵니다. 가져온 뒤 지금 기록과 합칠지, ' +
      '백업 내용으로 바꿀지 고를 수 있어요.',
      '가져오기', function() {
        if (window.Android && Android.driveDownload) {
          toast('드라이브 백업을 가져오는 중입니다…');
          Android.driveDownload();
        }
      });
  };
  var dis = document.getElementById('btnDriveDisconnect');
  if (dis) dis.onclick = function() {
    confirmModal('연결을 해제할까요?',
      '이 폰의 연결만 끊어지고, 드라이브에 올려 둔 백업은 그대로 남아요.',
      '연결 해제', function() {
        if (window.Android && Android.driveDisconnect) Android.driveDisconnect();
        toast('드라이브 연결을 해제했습니다.');
        if (view.name === 'settings') { renderSettings(); reopenDetails(5); }
      });
  };
}
setInterval(function() {
  var el = document.getElementById('asrElapsed');
  if (el && asr.running && asr.running.startedAt && !asr.running.paused) {
    el.textContent = C.fmtTime(Date.now() - asr.running.startedAt);
  }
}, 1000);
window.__driveEvent = function(json) {
  var ev;
  try { ev = JSON.parse(json); } catch (e) { return; }
  driveBusy = false;
  if (ev.type === 'connected') {
    toast(ev.message || '드라이브에 연결됐어요.');
    scheduleDriveAutoBackup();
  } else if (ev.type === 'uploaded') {
    toast(ev.message || '드라이브에 백업을 올렸어요.');
  } else if (ev.type === 'offerRestore') {
    driveRestorePending = true;
    var m = modal('<h3>드라이브에 기존 백업이 있어요</h3>' +
      '<p class="kv">마지막 백업' +
      (ev.remoteModifiedText ? ' · ' + esc(ev.remoteModifiedText) : '') +
      '<br>이 폰으로 복원할까요? 복원하면 지금 기록과 합칠지, ' +
      '백업 내용으로 바꿀지 고를 수 있어요.</p>' +
      '<div class="btn-row"><button class="btn" id="mDriveLater">나중에</button>' +
      '<button class="btn" id="mDriveUploadMine">이 폰 기록 올리기</button>' +
      '<button class="btn accent" id="mDriveRestore">복원하기</button></div>');
    m.querySelector('#mDriveLater').onclick = function() {
      driveRestorePending = false; closeModal();
    };
    m.querySelector('#mDriveUploadMine').onclick = function() {
      driveRestorePending = false; closeModal(); driveUploadNow(true, false);
    };
    m.querySelector('#mDriveRestore').onclick = function() {
      closeModal();
      if (window.Android && Android.driveDownload) Android.driveDownload();
    };
  } else if (ev.type === 'conflict') {
    driveRestorePending = true;
    var m2 = modal('<h3>드라이브 백업이 바뀌었어요</h3>' +
      '<p class="kv">다른 기기에서 백업이 바뀐 것 같아요' +
      (ev.remoteModifiedText ? ' (' + esc(ev.remoteModifiedText) + ')' : '') +
      '. 어느 쪽으로 맞출까요?</p>' +
      '<div class="btn-row"><button class="btn" id="mDriveLater2">나중에</button>' +
      '<button class="btn" id="mDriveKeepMine">이 폰 기록으로 덮기</button>' +
      '<button class="btn accent" id="mDriveTakeRemote">드라이브 것 가져오기</button></div>');
    m2.querySelector('#mDriveLater2').onclick = function() {
      driveRestorePending = false; closeModal();
    };
    m2.querySelector('#mDriveKeepMine').onclick = function() {
      driveRestorePending = false; closeModal(); driveUploadNow(true, false);
    };
    m2.querySelector('#mDriveTakeRemote').onclick = function() {
      closeModal();
      if (window.Android && Android.driveDownload) Android.driveDownload();
    };
  } else if (ev.type === 'error') {
    toast(ev.message || '드라이브 백업에 실패했습니다.');
  }
  if (view.name === 'settings') { renderSettings(); reopenDetails(5); }
};
window.__driveDownloaded = function(json, error) {
  driveBusy = false;
  if (!json) {
    driveRestorePending = false;
    toast(error || '드라이브 백업을 가져오지 못했습니다.');
    if (view.name === 'settings') { renderSettings(); reopenDetails(5); }
    return;
  }
  var payload;
  try { payload = JSON.parse(json); } catch (e) { payload = null; }
  if (!payload || !payload.state || !payload.state.folders) {
    driveRestorePending = false;
    toast('드라이브 백업 파일 형식이 올바르지 않습니다.');
    return;
  }
  var scope = payload.scope || 'report';
  var scopeNote = scope === 'report'
    ? '이 백업은 보고서 내용만 들어 있어요. 요약과 키워드만 반영되고, ' +
      '스크립트·메모·손글씨·음성은 지금 기록 그대로 남아요.'
    : scope === 'text'
      ? '이 백업은 글 기록까지 들어 있어요. 음성 파일은 들어 있지 않아요.'
      : '이 백업은 음성 파일까지 들어 있어요.';
  var m = modal('<h3>어떻게 복원할까요?</h3>' +
    '<p class="kv">' + esc(scopeNote) +
    '<br><b>합치기</b>는 지금 기록을 지우지 않고 백업 내용을 더해요. ' +
    '<b>백업으로 바꾸기</b>는 지금 기록이 백업 내용으로 바뀌니 주의해 주세요.</p>' +
    '<div class="btn-row"><button class="btn" id="mRestoreCancel">취소</button>' +
    (scope === 'report' ? '' :
      '<button class="btn danger" id="mRestoreReplace">백업으로 바꾸기</button>') +
    '<button class="btn accent" id="mRestoreMerge">합치기</button></div>');
  function finish(nextState, msg) {
    driveRestorePending = false;
    state = normalizeState(nextState);
    save(); injectFontFaces(); applyAppearance();
    closeModal();
    view = {name: 'home'}; render();
    toast(msg);
  }
  m.querySelector('#mRestoreCancel').onclick = function() {
    driveRestorePending = false; closeModal();
  };
  m.querySelector('#mRestoreMerge').onclick = function() {
    finish(C.mergeDriveState(state, payload.state), '드라이브 백업을 합쳤습니다.');
  };
  var rep = m.querySelector('#mRestoreReplace');
  if (rep) rep.onclick = function() {
    var next = payload.state;
    next.settings = Object.assign({}, state.settings, next.settings || {});
    next.settings.downloadedFonts = state.settings.downloadedFonts;
    finish(next, '드라이브 백업으로 바꿨습니다.');
  };
};

function renderSettings() {
  var s = state.settings;
  var html = headerHtml();
  html += '<div class="back-row">' + homeBtnHtml() + '<h2>설정</h2></div>';

  html += '<details class="set"><summary>디자인 테마<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">테마를 바꾸면 화면 전체 색상이 바로 함께 바뀝니다. 녹음과 메모는 그대로예요. ' +
    '아이폰 웹에서는 위젯과 앱 아이콘 색상 변경은 안 돼요.</p>' +
    '<div class="theme-row">' +
    [['A', '새김 서재', '짙은 양피지·먹네이비·금빛', 'linear-gradient(140deg,#e3cb96,#101c33 72%,#7e2230)'],
     ['B', '오로라', '밤하늘·오로라 빛', 'linear-gradient(140deg,#121a33,#2ea8a0,#7c5cff)'],
     ['C', '파스텔 캠퍼스', '파스텔·둥근 카드', 'linear-gradient(140deg,#fff6ee,#ffb59e,#a8ebcd)']]
    .map(function(t) {
      return '<button class="theme-opt' + (s.theme === t[0] ? ' on' : '') + '" data-theme="' + t[0] + '">' +
        '<div class="sw" style="background:' + t[3] + '"></div><b>' + t[0] + ' ' + t[1] + '</b><span>' + t[2] + '</span></button>';
    }).join('') + '</div></div></details>';

  html += '<details class="set"><summary>위젯<span class="chev">›</span></summary><div class="body">' +
    '<div class="notice">위젯은 안드로이드 앱에서만 쓸 수 있어요. 아이폰 웹에서는 홈 화면에 추가한 아이콘으로 바로 여세요.</div>' +
    '<p class="desc">아래 투명도 설정은 안드로이드 앱 위젯용이라 웹에서는 화면이 바뀌지 않아요.</p>' +
    '<label class="lbl">배경 투명도 <span id="widgetOpacityVal">' + s.widgetOpacity + '%</span></label>' +
    '<input type="range" id="widgetOpacity" min="0" max="100" step="5" value="' + s.widgetOpacity + '">' +
    '<p class="desc" style="margin-top:6px">0%는 꽉 찬 배경, 100%는 배경이 완전히 비쳐 글자만 보입니다.</p>' +
    '<div id="widgetOpacityPreview" style="border-radius:18px;padding:14px 16px;margin-top:10px;' +
    'background:rgba(16,28,51,' + ((100 - s.widgetOpacity) / 100) + ');color:#f3e2bd">' +
    '<b>🎙 빠른 녹음</b><br><span style="font-size:13.5px">눌러서 바로 녹음 시작</span></div>' +
    '</div></details>';

  html += '<details class="set"><summary>글꼴<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">기본 탑재 글꼴 24종에서 제목과 본문 글꼴을 따로 고를 수 있습니다.</p>' +
    '<label class="lbl">제목 글꼴</label>' + fontListHtml('title') +
    '<label class="lbl">본문 글꼴</label>' + fontListHtml('body') +
    '<label class="lbl">글자 크기 <span id="fontScaleVal">' + Math.round(s.fontScale * 100) + '%</span></label>' +
    '<input type="range" id="fontScale" min="85" max="130" step="5" value="' + Math.round(s.fontScale * 100) + '">' +
    '<label class="lbl">줄 간격 <span id="lineHeightVal">' + s.lineHeight.toFixed(2) + '</span></label>' +
    '<input type="range" id="lineHeight" min="130" max="200" step="5" value="' + Math.round(s.lineHeight * 100) + '">' +
    '</div></details>';

  html += '<details class="set"><summary>글꼴 더 받기 (36종)<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">마음에 드는 글꼴만 골라 내려받습니다. 내려받은 글꼴은 위 글꼴 목록에 나타나요. 인터넷 연결이 필요합니다.</p>' +
    '<div class="font-list">' +
    C.DOWNLOAD_FONTS.map(function(f) {
      var have = fontAvailable(f);
      return '<div class="font-opt"><span><span class="preview">' + esc(f.name) + '</span><br>' +
        '<span class="fname">' + esc(f.cat) + ' · ' + esc(f.src) + '</span></span>' +
        (have
          ? '<span class="state">받음</span><button class="btn small" data-font-del="' + f.id + '">삭제</button>'
          : '<button class="btn small primary" data-font-dl="' + f.id + '">받기</button>') +
        '</div>';
    }).join('') + '</div></div></details>';

  html += '<details class="set"><summary>파일 내보내기<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">사용할 형식을 골라 두면, 저장할 때 켠 형식만 보입니다. 최소 1개는 켜져 있어야 해요.</p>' +
    '<div class="radio-row">' +
    C.EXPORT_FORMATS.map(function(f) {
      var on = s.exportFormats.indexOf(f.id) >= 0;
      return '<label><input type="checkbox" data-export-fmt="' + f.id + '"' + (on ? ' checked' : '') + '>' +
        '<span><b>' + f.name + '</b> · ' + esc(f.desc) + '</span></label>';
    }).join('') + '</div>' +
    '<label class="lbl">기본 형식</label><select class="folder-sel" id="exportDefault">' +
    C.EXPORT_FORMATS.filter(function(f){return s.exportFormats.indexOf(f.id) >= 0;}).map(function(f){
      return '<option value="' + f.id + '"' + (s.exportDefault === f.id ? ' selected' : '') + '>' +
        f.name + '</option>';
    }).join('') + '</select></div></details>';

  html += '<details class="set"><summary>구글드라이브 백업<span class="chev">›</span></summary><div class="body">' +
    driveCardHtml() + '</div></details>';

  html += '<details class="set"><summary>Muse 연동<span class="chev">›</span></summary><div class="body">' +
    claudeSyncCardHtml() +
    '<div class="notice" id="claudePrompt">강의새김 앱의 강의 기록을 Muse와 연동하고 싶어요. 아래 규격에 맞는 비공개 저장소를 만들어 주세요.\n\n저는 모바일에서 진행합니다. PC가 없다고 가정하고, 한 번에 한 단계씩, 누를 버튼 이름을 정확히 짚어 안내해 주세요. 무료로 되는 방법만 쓰고, 돈이 드는 단계가 있으면 먼저 알려 주세요. 어려운 용어는 쉬운 말로 풀어 주세요. 마지막에 주소와 코드를 앱 어디에 넣는지까지 알려 주세요.\n\n[연동 규격]\n- https 주소 하나로 POST(앱 업로드)와 GET(Muse 읽기)이 모두 가능해야 합니다.\n- 인증은 개인 연동 코드 하나를 Authorization: Bearer <코드> 헤더로 보내는 방식입니다. 코드가 없거나 틀리면 읽기와 쓰기 모두 거부하고, 공개 읽기는 없어야 합니다. 서버에는 코드 원문이 아니라 해시만 저장해 주세요.\n- 앱은 전체 기록을 JSON 하나로 POST합니다. 구조는 이렇습니다. {version: 1, scope: \'summary\' 또는 \'script\', appVersion, folders: [{name}], lectures: [{folder, title, date(YYYY-MM-DD), durationSec, overview(한눈에 보기), core[핵심 내용], examPoints[시험 포인트], keywords[키워드]}]}. scope가 \'script\'이면 각 강의에 segments: [{tSec, text}](시간 표시 스크립트 구간), memos: [{tSec, kind(\'memo\' 또는 \'hand\'), text}](메모 시간순), manualScript(직접 입력 스크립트, 있을 때만)가 추가됩니다. 음성 파일과 손글씨 그림은 오지 않습니다.\n- POST 성공 시 {ok: true, receivedAt, scope, counts: {folders, lectures, segments, memos}}를 돌려주세요. GET은 같은 코드로 {ok: true, data: 저장된 JSON 전체, receivedAt}를 돌려주고, 아직 업로드가 없으면 data는 null로 해 주세요.\n- 데이터 크기는 스크립트 포함 최대 8MB까지 받을 수 있게 해 주세요.\n\n저장소가 준비되면, 앱 설정의 Muse 연동 칸에 넣을 서버 주소와 연동 코드를 알려 주세요. 올릴 범위(요약만 또는 스크립트까지)는 앱에서 제가 고릅니다. 코드 값은 채팅에 그대로 적지 말고, 제가 직접 입력할 수 있는 안전한 방법으로 전달해 주세요.</div>' +
    '<div class="btn-row"><button class="btn primary" id="btnCopyOpenPrompt">프롬프트 복사하고 Muse 열기</button>' +
    '<button class="btn" id="btnCopyPrompt">프롬프트만 복사</button></div>' +
    '</div></details>';

  var asrSt = refreshAsrStatus();
  html += '<details class="set"><summary>음성 변환 모델<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">녹음을 폰 안에서 글자로 바꾸는 모델입니다. 기본·빠름(190MB)과 ' +
    '정확도 우선(574MB, 느리지만 정확, 충전 권장) 중에서 골라 쓸 수 있어요.</p>' +
    '<div id="asrSetStatus">' + asrSettingsStatusHtml(asrSt) + '</div>' +
    '<div id="asrSetDlArea">' +
    (asrSt && asrSt.downloading ? downloadProgressHtml() : '') + '</div>' +
    '<div class="btn-row" id="asrSetButtons">' + asrSettingsButtonsHtml(asrSt) + '</div>' +
    '</div></details>';

  html += '<details class="set"><summary>데이터 백업<span class="chev">›</span></summary><div class="body">' +
    '<p class="desc">폴더, 강의, 메모, 손글씨와 녹음 파일을 zip 하나로 내보내거나 가져올 수 있습니다.</p>' +
    '<div class="btn-row"><button class="btn primary" id="btnBackup">백업 파일 내보내기</button>' +
    '<button class="btn" id="btnImport">백업 가져오기</button>' +
    '<button class="btn" id="btnOrphanAudio">잃어버린 녹음 찾기</button></div>' +
    '<p class="desc" style="margin-top:10px">기록은 브라우저 저장소 두 곳에 함께 보관돼서, 한쪽이 비어도 다른 쪽에서 되살립니다. ' +
    '기록에 없는 녹음 파일이 브라우저에 남아 있으면 ‘잃어버린 녹음 찾기’로 복원할 수 있어요.</p></div></details>';

  var storage = storageInfo();
  html += '<details class="set"><summary>저장공간<span class="chev">›</span></summary><div class="body">' +
    (storage
      ? '<p class="kv"><b>음성 파일</b> · ' + (storage.audioCount || 0) + '개 · ' +
        fmtBytes(storage.audioBytes || 0) + '<br>' +
        '<b>음성 변환</b> · 아이폰 웹에서는 안 돼요 (안드로이드 앱 전용)</p>'
      : '<p class="kv">용량은 앱에서 확인할 수 있어요.</p>') +
    '<p class="desc">녹음 파일은 이 브라우저 안에 저장돼요. ' +
    '사파리 웹사이트 데이터를 지우면 녹음도 함께 지워질 수 있으니, 중요한 강의는 위 ‘데이터 백업’으로 ' +
    '백업 파일을 만들어 두세요.</p>' +
    '<p class="desc">보고서 파일(TXT·PDF·DOCX·HWPX)은 다운로드되거나 공유 화면으로 전달돼요. ' +
    '그 파일을 지워도 이 웹앱 안 기록은 그대로 남아요.</p>' +
    '<p class="desc">공간을 비우고 싶으면 강의를 열고 ‘음성만 지우기’를 누르세요. ' +
    '스크립트·요약·메모·손글씨는 남고 음성 파일만 지워져요. 다만 재생과 다시 변환은 못 하니, ' +
    '변환과 보고서가 마음에 든 뒤에 지우는 것을 권해요.</p>' +
    '</div></details>';

  html += '<details class="set"><summary>기능 설명<span class="chev">›</span></summary><div class="body">' +
    '<h4 class="help-h">📱 아이폰 웹 버전 안내</h4><p class="help-p">사파리에서 열고 공유 버튼 → ‘홈 화면에 추가’를 하면 앱처럼 쓸 수 있어요. 폴더·녹음·재생·메모·손글씨·테마·글꼴·보고서 저장·폴더 이동·Muse 연동은 안드로이드 앱과 같아요. 다만 음성 변환과 위젯은 웹에서 안 되고, 녹음 중 화면을 끄거나 다른 앱으로 가면 녹음이 끊길 수 있으니 화면을 켠 채로 녹음해 주세요. 기록은 이 브라우저 안에 저장되니, 사파리 웹사이트 데이터를 지우기 전에는 ‘데이터 백업’ 파일로 보관해 두세요. 구글드라이브 백업은 웹용 등록이 끝나면 설정에서 연결할 수 있어요.</p>' +
    '<h4 class="help-h">📁 과목 폴더 만들기 · 추가 · 이름 바꾸기 · 삭제</h4><p class="help-p">첫 화면의 ‘+ 폴더 추가’를 누르면 과목 이름(예: 영유아, 서양사)을 적어 새 폴더를 만들 수 있습니다. 폴더를 눌러 들어가면 위쪽에 ‘이름 바꾸기’ 버튼이 있어 폴더 이름을 바꿀 수 있고, 안의 녹음은 그대로 남아요. 폴더 카드 오른쪽 위 ✕를 누르면 폴더를 삭제할 수 있는데, 그 폴더 안의 녹음과 메모, 손글씨까지 모두 지워지니 확인 창을 잘 보고 눌러 주세요.</p>' +
    '<h4 class="help-h">↔️ 녹음을 다른 폴더로 옮기기</h4><p class="help-p">녹음 목록(최근 강의, 폴더 안, 검색 결과)에서 녹음 카드를 길게 누르면 끌어서 옮길 수 있습니다. 길게 누르면 화면 위에 폴더 목록이 나타나고, 원하는 폴더 위에 놓고 손을 떼면 그 폴더로 옮겨져요. 첫 화면에서는 폴더 카드 위에 직접 놓아도 됩니다. 폴더 밖에 놓으면 취소돼요. 끌기가 어려우면 강의를 열고 ‘폴더로 이동’ 버튼을 눌러 폴더를 고르세요. 스크립트·요약·메모·손글씨는 그대로 함께 옮겨지고, 옮긴 뒤에는 자동 백업과 Muse 연동에도 반영됩니다. 복구된 녹음처럼 엉뚱한 폴더에 있는 녹음도 이렇게 원하는 폴더로 옮기면 됩니다.</p>' +
    '<h4 class="help-h">🎙 녹음하기</h4><p class="help-p">첫 화면 아래 ‘녹음 시작’을 누르면 어느 폴더에 저장할지 고르는 창이 먼저 뜹니다. 기존 폴더를 고르거나 ‘＋ 새 폴더 만들기’로 바로 만들어 녹음할 수 있어요. 폴더 안에서 ‘이 폴더에 녹음’을 누르면 고르는 창 없이 바로 녹음 화면으로 갑니다. 제목은 비워 두면 날짜가 자동으로 들어가요. 녹음 중에는 일시정지와 다시 시작을 쓸 수 있고, ‘녹음 종료’를 누르면 강의가 저장됩니다. 취소하면 지금까지 녹음한 내용이 지워져요.</p>' +
    '<h4 class="help-h">✏️ 녹음 중에 메모와 손글씨 남기기</h4><p class="help-p">녹음 화면에서 자판 메모를 추가하거나 ‘손글씨 노트 열기’를 눌러 필기할 수 있습니다. 녹음은 멈추지 않고 계속돼요. 메모와 손글씨 페이지에는 그 순간의 녹음 시간이 함께 찍혀서, 나중에 눌러 보면 그 대목부터 바로 들을 수 있습니다. 자판 입력과 손글씨는 화면 위 버튼으로 언제든 오갈 수 있어요.</p>' +
    '<h4 class="help-h">▶️ 재생하기</h4><p class="help-p">강의를 열면 아래에 재생 막대가 있습니다. 재생·일시정지, 5초 앞뒤 이동, 속도 바꾸기(0.75배부터 2배까지)를 쓸 수 있고, 진행 막대를 눌러 원하는 곳으로 건너뛸 수도 있어요. 🔖 북마크를 누르면 지금 위치가 표시되고, 표시된 시간을 누르면 그곳으로 이동합니다. 메모 탭에서 메모 시간이나 손글씨 페이지를 눌러도 그 구간부터 재생돼요.</p>' +
    '<h4 class="help-h">🗂 요약 · 메모 · 스크립트 · 손글씨 탭</h4><p class="help-p">강의를 열면 네 개의 탭이 있습니다. ‘요약’은 강의 핵심을 정리하는 곳, ‘메모’는 자판 메모와 손글씨 페이지를 시간순으로 함께 보는 곳, ‘스크립트’는 강의 내용을 글자로 적어 두는 곳, ‘손글씨’는 손글씨 노트를 여는 곳이에요. 강의 제목 수정은 위쪽 ‘제목 수정’에서 할 수 있고, 다른 폴더로 옮기기는 ‘폴더로 이동’ 버튼에서 폴더를 골라 옮길 수 있어요. 녹음 목록에서 카드를 길게 누르면 끌어서 옮길 수도 있습니다. 길게 누르면 위에 폴더 목록이 나타나니, 원하는 폴더 위에 놓고 손을 떼면 그 폴더로 옮겨져요. 폴더 밖에 놓으면 취소됩니다.</p>' +
    '<h4 class="help-h">🎙 음성 변환하기 (안드로이드 앱 전용)</h4><p class="help-p">아이폰 웹에서는 음성 변환이 안 돼요. 변환은 안드로이드 앱에서 하거나 Muse 연동으로 맡겨 주세요. 안드로이드 앱에서는 강의 스크립트 탭에서 ‘음성 변환하기’를 누르면 녹음이 시간 표시가 붙은 글 구간으로 바뀝니다. 처음 한 번만 모델을 내려받으면 그 뒤로는 인터넷 없이 폰 안에서 무료로 변환해요. 와이파이에서 받는 것을 권합니다. 한 번 받으면 앱이 업데이트돼도 다시 받지 않아도 되고, 앱을 삭제하거나 앱 데이터를 지울 때만 다시 받으면 돼요. 모델은 앱 내부 저장소에 저장되며 설정의 ‘음성 변환 모델’에서 지울 수 있습니다. 변환 중에는 진행률과 남은 구간이 보이고, 일시정지·이어하기·취소를 쓸 수 있어요. 취소해도 완료된 구간은 저장되어 ‘이어서 변환’으로 마저 할 수 있습니다. 구간 시간을 누르면 그 대목부터 재생되고, 구간 글을 누르면 잘못 변환된 내용을 고칠 수 있어요. 과목 전문용어 칸에 자주 나오는 용어를 적어 두면 더 정확해집니다. 직접 입력해 둔 스크립트가 있으면 병합(메모와 보고서에 보존)이나 교체를 고를 수 있어요.</p>' +
    '<h4 class="help-h">🎚 변환 모델 고르기 (기본 · 정확도 우선)</h4><p class="help-p">스크립트 탭의 ‘이번 변환에 쓸 모델’에서 변환할 때마다 모델을 고를 수 있고, 마지막으로 고른 모델이 다음에도 먼저 선택돼요. ‘기본 · 빠름’(190MB)은 1시간 강의가 약 6~15분 걸려 평소 변환에 좋고, ‘정확도 우선’(574MB)은 더 정확하지만 1시간에 약 25~45분 걸리고 배터리를 많이 쓰니 충전하면서 변환하는 것을 권해요. 받지 않은 모델을 고르면 다운로드 안내가 뜨고, 와이파이에서 한 번 받으면 앱이 업데이트돼도 다시 받지 않아도 됩니다. 두 모델을 다 받아 두면 전환만으로 바로 쓸 수 있고, 설정의 ‘음성 변환 모델’에서 각 모델을 받거나 지울 수 있어요.</p>' +
    '<h4 class="help-h">📝 스크립트와 요약 만들기</h4><p class="help-p">변환이 끝나면 스크립트 탭 맨 위에 ‘✅ 변환 완료 · 이제 보고서로 만들 수 있어요’ 카드가 나타납니다. 여기서 바로 보고서를 만들거나, 요약 탭에서 ‘요약 초안 만들기’를 눌러 핵심 문장과 키워드, 시험 포인트를 뽑을 수 있어요. ‘시험·중요·꼭’ 같은 강조 표현이 나온 구간과 메모·확정 손글씨를 표시한 시간대가 시험 포인트 후보로 시간과 함께 뽑힙니다. 스크립트 탭에 직접 적거나 붙여넣은 글로도 요약을 만들 수 있고, 만든 요약은 자유롭게 고쳐서 저장할 수 있습니다. 다시 변환하면 요약 초안은 새 스크립트 기준으로 자동으로 다시 만들어지고, 직접 고친 요약은 덮지 않고 새로 만들지 물어봐요.</p>' +
    '<h4 class="help-h">✅ 변환이 끝나면: 보고서 만들기 순서</h4><p class="help-p">강의 화면 위쪽에 ① 녹음 완료 ② 글로 변환 ③ 보고서 만들기 진행 표시가 있어요. 변환 전에는 큰 ‘🎙 음성 변환하기’ 버튼이, 변환이 끝나면 큰 ‘📄 보고서 만들기’ 버튼이 보입니다. 변환된 스크립트는 자동으로 저장되니 따로 저장할 필요가 없어요. ‘📄 보고서 만들기’를 누르면 네 단계로 안내합니다. ① 요약 확인하기: 요약 초안이 자동으로 만들어져 있으니 확인하고 고쳐 주세요. ② 메모·손글씨 넣을까요?: 메모와 확정 손글씨를 보고서에 넣을지 고릅니다(임시 손글씨는 제외돼요). ③ 어떤 파일로 저장할까요?: 설정에서 켜 둔 형식 중에서 고릅니다. ④ 저장하기: 다운로드하거나 공유하기로 다른 앱에 보냅니다. 각 단계에서 ‘‹ 이전’으로 돌아가 고칠 수도 있어요.</p>' +
    '<h4 class="help-h">📄 보고서 파일로 저장하기</h4><p class="help-p">보고서 파일에는 제목·폴더·날짜, 한눈에 보기, 시험 포인트, 키워드, 메모·확정 손글씨 시간순 기록, 확정한 손글씨 페이지 그림, 시간 표시가 붙은 스크립트 전체가 순서대로 들어갑니다. 단계 안내 없이 바로 저장하고 싶으면 강의 화면의 ‘파일로 저장’을 누르세요. TXT는 글자만, PDF는 보고서 모양 그대로, DOCX는 워드와 한글에서 고칠 수 있게, HWPX는 한글에서 고칠 수 있게 저장돼요. 파일은 다운로드되거나 공유하기로 다른 앱에 보낼 수 있습니다. 설정의 ‘파일 내보내기’에서 평소 쓰는 형식만 켜 두면 저장할 때 그 형식만 보여요. 최소 1개는 켜져 있어야 합니다.</p>' +
    '<h4 class="help-h">🖊 손글씨 노트 쓰기</h4><p class="help-p">볼펜, 연필, 사인펜, 형광펜, 지우개를 쓸 수 있고 색상과 굵기를 바꿀 수 있습니다. 속지는 무지, 줄, 도트, 모눈종이, 원고지 중에서 페이지마다 고를 수 있어요. 스티커는 30종이 있고, 붙인 뒤 손가락이나 S펜으로 끌어서 원하는 자리로 옮길 수 있습니다. 스티커를 누르면 크기, 회전, 복제, 삭제 버튼이 나타나요. S펜을 쓰면 누르는 힘에 따라 굵기가 달라지고, 펜이 화면 가까이에 있을 때는 손바닥이 닿아도 낙서가 되지 않습니다. 펜이 없는 폰에서는 손가락으로 쓸 수 있고, 두 손가락으로는 화면을 옮기고 키울 수 있어요.</p>' +
    '<h4 class="help-h">⏱ 손글씨 시간과 페이지 나누기</h4><p class="help-p">녹음 중에 손글씨 페이지에 처음 쓰면 그 순간의 녹음 시간이 페이지에 찍힙니다. 한 페이지에는 시간 하나가 찍히니, 다른 대목의 내용을 적을 때는 ‘+ 페이지’를 눌러 새 페이지를 여는 것이 좋아요. 그래야 페이지마다 자기 시간에 연결되어, 나중에 눌렀을 때 그 대목부터 들을 수 있습니다. 녹음하지 않을 때 쓴 페이지는 ‘녹음 외 필기’로 표시돼요.</p>' +
    '<h4 class="help-h">💾 임시보관과 저장 확정 (꼭 읽어 주세요)</h4><p class="help-p">손글씨는 쓰는 동안 자동으로 임시보관됩니다. 앱을 닫아도 내용은 남아 있어요. 하지만 임시 상태인 페이지는 보고서 파일에 들어가지 않습니다. 낙서나 연습처럼 보고서에 넣고 싶지 않은 내용은 임시로 두면 되고, 넣고 싶은 페이지는 다 쓴 뒤 ‘💾 저장’ 버튼을 눌러 확정해 주세요. 확정한 페이지는 ‘저장됨 · 보고서에 반영돼요’라고 표시되고, 임시 페이지는 ‘임시보관 중 · 저장하면 보고서에 반영돼요’라고 표시됩니다. 확정한 페이지를 다시 고치면 임시로 돌아가니, 고친 뒤에는 저장 버튼을 다시 눌러 주세요. 빈 페이지는 저장해도 보고서에 들어가지 않습니다.</p>' +
    '<h4 class="help-h">🎨 테마 · 글꼴 · 위젯</h4><p class="help-p">설정에서 디자인 테마 3종(새김 서재, 오로라, 파스텔 캠퍼스)을 고르면 화면 전체 색상이 바로 바뀝니다. 글꼴은 기본 24종에서 제목과 본문을 따로 고를 수 있고, ‘글꼴 더 받기’에서 36종을 더 내려받을 수 있습니다. 글자 크기와 줄 간격도 조절할 수 있어요. 홈 화면 위젯(빠른 녹음, 최근 강의, 과목 폴더, 오늘의 복습 4종)은 안드로이드 앱 전용이라 아이폰 웹에서는 쓸 수 없어요.</p>' +
    '<h4 class="help-h">💾 녹음 저장 위치와 음성만 지우기</h4><p class="help-p">녹음 파일은 이 브라우저 안에 저장돼요. 사파리 웹사이트 데이터를 지우면 녹음도 함께 지워질 수 있으니, 중요한 강의는 설정의 ‘데이터 백업’으로 백업 파일을 만들어 두세요. 보고서 파일은 다운로드되거나 공유 화면으로 전달되고, 그 파일을 지워도 기록은 남아요. 설정의 ‘저장공간’에서 음성 전체 용량과 변환 모델 용량을 확인할 수 있습니다. 변환과 보고서가 마음에 들면 강의를 열고 ‘음성만 지우기’를 눌러 음성 파일만 지울 수 있어요. 스크립트·요약·메모·손글씨는 그대로 남지만, 재생과 다시 변환은 못 하니 변환 전에 지울 때는 확인 창을 잘 읽어 주세요. 음성을 지운 강의는 재생 막대 자리에 ‘음성은 지웠어요’라고 표시됩니다.</p>' +
    '<h4 class="help-h">🗃 데이터 백업 파일</h4><p class="help-p">설정의 ‘데이터 백업’에서 폴더, 강의, 메모, 손글씨와 녹음 파일을 zip 파일 하나로 내보낼 수 있습니다. 폰을 바꾸거나 앱을 다시 깔 때는 ‘백업 가져오기’로 그 파일을 불러오면 기록이 돌아와요. 가져오기를 하면 지금 기록이 백업 파일 내용으로 바뀌니, 먼저 지금 기록도 백업해 두는 것이 안전합니다.</p>' +
    '<h4 class="help-h">☁️ 구글드라이브 백업</h4><p class="help-p">설정의 ‘구글드라이브 백업’에서 자기 구글 계정을 연결하면, 백업이 자기 드라이브의 앱 전용 공간에 저장됩니다. 다른 사람은 볼 수 없고, 변환 모델 파일은 백업에 들어가지 않아요. 백업 범위는 ‘보고서 파일만’(기본, 요약·키워드 중심이라 가벼워요), ‘보고서와 글 기록까지’(스크립트·메모·손글씨 포함), ‘음성까지 전부’ 중에서 고를 수 있습니다. 자동 백업을 켜 두면 기록이 바뀐 뒤 잠시 뒤에 알아서 올리고, ‘지금 백업’으로 바로 올릴 수도 있어요. 폰을 바꾸면 같은 계정으로 연결해 ‘드라이브에서 복원’을 누르세요. 복원할 때는 지금 기록과 합칠지, 백업 내용으로 바꿀지 고를 수 있습니다. 다른 기기에서 백업이 바뀐 경우에는 자동으로 덮지 않고 어느 쪽으로 맞출지 물어봐요. 연결을 해제해도 드라이브 백업은 그대로 남아요.</p>' +
    '<h4 class="help-h">🤖 Muse 연동</h4><p class="help-p">설정의 ‘Muse 연동’에서 프롬프트 복사 버튼을 누르면 연동 규격이 적힌 프롬프트가 복사돼요. Muse 앱을 열어 채팅 입력칸을 길게 눌러 붙여넣고 보내면, 자기 Muse가 비공개 저장소와 주소, 개인 코드를 만들어 안내해 줘요. 그 주소와 코드를 설정의 Muse 연동 칸에 넣고 ‘연동 켜기’를 켜면, 기록이 바뀔 때마다 잠시 뒤 자동으로 올리고 ‘지금 연동’으로 바로 올릴 수도 있습니다. 올릴 범위는 ‘요약만’(기본, 폴더·제목·날짜·길이·한눈에 보기·핵심·시험 포인트·키워드)과 ‘스크립트까지’(시간 표시 스크립트 구간과 메모 시간순까지) 중에서 고를 수 있어요. 음성 파일과 손글씨 그림은 어떤 범위를 골라도 올라가지 않습니다. 주소 칸은 비워 두었으니 자기 Muse가 만들어 준 주소를 넣으세요. 다른 기기의 Muse에 보내도 됩니다. 연결하면 폴더 전체 기말 정리나 시험 문제 만들기를 Muse에게 맡길 수 있어요.</p>' + '</div></details>';

  html += '<details class="set"><summary>글꼴 라이선스 · 앱 정보<span class="chev">›</span></summary><div class="body">' +
    '<p class="kv"><b>강의새김 웹 v1.0</b> · 아이폰 웹 버전<br>제작자 : 전람회장<br><button class="app-link" id="btnExhibition">http://exhibition.kr</button></p>' +
    '<p class="kv">기본 탑재 글꼴 24종과 더 받기 글꼴 36종은 모두 무료 글꼴이며, ' +
    '앱 탑재와 재배포가 허용된 라이선스(SIL OFL 등)의 글꼴만 골랐습니다. ' +
    '탑재 글꼴은 용량을 줄이기 위해 자주 쓰는 한글 2,350자와 기본 기호만 담은 형태로 넣었고, ' +
    '없는 글자는 폰 기본 글꼴로 표시됩니다.</p>' +
    '<p class="kv">' + allFonts().map(function(f){
      return esc(f.name) + ' — ' + esc(f.src);
    }).join('<br>') + '</p></div></details>';

  appEl.innerHTML = html;
  bindHeader();
  bindHomeBtn();
  appEl.querySelectorAll('[data-theme]').forEach(function(el) {
    el.onclick = function() {
      var scrollY = window.scrollY;
      var openIdx = [];
      appEl.querySelectorAll('details.set').forEach(function(d, i) {
        if (d.open) openIdx.push(i);
      });
      state.settings.theme = el.dataset.theme;
      save(); applyAppearance(); renderSettings();
      openIdx.forEach(function(i) { reopenDetails(i); });
      window.scrollTo(0, scrollY);
      // 아이콘 교체는 예약만 되고 앱을 닫을 때 적용된다(앱이 내려가지 않게)
      if (window.Android && Android.setLauncherIcon) Android.setLauncherIcon(state.settings.theme);
      toast('테마를 바꿨습니다. 아이폰 웹에서는 위젯과 앱 아이콘 색상 변경은 안 돼요.');
    };
  });
  appEl.querySelectorAll('[data-font-id]').forEach(function(el) {
    el.onclick = function() {
      if (el.dataset.fontTarget === 'title') state.settings.titleFont = el.dataset.fontId;
      else state.settings.bodyFont = el.dataset.fontId;
      save(); applyAppearance(); renderSettings();
      reopenDetails(2);
    };
  });
  var wo = document.getElementById('widgetOpacity');
  wo.oninput = function() {
    state.settings.widgetOpacity = parseInt(wo.value, 10);
    document.getElementById('widgetOpacityVal').textContent = wo.value + '%';
    document.getElementById('widgetOpacityPreview').style.background =
      'rgba(16,28,51,' + ((100 - state.settings.widgetOpacity) / 100) + ')';
    updateWidgets();
  };
  wo.onchange = function() { save(); toast('위젯 투명도를 저장했습니다.'); };
  var fs = document.getElementById('fontScale');
  fs.oninput = function() {
    state.settings.fontScale = parseInt(fs.value, 10) / 100;
    document.getElementById('fontScaleVal').textContent = fs.value + '%';
    applyAppearance();
  };
  fs.onchange = save;
  var lh = document.getElementById('lineHeight');
  lh.oninput = function() {
    state.settings.lineHeight = parseInt(lh.value, 10) / 100;
    document.getElementById('lineHeightVal').textContent = state.settings.lineHeight.toFixed(2);
    applyAppearance();
  };
  lh.onchange = save;
  appEl.querySelectorAll('[data-font-dl]').forEach(function(el) {
    el.onclick = function() {
      var f = fontById(el.dataset.fontDl);
      if (!window.Android) { toast('글꼴 받기는 앱에서만 동작합니다.'); return; }
      el.disabled = true; el.textContent = '받는 중…';
      Android.downloadFont(f.id, f.url);
    };
  });
  appEl.querySelectorAll('[data-font-del]').forEach(function(el) {
    el.onclick = function() {
      var id = el.dataset.fontDel;
      if (window.Android) Android.deleteFont(id);
      delete state.settings.downloadedFonts[id];
      if (state.settings.titleFont === id) state.settings.titleFont = 'nanum-myeongjo';
      if (state.settings.bodyFont === id) state.settings.bodyFont = 'pretendard';
      save(); injectFontFaces(); applyAppearance(); renderSettings(); reopenDetails(3);
      toast('글꼴을 삭제했습니다.');
    };
  });
  appEl.querySelectorAll('[data-export-fmt]').forEach(function(el) {
    el.onchange = function() {
      var id = el.dataset.exportFmt;
      var sel = state.settings.exportFormats.slice();
      if (el.checked) { if (sel.indexOf(id) < 0) sel.push(id); }
      else sel = sel.filter(function(x){return x !== id;});
      if (!sel.length) {
        el.checked = true;
        toast('최소 1개 형식은 켜져 있어야 합니다.');
        return;
      }
      var n = C.normalizeExportFormats(sel, state.settings.exportDefault);
      state.settings.exportFormats = n.selected;
      state.settings.exportDefault = n.def;
      save(); renderSettings(); reopenDetails(4);
    };
  });
  document.getElementById('exportDefault').onchange = function() {
    state.settings.exportDefault = this.value;
    save(); toast('기본 형식을 바꿨습니다.');
  };
  bindDriveCard();
  bindClaudeSyncCard();
  document.getElementById('btnCopyPrompt').onclick = function() {
    var text = document.getElementById('claudePrompt').textContent;
    if (window.Android) Android.copyText(text);
    toast('프롬프트를 복사했습니다.');
  };
  document.getElementById('btnCopyOpenPrompt').onclick = function() {
    var text = document.getElementById('claudePrompt').textContent;
    if (!window.Android) { toast('프롬프트를 복사했습니다.'); return; }
    Android.copyText(text);
    var opened = Android.openMuseApp && Android.openMuseApp();
    if (opened) {
      // 앱이 전환되므로 안드로이드 토스트로 안내한다.
      if (Android.toast) Android.toast('복사했어요. Muse 채팅 입력칸에 붙여넣어 주세요');
    } else {
      toast('프롬프트를 복사했어요. Muse 앱 채팅에 붙여넣어 주세요');
    }
  };
  document.getElementById('btnBackup').onclick = function() {
    if (!window.Android) { toast('백업은 앱에서만 동작합니다.'); return; }
    var backupState = JSON.parse(JSON.stringify(state));
    if (backupState.settings && backupState.settings.claudeSync) {
      backupState.settings.claudeSync.code = '';
    }
    var res = JSON.parse(Android.createBackup(JSON.stringify(backupState), true));
    if (!res.ok) toast(res.error || '백업에 실패했습니다.');
  };
  document.getElementById('btnOrphanAudio').onclick = function() {
    checkOrphanAudio(true);
  };
  document.getElementById('btnImport').onclick = function() {
    if (!window.Android) { toast('가져오기는 앱에서만 동작합니다.'); return; }
    Android.importBackup();
  };
  bindAsrSettings();
  document.getElementById('btnExhibition').onclick = function() {
    if (window.Android && Android.openUrl) Android.openUrl('http://exhibition.kr');
    else window.open('http://exhibition.kr', '_blank');
  };
}
function reopenDetails(index) {
  var list = appEl.querySelectorAll('details.set');
  if (list[index]) list[index].open = true;
}
window.__fontDownloaded = function(id, ok, ext, err) {
  if (ok) {
    state.settings.downloadedFonts[id] = ext;
    save(); injectFontFaces();
    toast('글꼴을 받았습니다. 글꼴 목록에서 고를 수 있어요.');
  } else {
    toast('글꼴을 받지 못했습니다: ' + (err || '인터넷 연결을 확인해 주세요.'));
  }
  if (view.name === 'settings') { renderSettings(); reopenDetails(3); }
};
window.__backupImported = function(json) {
  if (!json) { toast('백업을 가져오지 못했습니다.'); return; }
  try {
    var data = JSON.parse(json);
    if (!data.folders || !data.lectures) throw new Error('형식 오류');
    confirmModal('백업을 가져올까요?', '지금 기록이 백업 파일 내용으로 바뀝니다.', '가져오기', function() {
      state = normalizeState(data);
      save(); injectFontFaces(); applyAppearance();
      view = {name: 'home'}; render();
      toast('백업을 가져왔습니다.');
    });
  } catch (e) { toast('백업 파일 형식이 올바르지 않습니다.'); }
};

/* ---------- 보고서 만들기 (단계 안내) ---------- */
/* 변환 완료 후 다음 행동을 한 화면 단계로 안내한다.
   ① 요약 확인·편집 ② 메모·확정 손글씨 포함 확인 ③ 파일 형식 ④ 저장/공유 */
var reportFlow = null;
function reportStepChips(step) {
  var names = ['요약 확인', '메모·손글씨', '파일 형식', '저장하기'];
  return '<div class="step-chips">' + names.map(function(name, i) {
    var n = i + 1;
    return '<span class="step-chip' + (n === step ? ' on' : (n < step ? ' done' : '')) +
      '">' + n + ' ' + name + '</span>';
  }).join('<span class="step-arrow">›</span>') + '</div>';
}
function openReportWizard(lec) {
  reportFlow = null;
  reportWizard(lec, 1);
}
function reportWizard(lec, step) {
  if (!reportFlow || reportFlow.lectureId !== lec.id) {
    reportFlow = {lectureId: lec.id, includeMemo: true, includeHand: true,
      format: state.settings.exportDefault};
    /* 요약이 비어 있고 스크립트가 있으면 초안을 자동으로 만들어 보여 준다 */
    if (!String(lec.summary || '').trim() && C.scriptTextOf(lec).trim()) {
      var draft = setSummaryDraft(lec);
      if (draft.text) {
        save();
        toast('요약 초안을 자동으로 만들었습니다. 확인하고 고쳐 주세요.');
      }
    }
  }
  var stats = C.reportStats(lec);
  var folder = folderById(lec.folderId);
  var formats = C.EXPORT_FORMATS.filter(function(f) {
    return state.settings.exportFormats.indexOf(f.id) >= 0;
  });
  if (!formats.some(function(f){ return f.id === reportFlow.format; })) {
    reportFlow.format = formats[0].id;
  }
  var body = '';
  if (step === 1) {
    body = '<h3>① 요약 확인하기</h3>' + reportStepChips(1) +
      (stats.hasScript || stats.hasSummary
        ? '<p class="kv">한눈에 보기, 시험 포인트, 키워드가 보고서 앞부분에 들어갑니다. ' +
          '내용을 확인하고 필요한 곳은 직접 고쳐 주세요.</p>' +
          '<textarea class="big" id="reportSummary" style="min-height:240px" ' +
          'placeholder="요약이 없습니다. 아래 버튼으로 초안을 만들어 보세요.">' +
          esc(lec.summary || '') + '</textarea>' +
          '<div class="btn-row"><button class="btn small" id="rwDraft">요약 초안 다시 만들기</button></div>'
        : '<p class="kv">아직 변환된 스크립트나 요약이 없습니다. 먼저 스크립트 탭에서 ' +
          '음성 변환을 하거나 강의 내용을 넣어 주세요.</p>') +
      '<div class="btn-row"><button class="btn" id="rwClose">닫기</button>' +
      (stats.hasScript || stats.hasSummary
        ? '<button class="btn accent big" id="rwNext">다음: 메모·손글씨 확인 ›</button>'
        : '<button class="btn accent big" id="rwGoScript">스크립트 탭으로 가기</button>') +
      '</div>';
  } else if (step === 2) {
    body = '<h3>② 메모·손글씨 넣을까요?</h3>' + reportStepChips(2) +
      '<p class="kv">보고서에 함께 넣을 내용을 골라 주세요. 시간 표시가 붙은 스크립트 전체는 항상 들어갑니다' +
      (stats.segments ? ' (구간 ' + stats.segments + '개)' : '') + '.</p>' +
      '<div class="radio-row" style="margin-top:10px">' +
      '<label><input type="checkbox" id="rwMemo"' + (reportFlow.includeMemo ? ' checked' : '') + '>' +
      '<span><b>메모 넣기</b> · 시간순 메모 ' + stats.memos + '개</span></label>' +
      '<label><input type="checkbox" id="rwHand"' + (reportFlow.includeHand ? ' checked' : '') + '>' +
      '<span><b>확정 손글씨 넣기</b> · 저장 버튼으로 확정한 ' + stats.confirmedPages + '쪽 그림 포함</span></label>' +
      '</div>' +
      (stats.tempPages
        ? '<p class="kv" style="margin-top:10px">임시 손글씨 ' + stats.tempPages +
          '쪽은 보고서에서 제외돼요. 넣으려면 손글씨 노트에서 그 페이지를 열고 저장 버튼을 눌러 확정해 주세요.</p>' +
          '<div class="btn-row"><button class="btn small" id="rwOpenHand">✏️ 손글씨 노트 열기</button></div>'
        : '') +
      '<div class="btn-row"><button class="btn" id="rwBack">‹ 이전</button>' +
      '<button class="btn accent big" id="rwNext">다음: 파일 형식 고르기 ›</button></div>';
  } else if (step === 3) {
    body = '<h3>③ 어떤 파일로 저장할까요?</h3>' + reportStepChips(3) +
      '<p class="kv">설정에서 켜 둔 형식만 보입니다. PDF는 보고서 모양 그대로, ' +
      'DOCX·HWPX는 워드·한글에서 고칠 수 있고, TXT는 글자만 저장돼요.</p>' +
      '<div class="radio-row" style="margin-top:10px">' +
      formats.map(function(f) {
        return '<label><input type="radio" name="reportFmt" value="' + f.id + '"' +
          (reportFlow.format === f.id ? ' checked' : '') + '>' +
          '<span><b>' + f.name + '</b> · ' + esc(f.desc) + '</span></label>';
      }).join('') + '</div>' +
      '<div class="btn-row"><button class="btn" id="rwBack">‹ 이전</button>' +
      '<button class="btn accent big" id="rwNext">다음: 저장하기 ›</button></div>';
  } else {
    var fmt = formats.find(function(f){ return f.id === reportFlow.format; }) || formats[0];
    body = '<h3>④ 저장하기</h3>' + reportStepChips(4) +
      '<p class="kv"><b>' + esc(lec.title || '제목 없는 강의') + '</b><br>' +
      esc(folder ? folder.name + ' · ' : '') + C.fmtDate(lec.date) +
      (lec.durationMs ? ' · ' + C.fmtTime(lec.durationMs) : '') + '<br>' +
      '들어가는 내용: 한눈에 보기 · 시험 포인트 · 키워드' +
      (reportFlow.includeMemo ? ' · 메모 ' + stats.memos + '개' : '') +
      (reportFlow.includeHand ? ' · 확정 손글씨 ' + stats.confirmedPages + '쪽' : '') +
      ' · 시간 표시 스크립트 전체<br>' +
      '파일 형식: <b>' + fmt.name + '</b> (' + esc(fmt.desc) + ')</p>' +
      '<div class="btn-row"><button class="btn" id="rwBack">‹ 이전</button>' +
      '<button class="btn big" id="rwShare">📤 공유하기</button>' +
      '<button class="btn accent big" id="rwSave">💾 파일로 저장</button></div>';
  }
  var m = modal(body);
  function keepSummary() {
    var ta = m.querySelector('#reportSummary');
    if (ta) { noteSummaryEdited(lec, ta.value); save(); }
  }
  var close = m.querySelector('#rwClose');
  if (close) close.onclick = function() { keepSummary(); closeModal(); };
  var goScript = m.querySelector('#rwGoScript');
  if (goScript) goScript.onclick = function() {
    closeModal(); view = {name: 'detail', lectureId: lec.id, tab: 'script'}; renderDetail();
  };
  var draftBtn = m.querySelector('#rwDraft');
  if (draftBtn) draftBtn.onclick = function() {
    var draft = setSummaryDraft(lec);
    if (!draft.text) { toast('먼저 변환하거나 스크립트를 입력해 주세요.'); return; }
    save();
    reportWizard(lec, 1);
    toast('요약 초안을 다시 만들었습니다.');
  };
  var openHand = m.querySelector('#rwOpenHand');
  if (openHand) openHand.onclick = function() {
    reportFlow.includeMemo = m.querySelector('#rwMemo').checked;
    reportFlow.includeHand = m.querySelector('#rwHand').checked;
    closeModal(); openHandwriting(lec.id);
  };
  var back = m.querySelector('#rwBack');
  if (back) back.onclick = function() { reportWizard(lec, step - 1); };
  var next = m.querySelector('#rwNext');
  if (next) next.onclick = function() {
    if (step === 1) keepSummary();
    if (step === 2) {
      reportFlow.includeMemo = m.querySelector('#rwMemo').checked;
      reportFlow.includeHand = m.querySelector('#rwHand').checked;
    }
    if (step === 3) {
      var el = m.querySelector('input[name=reportFmt]:checked');
      if (el) reportFlow.format = el.value;
    }
    reportWizard(lec, step + 1);
  };
  var saveBtn = m.querySelector('#rwSave');
  if (saveBtn) saveBtn.onclick = function() { reportSave(lec, false); };
  var shareBtn = m.querySelector('#rwShare');
  if (shareBtn) shareBtn.onclick = function() { reportSave(lec, true); };
}
function reportSave(lec, share) {
  var format = C.EXPORT_FORMATS.find(function(f) {
    return f.id === (reportFlow && reportFlow.format);
  }) || C.EXPORT_FORMATS[1];
  doExport(lec, format, share, {
    includeMemo: !reportFlow || reportFlow.includeMemo,
    includeHand: !reportFlow || reportFlow.includeHand,
    onDone: function(res) {
      var m = modal('<h3>✅ ' + (share ? '공유 화면을 열었어요' : '보고서를 저장했어요') + '</h3>' +
        '<p class="kv">' + (share
          ? '보낼 앱을 골라 주세요. 파일은 보고서 형식 그대로 전달됩니다.'
          : '저장 위치: <b>' + esc(res.path || ((lec.title || '강의새김') + '.' + format.ext)) + '</b><br>' +
            '다운로드된 파일은 파일 앱의 다운로드 폴더에서 찾을 수 있어요.') + '</p>' +
        '<div class="btn-row"><button class="btn" id="rwDoneSummary">요약 보기</button>' +
        '<button class="btn accent big" id="rwDoneClose">닫기</button></div>');
      m.querySelector('#rwDoneClose').onclick = closeModal;
      m.querySelector('#rwDoneSummary').onclick = function() {
        closeModal();
        view = {name: 'detail', lectureId: lec.id, tab: 'summary'};
        renderDetail();
      };
    }
  });
}

/* ---------- export ---------- */
function exportModal(lec) {
  var formats = C.EXPORT_FORMATS.filter(function(f){
    return state.settings.exportFormats.indexOf(f.id) >= 0;
  });
  var tempPages = (lec.pages || []).filter(function(p){ return C.pageIsTemp(p); }).length;
  var m = modal('<h3>파일로 저장</h3>' +
    '<p class="kv">설정에서 켠 형식만 보입니다. 한눈에 보기, 시험 포인트, 키워드, ' +
    '메모·확정 손글씨 시간순 기록과 시간 표시 스크립트 전체가 들어가고 ' +
    'PDF·DOCX·HWPX에는 저장 버튼으로 확정한 손글씨 페이지 그림도 함께 들어갑니다. ' +
    '순서대로 확인하며 만들고 싶으면 <b>보고서 만들기</b>를 이용해 주세요.' +
    (tempPages ? ' 임시 페이지 ' + tempPages + '쪽은 보고서에서 제외돼요. ' +
      '넣으려면 손글씨 노트에서 그 페이지를 열고 저장 버튼을 눌러 주세요.' : '') + '</p>' +
    '<div class="radio-row" style="margin-top:12px">' +
    formats.map(function(f) {
      return '<label><input type="radio" name="exportFmt" value="' + f.id + '"' +
        (state.settings.exportDefault === f.id ? ' checked' : '') + '>' +
        '<span><b>' + f.name + '</b> · ' + esc(f.desc) + '</span></label>';
    }).join('') + '</div>' +
    '<div class="btn-row"><button class="btn" id="mCancel">취소</button>' +
    '<button class="btn" id="mShare">공유하기</button>' +
    '<button class="btn primary" id="mSave">파일로 저장</button></div>');
  function chosen() {
    var el = m.querySelector('input[name=exportFmt]:checked');
    return C.EXPORT_FORMATS.find(function(f){return f.id === (el && el.value);}) || formats[0];
  }
  m.querySelector('#mCancel').onclick = closeModal;
  m.querySelector('#mSave').onclick = function() { doExport(lec, chosen(), false); };
  m.querySelector('#mShare').onclick = function() { doExport(lec, chosen(), true); };
}
function handwritingImages(lec) {
  return C.exportPages(lec).map(function(ep) {
    var cv = drawHandPageCanvas(ep.page, 1000, 1350);
    var dataUrl = cv.toDataURL('image/png');
    return {data: C.base64ToBytes(dataUrl.split(',')[1]), w: 1000, h: 1350};
  });
}
function doExport(lec, format, share, opts) {
  opts = opts || {};
  if (!window.Android) { toast('내보내기는 앱에서만 동작합니다.'); return; }
  var folder = folderById(lec.folderId);
  var folderName = folder ? folder.name : '';
  var name = (lec.title || '강의새김') + '.' + format.ext;
  var bytes;
  try {
    var images = opts.includeHand === false ? [] : handwritingImages(lec);
    if (format.id === 'txt') bytes = C.utf8(C.buildTxt(lec, folderName, opts));
    else if (format.id === 'docx') bytes = C.buildDocx(lec, folderName, images, opts);
    else if (format.id === 'hwpx') bytes = C.buildHwpx(lec, folderName, images, opts);
    else if (format.id === 'pdf') bytes = buildReportPdf(lec, folderName, opts);
  } catch (e) {
    toast('파일을 만들지 못했습니다: ' + e.message); return;
  }
  var b64 = C.bytesToBase64(bytes);
  var res = JSON.parse(share
    ? Android.shareExport(name, b64, format.mime)
    : Android.saveExport(name, b64, format.mime));
  if (res.ok) {
    closeModal();
    if (opts.onDone) opts.onDone(res);
    else toast(share ? '공유 화면을 열었습니다.' : '저장했습니다: ' + (res.path || name));
  } else toast(res.error || '내보내기에 실패했습니다.');
}
function buildReportPdf(lec, folderName, opts) {
  opts = opts || {};
  var W = 1240, H = 1754, M = 110;
  var pages = [];
  var theme = state.settings.theme;
  var palettes = {
    A: {bg: '#f3e2bd', ink: '#101c33', accent: '#7e2230', gold: '#8a5f14', muted: '#5f4a26'},
    B: {bg: '#1b2340', ink: '#f2f0ff', accent: '#7fe7c4', gold: '#b79cff', muted: '#a9b4d8'},
    C: {bg: '#fffdf9', ink: '#5b4a42', accent: '#ff8fa3', gold: '#ffb59e', muted: '#a58a7d'}
  };
  var pal = palettes[theme] || palettes.A;
  var titleFamily = fontById(state.settings.titleFont).family;
  var bodyFamily = fontById(state.settings.bodyFont).family;
  function newPage() {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = pal.gold; ctx.fillRect(0, 0, W, 14);
    ctx.fillStyle = pal.muted; ctx.font = '28px "' + bodyFamily + '"';
    ctx.fillText('강의새김', M, H - 64);
    ctx.textAlign = 'right';
    ctx.fillText(String(pages.length + 1), W - M, H - 64);
    ctx.textAlign = 'left';
    pages.push(cv);
    return {cv: cv, ctx: ctx, y: 150};
  }
  function wrap(ctx, text, maxWidth) {
    var lines = [];
    String(text || '').split('\n').forEach(function(para) {
      if (!para) { lines.push(''); return; }
      var line = '';
      para.split('').forEach(function(ch) {
        if (ctx.measureText(line + ch).width > maxWidth && line) {
          lines.push(line); line = ch;
        } else line += ch;
      });
      lines.push(line);
    });
    return lines;
  }
  var page = newPage();
  // cover-ish title block
  page.ctx.fillStyle = pal.accent;
  page.ctx.font = '700 34px "' + bodyFamily + '"';
  page.ctx.fillText(folderName || '강의 노트', M, page.y); page.y += 30;
  page.ctx.fillStyle = pal.ink;
  page.ctx.font = '900 76px "' + titleFamily + '"';
  wrap(page.ctx, lec.title || '제목 없는 강의', W - M * 2).forEach(function(line) {
    page.y += 92; page.ctx.fillText(line, M, page.y);
  });
  page.y += 44;
  page.ctx.fillStyle = pal.muted;
  page.ctx.font = '32px "' + bodyFamily + '"';
  page.ctx.fillText(C.fmtDate(lec.date) + (lec.durationMs ? ' · ' + C.fmtTime(lec.durationMs) : ''), M, page.y);
  page.y += 70;
  function ensure(space) {
    if (page.y + space > H - 140) page = newPage();
  }
  function heading(text) {
    ensure(120);
    page.y += 54;
    page.ctx.fillStyle = pal.accent;
    page.ctx.font = '900 44px "' + titleFamily + '"';
    page.ctx.fillText('■ ' + text, M, page.y);
    page.y += 26;
  }
  function body(text) {
    page.ctx.fillStyle = pal.ink;
    page.ctx.font = '34px "' + bodyFamily + '"';
    wrap(page.ctx, text, W - M * 2).forEach(function(line) {
      ensure(58);
      page.y += 54;
      page.ctx.fillStyle = pal.ink;
      page.ctx.font = '34px "' + bodyFamily + '"';
      page.ctx.fillText(line, M, page.y);
    });
    page.y += 18;
  }
  var parsed = C.parseSummary(lec.summary);
  heading('한눈에 보기'); body(parsed.overview || '(요약 없음)');
  if (parsed.core.length) {
    heading('핵심 내용');
    body(parsed.core.map(function(s){ return '- ' + s; }).join('\n'));
  }
  heading('시험 포인트');
  body(parsed.exam.length
    ? parsed.exam.map(function(s){ return '- ' + s; }).join('\n')
    : '(시험 포인트 없음)');
  var pdfKeywords = (lec.keywords && lec.keywords.length) ? lec.keywords : parsed.keywords;
  heading('키워드');
  body(pdfKeywords.length ? pdfKeywords.join(' · ') : '(키워드 없음)');
  heading('메모·확정 손글씨 시간순');
  var pdfTimeline = C.memoHandTimeline(lec).filter(function(item) {
    return (item.kind === 'memo' && opts.includeMemo !== false) ||
      (item.kind === 'hand' && opts.includeHand !== false);
  });
  body(pdfTimeline.length ? pdfTimeline.map(function(item) {
    var when = item.t != null ? '[' + C.fmtTime(item.t) + '] ' : '[녹음 외] ';
    if (item.kind === 'memo') return when + '메모: ' + item.text;
    return when + item.text + ' (손글씨 노트 그림 참고)';
  }).join('\n') : '(메모·확정 손글씨 없음)');
  if (opts.includeHand !== false) {
    var exportPgs = C.exportPages(lec);
    if (!exportPgs.length) {
      heading('손글씨 노트');
      body('(보고서에 반영할 확정 손글씨 페이지 없음)');
    } else {
      /* 제목만 남는 빈 쪽 방지: 첫 그림 쪽에 제목을 함께 넣는다 */
      exportPgs.forEach(function(ep, n) {
        var img = drawHandPageCanvas(ep.page, 1000, 1350);
        page = newPage();
        var top = 96;
        if (n === 0) {
          page.ctx.fillStyle = pal.accent;
          page.ctx.font = '900 44px "' + titleFamily + '"';
          page.ctx.fillText('■ 손글씨 노트', M, top);
          top += 58;
        }
        page.ctx.fillStyle = pal.accent;
        page.ctx.font = '900 40px "' + titleFamily + '"';
        page.ctx.fillText('손글씨 ' + (ep.idx + 1) + '쪽 · ' + pageTimeLabel(ep.page), M, top);
        var imgY = top + 34;
        var imgH = Math.min((W - M * 2) * 1.35, H - 140 - imgY);
        page.ctx.drawImage(img, M, imgY, W - M * 2, imgH);
        page.y = imgY + imgH;
      });
      page = newPage();
    }
  }
  heading('스크립트 전체');
  var pdfSegs = C.normalizeSegments(lec.segments);
  body(pdfSegs.length
    ? pdfSegs.map(function(g){ return '[' + C.fmtTime(g.startMs) + '] ' + g.text; }).join('\n')
    : (lec.script || '(스크립트 없음)'));
  if (lec.manualScript && String(lec.manualScript).trim()) {
    heading('직접 입력해 둔 스크립트'); body(String(lec.manualScript));
  }
  var jpegs = pages.map(function(cv) {
    var url = cv.toDataURL('image/jpeg', 0.88);
    return {data: C.base64ToBytes(url.split(',')[1]), w: W, h: H};
  });
  return C.buildPdfFromJpegs(jpegs);
}

/* ---------- handwriting ---------- */
var HAND_W = 1000, HAND_H = 1350;
var hand = null;
var HAND_COLORS = ['#22304a', '#a34a3f', '#b08a4f', '#3f7a63', '#5b4a8e', '#2ea8a0',
  '#ff8fa3', '#4a7dd4', '#222222', '#e0483e', '#ff9f43', '#7c5cff'];
var HAND_TOOLS = [
  {id: 'pen', name: '볼펜'}, {id: 'pencil', name: '연필'}, {id: 'sign', name: '사인펜'},
  {id: 'highlight', name: '형광펜'}, {id: 'eraser', name: '지우개'}
];
function newHandPage(lectureId) {
  return {id: C.uid(), paper: 'line', strokes: [], stickers: [],
    createdAt: Date.now(), confirmed: false,
    recT: (rec.active && window.Android && rec.lectureId === lectureId)
      ? Android.recordElapsedMs() : null};
}
function pageTimeLabel(page) {
  return (page && page.recT != null) ? C.fmtTime(page.recT) : '녹음 외 필기';
}
/* 임시/확정 구분 문구. 예전 버전 페이지(confirmed 없음)는 확정으로 본다. */
function pageStateLabel(page) {
  if (!C.pageHasContent(page)) return '빈 페이지';
  return C.pageConfirmed(page) ? '확정' : '임시';
}
/* 녹음 중 처음 필기한 순간의 경과 시간을 페이지에 기록한다(이미 있으면 유지). */
function stampPageTime(page) {
  if (!page || page.recT != null) return;
  if (rec.active && window.Android && hand && rec.lectureId === hand.lectureId) {
    page.recT = Android.recordElapsedMs();
    updateHandPageInfo();
  }
}
function openHandPageAt(lec, idx) {
  var page = (lec.pages || [])[idx];
  openHandwriting(lec.id, idx);
  if (page && page.recT != null) playLecture(lec, page.recT);
}
function openHandwriting(lectureId, pageIdx) {
  var lec = lectureById(lectureId);
  if (!lec) return;
  if (hand && hand.dirty) flushHandSave(true);
  if (!lec.pages || !lec.pages.length) { lec.pages = [newHandPage(lectureId)]; save(); }
  hand = {
    lectureId: lectureId,
    pageIdx: Math.max(0, Math.min(pageIdx || 0, lec.pages.length - 1)), tool: 'pen', color: HAND_COLORS[0],
    width: 5, undo: [], redo: [], scale: 1, ox: 0, oy: 0,
    drawing: null, pointers: {}, penActive: false, pinch: null,
    selectedSticker: null, stickerSheet: false, stickerDrag: null,
    penNearUntil: 0, drawingPointer: null,
    dirty: false, lastSavedAt: Date.now(), saveTimer: null,
    fromView: view.name
  };
  renderHandwriting();
}
function handLecture() { return lectureById(hand.lectureId); }
function handPage() { return handLecture().pages[hand.pageIdx]; }
function handSnapshot() {
  hand.undo.push(JSON.stringify({strokes: handPage().strokes, stickers: handPage().stickers}));
  if (hand.undo.length > 60) hand.undo.shift();
  hand.redo = [];
}
function handRestore(json) {
  var data = JSON.parse(json);
  handPage().strokes = data.strokes;
  handPage().stickers = data.stickers;
  hand.selectedSticker = null;
  markHandChanged(); drawHand(); renderStickerLayer();
}
function renderHandwriting() {
  var lec = handLecture();
  var old = document.getElementById('handView'); if (old) old.remove();
  var el = document.createElement('div');
  el.id = 'handView';
  el.innerHTML =
    '<div class="hand-top">' + homeBtnHtml() +
    '<button class="back-btn" id="handClose" aria-label="돌아가기">‹ 돌아가기</button>' +
    '<h3>' + esc(lec.title) + '</h3>' +
    '<button class="btn small accent" id="handToKeyboard">⌨️ 자판 입력</button></div>' +
    '<div class="hand-tools" id="handTools">' +
    '<div class="hand-row hand-tool-grid">' +
    HAND_TOOLS.map(function(t){
      return '<button class="tool-btn' + (hand.tool === t.id ? ' on' : '') +
        '" data-tool="' + t.id + '">' + t.name + '</button>';
    }).join('') + '</div>' +
    '<div class="hand-row">' +
    '<span class="hand-label">굵기</span>' +
    '<input type="range" id="handWidth" min="2" max="18" step="1" value="' + hand.width + '">' +
    '<button class="tool-btn" id="handUndo" aria-label="실행취소">↩ 취소</button>' +
    '<button class="tool-btn" id="handRedo" aria-label="다시실행">↪ 다시</button>' +
    '<button class="tool-btn" id="handStickers">🎀 스티커</button>' +
    '<button class="tool-btn" id="handSave">💾 저장</button>' +
    '<span class="hand-save-state" id="handSaveState"></span></div>' +
    '<div class="hand-row hand-colors">' +
    HAND_COLORS.map(function(c){
      return '<button class="color-dot' + (hand.color === c ? ' on' : '') +
        '" data-color="' + c + '" style="background:' + c + '" aria-label="색상"></button>';
    }).join('') + '</div></div>' +
    '<div class="paper-row"><span class="hand-label">속지</span>' +
    C.PAPERS.map(function(p){
      return '<button class="tool-btn' + (handPage().paper === p.id ? ' on' : '') +
        '" data-paper="' + p.id + '">' + p.name + '</button>';
    }).join('') + '</div>' +
    '<div id="handCanvasWrap"><canvas id="handCanvas"></canvas><div id="stickerLayer"></div>' +
    '<div id="stickerSheet"></div></div>' +
    '<div class="hand-bottom">' +
    '<button class="btn small" id="handPrev">‹ 이전</button>' +
    '<span class="page-info" id="handPageInfo"></span>' +
    '<button class="btn small" id="handNext">다음 ›</button>' +
    '<button class="btn small" id="handAddPage">+ 페이지</button>' +
    '<button class="btn small danger" id="handDelPage">페이지 삭제</button></div>' +
    '<div class="hand-bottom" id="stickerControls" style="display:none">' +
    '<span style="font-size:13.5px;font-weight:800">스티커 · 끌어서 이동</span>' +
    '<button class="btn small" id="stSmaller">작게</button>' +
    '<button class="btn small" id="stBigger">크게</button>' +
    '<button class="btn small" id="stRotate">회전</button>' +
    '<button class="btn small" id="stDup">복제</button>' +
    '<button class="btn small danger" id="stDel">삭제</button></div>';
  document.body.appendChild(el);
  bindHomeBtn();
  document.getElementById('handClose').onclick = closeHandwriting;
  document.getElementById('handToKeyboard').onclick = switchHandToKeyboard;
  document.getElementById('handUndo').onclick = function() {
    if (!hand.undo.length) { toast('되돌릴 내용이 없습니다.'); return; }
    hand.redo.push(JSON.stringify({strokes: handPage().strokes, stickers: handPage().stickers}));
    handRestore(hand.undo.pop());
  };
  document.getElementById('handRedo').onclick = function() {
    if (!hand.redo.length) { toast('다시 실행할 내용이 없습니다.'); return; }
    hand.undo.push(JSON.stringify({strokes: handPage().strokes, stickers: handPage().stickers}));
    handRestore(hand.redo.pop());
  };
  el.querySelectorAll('[data-tool]').forEach(function(b) {
    b.onclick = function(){ hand.tool = b.dataset.tool; renderHandwriting(); };
  });
  el.querySelectorAll('[data-color]').forEach(function(b) {
    b.onclick = function(){ hand.color = b.dataset.color; renderHandwriting(); };
  });
  el.querySelectorAll('[data-paper]').forEach(function(b) {
    b.onclick = function() {
      handPage().paper = b.dataset.paper;
      markHandChanged(); renderHandwriting();
    };
  });
  document.getElementById('handWidth').oninput = function() {
    hand.width = parseInt(this.value, 10);
  };
  document.getElementById('handStickers').onclick = function() {
    hand.stickerSheet = !hand.stickerSheet;
    renderStickerSheet();
  };
  document.getElementById('handSave').onclick = function() {
    var page = handPage();
    if (!C.pageHasContent(page)) {
      flushHandSave();
      toast('빈 페이지는 보고서에 들어가지 않아요. 먼저 필기해 주세요.');
      return;
    }
    page.confirmed = true; // 저장 버튼을 눌러야 확정되어 보고서에 반영된다
    flushHandSave();
    updateHandPageInfo();
    toast('저장했어요 · 이 페이지는 보고서에 반영돼요');
  };
  updateHandSaveUi();
  document.getElementById('handPrev').onclick = function() {
    if (hand.pageIdx > 0) { hand.pageIdx--; hand.undo = []; hand.redo = []; hand.selectedSticker = null; renderHandwriting(); }
  };
  document.getElementById('handNext').onclick = function() {
    if (hand.pageIdx < handLecture().pages.length - 1) {
      hand.pageIdx++; hand.undo = []; hand.redo = []; hand.selectedSticker = null; renderHandwriting();
    }
  };
  document.getElementById('handAddPage').onclick = function() {
    var lec2 = handLecture();
    var page = newHandPage(hand.lectureId);
    page.paper = handPage().paper;
    lec2.pages.splice(hand.pageIdx + 1, 0, page);
    hand.pageIdx++; hand.undo = []; hand.redo = []; hand.selectedSticker = null;
    markHandStructureChanged(); renderHandwriting();
  };
  document.getElementById('handDelPage').onclick = function() {
    var lec2 = handLecture();
    if (lec2.pages.length <= 1) { toast('마지막 페이지는 삭제할 수 없습니다.'); return; }
    confirmModal('페이지를 삭제할까요?', '이 페이지의 손글씨와 스티커가 삭제됩니다.', '삭제', function() {
      lec2.pages.splice(hand.pageIdx, 1);
      hand.pageIdx = Math.max(0, hand.pageIdx - 1);
      hand.undo = []; hand.redo = []; hand.selectedSticker = null;
      markHandStructureChanged(); renderHandwriting();
    });
  };
  bindStickerControls();
  updateHandPageInfo();
  setupHandCanvas();
  renderStickerLayer();
  if (hand.stickerSheet) renderStickerSheet();
}
function handSaveTime() {
  var d = new Date(hand && hand.lastSavedAt ? hand.lastSavedAt : Date.now());
  function p2(n){return (n < 10 ? '0' : '') + n;}
  return p2(d.getHours()) + ':' + p2(d.getMinutes());
}
function updateHandSaveUi() {
  var btn = document.getElementById('handSave');
  var state = document.getElementById('handSaveState');
  if (!btn || !hand) return;
  /* 버튼 글자는 바꾸지 않는다(너비가 오가며 도구 줄이 움찔거리는 것 방지).
     임시/확정 여부는 버튼 색과 옆 상태 문구로만 표시한다.
     상태 문구 영역은 CSS에서 높이를 고정해 줄이 밀리지 않게 했다. */
  var page = handPage();
  btn.textContent = '💾 저장';
  btn.classList.toggle('on', C.pageIsTemp(page));
  if (state) {
    if (!C.pageHasContent(page)) {
      state.textContent = '빈 페이지 · 필기한 뒤 저장하면 보고서에 반영돼요';
    } else if (C.pageConfirmed(page)) {
      state.textContent = '저장됨 · 보고서에 반영돼요';
    } else {
      state.textContent = '임시보관 중 · 저장하면 보고서에 반영돼요';
    }
  }
}
/* 손글씨 자동 임시보관: 획마다 저장하면 전체 상태를 동기 저장하고 위젯까지
   갱신해 노트가 움찔거리므로, 마지막 변경 후 1.6초 조용할 때 한 번만
   임시보관한다. 쓰는 도중(획·스티커 이동·확대 중)에는 저장하지 않고 미룬다.
   임시보관은 앱을 꺼도 남지만 보고서에는 들어가지 않는다. 보고서 반영은
   저장 버튼을 눌러 페이지를 확정해야 한다. 화면 이탈/앱 백그라운드 시에는
   flushHandSave로 임시보관을 즉시 마친다(확정은 되지 않는다). */
var HAND_AUTOSAVE_MS = 1600;
function markHandChanged() {
  if (!hand) return;
  /* 확정 페이지를 다시 고치면 임시로 돌아간다. 다시 저장해야 반영된다. */
  handPage().confirmed = false;
  hand.dirty = true;
  updateHandSaveUi();
  updateHandPageInfo();
  scheduleHandSave();
}
/* 페이지 추가/삭제처럼 다른 페이지 내용은 안 바뀌는 변경.
   현재 페이지의 확정 상태는 건드리지 않고 임시보관만 예약한다. */
function markHandStructureChanged() {
  if (!hand) return;
  hand.dirty = true;
  updateHandSaveUi();
  scheduleHandSave();
}
function scheduleHandSave() {
  if (!hand) return;
  if (hand.saveTimer) clearTimeout(hand.saveTimer);
  hand.saveTimer = setTimeout(function() {
    hand.saveTimer = null;
    if (!hand || !hand.dirty) return;
    if (hand.drawing || hand.stickerDrag || hand.pinch) {
      scheduleHandSave(); // 쓰는 도중이면 끝날 때까지 연기
      return;
    }
    if (window.requestIdleCallback) {
      requestIdleCallback(function() {
        if (!hand || !hand.dirty) return;
        if (hand.drawing || hand.stickerDrag || hand.pinch) {
          scheduleHandSave();
          return;
        }
        flushHandSave();
      }, {timeout: 600});
    } else {
      flushHandSave();
    }
  }, HAND_AUTOSAVE_MS);
}
function flushHandSave(withWidgets) {
  if (hand && hand.saveTimer) {
    clearTimeout(hand.saveTimer);
    hand.saveTimer = null;
  }
  save(!withWidgets); // 손글씨 저장은 위젯 내용과 무관해 갱신 생략
  if (hand) {
    hand.dirty = false;
    hand.lastSavedAt = Date.now();
    updateHandSaveUi();
  }
}
function updateHandPageInfo() {
  var el = document.getElementById('handPageInfo');
  if (el) el.textContent = (hand.pageIdx + 1) + ' / ' + handLecture().pages.length + '쪽 · ' +
    pageTimeLabel(handPage()) + ' · ' + pageStateLabel(handPage());
  var controls = document.getElementById('stickerControls');
  if (controls) controls.style.display = hand.selectedSticker ? 'flex' : 'none';
}
function focusMemoInput(id) {
  setTimeout(function() {
    var input = document.getElementById(id);
    if (input) { input.scrollIntoView({block: 'center'}); input.focus(); }
  }, 60);
}
function switchHandToKeyboard() {
  if (!hand) return;
  var lectureId = hand.lectureId;
  var fromView = hand.fromView;
  flushHandSave(true);
  var el = document.getElementById('handView'); if (el) el.remove();
  hand = null;
  if (fromView === 'record') {
    // 녹음 중이면 녹음 화면으로 돌아가 시간 표시와 함께 자판 메모 입력
    view = {name: 'record', folderId: view.folderId};
    render();
    focusMemoInput('recMemo');
  } else {
    view = {name: 'detail', lectureId: lectureId, tab: 'memo'};
    render();
    focusMemoInput('newMemo');
  }
}
function closeHandwriting() {
  flushHandSave(true);
  var el = document.getElementById('handView'); if (el) el.remove();
  hand = null;
  render();
}
function bindStickerControls() {
  function sel() {
    return handPage().stickers.find(function(s){return s.id === hand.selectedSticker;});
  }
  document.getElementById('stSmaller').onclick = function() {
    var s = sel(); if (!s) return; handSnapshot();
    s.scale = Math.max(0.3, s.scale * 0.85); markHandChanged(); renderStickerLayer();
  };
  document.getElementById('stBigger').onclick = function() {
    var s = sel(); if (!s) return; handSnapshot();
    s.scale = Math.min(4, s.scale * 1.18); markHandChanged(); renderStickerLayer();
  };
  document.getElementById('stRotate').onclick = function() {
    var s = sel(); if (!s) return; handSnapshot();
    s.rot = ((s.rot || 0) + 15) % 360; markHandChanged(); renderStickerLayer();
  };
  document.getElementById('stDup').onclick = function() {
    var s = sel(); if (!s) return; handSnapshot();
    var copy = JSON.parse(JSON.stringify(s));
    copy.id = C.uid(); copy.x += 40; copy.y += 40;
    handPage().stickers.push(copy);
    hand.selectedSticker = copy.id;
    markHandChanged(); renderStickerLayer(); updateHandPageInfo();
  };
  document.getElementById('stDel').onclick = function() {
    var s = sel(); if (!s) return; handSnapshot();
    handPage().stickers = handPage().stickers.filter(function(x){return x.id !== s.id;});
    hand.selectedSticker = null;
    markHandChanged(); renderStickerLayer(); updateHandPageInfo();
  };
}
function renderStickerSheet() {
  var el = document.getElementById('stickerSheet');
  if (!hand.stickerSheet) { el.innerHTML = ''; return; }
  var cats = [];
  C.STICKERS.forEach(function(s){ if (cats.indexOf(s.cat) < 0) cats.push(s.cat); });
  el.innerHTML = '<div class="sticker-sheet"><b>스티커 30종</b>' +
    '<span style="color:var(--muted);font-size:13px"> 눌러서 붙이고, 끌어서 옮기세요</span>' +
    cats.map(function(cat) {
      return '<div class="sticker-cat">' + esc(cat) + '</div><div class="sticker-grid">' +
        C.STICKERS.filter(function(s){return s.cat === cat;}).map(function(s) {
          return '<button class="sticker-pick" data-sticker="' + s.id + '">' +
            stickerInnerHtml(s, 30) + '<span>' + esc(s.name) + '</span></button>';
        }).join('') + '</div>';
    }).join('') + '</div>';
  el.querySelectorAll('[data-sticker]').forEach(function(b) {
    b.onclick = function() {
      handSnapshot();
      var st = {
        id: C.uid(), type: b.dataset.sticker,
        x: HAND_W / 2, y: HAND_H / 2, scale: 1, rot: 0
      };
      stampPageTime(handPage());
      handPage().stickers.push(st);
      hand.selectedSticker = st.id;
      hand.stickerSheet = false;
      markHandChanged(); renderStickerSheet(); renderStickerLayer(); updateHandPageInfo();
      toast('스티커를 손가락이나 S펜으로 끌어서 옮기세요.');
    };
  });
}
function stickerDef(id) { return C.STICKERS.find(function(s){return s.id === id;}); }
function stickerInnerHtml(def, fontPx) {
  var style = 'display:inline-flex;align-items:center;justify-content:center;' +
    'width:' + Math.round(fontPx * (def.w || 1.2)) + 'px;height:' + Math.round(fontPx * (def.h || 1)) + 'px;' +
    'font-size:' + Math.round(fontPx * 0.62) + 'px;font-weight:900;' +
    (def.bg ? 'background:' + def.bg + ';' : '') +
    (def.color ? 'color:' + def.color + ';' : '') +
    (def.shape === 'tape' ? 'border-radius:3px;opacity:.92;' :
     def.shape === 'badge' || def.shape === 'pill' ? 'border-radius:999px;' :
     def.shape === 'label' ? 'border-radius:8px;border:1.5px dashed rgba(0,0,0,.18);' : '');
  return '<span style="' + style + '">' + esc(def.t || '') + '</span>';
}
function handTransform() {
  var wrap = document.getElementById('handCanvasWrap');
  var w = wrap.clientWidth, h = wrap.clientHeight;
  var fit = Math.min(w / HAND_W, h / HAND_H);
  return {
    fit: fit, scale: fit * hand.scale,
    ox: (w - HAND_W * fit * hand.scale) / 2 + hand.ox,
    oy: (h - HAND_H * fit * hand.scale) / 2 + hand.oy,
    w: w, h: h
  };
}
function renderStickerLayer() {
  var layer = document.getElementById('stickerLayer');
  if (!layer || !hand) return;
  var tr = handTransform();
  layer.innerHTML = '';
  handPage().stickers.forEach(function(st) {
    var def = stickerDef(st.type); if (!def) return;
    var el = document.createElement('div');
    el.className = 'sticker-el' + (hand.selectedSticker === st.id ? ' sel' : '') +
      (hand.stickerDrag && hand.stickerDrag.id === st.id ? ' dragging' : '');
    el.dataset.stickerId = st.id;
    var fontPx = 64 * st.scale * tr.scale;
    el.innerHTML = stickerInnerHtml(def, fontPx);
    positionStickerEl(el, st, tr);
    layer.appendChild(el);
  });
}
function positionStickerEl(el, st, tr) {
  el.style.left = (tr.ox + st.x * tr.scale) + 'px';
  el.style.top = (tr.oy + st.y * tr.scale) + 'px';
  el.style.transform = 'translate(-50%,-50%) rotate(' + (st.rot || 0) + 'deg)';
}
/* 스티커 잡기 판정: 보이는 크기보다 넉넉한 여유 영역(화면 기준 약 26px)을 포함하고,
   회전된 스티커도 그 방향대로 판정한다. 겹친 경우 위에 있는(뒤에 그린) 것부터. */
function stickerHitTest(pt, tr) {
  var stickers = handPage().stickers;
  var pad = 26 / tr.scale;
  for (var i = stickers.length - 1; i >= 0; i--) {
    var st = stickers[i];
    var def = stickerDef(st.type); if (!def) continue;
    var w = 64 * st.scale * (def.w || 1.2), h = 64 * st.scale * (def.h || 1);
    var dx = pt.x - st.x, dy = pt.y - st.y;
    var rad = -(st.rot || 0) * Math.PI / 180;
    var lx = dx * Math.cos(rad) - dy * Math.sin(rad);
    var ly = dx * Math.sin(rad) + dy * Math.cos(rad);
    if (Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad) return st;
  }
  return null;
}
function paperColors() {
  var theme = state.settings.theme;
  if (theme === 'B') return {bg: '#1b2340', line: 'rgba(150,165,220,.28)'};
  if (theme === 'C') return {bg: '#fffdf9', line: 'rgba(240,190,170,.55)'};
  return {bg: '#fffdf7', line: 'rgba(176,138,79,.35)'};
}
function drawPaper(ctx, paper, w, h, sx, sy) {
  var colors = paperColors();
  ctx.fillStyle = colors.bg; ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = colors.line; ctx.lineWidth = 1.4;
  var step = 64 * sx;
  if (paper === 'line' || paper === 'manuscript') {
    for (var y = step; y < h; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
  }
  if (paper === 'grid' || paper === 'manuscript') {
    for (var x = step; x < w; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
  }
  if (paper === 'dot') {
    ctx.fillStyle = colors.line;
    for (var dy = step / 2; dy < h; dy += step) {
      for (var dx = step / 2; dx < w; dx += step) {
        ctx.beginPath(); ctx.arc(dx, dy, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}
function strokeStyle(stroke) {
  switch (stroke.tool) {
    case 'pencil': return {alpha: 0.55, widthMul: 0.8};
    case 'sign': return {alpha: 0.92, widthMul: 1.5};
    case 'highlight': return {alpha: 0.34, widthMul: 4.2};
    default: return {alpha: 1, widthMul: 1};
  }
}
function drawStroke(ctx, stroke, scale) {
  var pts = stroke.points;
  if (!pts.length) return;
  var style = strokeStyle(stroke);
  ctx.save();
  ctx.globalAlpha = style.alpha;
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x * scale, pts[0].y * scale,
      Math.max(1, stroke.width * style.widthMul * (0.5 + (pts[0].p || 0.5)) * scale / 2), 0, Math.PI * 2);
    ctx.fill(); ctx.restore(); return;
  }
  for (var i = 1; i < pts.length; i++) {
    var p0 = pts[i - 1], p1 = pts[i];
    ctx.lineWidth = Math.max(0.8,
      stroke.width * style.widthMul * (0.45 + (p1.p || 0.5)) * scale);
    ctx.beginPath();
    ctx.moveTo(p0.x * scale, p0.y * scale);
    ctx.lineTo(p1.x * scale, p1.y * scale);
    ctx.stroke();
  }
  ctx.restore();
}
function drawHand() {
  var cv = document.getElementById('handCanvas');
  if (!cv || !hand) return;
  var wrap = document.getElementById('handCanvasWrap');
  var dpr = window.devicePixelRatio || 1;
  if (cv.width !== wrap.clientWidth * dpr) {
    cv.width = wrap.clientWidth * dpr;
    cv.height = wrap.clientHeight * dpr;
    cv.style.width = wrap.clientWidth + 'px';
    cv.style.height = wrap.clientHeight + 'px';
  }
  var ctx = cv.getContext('2d');
  var tr = handTransform();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, wrap.clientWidth, wrap.clientHeight);
  ctx.save();
  ctx.translate(tr.ox, tr.oy);
  ctx.beginPath();
  ctx.rect(0, 0, HAND_W * tr.scale, HAND_H * tr.scale);
  ctx.clip();
  drawPaper(ctx, handPage().paper, HAND_W * tr.scale, HAND_H * tr.scale, tr.scale, tr.scale);
  var strokes = handPage().strokes;
  strokes.filter(function(s){return s.tool === 'highlight';})
    .forEach(function(s){ drawStroke(ctx, s, tr.scale); });
  strokes.filter(function(s){return s.tool !== 'highlight';})
    .forEach(function(s){ drawStroke(ctx, s, tr.scale); });
  if (hand.drawing) drawStroke(ctx, hand.drawing, tr.scale);
  ctx.restore();
}
function drawHandPageCanvas(page, w, h) {
  var cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  var ctx = cv.getContext('2d');
  var scale = w / HAND_W;
  drawPaper(ctx, page.paper, w, h, scale, scale);
  page.strokes.filter(function(s){return s.tool === 'highlight';})
    .forEach(function(s){ drawStroke(ctx, s, scale); });
  page.strokes.filter(function(s){return s.tool !== 'highlight';})
    .forEach(function(s){ drawStroke(ctx, s, scale); });
  page.stickers.forEach(function(st) {
    var def = stickerDef(st.type); if (!def) return;
    ctx.save();
    ctx.translate(st.x * scale, st.y * scale);
    ctx.rotate((st.rot || 0) * Math.PI / 180);
    var fontPx = 64 * st.scale * scale;
    var bw = fontPx * (def.w || 1.2), bh = fontPx * (def.h || 1);
    if (def.bg && def.bg.indexOf('gradient') < 0) {
      ctx.fillStyle = def.bg;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh,
        def.shape === 'badge' || def.shape === 'pill' ? bh / 2 : 8);
      ctx.fill();
    } else if (def.bg) {
      ctx.fillStyle = 'rgba(255,200,180,.8)';
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
    }
    if (def.t) {
      ctx.fillStyle = def.color || '#333';
      ctx.font = '900 ' + Math.round(fontPx * 0.62) + 'px sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(def.t, 0, 2);
    }
    ctx.restore();
  });
  return cv;
}
function setupHandCanvas() {
  var wrap = document.getElementById('handCanvasWrap');
  function toLogical(e) {
    var rect = wrap.getBoundingClientRect();
    var tr = handTransform();
    return {
      x: (e.clientX - rect.left - tr.ox) / tr.scale,
      y: (e.clientY - rect.top - tr.oy) / tr.scale,
      p: e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5
    };
  }
  function touchPointers() {
    return Object.values(hand.pointers).filter(function(p){return p.type === 'touch' && !p.cancelled;});
  }
  function finishStickerDrag() {
    if (!hand.stickerDrag) return;
    if (hand.stickerDrag.moved) { markHandChanged(); }
    hand.stickerDrag = null;
    renderStickerLayer();
  }
  /* 손바닥 방지 강화: S펜이 화면 가까이(호버) 있거나 닿아 있는 동안에는
     손가락/손바닥 touch를 무시한다. 손바닥이 먼저 닿아 획이 시작됐더라도
     펜이 나타나면 그 touch 획·스티커 이동을 취소해 낙서를 지운다.
     펜이 멀어지면 잠시 뒤 손가락 필기가 다시 가능해진다. */
  function penNear() { return hand.penActive || Date.now() < hand.penNearUntil; }
  function cancelTouchInput() {
    if (hand.drawing && hand.drawingPointer && hand.drawingPointer.type === 'touch') {
      if (hand.pointers[hand.drawingPointer.id]) {
        hand.pointers[hand.drawingPointer.id].cancelled = true;
      }
      if (hand.drawing._snapshot && hand.undo.length) {
        var snap = hand.undo.pop();
        if (hand.drawing.tool === 'eraser') {
          // 손바닥 지우개로 지워진 획까지 되돌린다
          handPage().strokes = JSON.parse(snap).strokes;
          markHandChanged();
        }
      }
      hand.drawing = null;
      hand.drawingPointer = null;
      drawHand();
    }
    if (hand.stickerDrag && hand.stickerDrag.pointerType === 'touch') {
      var drag = hand.stickerDrag;
      var st = handPage().stickers.find(function(x){return x.id === drag.id;});
      if (st) { st.x = drag.origX; st.y = drag.origY; }
      if (drag.moved && hand.undo.length) hand.undo.pop();
      if (hand.pointers[drag.pointerId]) hand.pointers[drag.pointerId].cancelled = true;
      hand.stickerDrag = null;
      renderStickerLayer();
    }
  }
  function notePenNear() {
    hand.penNearUntil = Date.now() + 1200;
    cancelTouchInput();
  }
  var handViewEl = document.getElementById('handView');
  if (handViewEl) {
    handViewEl.addEventListener('pointermove', function(e) {
      if (e.pointerType === 'pen' && !e.buttons) notePenNear(); // S펜 호버
    });
    handViewEl.addEventListener('pointerover', function(e) {
      if (e.pointerType === 'pen') notePenNear();
    });
  }
  /* 포인터 처리는 캔버스 영역 전체(wrap)에서 한곳으로 받는다.
     스티커 위를 누르면 펜 도구가 선택돼 있어도 그리기보다 스티커 이동이 먼저다. */
  wrap.addEventListener('pointerdown', function(e) {
    if (e.target.closest && e.target.closest('#stickerSheet')) return;
    e.preventDefault();
    try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
    if (e.pointerType === 'pen') { hand.penActive = true; notePenNear(); }
    if (e.pointerType === 'touch' && penNear()) return; // 손바닥/손가락 무시
    hand.pointers[e.pointerId] = {x: e.clientX, y: e.clientY, type: e.pointerType};
    if (touchPointers().length >= 2 && e.pointerType === 'touch') {
      // 두 손가락: 화면 이동/확대. 진행 중이던 그리기·스티커 이동은 여기서 마무리
      hand.drawing = null;
      hand.drawingPointer = null;
      finishStickerDrag();
      var pts = touchPointers();
      hand.pinch = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        cx: (pts[0].x + pts[1].x) / 2, cy: (pts[0].y + pts[1].y) / 2,
        scale: hand.scale, ox: hand.ox, oy: hand.oy
      };
      return;
    }
    if (hand.stickerDrag) return; // 이미 다른 포인터가 스티커를 끌고 있음
    var pt = toLogical(e);
    var hit = stickerHitTest(pt, handTransform());
    if (hit) {
      var stickers = handPage().stickers;
      var idx = stickers.indexOf(hit);
      if (idx >= 0 && idx < stickers.length - 1) {
        stickers.splice(idx, 1); stickers.push(hit); // 잡은 스티커를 맨 앞으로
      }
      hand.selectedSticker = hit.id;
      hand.stickerDrag = {
        id: hit.id, pointerId: e.pointerId, pointerType: e.pointerType,
        startX: e.clientX, startY: e.clientY,
        origX: hit.x, origY: hit.y, moved: false
      };
      updateHandPageInfo();
      renderStickerLayer();
      return;
    }
    hand.selectedSticker = null; updateHandPageInfo(); renderStickerLayer();
    if (hand.tool === 'eraser') {
      handSnapshot();
      eraseAt(pt);
      hand.drawing = {tool: 'eraser', points: [pt], _snapshot: true};
      hand.drawingPointer = {id: e.pointerId, type: e.pointerType};
      return;
    }
    handSnapshot();
    stampPageTime(handPage());
    hand.drawing = {tool: hand.tool, color: hand.color, width: hand.width, points: [pt], _snapshot: true};
    hand.drawingPointer = {id: e.pointerId, type: e.pointerType};
    drawHand();
  });
  wrap.addEventListener('pointermove', function(e) {
    if (!hand.pointers[e.pointerId]) return;
    if (hand.pointers[e.pointerId].cancelled) return;
    hand.pointers[e.pointerId].x = e.clientX;
    hand.pointers[e.pointerId].y = e.clientY;
    if (e.pointerType === 'touch' && penNear()) return;
    if (hand.pinch && e.pointerType === 'touch') {
      var pts = touchPointers();
      if (pts.length >= 2) {
        var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var cx = (pts[0].x + pts[1].x) / 2, cy = (pts[0].y + pts[1].y) / 2;
        hand.scale = Math.min(4, Math.max(0.6, hand.pinch.scale * dist / hand.pinch.dist));
        hand.ox = hand.pinch.ox + (cx - hand.pinch.cx);
        hand.oy = hand.pinch.oy + (cy - hand.pinch.cy);
        drawHand(); renderStickerLayer();
      }
      return;
    }
    if (hand.stickerDrag && hand.stickerDrag.pointerId === e.pointerId) {
      var drag = hand.stickerDrag;
      var st = handPage().stickers.find(function(x){return x.id === drag.id;});
      if (!st) { hand.stickerDrag = null; return; }
      var tr = handTransform();
      if (!drag.moved &&
          Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 3) {
        handSnapshot(); // 이동 시작 시점에 한 번만 되돌리기 지점 저장
        drag.moved = true;
          }
      if (drag.moved) {
        st.x = Math.min(HAND_W, Math.max(0, drag.origX + (e.clientX - drag.startX) / tr.scale));
        st.y = Math.min(HAND_H, Math.max(0, drag.origY + (e.clientY - drag.startY) / tr.scale));
        var el = wrap.querySelector('[data-sticker-id="' + st.id + '"]');
        if (el) positionStickerEl(el, st, tr); // 다시 그리지 않고 요소만 이동
      }
      return;
    }
    if (!hand.drawing) return;
    var pt = toLogical(e);
    if (hand.drawing.tool === 'eraser') { eraseAt(pt); return; }
    hand.drawing.points.push(pt);
    drawHand();
  });
  function endPointer(e) {
    delete hand.pointers[e.pointerId];
    if (e.pointerType === 'pen') {
      hand.penActive = false;
      hand.penNearUntil = Date.now() + 700; // 펜을 든 직후 손바닥 잔여 접촉 무시
    }
    if (Object.keys(hand.pointers).length < 2) hand.pinch = null;
    if (hand.stickerDrag && hand.stickerDrag.pointerId === e.pointerId) {
      finishStickerDrag(); // 손을 떼면 위치 저장
    }
    if (hand.drawing && hand.drawing.tool !== 'eraser') {
      handPage().strokes.push(hand.drawing);
      markHandChanged();
    }
    hand.drawing = null;
    hand.drawingPointer = null;
    drawHand();
  }
  wrap.addEventListener('pointerup', endPointer);
  wrap.addEventListener('pointercancel', endPointer);
  drawHand();
}
function eraseAt(pt) {
  var before = handPage().strokes.length;
  handPage().strokes = handPage().strokes.filter(function(s) {
    return !s.points.some(function(p){
      return Math.hypot(p.x - pt.x, p.y - pt.y) < 26;
    });
  });
  if (handPage().strokes.length !== before) { markHandChanged(); drawHand(); }
}

/* ---------- navigation / init ---------- */
function render() {
  stopPlayerUi();
  if (view.name === 'home') renderHome();
  else if (view.name === 'folder') renderFolder();
  else if (view.name === 'record') renderRecord();
  else if (view.name === 'detail') renderDetail();
  else if (view.name === 'settings') renderSettings();
  window.scrollTo(0, 0);
}
window.__back = function() {
  if (document.getElementById('modalBg')) { closeModal(); return; }
  if (hand) { closeHandwriting(); return; }
  if (view.name === 'detail' || view.name === 'settings' || view.name === 'folder') {
    if (rec.active) { toast('녹음을 먼저 종료해 주세요.'); return; }
    view = {name: 'home'}; render(); return;
  }
  if (view.name === 'record') {
    if (rec.active) { toast('녹음을 먼저 종료해 주세요.'); return; }
    view = {name: 'home'}; render(); return;
  }
  if (window.Android) Android.exitApp();
};
window.__launchAction = function(action) { handleLaunchAction(action); };
function handleLaunchAction(action) {
  if (!action) return;
  if (action === 'record') {
    /* 위젯 빠른 녹음: 폴더가 정해지지 않았으므로 선택 팝업을 먼저 띄우고,
       폴더를 고른 뒤 권한이 있으면 녹음을 자동 시작한다. */
    openRecord(null, true);
  } else if (action === 'recent' || action === 'review') {
    var recent = state.lectures.slice().sort(function(a, b){return b.date - a.date;})[0];
    if (recent) {
      view = {name: 'detail', lectureId: recent.id, tab: 'summary'};
      render();
    } else { view = {name: 'home'}; render(); }
  } else if (action === 'folders') {
    view = {name: 'home'}; render();
  }
}
injectFontFaces();
applyAppearance();
render();
save();
claudeLaunchDone = true;
maybeClaudeSyncOnLaunch();
if (stateLoadFailed) {
  toast('기록을 읽지 못했어요. 원본은 지우지 않고 보관했으니, 앱을 다시 열어 보세요.');
} else if (stateRestoredFromFile) {
  toast('보관해 둔 기록 파일에서 폴더와 강의를 되살렸어요.');
}
setTimeout(function() { checkOrphanAudio(false); }, 1200);
refreshAsrStatus();
if (refreshAsrState() && asr.running) {
  var runningLec = lectureById(asr.running.lectureId);
  toast('음성 변환이 ' + (asr.running.paused ? '일시정지 중' : '진행 중') + '입니다' +
    (runningLec ? ': ' + runningLec.title : '') +
    '. 스크립트 탭에서 이어서 볼 수 있어요.');
}
if (window.Android && Android.getLaunchAction) {
  handleLaunchAction(Android.getLaunchAction());
}
window.addEventListener('resize', function() {
  if (hand) { drawHand(); renderStickerLayer(); }
});
document.addEventListener('visibilitychange', function() {
  if (document.hidden && hand && hand.dirty) flushHandSave(true);
  if (document.hidden) flushStateFile();
});
window.addEventListener('pagehide', function() {
  if (hand && hand.dirty) flushHandSave(true);
  flushStateFile();
});
})();
