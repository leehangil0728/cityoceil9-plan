/* 시티오 Safety Work Plan — 당사 ‘휴게관리’ 탭
   근로자가 휴게실 입실·퇴실 QR을 찍은 기록(rest.html → Firebase rest/)을 기간·이름·업체로 찾아
   근로자별 휴게 횟수·총 휴게시간·휴게실별 이용을 보여 줌. 미퇴실 기록은 퇴실 시각을 넣어 고침. 휴게실 관리·QR 인쇄.
   저장 위치: rest/rooms/{코드} · rest/workers/{uid} · rest/log/{입실 날짜}/{uid}/{id} = { room, rn, in, out, st, n, co, tr, age, p4 } */
(function () {
'use strict';
const { U, DB } = SP;
const STALE_H = 12, MAX_DAYS = 93;
const ST = { open: ['휴게중', '#0b6bcb', '#e6effc'], done: ['완료', '#11845b', '#e4f4ec'], fixed: ['관리자수정', '#4b2390', '#efe8fb'], missing: ['미퇴실', '#b42318', '#fdecea'] };
const today = () => U.iso(new Date());
const kst = t => new Date(t + 9 * 3600000).toISOString();
const hm = t => t ? kst(t).slice(11, 16) : '';
const fmtMin = m => { m = Math.max(0, Math.round(Number(m) || 0)); const h = Math.floor(m / 60), r = m % 60; return h ? `${h}시간 ${r}분` : `${r}분`; };
const pkey = r => `${r.n || ''}|${r.p4 || ''}`;
const stOf = r => r.st === 'open' && Date.now() - r.in > STALE_H * 3600000 ? 'missing' : r.st;   // 12시간 넘게 퇴실이 없으면 미퇴실로 봄
const minOf = r => (r.st === 'done' || r.st === 'fixed') && r.out ? Math.max(0, (r.out - r.in) / 60000) : 0;
const tag = s => { const x = ST[s] || [s, '#667085', '#f2f4f7']; return `<span class="tag" style="background:${x[2]};color:${x[1]}">${x[0]}</span>`; };

let view = 'find', from = today(), to = today(), q = '', co = '', sort = { k: 'total', dir: -1 }, selP = null, showNone = false;
let logs = [], loadedKey = '', loading = false, workers = null, rooms = {}, unRooms = null, me = null, rerender = () => {};

function days(a, b) { const out = []; for (let d = a; d <= b && out.length < MAX_DAYS; d = U.addDays(d, 1)) out.push(d); return out; }
async function load(force) {
  const key = from + '~' + to;
  if (!force && key === loadedKey) return;
  loading = true; rerender();
  try {
    const ds = days(from, to), got = await Promise.all(ds.map(d => DB.get('rest/log/' + d)));
    logs = [];
    got.forEach((byUid, i) => Object.entries(byUid || {}).forEach(([uid, recs]) => Object.entries(recs || {}).forEach(([id, r]) => { if (r && r.in) logs.push({ ...r, co: SP.CoPick.canon(r.co), d: ds[i], uid, id }); })));
    loadedKey = key;
    if (showNone) workers = await DB.get('rest/workers') || {};
  } catch (e) { U.toast('불러오지 못했습니다: ' + e.message); }
  loading = false; rerender();
}

/* 근로자별로 모으기(이름+휴대폰 뒷자리가 같으면 같은 사람 — 휴대폰을 바꿔도 이어짐) */
function people() {
  const m = {};
  logs.forEach(r => {
    const k = pkey(r), p = m[k] || (m[k] = { k, n: r.n, p4: r.p4, co: r.co, tr: r.tr, age: r.age, recs: [], total: 0, cnt: 0, open: 0, miss: 0, rooms: {}, days: new Set(), last: 0 });
    if (r.in > p.last) { p.last = r.in; p.co = r.co; p.tr = r.tr; p.age = r.age; }
    p.recs.push(r); p.days.add(r.d);
    const s = stOf(r), mn = minOf(r);
    if (s === 'done' || s === 'fixed') { p.total += mn; p.cnt++; const x = p.rooms[r.rn || r.room] || (p.rooms[r.rn || r.room] = { c: 0, m: 0 }); x.c++; x.m += mn; }
    else if (s === 'open') p.open++; else p.miss++;
  });
  if (showNone && workers) Object.values(workers).forEach(w => { const k = `${w.name}|${w.phone4}`; if (!m[k]) m[k] = { k, n: w.name, p4: w.phone4, co: w.company, tr: w.trade, age: w.birthYear ? Number(from.slice(0, 4)) - w.birthYear : '', recs: [], total: 0, cnt: 0, open: 0, miss: 0, rooms: {}, days: new Set(), last: 0, none: true }; });
  let list = Object.values(m);
  const qq = q.trim().toLowerCase();
  if (qq) list = list.filter(p => [p.n, p.co, p.tr, p.p4].some(v => String(v || '').toLowerCase().includes(qq)));
  if (co) list = list.filter(p => p.co === co);
  const val = { total: p => p.total, cnt: p => p.cnt, avg: p => p.days.size ? p.total / p.days.size : 0, n: p => p.n || '', co: p => p.co || '', miss: p => p.miss + p.open, days: p => p.days.size };
  const f = val[sort.k] || val.total;
  list.sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'string' ? x.localeCompare(y, 'ko') : x - y) * sort.dir || (a.n || '').localeCompare(b.n || '', 'ko'); });
  return list;
}

