/* 시티오씨엘9단지 Safety Work Plan — 당사 ‘취약근로자’ 탭 (회사 양식: 취약근로자 관리 양식 Rev.2)
   동의서 → 서약서/채용사유서(양식1) → 건강사실 확인서(양식2) → 상담일지(양식3) → 관리대장(양식3-2)
   근로자는 QR 한 번으로 동의서·서약서·확인서를 직접 쓰고 한 번 서명함(vsign.html). 그 서명이 상담일지에도 쓰임(sig.consent.all)
   건강정보라 당사 계정만 읽고 씀(Firebase 규칙 vul). 동의를 받기 전에는 건강 관련 칸이 열리지 않음.
   사진대지: vul/ph/{근로자}/{id} = { d 일자, by 상담자, p:[JPEG 2장까지] } — 무거워서 그 근로자의 사진대지를 열 때만 읽음
   저장: vul/w/{id} = { name, co, trade, birth YYMMDD, phone, edu, out, h:{분류·서약서}, f:{건강사실}, q:{문진}, c:{상담}, sig:{서류: {at 0=날짜 없음, via qr|paper|old(지난 서류 서명으로 인정), h}}, chk:[지난 서류에서 확인할 것] }
         vul/sign/{토큰} = 근로자 휴대폰 작성·서명 요청(30분, 한 번) — vsign.html */
