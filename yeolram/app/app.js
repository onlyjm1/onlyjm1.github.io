/* 열람회장 아이폰 웹 v1.1 — OPEN · SIGN · SEND
   카톡으로 받은 문서, 열고 쓰고 서명해서 바로 보내기.
   모든 문서 처리는 기기 안에서 하고 서버로 보내지 않는다. */
(function () {
  'use strict';
  var VERSION = '웹 v1.1';
  var P = window.YeolramParsers;
  var esc = P.esc;
  var app = document.getElementById('app');
  var modalRoot = document.getElementById('modalRoot');

  /* ---------- 설정 저장 ---------- */
  function lsGet(k, d) {
    try { var v = localStorage.getItem('yr.' + k); return v == null ? d : JSON.parse(v); }
    catch (e) { return d; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem('yr.' + k, JSON.stringify(v)); } catch (e) {}
  }
  var settings = {
    theme: lsGet('theme', 'A'),
    fontScale: lsGet('fontScale', 1),
    penOnly: lsGet('penOnly', false),
    driveAuto: lsGet('driveAuto', true),
    rrnMode: lsGet('rrnMode', 'mask')
  };
  function applyTheme() {
    document.body.dataset.theme = settings.theme;
    var colors = { A: '#16263f', B: '#f3ead6', C: '#173f35' };
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', colors[settings.theme] || colors.A);
  }
  applyTheme();

  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }
  function fmtSize(n) {
    if (!n && n !== 0) return '';
    if (n < 1024) return n + 'B';
    if (n < 1024 * 1024) return Math.round(n / 1024) + 'KB';
    return (n / 1024 / 1024).toFixed(1) + 'MB';
  }
  function fmtDate(ts) {
    var d = new Date(ts), now = new Date();
    var sameDay = d.toDateString() === now.toDateString();
    if (sameDay) return '오늘 ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function baseName(name) { return String(name).replace(/\.[^.]+$/, ''); }

  /* ---------- 최근 문서·즐겨찾기 (IndexedDB) ---------- */
  var DB = null;
  function db() {
    if (DB) return Promise.resolve(DB);
    return new Promise(function (resolve, reject) {
      var req = indexedDB.open('yeolram', 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore('docs', { keyPath: 'id' });
      };
      req.onsuccess = function () { DB = req.result; resolve(DB); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idb(mode, fn) {
    return db().then(function (d) {
      return new Promise(function (resolve, reject) {
        var tx = d.transaction('docs', mode);
        var store = tx.objectStore('docs');
        var out = fn(store);
        tx.oncomplete = function () { resolve(out && out._v); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }
  function listDocs() {
    return db().then(function (d) {
      return new Promise(function (resolve) {
        var req = d.transaction('docs').objectStore('docs').getAll();
        req.onsuccess = function () {
          var arr = req.result || [];
          arr.sort(function (a, b) { return b.openedAt - a.openedAt; });
          resolve(arr);
        };
        req.onerror = function () { resolve([]); };
      });
    }).catch(function () { return []; });
  }
  var MAX_KEEP = 30, MAX_TOTAL = 180 * 1024 * 1024;
  function saveDoc(name, blob, fav) {
    var id = name + '|' + blob.size;
    return listDocs().then(function (docs) {
      var old = docs.filter(function (d) { return d.id === id; })[0];
      var rec = {
        id: id, name: name, size: blob.size, blob: blob,
        openedAt: Date.now(), fav: fav != null ? fav : !!(old && old.fav)
      };
      return idb('readwrite', function (s) { s.put(rec); }).then(function () {
        /* 오래된 것부터 정리 (즐겨찾기는 남긴다) */
        var all = docs.filter(function (d) { return d.id !== id; });
        all.unshift(rec);
        var total = 0, drop = [];
        all.forEach(function (d, i) {
          total += d.size || 0;
          if ((i >= MAX_KEEP || total > MAX_TOTAL) && !d.fav) drop.push(d.id);
        });
        if (drop.length) return idb('readwrite', function (s) {
          drop.forEach(function (x) { s.delete(x); });
        });
      }).then(function () { return rec; });
    }).catch(function () { return null; });
  }
  function setFav(id, fav) {
    return listDocs().then(function (docs) {
      var d = docs.filter(function (x) { return x.id === id; })[0];
      if (!d) return;
      d.fav = fav;
      return idb('readwrite', function (s) { s.put(d); });
    });
  }
  function deleteDoc(id) {
    return idb('readwrite', function (s) { s.delete(id); });
  }

  /* ---------- 모달 ---------- */
  function openModal(html) {
    modalRoot.innerHTML = '<div class="modalBack"><div class="modal">' + html + '</div></div>';
    var back = modalRoot.firstChild;
    back.addEventListener('click', function (e) {
      if (e.target === back) closeModal();
    });
    return back.querySelector('.modal');
  }
  function closeModal() { modalRoot.innerHTML = ''; }
  function confirmModal(title, body, okLabel, cancelLabel) {
    return new Promise(function (resolve) {
      var m = openModal('<h2>' + esc(title) + '</h2><p>' + body + '</p>' +
        '<button class="btn primary" id="mOk">' + esc(okLabel || '확인') + '</button>' +
        '<button class="btn plain" id="mCancel">' + esc(cancelLabel || '취소') + '</button>');
      m.querySelector('#mOk').onclick = function () { closeModal(); resolve(true); };
      m.querySelector('#mCancel').onclick = function () { closeModal(); resolve(false); };
    });
  }
  function menuModal(title, items) {
    var m = openModal('<h2>' + esc(title) + '</h2>' + items.map(function (it, i) {
      return '<button class="menuItem" data-i="' + i + '">' + esc(it.label) + '</button>';
    }).join('') + '<button class="btn plain" id="mClose">닫기</button>');
    m.querySelectorAll('.menuItem').forEach(function (b) {
      b.onclick = function () { closeModal(); items[+b.dataset.i].fn(); };
    });
    m.querySelector('#mClose').onclick = closeModal;
  }

  /* ---------- 파일 고르기 ---------- */
  var ACCEPT = '.pdf,.hwp,.hwpx,.docx,.xlsx,.pptx,.doc,.xls,.ppt,.epub,.zip,.txt,.md,.csv,.xml,.log,.jpg,.jpeg,.png,.gif,.webp,.bmp,.heic,.heif';
  var pickCb = null;
  var fileInput = document.getElementById('fileInput');
  var fileInputMulti = document.getElementById('fileInputMulti');
  var cameraInput = document.getElementById('cameraInput');
  fileInput.accept = ACCEPT;
  fileInputMulti.accept = ACCEPT;
  function pickFile(cb, accept) {
    pickCb = cb;
    fileInput.accept = accept || ACCEPT;
    fileInput.value = '';
    fileInput.click();
  }
  function pickFiles(cb, accept) {
    pickCb = cb;
    fileInputMulti.accept = accept || ACCEPT;
    fileInputMulti.value = '';
    fileInputMulti.click();
  }
  fileInput.addEventListener('change', function () {
    if (fileInput.files[0] && pickCb) pickCb(fileInput.files[0]);
    pickCb = null;
  });
  fileInputMulti.addEventListener('change', function () {
    if (fileInputMulti.files.length && pickCb)
      pickCb(Array.prototype.slice.call(fileInputMulti.files));
    pickCb = null;
  });
  cameraInput.addEventListener('change', function () {
    if (cameraInput.files.length && pickCb)
      pickCb(Array.prototype.slice.call(cameraInput.files));
    pickCb = null;
  });

  /* ---------- 공유·저장 ---------- */
  function shareOrDownload(blob, name) {
    var file = null;
    try { file = new File([blob], name, { type: blob.type || 'application/pdf' }); } catch (e) {}
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      return navigator.share({ files: [file], title: name }).then(function () {
        return 'shared';
      }).catch(function (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
        return download(blob, name);
      });
    }
    return Promise.resolve(download(blob, name));
  }
  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
    return 'downloaded';
  }
  function afterSave(blob, name, sub) {
    saveDoc(name, blob);
    if (window.YeolramDrive.ready() && settings.driveAuto &&
        window.YeolramDrive.wasConnected()) {
      window.YeolramDrive.upload(blob, name, sub).then(function () {
        toast('구글드라이브 「열람회장문서창고」에도 보관했어요');
      }).catch(function () { /* 조용히 넘어간다 */ });
    }
  }

  /* ---------- 화면 틀 ---------- */
  var state = { tab: 'home', filter: 'recent', query: '' };
  function bottomBar() {
    var tabs = [
      ['home', '📂', '문서함'], ['tools', '🧰', '도구'],
      ['vault', '🗄️', '보관함'], ['settings', '⚙️', '설정']
    ];
    return '<div class="bottomBar">' + tabs.map(function (t) {
      return '<button data-tab="' + t[0] + '" class="' +
        (state.tab === t[0] ? 'on' : '') + '"><span class="bi">' + t[1] +
        '</span><span class="bl">' + t[2] + '</span></button>';
    }).join('') + '</div>';
  }
  function bindBottom() {
    app.querySelectorAll('.bottomBar button').forEach(function (b) {
      b.onclick = function () { state.tab = b.dataset.tab; render(); };
    });
  }
  function render() {
    if (state.tab === 'home') renderHome();
    else if (state.tab === 'tools') renderTools();
    else if (state.tab === 'vault') renderVault();
    else renderSettings();
  }

  function badgeHtml(name) {
    var ext = P.extOf(name), kind = P.kindOf(ext);
    var cls = ext === 'pdf' ? 'pdf' : (ext === 'hwp' || ext === 'hwpx') ? 'hwp'
      : (ext === 'xlsx' || ext === 'xls' || ext === 'csv') ? 'xls'
      : (ext === 'pptx' || ext === 'ppt') ? 'ppt'
      : kind === '사진' ? 'img' : '';
    var label = ext ? ext.toUpperCase().slice(0, 5) : kind;
    return '<div class="badge ' + cls + '">' + esc(label) + '</div>';
  }
  function docRowHtml(d) {
    return '<div class="docRow" data-id="' + esc(d.id) + '">' + badgeHtml(d.name) +
      '<div class="docMeta"><div class="docName">' + esc(d.name) + '</div>' +
      '<div class="docSub">' + P.kindOf(P.extOf(d.name)) + ' · ' + fmtSize(d.size) +
      ' · ' + fmtDate(d.openedAt) + '</div></div>' +
      '<button class="iconBtn ' + (d.fav ? '' : 'dim') + '" data-fav="' + esc(d.id) +
      '" aria-label="즐겨찾기">' + (d.fav ? '★' : '☆') + '</button>' +
      '<button class="iconBtn dim" data-menu="' + esc(d.id) + '" aria-label="메뉴">⋮</button></div>';
  }
  function bindDocRows(docs) {
    app.querySelectorAll('.docRow').forEach(function (row) {
      row.addEventListener('click', function (e) {
        if (e.target.closest('button')) return;
        var d = docs.filter(function (x) { return x.id === row.dataset.id; })[0];
        if (d) openBlob(d.blob, d.name);
      });
    });
    app.querySelectorAll('[data-fav]').forEach(function (b) {
      b.onclick = function () {
        var d = docs.filter(function (x) { return x.id === b.dataset.fav; })[0];
        if (d) setFav(d.id, !d.fav).then(render);
      };
    });
    app.querySelectorAll('[data-menu]').forEach(function (b) {
      b.onclick = function () {
        var d = docs.filter(function (x) { return x.id === b.dataset.menu; })[0];
        if (!d) return;
        menuModal(d.name, [
          { label: '열기', fn: function () { openBlob(d.blob, d.name); } },
          { label: '공유·저장하기', fn: function () { shareOrDownload(d.blob, d.name); } },
          { label: d.fav ? '즐겨찾기 빼기' : '즐겨찾기에 넣기',
            fn: function () { setFav(d.id, !d.fav).then(render); } },
          { label: '구글드라이브에 보관', fn: function () { driveUploadDoc(d); } },
          { label: '목록에서 지우기', fn: function () {
              confirmModal('목록에서 지울까요?',
                '열람회장 목록에서만 지웁니다. 카톡이나 파일 앱에 있는 원본은 그대로입니다.',
                '지우기').then(function (ok) {
                  if (ok) deleteDoc(d.id).then(render);
                });
            } }
        ]);
      };
    });
  }
  function driveUploadDoc(d) {
    if (!window.YeolramDrive.ready()) {
      toast('구글드라이브 연결을 사용할 수 없어요 (설정 설명 참고)');
      return;
    }
    toast('구글드라이브에 보관하는 중…');
    window.YeolramDrive.upload(d.blob, d.name, '원본').then(function () {
      toast('「열람회장문서창고」에 보관했어요');
    }).catch(function (e) { toast(e.message || '보관에 실패했어요'); });
  }

  /* ---------- 홈 ---------- */
  function renderHome() {
    var filters = [
      ['recent', '최근 문서'], ['pdf', 'PDF'], ['hwp', '한글'],
      ['office', '오피스'], ['fav', '즐겨찾기']
    ];
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<div class="eyebrow">OPEN · SIGN · SEND<span class="right">오프라인 · 광고 없음</span></div>' +
      '<h1 class="title">열람회장</h1>' +
      '<div class="subtitle">열고, 쓰고, 서명해서 바로 보냅니다</div>' +
      '<div class="searchbar"><input id="q" type="search" placeholder="문서 이름 검색" value="' +
      esc(state.query) + '"></div>' +
      '<div class="chips">' + filters.map(function (f) {
        return '<button class="chip ' + (state.filter === f[0] ? 'on' : '') +
          '" data-f="' + f[0] + '">' + f[1] + '</button>';
      }).join('') + '</div>' +
      '<div class="quickGrid">' +
      '<div class="quick" id="qOpen"><div class="qi">📄</div><div class="ql">파일 열기</div></div>' +
      '<div class="quick" id="qScan"><div class="qi">📷</div><div class="ql">문서 스캔</div></div>' +
      '<div class="quick" id="qBundle"><div class="qi">🗂️</div><div class="ql">PDF 묶기</div></div>' +
      '<div class="quick" id="qFind"><div class="qi">🔎</div><div class="ql">문서 찾기</div></div>' +
      '</div>' +
      '<div class="secTitle" id="listTitle">최근 열어본 문서</div>' +
      '<div id="docList"><div class="empty"><span class="spin"></span></div></div>' +
      '<div class="footer">카톡으로 받은 문서, 열고 쓰고 서명해서 바로 보내기<br>' +
      '제작자: 전람회장 / onlyjm1@gmail.com · ' + VERSION + '</div>' +
      '</div></div>' + bottomBar();
    bindBottom();
    app.querySelector('#q').addEventListener('input', function (e) {
      state.query = e.target.value;
      fillHomeList();
    });
    app.querySelectorAll('[data-f]').forEach(function (b) {
      b.onclick = function () { state.filter = b.dataset.f; renderHome(); };
    });
    app.querySelector('#qOpen').onclick = function () {
      pickFile(function (f) { openFile(f); });
    };
    app.querySelector('#qScan').onclick = startScan;
    app.querySelector('#qBundle').onclick = function () { renderBundle(); };
    app.querySelector('#qFind').onclick = renderFind;
    fillHomeList();
    maybeOnboard();
  }
  function fillHomeList() {
    listDocs().then(function (docs) {
      var list = docs.filter(function (d) {
        var ext = P.extOf(d.name);
        if (state.query && d.name.toLowerCase().indexOf(state.query.toLowerCase()) < 0)
          return false;
        switch (state.filter) {
          case 'pdf': return ext === 'pdf';
          case 'hwp': return ext === 'hwp' || ext === 'hwpx';
          case 'office': return ['docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt'].indexOf(ext) >= 0;
          case 'fav': return d.fav;
          default: return true;
        }
      });
      var title = { recent: '최근 열어본 문서', pdf: 'PDF 문서', hwp: '한글 문서',
        office: '오피스 문서', fav: '즐겨찾기' }[state.filter];
      var tEl = app.querySelector('#listTitle');
      if (tEl) tEl.textContent = title;
      var el = app.querySelector('#docList');
      if (!el) return;
      if (!list.length) {
        el.innerHTML = '<div class="empty">' +
          (state.filter === 'fav'
            ? '아직 즐겨찾기가 없어요.<br>문서 옆 별표(☆)를 누르면 여기에 모입니다.'
            : state.query ? '찾는 문서가 없어요.'
            : '아직 열어본 문서가 없어요.<br>위 <b>파일 열기</b>를 눌러 카톡에서 저장한 문서를 골라 보세요.') +
          '</div>';
        return;
      }
      el.innerHTML = list.map(docRowHtml).join('');
      bindDocRows(docs);
    });
  }
  function maybeOnboard() {
    if (lsGet('onboarded', false)) return;
    lsSet('onboarded', true);
    var m = openModal('<h2>열람회장 아이폰 웹</h2>' +
      '<p><b>카톡으로 받은 문서, 열고 쓰고 서명해서 바로 보내기</b></p>' +
      '<p>PDF·한글(HWP/HWPX)·오피스·사진 등 거의 모든 문서를 여기서 엽니다. ' +
      '계약서에 손글씨·서명·체크를 넣고 새 PDF로 저장해 카톡으로 바로 보낼 수 있어요.</p>' +
      '<p>사파리 아래 <b>공유 버튼 → 홈 화면에 추가</b>를 하면 앱처럼 쓸 수 있습니다.</p>' +
      '<button class="btn primary" id="mOk">시작하기</button>');
    m.querySelector('#mOk').onclick = closeModal;
  }

  /* ---------- 문서 찾기 ---------- */
  function renderFind() {
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<button class="chip" id="backBtn">‹ 앱으로 돌아가기</button>' +
      '<h1 class="title" style="font-size:28px">문서 찾기</h1>' +
      '<div class="subtitle">최근 열어본 문서를 바로 열거나, 폰에서 새로 고릅니다</div>' +
      '<button class="btn primary" id="pickBtn">📂 폰에서 문서 고르기</button>' +
      '<div class="card"><p>카톡에서 받은 문서는 카톡 대화방에서 파일을 눌러 ' +
      '<b>파일에 저장</b>한 뒤, 여기서 고르면 됩니다. 고르는 화면에서 문서를 못 찾으면 ' +
      '취소를 눌러 이 화면으로 돌아오세요.</p></div>' +
      '<div class="secTitle">최근 열어본 문서</div><div id="docList"></div>' +
      '</div></div>' + bottomBar();
    bindBottom();
    app.querySelector('#backBtn').onclick = render;
    app.querySelector('#pickBtn').onclick = function () {
      pickFile(function (f) { openFile(f); });
    };
    listDocs().then(function (docs) {
      var el = app.querySelector('#docList');
      el.innerHTML = docs.length ? docs.slice(0, 15).map(docRowHtml).join('')
        : '<div class="empty">아직 열어본 문서가 없어요.</div>';
      bindDocRows(docs);
    });
  }

  /* ---------- 도구 ---------- */
  function toolRow(icon, title, desc, id) {
    return '<div class="toolRow" id="' + id + '"><div class="ti">' + icon +
      '</div><div><div class="tt">' + title + '</div><div class="td">' + desc +
      '</div></div></div>';
  }
  function renderTools() {
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<div class="eyebrow">OPEN · SIGN · SEND</div>' +
      '<h1 class="title">도구</h1>' +
      '<div class="subtitle">받은 문서를 그 자리에서 끝내는 도구들</div>' +
      '<div class="secTitle">계약서·신청서</div>' +
      toolRow('✍️', '계약서 작성', 'PDF를 열어 손글씨·서명·체크·주민번호 가림까지', 'tContract') +
      toolRow('🖋️', '서명 관리', '내 서명을 미리 그려 두고 꺼내 찍기', 'tSign') +
      '<div class="secTitle">만들기</div>' +
      toolRow('🗂️', 'PDF 묶기', '사진·문서·PDF를 골라 하나의 PDF로', 'tBundle') +
      toolRow('📷', '문서 스캔', '카메라로 찍어 또렷한 PDF로', 'tScan') +
      toolRow('🖼️', '사진 PDF로 만들기', '사진 여러 장을 PDF 한 파일로', 'tPhoto') +
      '<div class="secTitle">열기·확인</div>' +
      toolRow('📦', 'ZIP 압축 파일 열기', '압축 안 문서를 골라 바로 열기', 'tZip') +
      toolRow('🧾', '전자세금계산서 열기', 'XML 파일을 항목별로 정리해 보기', 'tTax') +
      toolRow('🔎', '문서 찾기', '최근 문서와 폰에서 고르기', 'tFind') +
      '<div class="secTitle">보관</div>' +
      toolRow('⭐', '즐겨찾기', '별표 문서 모아 보기', 'tFav') +
      toolRow('☁️', '구글드라이브 보관', '「열람회장문서창고」 폴더에 자동 보관', 'tDrive') +
      '</div></div>' + bottomBar();
    bindBottom();
    app.querySelector('#tContract').onclick = function () {
      pickFile(function (f) { openFile(f, { contract: true }); }, '.pdf,application/pdf');
    };
    app.querySelector('#tSign').onclick = function () { signManager(); };
    app.querySelector('#tBundle').onclick = function () { renderBundle(); };
    app.querySelector('#tScan').onclick = startScan;
    app.querySelector('#tPhoto').onclick = function () {
      pickFiles(function (files) { renderBundle(files); }, 'image/*');
    };
    app.querySelector('#tZip').onclick = function () {
      pickFile(function (f) { openFile(f); }, '.zip');
    };
    app.querySelector('#tTax').onclick = function () {
      pickFile(function (f) { openFile(f); }, '.xml');
    };
    app.querySelector('#tFind').onclick = renderFind;
    app.querySelector('#tFav').onclick = function () {
      state.tab = 'home'; state.filter = 'fav'; render();
    };
    app.querySelector('#tDrive').onclick = function () {
      state.tab = 'vault'; render();
    };
  }

  /* ---------- 보관함 ---------- */
  function renderVault() {
    var driveReady = window.YeolramDrive.ready();
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<div class="eyebrow">OPEN · SIGN · SEND</div>' +
      '<h1 class="title">보관함</h1>' +
      '<div class="subtitle">즐겨찾기와 구글드라이브 보관</div>' +
      '<div class="card"><h3>☁️ 구글드라이브 보관</h3>' +
      (driveReady
        ? '<p><b>구글 계정 연결하기</b>를 누르고 본인 구글 계정을 골라 허용하면 연결됩니다. ' +
          '처음 연결하면 본인 드라이브에 <b>「열람회장문서창고」</b> 폴더가 생기고, ' +
          '저장한 문서가 그 폴더에 보관됩니다.</p>' +
          '<p>이 앱은 <b>자기가 만든 파일과 폴더만</b> 볼 수 있어요. ' +
          '드라이브에 있는 다른 파일은 볼 수 없습니다.</p>' +
          '<div class="switchRow"><div class="grow"><b>저장할 때 자동 보관</b>' +
          '<p>켜 두면 작성·묶기·스캔한 문서를 저장할 때 드라이브에도 함께 보관합니다.</p></div>' +
          '<div class="switch ' + (settings.driveAuto ? 'on' : '') + '" id="driveAutoSw"></div></div>' +
          '<button class="btn primary" id="driveConnect">구글 계정 연결하기</button>' +
          '<button class="btn plain" id="driveList">드라이브 보관 목록 보기</button>' +
          '<button class="btn plain" id="driveDisconnect">구글 계정 연결 해제</button>'
        : '<p>지금은 구글드라이브 연결을 사용할 수 없어요. ' +
          '작성한 PDF를 <b>공유 버튼</b>으로 파일 앱이나 카톡에 저장해 두시면 됩니다.</p>') +
      '</div>' +
      '<div class="secTitle">⭐ 즐겨찾기</div><div id="favList"></div>' +
      '<div class="card"><h3>이 기기에 보관되는 문서</h3>' +
      '<p>최근 열어본 문서는 이 브라우저 안에만 보관됩니다(최대 ' + MAX_KEEP + '개). ' +
      '사파리 기록을 지우면 함께 사라질 수 있으니, 중요한 문서는 공유 버튼으로 ' +
      '파일 앱에 따로 저장해 두세요.</p></div>' +
      '</div></div>' + bottomBar();
    bindBottom();
    listDocs().then(function (docs) {
      var favs = docs.filter(function (d) { return d.fav; });
      var el = app.querySelector('#favList');
      el.innerHTML = favs.length ? favs.map(docRowHtml).join('')
        : '<div class="empty">아직 즐겨찾기가 없어요.<br>문서 옆 별표(☆)를 누르면 여기에 모입니다.</div>';
      bindDocRows(docs);
    });
    if (driveReady) {
      window.YeolramDrive.preload();
      app.querySelector('#driveAutoSw').onclick = function () {
        settings.driveAuto = !settings.driveAuto;
        lsSet('driveAuto', settings.driveAuto);
        renderVault();
      };
      app.querySelector('#driveConnect').onclick = function () {
        toast('구글 계정 연결 창을 여는 중…');
        window.YeolramDrive.connect().then(function () {
          toast('구글 계정이 연결됐어요. 「열람회장문서창고」 폴더를 준비했습니다');
        }).catch(function (e) { toast(e.message || '연결에 실패했어요'); });
      };
      app.querySelector('#driveList').onclick = function () {
        toast('목록을 불러오는 중…');
        window.YeolramDrive.list().then(function (files) {
          if (!files.length) { toast('아직 보관된 문서가 없어요'); return; }
          var m = openModal('<h2>드라이브 보관 목록</h2>' + files.map(function (f, i) {
            return '<button class="menuItem" data-i="' + i + '">📄 ' + esc(f.name) + '</button>';
          }).join('') + '<button class="btn plain" id="mClose">닫기</button>');
          m.querySelector('#mClose').onclick = closeModal;
          m.querySelectorAll('.menuItem').forEach(function (b) {
            b.onclick = function () {
              var f = files[+b.dataset.i];
              closeModal();
              toast('내려받는 중…');
              window.YeolramDrive.download(f.id).then(function (buf) {
                openBlob(new Blob([buf]), f.name);
              }).catch(function (e) { toast(e.message || '내려받기 실패'); });
            };
          });
        }).catch(function (e) { toast(e.message || '목록을 불러오지 못했어요'); });
      };
      app.querySelector('#driveDisconnect').onclick = function () {
        window.YeolramDrive.disconnect();
        toast('구글 계정 연결을 해제했어요. 드라이브에 보관된 문서는 그대로입니다');
      };
    }
  }

  /* ---------- 설정 ---------- */
  function renderSettings() {
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<div class="eyebrow">OPEN · SIGN · SEND</div>' +
      '<h1 class="title">설정</h1>' +
      '<div class="subtitle">테마, 글자 크기, 기능 설명</div>' +
      '<div class="card"><h3>화면 테마</h3><div class="themePick">' +
      '<div class="themeCard tcA ' + (settings.theme === 'A' ? 'on' : '') + '" data-t="A">A<br>딥네이비 서재</div>' +
      '<div class="themeCard tcB ' + (settings.theme === 'B' ? 'on' : '') + '" data-t="B">B<br>아이보리 종이</div>' +
      '<div class="themeCard tcC ' + (settings.theme === 'C' ? 'on' : '') + '" data-t="C">C<br>딥그린 서고</div>' +
      '</div></div>' +
      '<div class="card"><h3>문서 글자 크기</h3>' +
      '<input type="range" id="fontRange" min="0.85" max="1.5" step="0.05" value="' +
      settings.fontScale + '">' +
      '<p>오피스·한글 폴백·전자책 등 글자로 보이는 문서에 적용됩니다.</p></div>' +
      '<div class="card"><h3>쓰기</h3>' +
      '<div class="switchRow"><div class="grow"><b>애플펜슬로만 쓰기</b>' +
      '<p>켜면 손가락은 이동·확대만 하고, 쓰기는 애플펜슬로만 됩니다.</p></div>' +
      '<div class="switch ' + (settings.penOnly ? 'on' : '') + '" id="penSw"></div></div></div>' +
      '<div class="card"><h3>구글드라이브 보관</h3>' +
      (window.YeolramDrive.ready()
        ? '<p>아래 버튼을 누르고 본인 구글 계정을 골라 허용하면 연결됩니다. ' +
          '저장한 문서는 본인 드라이브 <b>「열람회장문서창고」</b> 폴더에 보관되고, ' +
          '이 앱은 자기가 만든 파일과 폴더만 볼 수 있어요. ' +
          '자동 보관 켜기·끄기와 보관 목록은 보관함 탭에서 볼 수 있습니다.</p>' +
          '<button class="btn primary" id="driveConnectSet">구글 계정 연결하기</button>' +
          '<button class="btn plain" id="driveDisconnectSet">구글 계정 연결 해제</button>'
        : '<p>지금은 구글드라이브 연결을 사용할 수 없어요.</p>') +
      '</div>' +
      '<button class="btn plain" id="helpBtn">📖 기능 설명 보기</button>' +
      '<button class="btn plain" id="homeAddBtn">📱 홈 화면에 추가하는 법</button>' +
      '<div class="card"><h3>앱 정보</h3>' +
      '<p><b>열람회장</b> — OPEN · SIGN · SEND<br>열고, 쓰고, 서명해서 바로 보냅니다<br>' +
      '카톡으로 받은 문서, 열고 쓰고 서명해서 바로 보내기</p>' +
      '<p>제작자: 전람회장 / onlyjm1@gmail.com<br>https://exhibition.kr · ' + VERSION + '</p>' +
      '<p>문서는 이 기기 안에서만 처리되고 서버로 보내지 않습니다. 광고도 없습니다.</p></div>' +
      '</div></div>' + bottomBar();
    bindBottom();
    app.querySelectorAll('.themeCard').forEach(function (c) {
      c.onclick = function () {
        settings.theme = c.dataset.t;
        lsSet('theme', settings.theme);
        applyTheme();
        renderSettings();
      };
    });
    app.querySelector('#fontRange').addEventListener('input', function (e) {
      settings.fontScale = parseFloat(e.target.value);
      lsSet('fontScale', settings.fontScale);
    });
    app.querySelector('#penSw').onclick = function () {
      settings.penOnly = !settings.penOnly;
      lsSet('penOnly', settings.penOnly);
      renderSettings();
    };
    if (window.YeolramDrive.ready()) {
      window.YeolramDrive.preload();
      app.querySelector('#driveConnectSet').onclick = function () {
        toast('구글 계정 연결 창을 여는 중…');
        window.YeolramDrive.connect().then(function () {
          toast('구글 계정이 연결됐어요. 「열람회장문서창고」 폴더를 준비했습니다');
        }).catch(function (e) { toast(e.message || '연결에 실패했어요'); });
      };
      app.querySelector('#driveDisconnectSet').onclick = function () {
        window.YeolramDrive.disconnect();
        toast('구글 계정 연결을 해제했어요. 드라이브에 보관된 문서는 그대로입니다');
      };
    }
    app.querySelector('#helpBtn').onclick = renderHelp;
    app.querySelector('#homeAddBtn').onclick = function () {
      var m = openModal('<h2>홈 화면에 추가하기</h2>' +
        '<p>사파리 아래쪽 <b>공유 버튼</b>(네모에 화살표)을 누르고, 목록에서 ' +
        '<b>홈 화면에 추가</b>를 고르세요.</p>' +
        '<p>홈 화면에 열람회장 아이콘이 생기고, 앱처럼 전체화면으로 열립니다. ' +
        '한 번 열어 둔 뒤에는 인터넷이 없어도 대부분 동작합니다.</p>' +
        '<button class="btn primary" id="mOk">알겠어요</button>');
      m.querySelector('#mOk').onclick = closeModal;
    };
  }

  function renderHelp() {
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<button class="chip" id="backBtn">‹ 설정으로 돌아가기</button>' +
      '<h1 class="title" style="font-size:28px">기능 설명</h1>' +
      '<div class="helpText">' +
      '<p><b>열람회장</b>은 보기만 하는 뷰어가 아니라, 받은 문서를 열고 쓰고 서명해서 ' +
      '저장·전송까지 끝내는 문서앱입니다. 카톡으로 받은 문서, 열고 쓰고 서명해서 바로 보내기 — ' +
      '그게 이 앱의 일입니다.</p>' +

      '<h3>문서 열기</h3>' +
      '<p>PDF, 한글(HWP/HWPX), 워드·엑셀·파워포인트(DOCX/XLSX/PPTX), 전자책(EPUB), ' +
      '압축 파일(ZIP), 사진, 전자세금계산서(XML)까지 거의 모든 문서를 엽니다. ' +
      '한글 파일은 원본 모양 그대로 보여 주고, 오피스는 글·표·그림 중심으로 보여 줍니다. ' +
      '문서는 이 기기 안에서만 처리되고 서버로 보내지 않습니다.</p>' +
      '<p class="dim">옛날 형식(DOC/XLS/PPT)과 비밀번호가 걸린 문서는 아직 열 수 없어요.</p>' +

      '<h3>계약서 작성</h3>' +
      '<p>도구 탭 <b>계약서 작성</b>에서 PDF를 고르면 전체화면으로 열립니다. ' +
      '처음에는 <b>이동·확대</b> 상태라 손가락으로 끌고 오므려도 낙서가 그려지지 않습니다. ' +
      '손글씨, 형광펜, 자판 글자, 서명, 날짜, 체크, 가리기를 골라 쓰세요. ' +
      '자판 글자는 끌어서 옮기고, 눌러서 고치거나 지울 수 있습니다.</p>' +
      '<p><b>되돌리기</b>와 <b>지우개</b>는 도구 아래 줄에 항상 같은 자리에 있습니다. ' +
      '잘못 그었으면 되돌리기를 누르거나, 지우개로 문질러 지우세요.</p>' +
      '<p>다 쓰면 <b>작성 완료본 저장</b>을 누르세요. 원본은 그대로 두고, 쓴 내용이 들어간 ' +
      '새 PDF가 만들어집니다. 공유 화면이 뜨면 카톡으로 바로 보낼 수 있고, ' +
      '파일 앱에 저장할 수도 있습니다.</p>' +

      '<h3>주민번호 넣기</h3>' +
      '<p>계약서 작성에서 <b>주민번호</b>를 누르면 번호를 입력하고, 표시 방식을 직접 고를 수 있습니다. ' +
      '전부 표시, 뒷자리 가림, 뒷자리 첫 숫자만 — 세 가지 모습을 큰 카드로 미리 보여 줍니다.</p>' +
      '<p><b>입력한 주민번호 자체는 저장하지 않습니다.</b> 고른 표시 방식만 기억하고, ' +
      '창을 닫으면 입력한 번호는 지워집니다.</p>' +

      '<h3>개인정보 가리기</h3>' +
      '<p>가리기 도구로 가릴 곳을 끌어서 덮으면, 저장할 때 그 부분의 실제 내용이 ' +
      '파일에서 제거됩니다. 검은 박스만 덮는 게 아니라서, 받은 사람이 복사해도 내용이 나오지 않아요. ' +
      '대신 가린 쪽은 글자 검색이 되지 않습니다.</p>' +

      '<h3>PDF 묶기·문서 스캔</h3>' +
      '<p>사진·PDF·문서를 여러 개 골라 순서대로 하나의 PDF로 묶습니다. ' +
      '순서는 위·아래 버튼으로 바꾸고, 쪽번호를 넣을 수도 있습니다.</p>' +
      '<p>문서 스캔은 카메라로 찍은 사진을 또렷하게 다듬어 PDF로 만듭니다. ' +
      '안드로이드 앱처럼 모서리를 자동으로 잡아 주지는 않으니, 문서가 화면에 꽉 차게 찍어 주세요.</p>' +

      '<h3>최근 문서·즐겨찾기</h3>' +
      '<p>열어본 문서는 최근 문서에 남고, 별표를 누르면 즐겨찾기에 모입니다. ' +
      '이 기록은 이 브라우저 안에만 보관됩니다. 사파리 기록을 지우면 함께 사라질 수 있으니, ' +
      '중요한 문서는 공유 버튼으로 파일 앱에 따로 저장해 두세요.</p>' +

      '<h3>아이폰 웹이라 안 되는 것 (안드로이드 앱과의 차이)</h3>' +
      '<p>이 페이지는 앱스토어 앱이 아니라 <b>사파리에서 여는 웹 버전</b>입니다. ' +
      '그래서 안드로이드 앱에는 있지만 여기서는 안 되는 것이 몇 가지 있어요. 솔직하게 적어 둡니다.</p>' +
      '<p><b>· 카톡 파일 자동 연결이 안 됩니다.</b> 안드로이드에서는 카톡에서 문서를 누르면 ' +
      '열람회장이 바로 열리지만, 아이폰 웹은 그럴 수 없습니다. 대신 카톡에서 파일을 눌러 ' +
      '<b>파일에 저장</b>한 뒤, 열람회장에서 <b>파일 열기</b>로 골라 주세요. ' +
      '작성한 PDF를 보낼 때는 저장할 때 뜨는 공유 화면에서 카톡을 고르면 됩니다.</p>' +
      '<p><b>· 위젯이 없습니다.</b> 대신 사파리 공유 버튼 → <b>홈 화면에 추가</b>를 하면 ' +
      '홈 화면 아이콘으로 앱처럼 열 수 있습니다.</p>' +
      '<p><b>· 잠금 문서함(지문 잠금)이 없습니다.</b> 중요한 문서는 파일 앱에 저장해 두고, ' +
      '아이폰 자체 잠금을 이용해 주세요.</p>' +
      '<p><b>· PC 연결이 없습니다.</b> 컴퓨터와 문서를 주고받을 때는 카톡이나 메일로 보내거나, ' +
      '구글드라이브에 보관해 두면 드라이브를 거쳐 컴퓨터에서 받을 수도 있습니다.</p>' +
      '<p><b>· 저장 폴더가 다릅니다.</b> 안드로이드처럼 다운로드 폴더에 자동으로 쌓이지 않고, ' +
      '저장할 때마다 공유 화면에서 보낼 곳(카톡·파일 앱 등)을 직접 고릅니다.</p>' +

      '<h3>구글드라이브 보관</h3>' +
      (window.YeolramDrive.ready()
        ? '<p><b>설정</b>이나 <b>보관함</b> 탭에서 <b>구글 계정 연결하기</b>를 누르고, ' +
          '본인 구글 계정을 골라 허용하면 연결됩니다. 처음 연결하면 본인 드라이브에 ' +
          '<b>「열람회장문서창고」</b> 폴더가 생깁니다.</p>' +
          '<p>연결한 뒤에는 작성·묶기·스캔한 문서를 저장할 때 그 폴더에도 함께 보관됩니다 ' +
          '(보관함 탭에서 자동 보관을 끌 수 있어요). 문서 목록에서 <b>구글드라이브에 보관</b>을 ' +
          '눌러 한 개씩 보관할 수도 있고, 보관함 탭 <b>드라이브 보관 목록 보기</b>에서 ' +
          '보관된 문서를 다시 열어 볼 수 있습니다.</p>' +
          '<p>이 앱은 <b>자기가 만든 파일과 폴더만</b> 볼 수 있고, 드라이브에 있는 다른 파일은 ' +
          '볼 수 없습니다. 연결은 설정이나 보관함 탭에서 언제든 해제할 수 있으며, ' +
          '해제해도 드라이브에 보관된 문서는 지워지지 않습니다.</p>'
        : '<p>지금은 구글드라이브 연결을 사용할 수 없어요. 작성한 PDF를 공유 버튼으로 ' +
          '파일 앱이나 카톡에 저장해 두시면 됩니다.</p>') +

      '<h3>안전하게 쓰는 법</h3>' +
      '<p>문서는 이 기기 안에서만 처리됩니다. 구글드라이브 보관을 켠 경우에만 ' +
      '본인 드라이브로 올라갑니다. 주민번호는 저장하지 않고, 가리기는 실제 내용을 제거해 저장합니다.</p>' +
      '<div class="footer">제작자: 전람회장 / onlyjm1@gmail.com · ' + VERSION + '</div>' +
      '</div></div></div>' + bottomBar();
    bindBottom();
    app.querySelector('#backBtn').onclick = function () {
      state.tab = 'settings'; render();
    };
  }

  /* ---------- 서명 ---------- */
  function getSignatures() { return lsGet('signatures', [null, null]); }
  function setSignature(slot, strokes) {
    var sigs = getSignatures();
    sigs[slot] = strokes;
    lsSet('signatures', sigs);
  }
  function drawStrokes(ctx, strokes, w, h, color) {
    ctx.strokeStyle = color || '#1d3355';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    (strokes || []).forEach(function (st) {
      if (!st.pts || st.pts.length < 2) return;
      ctx.lineWidth = Math.max(1.5, (st.w || 0.006) * w);
      ctx.beginPath();
      st.pts.forEach(function (p, i) {
        if (i === 0) ctx.moveTo(p[0] * w, p[1] * h);
        else ctx.lineTo(p[0] * w, p[1] * h);
      });
      ctx.stroke();
    });
  }
  /* 서명 그리기 패드. done(strokes|null) */
  function signPad(slot, done) {
    var labels = ['정식 서명', '간단 사인'];
    var m = openModal('<h2>' + labels[slot] + ' 그리기</h2>' +
      '<p>아래 칸에 손가락이나 애플펜슬로 서명해 주세요.</p>' +
      '<canvas class="signPad" id="pad"></canvas>' +
      '<button class="btn plain" id="padClear">지우고 다시</button>' +
      '<button class="btn primary" id="padSave">이 서명 저장하기</button>' +
      '<button class="btn plain" id="padCancel">취소</button>');
    var canvas = m.querySelector('#pad');
    var strokes = [], cur = null;
    function size() {
      var r = canvas.getBoundingClientRect();
      canvas.width = r.width * 2; canvas.height = r.height * 2;
      redraw();
    }
    function redraw() {
      var ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawStrokes(ctx, strokes, canvas.width, canvas.height);
    }
    function pos(e) {
      var r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    }
    canvas.addEventListener('pointerdown', function (e) {
      if (settings.penOnly && e.pointerType === 'touch') return;
      canvas.setPointerCapture(e.pointerId);
      cur = { w: 0.008, pts: [pos(e)] };
      strokes.push(cur);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!cur) return;
      cur.pts.push(pos(e));
      redraw();
    });
    canvas.addEventListener('pointerup', function () { cur = null; });
    canvas.addEventListener('pointercancel', function () { cur = null; });
    setTimeout(size, 30);
    m.querySelector('#padClear').onclick = function () { strokes = []; redraw(); };
    m.querySelector('#padSave').onclick = function () {
      if (!strokes.length) { toast('먼저 서명을 그려 주세요'); return; }
      setSignature(slot, strokes);
      closeModal();
      toast(labels[slot] + '을 저장했어요');
      if (done) done(strokes);
    };
    m.querySelector('#padCancel').onclick = function () {
      closeModal();
      if (done) done(null);
    };
  }
  function signManager() {
    var sigs = getSignatures();
    var labels = ['정식 서명', '간단 사인'];
    var m = openModal('<h2>서명 관리</h2>' +
      '<p>서명을 한 번 그려 두면 계약서 작성 때 꺼내 찍기만 하면 됩니다.</p>' +
      labels.map(function (lab, i) {
        return '<div class="card"><h3>' + lab + '</h3>' +
          (sigs[i]
            ? '<canvas class="signPad" data-sig="' + i + '" style="height:110px"></canvas>'
            : '<p>아직 저장된 서명이 없어요.</p>') +
          '<button class="btn ' + (sigs[i] ? 'plain' : 'primary') + '" data-draw="' + i + '">' +
          (sigs[i] ? '다시 그리기' : '서명 그리기') + '</button>' +
          (sigs[i] ? '<button class="btn plain" data-del="' + i + '">지우기</button>' : '') +
          '</div>';
      }).join('') +
      '<button class="btn plain" id="mClose">닫기</button>');
    m.querySelectorAll('canvas[data-sig]').forEach(function (c) {
      var r = c.getBoundingClientRect();
      c.width = (r.width || 320) * 2; c.height = 220;
      drawStrokes(c.getContext('2d'), sigs[+c.dataset.sig], c.width, c.height);
    });
    m.querySelectorAll('[data-draw]').forEach(function (b) {
      b.onclick = function () {
        signPad(+b.dataset.draw, function () { signManager(); });
      };
    });
    m.querySelectorAll('[data-del]').forEach(function (b) {
      b.onclick = function () {
        setSignature(+b.dataset.del, null);
        signManager();
      };
    });
    m.querySelector('#mClose').onclick = closeModal;
  }

  /* ---------- 스캔 ---------- */
  function startScan() {
    var m = openModal('<h2>문서 스캔</h2>' +
      '<p>카메라로 문서를 찍으면 또렷하게 다듬어 PDF로 만듭니다. ' +
      '문서가 화면에 꽉 차고 반듯하게 보이도록 찍어 주세요.</p>' +
      '<p>여러 쪽이면 한 장씩 찍어 모아 둔 뒤 한 번에 PDF로 묶을 수 있습니다.</p>' +
      '<button class="btn primary" id="scanCam">📷 카메라로 찍기</button>' +
      '<button class="btn plain" id="scanPick">사진첩에서 고르기</button>' +
      '<button class="btn plain" id="mClose">취소</button>');
    m.querySelector('#mClose').onclick = closeModal;
    m.querySelector('#scanCam').onclick = function () {
      closeModal();
      pickCb = function (files) { renderBundle(files, { scan: true }); };
      cameraInput.value = '';
      cameraInput.click();
    };
    m.querySelector('#scanPick').onclick = function () {
      closeModal();
      pickFiles(function (files) { renderBundle(files, { scan: true }); }, 'image/*');
    };
  }
  /* 스캔 보정: 밝은 배경은 희게, 글자는 진하게 */
  function enhanceImage(img) {
    var maxSide = 2200;
    var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    var w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, w, h);
    var data = ctx.getImageData(0, 0, w, h), px = data.data;
    for (var i = 0; i < px.length; i += 4) {
      var g = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      var v = Math.max(0, Math.min(255, (g - 40) * 1.45));
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(data, 0, 0);
    return c;
  }

  /* ---------- PDF 묶기 ---------- */
  var bundle = { items: [], pageNum: false, fitA4: true, scan: false, enhance: true };
  function renderBundle(files, opts) {
    opts = opts || {};
    if (files) {
      bundle.items = files.map(function (f) { return { file: f, name: f.name }; });
      bundle.scan = !!opts.scan;
    }
    app.innerHTML = '<div class="screen"><div class="wrap">' +
      '<button class="chip" id="backBtn">‹ 돌아가기</button>' +
      '<h1 class="title" style="font-size:28px">' +
      (bundle.scan ? '문서 스캔' : 'PDF 묶기') + '</h1>' +
      '<div class="subtitle">사진·문서·PDF를 골라 순서대로 하나의 PDF로 만듭니다</div>' +
      '<div id="bundleList"></div>' +
      '<button class="btn plain" id="addBtn">＋ 파일 더 고르기</button>' +
      (bundle.scan
        ? '<button class="btn plain" id="addCam">📷 한 장 더 찍기</button>' +
          '<div class="switchRow"><div class="grow"><b>또렷하게 다듬기</b>' +
          '<p>배경은 희게, 글자는 진하게 만듭니다.</p></div>' +
          '<div class="switch ' + (bundle.enhance ? 'on' : '') + '" id="enhSw"></div></div>'
        : '') +
      '<div class="card"><h3>만들기 방식</h3>' +
      '<div class="switchRow"><div class="grow"><b>A4 크기에 맞추기</b></div>' +
      '<div class="switch ' + (bundle.fitA4 ? 'on' : '') + '" id="fitSw"></div></div>' +
      '<div class="switchRow"><div class="grow"><b>쪽번호 넣기</b></div>' +
      '<div class="switch ' + (bundle.pageNum ? 'on' : '') + '" id="numSw"></div></div></div>' +
      '<button class="btn primary" id="makeBtn">PDF 1개로 만들기</button>' +
      '<div class="footer">한글(HWP) 파일은 묶기에서 모양이 달라질 수 있어요. ' +
      '한글 파일은 열어서 보는 쪽이 정확합니다.</div>' +
      '</div></div>' + bottomBar();
    bindBottom();
    app.querySelector('#backBtn').onclick = render;
    function fillList() {
      var el = app.querySelector('#bundleList');
      if (!bundle.items.length) {
        el.innerHTML = '<div class="empty">아직 고른 파일이 없어요.<br>아래에서 파일을 골라 주세요.</div>';
        return;
      }
      el.innerHTML = bundle.items.map(function (it, i) {
        return '<div class="bundleRow">' + badgeHtml(it.name) +
          '<div class="docMeta"><div class="docName">' + esc(it.name) + '</div>' +
          '<div class="docSub">' + (i + 1) + '번째 · ' + fmtSize(it.file.size) + '</div></div>' +
          '<div class="ord"><button data-up="' + i + '" aria-label="위로">▲</button>' +
          '<button data-down="' + i + '" aria-label="아래로">▼</button></div>' +
          '<button class="iconBtn dim" data-del="' + i + '" aria-label="빼기">✕</button></div>';
      }).join('');
      el.querySelectorAll('[data-up]').forEach(function (b) {
        b.onclick = function () {
          var i = +b.dataset.up;
          if (i > 0) { var t = bundle.items[i - 1]; bundle.items[i - 1] = bundle.items[i]; bundle.items[i] = t; fillList(); }
        };
      });
      el.querySelectorAll('[data-down]').forEach(function (b) {
        b.onclick = function () {
          var i = +b.dataset.down;
          if (i < bundle.items.length - 1) { var t = bundle.items[i + 1]; bundle.items[i + 1] = bundle.items[i]; bundle.items[i] = t; fillList(); }
        };
      });
      el.querySelectorAll('[data-del]').forEach(function (b) {
        b.onclick = function () { bundle.items.splice(+b.dataset.del, 1); fillList(); };
      });
    }
    fillList();
    app.querySelector('#addBtn').onclick = function () {
      pickFiles(function (fs) {
        fs.forEach(function (f) { bundle.items.push({ file: f, name: f.name }); });
        fillList();
      });
    };
    var camBtn = app.querySelector('#addCam');
    if (camBtn) camBtn.onclick = function () {
      pickCb = function (fs) {
        fs.forEach(function (f) { bundle.items.push({ file: f, name: f.name }); });
        fillList();
      };
      cameraInput.value = '';
      cameraInput.click();
    };
    var enhSw = app.querySelector('#enhSw');
    if (enhSw) enhSw.onclick = function () {
      bundle.enhance = !bundle.enhance; renderBundle();
    };
    app.querySelector('#fitSw').onclick = function () {
      bundle.fitA4 = !bundle.fitA4; renderBundle();
    };
    app.querySelector('#numSw').onclick = function () {
      bundle.pageNum = !bundle.pageNum; renderBundle();
    };
    app.querySelector('#makeBtn').onclick = function () {
      if (!bundle.items.length) { toast('먼저 파일을 골라 주세요'); return; }
      makeBundlePdf();
    };
  }
  function loadImage(blob) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(blob);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('사진을 열지 못했어요 (HEIC 사진일 수 있어요)'));
      };
      img.src = url;
    });
  }
  function canvasToJpeg(canvas, q) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (b) { resolve(b); }, 'image/jpeg', q || 0.88);
    });
  }
  var A4 = { w: 595.28, h: 841.89 };
  function addCanvasPage(pdfDoc, canvas, fitA4) {
    return canvasToJpeg(canvas).then(function (blob) {
      return blob.arrayBuffer();
    }).then(function (buf) {
      return pdfDoc.embedJpg(buf);
    }).then(function (img) {
      var pw, ph, dw, dh;
      if (fitA4) {
        pw = A4.w; ph = A4.h;
        var s = Math.min(pw / img.width, ph / img.height);
        dw = img.width * s; dh = img.height * s;
      } else {
        var s2 = Math.min(1, A4.w / img.width);
        pw = img.width * s2; ph = img.height * s2;
        dw = pw; dh = ph;
      }
      var page = pdfDoc.addPage([pw, ph]);
      page.drawImage(img, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      return page;
    });
  }
  /* 글 문서를 A4 쪽 그림으로 (오피스·TXT 등 묶기 변환) */
  function textToCanvases(title, text) {
    var W = 1240, H = 1754, M = 110, LH = 52;
    var measure = document.createElement('canvas').getContext('2d');
    measure.font = '34px -apple-system, "Apple SD Gothic Neo", sans-serif';
    var lines = [];
    if (title) lines.push({ t: title, bold: true });
    String(text || '').split('\n').forEach(function (raw) {
      var line = raw.replace(/\t/g, '   ');
      if (!line.trim()) { lines.push({ t: '' }); return; }
      var cur = '';
      for (var i = 0; i < line.length; i++) {
        if (measure.measureText(cur + line[i]).width > W - M * 2 && cur) {
          lines.push({ t: cur }); cur = line[i];
        } else cur += line[i];
      }
      lines.push({ t: cur });
    });
    var perPage = Math.floor((H - M * 2) / LH);
    var canvases = [];
    for (var s = 0; s < lines.length; s += perPage) {
      var c = document.createElement('canvas');
      c.width = W; c.height = H;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#222'; ctx.textBaseline = 'top';
      lines.slice(s, s + perPage).forEach(function (ln, i) {
        ctx.font = (ln.bold ? 'bold 42px' : '34px') +
          ' -apple-system, "Apple SD Gothic Neo", sans-serif';
        ctx.fillText(ln.t, M, M + i * LH);
      });
      canvases.push(c);
    }
    if (!canvases.length) {
      var c2 = document.createElement('canvas');
      c2.width = W; c2.height = H;
      var x2 = c2.getContext('2d');
      x2.fillStyle = '#fff'; x2.fillRect(0, 0, W, H);
      canvases.push(c2);
    }
    return canvases;
  }
  function makeBundlePdf() {
    var btn = app.querySelector('#makeBtn');
    btn.disabled = true;
    btn.innerHTML = '<span class="spin"></span> 만드는 중…';
    var PDFDocument = window.PDFLib.PDFDocument;
    PDFDocument.create().then(function (out) {
      var chain = Promise.resolve();
      bundle.items.forEach(function (it) {
        chain = chain.then(function () { return appendToPdf(out, it); });
      });
      return chain.then(function () {
        if (bundle.pageNum) {
          return out.embedFont(window.PDFLib.StandardFonts.Helvetica).then(function (font) {
            var pages = out.getPages();
            pages.forEach(function (page, i) {
              var label = (i + 1) + ' / ' + pages.length;
              var w = font.widthOfTextAtSize(label, 11);
              page.drawText(label, {
                x: (page.getWidth() - w) / 2, y: 24, size: 11, font: font,
                color: window.PDFLib.rgb(0.35, 0.35, 0.35)
              });
            });
          });
        }
      }).then(function () { return out.save(); });
    }).then(function (bytes) {
      var name = (bundle.scan ? '스캔_' : '묶은문서_') +
        new Date().toISOString().slice(0, 10) + '.pdf';
      var blob = new Blob([bytes], { type: 'application/pdf' });
      afterSave(blob, name, bundle.scan ? '스캔' : '묶은PDF');
      return shareOrDownload(blob, name);
    }).then(function (how) {
      toast(how === 'cancelled' ? '최근 문서에 보관해 뒀어요' : 'PDF를 만들었어요');
      renderBundle();
    }).catch(function (e) {
      toast(e.message || 'PDF를 만들지 못했어요');
      renderBundle();
    });
  }
  function appendToPdf(out, it) {
    var ext = P.extOf(it.name);
    return it.file.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      if (ext === 'pdf') {
        return window.PDFLib.PDFDocument.load(buf, { ignoreEncryption: true })
          .then(function (src) {
            return out.copyPages(src, src.getPageIndices());
          }).then(function (pages) {
            pages.forEach(function (p) { out.addPage(p); });
          });
      }
      if (P.kindOf(ext) === '사진') {
        return loadImage(it.file).then(function (img) {
          var canvas;
          if (bundle.scan && bundle.enhance) {
            canvas = enhanceImage(img);
          } else {
            var maxSide = 2200;
            var s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
            canvas = document.createElement('canvas');
            canvas.width = Math.round(img.naturalWidth * s);
            canvas.height = Math.round(img.naturalHeight * s);
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          }
          return addCanvasPage(out, canvas, bundle.fitA4);
        });
      }
      if (ext === 'hwp') {
        return hwpToCanvases(u8).then(function (canvases) {
          var chain = Promise.resolve();
          canvases.forEach(function (c) {
            chain = chain.then(function () { return addCanvasPage(out, c, bundle.fitA4); });
          });
          return chain;
        }).catch(function () {
          var cs = textToCanvases(it.name, '(한글 파일을 그림으로 바꾸지 못해 안내 쪽으로 대신합니다)');
          return addCanvasPage(out, cs[0], true);
        });
      }
      if (P.HTML_EXTS.indexOf(ext) >= 0) {
        return P.render(u8, ext).then(function (r) {
          var canvases = textToCanvases(baseName(it.name), r.text);
          var chain = Promise.resolve();
          canvases.forEach(function (c) {
            chain = chain.then(function () { return addCanvasPage(out, c, true); });
          });
          return chain;
        });
      }
      var cs2 = textToCanvases(it.name, '(이 형식은 PDF로 바꿀 수 없어 안내 쪽으로 대신합니다)');
      return addCanvasPage(out, cs2[0], true);
    });
  }

  /* ---------- 문서 열기 ---------- */
  function openFile(file, opts) {
    saveDoc(file.name, file);
    openBlob(file, file.name, opts);
  }
  function openBlob(blob, name, opts) {
    opts = opts || {};
    var ext = P.extOf(name);
    if (ext === 'pdf') return openPdf(blob, name, opts);
    if (ext === 'hwp' || ext === 'hwpx') return openHwp(blob, name);
    if (ext === 'zip') return openZip(blob, name);
    if (P.kindOf(ext) === '사진') return openImage(blob, name);
    if (['doc', 'xls', 'ppt'].indexOf(ext) >= 0) {
      var m = openModal('<h2>옛날 형식이에요</h2>' +
        '<p>' + esc(name) + ' 은(는) 옛날 오피스 형식(' + ext.toUpperCase() + ')이라 ' +
        '아직 열 수 없어요. 보낸 분께 새 형식(' + ext + 'x)이나 PDF로 다시 받아 주세요.</p>' +
        '<button class="btn primary" id="mOk">알겠어요</button>');
      m.querySelector('#mOk').onclick = closeModal;
      return;
    }
    if (P.HTML_EXTS.indexOf(ext) >= 0) return openHtml(blob, name, ext);
    var m2 = openModal('<h2>열 수 없는 형식이에요</h2>' +
      '<p>' + esc(name) + ' 형식은 아직 지원하지 않습니다.</p>' +
      '<button class="btn primary" id="mOk">알겠어요</button>');
    m2.querySelector('#mOk').onclick = closeModal;
  }
  function viewerHeader(name, extraBtns) {
    return '<div class="header"><button class="back" id="vBack">‹ 돌아가기</button>' +
      '<div class="hTitle">' + esc(name) + '</div>' + (extraBtns || '') + '</div>';
  }
  function bindBack(fn) {
    app.querySelector('#vBack').onclick = fn || render;
  }

  function openHtml(blob, name, ext) {
    app.innerHTML = viewerHeader(name,
      '<button class="hBtn" id="vSearch" aria-label="본문 검색">🔎</button>' +
      '<button class="hBtn" id="vShare" aria-label="공유">⇪</button>') +
      '<div class="viewerBody" id="vBody"><div class="empty" style="color:#fff">' +
      '<span class="spin"></span> 여는 중…</div></div>';
    bindBack();
    app.querySelector('#vShare').onclick = function () { shareOrDownload(blob, name); };
    blob.arrayBuffer().then(function (buf) {
      return P.render(new Uint8Array(buf), ext);
    }).then(function (r) {
      var fs = Math.round(18.5 * settings.fontScale);
      var body = app.querySelector('#vBody');
      if (!body) return;
      body.innerHTML = '<div class="htmlDoc" style="font-size:' + fs + 'px">' +
        r.html + '</div>';
      app.querySelector('#vSearch').onclick = function () {
        searchInHtml(body, r.text);
      };
    });
  }
  function searchInHtml(body, text) {
    var m = openModal('<h2>본문 검색</h2>' +
      '<input type="text" id="sq" placeholder="찾을 글자">' +
      '<button class="btn primary" id="sGo">찾기</button>' +
      '<button class="btn plain" id="mClose">닫기</button>');
    m.querySelector('#mClose').onclick = closeModal;
    m.querySelector('#sGo').onclick = function () {
      var q = m.querySelector('#sq').value.trim();
      if (!q) return;
      closeModal();
      var count = text ? text.split(q).length - 1 : 0;
      if (!count) { toast('「' + q + '」를 찾지 못했어요'); return; }
      toast('「' + q + '」 ' + count + '곳에서 찾았어요');
      var doc = body.querySelector('.htmlDoc');
      if (!doc) return;
      doc.querySelectorAll('mark').forEach(function (mk) {
        mk.replaceWith(document.createTextNode(mk.textContent));
      });
      var walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT);
      var nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);
      var first = null;
      nodes.forEach(function (node) {
        var idx = node.nodeValue.indexOf(q);
        if (idx < 0) return;
        var after = node.splitText(idx);
        after.splitText(q.length);
        var mark = document.createElement('mark');
        mark.textContent = after.nodeValue;
        after.replaceWith(mark);
        if (!first) first = mark;
      });
      if (first) first.scrollIntoView({ block: 'center' });
    };
  }

  function openImage(blob, name) {
    var url = URL.createObjectURL(blob);
    app.innerHTML = viewerHeader(name,
      '<button class="hBtn" id="vShare" aria-label="공유">⇪</button>') +
      '<div class="viewerBody"><div class="imgView"><img src="' + url + '" alt=""></div></div>' +
      '<div class="saveBar"><button class="saveBtn" id="vToPdf">PDF로 만들어 보내기</button></div>';
    bindBack();
    app.querySelector('#vShare').onclick = function () { shareOrDownload(blob, name); };
    app.querySelector('#vToPdf').onclick = function () {
      bundle.items = [{ file: blob, name: name }];
      bundle.scan = false;
      renderBundle();
    };
  }

  function openZip(blob, name) {
    app.innerHTML = viewerHeader(name) +
      '<div class="screen"><div class="wrap"><div id="zipList">' +
      '<div class="empty"><span class="spin"></span> 압축을 여는 중…</div></div></div></div>';
    bindBack();
    blob.arrayBuffer().then(function (buf) {
      return P.unzip(new Uint8Array(buf));
    }).then(function (files) {
      var names = Object.keys(files).sort();
      var el = app.querySelector('#zipList');
      if (!el) return;
      if (!names.length) {
        el.innerHTML = '<div class="empty">압축 안에 파일이 없어요.</div>';
        return;
      }
      el.innerHTML = '<div class="secTitle">압축 안 파일 ' + names.length + '개</div>' +
        names.map(function (n, i) {
          var openable = P.SUPPORTED.indexOf(P.extOf(n)) >= 0;
          return '<div class="docRow" data-i="' + i + '">' + badgeHtml(n) +
            '<div class="docMeta"><div class="docName">' + esc(n.split('/').pop()) + '</div>' +
            '<div class="docSub">' + esc(n) + ' · ' + fmtSize(files[n].length) +
            (openable ? '' : ' · 열 수 없는 형식') + '</div></div></div>';
        }).join('');
      el.querySelectorAll('.docRow').forEach(function (row) {
        row.onclick = function () {
          var n = names[+row.dataset.i];
          var inner = new Blob([files[n]]);
          saveDoc(n.split('/').pop(), inner);
          openBlob(inner, n.split('/').pop());
        };
      });
    }).catch(function () {
      var el = app.querySelector('#zipList');
      if (el) el.innerHTML = '<div class="empty">압축 파일을 열지 못했어요. 비밀번호가 걸려 있을 수 있습니다.</div>';
    });
  }

  /* ---------- 한글 (rhwp WASM) ---------- */
  var rhwpMod = null;
  function loadRhwp() {
    if (rhwpMod) return Promise.resolve(rhwpMod);
    return import('./rhwp/rhwp.js').then(function (mod) {
      globalThis.measureTextWidth = globalThis.measureTextWidth || function (font, text) {
        var c = loadRhwp._c || (loadRhwp._c = document.createElement('canvas').getContext('2d'));
        c.font = font;
        return c.measureText(text).width;
      };
      return mod.default({ module_or_path: './rhwp/rhwp_bg.wasm' }).then(function () {
        rhwpMod = mod;
        return mod;
      });
    });
  }
  function hwpToCanvases(u8) {
    return loadRhwp().then(function (mod) {
      var doc = new mod.HwpDocument(u8);
      var count = doc.pageCount();
      var jobs = [];
      for (var i = 0; i < count; i++) {
        (function (pageIdx) {
          jobs.push(new Promise(function (resolve, reject) {
            var svg = doc.renderPageSvg(pageIdx);
            var img = new Image();
            var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
            img.onload = function () {
              var scale = 1600 / (img.naturalWidth || 800);
              var c = document.createElement('canvas');
              c.width = 1600;
              c.height = Math.round((img.naturalHeight || 1131) * scale);
              var ctx = c.getContext('2d');
              ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
              ctx.drawImage(img, 0, 0, c.width, c.height);
              URL.revokeObjectURL(url);
              resolve(c);
            };
            img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('svg')); };
            img.src = url;
          }));
        })(i);
      }
      return Promise.all(jobs);
    });
  }
  function openHwp(blob, name) {
    app.innerHTML = viewerHeader(name,
      '<button class="hBtn" id="vSearch" aria-label="본문 검색">🔎</button>' +
      '<button class="hBtn" id="vShare" aria-label="공유">⇪</button>') +
      '<div class="viewerBody" id="vBody"><div class="empty" style="color:#fff">' +
      '<span class="spin"></span> 한글 문서를 여는 중…<br>' +
      '<span style="font-size:14px">처음 열 때는 한글 엔진(큰 파일)을 받아오느라 조금 걸릴 수 있어요.</span></div></div>' +
      '<div class="saveBar"><div class="pagePill" id="pagePill">– 쪽</div>' +
      '<button class="saveBtn" id="vToPdf">PDF로 만들어 보내기</button></div>';
    bindBack();
    app.querySelector('#vShare').onclick = function () { shareOrDownload(blob, name); };
    app.querySelector('#vToPdf').onclick = function () {
      bundle.items = [{ file: blob, name: name }];
      bundle.scan = false;
      renderBundle();
    };
    blob.arrayBuffer().then(function (buf) {
      var u8 = new Uint8Array(buf);
      return loadRhwp().then(function (mod) {
        var doc = new mod.HwpDocument(u8);
        var count = doc.pageCount();
        var body = app.querySelector('#vBody');
        if (!body) return;
        var ratio = 1.414;
        try {
          var svg0 = doc.renderPageSvg(0);
          var mm = svg0.match(/viewBox="[\d.\-]+\s+[\d.\-]+\s+([\d.]+)\s+([\d.]+)"/);
          if (mm) ratio = parseFloat(mm[2]) / parseFloat(mm[1]);
        } catch (e) {}
        var w = Math.min(body.clientWidth - 16, 900);
        var ph = Math.round(w * ratio);
        body.innerHTML = '';
        var rendered = {};
        function renderPage(i, el) {
          if (rendered[i]) return;
          try {
            el.innerHTML = doc.renderPageSvg(i);
            var svg = el.querySelector('svg');
            if (svg) { svg.style.width = '100%'; svg.style.height = 'auto'; svg.style.display = 'block'; }
            rendered[i] = el;
            Object.keys(rendered).forEach(function (k) {
              if (Math.abs(+k - i) > 3) {
                var h = rendered[k].offsetHeight;
                rendered[k].innerHTML = '<div class="pagePh" style="height:' + h + 'px">' +
                  (+k + 1) + '쪽</div>';
                delete rendered[k];
              }
            });
          } catch (e) { /* 쪽 렌더 실패는 건너뜀 */ }
        }
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            var i = parseInt(en.target.id.slice(5), 10);
            renderPage(i, en.target);
            var pill = app.querySelector('#pagePill');
            if (pill) pill.textContent = (i + 1) + ' / ' + count + '쪽';
          });
        }, { root: body, rootMargin: '600px' });
        for (var i = 0; i < count; i++) {
          var div = document.createElement('div');
          div.className = 'pageWrap';
          div.id = 'page-' + i;
          div.style.width = w + 'px';
          div.innerHTML = '<div class="pagePh" style="height:' + ph + 'px">' +
            (i + 1) + '쪽</div>';
          body.appendChild(div);
          io.observe(div);
        }
        app.querySelector('#vSearch').onclick = function () {
          var m = openModal('<h2>본문 검색</h2>' +
            '<input type="text" id="sq" placeholder="찾을 글자">' +
            '<button class="btn primary" id="sGo">찾기</button>' +
            '<button class="btn plain" id="mClose">닫기</button>');
          m.querySelector('#mClose').onclick = closeModal;
          m.querySelector('#sGo').onclick = function () {
            var q = m.querySelector('#sq').value.trim();
            if (!q) return;
            closeModal();
            for (var p = 0; p < count; p++) {
              try {
                if (doc.getPageText(p).indexOf(q) >= 0) {
                  var el = document.getElementById('page-' + p);
                  if (el) { renderPage(p, el); el.scrollIntoView(); }
                  toast('「' + q + '」를 ' + (p + 1) + '쪽에서 찾았어요');
                  return;
                }
              } catch (e) {}
            }
            toast('「' + q + '」를 찾지 못했어요');
          };
        };
      });
    }).catch(function (e) {
      /* rhwp 실패 시 HWPX는 글·표 폴백 */
      if (P.extOf(name) === 'hwpx') {
        toast('원본 모양으로 열지 못해 글·표로 보여 드립니다');
        openHtml(blob, name, 'hwpx');
      } else {
        var body = app.querySelector('#vBody');
        if (body) body.innerHTML = '<div class="empty" style="color:#fff">' +
          '한글 문서를 열지 못했습니다.<br>파일이 손상됐거나 비밀번호가 걸려 있을 수 있어요.</div>';
      }
    });
  }

  /* ---------- PDF 보기·계약서 작성 ---------- */
  if (window.pdfjsLib) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
  }
  var MARK_COLORS = ['#1d3355', '#c8402e', '#1e7d46', '#111111'];
  function emptyMarks() {
    return { strokes: [], texts: [], signs: [], checks: [], masks: [] };
  }
  function drawMarks(ctx, m, w, h) {
    if (!m) return;
    (m.masks || []).forEach(function (r) {
      ctx.fillStyle = '#111';
      ctx.fillRect(r.x * w, r.y * h, r.w * w, r.h * h);
    });
    (m.strokes || []).forEach(function (st) {
      if (!st.pts || st.pts.length < 2) return;
      ctx.save();
      ctx.globalAlpha = st.alpha == null ? 1 : st.alpha;
      ctx.strokeStyle = st.color;
      ctx.lineWidth = Math.max(1, st.w * w);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      st.pts.forEach(function (p, i) {
        if (i === 0) ctx.moveTo(p[0] * w, p[1] * h);
        else ctx.lineTo(p[0] * w, p[1] * h);
      });
      ctx.stroke();
      ctx.restore();
    });
    (m.texts || []).forEach(function (t) {
      ctx.fillStyle = t.color || '#1d3355';
      ctx.font = 'bold ' + Math.round(t.size * w) +
        'px -apple-system, "Apple SD Gothic Neo", sans-serif';
      ctx.textBaseline = 'top';
      ctx.fillText(t.text, t.x * w, t.y * h);
    });
    (m.signs || []).forEach(function (s) {
      ctx.save();
      ctx.translate(s.x * w, s.y * h);
      drawStrokes(ctx, s.strokes, s.w * w, s.w * 0.45 * w, '#1d3355');
      ctx.restore();
    });
    (m.checks || []).forEach(function (c) {
      var s = c.size * w;
      ctx.strokeStyle = '#c8402e';
      ctx.lineWidth = Math.max(2, s * 0.14);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(c.x * w - s * 0.5, c.y * h);
      ctx.lineTo(c.x * w - s * 0.12, c.y * h + s * 0.42);
      ctx.lineTo(c.x * w + s * 0.55, c.y * h - s * 0.45);
      ctx.stroke();
    });
  }

  function openPdf(blob, name, opts) {
    opts = opts || {};
    var tools = [
      ['move', '✋', '이동·확대'], ['pen', '✏️', '손글씨'], ['marker', '🖍️', '형광펜'],
      ['text', '⌨️', '자판 글자'], ['sign', '🖋️', '서명'], ['date', '📅', '날짜'],
      ['check', '✔️', '체크'], ['rrn', '🪪', '주민번호'], ['mask', '⬛', '가리기']
    ];
    app.innerHTML = viewerHeader(name,
      '<button class="hBtn" id="vMenu" aria-label="더보기">⋮</button>') +
      '<div class="toolbar"><div class="toolScroll" id="toolScroll">' +
      tools.map(function (t) {
        return '<button class="toolBtn" data-tool="' + t[0] + '">' +
          '<span class="ti2">' + t[1] + '</span>' + t[2] + '</button>';
      }).join('') + '</div>' +
      '<div class="optRow">' +
      '<button class="fixedBtn" id="undoBtn">↩ 되돌리기</button>' +
      '<button class="fixedBtn" id="eraserBtn">🧽 지우개</button>' +
      '<div class="optScroll" id="optScroll"></div></div></div>' +
      '<div class="viewerBody" id="vBody" style="touch-action:none">' +
      '<div class="empty" style="color:#fff"><span class="spin"></span> PDF를 여는 중…</div></div>' +
      '<div class="saveBar"><div class="pagePill" id="pagePill">– 쪽</div>' +
      '<button class="saveBtn" id="vSave">작성 완료본 저장</button></div>';

    var ed = {
      blob: blob, name: name, doc: null, pages: [], marks: {},
      mode: 'move', color: MARK_COLORS[0], width: 0.004, textSize: 0.032,
      zoom: 1, dirty: false, undoStack: [], rrnText: null, signSlot: 0,
      origBytes: null
    };
    function snapshot() {
      ed.undoStack.push(JSON.stringify(ed.marks));
      if (ed.undoStack.length > 40) ed.undoStack.shift();
      ed.dirty = true;
      syncUndo();
    }
    function syncUndo() {
      var b = app.querySelector('#undoBtn');
      if (b) b.disabled = !ed.undoStack.length;
    }
    function pageMarks(i) {
      if (!ed.marks[i]) ed.marks[i] = emptyMarks();
      return ed.marks[i];
    }
    function hasMarks(i) {
      var m = ed.marks[i];
      return m && (m.strokes.length || m.texts.length || m.signs.length ||
        m.checks.length || m.masks.length);
    }
    app.querySelector('#vBack').onclick = function () {
      if (!ed.dirty) { render(); return; }
      confirmModal('저장하지 않고 나갈까요?',
        '쓴 내용은 사라집니다. 저장하려면 취소하고 아래 <b>작성 완료본 저장</b>을 눌러 주세요.',
        '나가기', '계속 쓰기').then(function (ok) { if (ok) render(); });
    };
    app.querySelector('#undoBtn').onclick = function () {
      if (!ed.undoStack.length) return;
      ed.marks = JSON.parse(ed.undoStack.pop());
      ed.dirty = ed.undoStack.length > 0;
      syncUndo();
      redrawAllOverlays();
    };
    syncUndo();

    function setMode(mode) {
      if (mode === 'rrn') { rrnFlow(); return; }
      ed.mode = (ed.mode === mode && mode !== 'move') ? 'move' : mode;
      syncToolUI();
    }
    function syncToolUI() {
      app.querySelectorAll('.toolBtn').forEach(function (b) {
        b.classList.toggle('on', b.dataset.tool === ed.mode);
      });
      app.querySelector('#eraserBtn').classList.toggle('on', ed.mode === 'eraser');
      var opt = app.querySelector('#optScroll');
      var html = '';
      if (ed.mode === 'pen' || ed.mode === 'marker' || ed.mode === 'text') {
        html += MARK_COLORS.map(function (c) {
          return '<div class="colorDot ' + (ed.color === c ? 'on' : '') +
            '" data-color="' + c + '" style="background:' + c + '"></div>';
        }).join('');
      }
      if (ed.mode === 'pen' || ed.mode === 'marker') {
        html += [['얇게', 0.0025], ['보통', 0.0045], ['굵게', 0.008]].map(function (w) {
          var val = ed.mode === 'marker' ? w[1] * 4 : w[1];
          return '<button class="miniChip ' + (Math.abs(ed.width - val) < 0.0001 ? 'on' : '') +
            '" data-w="' + val + '">' + w[0] + '</button>';
        }).join('');
      }
      if (ed.mode === 'text') {
        html += [['작게', 0.024], ['보통', 0.032], ['크게', 0.045]].map(function (s) {
          return '<button class="miniChip ' + (ed.textSize === s[1] ? 'on' : '') +
            '" data-ts="' + s[1] + '">' + s[0] + '</button>';
        }).join('') +
        '<span style="color:var(--muted);font-size:14px;white-space:nowrap">빈 곳을 누르면 글자가 들어가고, 글자를 끌면 옮겨집니다</span>';
      }
      if (ed.mode === 'sign') {
        var sigs = getSignatures();
        html += ['정식 서명', '간단 사인'].map(function (lab, i) {
          return '<button class="miniChip ' + (ed.signSlot === i ? 'on' : '') +
            '" data-slot="' + i + '">' + lab + (sigs[i] ? '' : ' (없음)') + '</button>';
        }).join('') +
        '<span style="color:var(--muted);font-size:14px;white-space:nowrap">서명란을 누르면 찍힙니다</span>';
      }
      if (ed.mode === 'move') {
        html = '<span style="color:var(--muted);font-size:14px;white-space:nowrap">' +
          '끌어서 이동, 두 손가락으로 확대·축소 (낙서가 그려지지 않아요)</span>';
      }
      if (ed.mode === 'mask') {
        html = '<span style="color:var(--muted);font-size:14px;white-space:nowrap">' +
          '가릴 곳을 끌어서 덮으세요. 저장하면 실제 내용이 제거됩니다</span>';
      }
      opt.innerHTML = html;
      opt.querySelectorAll('[data-color]').forEach(function (d) {
        d.onclick = function () { ed.color = d.dataset.color; syncToolUI(); };
      });
      opt.querySelectorAll('[data-w]').forEach(function (b) {
        b.onclick = function () { ed.width = parseFloat(b.dataset.w); syncToolUI(); };
      });
      opt.querySelectorAll('[data-ts]').forEach(function (b) {
        b.onclick = function () { ed.textSize = parseFloat(b.dataset.ts); syncToolUI(); };
      });
      opt.querySelectorAll('[data-slot]').forEach(function (b) {
        b.onclick = function () {
          var slot = +b.dataset.slot;
          ed.signSlot = slot;
          if (!getSignatures()[slot]) {
            signPad(slot, function () { syncToolUI(); });
          } else syncToolUI();
        };
      });
    }
    app.querySelectorAll('.toolBtn').forEach(function (b) {
      b.onclick = function () { setMode(b.dataset.tool); };
    });
    app.querySelector('#eraserBtn').onclick = function () { setMode('eraser'); };
    syncToolUI();

    function rrnFlow() {
      var mode = settings.rrnMode || 'mask';
      var m = openModal('<h2>주민번호 넣기</h2>' +
        '<p>번호를 입력하고, 어떻게 보일지 직접 골라 주세요. ' +
        '<b>입력한 번호 자체는 저장하지 않습니다.</b></p>' +
        '<input type="tel" id="rrnIn" placeholder="앞 6자리-뒷 7자리" autocomplete="off">' +
        '<div class="rrnCards" id="rrnCards"></div>' +
        '<button class="btn primary" id="rrnOk">이 모습으로 넣기</button>' +
        '<button class="btn plain" id="mClose">취소</button>');
      var input = m.querySelector('#rrnIn');
      function digits() { return input.value.replace(/\D/g, '').slice(0, 13); }
      function fmt(d, md) {
        var front = d.slice(0, 6), back = d.slice(6, 13);
        if (!back) return front || '생년월일-●●●●●●';
        if (md === 'full') return front + '-' + back;
        if (md === 'first') return front + '-' + back.charAt(0) + '●●●●●';
        return front + '-' + '●'.repeat(Math.max(6, back.length));
      }
      function drawCards() {
        var d = digits();
        var defs = [
          ['full', '전부 표시', '계약 상대가 전부 봐야 할 때'],
          ['mask', '뒷자리 가림', '보통은 이걸로 충분합니다 (추천)'],
          ['first', '뒷자리 첫 숫자만', '성별·세기만 보여 줄 때']
        ];
        m.querySelector('#rrnCards').innerHTML = defs.map(function (def) {
          return '<div class="rrnCard ' + (mode === def[0] ? 'on' : '') +
            '" data-md="' + def[0] + '"><span class="chk">✔</span>' +
            '<div class="rv">' + esc(fmt(d, def[0])) + '</div>' +
            '<div class="rd"><b>' + def[1] + '</b> · ' + def[2] + '</div></div>';
        }).join('');
        m.querySelectorAll('.rrnCard').forEach(function (c) {
          c.onclick = function () { mode = c.dataset.md; drawCards(); };
        });
      }
      input.addEventListener('input', drawCards);
      drawCards();
      m.querySelector('#mClose').onclick = function () {
        input.value = '';
        closeModal();
      };
      m.querySelector('#rrnOk').onclick = function () {
        var d = digits();
        if (d.length < 7) { toast('주민번호를 입력해 주세요'); return; }
        settings.rrnMode = mode;
        lsSet('rrnMode', mode);
        ed.rrnText = fmt(d, mode);
        input.value = '';
        closeModal();
        ed.mode = 'rrn';
        syncToolUI();
        toast('넣을 자리를 눌러 주세요');
      };
    }

    /* ----- 쪽 렌더 ----- */
    var body = app.querySelector('#vBody');
    function pageDisplayWidth() {
      return Math.max(200, (body.clientWidth - 16) * ed.zoom);
    }
    function layoutPages() {
      var w = pageDisplayWidth();
      ed.pages.forEach(function (p, i) {
        var wrap = body.querySelector('#pw-' + i);
        if (!wrap) return;
        wrap.style.width = w + 'px';
        wrap.style.height = Math.round(w * p.h / p.w) + 'px';
        p.renderedAt = 0;
      });
      renderVisible();
      redrawAllOverlays();
    }
    function renderVisible() {
      if (!ed.doc) return;
      var top = body.scrollTop - 800, bottom = body.scrollTop + body.clientHeight + 800;
      ed.pages.forEach(function (p, i) {
        var wrap = body.querySelector('#pw-' + i);
        if (!wrap) return;
        var y = wrap.offsetTop, h = wrap.offsetHeight;
        if (y + h < top || y > bottom) return;
        var targetW = Math.min(2200, Math.round(wrap.clientWidth * 2));
        if (p.renderedAt === targetW || p.rendering) return;
        p.rendering = true;
        ed.doc.getPage(i + 1).then(function (page) {
          var vp = page.getViewport({ scale: targetW / p.w });
          var canvas = wrap.querySelector('canvas.pg');
          canvas.width = Math.round(vp.width);
          canvas.height = Math.round(vp.height);
          return page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        }).then(function () {
          p.renderedAt = targetW;
          p.rendering = false;
        }).catch(function () { p.rendering = false; });
      });
      updatePill();
    }
    function updatePill() {
      var mid = body.scrollTop + body.clientHeight / 3;
      var cur = 0;
      ed.pages.forEach(function (p, i) {
        var wrap = body.querySelector('#pw-' + i);
        if (wrap && wrap.offsetTop <= mid) cur = i;
      });
      var pill = app.querySelector('#pagePill');
      if (pill && ed.pages.length)
        pill.textContent = (cur + 1) + ' / ' + ed.pages.length + '쪽';
      ed.currentPage = cur;
    }
    function redrawOverlay(i) {
      var wrap = body.querySelector('#pw-' + i);
      if (!wrap) return;
      var ov = wrap.querySelector('canvas.ov');
      var w = wrap.clientWidth * 2, h = wrap.clientHeight * 2;
      if (ov.width !== w || ov.height !== h) { ov.width = w; ov.height = h; }
      var ctx = ov.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      drawMarks(ctx, ed.marks[i], w, h);
      if (ed._tempRect && ed._tempRect.page === i) {
        var r = ed._tempRect;
        ctx.fillStyle = 'rgba(17,17,17,.85)';
        ctx.fillRect(r.x * w, r.y * h, r.w * w, r.h * h);
      }
    }
    function redrawAllOverlays() {
      ed.pages.forEach(function (p, i) { redrawOverlay(i); });
    }
    body.addEventListener('scroll', function () { renderVisible(); });

    blob.arrayBuffer().then(function (buf) {
      ed.origBytes = new Uint8Array(buf);
      return pdfjsLib.getDocument({ data: ed.origBytes.slice() }).promise;
    }).then(function (doc) {
      ed.doc = doc;
      var jobs = [];
      for (var i = 1; i <= doc.numPages; i++) {
        jobs.push(doc.getPage(i).then(function (page) {
          var vp = page.getViewport({ scale: 1 });
          return { w: vp.width, h: vp.height, renderedAt: 0 };
        }));
      }
      return Promise.all(jobs);
    }).then(function (pages) {
      ed.pages = pages;
      body.innerHTML = pages.map(function (p, i) {
        return '<div class="pageWrap" id="pw-' + i + '" data-page="' + i + '">' +
          '<canvas class="pg"></canvas><canvas class="ov"></canvas></div>';
      }).join('');
      layoutPages();
      if (opts.contract) toast('이동·확대로 자리를 맞춘 뒤 도구를 골라 쓰세요');
    }).catch(function () {
      body.innerHTML = '<div class="empty" style="color:#fff">' +
        'PDF를 열지 못했습니다.<br>비밀번호가 걸렸거나 손상된 파일일 수 있어요.</div>';
    });

    /* ----- 포인터 조작 ----- */
    var pointers = new Map();
    var gesture = null;
    function pagePoint(e) {
      var wrap = e.target.closest ? e.target.closest('.pageWrap') : null;
      if (!wrap) {
        var el = document.elementFromPoint(e.clientX, e.clientY);
        wrap = el && el.closest ? el.closest('.pageWrap') : null;
      }
      if (!wrap) return null;
      var r = wrap.getBoundingClientRect();
      return {
        page: +wrap.dataset.page,
        x: (e.clientX - r.left) / r.width,
        y: (e.clientY - r.top) / r.height,
        wrapW: r.width
      };
    }
    function findTextAt(pt) {
      var m = ed.marks[pt.page];
      if (!m) return null;
      for (var i = m.texts.length - 1; i >= 0; i--) {
        var t = m.texts[i];
        var approxW = t.size * 0.62 * t.text.length;
        if (pt.x >= t.x - 0.01 && pt.x <= t.x + approxW &&
            pt.y >= t.y - 0.01 && pt.y <= t.y + t.size * 1.5)
          return { mark: t, index: i };
      }
      return null;
    }
    function findSignAt(pt) {
      var m = ed.marks[pt.page];
      if (!m) return null;
      for (var i = m.signs.length - 1; i >= 0; i--) {
        var s = m.signs[i];
        if (pt.x >= s.x && pt.x <= s.x + s.w &&
            pt.y >= s.y && pt.y <= s.y + s.w * 0.6)
          return { mark: s, index: i };
      }
      return null;
    }
    function eraseAt(pt, gestureState) {
      var m = ed.marks[pt.page];
      if (!m) return;
      var before = JSON.stringify(m);
      var R = 0.03;
      m.strokes = m.strokes.filter(function (st) {
        return !st.pts.some(function (p) {
          return Math.abs(p[0] - pt.x) < R && Math.abs(p[1] - pt.y) < R * 1.4;
        });
      });
      m.texts = m.texts.filter(function (t) {
        return !(pt.x >= t.x - R && pt.x <= t.x + t.size * 0.62 * t.text.length + R &&
                 pt.y >= t.y - R && pt.y <= t.y + t.size * 1.5);
      });
      m.signs = m.signs.filter(function (s) {
        return !(pt.x >= s.x - R && pt.x <= s.x + s.w + R &&
                 pt.y >= s.y - R && pt.y <= s.y + s.w * 0.6);
      });
      m.checks = m.checks.filter(function (c) {
        return Math.abs(c.x - pt.x) > R * 1.6 || Math.abs(c.y - pt.y) > R * 1.6;
      });
      m.masks = m.masks.filter(function (r) {
        return !(pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h);
      });
      if (JSON.stringify(m) !== before) {
        if (!gestureState.snapped) {
          ed.undoStack.push(gestureState.beforeAll);
          if (ed.undoStack.length > 40) ed.undoStack.shift();
          gestureState.snapped = true;
          ed.dirty = true;
          syncUndo();
        }
        redrawOverlay(pt.page);
      }
    }
    function textModal(initial, done) {
      var m = openModal('<h2>자판 글자</h2>' +
        '<input type="text" id="txIn" value="' + esc(initial || '') +
        '" placeholder="넣을 글자를 입력하세요">' +
        '<button class="btn primary" id="txOk">넣기</button>' +
        (initial ? '<button class="btn plain" id="txDel">이 글자 지우기</button>' : '') +
        '<button class="btn plain" id="mClose">취소</button>');
      var input = m.querySelector('#txIn');
      setTimeout(function () { input.focus(); }, 60);
      m.querySelector('#mClose').onclick = function () { closeModal(); done(null); };
      m.querySelector('#txOk').onclick = function () {
        var v = input.value.trim();
        closeModal();
        done(v || null);
      };
      var del = m.querySelector('#txDel');
      if (del) del.onclick = function () { closeModal(); done(''); };
    }

    body.addEventListener('pointerdown', function (e) {
      body.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        if (gesture && gesture.stroke) {
          var m = ed.marks[gesture.page];
          if (m) m.strokes = m.strokes.filter(function (s) { return s !== gesture.stroke; });
          redrawOverlay(gesture.page);
        }
        var pts = Array.from(pointers.values());
        gesture = {
          type: 'pinch',
          dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
          zoom: ed.zoom,
          midX: (pts[0].x + pts[1].x) / 2, midY: (pts[0].y + pts[1].y) / 2,
          scrollL: body.scrollLeft, scrollT: body.scrollTop
        };
        return;
      }
      if (pointers.size > 2) return;
      var pt = pagePoint(e);
      var penBlocked = settings.penOnly && e.pointerType === 'touch' &&
        ['pen', 'marker', 'mask', 'eraser'].indexOf(ed.mode) >= 0;
      if (ed.mode === 'move' || penBlocked || !pt) {
        gesture = { type: 'pan', x: e.clientX, y: e.clientY,
          scrollL: body.scrollLeft, scrollT: body.scrollTop };
        return;
      }
      gesture = { type: 'tool', page: pt.page, startX: e.clientX, startY: e.clientY,
        startPt: pt, moved: false, beforeAll: JSON.stringify(ed.marks) };
      if (ed.mode === 'pen' || ed.mode === 'marker') {
        snapshot();
        var stroke = {
          color: ed.mode === 'marker' ? '#ffd94d' : ed.color,
          w: ed.mode === 'marker' ? Math.max(ed.width, 0.016) : ed.width,
          alpha: ed.mode === 'marker' ? 0.45 : 1,
          pts: [[pt.x, pt.y]]
        };
        pageMarks(pt.page).strokes.push(stroke);
        gesture.stroke = stroke;
      } else if (ed.mode === 'mask') {
        gesture.maskStart = pt;
      } else if (ed.mode === 'eraser') {
        gesture.snapped = false;
        eraseAt(pt, gesture);
      } else if (ed.mode === 'text') {
        var hit = findTextAt(pt);
        if (hit) {
          gesture.dragText = hit.mark;
          gesture.dragOff = { x: pt.x - hit.mark.x, y: pt.y - hit.mark.y };
          gesture.beforeDrag = JSON.stringify(ed.marks);
        }
      } else if (ed.mode === 'sign') {
        var shit = findSignAt(pt);
        if (shit) {
          gesture.dragSign = shit.mark;
          gesture.dragOff = { x: pt.x - shit.mark.x, y: pt.y - shit.mark.y };
          gesture.beforeDrag = JSON.stringify(ed.marks);
        }
      }
    });
    body.addEventListener('pointermove', function (e) {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!gesture) return;
      if (gesture.type === 'pinch' && pointers.size >= 2) {
        var pts = Array.from(pointers.values());
        var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        var newZoom = Math.max(0.6, Math.min(5, gesture.zoom * dist / gesture.dist));
        if (Math.abs(newZoom - ed.zoom) > 0.01) {
          var ratio = newZoom / ed.zoom;
          var rect = body.getBoundingClientRect();
          var mx = gesture.midX - rect.left, my = gesture.midY - rect.top;
          ed.zoom = newZoom;
          layoutPages();
          body.scrollLeft = (gesture.scrollL + mx) * ratio - mx;
          body.scrollTop = (gesture.scrollT + my) * ratio - my;
        }
        return;
      }
      if (gesture.type === 'pan') {
        body.scrollLeft = gesture.scrollL - (e.clientX - gesture.x);
        body.scrollTop = gesture.scrollT - (e.clientY - gesture.y);
        return;
      }
      if (gesture.type !== 'tool') return;
      if (Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY) > 8)
        gesture.moved = true;
      var pt = pagePoint(e);
      if (!pt) return;
      if (gesture.stroke && pt.page === gesture.page) {
        gesture.stroke.pts.push([pt.x, pt.y]);
        redrawOverlay(pt.page);
      } else if (ed.mode === 'mask' && gesture.maskStart && pt.page === gesture.page) {
        var s = gesture.maskStart;
        ed._tempRect = {
          page: pt.page,
          x: Math.min(s.x, pt.x), y: Math.min(s.y, pt.y),
          w: Math.abs(pt.x - s.x), h: Math.abs(pt.y - s.y)
        };
        redrawOverlay(pt.page);
      } else if (ed.mode === 'eraser') {
        eraseAt(pt, gesture);
      } else if (gesture.dragText && pt.page === gesture.page) {
        gesture.dragText.x = pt.x - gesture.dragOff.x;
        gesture.dragText.y = pt.y - gesture.dragOff.y;
        redrawOverlay(pt.page);
      } else if (gesture.dragSign && pt.page === gesture.page) {
        gesture.dragSign.x = pt.x - gesture.dragOff.x;
        gesture.dragSign.y = pt.y - gesture.dragOff.y;
        redrawOverlay(pt.page);
      }
    });
    function endPointer(e) {
      pointers.delete(e.pointerId);
      if (!gesture) return;
      if (gesture.type === 'pinch') {
        if (pointers.size === 0) { gesture = null; layoutPages(); }
        return;
      }
      if (pointers.size > 0) return;
      var g = gesture;
      gesture = null;
      if (g.type !== 'tool') return;
      var pt = g.startPt;
      if (ed.mode === 'mask' && ed._tempRect) {
        var r = ed._tempRect;
        ed._tempRect = null;
        if (r.w > 0.01 && r.h > 0.005) {
          snapshot();
          pageMarks(r.page).masks.push({ x: r.x, y: r.y, w: r.w, h: r.h });
        }
        redrawOverlay(r.page);
        return;
      }
      if ((g.dragText || g.dragSign) && g.moved) {
        ed.undoStack.push(g.beforeDrag);
        if (ed.undoStack.length > 40) ed.undoStack.shift();
        ed.dirty = true;
        syncUndo();
        return;
      }
      if (g.moved) return;
      /* 탭 동작 */
      if (ed.mode === 'text') {
        if (g.dragText) {
          var target = g.dragText;
          textModal(target.text, function (v) {
            if (v == null) return;
            snapshot();
            var m = pageMarks(pt.page);
            if (v === '') m.texts = m.texts.filter(function (t) { return t !== target; });
            else target.text = v;
            redrawOverlay(pt.page);
          });
        } else {
          textModal('', function (v) {
            if (!v) return;
            snapshot();
            pageMarks(pt.page).texts.push({
              x: pt.x, y: pt.y, text: v, size: ed.textSize, color: ed.color
            });
            redrawOverlay(pt.page);
          });
        }
      } else if (ed.mode === 'date') {
        var d = new Date();
        var label = d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
        snapshot();
        pageMarks(pt.page).texts.push({
          x: pt.x, y: pt.y, text: label, size: ed.textSize, color: ed.color
        });
        redrawOverlay(pt.page);
      } else if (ed.mode === 'rrn' && ed.rrnText) {
        snapshot();
        pageMarks(pt.page).texts.push({
          x: pt.x, y: pt.y, text: ed.rrnText, size: ed.textSize, color: '#111111'
        });
        ed.rrnText = null;
        ed.mode = 'move';
        syncToolUI();
        redrawOverlay(pt.page);
      } else if (ed.mode === 'check') {
        var m2 = pageMarks(pt.page);
        var near = m2.checks.filter(function (c) {
          return Math.abs(c.x - pt.x) < 0.04 && Math.abs(c.y - pt.y) < 0.04;
        })[0];
        snapshot();
        if (near) m2.checks = m2.checks.filter(function (c) { return c !== near; });
        else m2.checks.push({ x: pt.x, y: pt.y, size: 0.035 });
        redrawOverlay(pt.page);
      } else if (ed.mode === 'sign' && !g.dragSign) {
        var sig = getSignatures()[ed.signSlot];
        if (!sig) {
          signPad(ed.signSlot, function (strokes) {
            if (strokes) toast('이제 서명란을 눌러 찍으세요');
            syncToolUI();
          });
          return;
        }
        snapshot();
        pageMarks(pt.page).signs.push({
          x: Math.max(0, pt.x - 0.14), y: Math.max(0, pt.y - 0.03),
          w: 0.28, strokes: sig
        });
        redrawOverlay(pt.page);
      }
    }
    body.addEventListener('pointerup', endPointer);
    body.addEventListener('pointercancel', endPointer);
    body.addEventListener('dblclick', function () {
      ed.zoom = ed.zoom > 1.2 ? 1 : 2;
      layoutPages();
    });

    /* ----- 더보기 ----- */
    app.querySelector('#vMenu').onclick = function () {
      menuModal(name, [
        { label: '🔎 본문 검색', fn: pdfSearch },
        { label: '🗂️ 다른 PDF와 합치기', fn: function () {
            bundle.items = [{ file: blob, name: name }];
            bundle.scan = false;
            renderBundle();
          } },
        { label: '✂️ 쪽 골라 저장하기', fn: pdfSplit },
        { label: '🔄 모든 쪽 돌려서 저장', fn: pdfRotate },
        { label: '⇪ 원본 공유·저장', fn: function () { shareOrDownload(blob, name); } },
        { label: '☁️ 구글드라이브에 보관', fn: function () {
            driveUploadDoc({ blob: blob, name: name });
          } }
      ]);
    };
    function pdfSearch() {
      var m = openModal('<h2>본문 검색</h2>' +
        '<input type="text" id="sq" placeholder="찾을 글자">' +
        '<button class="btn primary" id="sGo">찾기</button>' +
        '<button class="btn plain" id="mClose">닫기</button>');
      m.querySelector('#mClose').onclick = closeModal;
      m.querySelector('#sGo').onclick = function () {
        var q = m.querySelector('#sq').value.trim();
        if (!q || !ed.doc) return;
        closeModal();
        toast('찾는 중…');
        var chain = Promise.resolve(), found = -1, scanned = 0;
        for (var i = 1; i <= ed.doc.numPages; i++) {
          (function (pageNo) {
            chain = chain.then(function () {
              if (found >= 0) return;
              return ed.doc.getPage(pageNo).then(function (page) {
                return page.getTextContent();
              }).then(function (tc) {
                scanned++;
                var text = tc.items.map(function (it) { return it.str; }).join(' ');
                if (text.indexOf(q) >= 0) found = pageNo - 1;
              }).catch(function () {});
            });
          })(i);
        }
        chain.then(function () {
          if (found < 0) {
            toast(scanned ? '「' + q + '」를 찾지 못했어요 (그림 PDF는 검색이 안 돼요)'
              : '이 PDF는 글자를 뽑을 수 없어 검색이 안 돼요');
            return;
          }
          var wrap = body.querySelector('#pw-' + found);
          if (wrap) body.scrollTop = wrap.offsetTop - 8;
          toast('「' + q + '」를 ' + (found + 1) + '쪽에서 찾았어요');
        });
      };
    }
    function pdfSplit() {
      var m = openModal('<h2>쪽 골라 저장하기</h2>' +
        '<p>전체 ' + ed.pages.length + '쪽입니다. 저장할 쪽을 적어 주세요. ' +
        '예: 1-3, 5 처럼요.</p>' +
        '<input type="text" id="rangeIn" placeholder="예: 1-3, 5">' +
        '<button class="btn primary" id="spGo">골라서 저장</button>' +
        '<button class="btn plain" id="mClose">취소</button>');
      m.querySelector('#mClose').onclick = closeModal;
      m.querySelector('#spGo').onclick = function () {
        var raw = m.querySelector('#rangeIn').value;
        closeModal();
        var idx = [];
        raw.split(',').forEach(function (part) {
          var mm = part.trim().match(/^(\d+)\s*-\s*(\d+)$/);
          if (mm) {
            for (var i = +mm[1]; i <= +mm[2]; i++) idx.push(i - 1);
          } else if (/^\d+$/.test(part.trim())) idx.push(+part.trim() - 1);
        });
        idx = idx.filter(function (i) { return i >= 0 && i < ed.pages.length; });
        if (!idx.length) { toast('쪽 번호를 확인해 주세요'); return; }
        buildPdf(idx, baseName(name) + '_골라낸쪽.pdf');
      };
    }
    function pdfRotate() {
      window.PDFLib.PDFDocument.load(ed.origBytes.slice(), { ignoreEncryption: true })
        .then(function (doc) {
          doc.getPages().forEach(function (page) {
            var cur = page.getRotation().angle || 0;
            page.setRotation(window.PDFLib.degrees((cur + 90) % 360));
          });
          return doc.save();
        }).then(function (bytes) {
          var outName = baseName(name) + '_돌린본.pdf';
          var outBlob = new Blob([bytes], { type: 'application/pdf' });
          afterSave(outBlob, outName, '메모본');
          return shareOrDownload(outBlob, outName);
        }).then(function () { toast('돌린 PDF를 저장했어요'); })
        .catch(function () { toast('돌리기에 실패했어요'); });
    }

    /* ----- 저장 (평탄화) ----- */
    function buildPdf(onlyPages, outName) {
      var btn = app.querySelector('#vSave');
      btn.disabled = true;
      btn.innerHTML = '<span class="spin"></span> 저장하는 중…';
      var PDFDocument = window.PDFLib.PDFDocument;
      PDFDocument.load(ed.origBytes.slice(), { ignoreEncryption: true })
        .then(function (src) {
          return PDFDocument.create().then(function (out) {
            var indices = onlyPages || ed.pages.map(function (p, i) { return i; });
            var chain = Promise.resolve();
            indices.forEach(function (i) {
              chain = chain.then(function () {
                if (!hasMarks(i)) {
                  return out.copyPages(src, [i]).then(function (pages) {
                    out.addPage(pages[0]);
                  });
                }
                /* 쓴 쪽은 그림으로 굳혀서 저장 — 가린 내용이 파일에 남지 않는다 */
                return ed.doc.getPage(i + 1).then(function (page) {
                  var targetW = Math.min(2000, Math.round(ed.pages[i].w * 2.6));
                  var vp = page.getViewport({ scale: targetW / ed.pages[i].w });
                  var canvas = document.createElement('canvas');
                  canvas.width = Math.round(vp.width);
                  canvas.height = Math.round(vp.height);
                  var ctx = canvas.getContext('2d');
                  ctx.fillStyle = '#fff';
                  ctx.fillRect(0, 0, canvas.width, canvas.height);
                  return page.render({ canvasContext: ctx, viewport: vp }).promise
                    .then(function () {
                      drawMarks(ctx, ed.marks[i], canvas.width, canvas.height);
                      return addCanvasPageSized(out, canvas,
                        ed.pages[i].w, ed.pages[i].h);
                    });
                });
              });
            });
            return chain.then(function () { return out.save(); });
          });
        }).then(function (bytes) {
          var outBlob = new Blob([bytes], { type: 'application/pdf' });
          afterSave(outBlob, outName, '메모본');
          ed.dirty = false;
          return shareOrDownload(outBlob, outName);
        }).then(function (how) {
          toast(how === 'cancelled'
            ? '최근 문서에 보관해 뒀어요 (공유는 취소됨)'
            : '작성 완료본을 저장했어요');
        }).catch(function (e) {
          toast('저장하지 못했습니다. ' + (e.message || ''));
        }).then(function () {
          btn.disabled = false;
          btn.textContent = '작성 완료본 저장';
        });
    }
    function addCanvasPageSized(out, canvas, pw, ph) {
      return canvasToJpeg(canvas, 0.9).then(function (b) { return b.arrayBuffer(); })
        .then(function (buf) { return out.embedJpg(buf); })
        .then(function (img) {
          var page = out.addPage([pw, ph]);
          page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
        });
    }
    app.querySelector('#vSave').onclick = function () {
      if (!ed.doc) { toast('아직 여는 중이에요'); return; }
      buildPdf(null, baseName(name) + '_작성완료.pdf');
    };
  }

  /* ---------- 시작 ---------- */
  render();
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  }
  /* 테스트용 훅 */
  window.__yeolram = {
    openBlob: openBlob, renderBundle: renderBundle, settings: settings,
    listDocs: listDocs, saveDoc: saveDoc
  };
})();
