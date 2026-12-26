/* 시티오씨엘9단지 Safety Work Plan — 당사 ‘공정표’ 탭 (관리기준 공정표 ocl9-schedule.pages.dev 자료, 보기 전용)
   Claude 예약 작업이 공정표(로그인된 Chrome)를 읽고 → 이 화면의 SchedAdmin.sync(자료)로 올림. 공정표 쪽으로 보내는 것은 없음.
   저장 위치(당사만 읽음): isafety/sched/b/{0~11} = 줄 묶음(JSON 글) · isafety/sched/meta = { at, by, h, n, s, f, dl, chgAt, chg, failAt, failMsg }
   줄 = [번호, 상위, 순서, 단계, 이름, 시작, 완료, 여유, 표시(1 묶음작업·2 마일스톤·4 주공정·8 실제완료), 계획완료] · 날짜는 YYMMDD 숫자 */
(function () {
'use strict';
const { U, DB } = SP;
const SITE = 'https://ocl9-schedule.pages.dev/', RUNS = ['07:00', '09:00', '11:00', '15:00', '17:00'];
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const iso = n => { if (!n) return ''; const s = String(n).padStart(6, '0'); return `20${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`; };
const obj = r => ({ id: r[0], up: r[1], i: r[2], lv: r[3], n: r[4], s: iso(r[5]), f: iso(r[6]), tf: r[7], sum: !!(r[8] & 1), ms: !!(r[8] & 2), cr: !!(r[8] & 4), done: !!(r[8] & 8), bf: iso(r[9]) });
const unpack = b => Object.values(b || {}).flatMap(x => JSON.parse(x).map(obj)).sort((a, c) => a.i - c.i);
const num = s => Date.parse(s + 'T00:00:00Z') / 864e5, gap = (a, b) => num(b) - num(a);
const today = () => U.iso(new Date()), md = s => s ? `${+s.slice(5, 7)}/${+s.slice(8, 10)}` : '', ymd = s => s.slice(2).replace(/-/g, '.');

let rows = [], by = new Map(), kids = new Map(), meta = {}, watching = false, day = null, open = new Set(), range = 'all', critOnly = false;

function watch(on) {
  if (watching) return; watching = true;
  DB.watch('isafety/sched', v => {
    v = v || {}; meta = v.meta || {};
    try { rows = unpack(v.b); } catch (e) { rows = []; }
    by = new Map(rows.map(r => [r.id, r])); kids = new Map();
    rows.forEach(r => { if (!kids.has(r.up)) kids.set(r.up, []); kids.get(r.up).push(r); });
    on();
  });
}
const path = r => { const p = []; let x = by.get(r.up); while (x && x.lv >= 2) { p.unshift(x.n); x = by.get(x.up); } return p.join(' › '); };
const leaf = () => rows.filter(r => !r.sum);
const pick = d => { const w = U.addDays(d, 7), L = leaf(), job = L.filter(r => !r.ms);
  return { now: job.filter(r => r.s <= d && d <= r.f && !r.done), st: job.filter(r => r.s > d && r.s <= w), fi: job.filter(r => r.f >= d && r.f <= w && r.s <= d && !r.done), ms: L.filter(r => r.ms && r.s >= d).sort((a, b) => a.s < b.s ? -1 : 1), late: job.filter(r => r.bf && r.f > r.bf && r.f >= d && !r.done) }; };

function statusLine() {
  const bad = meta.failAt && (!meta.at || meta.failAt > meta.at), hm = new Date().toTimeString().slice(0, 5), nx = RUNS.find(r => r > hm);
  return `<div class="notice" style="background:${bad ? '#fdecea' : 'var(--soft)'};color:${bad ? '#8f1d15' : 'var(--ink)'}">${meta.at ? `<b>${U.fmtTime(meta.at)}</b>에 공정표와 맞춤` : '아직 공정표를 가져오지 않았습니다'} · 다음 확인 ${nx ? '오늘 ' + nx : '내일 ' + RUNS[0]}쯤 · <a href="${SITE}" target="_blank" rel="noopener">원본 공정표 열기</a>${bad ? `<br><b>${U.fmtTime(meta.failAt)} 갱신 실패</b> — ${U.esc(meta.failMsg || '')}` : ''}</div>`;
}
const crit = r => r.cr ? ' <span class="rk hi">주공정</span>' : '';
const late = r => { const n = r.bf ? gap(r.bf, r.f) : 0; return n > 0 ? `<span style="color:var(--red);font-weight:700">+${n}일</span>` : ''; };
const nameTd = r => `<td><b>${U.esc(r.n)}</b>${crit(r)}<div class="mut">${U.esc(path(r))}</div></td>`;
const listCard = (t, sub, L, dt, lb) => `<div class="card"><h2>${t} <small>${L.length}건${sub ? ' · ' + sub : ''}</small></h2>${L.length ? `<div class="list">${L.map(r => `<div class="it"><span style="flex:1;min-width:0"><b>${U.esc(r.n)}</b>${crit(r)}<br><span class="mut">${U.esc(path(r))}</span></span><span style="text-align:right;white-space:nowrap"><b>${lb(r)}</b><br><span class="mut">${dt(r)}</span></span></div>`).join('')}</div>` : '<div class="empty">없습니다</div>'}</div>`;

/* 전체 공정 막대 */
function gantt(d) {
  const all = range === 'all', s0 = all ? (meta.s || d) : U.addDays(d, -30), f0 = all ? (meta.f || d) : U.addDays(d, 150), a = num(s0.slice(0, 8) + '01'), z = num(f0) + 1, W = z - a, pc = x => ((x - a) / W * 100).toFixed(2);
  const months = []; for (let y = +s0.slice(0, 4), m = +s0.slice(5, 7); ;) { const x = num(`${y}-${U.pad(m)}-01`); if (x >= z) break; months.push([x, y, m]); if (++m > 12) { m = 1; y++; } }
  const step = all ? 3 : 1, ticks = months.filter(([, , m], i) => (m - 1) % step === 0);
  const grid = ticks.map(([x]) => `<i class="g" style="left:${pc(x)}%"></i>`).join('') + (num(d) >= a && num(d) < z ? `<i class="t" style="left:${pc(num(d) + .5)}%"></i>` : '');
  const out = [];
  const add = r => {
    const ks = kids.get(r.id) || [];
    if (critOnly && !r.cr) return;
    const s = num(r.s), f = num(r.f) + 1, vis = f > a && s < z; if (!all && !vis) return;
    const L = Math.max(s, a), R = Math.min(f, z), op = open.has(r.id);
    const lb = `${ks.length ? `<span class="ar">${op ? '▾' : '▸'}</span>` : ''}${U.esc(r.n)}`;
    out.push(`<div class="gr${r.sum ? ' s' : ''}"><div class="gn" style="padding-left:${8 + Math.max(0, r.lv - 2) * 14}px" title="${U.esc(r.n)}">${ks.length ? `<button type="button" data-scop="${r.id}" aria-expanded="${op}">${lb}</button>` : lb}</div><div class="gb">${grid}${vis ? r.ms ? `<b class="m${r.cr ? ' c' : ''}" style="left:${pc(s + .5)}%" title="${ymd(r.s)}"></b>` : `<b class="${r.cr ? 'c' : ''}" style="left:${pc(L)}%;width:${((R - L) / W * 100).toFixed(2)}%" title="${ymd(r.s)} ~ ${ymd(r.f)}"></b>` : ''}</div><div class="gd">${r.ms ? ymd(r.s) : `${ymd(r.s)}~${ymd(r.f)}`}</div></div>`);
    if (op) ks.forEach(add);
  };
  rows.filter(r => r.lv === 2).forEach(add);
  const chip = (v, l) => `<button type="button" data-scrg="${v}" class="${range === v ? 'on' : ''}">${l}</button>`;
  return `<div class="card"><h2>전체 공정 <small>공종을 누르면 안의 작업이 펼쳐집니다</small></h2>
    <div class="chips sm" style="margin-bottom:10px">${chip('all', '전체 기간')}${chip('near', '앞뒤 6개월')}<button type="button" data-sccr="1" class="${critOnly ? 'on' : ''}">주공정만</button></div>
    <div class="gx"><div class="gt"><div class="gr h"><div class="gn">공종 · 작업</div><div class="gb">${ticks.map(([x, y, m], i) => `<span style="left:${pc(x)}%">${i === 0 || m === 1 ? String(y).slice(2) + '.' : ''}${m}월</span>`).join('')}</div><div class="gd">기간</div></div>${out.join('') || '<div class="empty">해당하는 작업이 없습니다</div>'}</div></div>
    <p class="hint"><i class="gk"></i>작업 <i class="gk c"></i>주공정 <i class="gk m"></i>마일스톤 <i class="gk t"></i>고른 날짜</p></div>`;
}

function render(main, top) {
  const d = day || today();
  if (!rows.length) { top.innerHTML = ''; main.innerHTML = statusLine(); return; }
  const P = pick(d), kp = (n, t, c) => `<div class="kpi"><b${n && c ? ` style="color:${c}"` : ''}>${n}</b>${t}</div>`, end = meta.dl || meta.f;
  top.innerHTML = `<div class="kpis">${kp(P.now.length, '진행 중')}${kp(P.st.length, '7일 안 시작')}${kp(P.fi.length, '7일 안 완료')}${kp(P.late.length, '계획보다 늦음', 'var(--red)')}${kp(Math.max(0, gap(d, end)).toLocaleString(), `준공까지 일 (${ymd(end)})`)}</div>`;
  const cg = meta.chg ? JSON.parse(meta.chg) : [];
  main.innerHTML = statusLine()
    + (cg.length && Date.now() - meta.chgAt < 7 * 864e5 ? `<details class="card"><summary style="cursor:pointer"><b>공정표에서 바뀐 작업 ${meta.chgN}건</b> <span class="mut">${U.fmtTime(meta.chgAt)}</span></summary><div class="list" style="margin-top:8px">${cg.map(c => `<div class="it"><span style="flex:1;min-width:0"><b>${U.esc(c[0])}</b></span><span class="mut">${U.esc(c[1])}</span></div>`).join('')}${meta.chgN > cg.length ? `<p class="hint">나머지 ${meta.chgN - cg.length}건은 전체 공정에서 확인</p>` : ''}</div></details>` : '')
    + `<div class="card"><h2>진행 중인 작업 <small>${ymd(d)} (${U.dow(d)}) · ${P.now.length}건</small></h2>${P.now.length ? `<table class="t cot"><thead><tr><th>작업</th><th>완료까지</th><th>기간</th><th>지난 기간</th><th>계획 대비</th></tr></thead><tbody>${P.now.sort((x, y) => (y.cr - x.cr) || (x.f < y.f ? -1 : 1)).map(r => { const n = gap(r.s, r.f) + 1, k = gap(r.s, d) + 1, p = Math.round(k / n * 100), l = gap(d, r.f); return `<tr>${nameTd(r)}<td style="white-space:nowrap"><b>${l ? 'D-' + l : '오늘 완료'}</b></td><td style="white-space:nowrap">${ymd(r.s)}~${ymd(r.f)}</td><td style="min-width:110px"><span class="mut">${k}/${n}일째</span><div class="prog"><i style="width:${p}%;background:var(--ink)"></i></div></td><td${late(r) ? ' data-l="계획 대비"' : ''}>${late(r)}</td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">이 날짜에 진행 중인 작업이 없습니다</div>'}</div>`
    + `<div class="sc3">${listCard('곧 시작', '7일 안', P.st.sort((x, y) => x.s < y.s ? -1 : 1), r => `${ymd(r.s)}~${ymd(r.f)}`, r => `${md(r.s)} (${U.dow(r.s)})`)}${listCard('곧 완료', '7일 안', P.fi.sort((x, y) => x.f < y.f ? -1 : 1), r => `${ymd(r.s)}~${ymd(r.f)}`, r => `${md(r.f)} (${U.dow(r.f)})`)}${listCard('계획보다 늦음', '계획 완료일 기준', P.late.sort((x, y) => gap(y.bf, y.f) - gap(x.bf, x.f)), r => `${ymd(r.bf)} → ${ymd(r.f)}`, late)}${listCard('다가오는 마일스톤', '', P.ms.slice(0, 5), r => `D-${gap(d, r.s).toLocaleString()}`, r => ymd(r.s))}</div>`
    + gantt(d);
}
const bar = () => { const d = day || today(); return `<button class="sm" data-scd="-1" aria-label="전날">‹</button><input type="date" id="scDate" value="${d}"><button class="sm" data-scd="1" aria-label="다음날">›</button><span class="mut">(${U.dow(d)})</span><button class="sm" data-scd="0">오늘</button>`; };
/* 대시보드에 한 줄 */
function brief(d) { if (!rows.length) return ''; const P = pick(d);
  return `<div class="notice" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 16px;background:var(--soft);color:var(--ink)"><b>공정표 ${md(d)}</b><span>진행 중 ${P.now.length} · 7일 안 시작 ${P.st.length} · 완료 ${P.fi.length}</span><button type="button" class="sm" data-scgo="${d}" style="margin-left:auto">공정표 보기</button></div>`; }

function click(e, rerender) {
  const b = e.target.closest('[data-scop],[data-scrg],[data-sccr],[data-scd]'); if (!b) return false; const s = b.dataset;
  if (s.scop) { const id = +s.scop; open.has(id) ? open.delete(id) : open.add(id); }
  else if (s.scrg) range = s.scrg;
  else if (s.sccr) critOnly = !critOnly;
  else day = s.scd === '0' ? null : U.addDays(day || today(), +s.scd);
  rerender(); return true;
}
const change = (e, rerender) => { if (e.target.id !== 'scDate') return false; if (e.target.value) { day = e.target.value; rerender(); } return true; };

/* 올리기: p = { h: 모든 묶음 지문, info, b: 바뀐 묶음, ph: 그 지문 } — 지문이 하나라도 안 맞으면 아무것도 바꾸지 않음 */
async function sync(p, who) {
  const cur = await DB.get('isafety/sched') || {}, nb = {}, upd = {}, ks = Object.keys(p.h || {});
  if (!ks.length || !p.info) throw new Error('공정표 자료가 비어 있음');
  for (const k of ks) {
    const s = p.b && p.b[k] ? JSON.stringify(p.b[k]) : (cur.b || {})[k];
    if (!s || fnv(s) !== p.h[k]) throw new Error('공정표 전달 중 내용 불일치: 묶음 ' + k);
    nb[k] = s; if (p.b && p.b[k]) upd['isafety/sched/b/' + k] = s;
  }
  Object.keys(cur.b || {}).forEach(k => { if (!nb[k]) upd['isafety/sched/b/' + k] = null; });
  const N = unpack(nb); if (N.length !== p.info.n) throw new Error('공정표 작업 수가 맞지 않음');
  const now = Date.now(), m = { ...(cur.meta || {}), at: now, by: who || '자동 갱신', h: p.h, n: p.info.n, s: p.info.s, f: p.info.f, dl: p.info.dl }; delete m.failAt; delete m.failMsg;
  let c = [];
  if (cur.b && Object.keys(upd).length) {   // 무엇이 바뀌었는지(묶음작업은 빼고)
    const O = new Map(unpack(cur.b).map(r => [r.id, r])), dd = r => r.ms ? ymd(r.s) : `${ymd(r.s)}~${ymd(r.f)}`;
    N.filter(r => !r.sum).forEach(r => { const o = O.get(r.id); if (!o) c.push([r.n, '새 작업 ' + dd(r)]); else if (o.s !== r.s || o.f !== r.f) c.push([r.n, `${dd(o)} → ${dd(r)}`]); else if (o.n !== r.n) c.push([r.n, '이름 바뀜: ' + o.n]); else if (!o.done && r.done) c.push([r.n, '완료 처리']); });
    const ids = new Set(N.map(r => r.id)); O.forEach(o => { if (!o.sum && !ids.has(o.id)) c.push([o.n, '삭제됨']); });
    if (c.length) { m.chgAt = now; m.chgN = c.length; m.chg = JSON.stringify(c.slice(0, 30)); }
  }
  upd['isafety/sched/meta'] = m; await DB.update(upd);
  return `공정표 ${N.length}개 작업 · 바뀐 작업 ${c.length}건`;
}
const lastHash = async () => await DB.get('isafety/sched/meta/h') || {};
const fail = msg => DB.update({ 'isafety/sched/meta/failAt': Date.now(), 'isafety/sched/meta/failMsg': String(msg).slice(0, 200) });
window.SchedAdmin = { watch, render, bar, brief, click, change, sync, fail, lastHash, go: d => { day = d; } };
})();
