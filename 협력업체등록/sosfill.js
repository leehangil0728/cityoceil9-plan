/* 시티오씨엘9단지 Safety Work Plan → S.O.S 입력 도우미
   S.O.S 화면에서 즐겨찾기(⭐ SOS 입력 도우미)를 누르면 이 파일이 불려 옵니다.
   S.O.S는 고치지 않습니다: S.O.S의 ‘작업등록’ 입력칸을 S.O.S 자신의 기능(fillFormFromTask)으로 채우기만 하고,
   저장은 사람이 내용을 확인한 뒤 S.O.S의 [✓ 작업 등록하기]와 S.O.S 비밀번호로 합니다.
   목록은 이 창을 연 당사 화면(시티오씨엘9단지 Safety Work Plan)에서 받고, 등록이 끝나면 당사 화면에 ‘입력 완료’를 알려 줍니다. */
(function () {
  'use strict';
  if (window.__swpFill) { window.__swpFill.show(); return; }
  var ALLOWED = ['https://leehangil0728.github.io', 'http://localhost:8765'];
  var need = ['state', 'fillFormFromTask', 'switchView', 'switchRegisterTab', 'resetTaskForm'];
  var miss = need.filter(function (n) { try { return typeof eval(n) === 'undefined'; } catch (e) { return true; } });
  if (miss.length || !/S\.O\.S/.test(document.title)) { alert('S.O.S 작업등록 화면에서 눌러 주세요.\n(이 화면에서는 입력 도우미를 쓸 수 없습니다)'); return; }

  var queue = [], cur = -1, from = null, watch = null, before = null, snap = null, doneKeys = {};
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var norm = function (s) { return String(s || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)/g, '').replace(/\([^)]*\)/g, '').replace(/[\s()·.,\-]/g, '').toLowerCase(); };

  /* ── 화면(오른쪽 목록) ── */
  var box = document.createElement('div');
  box.id = 'swpFill';
  box.style.cssText = 'position:fixed;right:12px;top:70px;width:340px;max-height:calc(100vh - 90px);overflow:auto;z-index:100000;background:#fff;border:2px solid #1b2a4a;border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.25);font:13.5px/1.45 "Malgun Gothic","Apple SD Gothic Neo",sans-serif;color:#101828';
  document.body.appendChild(box);
  function draw(msg) {
    var h = '<div style="background:#1b2a4a;color:#fff;padding:9px 12px;border-radius:9px 9px 0 0;display:flex;justify-content:space-between;align-items:center"><b>⭐ S.O.S 입력 도우미</b><span><button data-a="min" style="' + bs('#33456b') + '">접기</button> <button data-a="x" style="' + bs('#33456b') + '">닫기</button></span></div><div data-body style="padding:10px 12px">';
    if (msg) h += '<div style="background:#fff7e6;border:1px solid #f5c26b;border-radius:8px;padding:8px;margin-bottom:8px">' + msg + '</div>';
    if (!queue.length) h += '<p style="color:#667085;margin:4px 0 8px">시티오씨엘9단지 Safety Work Plan 당사 화면에서 <b>‘S.O.S 열고 입력 시작’</b>으로 이 창을 열면 목록이 자동으로 들어옵니다.</p><button data-a="clip" style="' + bs('#2f6fde') + '">복사한 목록 붙여넣기</button>';
    else {
      var left = queue.filter(function (q) { return !doneKeys[q.key]; }).length;
      h += '<div style="margin-bottom:6px;color:#475467">' + queue.length + '건 중 <b>' + left + '건</b> 남음 · 채운 뒤 내용을 확인하고 S.O.S의 <b>✓ 작업 등록하기</b>(수정은 <b>✎ 수정 완료</b>)를 누르세요.</div>';
      queue.forEach(function (q, i) {
        var dn = doneKeys[q.key], on = i === cur;
        h += '<div style="border:1px solid ' + (on ? '#2f6fde' : '#e4e7ec') + ';background:' + (dn ? '#f0faf5' : on ? '#eef4ff' : '#fff') + ';border-radius:8px;padding:7px 8px;margin-bottom:6px">' +
          '<div><b>' + (dn ? '✓ ' : on ? '▶ ' : '') + esc(q.label) + '</b>' + (q.mode === 'update' ? ' <span style="color:#b42318;font-weight:700">[수정]</span>' : '') + '</div>' +
          '<div style="color:#667085;font-size:12.5px">' + esc(q.task.date) + ' · ' + esc((q.task.buildings || []).join(',')) + ' · ' + esc((q.task.floors || []).length > 3 ? q.task.floors[0] + '~' + q.task.floors[q.task.floors.length - 1] : (q.task.floors || []).join(',')) + ' · ' + q.task.workers + '명</div>' +
          (q.warn || []).map(function (w) { return '<div style="color:#b54708;font-size:12.5px">· ' + esc(w) + '</div>'; }).join('') +
          (q.dup ? '<div style="color:#b42318;font-size:12.5px">· S.O.S에 같은 날·업체·작업명이 이미 있습니다</div>' : '') +
          (dn ? '' : '<div style="margin-top:5px;display:flex;gap:6px;flex-wrap:wrap"><button data-a="fill" data-i="' + i + '" style="' + bs(on ? '#11845b' : '#2f6fde') + '">' + (on ? '다시 채우기' : '채우기') + '</button>' + (q.dup ? '<button data-a="dup" data-i="' + i + '" style="' + bs('#667085') + '">이미 있음 → 완료로</button>' : '') + '</div>') + '</div>';
      });
      if (!from) h += '<div style="color:#b42318;font-size:12.5px">당사 화면과 연결되지 않아 ‘입력 완료’가 당사 화면에 기록되지 않습니다. 당사 화면의 ‘S.O.S 열고 입력 시작’으로 이 창을 열어 주세요.</div>';
    }
    box.innerHTML = h + '</div>';
  }
  function bs(c) { return 'background:' + c + ';color:#fff;border:0;border-radius:6px;padding:5px 10px;font:inherit;font-size:12.5px;cursor:pointer'; }
  box.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; var a = b.getAttribute('data-a'), i = +b.getAttribute('data-i');
    if (a === 'x') { stop(); box.remove(); delete window.__swpFill; window.removeEventListener('message', onMsg); return; }
    if (a === 'min') { var bd = box.querySelector('[data-body]'); bd.style.display = bd.style.display === 'none' ? '' : 'none'; return; }
    if (a === 'fill') { fill(i); return; }
    if (a === 'dup') { var q = queue[i]; finish(q, q.dup); return; }
    if (a === 'clip') {
      navigator.clipboard.readText().then(function (t) { var j = JSON.parse(t); if (!j || !j.swpSos || !Array.isArray(j.items)) throw 0; load(j.items, null); })
        .catch(function () { draw('복사된 목록이 없습니다. 당사 화면에서 ‘S.O.S 열고 입력 시작’을 다시 눌러 주세요.'); });
    }
  });

  /* ── 목록 받기: 이 창을 연 당사 화면에 요청 ── */
  function onMsg(e) {
    if (ALLOWED.indexOf(e.origin) < 0 || !e.data || e.data.t !== 'swp-queue' || !Array.isArray(e.data.items)) return;
    load(e.data.items, e.origin);
  }
  window.addEventListener('message', onMsg);
  function load(items, origin) {
    from = origin; queue = items.filter(function (q) { return q && q.task && q.key; });
    queue.forEach(function (q) { q.task.company = coName(q.task.company); var d = findDup(q); if (q.mode === 'new' && d) q.dup = d; });
    cur = -1; draw(queue.length ? null : '넣을 작업이 없습니다(모두 입력 완료).');
    var first = queue.findIndex(function (q) { return !doneKeys[q.key] && !q.dup; }); if (first >= 0) fill(first);
  }
  function hello() { if (window.opener) ALLOWED.forEach(function (o) { try { window.opener.postMessage({ t: 'swp-hello' }, o); } catch (e) {} }); }

  /* S.O.S에 이미 쓰는 업체명 표기가 있으면 그 표기로(띄어쓰기·(주) 차이 맞춤) */
  function coName(n) {
    var names = [];
    try { names = Array.from(document.querySelectorAll('#dl_company option')).map(function (o) { return o.value; }); } catch (e) {}
    try { state.tasks.forEach(function (t) { if (t.company) names.push(t.company); }); } catch (e) {}
    var m = names.find(function (x) { return norm(x) === norm(n); });
    return m || n;
  }
  function findDup(q) { try { var t = state.tasks.find(function (t) { return t.date === q.task.date && norm(t.company) === norm(q.task.company) && String(t.taskName || '').trim() === String(q.task.taskName || '').trim(); }); return t ? t.id : null; } catch (e) { return null; } }
  function pickStaff(id, name) {   // 관리감독자·안전관리자(HDC): S.O.S 목록에서 같은 이름을 골라 줌
    var el = document.getElementById(id); if (!el || !name) return;
    if (el.value === name) return;
    var base = norm(name), o = Array.from(el.options).find(function (o) { return o.value && (norm(o.value) === base || norm(o.value).indexOf(base) === 0 || base.indexOf(norm(o.value)) === 0); });
    if (o) el.value = o.value;
  }

  /* ── 채우기 ── */
  function fill(i) {
    var q = queue[i]; if (!q) return; stop(); cur = i;
    switchView('register'); switchRegisterTab('task');
    if (q.mode === 'update' && q.sosId && state.tasks.some(function (t) { return t.id === q.sosId; })) {
      if (typeof editTask !== 'function') { draw('이 S.O.S 버전에는 수정 기능을 찾지 못했습니다.'); return; }
      editTask(q.sosId);   // 잠긴 고위험 작업이면 S.O.S가 관리자 비밀번호를 물음 → 입력 후 채움
      var tries = 0, wait = setInterval(function () {
        if (state.editingTaskId === q.sosId) { clearInterval(wait); put(q); snap = JSON.stringify(state.tasks.find(function (t) { return t.id === q.sosId; })); watchDone(q); }
        else if (++tries > 600) clearInterval(wait);
      }, 300);
      draw(); return;
    }
    if (q.mode === 'update') q.mode = 'new';   // S.O.S에서 지워진 작업이면 새로 등록
    if (state.editingTaskId) resetTaskForm();
    put(q);
    before = {}; state.tasks.forEach(function (t) { before[t.id] = 1; });
    watchDone(q); draw();
  }
  function put(q) {
    fillFormFromTask(JSON.parse(JSON.stringify(q.task)));
    pickStaff('f_supervisorhdc', q.task.supervisorHDC); pickStaff('f_safetymanager', q.task.safetyManagerHDC);
    try { document.getElementById('taskForm').scrollIntoView({ block: 'start' }); } catch (e) {}
  }
  /* 등록·수정이 끝났는지 S.O.S 목록을 지켜보다가 끝나면 당사 화면에 알리고 다음 작업을 채움 */
  function watchDone(q) {
    watch = setInterval(function () {
      var t = null;
      if (q.mode === 'update') { var x = state.tasks.find(function (t) { return t.id === q.sosId; }); if (x && state.editingTaskId !== q.sosId && JSON.stringify(x) !== snap) t = x; }
      else t = state.tasks.find(function (t) { return !before[t.id] && t.date === q.task.date && norm(t.company) === norm(q.task.company); });
      if (t) finish(q, t.id);
    }, 700);
  }
  function stop() { if (watch) clearInterval(watch); watch = null; }
  function finish(q, id) {
    stop(); doneKeys[q.key] = 1;
    if (from && window.opener) try { window.opener.postMessage({ t: 'swp-done', key: q.key, sosId: id, sig: q.sig }, from); } catch (e) {}
    var next = queue.findIndex(function (x) { return !doneKeys[x.key] && !x.dup; });
    cur = -1; draw(next < 0 ? (queue.every(function (x) { return doneKeys[x.key]; }) ? '✓ 모두 넣었습니다. 이 창은 닫아도 됩니다.' : '남은 작업은 S.O.S에 같은 작업이 이미 있는 것입니다. 확인 후 골라 주세요.') : null);
    if (next >= 0) setTimeout(function () { fill(next); }, 900);
  }

  window.__swpFill = { show: function () { box.style.display = ''; if (!queue.length) hello(); } };
  draw('당사 화면에서 목록을 받는 중…');
  hello();
  setTimeout(function () { if (!queue.length) draw(window.opener ? '당사 화면에서 목록을 받지 못했습니다. 당사 화면이 열려 있는지 확인하세요.' : null); }, 2500);
})();
