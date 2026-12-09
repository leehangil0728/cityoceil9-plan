/* 시티오 Safety Work Plan — 당사 ‘건강 자가진단’ 탭
   근로자가 QR(health.html)로 낸 「작업 전 건강상태 자가진단표」(첨부4)를 날짜별로 보고, ‘확인 필요’ 근로자에게 조치를 기록.
   그날 기상특보 지정 · 업체별 제출 현황 · 첨부4 양식 그대로 인쇄 · CSV · QR 인쇄 · 시즌 종료 후 일괄 삭제
   저장 위치: health/day/{날짜} · health/workers/{uid} · health/team/{uid}/{k} · health/log/{날짜}/{id} (health.html 맨 위 설명 참고) */
(function () {
'use strict';
const { U, DB } = SP;
const QN = {
  q1: '오늘 아침 체온이 평소보다 낮거나, 심한 오한을 느꼈다.', q2: '최근(지난 3일 이내) 감기, 독감, 발열 등 감염 증상이 있었다.', q3: '고혈압, 심장질환(협심증, 부정맥 등), 뇌혈관질환 등의 병력이 있다.',
  q4: '당뇨병, 갑상선 기능 저하, 레이노병(혈관 수축 질환) 등을 앓고 있다.', q5: '최근 수면 부족(6시간 이하) 또는 과도한 피로감을 느낀다.', q6: '작업 중 현기증, 실신, 극심한 손발 저림 또는 감각 이상을 경험한 적이 있다.',
  q7: '신규 배치자이거나, 올 겨울 첫 저온작업에 투입된다.', q8: '현재 복용 중인 약물이 체온조절에 영향을 줄 수 있다. (항고혈압제, 갑상선호르몬제 등)', q9: '과거에 저체온증, 동상 등 한랭질환을 경험한 적이 있다.' };
const QS = Object.keys(QN), DAILY = ['q1', 'q2', 'q5', 'q6'];
const LV = { chk: ['확인 필요', '#b42318', '#fdecea'], sens: ['민감군', '#b54708', '#fff4e0'], ok: ['작업 가능', '#11845b', '#e4f4ec'] };
const ACT = { work: '작업 투입', indoor: '실내·경작업 전환', rest: '휴식 후 재확인', home: '귀가·병원 진료' };
const WX = { none: '특이사항 없음', adv: '한파주의보', warn: '한파경보', etc: '기타' };
const MAX_DAYS = 93;
const today = () => U.iso(new Date());
const kst = t => new Date(t + 9 * 3600000).toISOString();
const hm = t => t ? kst(t).slice(11, 16) : '';
const tag = lv => { const x = LV[lv] || [lv, '#667085', '#f2f4f7']; return `<span class="tag" style="background:${x[2]};color:${x[1]}">${x[0]}</span>`; };
const yesList = r => QS.filter(k => r.a && r.a[k] === true).map(k => QS.indexOf(k) + 1);
const pkey = r => `${r.n || ''}|${r.b || ''}`;   // 같은 사람 = 이름+생년월일
const bdot = b => /^\d{6}$/.test(b || '') ? `${b.slice(0, 2)}.${b.slice(2, 4)}.${b.slice(4)}` : (b || '');

let view = 'day', date = today(), recs = {}, dayInfo = null, loadedD = '', loading = false, co = '', lvF = '', q = '', sel = null, showNone = false, regd = null;
let from = U.addDays(today(), -6), to = today(), me = null, rerender = () => {};

async function load(force) {
  if (!force && loadedD === date) return;
  loading = true; rerender();
  try {
    const [l, d] = await Promise.all([DB.get('health/log/' + date), DB.get('health/day/' + date)]);
    recs = l || {}; dayInfo = d; loadedD = date;
    if (showNone) await loadRegd();
  } catch (e) { U.toast('불러오지 못했습니다: ' + e.message); }
  loading = false; rerender();
}
async function loadRegd() {   // 등록한 근로자(본인 등록 + 팀장이 등록한 팀원)
  const [w, t] = await Promise.all([DB.get('health/workers'), DB.get('health/team')]);
  regd = [];
  Object.values(w || {}).forEach(x => x && x.name && regd.push({ n: x.name, b: x.birth, co: x.company, tr: x.trade, dis: x.dis }));
  Object.values(t || {}).forEach(m => Object.values(m || {}).forEach(x => x && x.name && regd.push({ n: x.name, b: x.birth, co: x.company, tr: x.trade, dis: x.dis, px: x.by })));
}
function list() {
  let l = Object.entries(recs).map(([id, r]) => ({ ...r, id }));
  if (showNone && regd) { const have = new Set(l.map(pkey)), seen = new Set(); regd.forEach(x => { const k = pkey(x); if (!have.has(k) && !seen.has(k)) { seen.add(k); l.push({ ...x, none: true, id: '' }); } }); }
  if (co) l = l.filter(r => r.co === co);
  if (lvF === 'open') l = l.filter(r => r.lv === 'chk' && !r.chk); else if (lvF) l = l.filter(r => r.lv === lvF);
  const qq = q.trim().toLowerCase(); if (qq) l = l.filter(r => [r.n, r.co, r.tr, r.dis, r.p4].some(v => String(v || '').toLowerCase().includes(qq)));
  const rank = r => r.none ? 4 : r.lv === 'chk' ? (r.chk ? 1 : 0) : r.lv === 'sens' ? 2 : 3;
  return l.sort((a, b) => rank(a) - rank(b) || (a.at || 0) - (b.at || 0) || String(a.n).localeCompare(String(b.n), 'ko'));
}

function render(main, ctx) {
  me = ctx.me; rerender = ctx.rerender;
  const sub = `<div class="chips" style="margin-bottom:10px">${[['day', '일일 현황'], ['range', '기간 내려받기'], ['qr', 'QR · 관리']].map(([k, l]) => `<button type="button" data-hview="${k}" class="${view === k ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  if (view === 'qr') { main.innerHTML = sub + qrHtml(); return; }
  if (view === 'range') { main.innerHTML = sub + rangeHtml(); return; }
  if (loadedD !== date && !loading) load();
  const all = Object.values(recs), cos = [...new Set(all.map(r => r.co).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const n = lv => all.filter(r => r.lv === lv).length, open = all.filter(r => r.lv === 'chk' && !r.chk).length;
  const kpi = (v, l, c, f) => `<div class="kpi" ${f != null ? `data-hlv="${f}" style="cursor:pointer;${lvF === f ? 'outline:2px solid var(--navy)' : ''}"` : ''}><b${c ? ` style="color:${c}"` : ''}>${v}</b>${l}</div>`;
  const l = list(), wx = dayInfo && dayInfo.wx;
  // 업체별 현황
  const byCo = {}; all.forEach(r => { const x = byCo[r.co] || (byCo[r.co] = { t: 0, chk: 0, open: 0, sens: 0, px: 0 }); x.t++; if (r.lv === 'chk') { x.chk++; if (!r.chk) x.open++; } if (r.lv === 'sens') x.sens++; if (r.px) x.px++; });
  main.innerHTML = sub + `<div class="card"><h2>작업 전 건강상태 자가진단 <small>근로자가 QR로 제출 · 첨부4 9문항 · 이름+생년월일이 같으면 같은 사람</small></h2>
    <div class="g"><label>날짜<input type="date" id="hDate" value="${date}"></label>
      <label>기상특보 (${date.slice(5)})<select id="hWx"><option value="">— 정하지 않음 —</option>${Object.entries(WX).map(([k, v]) => `<option value="${k}" ${wx === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      ${wx === 'etc' ? `<label>기타 내용<input id="hWxEtc" value="${U.esc(dayInfo.etc || '')}" placeholder="예: 강풍주의보"></label>` : ''}
      <label>업체<select id="hCo"><option value="">전체</option>${cos.map(c => `<option ${c === co ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}</select></label>
      <label class="s2">검색<input id="hQ" value="${U.esc(q)}" placeholder="이름 · 업체 · 공종 · 개인지병"></label></div>
    <div class="chips sm" style="margin-top:8px;flex-wrap:wrap"><button type="button" data-hd="${today()}" class="${date === today() ? 'on' : ''}">오늘</button><button type="button" data-hd="${U.addDays(today(), -1)}" class="${date === U.addDays(today(), -1) ? 'on' : ''}">어제</button>
      <label class="chk" style="margin-left:6px"><input type="checkbox" id="hNone" ${showNone ? 'checked' : ''}> 등록했지만 이날 미제출한 근로자도 보기</label></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-hload="1">새로고침</button><button data-hprint="1">첨부4 양식으로 인쇄 (${l.filter(r => !r.none).length}명)</button><button data-hcsv="day">이날 내려받기(CSV)</button></div>
    <p class="hint" style="margin:6px 0 0">· 기상특보는 <b>근로자가 고르지 않고</b> 여기서 정한 값이 그날 제출에 자동으로 들어갑니다(이미 낸 사람은 낼 때 값). 아침 TBM 전에 정해 주세요. · ‘확인 필요’ = 오늘 상태 문항(1·2·5·6)에 ‘예’. ‘민감군’ = 평소 건강 문항(3·4·7·8·9)에만 ‘예’.</p></div>
  <div class="kpis">${kpi(all.length + '명', '제출', '', '')}${kpi(open + '명', '확인 필요 · 미확인', open ? 'var(--red)' : '', 'open')}${kpi(n('chk') + '명', '확인 필요(전체)', '', 'chk')}${kpi(n('sens') + '명', '한랭 민감군', '#b54708', 'sens')}${kpi(n('ok') + '명', '작업 가능', '#11845b', 'ok')}${kpi(all.filter(r => r.px).length + '명', '팀장 대리 입력')}</div>
  ${loading ? '<div class="card"><p class="mut">불러오는 중…</p></div>' : ''}
  ${Object.keys(byCo).length ? `<div class="card"><h2>업체별 <small>줄을 누르면 그 업체만</small></h2><table class="t"><thead><tr><th>업체</th><th>제출</th><th>확인 필요(미확인)</th><th>민감군</th><th>대리 입력</th></tr></thead><tbody>
    ${Object.entries(byCo).sort((a, b) => b[1].t - a[1].t).map(([c, x]) => `<tr class="click ${co === c ? 'sel' : ''}" data-hco="${U.esc(c)}"><td><b>${U.esc(c)}</b></td><td>${x.t}명</td><td>${x.chk ? `<b style="color:var(--red)">${x.chk}명</b>${x.open ? ` (${x.open})` : ''}` : '-'}</td><td>${x.sens || '-'}</td><td>${x.px || '-'}</td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="card"><h2>근로자 ${l.length}명 <small>${date} (${U.dow(date)})${lvF ? ' · ' + (lvF === 'open' ? '미확인' : LV[lvF][0]) + '만' : ''} · 확인 필요 → 민감군 → 작업 가능 순 · 줄을 누르면 상세·조치</small></h2>
    <div style="overflow-x:auto"><table class="t" style="min-width:860px"><thead><tr><th>제출</th><th>이름</th><th>생년월일</th><th>소속</th><th>공종</th><th>개인지병</th><th>판정</th><th>‘예’ 문항</th><th>당사 확인</th></tr></thead><tbody>
    ${l.map(r => `<tr class="${r.none ? '' : 'click'} ${sel === r.id && r.id ? 'sel' : ''}" ${r.none ? '' : `data-hsel="${U.esc(r.id)}"`}><td>${r.none ? '<span class="mut">미제출</span>' : hm(r.at)}</td><td style="white-space:nowrap"><b>${U.esc(r.n)}</b>${r.px ? ` <span class="tag" title="팀장 대리 입력">대리 ${U.esc(r.px)}</span>` : ''}</td><td>${U.esc(bdot(r.b))}</td><td>${U.esc(r.co)}</td><td>${U.esc(r.tr)}</td><td>${U.esc(r.dis || '')}</td><td>${r.none ? '' : tag(r.lv)}</td><td>${r.none ? '' : yesList(r).join(', ')}</td><td class="sm">${r.chk ? `<b>${U.esc(ACT[r.chk.act] || r.chk.act)}</b><br><span class="mut">${U.esc(r.chk.by || '')} ${hm(r.chk.at)}</span>` : r.lv === 'chk' ? '<b style="color:var(--red)">미확인</b>' : ''}</td></tr>`).join('') || `<tr><td colspan="9" class="empty">${loading ? '' : '이날 제출한 근로자가 없습니다.'}</td></tr>`}</tbody></table></div></div>
  ${detailHtml(recs[sel] ? { ...recs[sel], id: sel } : null)}`;
  const qi = main.querySelector('#hQ'); if (qi) { qi.oninput = e => { q = e.target.value; }; qi.onkeydown = e => { if (e.key === 'Enter') rerender(); }; }
}

function detailHtml(r) {
  if (!r) return '';
  return `<div class="card" id="hDetail"><h2>${U.esc(r.n)} ${tag(r.lv)} <small>${U.esc(r.co)} · ${U.esc(r.tr)} · ${U.esc(bdot(r.b))}${r.p4 ? ' · 휴대폰 뒷자리 ' + U.esc(r.p4) : ''} · ${date} ${hm(r.at)} 제출${r.px ? ' · 팀장 ' + U.esc(r.px) + ' 대리 입력' : ''}</small></h2>
    <p style="margin:0 0 8px">개인지병: <b>${U.esc(r.dis || '없음')}</b> · 기상특보: ${U.esc(WX[r.wx || (dayInfo && dayInfo.wx)] || '정하지 않음')}</p>
    <table class="t"><thead><tr><th style="width:36px">#</th><th>점검 항목</th><th style="width:70px">구분</th><th style="width:70px">답</th></tr></thead><tbody>
    ${QS.map((k, i) => { const y = r.a && r.a[k] === true; return `<tr style="${y ? 'background:#fff7ed' : ''}"><td>${i + 1}</td><td>${U.esc(QN[k])}</td><td class="sm mut">${DAILY.includes(k) ? '오늘 상태' : '평소'}</td><td><b style="color:${y ? (DAILY.includes(k) ? 'var(--red)' : '#b54708') : '#11845b'}">${y ? '예' : '아니오'}</b></td></tr>`; }).join('')}</tbody></table>
    <h3 style="margin:14px 0 6px;font-size:15px">당사 확인·조치 ${r.chk ? `<span class="mut" style="font-weight:500">— ${U.esc(r.chk.by || '')} ${U.fmtTime(r.chk.at)} 기록</span>` : ''}</h3>
    <div class="g"><label>조치<select id="hAct">${Object.entries(ACT).map(([k, v]) => `<option value="${k}" ${r.chk && r.chk.act === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="s2">메모 (체온·증상·지시 내용 등)<input id="hMemo" maxlength="200" value="${U.esc(r.chk && r.chk.memo || '')}" placeholder="예: 체온 36.4℃, 오한 없음 확인 후 투입"></label></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-hchk="${U.esc(r.id)}">${r.chk ? '조치 고치기' : '확인 완료 기록'}</button>${r.chk ? `<button data-hunchk="${U.esc(r.id)}">확인 취소</button>` : ''}<button data-hprint1="${U.esc(r.id)}">이 사람 첨부4 인쇄</button></div>
    <p class="hint" style="margin:6px 0 0">· 확인을 기록하면 근로자 휴대폰에도 조치가 보이고, 근로자는 그날 답을 더 고칠 수 없습니다.</p></div>`;
}

/* ── 기간 내려받기 ── */
function days(a, b) { const out = []; for (let d = a; d <= b && out.length < MAX_DAYS; d = U.addDays(d, 1)) out.push(d); return out; }
function rangeHtml() {
  return `<div class="card"><h2>기간 내려받기 <small>한 번에 ${MAX_DAYS}일까지</small></h2>
    <div class="g"><label>시작일<input type="date" id="hFrom" value="${from}"></label><label>끝날<input type="date" id="hTo" value="${to}"></label></div>
    <div class="chips sm" style="margin-top:8px"><button type="button" data-hrq="${U.addDays(today(), -6)}|${today()}">최근 7일</button><button type="button" data-hrq="${today().slice(0, 8)}01|${today()}">이번 달</button><button type="button" data-hrq="2026-12-01|2027-02-28">한파 대비 기간 전체(12/1~2/28)</button></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-hcsv="range">상세 기록 내려받기(CSV)</button><button data-hcsv="sum">날짜별 합계 내려받기(CSV)</button></div>
    <p class="hint" style="margin:6px 0 0">· 상세 기록은 한 줄에 한 사람·하루, 9문항 답(예/아니오)과 당사 조치가 들어 있습니다. 건강정보가 들어 있으니 파일 보관에 주의하세요.</p></div>`;
}
async function loadRange() {
  const ds = days(from, to), got = await Promise.all(ds.map(d => DB.get('health/log/' + d))), dd = await Promise.all(ds.map(d => DB.get('health/day/' + d)));
  return ds.map((d, i) => ({ d, wx: dd[i] && dd[i].wx, recs: Object.entries(got[i] || {}).map(([id, r]) => ({ ...r, id })) }));
}
const cell = v => { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const save = (rows, name) => U.download(new Blob(['﻿' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name);
const HEAD = ['날짜', '제출시각', '이름', '생년월일', '소속', '공종', '개인지병', '기상특보', ...QS.map((k, i) => `${i + 1}번`), '판정', '당사 조치', '조치 메모', '확인자', '대리 입력'];
const row = (d, r, dw) => [d, hm(r.at), r.n, bdot(r.b), r.co, r.tr, r.dis || '', WX[r.wx || dw] || '', ...QS.map(k => r.a && r.a[k] === true ? '예' : '아니오'), (LV[r.lv] || [r.lv])[0], r.chk ? ACT[r.chk.act] || r.chk.act : '', r.chk ? r.chk.memo || '' : '', r.chk ? r.chk.by || '' : '', r.px || ''];
async function csv(kind) {
  if (kind === 'day') { save([HEAD, ...list().filter(r => !r.none).map(r => row(date, r, dayInfo && dayInfo.wx))], `건강자가진단_${date}.csv`); return; }
  U.toast('불러오는 중…'); const all = await loadRange();
  if (kind === 'range') save([HEAD, ...all.flatMap(x => x.recs.sort((a, b) => (a.at || 0) - (b.at || 0)).map(r => row(x.d, r, x.wx)))], `건강자가진단_상세_${from}~${to}.csv`);
  else save([['날짜', '요일', '기상특보', '제출', '확인 필요', '그중 미확인', '민감군', '작업 가능', '대리 입력'], ...all.map(x => [x.d, U.dow(x.d), WX[x.wx] || '', x.recs.length, x.recs.filter(r => r.lv === 'chk').length, x.recs.filter(r => r.lv === 'chk' && !r.chk).length, x.recs.filter(r => r.lv === 'sens').length, x.recs.filter(r => r.lv === 'ok').length, x.recs.filter(r => r.px).length])], `건강자가진단_날짜별_${from}~${to}.csv`);
}

/* ── 첨부4 양식 그대로 인쇄(한 사람 한 장) ── */
function printForms(rs) {
  if (!rs.length) { U.toast('인쇄할 제출 기록이 없습니다'); return; }
  const w = window.open('', '_blank'); if (!w) { U.toast('팝업이 막혔습니다 — 이 사이트의 팝업을 허용해 주세요'); return; }
  const e = U.esc, box = on => on ? '■' : '□', d = date.replace(/-/g, '.') + '.';
  const page = r => { const wx = r.wx || (dayInfo && dayInfo.wx) || '';
    return `<section class="pg"><div class="hd"><span>첨부4. 작업 전 건강상태 자가진단표</span><small>${d}</small></div>
    <table class="info"><tr><th rowspan="5" class="grp">인적<br>사항</th><th>이름</th><td>${e(r.n)}</td><th rowspan="5" class="grp">기상<br>특보</th><td rowspan="5" class="wx">${box(wx === 'none')} 특이사항 없음<br>${box(wx === 'adv')} 한파주의보<br>${box(wx === 'warn')} 한파경보<br>${box(wx === 'etc')} 기타( ${e(wx === 'etc' ? (dayInfo && dayInfo.etc) || '' : '')} )</td></tr>
      <tr><th>생년월일</th><td>${e(bdot(r.b))}</td></tr><tr><th>개인지병</th><td>${e(r.dis || '없음')}</td></tr><tr><th>소속</th><td>${e(r.co)}</td></tr><tr><th>공종</th><td>${e(r.tr)}</td></tr></table>
    <table class="qs"><thead><tr><th>점검 항목</th><th class="c">예<br>(✔)</th><th class="c">아니오<br>(✔)</th></tr></thead><tbody>
      ${QS.map(k => { const y = r.a && r.a[k] === true; return `<tr><td>${e(QN[k])}</td><td class="c">${y ? '✔' : ''}</td><td class="c">${y ? '' : '✔'}</td></tr>`; }).join('')}</tbody></table>
    <div class="ft">제출 ${d} ${hm(r.at)} · 휴대폰 전자 제출${r.px ? ` (팀장 ${e(r.px)} 대리 입력)` : ''} · 판정: ${e((LV[r.lv] || [''])[0])}${r.chk ? ` · 당사 확인: ${e(ACT[r.chk.act] || r.chk.act)}${r.chk.memo ? ' — ' + e(r.chk.memo) : ''} (${e(r.chk.by || '')})` : ''}</div></section>`; };
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>작업 전 건강상태 자가진단표 ${date}</title><style>
    @page{size:A4;margin:12mm}body{margin:0;font-family:"Malgun Gothic",sans-serif;color:#111}
    .bar{position:sticky;top:0;background:#1f2937;color:#fff;padding:10px 14px;display:flex;gap:10px;align-items:center}.bar button{font-size:16px;padding:8px 18px;border-radius:8px;border:0;background:#2563eb;color:#fff}
    .pg{break-after:page;page-break-after:always;padding:2mm}.pg:last-child{break-after:auto}
    .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #333;padding-bottom:3mm;margin-bottom:5mm}.hd span{font-size:22px;font-weight:700}.hd small{font-size:11px}
    table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #555;padding:2.6mm 3mm}
    .info th{background:#f1efe6;font-weight:600;width:22mm}.info .grp{width:16mm;background:#ece9dc}.info .wx{line-height:2}
    .qs{margin-top:4mm}.qs th{background:#fff;font-size:15px;font-weight:600}.qs td{height:13mm}.c{width:20mm;text-align:center;font-size:16px}
    .ft{margin-top:4mm;font-size:11px;color:#444}
    @media print{.bar{display:none}}</style></head><body><div class="bar"><b>${date} · ${rs.length}명</b><button onclick="print()">인쇄하기</button><span style="opacity:.8;font-size:13px">A4 세로 · 한 사람 한 장(첨부4 양식)</span></div>${rs.map(page).join('')}</body></html>`);
  w.document.close();
}

/* ── QR · 관리 ── */
const qrUrl = () => new URL('health.html', location.href).href;
function qrHtml() {
  return `<div class="card"><h2>자가진단 QR <small>현장 출입구·TBM 장소·휴게실에 붙이기 — QR 하나로 모든 근로자가 씀</small></h2>
    <p style="margin:0 0 6px">주소: <span class="sm mut" style="word-break:break-all">${U.esc(qrUrl())}</span></p>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-hqr="1">QR 인쇄 화면 열기</button></div>
    <p class="hint" style="margin:6px 0 0">· 근로자는 처음 한 번 인적사항·평소 건강(5문항)을 등록하고, 매일 오늘 상태 4문항만 답합니다. · 휴대폰이 없는 근로자는 팀장이 자기 휴대폰에서 ‘팀원 대신 입력’으로 냅니다. · 한국어·중국어·베트남어·영어·러시아어.</p></div>
  <div class="card"><h2>시즌 종료 후 일괄 삭제 <small>건강정보(민감정보) 파기</small></h2>
    <p class="mut" style="margin:0 0 8px">한파 대비 기간이 끝나고 보관 기간(동의서: 2월 말 종료 후 3개월 이내)이 지나면, 먼저 ‘기간 내려받기’로 필요한 기록을 보관한 뒤 지우세요. 근로자 등록 정보·팀원 정보·자가진단 기록이 모두 지워지고 되돌릴 수 없습니다(날짜별 기상특보는 남김).</p>
    <div class="g"><label class="s2">확인을 위해 <b>삭제</b>라고 입력<input id="hDelTxt" placeholder="삭제"></label><span style="align-self:end"><button class="warn" data-hdel="1">건강정보 전부 삭제</button></span></div></div>`;
}
function loadQrLib() {
  if (window.QRCode) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'; s.onload = res; s.onerror = () => rej(new Error('QR 만들기 도구를 불러오지 못했습니다(인터넷 연결 확인)')); document.head.appendChild(s); });
}
async function printQr() {
  const w = window.open('', '_blank'); if (!w) { U.toast('팝업이 막혔습니다 — 이 사이트의 팝업을 허용해 주세요'); return; }
  w.document.write('<p style="font-family:sans-serif;padding:20px">QR을 만드는 중…</p>');
  try { await loadQrLib(); } catch (e) { w.document.body.innerHTML = `<p style="font-family:sans-serif;padding:20px;color:#b42318">${U.esc(e.message)}</p>`; return; }
  const d = document.createElement('div'); new QRCode(d, { text: qrUrl(), width: 520, height: 520, correctLevel: QRCode.CorrectLevel.M });
  const c = d.querySelector('canvas'), png = c ? c.toDataURL('image/png') : d.querySelector('img').src;
  const say = [['ko', '작업 시작 전, QR을 찍고 건강상태 자가진단을 해 주세요.', '처음 한 번 등록하면 다음부터는 4문항만 답하면 됩니다.'], ['zh', '开始作业前，请扫描二维码进行健康状态自我检查。', '首次登记后，以后只需回答4个问题。'], ['vi', 'Trước khi làm việc, hãy quét mã QR và tự kiểm tra sức khỏe.', 'Đăng ký lần đầu, từ lần sau chỉ trả lời 4 câu.'], ['en', 'Before starting work, scan the QR and do your health self-check.', 'Register once; after that, just answer 4 questions.']];
  w.document.open();
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>자가진단 QR 인쇄</title><style>
    @page{size:A4;margin:10mm}body{margin:0;font-family:"Malgun Gothic",sans-serif;color:#1d2433;text-align:center}[lang=zh]{font-family:"Microsoft YaHei",sans-serif}
    .bar{position:sticky;top:0;background:#1f2937;color:#fff;padding:10px 14px;text-align:left}.bar button{font-size:16px;padding:8px 18px;border-radius:8px;border:0;background:#2563eb;color:#fff}
    h1{font-size:34px;margin:6mm 0 1mm}h1 small{display:block;font-size:16px;color:#475467;margin-top:2mm}
    .lbl{display:inline-block;background:#d93025;color:#fff;font-size:30px;font-weight:800;border-radius:3mm;padding:1mm 10mm;margin:4mm 0 2mm;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    img{width:105mm;image-rendering:pixelated;border:2px solid #1d2433;border-radius:4mm;padding:3mm}
    .say{margin:4mm auto 0;max-width:175mm;border:3px solid #d93025;border-radius:4mm;padding:2mm 6mm;font-size:15px;line-height:1.45;text-align:left}.say p{margin:1.5mm 0}
    .ft{margin-top:3mm;font-size:11px;color:#667085}@media print{.bar{display:none}}</style></head><body>
    <div class="bar"><button onclick="print()">인쇄하기</button> <span style="opacity:.8;font-size:13px;margin-left:8px">A4 세로 한 장 · 출입구·TBM 장소마다 붙이기</span></div>
    <h1>작업 전 건강상태 자가진단<small lang="zh">作业前健康自我检查 · <span lang="vi">Tự kiểm tra sức khỏe trước khi làm việc</span></small></h1>
    <div class="lbl">한파 대비 · 12월 ~ 2월</div><br><img src="${png}" alt="">
    <div class="say">${say.map(([l, a, b]) => `<p lang="${l}"><b>${U.esc(a)}</b><br>${U.esc(b)}</p>`).join('')}<p style="color:#475467;font-size:13px">답에 따른 불이익은 없습니다. 보건·안전관리자만 한랭질환 예방 목적으로 확인합니다.<br>휴대폰이 없으면 팀장에게 말해 주세요 (팀장이 대신 입력).</p></div>
    <div class="ft">시티오 Safety Work Plan · 첨부4 작업 전 건강상태 자가진단표 전자 제출</div></body></html>`);
  w.document.close();
}

async function click(e) {
  const b = e.target.closest('button,tr[data-hsel],tr[data-hco],.kpi[data-hlv]'); if (!b) return false; const d = b.dataset;
  if (d.hview) { view = d.hview; rerender(); return true; }
  if (d.hd) { date = d.hd; sel = null; load(true); return true; }
  if (d.hload) { await load(true); return true; }
  if (d.hlv != null) { lvF = lvF === d.hlv ? '' : d.hlv; rerender(); return true; }
  if (d.hco) { co = co === d.hco ? '' : d.hco; rerender(); return true; }
  if (d.hsel) { sel = sel === d.hsel ? null : d.hsel; rerender(); if (sel) { const x = document.getElementById('hDetail'); if (x) x.scrollIntoView({ block: 'start', behavior: 'smooth' }); } return true; }
  if (d.hchk) { const p = `health/log/${date}/${d.hchk}`, chk = { act: document.getElementById('hAct').value, memo: document.getElementById('hMemo').value.trim().slice(0, 200), by: me.name || '', at: Date.now() };
    await DB.set(p + '/chk', chk); if (recs[d.hchk]) recs[d.hchk].chk = chk; U.toast('확인·조치를 기록했습니다'); rerender(); return true; }
  if (d.hunchk) { if (!confirm('이 확인 기록을 지울까요? 근로자가 다시 답을 고칠 수 있게 됩니다.')) return true; await DB.set(`health/log/${date}/${d.hunchk}/chk`, null); if (recs[d.hunchk]) delete recs[d.hunchk].chk; rerender(); return true; }
  if (d.hprint) { printForms(list().filter(r => !r.none)); return true; }
  if (d.hprint1) { printForms([{ ...recs[d.hprint1], id: d.hprint1 }]); return true; }
  if (d.hcsv) { await csv(d.hcsv); return true; }
  if (d.hrq) { [from, to] = d.hrq.split('|'); rerender(); return true; }
  if (d.hqr) { await printQr(); return true; }
  if (d.hdel) { if (document.getElementById('hDelTxt').value.trim() !== '삭제') { U.toast('확인 칸에 ‘삭제’라고 입력하세요'); return true; }
    if (!confirm('근로자 등록 정보·팀원 정보·자가진단 기록을 모두 지웁니다. 되돌릴 수 없습니다. 계속할까요?')) return true;
    await DB.update({ 'health/log': null, 'health/workers': null, 'health/team': null }); recs = {}; regd = null; loadedD = ''; U.toast('건강정보를 모두 삭제했습니다'); rerender(); return true; }
  return false;
}
async function change(e) {
  const t = e.target;
  if (t.id === 'hDate') { if (t.value) { date = t.value; sel = null; load(true); } return true; }
  if (t.id === 'hWx') { const v = t.value; await DB.set('health/day/' + date, v ? { wx: v, etc: v === 'etc' ? ((dayInfo && dayInfo.etc) || '') : null, by: me.name || '', at: Date.now() } : null); dayInfo = v ? { ...(dayInfo || {}), wx: v } : null; U.toast(v ? `${date} 기상특보: ${WX[v]}` : '기상특보를 지웠습니다'); rerender(); return true; }
  if (t.id === 'hWxEtc') { await DB.set(`health/day/${date}/etc`, t.value.trim().slice(0, 30) || null); dayInfo = { ...(dayInfo || {}), etc: t.value.trim() }; return true; }
  if (t.id === 'hCo') { co = t.value; rerender(); return true; }
  if (t.id === 'hNone') { showNone = t.checked; if (showNone && !regd) await loadRegd(); rerender(); return true; }
  if (t.id === 'hFrom' || t.id === 'hTo') { const a = document.getElementById('hFrom').value, z = document.getElementById('hTo').value; if (a && z) { from = a <= z ? a : z; to = a <= z ? z : a; } return true; }
  return false;
}

window.HealthAdmin = { render, click, change, reload: () => load(true) };
})();
