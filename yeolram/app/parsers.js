/* 열람회장 웹 경량 파서 — 안드로이드 Parsers.kt 포팅.
   DOCX/XLSX/PPTX/HWPX(폴백)/EPUB/CSV/TXT/XML을 zip+xml로 읽어 HTML로 그린다.
   전부 기기 안에서 처리하고 서버로 보내지 않는다. */
(function (global) {
  'use strict';
  var HTML_EXTS = ['docx', 'xlsx', 'pptx', 'hwpx', 'epub', 'csv', 'txt', 'md', 'xml', 'log'];
  var SUPPORTED = ['pdf', 'hwp', 'hwpx', 'docx', 'xlsx', 'pptx', 'doc', 'xls', 'ppt',
    'epub', 'zip', 'txt', 'md', 'csv', 'xml', 'log',
    'jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic', 'heif'];

  function extOf(name) {
    var i = String(name || '').lastIndexOf('.');
    return i < 0 ? '' : name.slice(i + 1).toLowerCase().trim();
  }
  function kindOf(ext) {
    switch (ext) {
      case 'pdf': return 'PDF';
      case 'hwp': case 'hwpx': return '한글';
      case 'docx': case 'doc': return '워드';
      case 'xlsx': case 'xls': case 'csv': return '엑셀';
      case 'pptx': case 'ppt': return '발표';
      case 'epub': return '전자책';
      case 'zip': return '압축';
      case 'jpg': case 'jpeg': case 'png': case 'gif': case 'webp':
      case 'bmp': case 'heic': case 'heif': return '사진';
      case 'xml': return '증빙';
      default: return '문서';
    }
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function decodeText(bytes) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (u8.length >= 3 && u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF)
      return new TextDecoder('utf-8').decode(u8.slice(3));
    if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE)
      return new TextDecoder('utf-16le').decode(u8.slice(2));
    var utf = new TextDecoder('utf-8').decode(u8);
    var bad = (utf.match(/\uFFFD/g) || []).length;
    if (bad > utf.length / 50 + 2) {
      try { return new TextDecoder('euc-kr').decode(u8); } catch (e) { /* 무시 */ }
    }
    return utf;
  }
  function unzip(bytes) {
    return global.JSZip.loadAsync(bytes).then(function (zip) {
      var files = {}, jobs = [], total = 0;
      zip.forEach(function (path, entry) {
        if (entry.dir) return;
        jobs.push(entry.async('uint8array').then(function (data) {
          total += data.length;
          if (total <= 300 * 1024 * 1024) files[path] = data;
        }));
      });
      return Promise.all(jobs).then(function () { return files; });
    });
  }
  function parseXml(data) {
    var doc = new DOMParser().parseFromString(decodeText(data), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('xml parse');
    return doc;
  }
  function local(node) {
    return node.localName || String(node.nodeName).split(':').pop();
  }
  function children(el, name) {
    var out = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var n = el.childNodes[i];
      if (n.nodeType === 1 && local(n) === name) out.push(n);
    }
    return out;
  }
  function descendants(el, name) {
    var out = [];
    (function walk(n) {
      for (var i = 0; i < n.childNodes.length; i++) {
        var c = n.childNodes[i];
        if (c.nodeType === 1) {
          if (local(c) === name) out.push(c);
          walk(c);
        }
      }
    })(el);
    return out;
  }
  function attr(el, name) {
    if (!el.attributes) return '';
    for (var i = 0; i < el.attributes.length; i++) {
      var a = el.attributes[i];
      if ((a.localName || a.name.split(':').pop()) === name) return a.value;
    }
    return '';
  }
  function rels(files, path) {
    var out = {};
    if (!files[path]) return out;
    var doc = parseXml(files[path]);
    descendants(doc.documentElement, 'Relationship').forEach(function (el) {
      out[attr(el, 'Id')] = attr(el, 'Target');
    });
    return out;
  }
  function imgTag(data, name) {
    if (!data || data.length > 8 * 1024 * 1024) return '';
    var mime = { png: 'image/png', gif: 'image/gif', webp: 'image/webp' }[extOf(name)] || 'image/jpeg';
    var bin = '', CH = 0x8000;
    for (var i = 0; i < data.length; i += CH)
      bin += String.fromCharCode.apply(null, data.subarray(i, i + CH));
    return '<img src="data:' + mime + ';base64,' + btoa(bin) + '">';
  }
  function textsOf(el, name) {
    return descendants(el, name || 't').map(function (n) { return n.textContent; }).join('');
  }

  function docx(files) {
    if (!files['word/document.xml']) throw new Error('no doc');
    var doc = parseXml(files['word/document.xml']);
    var rel = rels(files, 'word/_rels/document.xml.rels');
    var body = descendants(doc.documentElement, 'body')[0] || doc.documentElement;
    var html = '', text = '';
    function paraHtml(p) {
      var sb = '';
      (function walk(n) {
        for (var i = 0; i < n.childNodes.length; i++) {
          var c = n.childNodes[i];
          if (c.nodeType !== 1) continue;
          var ln = local(c);
          if (ln === 't') sb += esc(c.textContent);
          else if (ln === 'tab') sb += '&nbsp;&nbsp;&nbsp;';
          else if (ln === 'br' || ln === 'cr') sb += '<br>';
          else if (ln === 'blip') {
            var target = rel[attr(c, 'embed')] || '';
            var path = target.charAt(0) === '/' ? target.slice(1)
              : 'word/' + target.replace(/^\.\//, '');
            sb += imgTag(files[path], path);
          } else walk(c);
        }
      })(p);
      return sb;
    }
    for (var i = 0; i < body.childNodes.length; i++) {
      var child = body.childNodes[i];
      if (child.nodeType !== 1) continue;
      if (local(child) === 'p') {
        var h = paraHtml(child), t = textsOf(child);
        if (h.trim()) html += '<p>' + h + '</p>';
        if (t.trim()) text += t + '\n';
      } else if (local(child) === 'tbl') {
        html += '<table>';
        children(child, 'tr').forEach(function (tr) {
          html += '<tr>';
          children(tr, 'tc').forEach(function (tc) {
            html += '<td>' + descendants(tc, 'p').map(paraHtml).join('<br>') + '</td>';
            text += textsOf(tc) + '\t';
          });
          html += '</tr>'; text += '\n';
        });
        html += '</table>';
      }
    }
    return { html: html, text: text };
  }

  function xlsx(files) {
    var shared = [];
    if (files['xl/sharedStrings.xml']) {
      var sdoc = parseXml(files['xl/sharedStrings.xml']);
      descendants(sdoc.documentElement, 'si').forEach(function (si) {
        shared.push(textsOf(si));
      });
    }
    if (!files['xl/workbook.xml']) throw new Error('no wb');
    var wb = parseXml(files['xl/workbook.xml']);
    var wbRels = rels(files, 'xl/_rels/workbook.xml.rels');
    var sheets = descendants(wb.documentElement, 'sheet').map(function (sh) {
      var target = wbRels[attr(sh, 'id')] || '';
      if (target.indexOf('xl/') !== 0) target = 'xl/' + target.replace(/^\//, '');
      return { name: attr(sh, 'name'), path: target };
    });
    var html = '<div class="sheetbar">', text = '';
    sheets.forEach(function (s, i) {
      html += '<a href="#sheet' + i + '">' + esc(s.name) + '</a>';
    });
    html += '</div>';
    sheets.forEach(function (s, si) {
      html += '<h2 id="sheet' + si + '">' + esc(s.name) + '</h2>';
      text += '[' + s.name + ']\n';
      if (!files[s.path]) return;
      var doc = parseXml(files[s.path]);
      html += '<table>';
      descendants(doc.documentElement, 'row').slice(0, 2000).forEach(function (row) {
        html += '<tr>';
        children(row, 'c').slice(0, 60).forEach(function (c) {
          var type = attr(c, 't');
          var vEl = children(c, 'v')[0];
          var v = vEl ? vEl.textContent : '';
          var value = type === 's' ? (shared[parseInt(v, 10)] || '')
            : type === 'inlineStr' ? textsOf(c)
            : type === 'b' ? (v === '1' ? 'TRUE' : 'FALSE') : v;
          html += '<td>' + esc(value) + '</td>';
          text += value + '\t';
        });
        html += '</tr>'; text += '\n';
      });
      html += '</table>';
    });
    return { html: html, text: text };
  }

  function pptx(files) {
    var paths = Object.keys(files).filter(function (p) {
      return p.indexOf('ppt/slides/slide') === 0 && /\.xml$/.test(p);
    }).sort(function (a, b) {
      return (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0);
    });
    var html = '', text = '';
    paths.forEach(function (path, idx) {
      var doc = parseXml(files[path]);
      var rel = rels(files, 'ppt/slides/_rels/' + path.split('/').pop() + '.rels');
      html += '<div class="slide"><div class="no">슬라이드 ' + (idx + 1) + '</div>';
      text += '[슬라이드 ' + (idx + 1) + ']\n';
      descendants(doc.documentElement, 'p').forEach(function (p) {
        var t = textsOf(p);
        if (t.trim()) { html += '<p>' + esc(t) + '</p>'; text += t + '\n'; }
      });
      descendants(doc.documentElement, 'blip').forEach(function (blip) {
        var target = rel[attr(blip, 'embed')];
        if (!target) return;
        var imgPath = 'ppt/' + target.replace(/^\.\.\//, '').replace(/^\.\//, '');
        html += imgTag(files[imgPath], imgPath);
      });
      html += '</div>';
    });
    return { html: html, text: text };
  }

  function hwpx(files) {
    var sections = Object.keys(files).filter(function (p) {
      return /section/i.test(p) && /\.xml$/i.test(p);
    }).sort();
    var html = '', text = '';
    sections.forEach(function (path) {
      var doc = parseXml(files[path]);
      (function walk(el) {
        for (var i = 0; i < el.childNodes.length; i++) {
          var child = el.childNodes[i];
          if (child.nodeType !== 1) continue;
          var ln = local(child);
          if (ln === 'tbl') {
            html += '<table>';
            descendants(child, 'tr').forEach(function (tr) {
              if (tr.parentNode !== child &&
                  !(tr.parentNode && local(tr.parentNode) === 'tbl')) return;
              html += '<tr>';
              children(tr, 'tc').forEach(function (tc) {
                var cellText = descendants(tc, 't').map(function (n) {
                  return n.textContent;
                }).join(' ');
                html += '<td>' + esc(cellText) + '</td>';
                text += cellText + '\t';
              });
              html += '</tr>'; text += '\n';
            });
            html += '</table>';
          } else if (ln === 'p') {
            var anc = child.parentNode, inTbl = false;
            while (anc) {
              if (anc.nodeType === 1 && local(anc) === 'tbl') { inTbl = true; break; }
              anc = anc.parentNode;
            }
            if (!inTbl) {
              var t = textsOf(child);
              if (t.trim()) { html += '<p>' + esc(t) + '</p>'; text += t + '\n'; }
            }
          } else walk(child);
        }
      })(doc.documentElement);
    });
    if (!html) throw new Error('empty hwpx');
    return { html: html, text: text };
  }

  function epub(files) {
    if (!files['META-INF/container.xml']) throw new Error('no container');
    var container = parseXml(files['META-INF/container.xml']);
    var rf = descendants(container.documentElement, 'rootfile')[0];
    var rootfile = rf ? attr(rf, 'full-path') : '';
    if (!rootfile || !files[rootfile]) throw new Error('no opf');
    var opf = parseXml(files[rootfile]);
    var base = rootfile.indexOf('/') >= 0 ? rootfile.slice(0, rootfile.lastIndexOf('/')) : '';
    var manifest = {};
    descendants(opf.documentElement, 'item').forEach(function (item) {
      manifest[attr(item, 'id')] = attr(item, 'href');
    });
    var titleEl = descendants(opf.documentElement, 'title')[0];
    var title = titleEl ? titleEl.textContent : '';
    var html = title ? '<h1>' + esc(title) + '</h1>' : '', text = title + '\n';
    descendants(opf.documentElement, 'itemref').forEach(function (ref) {
      var href = manifest[attr(ref, 'idref')];
      if (!href) return;
      var path = base ? base + '/' + href : href;
      var data = files[path] || files[href];
      if (!data) return;
      var raw = decodeText(data);
      var m = raw.match(/<body[^>]*>([\s\S]*)<\/body>/i);
      var cleaned = (m ? m[1] : raw)
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
        .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
        .replace(/href\s*=\s*"javascript:[^"]*"/gi, 'href="#"');
      html += cleaned + '<hr>';
      text += cleaned.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ') + '\n';
    });
    return { html: html, text: text };
  }

  function parseCsv(raw) {
    var rows = [], row = [], cell = '', inQuote = false, i, ch;
    for (i = 0; i < raw.length; i++) {
      ch = raw[i];
      if (inQuote && ch === '"' && raw[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') inQuote = !inQuote;
      else if (!inQuote && ch === ',') { row.push(cell); cell = ''; }
      else if (!inQuote && (ch === '\n' || ch === '\r')) {
        if (ch === '\r' && raw[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.some(function (c) { return c.trim(); })) rows.push(row);
        row = [];
      } else cell += ch;
    }
    row.push(cell);
    if (row.some(function (c) { return c.trim(); })) rows.push(row);
    return rows;
  }
  function csv(bytes) {
    var raw = decodeText(bytes);
    var rows = parseCsv(raw);
    var html = '<table>';
    rows.slice(0, 2000).forEach(function (r, i) {
      html += '<tr>';
      r.slice(0, 60).forEach(function (c) {
        var tag = i === 0 ? 'th' : 'td';
        html += '<' + tag + '>' + esc(c) + '</' + tag + '>';
      });
      html += '</tr>';
    });
    return { html: html + '</table>', text: raw };
  }

  var XML_LABELS = {
    IssueID: '승인번호', IssueDateTime: '발행일시', InvoicerParty: '공급자',
    InvoiceeParty: '공급받는자', NameText: '상호/이름', ID: '사업자번호',
    SpecifiedOrganization: '사업자', TaxRegistrationID: '사업자등록번호',
    PersonNameText: '대표자', LineOneText: '주소', ChargeTotalAmount: '합계금액',
    TaxTotalAmount: '세액 합계', GrandTotalAmount: '총 합계',
    DescriptionText: '품목', InvoiceAmount: '공급가액', CalculatedAmount: '세액',
    TaxTypeCode: '과세유형', PurposeCode: '영수/청구', TypeCode: '종류',
    ReferencedDocument: '참조문서', TradeLineItem: '품목 항목',
    SequenceNumeric: '순번', ChargeableUnitQuantity: '수량',
    UnitPrice: '단가', PurchaseExpiryDateTime: '작성일자'
  };
  function xmlDoc(bytes) {
    var doc = parseXml(bytes);
    var html = '', text = '';
    var isTax = descendants(doc.documentElement, 'TaxInvoice').length > 0 ||
      /TaxInvoice/i.test(local(doc.documentElement));
    if (isTax) html += '<h1>전자세금계산서</h1>';
    html += '<table class="kv">';
    (function walk(el, depth) {
      var kids = [];
      for (var i = 0; i < el.childNodes.length; i++)
        if (el.childNodes[i].nodeType === 1) kids.push(el.childNodes[i]);
      if (!kids.length) {
        var v = el.textContent.trim();
        if (v) {
          var label = XML_LABELS[local(el)] || local(el);
          html += '<tr><td>' + esc(label) + '</td><td>' + esc(v) + '</td></tr>';
          text += label + ': ' + v + '\n';
        }
      } else {
        var lab = XML_LABELS[local(el)];
        if (lab && depth > 0) {
          html += '<tr><td colspan="2" style="background:#16263f;color:#f7f1df;font-weight:800">' +
            esc(lab) + '</td></tr>';
          text += '[' + lab + ']\n';
        }
        kids.forEach(function (k) { walk(k, depth + 1); });
      }
    })(doc.documentElement, 0);
    return { html: html + '</table>', text: text };
  }

  /* bytes: Uint8Array/ArrayBuffer → Promise<{html,text}> */
  function render(bytes, ext) {
    var u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var job;
    switch (ext) {
      case 'docx': job = unzip(u8).then(docx); break;
      case 'xlsx': job = unzip(u8).then(xlsx); break;
      case 'pptx': job = unzip(u8).then(pptx); break;
      case 'hwpx': job = unzip(u8).then(hwpx); break;
      case 'epub': job = unzip(u8).then(epub); break;
      case 'csv': job = Promise.resolve().then(function () { return csv(u8); }); break;
      case 'xml': job = Promise.resolve().then(function () { return xmlDoc(u8); }); break;
      default:
        job = Promise.resolve().then(function () {
          var t = decodeText(u8);
          return { html: '<pre>' + esc(t) + '</pre>', text: t };
        });
    }
    return job.catch(function () {
      var msg = '이 문서를 여는 데 문제가 생겼어요. 파일이 손상됐거나 비밀번호가 걸려 있을 수 있습니다.';
      return { html: '<p>' + esc(msg) + '</p>', text: '', error: true };
    });
  }

  global.YeolramParsers = {
    HTML_EXTS: HTML_EXTS, SUPPORTED: SUPPORTED, extOf: extOf, kindOf: kindOf,
    esc: esc, decodeText: decodeText, unzip: unzip, render: render, parseCsv: parseCsv
  };
})(window);