function render(main, ctx) {
  me = ctx.me; rerender = ctx.rerender;
  if (!unRooms) { unRooms = true; let first = true; DB.watch('rest/rooms', v => { rooms = v || {}; if (!first && ctx.isOn()) rerender(); }); first = false; }   // 처음 한 번은 지금 그리는 중이라 다시 그리지 않음
  const sub = `<div class="chips" style="margin-bottom:10px"><button type="button" data-rview="find" class="${view === 'find' ? 'on' : ''}">휴게시간 조회</button><button type="button" data-rview="rooms" class="${view === 'rooms' ? 'on' : ''}">휴게실 · QR</button></div>`;
  if (view === 'rooms') { main.innerHTML = sub + roomsHtml(); return; }
  if (from + '~' + to !== loadedKey && !loading) load();
  const list = people(), cos = [...new Set(logs.map(r => r.co).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const shown = list.filter(p => !p.none), allRecs = shown.flatMap(p => p.recs);
  const tot = shown.reduce((s, p) => s + p.total, 0), cnt = shown.reduce((s, p) => s + p.cnt, 0);
  const openNow = logs.filter(r => stOf(r) === 'open'), miss = logs.filter(r => stOf(r) === 'missing');
  const kpi = (v, l, c) => `<div class="kpi"><b${c ? ` style="color:${c}"` : ''}>${v}</b>${l}</div>`;
  const th = (k, l) => `<th data-rsort="${k}" style="cursor:pointer;white-space:nowrap">${l}${sort.k === k ? (sort.dir < 0 ? ' ▼' : ' ▲') : ''}</th>`;
  const quick = [['오늘', today(), today()], ['어제', U.addDays(today(), -1), U.addDays(today(), -1)], ['최근 7일', U.addDays(today(), -6), today()], ['이번 달', today().slice(0, 8) + '01', today()]];
  main.innerHTML = sub + `<div class="card"><h2>휴게시간 조회 <small>근로자가 휴게실 입실·퇴실 QR을 찍은 기록 · 이름+휴대폰 뒷자리가 같으면 같은 사람</small></h2>
    <div class="g"><label>시작일<input type="date" id="rFrom" value="${from}"></label><label>끝날<input type="date" id="rTo" value="${to}"></label>
      <label class="s2">검색<input id="rQ" value="${U.esc(q)}" placeholder="이름 · 업체 · 공종 · 휴대폰 뒷자리"></label>
      <label>업체<select id="rCo"><option value="">전체</option>${cos.map(c => `<option ${c === co ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}</select></label></div>
    <div class="chips sm" style="margin-top:8px;flex-wrap:wrap">${quick.map(([l, a, b]) => `<button type="button" data-rq="${a}|${b}" class="${from === a && to === b ? 'on' : ''}">${l}</button>`).join('')}
      <label class="chk" style="margin-left:6px"><input type="checkbox" id="rNone" ${showNone ? 'checked' : ''}> 기록 없는 등록 근로자도 보기</label></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-rload="1">조회</button><button data-rcsv="sum">근로자별 합계 내려받기</button><button data-rcsv="rec">상세 기록 내려받기</button><button data-cofix="rest" title="근로자가 직접 쓴 업체명을 등록 업체 이름으로 바꿈(지난 기록 포함)">업체명 정리</button></div>
    ${days(from, to).length >= MAX_DAYS ? `<p class="hint">· 한 번에 ${MAX_DAYS}일까지만 불러옵니다.</p>` : ''}</div>
  <div class="kpis">${kpi(shown.length + '명', '휴게한 근로자')}${kpi(cnt + '회', '휴게 횟수')}${kpi(fmtMin(tot), '총 휴게시간')}${kpi(shown.length ? fmtMin(tot / shown.length) : '-', '1인 평균')}${kpi(openNow.length + '명', '지금 휴게 중', 'var(--blue)')}${kpi(miss.length + '건', '미퇴실', miss.length ? 'var(--red)' : '')}</div>
  ${loading ? '<div class="card"><p class="mut">불러오는 중…</p></div>' : ''}
  <div class="card"><h2>근로자별 휴게시간 <small>${from === to ? from + ' (' + U.dow(from) + ')' : from + ' ~ ' + to} · ${list.length}명 · 제목을 누르면 정렬, 줄을 누르면 상세</small></h2>
    <div style="overflow-x:auto"><table class="t" style="min-width:820px"><thead><tr>${th('n', '이름')}${th('co', '업체')}<th>공종</th><th>나이</th>${th('days', '일수')}${th('cnt', '횟수')}${th('total', '총 휴게')}${th('avg', '하루 평균')}<th>휴게실별</th>${th('miss', '확인 필요')}</tr></thead><tbody>
    ${list.map(p => `<tr class="click ${selP === p.k ? 'sel' : ''}" data-rp="${U.esc(p.k)}"><td style="white-space:nowrap"><b>${U.esc(p.n)}</b> <span class="mut sm">${U.esc(p.p4)}</span></td><td>${U.esc(p.co)}</td><td>${U.esc(p.tr)}</td><td>${U.esc(p.age)}</td><td>${p.days.size}</td><td>${p.cnt}</td><td><b>${p.none ? '<span style="color:var(--red)">기록 없음</span>' : fmtMin(p.total)}</b></td><td>${p.days.size ? fmtMin(p.total / p.days.size) : '-'}</td><td class="sm">${Object.entries(p.rooms).map(([n, x]) => `${U.esc(n)} ${x.c}회·${fmtMin(x.m)}`).join('<br>')}</td><td>${p.open ? tag('open') + ' ' : ''}${p.miss ? tag('missing') + (p.miss > 1 ? ' ' + p.miss : '') : ''}</td></tr>`).join('') || `<tr><td colspan="10" class="empty">${loading ? '' : '이 기간에 휴게 기록이 없습니다.'}</td></tr>`}</tbody></table></div></div>
  ${detailHtml(list.find(p => p.k === selP))}`;
  // 입력 중에는 다시 그리지 않고 값만 기억(Enter·조회 버튼으로 적용)
  const qi = main.querySelector('#rQ'); if (qi) { qi.oninput = e => { q = e.target.value; }; qi.onkeydown = e => { if (e.key === 'Enter') rerender(); }; }
}

function detailHtml(p) {
  if (!p) return '';
  const byDay = {}; p.recs.forEach(r => (byDay[r.d] = byDay[r.d] || []).push(r));
  const ds = Object.keys(byDay).sort().reverse();
  return `<div class="card"><h2>${U.esc(p.n)} <small>${U.esc(p.co)} · ${U.esc(p.tr)} · ${U.esc(p.age)}세 · 휴대폰 뒷자리 ${U.esc(p.p4)}</small></h2>
    <div class="kpis">${[[p.days.size + '일', '휴게한 날'], [p.cnt + '회', '휴게 횟수'], [fmtMin(p.total), '총 휴게시간'], [p.days.size ? fmtMin(p.total / p.days.size) : '-', '하루 평균'], [p.cnt ? fmtMin(p.total / p.cnt) : '-', '1회 평균']].map(([v, l]) => `<div class="kpi"><b>${v}</b>${l}</div>`).join('')}</div>
    ${ds.map(d => { const rs = byDay[d].sort((a, b) => a.in - b.in), dt = rs.reduce((s, r) => s + minOf(r), 0);
      return `<h3 style="margin:12px 0 4px;font-size:15px">${d} (${U.dow(d)}) <span class="mut" style="font-weight:500">하루 합계 ${fmtMin(dt)}</span></h3>
      <table class="t"><thead><tr><th>휴게실</th><th>입실</th><th>퇴실</th><th>휴게시간</th><th>상태</th><th></th></tr></thead><tbody>
      ${rs.map(r => { const s = stOf(r); return `<tr><td>${U.esc(r.rn || r.room)}</td><td>${hm(r.in)}</td><td>${r.out ? hm(r.out) : '-'}</td><td>${s === 'done' || s === 'fixed' ? fmtMin(minOf(r)) : s === 'open' ? `<span class="mut">${fmtMin((Date.now() - r.in) / 60000)} 경과</span>` : '-'}</td><td>${tag(s)}${r.fixBy ? `<div class="sm mut">${U.esc(r.fixBy)}</div>` : ''}</td><td>${s === 'open' || s === 'missing' ? `<button class="sm" data-rfix="${r.d}|${r.uid}|${r.id}">퇴실 입력</button>` : ''}</td></tr>`; }).join('')}</tbody></table>`; }).join('') || '<p class="mut">이 기간에 휴게 기록이 없습니다.</p>'}
  </div>`;
}

/* ── 휴게실 · QR ── */
const roomList = () => Object.entries(rooms).sort((a, b) => (a[1].order || 0) - (b[1].order || 0) || a[0].localeCompare(b[0], undefined, { numeric: true }));
const qrUrl = (code, t) => new URL(`rest.html?r=${encodeURIComponent(code)}&t=${t}`, location.href).href;
function roomsHtml() {
  const rs = roomList();
  return `<div class="card"><h2>휴게실 <small>휴게실마다 입실·퇴실 QR이 한 장씩 · 코드는 QR에 들어가므로 바뀌지 않음</small></h2>
    <table class="t"><thead><tr><th>코드</th><th>휴게실 이름</th><th>사용</th><th>QR 주소(입실)</th></tr></thead><tbody>
    ${rs.map(([c, r]) => `<tr><td><b>${U.esc(c)}</b></td><td><input data-rname="${U.esc(c)}" value="${U.esc(r.name)}" style="max-width:220px"></td><td><button class="sm ${r.active === false ? '' : 'pri'}" data-ract="${U.esc(c)}">${r.active === false ? '사용 안 함' : '사용 중'}</button></td><td class="sm mut" style="word-break:break-all">${U.esc(qrUrl(c, 'in'))}</td></tr>`).join('') || '<tr><td colspan="4" class="empty">휴게실이 없습니다. 아래에서 추가하세요.</td></tr>'}</tbody></table>
    <div class="g" style="margin-top:10px"><label class="s2">새 휴게실 이름<input id="rNew" placeholder="예: 제4휴게실"></label><span style="align-self:end"><button class="pri" data-radd="1">+ 휴게실 추가</button>${rs.length ? '' : ' <button data-rdef="1">제1~3휴게실 한 번에 만들기</button>'}</span></div>
    <p class="hint" style="margin:6px 0 0">· 이름은 언제든 바꿔도 됩니다(이후 기록부터 새 이름). · 휴게실을 없앨 때는 ‘사용 안 함’으로 바꾸세요 — 그 QR을 찍으면 안내만 나옵니다. · ‘제N휴게실’ 이름은 QR에 중국어·베트남어가 함께 적힙니다.</p></div>
  <div class="card"><h2>QR 인쇄 <small>입실 QR은 입구에, 퇴실 QR은 출구에</small></h2>
    <p class="mut" style="margin:0 0 8px">사용 중인 휴게실마다 입실 QR 한 장, 퇴실 QR 한 장(각각 안내문 포함)을 따로 만듭니다. 인쇄 화면에서 ‘입실만’·‘퇴실만’을 골라 따로 인쇄할 수 있습니다. 예전 구글 시트용 QR은 주소가 달라서 쓸 수 없으니 새로 인쇄해 붙여 주세요.</p>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-rqr="1" ${rs.some(([, r]) => r.active !== false) ? '' : 'disabled'}>QR 인쇄 화면 열기</button></div></div>`;
}
// 입실 QR은 입구, 퇴실 QR은 출구에 따로 붙임(현장 요청) → 한 장에 하나씩, 안내문도 입실·퇴실 따로
const QR_TYPES = [
  { type: 'in', color: '#16a34a', lbl: ['입실', '入室', 'VÀO'], hint: ['들어올 때 찍으세요', '进来时请扫码', 'Quét mã khi vào'], where: '입구',
    say: [['ko', '휴게실에 들어올 때 이 QR을 찍어 주세요.'], ['zh', '进入休息室时请扫描此二维码。'], ['vi', 'Vui lòng quét mã QR này khi vào phòng nghỉ.']] },
  { type: 'out', color: '#2563eb', lbl: ['퇴실', '退室', 'RA'], hint: ['나갈 때 찍으세요', '离开时请扫码', 'Quét mã khi ra'], where: '출구',
    say: [['ko', '휴게실에서 나갈 때 이 QR을 찍어 주세요.', '퇴실 QR까지 찍어야 휴게시간이 기록됩니다.'], ['zh', '离开休息室时请扫描此二维码。', '扫描退室二维码后才会记录休息时间。'], ['vi', 'Vui lòng quét mã QR này khi rời phòng nghỉ.', 'Phải quét mã RA thì thời gian nghỉ mới được ghi lại.']] }];
const NOTICE = [
  ['ko', '휴게시간에 대한 불이익은 없습니다.', '보건관리자만 휴게시간 이행 여부', '확인용으로 활용합니다.'],
  ['zh', '休息时间不会给您带来任何不利影响。', '仅供保健管理者确认休息时间落实情况使用。'],
  ['vi', 'Nghỉ giải lao sẽ không gây bất kỳ bất lợi nào cho bạn.', 'Chỉ cán bộ quản lý sức khỏe sử dụng để kiểm tra việc thực hiện thời gian nghỉ.']];
const roomTr = n => { const m = /^제\s*(\d+)\s*휴게실$/.exec(String(n).trim()); return m ? ['第' + m[1] + '休息室', 'Phòng nghỉ số ' + m[1]] : null; };
function loadQrLib() {
  if (window.QRCode) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'; s.onload = res; s.onerror = () => rej(new Error('QR 만들기 도구를 불러오지 못했습니다(인터넷 연결 확인)')); document.head.appendChild(s); });
}
async function printQr() {
  const w = window.open('', '_blank'); if (!w) { U.toast('팝업이 막혔습니다 — 이 사이트의 팝업을 허용해 주세요'); return; }
  w.document.write('<p style="font-family:sans-serif;padding:20px">QR을 만드는 중…</p>');
  try { await loadQrLib(); } catch (e) { w.document.body.innerHTML = `<p style="font-family:sans-serif;padding:20px;color:#b42318">${U.esc(e.message)}</p>`; return; }
  const png = text => { const d = document.createElement('div'); new QRCode(d, { text, width: 520, height: 520, correctLevel: QRCode.CorrectLevel.M }); const c = d.querySelector('canvas'); return c ? c.toDataURL('image/png') : d.querySelector('img').src; };
  const esc = U.esc, sub = (a, b) => a ? `<small><span lang="zh">${esc(a)}</span> · <span lang="vi">${esc(b)}</span></small>` : '';
  // 휴게실마다 입실 1장 + 퇴실 1장(A4 한 장에 QR 하나). 위 단추로 입실만·퇴실만 골라 인쇄
  const pages = roomList().filter(([, r]) => r.active !== false).flatMap(([c, r]) => { const tr = roomTr(r.name);
    return QR_TYPES.map(t => `<section class="pg t-${t.type}"><h1>${esc(r.name)}${tr ? sub(tr[0], tr[1]) : ''}</h1><div class="box"><div class="lbl" style="background:${t.color}">${esc(t.lbl[0])}${sub(t.lbl[1], t.lbl[2])}</div><img src="${png(qrUrl(c, t.type))}" alt=""><div class="hint">${esc(t.hint[0])}${sub(t.hint[1], t.hint[2])}</div></div>
      <div class="notice" style="border-color:${t.color}">${t.say.map(([l, a, b]) => `<p lang="${l}" class="say" style="color:${t.color}"><b>${esc(a)}</b>${b ? `<br><b>${esc(b)}</b>` : ''}</p>`).join('')}<hr>${NOTICE.map(([l, a, ...rest]) => `<p lang="${l}"><b>${esc(a)}</b><br>${rest.map(esc).join('<br>')}</p>`).join('')}</div><div class="code">${esc(c)} · ${t.lbl[0]} QR(${t.where}에 부착) · 시티오 Safety Work Plan 휴게시간 기록</div></section>`); });
  const nRoom = pages.length / 2;
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>휴게실 QR 인쇄</title><style>
    @page{size:A4;margin:10mm}body{margin:0;font-family:"Malgun Gothic",sans-serif;color:#1d2433}[lang=zh]{font-family:"Microsoft YaHei",sans-serif}
    .bar{position:sticky;top:0;background:#1f2937;color:#fff;padding:10px 14px;display:flex;gap:10px;align-items:center}.bar button{font-size:16px;padding:8px 18px;border-radius:8px;border:0;background:#2563eb;color:#fff}
    .pg{page-break-before:always;break-before:page;padding:6mm 4mm;text-align:center}
    h1{font-size:34px;margin:0 0 6mm}h1 small,.lbl small,.hint small{display:block;font-size:.55em;font-weight:700;margin-top:2px}
    .pg{padding:2mm 4mm}h1{font-size:30px;margin:0 0 4mm}
    .box{margin:0 auto;max-width:115mm;border:2px solid #1d2433;border-radius:4mm;padding:3mm}
    .lbl{color:#fff;font-size:38px;font-weight:800;border-radius:3mm;padding:1mm 0;margin-bottom:2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .box img{width:100%;max-width:95mm;image-rendering:pixelated}.hint{font-size:20px;font-weight:700;margin-top:2mm}
    .notice{margin:4mm auto 0;max-width:180mm;border:3px solid;background:#fff;border-radius:4mm;padding:2mm 5mm;font-size:13.5px;line-height:1.4;-webkit-print-color-adjust:exact;print-color-adjust:exact}.notice p{margin:1mm 0}.notice .say{font-size:16px}.notice hr{border:0;border-top:1px dashed #98a2b3;margin:2mm 0}
    .code{margin-top:2mm;font-size:11px;color:#667085}
    .bar .pick{background:#475467}.bar .pick.on{background:#16a34a}
    body.only-in .t-out,body.only-out .t-in{display:none}
    @media print{.bar{display:none}}</style></head><body>
    <div class="bar"><b>휴게실 ${nRoom}곳 · 입실 ${nRoom}장 · 퇴실 ${nRoom}장</b>
      <button class="pick on" data-k="">전부</button><button class="pick" data-k="only-in">입실만</button><button class="pick" data-k="only-out">퇴실만</button>
      <button onclick="print()">인쇄하기</button><span style="opacity:.8;font-size:13px">A4 세로 · 한 장에 QR 하나(입실은 입구, 퇴실은 출구)</span></div>${pages.join('')}
    <script>document.querySelectorAll('.pick').forEach(b => b.onclick = () => { document.body.className = b.dataset.k; document.querySelectorAll('.pick').forEach(x => x.classList.toggle('on', x === b)); });<\/script></body></html>`);
  w.document.close();
}

async function fix(d, uid, id) {
  const p = `rest/log/${d}/${uid}/${id}`, r = await DB.get(p); if (!r) return;
  const v = prompt(`${r.n} · ${r.rn || r.room} · 입실 ${hm(r.in)}\n\n실제 퇴실 시각을 입력하세요 (예: 12:30)`, ''); if (v == null) return;
  const m = /^(\d{1,2}):?(\d{2})$/.exec(v.trim()); if (!m || +m[1] > 23 || +m[2] > 59) { U.toast('시각을 12:30 처럼 입력하세요'); return; }
  let out = Date.parse(`${kst(r.in).slice(0, 10)}T${U.pad(m[1])}:${m[2]}:00+09:00`);
  if (out <= r.in) { U.toast(`퇴실 시각은 입실 시각(${hm(r.in)}) 이후여야 합니다`); return; }
  await DB.update({ [p + '/out']: out, [p + '/st']: 'fixed', [p + '/fixBy']: me.name || '', [p + '/fixAt']: Date.now() });
  const L = logs.find(x => x.d === d && x.uid === uid && x.id === id); if (L) Object.assign(L, { out, st: 'fixed', fixBy: me.name || '' });
  U.toast('퇴실 시각을 넣었습니다(관리자수정)'); rerender();
}

function csv(kind) {
  const list = people(), rows = [];
  const cell = v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  if (kind === 'sum') {
    rows.push(['기간', '이름', '휴대폰뒷자리', '협력업체', '공종', '나이', '휴게한 날', '휴게 횟수', '총 휴게(분)', '하루 평균(분)', '휴게실별', '미퇴실·휴게중']);
    list.forEach(p => rows.push([`${from}~${to}`, p.n, p.p4, p.co, p.tr, p.age, p.days.size, p.cnt, Math.round(p.total), p.days.size ? Math.round(p.total / p.days.size) : 0, Object.entries(p.rooms).map(([n, x]) => `${n} ${x.c}회 ${Math.round(x.m)}분`).join(' / '), p.miss + p.open]));
  } else {
    rows.push(['날짜', '이름', '휴대폰뒷자리', '협력업체', '공종', '나이', '휴게실', '입실', '퇴실', '휴게(분)', '상태']);
    list.flatMap(p => p.recs).sort((a, b) => a.in - b.in).forEach(r => { const s = stOf(r); rows.push([r.d, r.n, r.p4, r.co, r.tr, r.age, r.rn || r.room, hm(r.in), hm(r.out), s === 'done' || s === 'fixed' ? Math.round(minOf(r)) : '', (ST[s] || [s])[0]]); });
  }
  const text = '﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n');
  U.download(new Blob([text], { type: 'text/csv;charset=utf-8' }), `휴게시간_${kind === 'sum' ? '근로자별' : '상세'}_${from}${from === to ? '' : '~' + to}.csv`);
}