(function () {
'use strict';
const { U, DB } = SP, E = U.esc;
const SITE = '시티오씨엘 9단지', COMPANY = 'IPARK현대산업개발', SIGN_MIN = 30, OLD = 68;   // OLD: 양식1 ‘만 68세 이상 채용 시 채용사유 작성’
const today = () => U.iso(new Date());
const kst = t => new Date(t + 9 * 3600000).toISOString();
const dot = d => String(d || '').replace(/-/g, '.');
const stamp = t => t ? `${dot(kst(t).slice(0, 10))} ${kst(t).slice(11, 16)}` : '';
const fnv = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const bdot = b => /^\d{6}$/.test(b || '') ? `${b.slice(0, 2)}.${b.slice(2, 4)}.${b.slice(4)}` : (b || '');
function age(b) { if (!/^\d{6}$/.test(b || '')) return null; const n = today(), yy = +b.slice(0, 2), y = yy + (yy > +n.slice(2, 4) ? 1900 : 2000); return +n.slice(0, 4) - y - (n.slice(5).replace('-', '') < b.slice(2) ? 1 : 0); }
const okBirth = b => { if (!/^\d{6}$/.test(b)) return false; const yy = +b.slice(0, 2), y = yy + (yy > +today().slice(2, 4) ? 1900 : 2000), d = new Date(y, +b.slice(2, 4) - 1, +b.slice(4)); return d.getMonth() === +b.slice(2, 4) - 1 && d.getDate() === +b.slice(4); };

const CAT = [['old', '고령자'], ['hbp', '고혈압(혈압약)'], ['lbp', '저혈압'], ['dm', '당뇨약'], ['etc', '그 외 지병·약물']];
const DOCS = [['op', '의사소견서'], ['gen', '일반건강검진'], ['pre', '배치전건강검진']];
const DIS = [['dm', '당뇨'], ['bp', '고혈압'], ['al', '알코올중독'], ['gout', '통풍'], ['ar', '관절염'], ['etc', '기타'], ['no', '아니오']];
const INJ = [['sh', '어깨'], ['nk', '목'], ['arm', '팔/팔꿈치'], ['hand', '손목/손/손가락'], ['bk', '허리'], ['leg', '다리/발/발가락'], ['no', '아니오']];
const RES = [['chest', '가슴이 답답할 때가 있다'], ['cough', '기침과 가래가 많다'], ['no', '없다']];
const CIR = [['head', '두통을 자주 겪는다'], ['red', '얼굴이 자주 붉어진다'], ['no', '없다']];
const PLEDGE = VUL_TEXT.form.ko.pl, FACT_END = VUL_TEXT.form.ko.end;
const SEC = [['base', '기본 정보·동의서'], ['h', '서약서 (양식1)'], ['f', '건강사실 확인서 (양식2)'], ['q', '상담일지 (양식3)'], ['ph', '사진대지']];
const TITLE = { consent: '개인정보·민감정보 동의서', h: '취약근로자 건강 관리 서약서/채용사유서', f: '건강사실 확인서' };

let W = {}, ready = false, err = '', started = false, me = null, ctx = null, sel = null, sec = 'base', cid = null, q = '', coF = '', listF = '', showOut = false, off = 0;
let PH = {}, phBusy = '', phEd = null, IMP = null, PND = null;   // PND: 날짜를 넣는 중인 새 사진 { id 근로자, l:[{ d, p }] }
// PH: 근로자별로 읽어 둔 사진
let ver = 0;   // 저장·상담 바꾸기 뒤에는 꼭 다시 그림
const draft = {};   // 저장 전에 적던 내용: '근로자|칸' → 값 (다른 사람이 저장해 화면이 다시 그려져도 남음)
const dk = s => `${sel}|${s}`;

const picked = (o, defs) => defs.filter(([k]) => o && o[k]);
const names = (o, defs) => picked(o, defs).map(([, l]) => l).join(', ');
const catText = h => picked(h, CAT).map(([k, l]) => k === 'etc' && h.etcT ? `${l}(${h.etcT})` : l).join(', ');
const rounds = p => Object.entries(p.c || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => (a.d || '').localeCompare(b.d || '') || (a.at || 0) - (b.at || 0));
const logs = p => rounds(p).filter(c => !c.lg);   // lg: 매일 잰 혈압(관리대장에만 나옴)
const bp = (s, d) => s || d ? `${s || ''} / ${d || ''}` : '';

/* 근로자 본인이 답한 내용. 서명 뒤 이것이 바뀌면 다시 서명해야 함(업체·공종·작업내용·제출서류 등은 바뀌어도 서명 유지) */
function lines(p, k) {
  const who = [['성명', p.name], ['생년월일', bdot(p.birth)]];
  if (k === 'consent') return [['동의서', 'v' + VUL_TEXT.v]];
  if (k === 'h') { const h = p.h || {}; return [...who, ['해당사항', catText(h)], ['채용사유', h.why], ...PLEDGE.map((t, i) => [`서약 ${i + 1}`, t])].map(([a, b]) => [a, b || '-']); }
  if (k === 'f') { const f = p.f || {}, x = (o, defs, t) => names(o, defs) + (t ? `(${t})` : '');
    return [...who, ['의사로부터 진단받은 질병', x(f.dis, DIS, f.disT)], ['다친 적이 있는 부위', x(f.inj, INJ)], ['호흡기계 증상', x(f.res, RES)], ['순환기계 증상', x(f.cir, CIR)], ['치료받은 질병·부상 부위', f.trN], ['병원', [f.trL, f.trH].filter(Boolean).join(' ')], ['치료 기간', f.trT], ['복용 약물', f.med], ['완치 여부', f.cure === 'y' ? '예' : f.cure === 'n' ? '아니오 (치료중)' : ''], ['', FACT_END]].map(([a, b]) => [a, b || '-']); }
  const id = k.slice(2), rs = rounds(p), i = rs.findIndex(c => c.id === id), c = rs[i] || {};
  return [['협력회사', p.co], ['성명', p.name], ['상담일', dot(c.d)], ['혈압', bp(c.s, c.di)], ['작업위치', c.loc], ['상담 내용', c.memo]].map(([a, b]) => [a, b || '-']);
}
const titleOf = (p, k) => TITLE[k] || `취약근로자 상담일지 (${logs(p).findIndex(c => 'c_' + c.id === k) + 1}차)`;
const hash = (p, k) => fnv(JSON.stringify(lines(p, k)));
const sigOf = (p, k) => {
  const g = p.sig || {}, s = g[k] ? { ...g[k], ok: g[k].h === hash(p, k) } : null, c = g.consent;
  if (k.startsWith('c_') && !(s && s.ok) && c && c.h === hash(p, 'consent') && (c.all || (c.via === 'old' && k.startsWith('c_im')))) return { at: c.at, via: c.via, ok: true, one: true };   // 처음 한 번 받은 서명을 상담일지에도 씀
  if (k.startsWith('c_im') && !(s && s.ok) && c && c.h === hash(p, 'consent') && g.h && g.h.via === 'paper') return { at: g.h.at, via: 'old', ok: true, one: true };   // 지난 서류에서 가져온 상담일지: 종이 서약서에 서명한 근로자면 인정
  return s;
};
const VIA = { qr: 'QR 서명', paper: '종이 서명', old: '지난 서류 서명으로 인정' };
const agreed = p => { const s = sigOf(p, 'consent'); return !!(s && s.ok); };
const nextOf = p => { const r = logs(p).pop(); return p.out || !r ? '' : r.next || ''; };
const late = p => { const n = nextOf(p); return !!n && n < today(); };

/* ── 시작 ── */
async function start() {
  started = true;
  try {
    await DB.get('vul/w');
    if (DB.online) off = (await firebase.database().ref('.info/serverTimeOffset').once('value')).val() || 0;
    DB.watch('vul/w', v => { W = v || {}; ready = true; if (ctx.isOn()) ctx.rerender(); });
    await harvest();
  } catch (e) { started = false; err = /permission/i.test(e.message + e.code) ? '볼 수 있는 권한이 없습니다. 당사 계정으로 로그인했는지, Firebase 규칙이 게시됐는지 확인하세요.' : '불러오지 못했습니다: ' + e.message; if (ctx.isOn()) ctx.rerender(); }
}
/* 휴대폰에서 보낸 답은 아는 칸만 골라 담음 */
function answers(d) {
  const str = (o, x, ks) => { for (const [k, n] of Object.entries(ks)) if (typeof x[k] === 'string' && x[k].trim()) o[k] = x[k].trim().slice(0, n); return o; };
  const pick = (x, defs) => { const l = defs.filter(([k]) => x && x[k] === true).map(([k]) => k); return Object.fromEntries((l.length > 1 ? l.filter(k => k !== 'no') : l).map(k => [k, true])); };
  const h = d.h || {}, f = d.f || {}, F2 = str({}, f, { disT: 60, trN: 60, trL: 60, trH: 60, trT: 60, med: 120 });
  for (const [k, defs] of [['dis', DIS], ['inj', INJ], ['res', RES], ['cir', CIR]]) F2[k] = pick(f[k], defs);
  if (f.cure === 'y' || f.cure === 'n') F2.cure = f.cure;
  return { h: str(pick(h, CAT), h, { etcT: 60, work: 60, rest: 60, mate: 20, mateP: 20, why: 120 }), f: F2 };
}
/* 휴대폰에서 끝낸 작성·서명을 근로자 기록으로 옮기고, 시간이 지난 요청은 지움 */
async function harvest() {
  const all = await DB.get('vul/sign') || {}, upd = {}, now = Date.now() + off;
  for (const [t, r] of Object.entries(all).sort(([, a], [, b]) => ((a.done || {}).at || 0) - ((b.done || {}).at || 0))) {
    if (r.done) {
      const p = await DB.get('vul/w/' + r.w), at = r.done.at, w = `vul/w/${r.w}/`;
      if (p && p.birth && r.all && r.done.c3 === true) {
        const a = answers(r.done), n = { ...p, f: a.f, h: { ...Object.fromEntries(DOCS.filter(([k]) => p.h && p.h[k]).map(([k]) => [k, true])), ...a.h } };   // 제출서류 체크는 관리자가 한 것을 그대로 둠
        upd[w + 'h'] = n.h; upd[w + 'f'] = n.f;
        for (const k of ['consent', 'h', 'f']) upd[w + 'sig/' + k] = { at, via: 'qr', h: hash(n, k), by: r.by || '', ...(k === 'consent' ? { all: true } : {}) };
      }
      upd['vul/sign/' + t] = null;
    } else if (!(r.exp > now)) upd['vul/sign/' + t] = null;
  }
  if (Object.keys(upd).length) await DB.update(upd);
}

/* ── 화면 ── */
function render(main, c) {
  ctx = c; me = c.me;
  if (!started && !err) start();
  if (sel && ready && !W[sel]) sel = null;
  const p = sel && W[sel];
  const html = err ? `<div class="card"><p style="color:var(--red);font-weight:700;margin:0 0 10px">${E(err)}</p><button data-vretry="1">다시 불러오기</button></div>`
    : !ready ? '<div class="card"><p class="mut">불러오는 중…</p></div>' : sel === '' ? newHtml() : p ? personHtml(p) : IMP ? impHtml() : listHtml();
  const old = main.querySelector('#vul'), s = fnv(p ? JSON.stringify([sel, sec, cid, ver, p]) : sel === '' ? 'new' + ver : IMP ? 'imp' + ver + ready : html);
  if (old && old.dataset.s === s) return;   // 다른 자료가 바뀌어 다시 부른 경우: 적던 칸·커서를 건드리지 않음
  main.innerHTML = `<div id="vul" data-s="${s}">${html}</div>`;
  main.querySelector('#vul').addEventListener('input', onInput);
  if (IMP && sel === null && ready && !err) impMarks();
}
const chipsF = [['', '관리 중'], ['late', '상담일 지남'], ['need', '서명·동의 필요']];
const needSig = p => !p.out && (!agreed(p) || ['h', 'f'].some(k => { const s = sigOf(p, k); return !s || !s.ok; }));
function people() {
  const qq = q.trim().toLowerCase();
  return Object.entries(W).map(([id, p]) => ({ id, ...p })).filter(p => (showOut || !p.out) && (!coF || p.co === coF) && (!listF || (listF === 'late' ? late(p) : needSig(p))) && (!qq || [p.name, p.co, p.trade].some(v => String(v || '').toLowerCase().includes(qq))))
    .sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (late(b) ? 1 : 0) - (late(a) ? 1 : 0) || (a.co || '').localeCompare(b.co || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
}
const sigTag = (p, k) => { const s = sigOf(p, k); return !s ? '<span class="tag">서명 전</span>' : !s.ok ? '<span class="tag" style="background:#fff4e0;color:#b54708">다시 서명</span>' : '<span class="tag" style="background:#e4f4ec;color:#11845b">' + (s.via === 'old' ? '지난 서류' : '완료') + '</span>'; };
function listHtml() {
  const all = Object.values(W), act = all.filter(p => !p.out), l = people(), cos = [...new Set(all.map(p => p.co).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const nl = act.filter(late).length, kpi = (v, t, c) => `<div class="kpi"><b${c ? ` style="color:${c}"` : ''}>${v}명</b>${t}</div>`;
  return `<div class="kpis">${kpi(act.length, '관리 중')}${kpi(nl, '상담일 지남', nl ? 'var(--red)' : '')}${kpi(act.filter(needSig).length, '서명·동의 필요')}</div>
  <div class="card"><h2>취약근로자 ${l.length}명</h2>
    <div class="btns" style="justify-content:flex-start;margin:0 0 12px"><button class="pri" data-vnew="1">+ 근로자 등록</button><button data-vledger="1">관리대장 인쇄</button><button data-vcsv="1">관리대장 내려받기(CSV)</button><button data-vimp="1">지난 서류 불러오기</button><input type="file" id="vImp" accept=".json" hidden></div>
    <div class="g"><label class="s2">검색<input id="vQ" value="${E(q)}" placeholder="이름 · 업체 · 직종"></label><label>업체<select id="vCo"><option value="">전체</option>${cos.map(c => `<option ${c === coF ? 'selected' : ''}>${E(c)}</option>`).join('')}</select></label></div>
    <div class="chips sm" style="margin:8px 0 12px">${chipsF.map(([k, t]) => `<button type="button" data-vf="${k}" class="${listF === k ? 'on' : ''}">${t}</button>`).join('')}<label class="chk" style="margin-left:6px"><input type="checkbox" id="vOut" ${showOut ? 'checked' : ''}> 퇴사자도 보기</label></div>
    <div style="overflow-x:auto"><table class="t" style="min-width:860px"><thead><tr><th>이름</th><th>업체 · 직종</th><th>나이</th><th>분류</th><th>동의서</th><th>서약서</th><th>건강사실</th><th>최근 상담</th><th>다음 상담</th></tr></thead><tbody>
    ${l.map(p => { const r = rounds(p), x = r[r.length - 1], a = age(p.birth); return `<tr class="click" data-vsel="${E(p.id)}"><td style="white-space:nowrap"><button type="button" class="sm" data-vsel="${E(p.id)}"><b>${E(p.name)}</b></button>${p.out ? ' <span class="tag">퇴사</span>' : ''}${(p.chk || []).length ? ` <span class="tag" style="background:#fff4e0;color:#b54708">확인 ${p.chk.length}</span>` : ''}</td><td>${E(p.co)}<br><span class="mut sm">${E(p.trade)}</span></td><td style="white-space:nowrap">${a == null ? '' : a + '세'}</td><td>${E(catText(p.h))}</td><td>${sigTag(p, 'consent')}</td><td>${sigTag(p, 'h')}</td><td>${sigTag(p, 'f')}</td><td>${x ? `${dot(x.d)} (상담 ${logs(p).length}회)<br><b>${E(bp(x.s, x.di))}</b>` : '<span class="mut">없음</span>'}</td><td>${nextOf(p) ? `<b style="white-space:nowrap;${late(p) ? 'color:var(--red)' : ''}">${dot(nextOf(p))}</b>` : '<span class="mut">-</span>'}</td></tr>`; }).join('') || `<tr><td colspan="9" class="empty">${all.length ? '조건에 맞는 근로자가 없습니다.' : '등록된 취약근로자가 없습니다. ‘+ 근로자 등록’을 누르세요.'}</td></tr>`}</tbody></table></div></div>`;
}

/* 입력 칸: 적던 내용(draft)이 있으면 그것을, 없으면 저장된 값을 보여 줌 */
const val = (s, saved) => draft[dk(s)] || saved || {};
const F = (v, k, label, o = {}) => `<label class="${o.c || ''}">${label}${o.area ? `<textarea data-f="${k}" maxlength="${o.max || 400}" rows="${o.rows || 4}" placeholder="${E(o.ph || '')}">${E(U.getPath(v, k))}</textarea>` : `<input data-f="${k}" ${o.type ? `type="${o.type}"` : ''} ${o.num ? 'inputmode="numeric"' : ''} ${o.list ? `list="${o.list}"` : ''} maxlength="${o.max || 60}" value="${E(U.getPath(v, k))}" placeholder="${E(o.ph || '')}">`}</label>`;
const K = (v, k, label) => `<label class="chk"><input type="checkbox" data-f="${k}" ${U.getPath(v, k) ? 'checked' : ''}> ${E(label)}</label>`;
const R = (v, k, val2, label) => `<label class="chk"><input type="radio" name="v_${k}" data-f="${k}" value="${val2}" ${U.getPath(v, k) === val2 ? 'checked' : ''}> ${E(label)}</label>`;
const group = (t, body) => `<fieldset style="border:0;padding:0;margin:16px 0 0"><legend style="font-weight:700;padding:0;margin-bottom:6px">${t}</legend><div style="display:flex;flex-wrap:wrap;gap:8px 18px">${body}</div></fieldset>`;
function readForm(s) {
  const o = {}; document.querySelectorAll(`#vul [data-form="${s}"] [data-f]`).forEach(x => {
    if (x.type === 'radio') { if (x.checked) U.setPath(o, x.dataset.f, x.value); } else if (x.type === 'checkbox') { if (x.checked) U.setPath(o, x.dataset.f, true); } else if (x.value.trim()) U.setPath(o, x.dataset.f, x.value.trim()); });
  return o;
}
function onInput(e) {
  if (e.target.id === 'vQ') { q = e.target.value; return; }
  const f = e.target.closest('[data-form]'); if (!f) return;
  const x = e.target;
  if (x.type === 'checkbox' && x.checked && /^(f\.)?(dis|inj|res|cir)\./.test(x.dataset.f)) {   // ‘아니오·없다’와 다른 답은 같이 못 고름
    const g = x.dataset.f.replace(/\.[^.]+$/, ''), no = x.dataset.f === g + '.no';
    f.querySelectorAll(`[data-f^="${g}."]`).forEach(y => { if (y !== x && (no || y.dataset.f === g + '.no')) y.checked = false; });
  }
  if (f.dataset.form === 'imp') { impInput(x); return; }
  draft[dk(f.dataset.form)] = readForm(f.dataset.form);
  const n = f.querySelector('.vst'); if (n) n.textContent = '저장 전입니다';
}
const baseForm = v => `<datalist id="vCos">${Object.values(ctx.companies || {}).map(c => c && c.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko')).map(n => `<option value="${E(n)}">`).join('')}</datalist>
  <div class="g">${F(v, 'name', '성명', { max: 20 })}${F(v, 'co', '협력회사명', { list: 'vCos', max: 40 })}${F(v, 'trade', '공종(직종)', { max: 30, ph: '예: 신호수' })}${F(v, 'birth', '생년월일 6자리', { num: 1, max: 6, ph: '예: 580702' })}${F(v, 'phone', '연락처', { type: 'tel', max: 20 })}${F(v, 'edu', '신규교육일', { type: 'date' })}</div>`;
const saveBar = (s, l) => `<div class="btns" style="justify-content:flex-start;align-items:center"><button class="pri" data-vsave="${s}">${l || '저장'}</button><span class="vst mut" role="status">${draft[dk(s)] ? '저장 전입니다' : ''}</span></div>`;
function newHtml() {
  return `<div class="card" data-form="base"><h2>근로자 등록</h2>${baseForm(val('base'))}
    <p class="hint">먼저 기본 정보만 저장합니다. 그다음 근로자가 QR을 찍으면 동의서, 서약서, 건강사실 확인서를 휴대폰에서 직접 쓰고 한 번만 서명합니다.</p>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-vsave="base">등록하고 QR 받기</button><button data-vback="1">취소</button></div></div>`;
}
/* 서명 받는 줄: QR 또는 종이 */
function sigBar(p, k) {
  const s = sigOf(p, k), done = s && s.ok, qr = !done || (s.via === 'old' && k === 'consent');
  return `<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><p style="margin:0 0 8px"><b>${k === 'consent' ? '동의' : '근로자 서명'}:</b> ${done ? `<b style="color:#11845b">${VIA[s.via]}${s.via === 'old' ? '' : ' 완료'}</b> · ${s.at ? (s.via === 'qr' ? stamp(s.at) : stamp(s.at).slice(0, 10)) : '서류에 날짜 없음'}${s.one && s.via === 'qr' ? ' (처음 한 번 받은 서명)' : ''}` : s ? '<b style="color:#b54708">서명한 뒤 근로자가 답한 내용이 바뀌었습니다. 다시 서명받으세요.</b>' : '아직 받지 않았습니다'}</p>
    <div class="btns" style="justify-content:flex-start">${qr ? `<button class="${done ? '' : 'pri'}" data-vqr="1">QR로 한 번에 작성·서명</button>` : ''}<button data-vprint="${k.startsWith('c_') ? 'q' : k}">인쇄</button>${done ? '' : `<button data-vpaper="${k}">종이로 서명받음</button>`}${done && s.via === 'paper' ? `<button data-vpaper="${k}">서명한 날짜 수정</button>` : ''}</div></div>`;
}
function personHtml(p) {
  const a = age(p.birth), ok = agreed(p);
  if (!ok) sec = 'base';
  const head = `<div class="card"><h2>${E(p.name)} <small>${E(p.co)} · ${E(p.trade)} · ${E(bdot(p.birth))}${a == null ? '' : ` (만 ${a}세)`}${p.out ? ` · ${dot(p.out)} 퇴사` : ''}</small></h2>
    <div class="btns" style="justify-content:flex-start;margin:0 0 12px"><button data-vback="1">‹ 목록</button><button data-vprint="all" ${ok ? '' : 'disabled'}>서류 전체 인쇄</button></div>
    <div class="chips">${SEC.map(([k, t]) => `<button type="button" data-vsec="${k}" class="${sec === k ? 'on' : ''}" ${k !== 'base' && !ok ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    ${ok ? '' : '<p class="hint">동의서를 받으면 나머지 서류가 열립니다.</p>'}</div>${(p.chk || []).length ? `<div class="card"><h2>지난 서류에서 확인할 것 <small>${p.chk.length}개</small></h2>${p.chk.map((t, i) => `<div style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid var(--line)"><span style="flex:1">${E(t)}</span><button class="sm" data-vchk="${i}">확인함</button></div>`).join('')}<p class="hint">종이와 다르면 해당 서류에서 고친 뒤 ‘확인함’을 누르세요.</p></div>` : ''}`;
  return head + { base: baseHtml, h: pledgeHtml, f: factHtml, q: logHtml, ph: photoHtml }[sec](p);
}
function baseHtml(p) {
  return `<div class="card" data-form="base"><h2>기본 정보</h2>${baseForm(val('base', p))}${saveBar('base')}</div>
  <div class="card"><h2>${TITLE.consent}</h2><p style="margin:0">근로자가 QR을 찍으면 동의서, 서약서, 건강사실 확인서를 휴대폰에서 직접 쓰고 한 번 서명합니다. 그 서명이 상담일지에도 함께 쓰입니다.</p>${sigBar(p, 'consent')}</div>
  <div class="card"><h2>퇴사 · 삭제</h2><div class="btns" style="justify-content:flex-start;align-items:flex-end;margin:0"><label>퇴사일<input type="date" id="vOutD" max="${today()}" value="${E(p.out || today())}"></label><button data-vout="1">${p.out ? '퇴사일 수정' : '퇴사 처리'}</button>${p.out ? '<button data-vin="1">퇴사 취소</button>' : ''}<button class="warn" data-vdel="1">이 근로자 기록 삭제</button></div></div>`;
}
function pledgeHtml(p) {
  const v = val('h', p.h), a = age(p.birth);
  return `<div class="card" data-form="h"><h2>${TITLE.h}</h2>
    ${group('해당사항(분류)', CAT.map(([k, l]) => K(v, k, l)).join(''))}<div class="g" style="margin-top:8px">${F(v, 'etcT', '그 외 지병·약물 이름', { c: 's2' })}</div>
    ${group('제출서류', DOCS.map(([k, l]) => K(v, k, l)).join(''))}
    <div class="g" style="margin-top:16px">${F(v, 'work', '작업내용', { c: 's2' })}${F(v, 'rest', '휴식장소', { c: 's2' })}${F(v, 'mate', '동료근로자 이름', { max: 20 })}${F(v, 'mateP', '동료근로자 연락처', { type: 'tel', max: 20 })}
      ${F(v, 'why', `채용사유 (만 ${OLD}세 이상 채용 시 작성)${a >= OLD ? ' · 이 근로자는 작성 대상' : ''}`, { c: 's4', max: 120 })}</div>
    ${saveBar('h')}${sigBar(p, 'h')}</div>`;
}
function factHtml(p) {
  const v = val('f', p.f), g = (t, k, defs) => group(t, defs.map(([x, l]) => K(v, `${k}.${x}`, l)).join(''));
  return `<div class="card" data-form="f"><h2>${TITLE.f}</h2>
    ${g('의사로부터 진단받은 질병', 'dis', DIS)}<div class="g" style="margin-top:8px">${F(v, 'disT', '기타 질병 이름', { c: 's2' })}</div>
    ${g('과거에 다친 적이 있는 부위', 'inj', INJ)}${g('호흡기계 증상', 'res', RES)}${g('순환기계 증상', 'cir', CIR)}
    <div class="g" style="margin-top:16px">${F(v, 'trN', '치료받은 질병·부상 부위', { c: 's2' })}${F(v, 'trL', '병원 소재')}${F(v, 'trH', '병원명')}${F(v, 'trT', '치료 기간')}${F(v, 'med', '복용 약물(현재 복용 중인 것 모두)', { c: 's2', max: 120 })}</div>
    ${group('완치 여부', R(v, 'cure', 'y', '예') + R(v, 'cure', 'n', '아니오(치료중)'))}
    ${saveBar('f')}${sigBar(p, 'f')}</div>`;
}
function logHtml(p) {
  const v = val('q', p.q), rs = logs(p), dl = rounds(p).filter(r => r.lg), yn = (k, l) => `<div style="display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)"><span style="flex:1 1 260px">${l}</span>${R(v, k, 'y', '예')}${R(v, k, 'n', '아니오')}<input data-f="${k}T" maxlength="40" aria-label="${E(l)} 내용" placeholder="예일 때 내용" value="${E(v[k + 'T'])}" style="flex:0 1 180px"></div>`;
  if (!PH[sel]) { const id = sel; loadPhotos(id).then(() => { if (Object.keys(PH[id]).length) { ver++; if (ctx.isOn()) ctx.rerender(); } }, () => {}); }
  const c = cid && (cid === 'new' ? {} : (p.c || {})[cid]), cv = c && val('c', c);
  return `<div class="card"><h2>건강상담 ${rs.length}회</h2>
    ${rs.map((r, i) => `<div class="row" style="border-left-color:var(--ink)"><div class="rowh"><b>${i + 1}차 · ${dot(r.d)} · 혈압 ${E(bp(r.s, r.di))}</b><span>${sigTag(p, 'c_' + r.id)}</span></div>
      <div style="white-space:pre-wrap">${E(r.memo) || (r.s ? '' : '<b style="color:#b54708">혈압과 상담 내용을 적으세요</b>')}</div>${dayPics(sel, r.d).length ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">${dayPics(sel, r.d).map(x => `<img src="${E(x)}" alt="${dot(r.d)} 상담 사진" style="height:110px;max-width:100%">`).join('')}</div>` : ''}<p class="mut" style="margin:6px 0 0">${[r.loc && '작업위치 ' + E(r.loc), r.next && '다음 상담 ' + dot(r.next), r.by && '상담자 ' + E(r.by)].filter(Boolean).join(' · ')}</p>
      ${cid === r.id ? '' : `<div class="btns" style="justify-content:flex-start"><button class="sm" data-vcid="${E(r.id)}">고치기 · 서명</button></div>`}</div>`).join('') || '<p class="mut">아직 상담 기록이 없습니다.</p>'}
    ${c ? '' : '<div class="btns" style="justify-content:flex-start"><button class="pri" data-vcid="new">+ 상담 기록</button><button data-vprint="q">상담일지 인쇄</button></div>'}</div>
  ${dl.length ? `<div class="card"><details ${c && c.lg ? 'open' : ''}><summary style="cursor:pointer;font-weight:700">매일 혈압 ${dl.length}일 (관리대장에만 나옴)</summary><div style="overflow-x:auto;margin-top:10px"><table class="t"><thead><tr><th>날짜</th><th>혈압</th><th>작업위치</th><th>특이사항</th><th></th></tr></thead><tbody>${dl.map(r => `<tr><td style="white-space:nowrap">${dot(r.d)}</td><td style="white-space:nowrap">${E(bp(r.s, r.di)) || '-'}</td><td>${E(r.loc)}</td><td>${E(r.memo)}</td><td><button class="sm" data-vcid="${E(r.id)}">고치기</button></td></tr>`).join('')}</tbody></table></div></details></div>` : ''}
  ${c ? `<div class="card" data-form="c" id="vRound"><h2>${c.lg ? '매일 혈압' : `${cid === 'new' ? rs.length + 1 : rs.findIndex(r => r.id === cid) + 1}차 상담`}</h2>
    <div class="g">${F({ d: today(), ...cv }, 'd', '상담일', { type: 'date' })}${F(cv, 's', '혈압 최고', { num: 1, max: 3 })}${F(cv, 'di', '혈압 최저', { num: 1, max: 3 })}${F(cv, 'next', '다음 상담일(선택)', { type: 'date' })}${F({ by: me.name || '', ...cv }, 'by', '상담자', { max: 20 })}${F(cv, 'loc', '작업위치', { c: 's2' })}
      ${F(cv, 'memo', '상담 내용', { c: 's4', area: 1, max: 350, ph: '개인지병 및 복용약, 작업위치·내용에 따른 업무 적합성, 보호구 지급 여부 등' })}</div><div style="margin-top:10px">${K(cv, 'lg', '매일 혈압 기록(관리대장에만 나오고 상담일지에는 안 나옴)')}</div>
    ${saveBar('c')}${cid === 'new' || c.lg ? '' : sigBar(p, 'c_' + cid)}
    <div class="btns" style="justify-content:flex-start"><button data-vcid="">닫기</button>${cid === 'new' ? '' : '<button class="warn" data-vcdel="1">이 상담 기록 삭제</button>'}</div></div>` : ''}
  <div class="card" data-form="q"><h2>문진표 · 혈압 · 보건관리자 의견</h2>
    ${yn('q1', '1. 고혈압, 당뇨, 결핵, 고지혈증 등 병원에서 진단 받은 적 있습니까?')}${yn('q11', '1-1. 이후 계속적인 진료를 받고 있습니까?')}${yn('q2', '2. 복용하고 계신 약물이 있습니까?')}
    <div class="g" style="margin-top:12px">${F(v, 'ex', '3. 하루 운동', { c: 's2', ph: '예: 30분 걷기' })}${F(v, 'sm', '4. 하루 흡연', { c: 's2', ph: '예: 반 갑' })}
      ${F(v, 's0', '최초혈압 최고', { num: 1, max: 3 })}${F(v, 'd0', '최초혈압 최저', { num: 1, max: 3 })}${F(v, 's1', '검진(소견서)혈압 최고', { num: 1, max: 3 })}${F(v, 'd1', '검진(소견서)혈압 최저', { num: 1, max: 3 })}
      ${F(v, 'op', '보건관리자 의견', { c: 's4', area: 1, rows: 3, max: 200, ph: '예: 일반건강검진 제출 기한, 보호구 착용 지시 등' })}</div>
    ${saveBar('q')}</div>`;
}

/* ── 사진대지 ── */
const photos = id => Object.entries(PH[id] || {}).map(([k, v]) => ({ k, ...v })).sort((a, b) => (a.d || '').localeCompare(b.d || '') || (a.at || 0) - (b.at || 0));
const okDay = d => /^20\d\d-\d\d-\d\d$/.test(d || '') && d <= today();
const dayPics = (id, d) => photos(id).filter(x => x.d === d).flatMap(x => x.p || []);
/* 사진 날짜에 상담 기록이 없으면 만들고, 그날 ‘매일 혈압’만 있으면 상담으로 올림 → 상담일지에도 나옴 */
async function ensureRounds(id, days, by) {
  const c = { ...((W[id] || {}).c || {}) }, up = {}; let n = 0;
  for (const d of new Set(days)) {
    const l = Object.entries(c).filter(([, r]) => r.d === d); if (l.some(([, r]) => !r.lg)) continue;
    const [k, r] = l[0] || [DB.key(), { d, by, at: Date.now() }], x = { ...r, by: r.by || by }; delete x.lg; if (!l[0]) n++;
    c[k] = x; up[`vul/w/${id}/c/${k}`] = x;
  }
  if (Object.keys(up).length) { await DB.update(up); W[id] = { ...W[id], c }; }
  return n;
}
/* 사진 때문에 만들어졌던 빈 상담 기록은 그날 사진이 없어지면 지움 */
async function dropEmpty(id, day) {
  if (dayPics(id, day).length) return;
  const c = { ...((W[id] || {}).c || {}) }, up = {};
  for (const [k, r] of Object.entries(c)) if (r.d === day && !r.lg && !r.s && !r.di && !r.memo && !r.loc && !(W[id].sig || {})[`c_${k}`]) { delete c[k]; up[`vul/w/${id}/c/${k}`] = null; }
  if (Object.keys(up).length) { await DB.update(up); W[id] = { ...W[id], c }; }
}
async function loadPhotos(id, force) { if (!PH[id] || force) PH[id] = await DB.get('vul/ph/' + id) || {}; }
function photoHtml(p) {
  const id = sel;
  if (!PH[id]) { loadPhotos(id).then(() => { ver++; if (ctx.isOn()) ctx.rerender(); }, e => U.toast('사진을 불러오지 못했습니다: ' + e.message)); return '<div class="card"><p class="mut">사진을 불러오는 중…</p></div>'; }
  const l = photos(id), last = logs(p).pop(), pn = PND && PND.id === id ? PND.l : [], v = { by: (last && last.by) || me.name || '', ...draft[dk('ph')] };
  return `<div class="card" data-form="ph"><h2>상담 사진 올리기</h2>
    <div class="g">${F(v, 'by', '상담자 이름', { max: 20 })}<label class="s2">상담 사진<input type="file" id="vPh" accept="image/*" multiple ${phBusy ? 'disabled' : ''}></label></div>
    <p class="hint" role="status">${phBusy || '사진을 고른 뒤 사진마다 상담한 날짜를 넣으세요. 그 날짜의 상담일지와 사진대지에 함께 들어갑니다.'}</p>
    ${pn.length && !phBusy ? `<label style="max-width:220px">모든 사진에 같은 날짜 넣기<input type="date" id="vPAll" max="${today()}"></label><div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:12px">${pn.map((r, i) => `<div style="width:170px"><img src="${E(r.p)}" alt="새 사진 ${i + 1}" style="height:120px;max-width:100%;display:block"><input type="date" data-pnd="${i}" max="${today()}" value="${E(r.d)}" aria-label="새 사진 ${i + 1} 날짜" style="margin:6px 0"><button type="button" class="sm" data-pndx="${i}">빼기</button></div>`).join('')}</div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-pndup="1">사진 ${pn.length}장 올리기</button><button data-pndx="all">취소</button></div>` : ''}</div>
  <div class="card"><h2>개인 상담 사진 대지 <small>${l.length}줄</small></h2>
    ${l.length ? `<div style="overflow-x:auto"><table class="t"><thead><tr><th style="width:110px">일자/상담자</th><th>상담사진</th></tr></thead><tbody>${l.map(x => `<tr>${phEd === x.k ? `<td data-form="phe" style="min-width:150px">${F({ d: x.d, by: x.by, ...draft[dk('phe')] }, 'd', '일자', { type: 'date' })}${F({ d: x.d, by: x.by, ...draft[dk('phe')] }, 'by', '상담자', { max: 20 })}<div class="btns" style="justify-content:flex-start"><button class="sm pri" data-vphsave="${E(x.k)}">저장</button><button class="sm" data-vphed="">취소</button></div></td>` : `<td>${dot(x.d).slice(2)}.<br>${E(x.by)}<br><button class="sm" data-vphed="${E(x.k)}" style="margin-top:8px">날짜 수정</button><br><button class="sm warn" data-vphdel="${E(x.k)}" style="margin-top:4px">삭제</button></td>`}<td><div style="display:flex;gap:8px">${(x.p || []).map((s, i) => `<img src="${E(s)}" alt="${E(dot(x.d))} 상담 사진 ${i + 1}" style="flex:0 1 auto;min-width:0;max-width:calc(50% - 4px);max-height:220px;object-fit:contain">`).join('')}</div></td></tr>`).join('')}</tbody></table></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-vprint="ph">사진대지 인쇄</button></div>` : '<p class="mut">아직 올린 사진이 없습니다.</p>'}</div>`;
}
/* 사진을 긴 변 1100px JPEG로 줄여 저장(위치 같은 사진 속 정보도 이때 빠짐) */
async function shrinkPhoto(file) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try { await im.decode(); } catch (e) { throw new Error(`${file.name}: 열 수 없는 사진입니다(JPG·PNG로 올려 주세요)`); } finally { URL.revokeObjectURL(u); }
  const k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', .75);
}
async function pickPhotos(files) {
  const id = sel, l = PND && PND.id === id ? PND.l : []; draft[dk('ph')] = readForm('ph');
  if (l.length + files.length > 20) { U.toast('한 번에 20장까지 올릴 수 있습니다'); document.getElementById('vPh').value = ''; return; }
  const say = t => { phBusy = t; ver++; if (ctx.isOn()) ctx.rerender(); };
  try { say(`사진 ${files.length}장 준비 중…`); const add = []; for (const f of files) add.push({ d: '', p: await shrinkPhoto(f) }); PND = { id, l: [...l, ...add] }; } finally { say(''); }
}
async function addPhotos() {
  const id = sel, l = PND.l, by = readForm('ph').by, no = l.findIndex(r => !okDay(r.d)), bad = !by ? '상담자 이름을 적으세요' : no >= 0 ? `${no + 1}번째 사진의 날짜를 확인하세요(오늘까지)` : '';
  if (bad) { U.toast(bad); return; }
  draft[dk('ph')] = { by }; const days = [...new Set(l.map(r => r.d))].sort(), say = t => { phBusy = t; ver++; if (ctx.isOn()) ctx.rerender(); };
  try {
    let n = 0; for (const d of days) while (l.some(r => r.d === d)) {
      say(`올리는 중… ${n}장`); const g = l.filter(r => r.d === d).slice(0, 2), k = DB.key(), row = { d, by, at: Date.now() + n, p: g.map(r => r.p) };
      await DB.set(`vul/ph/${id}/${k}`, row); (PH[id] = PH[id] || {})[k] = row; g.forEach(r => l.splice(l.indexOf(r), 1)); n += g.length;
    }
    PND = null; const m = await ensureRounds(id, days, by);
    U.toast(m ? `사진 ${n}장을 올리고 상담 기록 ${m}건을 만들었습니다. 상담일지에서 혈압과 내용을 적으세요` : `사진 ${n}장을 상담일지와 사진대지에 넣었습니다`);
  } finally { say(''); }
}

/* ── 지난 서류 불러오기 ──
   스캔한 종이를 읽어 정리한 파일(JSON)을 이 화면에서만 열어 확인하고 고친 뒤 등록함. 스캔 그림은 저장하지 않음.
   { kind:'swp-vul', people:[{ id, img:[양식1, 양식2], v:{ base, h, f, sd:{h,f 서명일} }, w:[{ k 칸, t 까닭, c:[쪽, x1, y1, x2, y2](쪽 크기에 대한 비율) }] }] } */
const impP = () => IMP.l[IMP.i];
const impHit = x => Object.entries(W).find(([, p]) => p.imp === x.id) || Object.entries(W).find(([, p]) => !p.out && p.name === ((x.v.base || {}).name) && p.birth === ((x.v.base || {}).birth));
const impLeft = (x, all) => (x.w || []).filter(w => !w.ok && (all || w.k.startsWith('base.'))).length;
const impState = x => { const m = impHit(x), p = m && m[1]; return p && p.imp === x.id ? (p.h || p.f ? '등록 완료' : '기본 정보만 등록') : impLeft(x, true) ? `확인할 칸 ${impLeft(x, true)}` : '확인 끝'; };
async function impOpen(file) {
  let o; try { o = JSON.parse(await file.text()); } catch (e) { throw new Error('불러올 수 없는 파일입니다'); }
  if (!o || o.kind !== 'swp-vul' || !Array.isArray(o.people) || !o.people.length) throw new Error('지난 서류 파일이 아닙니다');
  IMP = { i: 0, name: file.name, dirty: false, l: o.people.map(x => ({ id: String(x.id), img: (x.img || []).filter(u => /^data:image\/jpeg;base64,[\w+/=]+$/.test(u)), v: x.v || {}, w: x.w || [], ph: (x.ph || []).filter(r => /^\d{4}-\d\d-\d\d$/.test(r.d) && /^data:image\/jpeg;base64,[\w+/=]+$/.test(r.p)) })) };
  ver++; ctx.rerender(); scrollTo(0, 0);
}
function impHtml() {
  const x = impP(), v = x.v, m = impHit(x), had = m && agreed(m[1]), H = (k, l, o) => F(v, 'h.' + k, l, o), T1 = (k, l, o) => F(v, 'f.' + k, l, o), g = (t, k, defs) => group(t, defs.map(([a, l]) => K(v, `f.${k}.${a}`, l)).join(''));
  return `<style>.impG{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:16px;align-items:start}.impS{position:sticky;top:8px;max-height:calc(100vh - 16px);overflow:auto}.impS img{display:block;width:100%;border:1px solid var(--line);margin-bottom:8px}@media(max-width:900px){.impG{grid-template-columns:1fr}.impS{position:static;max-height:60vh}}
    .impW{grid-column:1/-1;border:2px solid #e6b800;background:#fff8d6;border-radius:4px;padding:10px;margin:4px 0 8px}.impW.ok{border-color:var(--line);background:none}.impC{overflow:hidden;position:relative;background:#fff;border:1px solid var(--line);margin:6px 0}.impC img{position:absolute;max-width:none}.impW.ok .impC{display:none}.impR{display:flex;gap:6px;align-items:center;padding:4px 0;border-bottom:1px solid var(--line)}.impR input:not([type=checkbox]){min-width:0;padding:6px}.impR input[type=date]{flex:0 0 132px}.impR .n{flex:0 0 58px}.impR .w{flex:1 1 80px}.impR button{white-space:nowrap}@media(max-width:600px){.impR{flex-wrap:wrap}.impR .w{flex-basis:120px}}.impY input:not([type=checkbox]):not([type=radio]){background:#fff3a6}</style>
  <div class="card"><h2>지난 서류 확인 <small>${IMP.l.length}명</small></h2><div class="chips">${IMP.l.map((y, i) => `<button type="button" data-vimi="${i}" class="${i === IMP.i ? 'on' : ''}">${E((y.v.base || {}).name || '이름 없음')} · ${impState(y)}</button>`).join('')}</div>
    <p class="hint">노란 칸은 글씨가 흐리거나 내용이 서로 맞지 않는 곳입니다. 종이와 대 보고 고치거나 ‘맞음’을 누르세요. 모든 칸을 직접 고칠 수 있습니다. 바로 등록하지 않을 때는 ‘고친 내용 저장’을 누르세요. 이 파일은 내 PC에만 저장되고, 다음에 그 파일을 열면 이어서 할 수 있습니다.</p><div class="btns" style="justify-content:flex-start;align-items:center"><button data-vimx="1">‹ 목록</button><button class="pri" data-vims="1">고친 내용 저장</button><span id="vImSt" class="mut" role="status">${IMP.dirty ? '저장 전입니다' : ''}</span></div></div>
  <div class="impG"><div class="card impS">${x.img.map((u, i) => `<img src="${E(u)}" alt="스캔한 양식${i + 1}">`).join('')}</div>
  <div class="card" data-form="imp"><h2>기본 정보</h2><datalist id="vCos">${Object.values(ctx.companies || {}).map(c => c && c.name).filter(Boolean).map(n => `<option value="${E(n)}">`).join('')}</datalist>
    <div class="g">${F(v, 'base.name', '성명', { max: 20 })}${F(v, 'base.co', '협력회사명', { list: 'vCos', max: 40 })}${F(v, 'base.trade', '공종(직종)', { max: 30 })}${F(v, 'base.birth', '생년월일 6자리', { num: 1, max: 6 })}${F(v, 'base.phone', '연락처', { type: 'tel', max: 20 })}${F(v, 'base.edu', '신규교육일', { type: 'date' })}</div>
    <h2 style="margin-top:24px">서약서 (양식1)</h2>${group('해당사항(분류)', CAT.map(([k, l]) => K(v, 'h.' + k, l)).join(''))}<div class="g" style="margin-top:8px">${H('etcT', '그 외 지병·약물 이름', { c: 's2' })}</div>${group('제출서류', DOCS.map(([k, l]) => K(v, 'h.' + k, l)).join(''))}
    <div class="g" style="margin-top:12px">${H('work', '작업내용', { c: 's2' })}${H('rest', '휴식장소', { c: 's2' })}${H('mate', '동료근로자 이름', { max: 20 })}${H('mateP', '동료근로자 연락처', { type: 'tel', max: 20 })}${H('why', '채용사유', { c: 's2', max: 120 })}${F(v, 'sd.h', '종이 서명일', { type: 'date' })}</div>
    <h2 style="margin-top:24px">건강사실 확인서 (양식2)</h2>${g('의사로부터 진단받은 질병', 'dis', DIS)}<div class="g" style="margin-top:8px">${T1('disT', '기타 질병 이름', { c: 's2' })}</div>${g('과거에 다친 적이 있는 부위', 'inj', INJ)}${g('호흡기계 증상', 'res', RES)}${g('순환기계 증상', 'cir', CIR)}
    <div class="g" style="margin-top:12px">${T1('trN', '치료받은 질병·부상 부위', { c: 's2' })}${T1('trL', '병원 소재')}${T1('trH', '병원명')}${T1('trT', '치료 기간')}${T1('med', '복용 약물', { c: 's2', max: 120 })}${F(v, 'sd.f', '종이 서명일', { type: 'date' })}</div>${group('완치 여부', R(v, 'f.cure', 'y', '예') + R(v, 'f.cure', 'n', '아니오(치료중)'))}
    ${impLog(x)}
    <h2 style="margin-top:24px">등록</h2>${had ? '<p>이 근로자는 동의서를 이미 받았습니다.</p>' : `<div class="g">${F(v, 'sd.c', '개인정보·민감정보 동의서 서명일', { type: 'date', c: 's2' })}</div><p class="hint">종이 동의서를 받은 날짜입니다. 비워 두면 지난 서약서와 확인서의 서명을 인정해서 등록합니다. 동의서 칸에는 ‘지난 서류 서명으로 인정’이라고 남습니다.</p>`}
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-vimr="all">모두 등록</button>${had ? '' : '<button data-vimr="base">기본 정보만 등록</button>'}</div></div></div>`;
}
function impLog(x) {
  const v = x.v, c = Object.entries(v.c || {}).sort(([, a], [, b]) => (a.d || '9').localeCompare(b.d || '9')), Q = (k, l) => group(l, R(v, 'q.' + k, 'y', '예') + R(v, 'q.' + k, 'n', '아니오')), I = (i, k, l, cls, t) => `<input data-f="c.${i}.${k}" type="${t || 'text'}" class="${cls}" maxlength="${cls === 'n' ? 3 : 350}" aria-label="${l}" placeholder="${l}" value="${E(U.getPath(v, `c.${i}.${k}`))}">`;
  return `<h2 style="margin-top:24px">상담일지 · 관리대장 (양식3)</h2><div class="g">${F(v, 'q.s0', '최초혈압 최고', { num: 1, max: 3 })}${F(v, 'q.d0', '최초혈압 최저', { num: 1, max: 3 })}${F(v, 'cb', '상담자', { max: 20 })}</div>
    ${Q('q1', '1. 병원에서 진단받은 적')}${Q('q11', '1-1. 이후 계속 진료')}${Q('q2', '2. 복용 약물')}
    ${group(`날짜별 기록 ${c.length}일`, `<div style="width:100%"><p class="hint" style="margin:0 0 6px">‘상담’에 체크한 날은 상담일지와 관리대장에, 나머지는 관리대장에만 나옵니다.</p>${c.map(([i]) => `<div class="impR">${I(i, 'd', '날짜', '', 'date')}${I(i, 's', '최고', 'n')}${I(i, 'di', '최저', 'n')}${I(i, 'loc', '작업위치', 'w')}${I(i, 'memo', '특이사항', 'w')}${K(v, `c.${i}.cs`, '상담')}<button type="button" class="sm" data-vird="${i}" aria-label="이 날짜 삭제">삭제</button></div>`).join('')}<div class="btns" style="justify-content:flex-start"><button type="button" data-vira="1">+ 날짜 추가</button></div></div>`)}
    ${group(`상담 사진 ${x.ph.length}장`, '<p class="hint" style="flex:1 1 100%;margin:0">사진 날짜를 넣으면 그 날짜의 상담일지와 사진대지에 함께 들어갑니다. 위에 그 날짜 줄이 없으면 등록할 때 만들어집니다. <button type="button" class="sm" data-virm="1">지금 줄 만들기</button></p>' + x.ph.map((r, i) => `<div style="width:170px"><img src="${E(r.p)}" alt="${dot(r.d)} 상담 사진" style="height:120px;max-width:100%;display:block"><input type="date" data-phd="${i}" value="${E(r.d)}" aria-label="사진 날짜" style="margin:6px 0"><button type="button" class="sm" data-virp="${i}">사진 삭제</button></div>`).join('') + '<label style="flex:1 1 100%">사진 추가<input type="file" id="vImpPh" accept="image/*" multiple></label>')}`;
}
/* 노란 칸: 해당 칸 아래에 까닭과 스캔한 부분을 붙임 */
function impMarks() {
  const x = impP(), f = document.querySelector('#vul [data-form="imp"]'); if (!f) return;
  x.w.forEach((w, i) => {
    const el = f.querySelector(`[data-f="${CSS_ESC(w.k)}"]`), host = el && (el.closest('.impR') || el.closest('fieldset') || el.closest('label')); if (!host) return;
    const c = w.c || [], src = x.img[c[0]], W0 = c[3] - c[1], H0 = c[4] - c[2], b = document.createElement('div');
    b.className = 'impW' + (w.ok ? ' ok' : ''); b.dataset.w = i; host.classList.toggle('impY', !w.ok);
    b.innerHTML = `<b>${E(w.t)}</b>${src && W0 > 0 && H0 > 0 ? `<div class="impC" style="aspect-ratio:${(W0 / (H0 * 1.4142)).toFixed(3)};max-width:${Math.round(Math.min(560, W0 * 1100))}px"><img alt="스캔한 부분" src="${E(src)}" style="width:${(100 / W0).toFixed(1)}%;left:${(-100 * c[1] / W0).toFixed(1)}%;top:${(-100 * c[2] / H0).toFixed(1)}%"></div>` : ''}<label class="chk"><input type="checkbox" data-wok="${i}" ${w.ok ? 'checked' : ''}> 맞음</label>`;
    host.after(b);
  });
}
const CSS_ESC = k => String(k).replace(/["\\]/g, '');
function impInput(t) {
  const x = impP(), mark = (w, i, on) => { w.ok = on; const b = document.querySelector(`#vul .impW[data-w="${i}"]`); if (b) { b.classList.toggle('ok', on); b.previousElementSibling && b.previousElementSibling.classList.toggle('impY', !on); b.querySelector('[data-wok]').checked = on; } };
  if (t.type === 'file') return;
  impDirty();
  if (t.dataset.phd != null) { x.ph[t.dataset.phd].d = t.value; return; }
  if (t.dataset.wok != null) mark(x.w[t.dataset.wok], t.dataset.wok, t.checked);
  else { x.v = readForm('imp'); const k = t.dataset.f, gr = a => a.replace(/^(f\.(dis|inj|res|cir))\..*$/, '$1'); x.w.forEach((w, i) => { if (!w.ok && gr(w.k) === gr(k)) mark(w, i, true); }); }
  const c = document.querySelector(`#vul [data-vimi="${IMP.i}"]`); if (c) c.textContent = `${(x.v.base || {}).name || '이름 없음'} · ${impState(x)}`;
}
function impDirty(on = true) { IMP.dirty = on; const e = document.getElementById('vImSt'); if (e) e.textContent = on ? '저장 전입니다' : '저장했습니다'; }
addEventListener('beforeunload', e => { if (IMP && IMP.dirty) { e.preventDefault(); e.returnValue = ''; } });
/* 화면을 다시 그려도 보던 자리를 지킴 */
function impRedraw() { const y = scrollY; impDirty(); ver++; ctx.rerender(); scrollTo(0, y); }
function impMatch(x) {   // 사진 날짜의 줄에 ‘상담’ 표시, 줄이 없으면 만듦
  const c = x.v.c = { ...(x.v.c || {}) }; let n = 0;
  for (const d of new Set(x.ph.map(r => r.d).filter(okDay))) {
    const r = Object.values(c).find(y => y.d === d); if (r) { if (!r.cs) { r.cs = true; n++; } continue; }
    c[impKey(x)] = { d, cs: true }; n++;
  }
  return n;
}
const impKey = x => Math.max(-1, ...Object.keys(x.v.c || {}).map(Number), ...x.w.map(w => +(/^c\.(\d+)\./.exec(w.k) || [])[1]).filter(n => n >= 0)) + 1;
function impRow(del) {
  const x = impP(); x.v = readForm('imp'); const c = x.v.c = { ...(x.v.c || {}) };
  if (del == null) { const ks = Object.keys(c).map(Number), i = impKey(x); c[i] = { d: '', loc: ks.length ? c[Math.max(...ks)].loc : '' }; }
  else { if (!confirm(`${c[del] && c[del].d ? dot(c[del].d) : '이'} 기록을 삭제할까요?`)) return; delete c[del]; x.w = x.w.filter(w => !w.k.startsWith(`c.${del}.`)); }
  impRedraw();
}
async function impPics(files) {
  const x = impP(); x.v = readForm('imp'); for (const f of files) x.ph.push({ d: '', p: await shrinkPhoto(f) });
  impRedraw(); U.toast('추가한 사진마다 날짜를 넣으세요');
}
/* 고친 내용을 내 PC 파일로 저장(사이트에는 올라가지 않음) */
async function impSave() {
  impP().v = readForm('imp');
  const b = new Blob([JSON.stringify({ kind: 'swp-vul', people: IMP.l })], { type: 'application/json' });
  if (window.showSaveFilePicker) {
    try { const h = await showSaveFilePicker({ suggestedName: IMP.name, types: [{ accept: { 'application/json': ['.json'] } }] }), w = await h.createWritable(); await w.write(b); await w.close(); impDirty(false); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = IMP.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); impDirty(false); U.toast('다운로드 폴더에 저장했습니다');
}
async function impReg(all) {
  const x = impP(); x.v = readForm('imp'); if (all) impMatch(x);
  const v = x.v, b = v.base || {}, sd = v.sd || {}, hit = impHit(x), old = hit && hit[1], had = old && agreed(old), n = impLeft(x, all), late2 = [...Object.values(sd), ...Object.values(v.c || {}).map(c => c.d)].some(d => d > today()), cs = Object.values(v.c || {}).filter(c => c.d), ds = cs.map(c => c.d), dup = ds.find((d, i) => ds.indexOf(d) !== i), cBad = all && Object.values(v.c || {}).some(c => !c.d && (c.s || c.di || c.memo)) ? '날짜가 비어 있는 기록이 있습니다' : all && dup ? `${dot(dup)} 기록이 두 줄입니다. 하나로 정리하세요` : all && x.ph.some(r => !r.d || r.d > today()) ? '상담 사진의 날짜를 확인하세요' : all && cs.map(c => bpBad(c.s, c.di) && `${dot(c.d)} ${bpBad(c.s, c.di)}`).find(Boolean);
  const bad = !b.name ? '성명을 적으세요' : !b.co ? '협력회사명을 적으세요' : !okBirth(b.birth || '') ? '생년월일 6자리를 확인하세요 (예: 580702)' : late2 ? '날짜가 오늘보다 뒤인 칸이 있습니다' : all && (cs.length || x.ph.length) && !v.cb ? '상담자 이름을 적으세요' : cBad || (all && bpBad((v.q || {}).s0, (v.q || {}).d0)) ? cBad || '최초혈압을 다시 확인하세요' : '';
  if (bad) { U.toast(bad); return; }
  if (n && !confirm(`노란 칸 ${n}개를 아직 확인하지 않았습니다.\n지금 값으로 등록하고 나중에 근로자 화면에서 확인할까요?`)) { const y = document.querySelector('#vul .impW:not(.ok)'); if (y) y.scrollIntoView({ block: 'center' }); return; }
  if (old && !confirm(`${b.name}(${bdot(b.birth)}) 근로자가 이미 등록되어 있습니다.\n이 내용으로 ${all && (old.h || old.f) ? '서약서·건강사실 확인서·상담 기록까지 ' : ''}바꿀까요?`)) return;
  const id = hit ? hit[0] : DB.key(), by = me.name || '', at = d => d ? Date.parse(d + 'T12:00:00+09:00') : 0, p = { at: Date.now(), by, ...(old || {}), ...b, imp: x.id };
  delete p.chk; const chk = x.w.filter(w => !w.ok && (all || w.k.startsWith('base.'))).map(w => w.t); if (chk.length) p.chk = chk;
  if (all) {
    const h = { ...(v.h || {}) }, f = { ...(v.f || {}) }; if (h.etcT) h.etc = true; if (f.disT) { f.dis = { ...(f.dis || {}), etc: true }; delete f.dis.no; }
    if (v.q) p.q = { ...(p.q || {}), ...v.q };
    if (cs.length) p.c = { ...Object.fromEntries(Object.entries(p.c || {}).filter(([k]) => !k.startsWith('im'))), ...Object.fromEntries(cs.map(({ cs: y, ...c }) => ['im' + c.d.replace(/-/g, ''), { ...c, ...(y ? {} : { lg: true }), by: v.cb, at: at(c.d) }])) };
    delete p.h; delete p.f; if (Object.keys(h).length) p.h = h; if (Object.keys(f).length) p.f = f;
    p.sig = { ...(p.sig || {}) }; const put = (k, d) => { p.sig[k] = { at: at(d), via: 'paper', h: hash(p, k), by }; };
    if (!had || (old.sig.consent.via === 'old' && sd.c)) { put('consent', sd.c || sd.h || sd.f); if (!sd.c) p.sig.consent.via = 'old'; }
    for (const k of ['h', 'f']) { const q2 = missing(p, k), was = sigOf(p, k); if (q2) { U.toast(`${TITLE[k]}: ${q2}`); return; } if (!(was && was.ok && was.via === 'qr')) put(k, sd[k]); }   // 종이에 서명은 있는데 날짜가 없으면 at 0
  }
  const up = { ['vul/w/' + id]: p }; if (all) { Object.keys(await DB.get('vul/ph/' + id) || {}).filter(k => k.startsWith('im')).forEach(k => { up[`vul/ph/${id}/${k}`] = null; }); x.ph.forEach((r, i) => { up[`vul/ph/${id}/im${r.d.replace(/-/g, '')}_${i}`] = { d: r.d, by: v.cb, at: at(r.d) + i, p: [r.p] }; }); }
  await DB.update(up); W[id] = p; delete PH[id];
  U.toast(`${b.name} 님을 ${all ? '' : '기본 정보만 '}등록했습니다`);
  const nx = IMP.l.findIndex((y, i) => i > IMP.i && !Object.values(W).some(q3 => q3.imp === y.id)); if (nx > 0) IMP.i = nx;
  ver++; ctx.rerender(); scrollTo(0, 0);
}

/* ── 저장 ── */
const bpBad = (s, d, must) => { if (!s && !d) return must ? '혈압을 적으세요' : ''; const a = Number(s), b = Number(d); return !(a >= 50 && a <= 260 && b >= 30 && b <= 180 && a > b) ? '혈압 최고·최저를 다시 확인하세요' : ''; };
async function save(s) {
  const v = readForm(s), t = Date.now(), by = me.name || '';
  let bad = '';
  if (s === 'base') bad = !v.name ? '성명을 적으세요' : !v.co ? '협력회사명을 적으세요' : !v.trade ? '공종(직종)을 적으세요' : !okBirth(v.birth || '') ? '생년월일 6자리를 확인하세요 (예: 580702)' : '';
  if (s === 'h' && v.etcT && !v.etc) v.etc = true;
  if (s === 'f' && v.disT) { v.dis = v.dis || {}; v.dis.etc = true; delete v.dis.no; }
  if (s === 'q') bad = bpBad(v.s0, v.d0) || bpBad(v.s1, v.d1);
  if (s === 'c') bad = !v.d ? '상담일을 고르세요' : v.d > today() ? '상담일이 오늘보다 뒤입니다' : bpBad(v.s, v.di, !(cid !== 'new' && !(((W[sel] || {}).c || {})[cid] || {}).s)) || (!v.memo ? '상담 내용을 적으세요' : v.next && v.next <= v.d ? '다음 상담일은 상담일보다 뒤여야 합니다' : '');
  if (bad) { U.toast(bad); return; }
  const old = dk(s);
  if (s === 'base') {
    if (sel === '') {
      const dup = Object.values(W).find(p => p.name === v.name && p.birth === v.birth && !p.out); if (dup && !confirm(`${v.name}(${bdot(v.birth)}) 근로자가 이미 등록되어 있습니다. 따로 하나 더 등록할까요?`)) return;
      const id = DB.key(); await DB.set('vul/w/' + id, { ...v, at: t, by }); delete draft[old]; sel = id; sec = 'base';
    } else await DB.update(Object.fromEntries(['name', 'co', 'trade', 'birth', 'phone', 'edu'].map(k => [`vul/w/${sel}/${k}`, v[k] || null])));
  } else if (s === 'c') { const id = cid === 'new' ? DB.key() : cid, prev = ((W[sel] || {}).c || {})[id] || {}; await DB.set(`vul/w/${sel}/c/${id}`, { ...v, at: prev.at || t, by: v.by || prev.by || by }); cid = id; }
  else await DB.set(`vul/w/${sel}/${s}`, Object.keys(v).length ? v : null);
  delete draft[old]; ver++; U.toast('저장했습니다'); ctx.rerender();
}
/* 서명받기 전에 비어 있으면 안 되는 칸 */
function missing(p, k) {
  if (draft[dk(k === 'consent' ? 'base' : k.startsWith('c_') ? 'c' : k)]) return '적은 내용을 먼저 저장하세요';
  if (k === 'h') { const h = p.h || {}; return !picked(h, CAT).length ? '해당사항을 하나 이상 고르세요' : age(p.birth) >= OLD && !h.why ? `만 ${OLD}세 이상이라 채용사유를 적어야 합니다` : ''; }
  if (k === 'f') { const f = p.f || {}, m = [['dis', DIS, '진단받은 질병'], ['inj', INJ, '다친 부위'], ['res', RES, '호흡기계 증상'], ['cir', CIR, '순환기계 증상']].find(([x, d]) => !picked(f[x], d).length); return m ? `‘${m[2]}’에 답을 고르세요(없으면 아니오·없다)` : ''; }
  return '';
}

/* ── QR 서명 ── */
function loadQr() { if (window.QRCode) return Promise.resolve(); return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js'; s.onload = res; s.onerror = () => rej(new Error('QR 만들기 도구를 불러오지 못했습니다(인터넷 연결 확인)')); document.head.appendChild(s); }); }
async function askSign() {
  const id = sel, p = W[id]; if (['base', 'h', 'f'].some(s => draft[dk(s)])) { U.toast('적은 내용을 먼저 저장하세요'); return; }
  await loadQr();
  const tk = [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join(''), path = 'vul/sign/' + tk, exp = Date.now() + off + SIGN_MIN * 60000;
  await DB.set(path, { w: id, k: 'consent', all: true, n: p.name, co: p.co, old: age(p.birth) >= OLD, cur: { h: p.h || null, f: p.f || null }, exp, by: me.name || '' });
  const url = new URL('vsign.html#' + tk, location.href).href, el = document.createElement('div'), back = document.activeElement;
  el.className = 'modal'; el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="QR 작성·서명" style="text-align:center;max-width:420px"><h2 style="text-align:left">${E(p.name)} 님 작성·서명</h2><p style="margin:0 0 12px">동의서 → 서약서 → 건강사실 확인서 → 서명 한 번</p><div id="vQrBox" style="display:inline-block;padding:12px;background:#fff"></div>
    <p style="margin:12px 0 4px"><b>근로자 본인 휴대폰으로 찍어 주세요</b><br>서명이 끝날 때까지 이 창을 열어 두세요</p><p class="mut" id="vLeft" style="margin:0"></p><div class="btns" style="justify-content:center"><button type="button" data-x="1">취소</button></div></div>`;
  document.body.appendChild(el); new QRCode(el.querySelector('#vQrBox'), { text: url, width: 240, height: 240, correctLevel: QRCode.CorrectLevel.M });
  let un = null, tm = null, closed = false;
  const close = async drop => { if (closed) return; closed = true; if (un) un(); clearInterval(tm); removeEventListener('keydown', esc); el.remove(); if (back && back.isConnected) back.focus(); if (drop) await DB.set(path, null).catch(() => {}); };
  const esc = e => { if (e.key === 'Escape') close(true); };
  addEventListener('keydown', esc); el.querySelector('[data-x]').onclick = () => close(true); el.querySelector('[data-x]').focus();
  const tick = () => { const s = Math.max(0, Math.round((exp - Date.now() - off) / 1000)); el.querySelector('#vLeft').textContent = `남은 시간 ${Math.floor(s / 60)}분 ${U.pad(s % 60)}초`; if (!s) { close(true); U.toast('QR 시간이 지났습니다. 다시 눌러 주세요'); } };
  tick(); tm = setInterval(tick, 1000);
  let got = false;
  un = DB.watch(path + '/done', async v => { if (!v || got) return; got = true;
    try { await harvest(); await close(false); U.toast(`${p.name} 님이 작성하고 서명했습니다`); } catch (e) { U.toast('서명을 옮기지 못했습니다: ' + e.message); } });
}

/* 종이 서명: 지난 서류도 넣을 수 있게 서명한 날짜를 고름 */
function askPaper(k) {
  const id = sel, p = W[id], m = missing(p, k); if (m) { U.toast(m); return; }
  const s = sigOf(p, k), was = s && s.via === 'paper' ? (s.at ? kst(s.at).slice(0, 10) : '') : k.startsWith('c_') ? ((p.c || {})[k.slice(2)] || {}).d : today(), el = document.createElement('div'), back = document.activeElement;
  el.className = 'modal'; el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="종이 서명" style="max-width:420px"><h2>${E(p.name)} 님 종이 서명</h2><p style="margin:0 0 12px">${E(titleOf(p, k))}</p><label>종이에 서명한 날짜<input type="date" max="${today()}" value="${E(was)}"></label><p class="hint">서명한 종이는 따로 보관하세요.</p><div class="btns"><button type="button" data-x="1">취소</button><button type="button" class="pri" data-ok="1">저장</button></div></div>`;
  document.body.appendChild(el); const inp = el.querySelector('input'); inp.focus();
  const close = () => { removeEventListener('keydown', esc); el.remove(); if (back && back.isConnected) back.focus(); }, esc = e => { if (e.key === 'Escape') close(); };
  addEventListener('keydown', esc); el.querySelector('[data-x]').onclick = close;
  el.querySelector('[data-ok]').onclick = async e => {
    const d = inp.value; if (!d || d > today()) { U.toast('날짜를 확인하세요(오늘까지)'); return; }
    const btn = e.target; btn.disabled = true;
    try { await DB.set(`vul/w/${id}/sig/${k}`, { at: d === today() ? Date.now() + off : Date.parse(d + 'T12:00:00+09:00'), via: 'paper', h: hash(W[id], k), by: me.name || '' }); close(); U.toast('종이 서명으로 기록했습니다'); }
    catch (x) { btn.disabled = false; U.toast('저장하지 못했습니다: ' + x.message); }
  };
}

/* ── 인쇄 ── */
const box = on => on ? '☑' : '☐';
const signCell = (p, k, label) => { const s = sigOf(p, k), ok = s && s.ok && s.via === 'qr'; return `${label} <b>${E(p.name)}</b> ${ok ? `<span class="sg">QR 서명 ${stamp(s.at)}</span>` : '<span class="in">(인)</span>'}`; };
const dateLine = (p, k) => { const s = sigOf(p, k); return s && s.ok && s.at && s.via !== 'old' ? kst(s.at).slice(0, 10).replace(/^(\d+)-(\d+)-(\d+)$/, '$1년 $2월 $3일') : '20&emsp;&emsp;년&emsp;&emsp;월&emsp;&emsp;일'; };
function pgConsent(p) {
  const c = VUL_TEXT.consent.ko, s = sigOf(p, 'consent'), qr = s && s.ok && s.via === 'qr', ck = l => `<p class="ag">${box(qr)} ${E(l)}</p>`;
  return `<section class="pg"><h1 class="bx">${E(c.t)}</h1><table><tr><th>협력회사명</th><td>${E(p.co)}</td><th>공종</th><td>${E(p.trade)}</td></tr><tr><th>성명</th><td>${E(p.name)}</td><th>생년월일</th><td>${E(bdot(p.birth))}</td></tr></table>
    <table class="mt">${['purpose', 'p', 's', 'keep', 'who', 'where', 'no'].map(k => `<tr><th style="width:36mm">${E(c[k][0])}</th><td class="l">${E(c[k][1])}</td></tr>`).join('')}</table>
    <div class="mt">${ck(c.a1)}${ck(c.a2)}</div><p class="ct mt2">${dateLine(p, 'consent')}</p><p class="ct sn">${signCell(p, 'consent', '동의인 :')}</p><p class="ct to">${COMPANY} ${SITE} 현장소장 귀하</p></section>`;
}
/* 본사 엑셀에서 그대로 뽑은 빈 양식(vform-*.svg)을 바탕에 깔고 값만 얹음. 좌표는 A4 왼쪽 위부터 pt */
const sheet = (n, body, land) => `<section class="pf${land ? ' ld' : ''}"><img class="bgf" src="${E(new URL(`vform-${n}.svg?v=${window.APP_V || ''}`, location.href).href)}" alt="" onerror="document.querySelector('.bar span').textContent='양식 그림을 불러오지 못했습니다. 창을 닫고 다시 눌러 주세요'">${body}</section>`;
const T = (x1, y1, x2, y2, t, c, fs) => t == null || t === '' ? '' : `<div class="v ${c || ''}" style="left:${x1}pt;top:${y1}pt;width:${(x2 - x1).toFixed(1)}pt;height:${(y2 - y1).toFixed(1)}pt;font-size:${fs || 11}pt"><span>${t}</span></div>`;
const V = (on, x, y, z) => on ? `<div class="vv" style="left:${x}pt;top:${z ? y : y + 1.3}pt;width:${z || 10}pt;height:${z || 10}pt">V</div>` : '';
const qrMark = (p, k) => { const s = sigOf(p, k); return s && s.ok && s.via === 'qr' ? `<span class="sg">QR 서명 ${stamp(s.at)}</span>` : ''; };
function pgPledge(p) {
  const h = p.h || {}, etc = [h.dm && '당뇨', h.etc && (h.etcT || '그 외')].filter(Boolean).join(', '), A = [182.3, 296.8], B = [405.8, 519.8], Y = [115.2, 141.9, 168.5, 195.2];
  const c = (X, i, t) => T(X[0], Y[i], X[1], Y[i + 1], E(t), '', 12);
  return sheet('1', c(A, 0, p.co) + c(B, 0, bdot(p.birth)) + c(A, 1, p.name) + c(B, 1, p.trade) + c(A, 2, p.phone) + c(B, 2, h.work)
    + V(h.hbp || h.lbp, 151.4, 201, 14) + V(h.old, 263.3, 201, 14) + V(h.dm || h.etc, 377, 201, 14) + T(450, 200, 488, 216, E(etc), 'n', 10)
    + V(h.op, 151.4, 228, 14) + V(h.gen, 263.3, 228, 14) + V(h.pre, 377, 228, 14)
    + T(128, 248.4, 296.8, 301.7, E(h.rest), '', 12) + T(394, 248.4, 519, 275.1, E(h.mate), 'l', 12) + T(396, 275.1, 519, 301.7, E(h.mateP), 'l', 12)
    + T(128, 301.7, 519.8, 332.6, h.why ? E(h.why) : '<i>(만 68세 이상 고령근로자 채용 시 작성)</i>', '', 12)
    + T(175, 347, 228, 363, E(p.name), 'n', 11) + T(277, 672, 365, 690, E(p.name), 'n', 12) + T(394, 672, 555, 690, qrMark(p, 'h'), 'l n', 9));
}
function pgFact(p) {
  const f = p.f || {}, dis = f.dis || {}, s = sigOf(p, 'f'), dt = s && s.ok && s.at ? kst(s.at) : '', A = [118.7, 281.5], B = [355.1, 548.6];
  const g = (k, y, xs) => Object.entries(xs).map(([x, l]) => V(f[k] && f[k][x], l, y)).join('');
  return sheet('2', T(A[0], 131.8, A[1], 155.1, E(p.co)) + T(B[0], 131.8, B[1], 155.1, E(p.trade)) + T(A[0], 155.1, A[1], 178, E(p.name)) + T(B[0], 155.1, B[1], 178, E(bdot(p.birth)))
    + V(DIS.some(([k]) => k !== 'no' && dis[k]), 48, 220.5) + V(dis.no, 48, 263.5) + g('dis', 220.5, { dm: 135, bp: 257, al: 371.4 }) + g('dis', 242, { gout: 135, ar: 257, etc: 371.4 }) + T(420, 240, 451, 254, E(f.disT), 'n', 9)
    + g('inj', 327, { sh: 47, nk: 103.7, arm: 151.4, hand: 227.1, bk: 328.2 }) + g('inj', 349, { leg: 47, no: 148 }) + g('res', 407.6, { chest: 47, cough: 226.3, no: 384 }) + g('cir', 465.6, { head: 47, red: 224, no: 384.5 })
    + T(163, 521, 546, 538, E(f.trN), 'l', 9.5) + T(166, 543, 281, 560, E(f.trL), 'l', 9.5) + T(316, 543, 417, 560, E(f.trH), 'l', 9.5) + T(443, 543, 547, 560, E(f.trT), 'l', 9.5) + T(266, 564, 547, 581, E(f.med), 'l', 9.5)
    + V(f.cure === 'y', 120.6, 588.6) + V(f.cure === 'n', 155.3, 588.6)
    + (dt ? T(261, 688, 275, 704.5, dt.slice(2, 4), 'n', 12) + T(288, 688, 304, 704.5, dt.slice(5, 7), 'n', 12) + T(317.5, 688, 333.5, 704.5, dt.slice(8, 10), 'n', 12) : '')
    + T(193, 723.5, 252, 740.5, E(p.co), 'n', 11) + T(193, 759, 252, 776, E(p.co), 'n', 11) + T(331, 759, 385, 776, E(p.name), 'n', 11.5) + T(408, 759, 566, 776, qrMark(p, 'f'), 'l n', 9));
}
function pgLog(p, id) {
  const h = p.h || {}, v = p.q || {}, rs = logs(p), M = 142.5, N = 406.5, L = 494.5, Z = 555;
  const rh = (c, n) => c ? `${n}차측정(${dot(c.d).slice(2).replace(/\./g, '. ')})&ensp;&ensp;혈압 : ${E(c.s)} / ${E(c.di)}` : '__차측정(&emsp;&ensp;.&emsp;&ensp;.&emsp;&ensp;)&ensp;&ensp;혈압 :&emsp;&emsp;&ensp;/';
  /* 두 칸씩 한 줄: ys = [제목 위, 제목 아래, 내용 아래] */
  const cells = (from, ys) => ys.map(([a, b, d], i) => [[92.8, 317], [317, Z]].map(([x1, x2], j) => { const n = from + i * 2 + j, c = rs[n], q = c && qrMark(p, 'c_' + c.id);
    const pic = c ? dayPics(id, c.d).slice(0, 4) : [], end = d - (q ? 20 : 4), tx = c ? `${c.loc ? `작업위치: ${E(c.loc)}\n` : ''}${E(c.memo)}` : '', mid = pic.length ? b + 4 + (!tx ? 0 : (c.memo || '').length > 50 ? 62 : 30) : end;   // 사진이 있으면 글은 위, 사진은 아래
    return T(x1 + 12, a, x2 - 2, b, rh(c, n + 1), 'l n', 10) + (c ? (tx && T(x1 + 5, b + 4, x2 - 5, mid, tx, 'l t', 10)) + (pic.length ? `<div class="phr" style="left:${x1 + 5}pt;width:${x2 - x1 - 10}pt;top:${(mid + 2).toFixed(1)}pt;height:${(end - mid - 2).toFixed(1)}pt">${pic.map(u => `<img src="${E(u)}" alt="" style="max-width:calc(${100 / pic.length}% - 3pt)">`).join('')}</div>` : '') + T(x1 + 5, d - 18, x2 - 5, d - 3, q && `근로자 ${E(p.name)} ${q}`, 'r n', 8.5) : ''); }).join('')).join('');
  const yn = (k, a, b) => T(N, a, L, b, `예(&nbsp;${E(v[k + 'T']) || '&emsp;&emsp;&emsp;&emsp;'}&nbsp;)`, '', 10) + V(v[k] === 'y', N + 2, (a + b) / 2 - 5) + V(v[k] === 'n', L + 3, (a + b) / 2 - 5);
  const k = (on, t) => `<span class="k">□${on ? '<b>V</b>' : ''}</span>${t}`, other = [h.lbp && '저혈압', h.etc && (h.etcT || '있음')].filter(Boolean).join(', ');
  const out = [sheet('3', T(M, 92.3, 317, 127.1, `${E(p.co)} (${E(p.trade)})`) + T(N, 92.3, Z, 127.1, E(p.name)) + T(M, 127.1, 317, 161.9, E(bdot(p.birth))) + T(N, 127.1, Z, 161.9, `${dot(p.edu)} /<br>${E(bp(v.s0, v.d0))}`, '', 10)
    + T(M, 161.9, Z, 194.4, `${k(h.old, '고령자')}, ${k(h.hbp, '고혈압(혈압약)')}, ${k(h.dm, '당뇨약')}, ${k(h.lbp || h.etc, '그 외 약물')} ( ${E(other) || '&emsp;&emsp;&emsp;&emsp;&emsp;'} )`, 'n', 10.5)
    + yn('q1', 194.4, 227.8) + yn('q11', 227.8, 251.2) + yn('q2', 251.2, 274.6) + T(N, 274.6, L, 298, E(v.ex), '', 10) + T(N, 298, L, 333, E(v.sm), '', 10)
    + cells(0, [[333, 353.5, 524], [524, 540.7, 768]]) + T(94, 769, 553, 796, E(v.op), '', 10))];
  for (let i = 4; i < rs.length; i += 8) out.push(sheet('3b', T(300, 36, Z, 50, `${E(p.co)} ${E(p.name)}`, 'r n', 9) + cells(i, [[52.9, 69.6, 236.4], [236.4, 253.1, 419.9], [419.9, 436.6, 603.5], [603.5, 620.1, 787]])));
  return out.join('');
}
const CSS = `@page{size:A4 portrait;margin:0}*{box-sizing:border-box}body{margin:0;font-family:"NanumGothic","나눔고딕","Malgun Gothic",sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;background:#212121;color:#fff;padding:10px 14px;display:flex;gap:12px;align-items:center;z-index:2}.bar button{font:inherit;font-weight:700;padding:8px 18px;border-radius:4px;border:0;background:#fff;color:#212121;cursor:pointer}
.pg,.pf{overflow:hidden;margin:0 auto;break-after:page;position:relative}.pg{width:210mm;height:296mm;padding:10mm;font-size:12.5px;line-height:1.5}.pf{width:595.2pt;height:841pt}.pf.ld{width:841.7pt;height:594.5pt}.pg:last-of-type,.pf:last-of-type{break-after:auto}@media screen{body{background:#eee}.pg,.pf{margin:12px auto;background:#fff}}@media print{.bar{display:none}}
.bgf{position:absolute;left:0;top:0;width:595.2pt;height:841.68pt}.ld .bgf{width:841.68pt;height:595.2pt}
.v{position:absolute;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1.3;padding:0 1.5pt;overflow:hidden}.v span{overflow-wrap:anywhere;max-width:100%}.v.l{justify-content:flex-start;text-align:left}.v.r{justify-content:flex-end;text-align:right}.v.t{align-items:flex-start;line-height:1.45}.v.t span{white-space:pre-wrap}.v.n>span{white-space:nowrap;max-width:none}
.vv{position:absolute;display:flex;align-items:center;justify-content:center;font:700 11pt/1 Arial,sans-serif}.k{position:relative}.k b{position:absolute;left:0;right:0;top:.06em;text-align:center;font:700 1em/1.2 Arial,sans-serif}
h1{text-align:center;font-size:25px;margin:0 0 5mm;line-height:1.3}h1.bx{border:2px solid #111;padding:2mm}p{margin:0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #333;padding:1.8mm 2mm;text-align:center;font-weight:400;overflow-wrap:anywhere}th{background:#d9d9d9;font-weight:600}
.l{text-align:left!important}i{color:#777}.ct{text-align:center}.mt{margin-top:5mm}.mt2{margin-top:9mm}.ag{font-size:14px;font-weight:700;margin:2mm 0}
.sn{margin-top:4mm;font-size:14px}.sn b{padding:0 2mm}.sg{border:1px solid #333;border-radius:2mm;padding:.3mm 2mm;font-size:.9em;white-space:nowrap}.in{padding-left:14mm}.to{margin-top:10mm;font-size:16px;font-weight:700}
.phr{position:absolute;display:flex;gap:6pt;align-items:center;justify-content:center}.phr img{max-width:calc(50% - 3pt);max-height:100%;object-fit:contain}`;
/* 칸보다 긴 글은 글자를 줄이고, 그래도 넘치면 끝을 … 로 자름 */
const FIT = `document.querySelectorAll('.v').forEach(function(x){var s=x.firstChild,f=parseFloat(x.style.fontSize),o=function(){return s.offsetHeight>x.clientHeight+1||s.offsetWidth>x.clientWidth+1};while(o()&&f>4.5){f-=.25;x.style.fontSize=f+'pt'}var t=s.textContent;while(o()&&t.length>1){t=t.slice(0,-3);s.textContent=t+'…'}})`;
function pgPhoto(p, id) {
  const l = photos(id), out = [], Y = [108.4, 285.7, 463.4, 641.1, 817.9]; for (let i = 0; i < Math.max(1, l.length); i += 4) out.push(l.slice(i, i + 4));
  return out.map(g => sheet('5', T(300, 72, 569, 86, `${E(p.co)} ${E(p.name)}`, 'r n', 9) + g.map((x, i) => T(23, Y[i], 91, Y[i + 1], `${dot(x.d).slice(2)}.<br>${E(x.by)}`)
    + `<div class="phr" style="left:95pt;width:471pt;top:${Y[i] + 4}pt;height:${(Y[i + 1] - Y[i] - 8).toFixed(1)}pt">${(x.p || []).map(s => `<img src="${E(s)}" alt="">`).join('')}</div>`).join(''))).join('');
}
function openPrint(title, body, css) {
  const w = window.open('', '_blank'); if (!w) { U.toast('팝업이 막혔습니다. 이 사이트의 팝업을 허용해 주세요'); return; }
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${E(title)}</title><style>${CSS}${css || ''}</style></head><body><div class="bar"><button onclick="print()">인쇄하기</button><span>${E(title)}</span></div>${body}<script>${FIT}<\/script></body></html>`); w.document.close();
}
async function printDoc(k) {
  const id = sel, p = W[id], s = k === 'consent' ? 'base' : k;
  if (k === 'all' ? Object.keys(draft).some(x => x.startsWith(sel + '|') && x !== sel + '|ph') : (k !== 'ph' && draft[dk(s)]) || (k === 'q' && draft[dk('c')])) { U.toast('적은 내용을 먼저 저장하세요'); return; }
  if (k === 'all' || k === 'ph' || k === 'q') await loadPhotos(id, true);
  const P = { consent: pgConsent, h: pgPledge, f: pgFact, q: x => pgLog(x, id), ph: x => pgPhoto(x, id) };
  openPrint(`취약근로자 ${p.name}`, k === 'all' ? pgConsent(p) + pgPledge(p) + pgFact(p) + pgLog(p, id) + (photos(id).length ? pgPhoto(p, id) : '') : P[k](p));
}
const docsText = h => picked(h, DOCS).map(([, l]) => `${l}(O)`).join(', ');
function printLedger() {
  const l = people().sort((a, b) => (a.edu || '').localeCompare(b.edu || '') || (a.at || 0) - (b.at || 0)); if (!l.length) { U.toast('인쇄할 근로자가 없습니다'); return; }
  const sets = Math.max(1, Math.ceil(Math.max(...l.map(p => rounds(p).length)) / 2)), out = [];
  const X = [54.3, 75.5, 126.1, 170.7, 203.2, 248.6, 283.9, 317.8, 368.5, 392.5, 416.5, 440.5, 464.5, 511.3, 535.1, 559.7, 584.3, 608.9, 648.3, 672.1, 696.7, 721.3, 745.9, 785.4];
  const Y = [119.3, 140.1, 160.3, 180.6, 200.9, 221.2, 241.5, 261.8, 281.5, 301.1, 320.8, 340.5, 360.2, 379.9, 399.6, 419.3, 438.9, 458.6, 478.3, 492.8, 507.3, 521.9, 536.4, 550.9];
  const rc = c => c ? [dot(c.d).slice(2), c.s, c.di, c.loc, c.memo] : ['', '', '', '', ''];
  for (let s = 0; s < sets; s++) for (let a = 0; a < l.length; a += 23) {   // 한 장에 23명, 상담 2회씩(양식 그대로)
    out.push(sheet('4', Array.from({ length: 23 }, (_, j) => { const p = l[a + j]; if (!p) return T(X[0], Y[j], X[1], Y[j + 1], a + j + 1, '', 7.5);
      const v = p.q || {}, r = rounds(p); return [a + j + 1, p.edu, p.co, p.name, bdot(p.birth), p.trade, catText(p.h), docsText(p.h), v.s0, v.d0, v.s1, v.d1, p.out ? 'O' : 'X', ...rc(r[s * 2]), ...rc(r[s * 2 + 1])].map((t, i) => T(X[i], Y[j], X[i + 1], Y[j + 1], E(t), i === 13 || i === 18 ? 'n' : '', 7.5)).join(''); }).join('')
      + (sets > 1 ? T(600, 64, 785, 78, `상담 ${s * 2 + 1}·${s * 2 + 2}차`, 'r n', 8) : ''), true));
  }
  openPrint('취약근로자 관리대장', out.join(''), '@page{size:A4 landscape;margin:0}');
}
function csv() {
  const l = people(), n = Math.max(0, ...l.map(p => rounds(p).length)), cell = v => { v = String(v == null ? '' : v); if (/^[=+\-@]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  if (!l.length) { U.toast('내려받을 근로자가 없습니다'); return; }
  const rows = [['NO', '신규교육일자', '협력회사', '성명', '생년월일', '직종', '분류', '제출서류', '최초혈압 최고', '최초혈압 최저', '검진혈압 최고', '검진혈압 최저', '퇴사 여부', ...Array.from({ length: n }, (_, i) => ['날짜', '최고', '최저', '작업위치', '상담내용'].map(x => `${i + 1}차 ${x}`)).flat()],
    ...l.map((p, i) => { const v = p.q || {}; return [i + 1, p.edu, p.co, p.name, bdot(p.birth), p.trade, catText(p.h), docsText(p.h), v.s0, v.d0, v.s1, v.d1, p.out ? 'O' : 'X', ...rounds(p).flatMap(c => [c.d, c.s, c.di, c.loc, c.memo])]; })];
  U.download(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `취약근로자_관리대장_${today()}.csv`);
}

/* ── 누르기 ── */
async function click(e) {
  const b = e.target.closest('#vul button, #vul tr[data-vsel]'); if (!b) return false; const d = b.dataset, go = () => { ctx.rerender(); scrollTo(0, 0); };
  if (d.vretry) { err = ''; ctx.rerender(); return true; }
  if (d.vf != null) { listF = d.vf; ctx.rerender(); return true; }
  if (d.vnew) { sel = ''; sec = 'base'; go(); return true; }
  if (d.vsel) { sel = d.vsel; sec = agreed(W[sel]) ? 'q' : 'base'; cid = null; go(); return true; }
  if (d.vback) { if (sel === '') delete draft['|base']; sel = null; cid = null; go(); return true; }
  if (d.vphdel) { if (!confirm('이 줄의 사진을 삭제할까요? 되돌릴 수 없습니다.')) return true; const od = PH[sel][d.vphdel].d; await DB.set(`vul/ph/${sel}/${d.vphdel}`, null); delete PH[sel][d.vphdel]; await dropEmpty(sel, od); ver++; ctx.rerender(); return true; }
  if (d.vphed != null) { phEd = d.vphed || null; delete draft[dk('phe')]; ver++; ctx.rerender(); return true; }
  if (d.vphsave) { const v = readForm('phe'), k = d.vphsave, bad = !v.d ? '일자를 고르세요' : v.d > today() ? '일자가 오늘보다 뒤입니다' : !v.by ? '상담자 이름을 적으세요' : ''; if (bad) { U.toast(bad); return true; }
    const od = PH[sel][k].d; await DB.update({ [`vul/ph/${sel}/${k}/d`]: v.d, [`vul/ph/${sel}/${k}/by`]: v.by }); Object.assign(PH[sel][k], v); const m = await ensureRounds(sel, [v.d], v.by); if (od !== v.d) await dropEmpty(sel, od); delete draft[dk('phe')]; phEd = null; ver++; U.toast(m ? '날짜를 고치고 그 날짜의 상담 기록을 만들었습니다' : '날짜를 고쳤습니다'); ctx.rerender(); return true; }
  if (d.pndx) { if (d.pndx === 'all') PND = null; else { PND.l.splice(+d.pndx, 1); if (!PND.l.length) PND = null; } ver++; ctx.rerender(); return true; }
  if (d.pndup) { b.disabled = true; try { await addPhotos(); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vsec) { phEd = null; delete draft[dk('phe')]; if (d.vsec === 'ph') delete PH[sel]; sec = d.vsec; ctx.rerender(); return true; }
  if (d.vsave) { b.disabled = true; try { await save(d.vsave); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vcid != null) { if (draft[dk('c')] && !confirm('저장하지 않은 상담 내용이 있습니다. 버리고 넘어갈까요?')) return true; delete draft[dk('c')]; ver++; cid = d.vcid || null; ctx.rerender(); const x = document.getElementById('vRound'); if (x) x.scrollIntoView({ block: 'start' }); return true; }
  if (d.vcdel) { if (!confirm('이 상담 기록을 삭제할까요? 되돌릴 수 없습니다.')) return true; const id = cid; cid = null; delete draft[dk('c')]; await DB.update({ [`vul/w/${sel}/c/${id}`]: null, [`vul/w/${sel}/sig/c_${id}`]: null }); return true; }
  if (d.vchk != null) { const l = W[sel].chk.filter((_, i) => i !== +d.vchk); await DB.set(`vul/w/${sel}/chk`, l.length ? l : null); return true; }
  if (d.vqr) { b.disabled = true; try { await askSign(); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vpaper) { askPaper(d.vpaper); return true; }
  if (d.vprint) { await printDoc(d.vprint); return true; }
  if (d.vimp) { document.getElementById('vImp').click(); return true; }
  if (d.vimi != null) { IMP.i = +d.vimi; ver++; go(); return true; }
  if (d.vimx) { if (IMP.l.some(y => !Object.values(W).some(p => p.imp === y.id)) && IMP.dirty && !confirm('고친 내용을 저장하지 않았습니다. 그래도 나갈까요?')) return true; IMP = null; go(); return true; }
  if (d.vims) { await impSave(); return true; }
  if (d.virm) { const x = impP(); x.v = readForm('imp'); const n = impMatch(x); if (n) impRedraw(); U.toast(n ? `사진 날짜 ${n}일을 상담 기록에 넣었습니다. 혈압과 특이사항을 적으세요` : '사진 날짜가 모두 상담 기록에 있습니다'); return true; }
  if (d.vira) { impRow(); return true; }
  if (d.vird != null) { impRow(d.vird); return true; }
  if (d.virp != null) { if (confirm('이 사진을 뺄까요?')) { const x = impP(); x.v = readForm('imp'); x.ph.splice(+d.virp, 1); impRedraw(); } return true; }
  if (d.vimr) { b.disabled = true; try { await impReg(d.vimr === 'all'); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vledger) { printLedger(); return true; }
  if (d.vcsv) { csv(); return true; }
  if (d.vout) { const o = document.getElementById('vOutD').value; if (!o || o > today()) { U.toast('퇴사일을 확인하세요(오늘까지)'); return true; } await DB.set(`vul/w/${sel}/out`, o); U.toast(`${dot(o)} 퇴사로 저장했습니다`); return true; }
  if (d.vin) { await DB.set(`vul/w/${sel}/out`, null); return true; }
  if (d.vdel) { const p = W[sel], id = sel; if (!confirm(`${p.name} 님의 동의서·서약서·건강사실 확인서·상담 기록·사진을 모두 삭제합니다.\n되돌릴 수 없습니다. 삭제할까요?`)) return true;
    Object.keys(draft).forEach(k => { if (k.startsWith(id + '|')) delete draft[k]; }); delete PH[id]; await DB.update({ ['vul/w/' + id]: null, ['vul/ph/' + id]: null }); U.toast('삭제했습니다'); return true; }
  return false;
}
async function change(e) {
  const t = e.target;
  if (t.id === 'vPh') { const f = [...t.files]; if (f.length) try { await pickPhotos(f); } catch (x) { U.toast(x.message); } return true; }
  if (t.id === 'vPAll') { if (okDay(t.value)) { PND.l.forEach(r => { r.d = t.value; }); document.querySelectorAll('#vul [data-pnd]').forEach(x => { x.value = t.value; }); } return true; }
  if (t.dataset.pnd != null) { PND.l[t.dataset.pnd].d = t.value; return true; }
  if (t.id === 'vImp') { const f = t.files[0]; if (f) try { await impOpen(f); } catch (x) { U.toast(x.message); } t.value = ''; return true; }
  if (t.id === 'vImpPh') { try { if (t.files.length) await impPics([...t.files]); } catch (x) { U.toast(x.message); } return true; }
  if (t.id === 'vQ') { q = t.value; ctx.rerender(); return true; }
  if (t.id === 'vCo') { coF = t.value; ctx.rerender(); return true; }
  if (t.id === 'vOut') { showOut = t.checked; ctx.rerender(); return true; }
  return !!t.closest('#vul');
}
window.VulAdmin = { render, click, change };
})();
