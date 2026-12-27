/* 강의새김 아이폰 웹 브리지
   안드로이드 앱의 window.Android 인터페이스를 브라우저 기능으로 구현한다.
   - 녹음: MediaRecorder (화면이 켜져 있을 때만 안정적)
   - 음성 파일·글꼴: IndexedDB, 기록: localStorage + IndexedDB 이중 보관
   - 음성 변환(ASR)·위젯: 웹에서 안 됨 (asr* 메서드를 두지 않아 앱이 안내를 띄움)
   - 구글드라이브: 웹 OAuth 클라이언트 ID가 필요. 아래 WEB_CLIENT_ID를 채우면 켜진다.
     등록 방법: Google Cloud Console > lecture-saegim 프로젝트 > 사용자 인증 정보 >
     OAuth 클라이언트 ID 만들기 > 웹 애플리케이션 > 승인된 자바스크립트 원본에
     https://onlyjm1.github.io 추가. 만든 클라이언트 ID를 아래에 넣는다. */
(function () {
'use strict';
var WEB_CLIENT_ID = ''; /* ← 웹 OAuth 클라이언트 ID를 여기에 넣으면 드라이브 백업이 켜집니다 */
var DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
var DRIVE_BACKUP_NAME = '강의새김-드라이브백업.zip';

/* ---------- IndexedDB ---------- */
var dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise(function (resolve, reject) {
      var req = indexedDB.open('lecture-saegim-web', 1);
      req.onupgradeneeded = function () {
        req.result.createObjectStore('audio');
        req.result.createObjectStore('kv');
        req.result.createObjectStore('fonts');
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  return dbPromise;
}
function idb(store, mode, fn) {
  return db().then(function (d) {
    return new Promise(function (resolve, reject) {
      var tx = d.transaction(store, mode);
      var req = fn(tx.objectStore(store));
      tx.oncomplete = function () { resolve(req && req.result); };
      tx.onerror = function () { reject(tx.error); };
    });
  });
}
function idbGet(store, key) { return idb(store, 'readonly', function (s) { return s.get(key); }); }
function idbPut(store, key, val) { return idb(store, 'readwrite', function (s) { return s.put(val, key); }); }
function idbDel(store, key) { return idb(store, 'readwrite', function (s) { return s.delete(key); }); }
function idbKeys(store) { return idb(store, 'readonly', function (s) { return s.getAllKeys(); }); }

/* 음성 메타(크기·날짜)는 localStorage 색인으로 동기 조회, 본체는 IndexedDB */
var META_KEY = 'lecture-saegim-web-audio-meta';
var audioMeta = {};
try { audioMeta = JSON.parse(localStorage.getItem(META_KEY) || '{}') || {}; } catch (e) { audioMeta = {}; }
function saveMeta() {
  try { localStorage.setItem(META_KEY, JSON.stringify(audioMeta)); } catch (e) {}
}
var blobCache = {};   /* file -> Blob */
var urlCache = {};    /* file -> objectURL */
function cacheBlob(file, blob, durationMs) {
  blobCache[file] = blob;
  audioMeta[file] = {size: blob.size, modifiedMs: Date.now(), durationMs: durationMs || 0};
  saveMeta();
}
function loadBlob(file) {
  if (blobCache[file]) return Promise.resolve(blobCache[file]);
  return idbGet('audio', file).then(function (rec) {
    if (!rec) return null;
    var blob = rec.blob || rec;
    blobCache[file] = blob;
    if (!audioMeta[file]) {
      audioMeta[file] = {size: blob.size, modifiedMs: rec.modifiedMs || Date.now(),
        durationMs: rec.durationMs || 0};
      saveMeta();
    }
    return blob;
  });
}
/* 시작할 때 IndexedDB 색인과 맞추고, 기록 이중 보관본이 있으면 localStorage에 반영 */
idbKeys('audio').then(function (keys) {
  (keys || []).forEach(function (k) { if (!audioMeta[k]) loadBlob(k); });
}).catch(function () {});
idbGet('kv', 'stateFile').then(function (v) {
  if (v && !localStorage.getItem('lecture-saegim-web-state-file')) {
    try { localStorage.setItem('lecture-saegim-web-state-file', v); } catch (e) {}
  }
}).catch(function () {});

/* ---------- 다운로드/공유 ---------- */
function downloadBlob(blob, name) {
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}
function shareBlob(blob, name, mime) {
  try {
    var file = new File([blob], name, {type: mime || blob.type});
    if (navigator.canShare && navigator.canShare({files: [file]})) {
      navigator.share({files: [file], title: name}).catch(function () {});
      return true;
    }
  } catch (e) {}
  downloadBlob(blob, name);
  return true;
}
function b64ToBlob(b64, mime) {
  var bin = atob(b64), bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], {type: mime || 'application/octet-stream'});
}

/* ---------- zip 읽기 (stored/deflate) ---------- */
function unzipEntries(buf) {
  var view = new DataView(buf), bytes = new Uint8Array(buf), entries = [], off = 0;
  function u16(o) { return view.getUint16(o, true); }
  function u32(o) { return view.getUint32(o, true); }
  while (off + 30 <= bytes.length && u32(off) === 0x04034b50) {
    var method = u16(off + 8), csize = u32(off + 18), usize = u32(off + 22);
    var nlen = u16(off + 26), elen = u16(off + 28);
    var name = new TextDecoder().decode(bytes.slice(off + 30, off + 30 + nlen));
    var dataOff = off + 30 + nlen + elen;
    entries.push({name: name, method: method,
      data: bytes.slice(dataOff, dataOff + csize), usize: usize});
    off = dataOff + csize;
  }
  return entries;
}
function inflate(entry) {
  if (entry.method === 0) return Promise.resolve(entry.data);
  if (entry.method !== 8 || typeof DecompressionStream === 'undefined') {
    return Promise.reject(new Error('압축 형식을 읽을 수 없습니다'));
  }
  var stream = new Blob([entry.data]).stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).arrayBuffer().then(function (b) { return new Uint8Array(b); });
}

/* ---------- 녹음 ---------- */
var micStream = null, recorder = null, recChunks = [], recFile = '',
    recStartAt = 0, recPausedMs = 0, recPauseAt = 0, recAnalyser = null, wakeLock = null;
function recElapsed() {
  if (!recorder) return 0;
  var now = recPauseAt || Date.now();
  return Math.max(0, now - recStartAt - recPausedMs);
}
function pickMime() {
  var cands = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
  for (var i = 0; i < cands.length; i++) {
    if (window.MediaRecorder && MediaRecorder.isTypeSupported(cands[i])) return cands[i];
  }
  return '';
}
function extFor(mime) {
  if (mime.indexOf('mp4') >= 0) return 'm4a';
  if (mime.indexOf('ogg') >= 0) return 'ogg';
  return 'webm';
}
function requestWakeLock() {
  try {
    if (navigator.wakeLock) navigator.wakeLock.request('screen')
      .then(function (w) { wakeLock = w; }).catch(function () {});
  } catch (e) {}
}
function releaseWakeLock() {
  try { if (wakeLock) wakeLock.release(); } catch (e) {}
  wakeLock = null;
}

/* ---------- 재생 ---------- */
var player = new Audio();
player.preload = 'auto';
player.addEventListener('ended', function () {
  if (window.__playEnded) window.__playEnded();
});
var playFile = '';

/* ---------- 구글드라이브 (GIS 토큰) ---------- */
var driveToken = '', driveEmail = '';
var driveMeta = {connected: false, auto: true, lastSyncAt: 0, status: ''};
try {
  var dm = JSON.parse(localStorage.getItem('lecture-saegim-web-drive') || 'null');
  if (dm) driveMeta = Object.assign(driveMeta, dm);
} catch (e) {}
function saveDriveMeta() {
  try { localStorage.setItem('lecture-saegim-web-drive', JSON.stringify(driveMeta)); } catch (e) {}
}
function driveEvent(type, message, remoteModifiedText) {
  if (window.__driveEvent) {
    window.__driveEvent(JSON.stringify({type: type, message: message || '',
      remoteModifiedText: remoteModifiedText || ''}));
  }
}
function loadGis() {
  return new Promise(function (resolve, reject) {
    if (window.google && google.accounts) { resolve(); return; }
    var s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = resolve; s.onerror = reject;
    document.head.appendChild(s);
  });
}
function getDriveToken(interactive) {
  if (driveToken) return Promise.resolve(driveToken);
  if (!WEB_CLIENT_ID) return Promise.reject(new Error('no-client-id'));
  return loadGis().then(function () {
    return new Promise(function (resolve, reject) {
      var client = google.accounts.oauth2.initTokenClient({
        client_id: WEB_CLIENT_ID, scope: DRIVE_SCOPE,
        callback: function (resp) {
          if (resp && resp.access_token) {
            driveToken = resp.access_token;
            setTimeout(function () { driveToken = ''; },
              Math.max(60, (resp.expires_in || 3600) - 120) * 1000);
            resolve(driveToken);
          } else reject(new Error('구글 계정 연결이 취소됐습니다.'));
        },
        error_callback: function () { reject(new Error('구글 계정 연결이 취소됐습니다.')); }
      });
      client.requestAccessToken({prompt: interactive ? 'consent' : ''});
    });
  });
}
function driveFetch(url, opts) {
  opts = opts || {};
  opts.headers = Object.assign({Authorization: 'Bearer ' + driveToken}, opts.headers || {});
  return fetch(url, opts).then(function (r) {
    if (r.status === 401) { driveToken = ''; throw new Error('구글 연결이 만료됐어요. 다시 연결해 주세요.'); }
    if (!r.ok) throw new Error('드라이브 요청 실패 (' + r.status + ')');
    return r;
  });
}
function findDriveBackup() {
  var q = encodeURIComponent("name='" + DRIVE_BACKUP_NAME + "' and trashed=false");
  return driveFetch('https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=' + q +
    '&fields=files(id,name,modifiedTime,size)')
    .then(function (r) { return r.json(); })
    .then(function (j) { return (j.files || [])[0] || null; });
}
function fmtRemoteTime(iso) {
  if (!iso) return '';
  var d = new Date(iso);
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
    ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function buildBackupZip(stateJson, includeAudio) {
  var files = [{name: 'data.json', data: window.Core.utf8(stateJson)}];
  if (!includeAudio) return Promise.resolve(new Blob([window.Core.zipStore(files)],
    {type: 'application/zip'}));
  var names = Object.keys(audioMeta);
  return Promise.all(names.map(function (name) {
    return loadBlob(name).then(function (blob) {
      if (!blob) return null;
      return blob.arrayBuffer().then(function (b) {
        return {name: 'audio/' + name, data: new Uint8Array(b)};
      });
    });
  })).then(function (audioFiles) {
    audioFiles.filter(Boolean).forEach(function (f) { files.push(f); });
    return new Blob([window.Core.zipStore(files)], {type: 'application/zip'});
  });
}
function parseBackupZip(buf) {
  var entries = unzipEntries(buf);
  var dataEntry = entries.find(function (e) { return e.name === 'data.json'; });
  if (!dataEntry) return Promise.reject(new Error('백업 파일 형식이 올바르지 않습니다.'));
  var audioEntries = entries.filter(function (e) { return e.name.indexOf('audio/') === 0; });
  return inflate(dataEntry).then(function (dataBytes) {
    var json = new TextDecoder().decode(dataBytes);
    return Promise.all(audioEntries.map(function (e) {
      return inflate(e).then(function (bytes) {
        var name = e.name.slice(6);
        var mime = /\.m4a$/i.test(name) ? 'audio/mp4'
          : /\.ogg$/i.test(name) ? 'audio/ogg' : 'audio/webm';
        var blob = new Blob([bytes], {type: mime});
        cacheBlob(name, blob, (audioMeta[name] || {}).durationMs || 0);
        return idbPut('audio', name,
          {blob: blob, modifiedMs: Date.now(), durationMs: audioMeta[name].durationMs});
      }).catch(function () {});
    })).then(function () { return json; });
  });
}

/* ---------- 글꼴 더 받기 ---------- */
var fontUrls = {};
idbKeys('fonts').then(function (keys) {
  (keys || []).forEach(function (k) {
    idbGet('fonts', k).then(function (blob) {
      if (blob) fontUrls[k] = URL.createObjectURL(blob);
    }).catch(function () {});
  });
}).catch(function () {});
window.__webFontUrl = function (id) { return fontUrls[id] || ''; };

/* ---------- Android 인터페이스 ---------- */
window.Android = {
  toast: function () {},
  exitApp: function () {},
  getLaunchAction: function () { return ''; },
  setWidgetInfo: function () {},
  setLauncherIcon: function () {},
  openUrl: function (url) { window.open(url, '_blank'); },
  copyText: function (text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(function () { fallbackCopy(text); });
    } else fallbackCopy(text);
  },
  openMuseApp: function () {
    /* 웹에서는 Muse 앱을 직접 열 수 없어 복사만 한다 */
    return false;
  },

  /* 기록 이중 보관 */
  loadStateFile: function () {
    try { return localStorage.getItem('lecture-saegim-web-state-file') || ''; }
    catch (e) { return ''; }
  },
  saveStateFile: function (json) {
    try { localStorage.setItem('lecture-saegim-web-state-file', json); } catch (e) {}
    idbPut('kv', 'stateFile', json).catch(function () {});
  },

  /* 녹음 */
  hasMic: function () { return !!micStream; },
  requestMic: function () {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      if (window.__micResult) window.__micResult(false);
      return;
    }
    navigator.mediaDevices.getUserMedia({audio: true}).then(function (stream) {
      micStream = stream;
      if (window.__micResult) window.__micResult(true);
    }).catch(function () {
      if (window.__micResult) window.__micResult(false);
    });
  },
  startRecording: function (lectureId) {
    if (!micStream || !window.MediaRecorder) {
      return JSON.stringify({ok: false, error: '마이크를 사용할 수 없습니다'});
    }
    try {
      var mime = pickMime();
      recorder = new MediaRecorder(micStream, mime ? {mimeType: mime} : undefined);
      recChunks = [];
      recFile = lectureId + '.' + extFor(recorder.mimeType || mime);
      recorder.ondataavailable = function (e) { if (e.data.size) recChunks.push(e.data); };
      recorder.start(1000);
      recStartAt = Date.now(); recPausedMs = 0; recPauseAt = 0;
      try {
        var ctx = new (window.AudioContext || window.webkitAudioContext)();
        var src = ctx.createMediaStreamSource(micStream);
        recAnalyser = ctx.createAnalyser(); recAnalyser.fftSize = 256;
        src.connect(recAnalyser);
      } catch (e) { recAnalyser = null; }
      requestWakeLock();
      return JSON.stringify({ok: true, file: recFile});
    } catch (e) {
      return JSON.stringify({ok: false, error: e.message || '녹음 시작 실패'});
    }
  },
  recordElapsedMs: function () { return Math.round(recElapsed()); },
  recordAmplitude: function () {
    if (!recAnalyser) return 6000;
    var data = new Uint8Array(recAnalyser.frequencyBinCount);
    recAnalyser.getByteTimeDomainData(data);
    var max = 0;
    for (var i = 0; i < data.length; i++) max = Math.max(max, Math.abs(data[i] - 128));
    return Math.round(max / 128 * 20000);
  },
  pauseRecording: function () {
    if (!recorder || recorder.state !== 'recording') return false;
    recorder.pause(); recPauseAt = Date.now(); return true;
  },
  resumeRecording: function () {
    if (!recorder || recorder.state !== 'paused') return false;
    recorder.resume();
    recPausedMs += Date.now() - recPauseAt; recPauseAt = 0; return true;
  },
  stopRecording: function () {
    var durationMs = Math.round(recElapsed());
    var file = recFile, rec = recorder;
    recorder = null; releaseWakeLock();
    if (rec && rec.state !== 'inactive') {
      rec.onstop = function () {
        var blob = new Blob(recChunks, {type: rec.mimeType || 'audio/mp4'});
        cacheBlob(file, blob, durationMs);
        idbPut('audio', file, {blob: blob, modifiedMs: Date.now(), durationMs: durationMs})
          .catch(function () {});
        recChunks = [];
      };
      try { rec.stop(); } catch (e) {}
    }
    return JSON.stringify({ok: true, file: file, durationMs: durationMs});
  },
  cancelRecording: function () {
    var rec = recorder; recorder = null; releaseWakeLock();
    if (rec && rec.state !== 'inactive') {
      rec.onstop = function () { recChunks = []; };
      try { rec.stop(); } catch (e) {}
    }
    return true;
  },

  /* 재생 */
  play: function (file, positionMs) {
    playFile = file;
    loadBlob(file).then(function (blob) {
      if (!blob) return;
      if (!urlCache[file]) urlCache[file] = URL.createObjectURL(blob);
      if (player.src !== urlCache[file]) player.src = urlCache[file];
      var seek = function () {
        try { player.currentTime = (positionMs || 0) / 1000; } catch (e) {}
        player.play().catch(function () {});
      };
      if (player.readyState >= 1) seek();
      else player.addEventListener('loadedmetadata', seek, {once: true});
    });
    return JSON.stringify({ok: true});
  },
  pausePlay: function () { player.pause(); return true; },
  seekPlay: function (positionMs) {
    try { player.currentTime = Math.max(0, positionMs) / 1000; } catch (e) {}
    return true;
  },
  setSpeed: function (speed) { player.playbackRate = speed; return true; },
  playState: function () {
    return JSON.stringify({
      playing: !player.paused && !player.ended,
      positionMs: Math.round((player.currentTime || 0) * 1000),
      durationMs: isFinite(player.duration) ? Math.round(player.duration * 1000) : 0,
      file: playFile
    });
  },

  /* 음성 파일 관리 */
  audioSize: function (file) { return (audioMeta[file] || {}).size || 0; },
  audioExists: function (file) { return !!audioMeta[file]; },
  deleteAudio: function (file) {
    delete audioMeta[file]; saveMeta();
    delete blobCache[file];
    if (urlCache[file]) { URL.revokeObjectURL(urlCache[file]); delete urlCache[file]; }
    idbDel('audio', file).catch(function () {});
    return true;
  },
  listAudioFiles: function () {
    return JSON.stringify(Object.keys(audioMeta).map(function (file) {
      return {file: file, size: audioMeta[file].size,
        modifiedMs: audioMeta[file].modifiedMs, durationMs: audioMeta[file].durationMs || 0};
    }));
  },
  storageInfo: function () {
    var bytes = 0, count = 0;
    Object.keys(audioMeta).forEach(function (k) { bytes += audioMeta[k].size || 0; count++; });
    return JSON.stringify({audioCount: count, audioBytes: bytes, modelBytes: 0});
  },

  /* 내보내기 */
  saveExport: function (name, b64, mime) {
    downloadBlob(b64ToBlob(b64, mime), name);
    return JSON.stringify({ok: true, path: '다운로드/' + name});
  },
  shareExport: function (name, b64, mime) {
    shareBlob(b64ToBlob(b64, mime), name, mime);
    return JSON.stringify({ok: true, path: name});
  },

  /* 백업 zip */
  createBackup: function (json, includeAudio) {
    buildBackupZip(json, includeAudio).then(function (blob) {
      shareBlob(blob, '강의새김-백업.zip', 'application/zip');
    }).catch(function () {});
    return JSON.stringify({ok: true});
  },
  importBackup: function () {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.zip,application/zip';
    input.onchange = function () {
      var f = input.files && input.files[0];
      if (!f) { if (window.__backupImported) window.__backupImported(null); return; }
      f.arrayBuffer().then(parseBackupZip).then(function (json) {
        if (window.__backupImported) window.__backupImported(json);
      }).catch(function () {
        if (window.__backupImported) window.__backupImported(null);
      });
    };
    input.click();
  },

  /* 글꼴 더 받기 */
  downloadFont: function (id, url) {
    function done(ok, ext, err) {
      if (window.__fontDownloaded) window.__fontDownloaded(id, ok, ext || 'woff2', err || '');
    }
    function fetchFont(fontUrl) {
      return fetch(fontUrl).then(function (r) {
        if (!r.ok) throw new Error('다운로드 실패');
        return r.blob();
      }).then(function (blob) {
        if (blob.size < 10000) throw new Error('받은 파일이 너무 작습니다');
        fontUrls[id] = URL.createObjectURL(blob);
        return idbPut('fonts', id, blob);
      });
    }
    var work;
    if (/\.css($|\?)/.test(url)) {
      work = fetch(url).then(function (r) { return r.text(); }).then(function (css) {
        var m = css.match(/url\(['"]?([^'")]+\.woff2?)['"]?\)/);
        if (!m) throw new Error('글꼴 파일 주소를 찾지 못했습니다');
        var rel = m[1];
        var fontUrl = /^https?:/.test(rel) ? rel
          : url.slice(0, url.lastIndexOf('/') + 1) + rel.replace(/^\.\//, '');
        return fetchFont(fontUrl).then(function () {
          return fontUrl.endsWith('.woff2') ? 'woff2' : 'woff';
        });
      });
    } else {
      work = fetchFont(url).then(function () {
        return (url.split('.').pop() || 'ttf').split('?')[0];
      });
    }
    work.then(function (ext) { done(true, ext, ''); })
      .catch(function (e) { done(false, 'woff2', e.message || '다운로드 실패'); });
  },
  deleteFont: function (id) {
    if (fontUrls[id]) { URL.revokeObjectURL(fontUrls[id]); delete fontUrls[id]; }
    idbDel('fonts', id).catch(function () {});
    return true;
  },

  /* Muse 연동 업로드 */
  lectureSyncUpload: function (url, code, payloadJson) {
    fetch(url, {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + code, 'Content-Type': 'application/json'},
      body: payloadJson
    }).then(function (r) {
      return r.json().catch(function () { return null; }).then(function (j) {
        if (window.__lectureSyncResult) {
          window.__lectureSyncResult(JSON.stringify(r.ok && j ? j
            : {ok: false, error: (j && j.error) ||
              '연동에 실패했어요. 주소와 코드를 확인해 주세요. (' + r.status + ')'}));
        }
      });
    }).catch(function () {
      if (window.__lectureSyncResult) {
        window.__lectureSyncResult(JSON.stringify({ok: false,
          error: '연동에 실패했어요. 인터넷 연결과 주소를 확인해 주세요.'}));
      }
    });
  },

  /* 구글드라이브 백업 */
  driveStatus: function () {
    return JSON.stringify({
      connected: !!driveMeta.connected, email: driveEmail,
      auto: driveMeta.auto !== false, lastSyncAt: driveMeta.lastSyncAt || 0,
      status: driveMeta.status || '', webNeedsClientId: !WEB_CLIENT_ID
    });
  },
  driveConnect: function () {
    if (!WEB_CLIENT_ID) {
      driveEvent('error', '아이폰 웹 드라이브 백업은 아직 준비 중이에요. ' +
        '웹용 등록이 끝나면 연결할 수 있습니다. 지금은 데이터 백업 파일로 보관해 주세요.');
      return;
    }
    getDriveToken(true).then(function () {
      driveMeta.connected = true; saveDriveMeta();
      return findDriveBackup();
    }).then(function (existing) {
      if (existing && (!driveMeta.lastSyncAt ||
          new Date(existing.modifiedTime).getTime() > driveMeta.lastSyncAt + 60000)) {
        driveEvent('offerRestore', '드라이브에 기존 백업이 있어요.',
          fmtRemoteTime(existing.modifiedTime));
      } else {
        driveEvent('connected', '드라이브에 연결됐어요.');
      }
    }).catch(function (e) { driveEvent('error', e.message); });
  },
  driveDisconnect: function () {
    driveMeta.connected = false; driveToken = ''; saveDriveMeta();
    return true;
  },
  driveSetAuto: function (on) { driveMeta.auto = !!on; saveDriveMeta(); return true; },
  driveUpload: function (payloadJson, includeAudio, force) {
    if (!WEB_CLIENT_ID) {
      driveEvent('error', '아이폰 웹 드라이브 백업은 아직 준비 중이에요.');
      return;
    }
    getDriveToken(!!force).then(function () { return findDriveBackup(); })
      .then(function (existing) {
        if (existing && !force && driveMeta.lastSyncAt &&
            new Date(existing.modifiedTime).getTime() > driveMeta.lastSyncAt + 60000) {
          driveEvent('conflict', '드라이브 백업이 다른 기기에서 바뀌었어요.',
            fmtRemoteTime(existing.modifiedTime));
          return null;
        }
        return buildBackupZip(payloadJson, includeAudio).then(function (blob) {
          if (existing) {
            return driveFetch('https://www.googleapis.com/upload/drive/v3/files/' +
              existing.id + '?uploadType=media',
              {method: 'PATCH', headers: {'Content-Type': 'application/zip'}, body: blob});
          }
          var boundary = 'lecture-saegim-' + Date.now();
          var meta = JSON.stringify({name: DRIVE_BACKUP_NAME, parents: ['appDataFolder']});
          var body = new Blob([
            '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
            meta + '\r\n--' + boundary + '\r\nContent-Type: application/zip\r\n\r\n',
            blob, '\r\n--' + boundary + '--'], {type: 'multipart/related; boundary=' + boundary});
          return driveFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
            {method: 'POST',
             headers: {'Content-Type': 'multipart/related; boundary=' + boundary}, body: body});
        });
      })
      .then(function (r) {
        if (!r) return;
        driveMeta.lastSyncAt = Date.now(); driveMeta.connected = true; saveDriveMeta();
        driveEvent('uploaded', '드라이브에 백업을 올렸어요.');
      })
      .catch(function (e) { driveEvent('error', e.message); });
  },
  driveDownload: function () {
    if (!WEB_CLIENT_ID) {
      if (window.__driveDownloaded) {
        window.__driveDownloaded(null, '아이폰 웹 드라이브 백업은 아직 준비 중이에요.');
      }
      return;
    }
    getDriveToken(true).then(function () { return findDriveBackup(); })
      .then(function (existing) {
        if (!existing) throw new Error('드라이브에 백업이 없습니다.');
        return driveFetch('https://www.googleapis.com/drive/v3/files/' + existing.id + '?alt=media');
      })
      .then(function (r) { return r.arrayBuffer(); })
      .then(parseBackupZip)
      .then(function (json) {
        if (window.__driveDownloaded) window.__driveDownloaded(json, '');
      })
      .catch(function (e) {
        if (window.__driveDownloaded) window.__driveDownloaded(null, e.message);
      });
  }
};
function fallbackCopy(text) {
  var ta = document.createElement('textarea');
  ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  ta.remove();
}
})();
