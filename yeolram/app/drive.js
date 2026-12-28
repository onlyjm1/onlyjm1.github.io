/* 열람회장 웹 구글드라이브 연동 (웹 v1.1부터 켜짐).
   drive.file 권한으로 본인 드라이브의 「열람회장문서창고」 폴더만 쓴다.
   웹 애플리케이션 OAuth 클라이언트 등록 완료(yeolram 프로젝트,
   승인된 자바스크립트 원본: https://onlyjm1.github.io).
   클라이언트 ID는 비밀 값이 아니다. 보안 비밀번호는 웹에서 쓰지 않는다. */
(function (global) {
  'use strict';
  var WEB_CLIENT_ID = '676313385945-54iuj31l1ff7ppj8dmd51br6rrq2hau0.apps.googleusercontent.com';
  var SCOPE = 'https://www.googleapis.com/auth/drive.file';
  var FOLDER = '열람회장문서창고';
  var tokenClient = null, accessToken = null, tokenExpiry = 0;

  function ready() { return !!WEB_CLIENT_ID; }

  function loadGis() {
    return new Promise(function (resolve, reject) {
      if (global.google && google.accounts && google.accounts.oauth2) return resolve();
      var s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.onload = resolve;
      s.onerror = function () { reject(new Error('구글 연결 부품을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
      document.head.appendChild(s);
    });
  }
  function getToken(interactive) {
    if (!ready()) return Promise.reject(new Error('구글드라이브 연결을 사용할 수 없어요'));
    if (accessToken && Date.now() < tokenExpiry - 60000)
      return Promise.resolve(accessToken);
    return loadGis().then(function () {
      return new Promise(function (resolve, reject) {
        if (!tokenClient) {
          tokenClient = google.accounts.oauth2.initTokenClient({
            client_id: WEB_CLIENT_ID, scope: SCOPE,
            callback: function () {}, error_callback: function () {}
          });
        }
        tokenClient.callback = function (resp) {
          if (resp && resp.access_token) {
            accessToken = resp.access_token;
            tokenExpiry = Date.now() + (resp.expires_in || 3600) * 1000;
            try { localStorage.setItem('yr.driveConnected', '1'); } catch (e) {}
            resolve(accessToken);
          } else reject(new Error('구글 계정 연결이 취소됐습니다.'));
        };
        tokenClient.error_callback = function () {
          reject(new Error('구글 계정 연결에 실패했습니다. 다시 눌러 보세요.'));
        };
        tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
      });
    });
  }
  function api(path, opts) {
    return getToken(false).then(function (tok) {
      opts = opts || {};
      opts.headers = Object.assign({ Authorization: 'Bearer ' + tok }, opts.headers || {});
      return fetch('https://www.googleapis.com' + path, opts).then(function (r) {
        if (!r.ok) throw new Error('구글드라이브 요청 실패 (' + r.status + ')');
        return r;
      });
    });
  }
  var folderCache = {};
  function ensureFolder(name, parentId) {
    var key = (parentId || 'root') + '/' + name;
    if (folderCache[key]) return Promise.resolve(folderCache[key]);
    var q = "name='" + name.replace(/'/g, "\\'") +
      "' and mimeType='application/vnd.google-apps.folder' and trashed=false" +
      (parentId ? " and '" + parentId + "' in parents" : '');
    return api('/drive/v3/files?q=' + encodeURIComponent(q) + '&fields=files(id,name)')
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (j.files && j.files.length) {
          folderCache[key] = j.files[0].id;
          return j.files[0].id;
        }
        var meta = { name: name, mimeType: 'application/vnd.google-apps.folder' };
        if (parentId) meta.parents = [parentId];
        return api('/drive/v3/files?fields=id', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(meta)
        }).then(function (r) { return r.json(); }).then(function (j2) {
          folderCache[key] = j2.id;
          return j2.id;
        });
      });
  }
  /* sub: '원본'|'메모본'|'묶은PDF'|'스캔' 등 분류 폴더 (없으면 창고 바로 아래) */
  function upload(blob, name, sub) {
    return ensureFolder(FOLDER).then(function (rootId) {
      return sub ? ensureFolder(sub, rootId) : rootId;
    }).then(function (parentId) {
      var meta = { name: name, parents: [parentId] };
      var form = new FormData();
      form.append('metadata', new Blob([JSON.stringify(meta)], { type: 'application/json' }));
      form.append('file', blob);
      return api('/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
        method: 'POST', body: form
      }).then(function (r) { return r.json(); });
    });
  }
  function list() {
    /* 창고 폴더를 먼저 보장한 뒤, 분류 폴더(메모본·묶은PDF·스캔) 안 파일까지
       함께 보여 준다. drive.file 권한이라 이 앱이 만든 파일만 조회된다. */
    return ensureFolder(FOLDER).then(function () {
      var q = "trashed=false and mimeType!='application/vnd.google-apps.folder'";
      return api('/drive/v3/files?q=' + encodeURIComponent(q) +
        '&fields=files(id,name,mimeType,modifiedTime,size,parents)' +
        '&orderBy=modifiedTime desc&pageSize=100')
        .then(function (r) { return r.json(); })
        .then(function (j) { return j.files || []; });
    });
  }
  function download(id) {
    return api('/drive/v3/files/' + id + '?alt=media')
      .then(function (r) { return r.arrayBuffer(); });
  }
  function disconnect() {
    var tok = accessToken;
    accessToken = null; tokenExpiry = 0; folderCache = {};
    try { localStorage.removeItem('yr.driveConnected'); } catch (e) {}
    if (tok && global.google && google.accounts && google.accounts.oauth2)
      google.accounts.oauth2.revoke(tok, function () {});
  }
  function wasConnected() {
    try { return localStorage.getItem('yr.driveConnected') === '1'; } catch (e) { return false; }
  }

  global.YeolramDrive = {
    ready: ready, FOLDER: FOLDER,
    preload: function () { if (ready()) loadGis().catch(function () {}); },
    connect: function () {
      return getToken(true).then(function (tok) {
        return ensureFolder(FOLDER).then(function () { return tok; });
      });
    },
    upload: upload, list: list, download: download,
    disconnect: disconnect, wasConnected: wasConnected
  };
})(window);