async function click(e) {
  const b = e.target.closest('button,tr[data-rp],th[data-rsort]'); if (!b) return false; const d = b.dataset;
  if (d.rview) { view = d.rview; rerender(); return true; }
  if (d.cofix) { SP.CoFix.open('rest', () => { workers = null; load(true); }); return true; }
  if (d.rq) { [from, to] = d.rq.split('|'); selP = null; load(); rerender(); return true; }
  if (d.rload) { const a = document.getElementById('rFrom').value, z = document.getElementById('rTo').value; if (a && z) { from = a <= z ? a : z; to = a <= z ? z : a; } q = document.getElementById('rQ').value; selP = null; await load(true); return true; }
  if (d.rsort) { sort = { k: d.rsort, dir: sort.k === d.rsort ? -sort.dir : (['n', 'co'].includes(d.rsort) ? 1 : -1) }; rerender(); return true; }
  if (d.rp) { selP = selP === d.rp ? null : d.rp; rerender(); return true; }
  if (d.rcsv) { csv(d.rcsv); return true; }
  if (d.rfix) { const [x, y, z] = d.rfix.split('|'); await fix(x, y, z); return true; }
  if (d.ract) { const r = rooms[d.ract]; await DB.set(`rest/rooms/${d.ract}/active`, r.active === false); return true; }
  if (d.radd) { const n = document.getElementById('rNew').value.trim(); if (!n) { U.toast('휴게실 이름을 입력하세요'); return true; }
    let i = 1; while (rooms['R' + i]) i++; await DB.set('rest/rooms/R' + i, { name: n, active: true, order: i, at: Date.now() }); U.toast(`추가했습니다 — 코드 R${i}`); return true; }
  if (d.rdef) { await DB.update({ 'rest/rooms/R1': { name: '제1휴게실', active: true, order: 1 }, 'rest/rooms/R2': { name: '제2휴게실', active: true, order: 2 }, 'rest/rooms/R3': { name: '제3휴게실', active: true, order: 3 } }); return true; }
  if (d.rqr) { await printQr(); return true; }
  return false;
}
async function change(e) {
  const t = e.target;
  if (t.id === 'rFrom' || t.id === 'rTo') { const a = document.getElementById('rFrom').value, z = document.getElementById('rTo').value; if (a && z) { from = a <= z ? a : z; to = a <= z ? z : a; selP = null; load(); } return true; }
  if (t.id === 'rCo') { co = t.value; rerender(); return true; }
  if (t.id === 'rNone') { showNone = t.checked; if (showNone && !workers) workers = await DB.get('rest/workers') || {}; rerender(); return true; }
  if (t.dataset.rname) { const n = t.value.trim(); if (n) { await DB.set(`rest/rooms/${t.dataset.rname}/name`, n); U.toast('이름을 바꿨습니다'); } return true; }
  return false;
}

window.RestAdmin = { render, click, change, reload: () => load(true) };
})();
