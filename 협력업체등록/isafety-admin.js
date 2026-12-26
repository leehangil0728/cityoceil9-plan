/* 시티오 Safety Work Plan — 당사 ‘PTW·작업계획서’ 탭 (I-Safety 2.0 자료, 보기 전용)
   I-Safety 2.0의 사전작업허가서(PTW)·작업계획서를 하루 5번(06:30·09:00·11:00·15:00·17:00) 자동으로 가져와 보여 줌.
   가져오기는 Claude 예약 작업이 I-Safety(로그인된 브라우저)에서 읽고 → 이 화면의 ISafetyAdmin.sync(자료)로 Firebase에 올림.
   저장 위치(당사만 읽음): isafety/ptw/{ID} · isafety/wp/{ID} · isafety/meta · isafety/read/{직원}(그 직원이 확인한 시각: all=모두 확인, p·w+ID=한 건)
     ptw = { dt, co, ty, pl, ws, mg, wk, eq, sup, cmg, st, seen(처음 들어온 시각), upd(바뀐 시각), pst(바뀌기 전 상태) }
     wp  = { fr, to, co, ty, mc, sp, pl, ws, sup, cd, hv, st, seen, upd, pst } */
(function () {
'use strict';
const { U, DB } = SP;
const RUNS = ['06:30', '09:00', '11:00', '15:00', '17:00'];
const ST = { ON_APPROVAL: ['결재중', '#b54708', '#fef0c7'], COMPLETE: ['승인', '#11845b', '#e4f4ec'], APPROVAL: ['승인', '#11845b', '#e4f4ec'], REJECT: ['반려', '#b42318', '#fdecea'], RETURN: ['반려', '#b42318', '#fdecea'], TEMP: ['임시저장', '#667085', '#f2f4f7'], SAVE: ['작성중', '#667085', '#f2f4f7'], CANCEL: ['취소', '#667085', '#f2f4f7'] };
const stTag = s => { const x = ST[s] || [s || '-', '#667085', '#f2f4f7']; return `<span class="tag" style="background:${x[2]};color:${x[1]};white-space:nowrap">${U.esc(x[0])}</span>`; };
const iso8 = s => { s = String(s || '').replace(/-/g, ''); return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : ''; };
const kstDay = t => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
const today = () => kstDay(Date.now());
const fmt = t => t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
const types = s => String(s || '').split('|').map(x => x.trim()).filter(Boolean);

let ptw = {}, wp = {}, meta = {}, rd = {}, reg = {}, watching = false, co = '', ty = '', q = '', rerender = () => {}, isOn = () => false;
let openId = null, wpAll = false, WfShown = [];   // 작업계획서: 기본은 새·바뀐 것만(많아서), 누르면 모두

function watch() {
  if (watching) return; watching = true;
  let ready = false; const on = () => { if (ready && isOn()) rerender(); };   // 처음(지금 그리는 중)에는 다시 그리지 않음
  DB.watch('isafety/ptw', v => { ptw = v || {}; on(); });
  DB.watch('isafety/wp', v => { wp = v || {}; on(); });
  DB.watch('isafety/reg', v => { reg = v || {}; on(); });
  DB.watch('isafety/meta', v => { meta = v || {}; on(); });
  if (meKey()) DB.watch('isafety/read/' + meKey(), v => { rd = v || {}; on(); });
  ready = true;
}
const isNew = r => r.seen && kstDay(r.seen) === today();                       // 오늘 새로 들어옴
const isChg = r => r.pst && r.upd && kstDay(r.upd) === today();                // 오늘 상태 바뀜
const ptwOn = d => Object.entries(ptw).filter(([, r]) => r.dt === d);
const wpOn = d => Object.entries(wp).filter(([, r]) => r.fr && r.fr <= d && d <= (r.to || r.fr));
/* 직원별 확인: 줄을 누르면 그 건만, ‘모두 확인’은 지금까지 것 전부 — 내 숫자에서만 빠짐. 확인한 뒤 상태가 또 바뀌면 다시 셈 */
const meKey = () => (SP.Auth.me || {}).key || '';
const unread = (id, r) => (isNew(r) || isChg(r)) && Math.max(r.seen || 0, r.upd || 0) > Math.max(rd.all || 0, rd[id] || 0);
// 탭 이름 옆 숫자: 오늘·내일 PTW와 작업계획서 중 오늘 새로 들어오거나 상태가 바뀌었고, 내가 아직 확인하지 않은 것
function unreadIds() { const t = today(), tm = U.addDays(t, 1); return [...Object.entries(ptw).filter(([, r]) => r.dt === t || r.dt === tm).map(([id, r]) => ['p' + id, r]), ...Object.entries(wp).map(([id, r]) => ['w' + id, r])].filter(([id, r]) => unread(id, r)).map(([id]) => id); }
const badgeCount = () => unreadIds().length;
const recOf = id => (id[0] === 'p' ? ptw : wp)[id.slice(1)];
async function markRead(id) {
  if (!meKey()) return;
  try { await (id ? DB.set(`isafety/read/${meKey()}/${id}`, Date.now()) : DB.set('isafety/read/' + meKey(), { all: Date.now() })); }   // 모두 확인은 한 건씩 남긴 기록도 비움
  catch (x) { U.toast('확인 표시를 저장하지 못했습니다'); }
}
function nextRun() {
  const now = new Date(Date.now() + 9 * 3600000), hm = now.toISOString().slice(11, 16);
  const n = RUNS.find(r => r > hm); return n ? `오늘 ${n}` : `내일 ${RUNS[0]}`;
}
function statusLine() {
  if (!meta.at && !meta.failAt) return `<div class="notice" style="background:#fef0c7;color:#7a4a00">아직 I-Safety 자료를 한 번도 가져오지 않았습니다. 자동 갱신: 매일 ${RUNS.join(' · ')}</div>`;
  const failLater = meta.failAt && (!meta.at || meta.failAt > meta.at);
  const old = meta.at && Date.now() - meta.at > 5 * 3600000;
  return `<div class="notice" style="background:${failLater ? '#fdecea' : old ? '#fef0c7' : '#eef4ff'};color:${failLater ? '#8f1d15' : '#14213d'}">
    <b>I-Safety 2.0 자료</b> · 마지막 갱신 <b>${meta.at ? fmt(meta.at) : '없음'}</b>${meta.by ? ` (${U.esc(meta.by)})` : ''} · 다음 자동 갱신 ${nextRun()}
    ${failLater ? `<br>⚠ <b>${fmt(meta.failAt)} 갱신 실패</b> — ${U.esc(meta.failMsg || '')}${/로그인/.test(meta.failMsg || '') ? ' · 이 PC의 Claude 브라우저에서 I-Safety에 다시 로그인해 주세요(로그인은 12시간 유지)' : ''}` : old ? '<br>⚠ 5시간 넘게 갱신되지 않았습니다' : ''}</div>`;
}

function render(main, ctx) {
  rerender = ctx.rerender; if (!watching) { isOn = ctx.isOn; watch(); }
  const d = ctx.date, P = ptwOn(d), W = wpOn(d);
  const cos = [...new Set([...P, ...W].map(([, r]) => r.co).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const tys = [...new Set(P.flatMap(([, r]) => types(r.ty)))].sort((a, b) => a.localeCompare(b, 'ko'));
  const qq = q.trim().toLowerCase(), hit = r => !qq || [r.co, r.ty, r.pl, r.ws, r.sup, r.cmg, r.mc, r.sp, r.cd].some(v => String(v || '').toLowerCase().includes(qq));
  const Pf = P.filter(([, r]) => (!co || r.co === co) && (!ty || types(r.ty).includes(ty)) && hit(r)).sort((a, b) => (isNew(b[1]) - isNew(a[1])) || (a[1].co || '').localeCompare(b[1].co || '', 'ko'));
  const Wf = W.filter(([id, r]) => (!co || r.co === co) && (hit(r) || String(reg[id] || '').replace(/\s/g, '').includes(qq.replace(/\s/g, '')))).sort((a, b) => (isNew(b[1]) - isNew(a[1])) || (a[1].co || '').localeCompare(b[1].co || '', 'ko'));
  const n = st => P.filter(([, r]) => r.st === st).length;
  const kpi = (v, l, c) => `<div class="kpi"><b${c ? ` style="color:${c}"` : ''}>${v}</b>${l}</div>`;
  const newTag = (id, r) => isNew(r) ? `<span class="tag" style="${unread(id, r) ? 'background:#d93025;color:#fff' : 'background:#f2f4f7;color:#667085'}">새 ${new Date(r.seen + 9 * 3600000).toISOString().slice(11, 16)}</span>` : isChg(r) ? `<span class="tag" style="${unread(id, r) ? 'background:#7a3fd1;color:#fff' : 'background:#f2f4f7;color:#667085'}">상태 바뀜</span>` : '';
  const people = r => [r.mg ? `관리 ${r.mg}` : '', r.wk ? `작업 ${r.wk}` : '', r.eq ? `장비 ${r.eq}` : ''].filter(Boolean).join(' · ');
  const clip = (s, n) => { s = String(s || ''); return s.length > n ? U.esc(s.slice(0, n)) + '…' : U.esc(s); };
  const nu = badgeCount();
  main.innerHTML = `${statusLine()}
  ${nu ? `<div class="notice" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><span>아직 확인하지 않은 것 <b>${nu}건</b> · 줄을 누르면 그 건만 확인됩니다</span><button class="sm pri" data-isread="1" style="margin-left:auto">모두 확인</button></div>` : ''}
  <div class="kpis">${kpi(P.length + '건', `${d.slice(5)} PTW`)}${kpi(n('ON_APPROVAL'), '결재중', 'var(--amber)')}${kpi(n('COMPLETE'), '승인', 'var(--ok)')}${kpi(W.length + '건', '사용 중 작업계획서')}${kpi([...P, ...W].filter(([, r]) => isNew(r)).length, '오늘 새로 들어옴', 'var(--red)')}${kpi([...P, ...W].filter(([, r]) => isChg(r)).length, '오늘 상태 바뀜', 'var(--purple)')}</div>
  <div class="card"><div class="g"><label>업체<select id="isCo"><option value="">전체</option>${cos.map(c => `<option ${c === co ? 'selected' : ''}>${U.esc(c)}</option>`).join('')}</select></label>
    <label class="s2">검색<input id="isQ" value="${U.esc(q)}" placeholder="장소 · 작업 내용 · 장비 · 등록번호 · 감독자"></label>
    <span style="align-self:end"><button class="sm" data-isday="${today()}">오늘</button> <button class="sm" data-isday="${U.addDays(today(), 1)}">내일</button></span></div>
    ${tys.length ? `<div class="chips sm" style="margin-top:8px;flex-wrap:wrap"><button type="button" data-isty="" class="${ty ? '' : 'on'}">허가 종류 전체</button>${tys.map(t => `<button type="button" data-isty="${U.esc(t)}" class="${ty === t ? 'on' : ''}">${U.esc(t)} ${P.filter(([, r]) => types(r.ty).includes(t)).length}</button>`).join('')}</div>` : ''}</div>
  <div class="card"><h2>사전작업허가서(PTW) <small>${d} (${U.dow(d)}) 작업분 · ${Pf.length}건${Pf.length !== P.length ? ` / 전체 ${P.length}건` : ''} · 줄을 누르면 작업 내용 전체</small></h2>
    <div style="overflow-x:auto"><table class="t" style="min-width:860px"><thead><tr><th>상태</th><th>업체</th><th>허가 종류</th><th>장소</th><th>작업 내용</th><th>인원·장비</th><th>감독자 / 업체 관리자</th></tr></thead><tbody>
    ${Pf.map(([id, r]) => `<tr class="click ${openId === 'p' + id ? 'sel' : ''}" data-isopen="p${id}"${unread('p' + id, r) ? ' style="background:#fff5f4"' : ''}><td style="white-space:nowrap">${stTag(r.st)} ${newTag('p' + id, r)}</td><td><b>${U.esc(r.co)}</b></td><td>${types(r.ty).map(t => `<span class="tag" style="margin:1px">${U.esc(t)}</span>`).join(' ')}</td><td>${U.esc(r.pl)}</td><td class="pre">${openId === 'p' + id ? U.esc(r.ws) : clip(r.ws, 70)}</td><td class="sm" style="white-space:nowrap">${people(r)}</td><td class="sm">${U.esc(r.sup || '')}${r.cmg ? ' / ' + U.esc(r.cmg) : ''}</td></tr>`).join('') || `<tr><td colspan="7" class="empty">${meta.at ? '이 날 I-Safety에 등록된 PTW가 없습니다.' : 'I-Safety 자료를 아직 가져오지 않았습니다.'}</td></tr>`}</tbody></table></div></div>
  <div class="card"><h2>작업계획서 <small>${d}에 사용 기간이 걸친 장비 작업계획서 · ${Wf.length}건</small></h2>
    ${(() => { const by = {}; Wf.forEach(([, r]) => { by[r.co] = (by[r.co] || 0) + 1; }); return Wf.length ? `<p class="sm" style="margin:0 0 8px">${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([c, k]) => `<span class="tag" style="margin:1px">${U.esc(c)} ${k}</span>`).join(' ')}</p>` : ''; })()}
    ${(() => { const fil = co || ty || qq, hot = Wf.filter(([, r]) => isNew(r) || isChg(r)); WfShown = wpAll || fil ? Wf : hot;
      return Wf.length && !wpAll && !fil ? `<p class="mut sm" style="margin:0 0 6px">오늘 새로 들어오거나 상태가 바뀐 것 ${hot.length}건만 보입니다 <button class="sm" data-iswp="1">작업계획서 ${Wf.length}건 모두 보기</button></p>` : wpAll && !fil ? `<p style="margin:0 0 6px"><button class="sm" data-iswp="0">새·바뀐 것만 보기</button></p>` : ''; })()}
    ${WfShown.length ? `<div style="overflow-x:auto"><table class="t" style="min-width:860px"><thead><tr><th>상태</th><th>업체</th><th>종류</th><th>장비 · 규격 · 등록번호</th><th>사용 장소</th><th>작업 내용</th><th>사용 기간</th><th>감독자 / 작업지휘자</th></tr></thead><tbody>
    ${WfShown.map(([id, r]) => `<tr class="click ${openId === 'w' + id ? 'sel' : ''}" data-isopen="w${id}"${unread('w' + id, r) ? ' style="background:#fff5f4"' : ''}><td style="white-space:nowrap">${stTag(r.st)} ${newTag('w' + id, r)}</td><td><b>${U.esc(r.co)}</b></td><td class="sm">${U.esc(r.ty)}${r.hv === 'Y' ? ' <span class="rk hr">중량물</span>' : ''}</td><td><b>${U.esc(r.mc)}</b> <span class="sm mut">${U.esc(r.sp)}</span>${reg[id] ? `<br><span class="sm">${U.esc(reg[id])}</span>` : ''}</td><td>${U.esc(r.pl)}</td><td class="pre">${openId === 'w' + id ? U.esc(r.ws) : clip(r.ws, 60)}</td><td class="sm" style="white-space:nowrap">${U.esc(r.fr)}<br>~ ${U.esc(r.to)}</td><td class="sm">${U.esc(r.sup || '')}${r.cd ? ' / ' + U.esc(r.cd) : ''}</td></tr>`).join('')}</tbody></table></div>` : Wf.length ? '' : '<p class="empty">이 날 사용하는 작업계획서가 없습니다.</p>'}</div>
  <p class="hint">· I-Safety 2.0 자료를 보기만 합니다(여기서 고치지 않음 — 고칠 것은 I-Safety에서). · 매일 ${RUNS.join(' · ')}에 자동 갱신됩니다(이 PC의 Claude가 켜져 있고 I-Safety 로그인이 유지돼 있을 때). · ‘새’는 오늘 처음 들어온 것, ‘상태 바뀜’은 오늘 결재 상태가 바뀐 것입니다. 확인하면 회색이 되고 내 숫자에서만 빠집니다.</p>`;
  const qi = main.querySelector('#isQ'); if (qi) { qi.oninput = e => { q = e.target.value; }; qi.onkeydown = e => { if (e.key === 'Enter') rerender(); }; }
}

function click(e, ctx) {
  const b = e.target.closest('button,tr[data-isopen]'); if (!b) return false; const d = b.dataset;
  if (d.isty != null) { ty = d.isty; rerender(); return true; }
  if (d.isread) { markRead(); return true; }
  if (d.isopen) { const r = recOf(d.isopen); if (r && unread(d.isopen, r)) markRead(d.isopen); openId = openId === d.isopen ? null : d.isopen; rerender(); return true; }
  if (d.isday) { ctx.setDate(d.isday); return true; }
  if (d.iswp) { wpAll = d.iswp === '1'; rerender(); return true; }
  return false;
}
function change(e) {
  const t = e.target;
  if (t.id === 'isCo') { co = t.value; rerender(); return true; }
  if (t.id === 'isQ') { q = t.value; rerender(); return true; }
  return false;
}

/* ── 자동 갱신이 부르는 곳: I-Safety에서 읽은 자료를 Firebase에 맞춰 넣음 ──
   data = { collectedAt, ptwFrom, ptwTo, ptw:[{id,dt(yyyymmdd),co,ty,pl,ws,mg,wk,eq,sup,cmg,st}], wp:[{id,fr,to,co,ty,mc,sp,pl,ws,sup,cd,hv,st}], hi:[...]?, evs:[...]?, check:{hazards,logs}? }
   - 새로 들어온 것은 seen(지금), 상태가 바뀐 것은 upd·pst 기록 → 화면에 ‘새’·‘상태 바뀜’
   - PTW는 읽은 기간(ptwFrom~ptwTo) 안에서 I-Safety에서 사라진 것을 지움(삭제·취소), 그 밖의 지난 것은 남김 */
const PF = ['dt', 'co', 'ty', 'pl', 'ws', 'mg', 'wk', 'eq', 'sup', 'cmg', 'st'], WF = ['fr', 'to', 'co', 'ty', 'mc', 'sp', 'pl', 'ws', 'sup', 'cd', 'hv', 'st'];
async function sync(data, opt = {}) {
  if (!data || data.ok === false) return fail(data && data.err || '자료 없음', opt);
  const now = Date.now(), upd = {}, oldP = await DB.get('isafety/ptw') || {}, oldW = await DB.get('isafety/wp') || {};
  const first = !Object.keys(oldP).length && !Object.keys(oldW).length;   // 처음 가져올 때는 전부 ‘새’로 표시하지 않음
  const put = (root, old, r, F) => {
    const id = String(r.id); if (!id || id === 'undefined') return;
    const x = {}; F.forEach(k => { const v = r[k]; x[k] = v == null ? '' : (typeof v === 'number' ? v : String(v)); });
    const o = old[id];
    if (!o) { x.seen = first ? 0 : now; x.upd = now; }
    else { x.seen = o.seen || 0; const changed = F.some(k => String(o[k] ?? '') !== String(x[k] ?? '')); x.upd = changed ? now : (o.upd || 0); if (changed && o.st !== x.st) x.pst = o.st || ''; else if (o.pst) x.pst = o.pst; }
    upd[`isafety/${root}/${id}`] = x;
  };
  // 바뀐 부분만 올 수 있음(자동 갱신은 지난번과 지문(h)이 다른 부분만 보냄) — 안 온 부분은 그대로 둠
  const hasP = Array.isArray(data.ptw), hasW = Array.isArray(data.wp), om = await DB.get('isafety/meta') || {};
  let nNew = 0, nDel = 0;
  if (hasP) {
    data.ptw.forEach(r => { r = { ...r, dt: iso8(r.dt) }; if (!oldP[String(r.id)]) nNew++; put('ptw', oldP, r, PF); });
    // 지우기: 읽은 기간(ptwFrom~ptwTo) 안에서 I-Safety에서 사라진 것만. 받은 목록이 통째로 비었는데 기존이 많으면(조회 오류일 수 있음) 지우지 않음
    const pf = iso8(data.ptwFrom), pt = iso8(data.ptwTo), seenP = new Set(data.ptw.map(r => String(r.id)));
    const inWin = Object.entries(oldP).filter(([, r]) => pf && r.dt >= pf && r.dt <= pt);
    if (seenP.size || inWin.length <= 3) inWin.forEach(([id]) => { if (!seenP.has(id)) { upd['isafety/ptw/' + id] = null; nDel++; } });
  }
  if (hasW) {
    data.wp.forEach(r => { r = { ...r, fr: iso8(r.fr), to: iso8(r.to) }; if (!oldW[String(r.id)]) nNew++; put('wp', oldW, r, WF); });
    const wf = iso8(data.wpFrom), seenW = new Set(data.wp.map(r => String(r.id)));
    const inWin = Object.entries(oldW).filter(([, r]) => data.wpFull || (wf && (r.to || r.fr) >= wf));
    if (seenW.size || inWin.length <= 3) inWin.forEach(([id]) => { if (!seenW.has(id)) { upd['isafety/wp/' + id] = null; nDel++; } });
  }
  if (data.reg) upd['isafety/reg'] = data.reg;   // 작업계획서 ID → 장비 등록번호
  upd['isafety/meta'] = { at: now, collectedAt: data.collectedAt || '', by: opt.by || '자동 갱신', ptwN: hasP ? data.ptw.length : (om.ptwN || 0), wpN: hasW ? data.wp.length : (om.wpN || 0), nNew: first ? 0 : nNew, nDel, h: { ...(om.h || {}), ...(data.h || {}) }, sent: [hasP && 'ptw', hasW && 'wp', Array.isArray(data.hi) && 'hi', data.check && 'check'].filter(Boolean).join(',') || '바뀐 것 없음', failAt: null, failMsg: null };
  await DB.update(upd); await putWpReg(now);
  const msg = [hasP || hasW ? `PTW ${hasP ? data.ptw.length + '건' : '그대로'} · 작업계획서 ${hasW ? data.wp.length + '건' : '그대로'}${first ? '' : ` (새 ${nNew}건, 지움 ${nDel}건)`}` : 'PTW·작업계획서 바뀐 것 없음'];
  // 상등급·점검일지도 같이 왔으면 기존 올리기 방식 그대로
  if (opt.uploadHi) {
    if (Array.isArray(data.hi) && data.hi.length) { try { msg.push(await opt.uploadHi({ hi: data.hi, evs: data.evs, collectedAt: data.collectedAt })); } catch (x) { msg.push('상등급 실패: ' + x.message); } }
    if (data.check && Array.isArray(data.check.logs)) { try { msg.push(await opt.uploadHi({ ...data.check, collectedAt: data.collectedAt })); } catch (x) { msg.push('점검일지 실패: ' + x.message); } }
  }
  return msg.join(' · ');
}
/* 업체 화면이 보는 등록 확인표(hirisk/wpReg): 업체별로 차량번호 끝 4자리와 사용기간만. 반려·취소·임시저장은 뺌 */
async function putWpReg(at) {
  const [reg, W, cos] = await Promise.all(['isafety/reg', 'isafety/wp', 'companies'].map(p => DB.get(p))); if (!reg) return;
  const out = {};
  Object.entries(W || {}).forEach(([id, r]) => {
    const n = SP.WpReg.last4(reg[id]); if (!n || !r.fr || ['REJECT', 'RETURN', 'CANCEL', 'TEMP'].includes(r.st)) return;
    Object.entries(cos || {}).forEach(([k, c]) => { if (c && SP.Risk.sameCo(c.name, r.co)) (out[k] = out[k] || []).push(`${n}|${r.fr}|${r.to || r.fr}`); });
  });
  await DB.set('hirisk/wpReg', { at, co: out });
}
async function fail(msg, opt = {}) {
  await DB.update({ 'isafety/meta/failAt': Date.now(), 'isafety/meta/failMsg': String(msg).slice(0, 200), 'isafety/meta/failBy': opt.by || '자동 갱신' });
  return '실패 기록: ' + msg;
}

// 자동 갱신이 먼저 부름: 지난번에 올린 부분별 지문 → I-Safety 쪽과 비교해 바뀐 부분만 보냄
async function lastHash() { return ((await DB.get('isafety/meta')) || {}).h || {}; }

window.ISafetyAdmin = { render, click, change, sync, fail, badgeCount, lastHash, watch: (ctx) => { rerender = ctx.rerender; isOn = ctx.isOn; watch(); } };
})();
