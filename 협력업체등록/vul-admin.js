/* 시티오씨엘9단지 Safety Work Plan — 당사 ‘취약근로자’ 탭 (회사 양식: 취약근로자 관리 양식 Rev.2)
   동의서 → 서약서/채용사유서(양식1) → 건강사실 확인서(양식2) → 상담일지(양식3) → 관리대장(양식3-2)
   건강정보라 당사 계정만 읽고 씀(Firebase 규칙 vul). 동의를 받기 전에는 건강 관련 칸이 열리지 않음.
   사진대지: vul/ph/{근로자}/{id} = { d 일자, by 상담자, p:[JPEG 2장까지] } — 무거워서 그 근로자의 사진대지를 열 때만 읽음
   저장: vul/w/{id} = { name, co, trade, birth YYMMDD, phone, edu, out, h:{분류·서약서}, f:{건강사실}, q:{문진}, c:{상담}, sig:{서류: {at, via, h}} }
         vul/sign/{토큰} = 근로자 휴대폰 서명 요청(10분, 한 번) — vsign.html */
(function () {
'use strict';
const { U, DB } = SP, E = U.esc;
const SITE = '시티오씨엘 9단지', COMPANY = 'IPARK현대산업개발', SIGN_MIN = 10, OLD = 68;   // OLD: 양식1 ‘만 68세 이상 채용 시 채용사유 작성’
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
const PLEDGE = ['근로자는 개인지병으로 인한 건강장해를 예방하고자 의사 처방에 따른 약을 복용하고, 주기에 맞는 관리 및 건강상담을 실시한다.',
  '근로자는 매일 본인의 건강상태를 확인하고 작업 중 이상을 느낄 시 작업을 중단하고 즉시 관리감독자에게 알린다.',
  '근로자는 원청에서 진행하는 건강상담 및 건강증진프로그램에 성실히 참여하고 건강관리에 필요한 서류를 기한 내 제출한다.\n※ 의사소견서: 당일, 일반건강검진: 당일, 배치전건강검진: 당일',
  '근로자는 고온 또는 저온 노출 시 무리한 연속작업을 피하고 정해진 휴식시간을 준수하도록 한다.',
  '협력업체는 건강진단 결과 등에 따른 예방 대책(건강상담, 근로시간·노동강도·작업방식 조정 등)에 적극 협조하며 불이행 시 근로자의 작업에 제한이 있음을 동의한다.'];
const FACT_END = '상기 내용에 허위사항이 기재되어 있을 시, 이로 인한 일체의 사고에 관하여 본인이 책임지겠음을 확인합니다.';
const SEC = [['base', '기본 정보·동의서'], ['h', '서약서 (양식1)'], ['f', '건강사실 확인서 (양식2)'], ['q', '상담일지 (양식3)'], ['ph', '사진대지']];
const TITLE = { consent: '개인정보·민감정보 동의서', h: '취약근로자 건강 관리 서약서/채용사유서', f: '건강사실 확인서' };

let W = {}, ready = false, err = '', started = false, me = null, ctx = null, sel = null, sec = 'base', cid = null, q = '', coF = '', listF = '', showOut = false, off = 0;
let PH = {}, phBusy = '';   // PH: 근로자별로 읽어 둔 사진
let ver = 0;   // 저장·상담 바꾸기 뒤에는 꼭 다시 그림
const draft = {};   // 저장 전에 적던 내용: '근로자|칸' → 값 (다른 사람이 저장해 화면이 다시 그려져도 남음)
const dk = s => `${sel}|${s}`;

const picked = (o, defs) => defs.filter(([k]) => o && o[k]);
const names = (o, defs) => picked(o, defs).map(([, l]) => l).join(', ');
const catText = h => picked(h, CAT).map(([k, l]) => k === 'etc' && h.etcT ? `${l}(${h.etcT})` : l).join(', ');
const rounds = p => Object.entries(p.c || {}).map(([id, c]) => ({ id, ...c })).sort((a, b) => (a.d || '').localeCompare(b.d || '') || (a.at || 0) - (b.at || 0));
const bp = (s, d) => s || d ? `${s || ''} / ${d || ''}` : '';

/* 근로자가 서명하는 내용(휴대폰에 그대로 보임). 서명 뒤 내용이 바뀌면 지문이 달라져 다시 서명해야 함 */
function lines(p, k) {
  const who = [['협력회사', p.co], ['성명', p.name], ['생년월일', bdot(p.birth)], ['공종', p.trade]];
  if (k === 'consent') return [['동의서', 'v' + VUL_TEXT.v]];
  if (k === 'h') { const h = p.h || {}; return [...who, ['작업내용', h.work], ['해당사항', catText(h)], ['제출서류', names(h, DOCS)], ['휴식장소', h.rest], ['동료근로자', [h.mate, h.mateP].filter(Boolean).join(' ')], ['채용사유', h.why], ...PLEDGE.map((t, i) => [`서약 ${i + 1}`, t])].map(([a, b]) => [a, b || '-']); }
  if (k === 'f') { const f = p.f || {}, x = (o, defs, t) => names(o, defs) + (t ? `(${t})` : '');
    return [...who, ['의사로부터 진단받은 질병', x(f.dis, DIS, f.disT)], ['다친 적이 있는 부위', x(f.inj, INJ)], ['호흡기계 증상', x(f.res, RES)], ['순환기계 증상', x(f.cir, CIR)], ['치료받은 질병·부상 부위', f.trN], ['병원', [f.trL, f.trH].filter(Boolean).join(' ')], ['치료 기간', f.trT], ['복용 약물', f.med], ['완치 여부', f.cure === 'y' ? '예' : f.cure === 'n' ? '아니오 (치료중)' : ''], ['', FACT_END]].map(([a, b]) => [a, b || '-']); }
  const id = k.slice(2), rs = rounds(p), i = rs.findIndex(c => c.id === id), c = rs[i] || {};
  return [['협력회사', p.co], ['성명', p.name], ['상담일', dot(c.d)], ['혈압', bp(c.s, c.di)], ['작업위치', c.loc], ['상담 내용', c.memo]].map(([a, b]) => [a, b || '-']);
}
const titleOf = (p, k) => TITLE[k] || `취약근로자 상담일지 (${rounds(p).findIndex(c => 'c_' + c.id === k) + 1}차)`;
const hash = (p, k) => fnv(JSON.stringify(lines(p, k)));
const sigOf = (p, k) => { const s = p.sig && p.sig[k]; return s ? { ...s, ok: s.h === hash(p, k) } : null; };
const agreed = p => { const s = sigOf(p, 'consent'); return !!(s && s.ok); };
const nextOf = p => { const r = rounds(p).pop(); return p.out || !r ? '' : r.next || ''; };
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
/* 휴대폰에서 끝낸 서명을 근로자 기록으로 옮기고, 시간이 지난 요청은 지움 */
async function harvest() {
  const all = await DB.get('vul/sign') || {}, upd = {}, now = Date.now() + off;
  for (const [t, r] of Object.entries(all)) {
    if (r.done) { if (await DB.get(`vul/w/${r.w}/birth`)) upd[`vul/w/${r.w}/sig/${r.k}`] = { at: r.done.at, via: 'qr', h: r.h, by: r.by || '' }; upd['vul/sign/' + t] = null; }
    else if (!(r.exp > now)) upd['vul/sign/' + t] = null;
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
    : !ready ? '<div class="card"><p class="mut">불러오는 중…</p></div>' : sel === '' ? newHtml() : p ? personHtml(p) : listHtml();
  const old = main.querySelector('#vul'), s = fnv(p ? JSON.stringify([sel, sec, cid, ver, p]) : sel === '' ? 'new' + ver : html);
  if (old && old.dataset.s === s) return;   // 다른 자료가 바뀌어 다시 부른 경우: 적던 칸·커서를 건드리지 않음
  main.innerHTML = `<div id="vul" data-s="${s}">${html}</div>`;
  main.querySelector('#vul').addEventListener('input', onInput);
}
const chipsF = [['', '관리 중'], ['late', '상담일 지남'], ['need', '서명·동의 필요']];
const needSig = p => !p.out && (!agreed(p) || ['h', 'f'].some(k => { const s = sigOf(p, k); return !s || !s.ok; }));
function people() {
  const qq = q.trim().toLowerCase();
  return Object.entries(W).map(([id, p]) => ({ id, ...p })).filter(p => (showOut || !p.out) && (!coF || p.co === coF) && (!listF || (listF === 'late' ? late(p) : needSig(p))) && (!qq || [p.name, p.co, p.trade].some(v => String(v || '').toLowerCase().includes(qq))))
    .sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (late(b) ? 1 : 0) - (late(a) ? 1 : 0) || (a.co || '').localeCompare(b.co || '', 'ko') || (a.name || '').localeCompare(b.name || '', 'ko'));
}
const sigTag = (p, k) => { const s = sigOf(p, k); return !s ? '<span class="tag">서명 전</span>' : !s.ok ? '<span class="tag" style="background:#fff4e0;color:#b54708">다시 서명</span>' : '<span class="tag" style="background:#e4f4ec;color:#11845b">완료</span>'; };
function listHtml() {
  const all = Object.values(W), act = all.filter(p => !p.out), l = people(), cos = [...new Set(all.map(p => p.co).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
  const nl = act.filter(late).length, kpi = (v, t, c) => `<div class="kpi"><b${c ? ` style="color:${c}"` : ''}>${v}명</b>${t}</div>`;
  return `<div class="kpis">${kpi(act.length, '관리 중')}${kpi(nl, '상담일 지남', nl ? 'var(--red)' : '')}${kpi(act.filter(needSig).length, '서명·동의 필요')}</div>
  <div class="card"><h2>취약근로자 ${l.length}명</h2>
    <div class="btns" style="justify-content:flex-start;margin:0 0 12px"><button class="pri" data-vnew="1">+ 근로자 등록</button><button data-vledger="1">관리대장 인쇄</button><button data-vcsv="1">관리대장 내려받기(CSV)</button></div>
    <div class="g"><label class="s2">검색<input id="vQ" value="${E(q)}" placeholder="이름 · 업체 · 직종"></label><label>업체<select id="vCo"><option value="">전체</option>${cos.map(c => `<option ${c === coF ? 'selected' : ''}>${E(c)}</option>`).join('')}</select></label></div>
    <div class="chips sm" style="margin:8px 0 12px">${chipsF.map(([k, t]) => `<button type="button" data-vf="${k}" class="${listF === k ? 'on' : ''}">${t}</button>`).join('')}<label class="chk" style="margin-left:6px"><input type="checkbox" id="vOut" ${showOut ? 'checked' : ''}> 퇴사자도 보기</label></div>
    <div style="overflow-x:auto"><table class="t" style="min-width:860px"><thead><tr><th>이름</th><th>업체 · 직종</th><th>나이</th><th>분류</th><th>동의서</th><th>서약서</th><th>건강사실</th><th>최근 상담</th><th>다음 상담</th></tr></thead><tbody>
    ${l.map(p => { const r = rounds(p), x = r[r.length - 1], a = age(p.birth); return `<tr class="click" data-vsel="${E(p.id)}"><td style="white-space:nowrap"><button type="button" class="sm" data-vsel="${E(p.id)}"><b>${E(p.name)}</b></button>${p.out ? ' <span class="tag">퇴사</span>' : ''}</td><td>${E(p.co)}<br><span class="mut sm">${E(p.trade)}</span></td><td style="white-space:nowrap">${a == null ? '' : a + '세'}</td><td>${E(catText(p.h))}</td><td>${sigTag(p, 'consent')}</td><td>${sigTag(p, 'h')}</td><td>${sigTag(p, 'f')}</td><td>${x ? `${dot(x.d)} (${r.length}차)<br><b>${E(bp(x.s, x.di))}</b>` : '<span class="mut">없음</span>'}</td><td>${nextOf(p) ? `<b style="white-space:nowrap;${late(p) ? 'color:var(--red)' : ''}">${dot(nextOf(p))}</b>` : '<span class="mut">-</span>'}</td></tr>`; }).join('') || `<tr><td colspan="9" class="empty">${all.length ? '조건에 맞는 근로자가 없습니다.' : '등록된 취약근로자가 없습니다. ‘+ 근로자 등록’을 누르세요.'}</td></tr>`}</tbody></table></div></div>`;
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
  if (x.type === 'checkbox' && x.checked && /^(dis|inj|res|cir)\./.test(x.dataset.f)) {   // ‘아니오·없다’와 다른 답은 같이 못 고름
    const g = x.dataset.f.split('.')[0], no = x.dataset.f === g + '.no';
    f.querySelectorAll(`[data-f^="${g}."]`).forEach(y => { if (y !== x && (no || y.dataset.f === g + '.no')) y.checked = false; });
  }
  draft[dk(f.dataset.form)] = readForm(f.dataset.form);
  const n = f.querySelector('.vst'); if (n) n.textContent = '저장 전입니다';
}
const baseForm = v => `<datalist id="vCos">${Object.values(ctx.companies || {}).map(c => c && c.name).filter(Boolean).sort((a, b) => a.localeCompare(b, 'ko')).map(n => `<option value="${E(n)}">`).join('')}</datalist>
  <div class="g">${F(v, 'name', '성명', { max: 20 })}${F(v, 'co', '협력회사명', { list: 'vCos', max: 40 })}${F(v, 'trade', '공종(직종)', { max: 30, ph: '예: 신호수' })}${F(v, 'birth', '생년월일 6자리', { num: 1, max: 6, ph: '예: 580702' })}${F(v, 'phone', '연락처', { type: 'tel', max: 20 })}${F(v, 'edu', '신규교육일', { type: 'date' })}</div>`;
const saveBar = (s, l) => `<div class="btns" style="justify-content:flex-start;align-items:center"><button class="pri" data-vsave="${s}">${l || '저장'}</button><span class="vst mut" role="status">${draft[dk(s)] ? '저장 전입니다' : ''}</span></div>`;
function newHtml() {
  return `<div class="card" data-form="base"><h2>근로자 등록</h2>${baseForm(val('base'))}
    <p class="hint">먼저 기본 정보만 저장합니다. 건강 관련 내용은 동의서를 받은 뒤에 적을 수 있습니다.</p>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-vsave="base">등록하고 동의서 받기</button><button data-vback="1">취소</button></div></div>`;
}
/* 서명 받는 줄: QR 또는 종이 */
function sigBar(p, k) {
  const s = sigOf(p, k), done = s && s.ok;
  return `<div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><p style="margin:0 0 8px"><b>${k === 'consent' ? '동의' : '근로자 서명'}:</b> ${done ? `<b style="color:#11845b">${s.via === 'qr' ? 'QR 서명' : '종이 서명'} 완료</b> · ${stamp(s.at)}` : s ? '<b style="color:#b54708">서명한 뒤 내용이 바뀌었습니다. 다시 서명받으세요.</b>' : '아직 받지 않았습니다'}</p>
    <div class="btns" style="justify-content:flex-start">${done ? '' : `<button class="pri" data-vqr="${k}">QR로 서명받기</button>`}<button data-vprint="${k.startsWith('c_') ? 'q' : k}">인쇄</button>${done ? '' : `<button data-vpaper="${k}">종이로 서명받음</button>`}</div></div>`;
}
function personHtml(p) {
  const a = age(p.birth), ok = agreed(p);
  if (!ok) sec = 'base';
  const head = `<div class="card"><h2>${E(p.name)} <small>${E(p.co)} · ${E(p.trade)} · ${E(bdot(p.birth))}${a == null ? '' : ` (만 ${a}세)`}${p.out ? ` · ${dot(p.out)} 퇴사` : ''}</small></h2>
    <div class="btns" style="justify-content:flex-start;margin:0 0 12px"><button data-vback="1">‹ 목록</button><button data-vprint="all" ${ok ? '' : 'disabled'}>서류 전체 인쇄</button></div>
    <div class="chips">${SEC.map(([k, t]) => `<button type="button" data-vsec="${k}" class="${sec === k ? 'on' : ''}" ${k !== 'base' && !ok ? 'disabled' : ''}>${t}</button>`).join('')}</div>
    ${ok ? '' : '<p class="hint">동의서를 받으면 나머지 서류가 열립니다.</p>'}</div>`;
  return head + { base: baseHtml, h: pledgeHtml, f: factHtml, q: logHtml, ph: photoHtml }[sec](p);
}
function baseHtml(p) {
  return `<div class="card" data-form="base"><h2>기본 정보</h2>${baseForm(val('base', p))}${saveBar('base')}</div>
  <div class="card"><h2>${TITLE.consent}</h2><p style="margin:0">건강정보는 민감정보라서 기록하기 전에 본인 동의를 받아야 합니다.</p>${sigBar(p, 'consent')}</div>
  <div class="card"><h2>퇴사 · 삭제</h2><div class="btns" style="justify-content:flex-start;margin:0">${p.out ? '<button data-vin="1">퇴사 취소</button>' : '<button data-vout="1">퇴사 처리(오늘)</button>'}<button class="warn" data-vdel="1">이 근로자 기록 삭제</button></div></div>`;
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
  const v = val('q', p.q), rs = rounds(p), yn = (k, l) => `<div style="display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)"><span style="flex:1 1 260px">${l}</span>${R(v, k, 'y', '예')}${R(v, k, 'n', '아니오')}<input data-f="${k}T" maxlength="40" aria-label="${E(l)} 내용" placeholder="예일 때 내용" value="${E(v[k + 'T'])}" style="flex:0 1 180px"></div>`;
  const c = cid && (cid === 'new' ? {} : (p.c || {})[cid]), cv = c && val('c', c);
  return `<div class="card"><h2>건강상담 ${rs.length}회</h2>
    ${rs.map((r, i) => `<div class="row" style="border-left-color:var(--ink)"><div class="rowh"><b>${i + 1}차 · ${dot(r.d)} · 혈압 ${E(bp(r.s, r.di))}</b><span>${sigTag(p, 'c_' + r.id)}</span></div>
      <div style="white-space:pre-wrap">${E(r.memo)}</div><p class="mut" style="margin:6px 0 0">${[r.loc && '작업위치 ' + E(r.loc), r.next && '다음 상담 ' + dot(r.next), r.by && '상담자 ' + E(r.by)].filter(Boolean).join(' · ')}</p>
      ${cid === r.id ? '' : `<div class="btns" style="justify-content:flex-start"><button class="sm" data-vcid="${E(r.id)}">고치기 · 서명</button></div>`}</div>`).join('') || '<p class="mut">아직 상담 기록이 없습니다.</p>'}
    ${c ? '' : '<div class="btns" style="justify-content:flex-start"><button class="pri" data-vcid="new">+ 상담 기록</button><button data-vprint="q">상담일지 인쇄</button></div>'}</div>
  ${c ? `<div class="card" data-form="c" id="vRound"><h2>${cid === 'new' ? rs.length + 1 : rs.findIndex(r => r.id === cid) + 1}차 상담</h2>
    <div class="g">${F({ d: today(), ...cv }, 'd', '상담일', { type: 'date' })}${F(cv, 's', '혈압 최고', { num: 1, max: 3 })}${F(cv, 'di', '혈압 최저', { num: 1, max: 3 })}${F(cv, 'next', '다음 상담일(선택)', { type: 'date' })}${F(cv, 'loc', '작업위치', { c: 's2' })}
      ${F(cv, 'memo', '상담 내용', { c: 's4', area: 1, max: 350, ph: '개인지병 및 복용약, 작업위치·내용에 따른 업무 적합성, 보호구 지급 여부 등' })}</div>
    ${saveBar('c')}${cid === 'new' ? '' : sigBar(p, 'c_' + cid)}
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
async function loadPhotos(id, force) { if (!PH[id] || force) PH[id] = await DB.get('vul/ph/' + id) || {}; }
function photoHtml(p) {
  const id = sel;
  if (!PH[id]) { loadPhotos(id).then(() => { ver++; if (ctx.isOn()) ctx.rerender(); }, e => U.toast('사진을 불러오지 못했습니다: ' + e.message)); return '<div class="card"><p class="mut">사진을 불러오는 중…</p></div>'; }
  const l = photos(id), last = rounds(p).pop(), v = { d: last ? last.d : today(), by: (last && last.by) || me.name || '', ...draft[dk('ph')] };
  return `<div class="card" data-form="ph"><h2>상담 사진 올리기</h2>
    <div class="g">${F(v, 'd', '일자', { type: 'date' })}${F(v, 'by', '상담자 이름', { max: 20 })}<label class="s2">상담 사진<input type="file" id="vPh" accept="image/*" multiple ${phBusy ? 'disabled' : ''}></label></div>
    <p class="hint" role="status">${phBusy || '일자와 상담자를 확인하고 사진을 고르면 바로 올라갑니다. 한 줄에 2장씩 들어갑니다.'}</p></div>
  <div class="card"><h2>개인 상담 사진 대지 <small>${l.length}줄</small></h2>
    ${l.length ? `<div style="overflow-x:auto"><table class="t"><thead><tr><th style="width:110px">일자/상담자</th><th>상담사진</th></tr></thead><tbody>${l.map(x => `<tr><td>${dot(x.d).slice(2)}.<br>${E(x.by)}<br><button class="sm warn" data-vphdel="${E(x.k)}" style="margin-top:8px">삭제</button></td><td><div style="display:flex;gap:8px">${(x.p || []).map((s, i) => `<img src="${E(s)}" alt="${E(dot(x.d))} 상담 사진 ${i + 1}" style="flex:0 1 auto;min-width:0;max-width:calc(50% - 4px);max-height:220px;object-fit:contain">`).join('')}</div></td></tr>`).join('')}</tbody></table></div>
    <div class="btns" style="justify-content:flex-start"><button class="pri" data-vprint="ph">사진대지 인쇄</button></div>` : '<p class="mut">아직 올린 사진이 없습니다.</p>'}</div>`;
}
/* 사진을 긴 변 1100px JPEG로 줄여 저장(위치 같은 사진 속 정보도 이때 빠짐) */
async function shrinkPhoto(file) {
  const u = URL.createObjectURL(file), im = new Image(); im.src = u;
  try { await im.decode(); } catch (e) { throw new Error(`${file.name}: 열 수 없는 사진입니다(JPG·PNG로 올려 주세요)`); } finally { URL.revokeObjectURL(u); }
  const k = Math.min(1, 1100 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', .75);
}
async function addPhotos(files) {
  const id = sel, v = readForm('ph'), bad = !v.d ? '일자를 고르세요' : v.d > today() ? '일자가 오늘보다 뒤입니다' : !v.by ? '상담자 이름을 적으세요' : files.length > 20 ? '한 번에 20장까지 올릴 수 있습니다' : '';
  if (bad) { U.toast(bad); document.getElementById('vPh').value = ''; return; }
  const say = t => { phBusy = t; ver++; if (ctx.isOn()) ctx.rerender(); };
  try {
    say(`사진 ${files.length}장 준비 중…`);
    const pics = []; for (const f of files) pics.push(await shrinkPhoto(f));
    for (let i = 0; i < pics.length; i += 2) { say(`올리는 중… ${i}/${pics.length}장`); const k = DB.key(), row = { d: v.d, by: v.by, at: Date.now() + i, p: pics.slice(i, i + 2) }; await DB.set(`vul/ph/${id}/${k}`, row); (PH[id] = PH[id] || {})[k] = row; }
    U.toast(`사진 ${pics.length}장을 올렸습니다`);
  } finally { say(''); }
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
  if (s === 'c') bad = !v.d ? '상담일을 고르세요' : v.d > today() ? '상담일이 오늘보다 뒤입니다' : bpBad(v.s, v.di, true) || (!v.memo ? '상담 내용을 적으세요' : v.next && v.next <= v.d ? '다음 상담일은 상담일보다 뒤여야 합니다' : '');
  if (bad) { U.toast(bad); return; }
  const old = dk(s);
  if (s === 'base') {
    if (sel === '') {
      const dup = Object.values(W).find(p => p.name === v.name && p.birth === v.birth && !p.out); if (dup && !confirm(`${v.name}(${bdot(v.birth)}) 근로자가 이미 등록되어 있습니다. 따로 하나 더 등록할까요?`)) return;
      const id = DB.key(); await DB.set('vul/w/' + id, { ...v, at: t, by }); delete draft[old]; sel = id; sec = 'base';
    } else await DB.update(Object.fromEntries(['name', 'co', 'trade', 'birth', 'phone', 'edu'].map(k => [`vul/w/${sel}/${k}`, v[k] || null])));
  } else if (s === 'c') { const id = cid === 'new' ? DB.key() : cid, prev = ((W[sel] || {}).c || {})[id] || {}; await DB.set(`vul/w/${sel}/c/${id}`, { ...v, at: prev.at || t, by: prev.by || by }); cid = id; }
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
async function askSign(k) {
  const id = sel, p = W[id], m = missing(p, k); if (m) { U.toast(m); return; }
  await loadQr();
  const tk = [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join(''), path = 'vul/sign/' + tk, exp = Date.now() + off + SIGN_MIN * 60000;
  await DB.set(path, { w: id, k, n: p.name, co: p.co, title: titleOf(p, k), lines: k === 'consent' ? null : lines(p, k), h: hash(p, k), exp, by: me.name || '' });
  const url = new URL('vsign.html#' + tk, location.href).href, el = document.createElement('div'), back = document.activeElement;
  el.className = 'modal'; el.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="QR 서명" style="text-align:center;max-width:420px"><h2 style="text-align:left">${E(p.name)} 님 서명</h2><p style="margin:0 0 12px">${E(titleOf(p, k))}</p><div id="vQrBox" style="display:inline-block;padding:12px;background:#fff"></div>
    <p style="margin:12px 0 4px"><b>근로자 본인 휴대폰으로 찍어 주세요</b></p><p class="mut" id="vLeft" style="margin:0"></p><div class="btns" style="justify-content:center"><button type="button" data-x="1">취소</button></div></div>`;
  document.body.appendChild(el); new QRCode(el.querySelector('#vQrBox'), { text: url, width: 240, height: 240, correctLevel: QRCode.CorrectLevel.M });
  let un = null, tm = null, closed = false;
  const close = async drop => { if (closed) return; closed = true; if (un) un(); clearInterval(tm); removeEventListener('keydown', esc); el.remove(); if (back && back.isConnected) back.focus(); if (drop) await DB.set(path, null).catch(() => {}); };
  const esc = e => { if (e.key === 'Escape') close(true); };
  addEventListener('keydown', esc); el.querySelector('[data-x]').onclick = () => close(true); el.querySelector('[data-x]').focus();
  const tick = () => { const s = Math.max(0, Math.round((exp - Date.now() - off) / 1000)); el.querySelector('#vLeft').textContent = `남은 시간 ${Math.floor(s / 60)}분 ${U.pad(s % 60)}초`; if (!s) { close(true); U.toast('QR 시간이 지났습니다. 다시 눌러 주세요'); } };
  tick(); tm = setInterval(tick, 1000);
  let got = false;
  un = DB.watch(path + '/done', async v => { if (!v || got) return; got = true;
    try { await harvest(); await close(false); U.toast(`${p.name} 님이 서명했습니다`); } catch (e) { U.toast('서명을 옮기지 못했습니다: ' + e.message); } });
}

/* ── 인쇄 ── */
const box = on => on ? '☑' : '☐';
const signCell = (p, k, label) => { const s = sigOf(p, k), ok = s && s.ok && s.via === 'qr'; return `${label} <b>${E(p.name)}</b> ${ok ? `<span class="sg">QR 서명 ${stamp(s.at)}</span>` : '<span class="in">(인)</span>'}`; };
const dateLine = (p, k) => { const s = sigOf(p, k); return s && s.ok && s.via === 'qr' ? kst(s.at).slice(0, 10).replace(/^(\d+)-(\d+)-(\d+)$/, '$1년 $2월 $3일') : '20&emsp;&emsp;년&emsp;&emsp;월&emsp;&emsp;일'; };
function pgConsent(p) {
  const c = VUL_TEXT.consent.ko, s = sigOf(p, 'consent'), qr = s && s.ok && s.via === 'qr', ck = l => `<p class="ag">${box(qr)} ${E(l)}</p>`;
  return `<section class="pg"><h1 class="bx">${E(c.t)}</h1><table><tr><th>협력회사명</th><td>${E(p.co)}</td><th>공종</th><td>${E(p.trade)}</td></tr><tr><th>성명</th><td>${E(p.name)}</td><th>생년월일</th><td>${E(bdot(p.birth))}</td></tr></table>
    <table class="mt">${['purpose', 'p', 's', 'keep', 'who', 'where', 'no'].map(k => `<tr><th style="width:36mm">${E(c[k][0])}</th><td class="l">${E(c[k][1])}</td></tr>`).join('')}</table>
    <div class="mt">${ck(c.a1)}${ck(c.a2)}</div><p class="ct mt2">${dateLine(p, 'consent')}</p><p class="ct sn">${signCell(p, 'consent', '동의인 :')}</p><p class="ct to">${COMPANY} ${SITE} 현장소장 귀하</p></section>`;
}
function pgPledge(p) {
  const h = p.h || {}, etc = [h.dm && '당뇨', h.etc && (h.etcT || '그 외')].filter(Boolean).join(', ');
  return `<section class="pg"><div class="no">양식1</div><h1 class="bx">취약근로자 건강 관리 서약서/채용사유서</h1>
    <table><colgroup><col style="width:24%"><col style="width:26%"><col style="width:24%"><col style="width:26%"></colgroup><tr><th>협력회사명</th><td>${E(p.co)}</td><th>생 년 월 일</th><td>${E(bdot(p.birth))}</td></tr><tr><th>성&emsp;&emsp;명</th><td>${E(p.name)}</td><th>근로예정공종</th><td>${E(p.trade)}</td></tr><tr><th>연 락 처</th><td>${E(p.phone)}</td><th>작 업 내 용</th><td>${E(h.work)}</td></tr>
      <tr><td colspan="4" class="l ck">해 당 사 항 :&emsp;${box(h.hbp || h.lbp)} 고/저혈압&emsp;&emsp;${box(h.old)} 고령자&emsp;&emsp;${box(h.dm || h.etc)} 기타지병(&nbsp;${E(etc) || '&emsp;&emsp;&emsp;'}&nbsp;)<br>제 출 서 류 :&emsp;${DOCS.map(([k, l]) => `${box(h[k])} ${l}`).join('&emsp;&emsp;')}</td></tr></table>
    <table class="nt"><colgroup><col style="width:14%"><col style="width:36%"><col style="width:14%"><col style="width:36%"></colgroup><tr><th rowspan="2">휴식장소</th><td rowspan="2">${E(h.rest)}</td><th rowspan="2">동료<br>근로자</th><td class="l">이&ensp;름: ${E(h.mate)}</td></tr><tr><td class="l">연락처: ${E(h.mateP)}</td></tr>
      <tr><th class="wy">채용사유</th><td colspan="3">${h.why ? E(h.why) : '<i>(만 68세 이상 고령근로자 채용 시 작성)</i>'}</td></tr>
      <tr><td colspan="4" class="pd">상기 본인( <b>${E(p.name)}</b> )은 질병 및 사고 예방과 업무수행적합 여부판정을<br>위해 건강사실확인서(양식2) 및 관련 건강진단서 제출과 철저한 건강관리를<br>아래와 같이 이행할 것을 서약합니다.</td></tr></table>
    <p class="ct" style="margin:2.5mm 0">- 아&emsp;래 -</p><div class="bd">${PLEDGE.map((t, i) => `<p>${i + 1}. ${E(t).replace(/\n(.*)$/, '<br><u><b>$1</b></u>')}</p>`).join('')}</div>
    <p class="ct mt sn">${signCell(p, 'h', '서 약 인 :')}</p><p class="ct sn">협력사 소장 : <span class="bl"></span> <span class="in">(인)</span></p><p class="ct to">${COMPANY} ${SITE} 현장소장 귀하</p></section>`;
}
function pgFact(p) {
  const f = p.f || {}, L = (k, d) => d.map(([x, l]) => `<span class="op">${box(f[k] && f[k][x])} ${E(l)}</span>`).join(' ');
  const dis = f.dis || {}, any = DIS.some(([k]) => k !== 'no' && dis[k]);
  return `<section class="pg"><div class="no">양식2</div><h1>건강사실 확인서</h1><p class="s">현장명: ${SITE}</p><p class="s">1. 근로자 기본 정보</p>
    <table><tr><th class="w">협력회사명</th><td>${E(p.co)}</td><th class="w">근로예정공종</th><td>${E(p.trade)}</td></tr><tr><th class="w">성&emsp;명</th><td>${E(p.name)}</td><th class="w">생년월일</th><td>${E(bdot(p.birth))}</td></tr></table>
    <p class="s">2. 귀하는 의사로부터 다음과 같은 질병에 대해 진단을 받은 적이 있습니까? (중복 선택 가능)</p><div class="bd f">${box(any)} ① 예&emsp;${DIS.filter(([k]) => k !== 'no').map(([k, l]) => `<span class="op">${box(dis[k])} ${l}${k === 'etc' ? `( ${E(f.disT) || '&emsp;&emsp;'} )` : ''}</span>`).join(' ')}<br>${box(dis.no)} ② 아니오</div>
    <p class="s">3. 과거에 근무/운동 중, 혹은 사고로(교통사고, 추락 등) 인해 아래 부위를 다친 적이 있습니까?</p><div class="bd f">${L('inj', INJ)}</div>
    <p class="s">4. 호흡기계 증상이 있습니까?</p><div class="bd f">${L('res', RES)}</div><p class="s">5. 순환기계 증상이 있습니까?</p><div class="bd f">${L('cir', CIR)}</div>
    <p class="s">6. 2, 3번 항목에 대한 치료를 받은 적이 있습니까?</p><div class="bd f">① 질병명 / 부상 부위명: ${E(f.trN)}<br>② 치료 내용&emsp;병원 소재: ${E(f.trL)}&emsp;&emsp;병원명: ${E(f.trH)}&emsp;&emsp;치료 기간: ${E(f.trT)}<br>&emsp;&emsp;&emsp;&emsp;&emsp;&ensp;복용 약물(현재 복용 중인 약물 모두 기록): ${E(f.med)}<br>③ 완치 여부&emsp;${box(f.cure === 'y')} 예&emsp;${box(f.cure === 'n')} 아니오 (치료중)</div>
    <p class="ct mt2">상기 내용에 허위사항이 기재되어 있을 시,<br>이로 인한 일체의 사고에 관하여 본인이 책임지겠음을 확인합니다.</p><p class="ct mt2">${dateLine(p, 'f')}</p>
    <p class="ct sn">[ ${E(p.co)} ] 소&ensp;장 성명: <span class="bl"></span> <span class="in">(인)</span></p><p class="ct sn">[ ${E(p.co)} ] ${signCell(p, 'f', '근로자 성명:')}</p></section>`;
}
function pgLog(p) {
  const h = p.h || {}, v = p.q || {}, rs = rounds(p), pages = []; for (let i = 0; i < Math.max(1, Math.ceil(rs.length / 4)); i++) pages.push([0, 1, 2, 3].map(j => rs[i * 4 + j]));
  const yn = (n, k, t) => `<tr><td class="c">${n}</td><td class="l" colspan="3">${t}</td><td class="c">${v[k] === 'y' ? '☑ ' : ''}예( ${E(v[k + 'T']) || '&emsp;&emsp;'} )</td><td class="c">${v[k] === 'n' ? '☑ ' : ''}아니오</td></tr>`;
  const other = [h.lbp && '저혈압', h.etc && (h.etcT || '있음')].filter(Boolean).join(', ');
  const cell = (c, n) => `<div class="rc"><div class="rh">${c ? n : '__'}차측정(${c ? dot(c.d).slice(2) : '&emsp;.&emsp;.&emsp;'})&ensp;혈압 : ${c ? E(bp(c.s, c.di)) : '&emsp;/'}</div><div class="rb">${c ? `${c.loc ? `작업위치: ${E(c.loc)}\n` : ''}${E((c.memo || '').split('\n').length > 9 ? c.memo.replace(/\n+/g, ' ') : c.memo)}` : ''}</div>${c ? `<div class="rs">${signCell(p, 'c_' + c.id, '근로자')}</div>` : ''}</div>`;
  return pages.map((g, i) => `<section class="pg"><div class="no">양식3</div><h1>취약근로자 상담일지${i ? ` (${i + 1}쪽)` : ''}</h1><p class="s" style="margin:0 0 1mm">${COMPANY} ${SITE} 현장</p>
    <table class="lg"><colgroup><col style="width:10%"><col style="width:10%"><col style="width:17%"><col style="width:18%"><col style="width:16%"><col style="width:16%"><col style="width:13%"></colgroup>
      <tr><th colspan="2">협력회사명(공종)</th><td colspan="2">${E(p.co)} (${E(p.trade)})</td><th>성명</th><td colspan="2">${E(p.name)}</td></tr><tr><th colspan="2">생년월일</th><td colspan="2">${E(bdot(p.birth))}</td><th>신규교육일 /<br>최초혈압</th><td colspan="2">${dot(p.edu)} / ${E(bp(v.s0, v.d0).replace(/ /g, ''))}</td></tr>
      ${i ? '' : `<tr><th colspan="2">구분(V)</th><td colspan="5">${box(h.old)} 고령자, ${box(h.hbp)} 고혈압(혈압약), ${box(h.dm)} 당뇨약, ${box(h.lbp || h.etc)} 그 외 약물 ( ${E(other) || '&emsp;&emsp;'} )</td></tr>
      <tr><th rowspan="6">문<br>진<br>표</th></tr>${yn('1', 'q1', '고혈압, 당뇨, 결핵, 고지혈증 등 병원에서 진단 받은적 있습니까?')}${yn('1-1', 'q11', '이 후 계속적인 진료를 받고 있습니까?')}${yn('2', 'q2', '복용하고 계신 약물이 있습니까?')}
      <tr><td class="c">3</td><td class="l" colspan="3">하루의 운동은 얼마나 하고 계십니까?</td><td colspan="2">${E(v.ex)}</td></tr><tr><td class="c">4</td><td class="l" colspan="3">하루 흡연은 얼마나 하고 계십니까?</td><td colspan="2">${E(v.sm)}</td></tr>`}</table>
    <div class="cw${i ? ' tall' : ''}"><div class="cl">건<br>강<br>상<br>담<br><br>내<br>용</div><div class="cg">${g.map((c, j) => cell(c, i * 4 + j + 1)).join('')}</div></div>
    ${i ? '' : `<div class="opn"><b>보건관리자<br>의견</b><div>${E(v.op)}</div></div>`}</section>`).join('');
}
const CSS = `@page{size:A4 portrait;margin:10mm}*{box-sizing:border-box}body{margin:0;font-family:"Malgun Gothic",sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{position:sticky;top:0;background:#212121;color:#fff;padding:10px 14px;display:flex;gap:12px;align-items:center;z-index:2}.bar button{font:inherit;font-weight:700;padding:8px 18px;border-radius:4px;border:0;background:#fff;color:#212121;cursor:pointer}
.pg{width:190mm;height:276mm;overflow:hidden;margin:0 auto;break-after:page;font-size:12.5px;line-height:1.5}.pg:last-of-type{break-after:auto}@media screen{.pg{margin:12px auto;outline:1px solid #ccc;outline-offset:10mm;margin-bottom:26mm;margin-top:14mm}}@media print{.bar{display:none}}
.no{font-size:12px;height:5mm}h1{text-align:center;font-size:25px;margin:0 0 5mm;line-height:1.3}h1.bx{border:2px solid #111;padding:2mm}p{margin:0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:1px solid #333;padding:1.8mm 2mm;text-align:center;font-weight:400;overflow-wrap:anywhere}th{background:#d9d9d9;font-weight:600}
.l{text-align:left!important}.c{text-align:center}.nt{border-top:0}.nt tr:first-child>*{border-top:0}.ck{line-height:2.2;font-weight:600}.wy{background:#fde9dc}.pd{padding:4mm;line-height:1.7}.pd b,.sn b{padding:0 2mm}i{color:#777}
.bd{border:1px solid #333;padding:3mm 4mm}.bd p{margin:0 0 2.5mm;font-size:12px}.bd.f{padding:2mm 3mm;line-height:2}.op{display:inline-block;margin-right:5mm}.s{margin:4mm 0 1mm}.ct{text-align:center}.mt{margin-top:5mm}.mt2{margin-top:9mm}.ag{font-size:14px;font-weight:700;margin:2mm 0}
.sn{margin-top:4mm;font-size:14px}.sg{border:1px solid #333;border-radius:2mm;padding:.3mm 2mm;font-size:.82em;white-space:nowrap}.in{padding-left:14mm}.bl{display:inline-block;width:24mm}.to{margin-top:10mm;font-size:16px;font-weight:700}
.lg th{background:#fff}.lg td,.lg th{padding:1.5mm 2mm}.cw{display:flex;border:1px solid #333;border-top:0;height:131mm}.cw.tall{height:218mm}.cl{flex:none;width:10%;display:flex;align-items:center;justify-content:center;font-weight:600;border-right:1px solid #333}.cg{flex:1;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr}
.rc{display:flex;flex-direction:column;min-height:0;min-width:0;overflow:hidden}.rc:nth-child(odd){border-right:1px solid #333}.rc:nth-child(n+3){border-top:1px solid #333}.rh{border-bottom:1px solid #333;padding:1mm 3mm;font-weight:600}.rb{flex:1;padding:2mm 3mm;white-space:pre-wrap;overflow-wrap:anywhere;font-size:11.5px;overflow:hidden}.rs{padding:1mm 3mm;text-align:right;font-size:11.5px}.rs .in{padding-left:6mm}
.ph1{border:1px solid #333;font-size:22px;padding:2mm;margin:0 0 2mm}.pht td{height:61mm;padding:1.5mm}.pht th{padding:1.2mm}.phr{display:flex;gap:2mm;height:58mm;align-items:center;justify-content:center}.phr img{max-width:calc(50% - 1mm);max-height:58mm;object-fit:contain}
.opn{display:flex;border:1px solid #333;border-top:0;height:24mm}.opn b{flex:none;width:10%;display:flex;align-items:center;justify-content:center;text-align:center;font-size:10.5px;border-right:1px solid #333}.opn div{padding:2mm 3mm;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}`;
function pgPhoto(p, id) {
  const l = photos(id), out = []; for (let i = 0; i < Math.max(1, l.length); i += 4) out.push([0, 1, 2, 3].map(j => l[i + j]));
  return out.map(g => `<section class="pg"><h1 class="ph1">개인 상담 사진 대지</h1><p style="text-align:right;height:6mm">${E(p.co)} · ${E(p.name)}</p><table class="pht"><colgroup><col style="width:12.5%"><col></colgroup><tr><th>일자/상담자</th><th>상담사진</th></tr>
    ${g.map(x => `<tr><td>${x ? `${dot(x.d).slice(2)}.<br>${E(x.by)}` : ''}</td><td><div class="phr">${x ? (x.p || []).map(s => `<img src="${E(s)}" alt="">`).join('') : ''}</div></td></tr>`).join('')}</table></section>`).join('');
}
function openPrint(title, body, css) {
  const w = window.open('', '_blank'); if (!w) { U.toast('팝업이 막혔습니다. 이 사이트의 팝업을 허용해 주세요'); return; }
  w.document.write(`<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>${E(title)}</title><style>${CSS}${css || ''}</style></head><body><div class="bar"><button onclick="print()">인쇄하기</button><span>${E(title)}</span></div>${body}<script>document.querySelectorAll('.rb,.opn div').forEach(function(x){for(var f=12;x.scrollHeight>x.clientHeight&&f>6;f-=.5)x.style.fontSize=f+'px'})<\/script></body></html>`); w.document.close();
}
async function printDoc(k) {
  const id = sel, p = W[id], s = k === 'consent' ? 'base' : k;
  if (k === 'all' ? Object.keys(draft).some(x => x.startsWith(sel + '|') && x !== sel + '|ph') : (k !== 'ph' && draft[dk(s)]) || (k === 'q' && draft[dk('c')])) { U.toast('적은 내용을 먼저 저장하세요'); return; }
  if (k === 'all' || k === 'ph') await loadPhotos(id, true);
  const P = { consent: pgConsent, h: pgPledge, f: pgFact, q: pgLog, ph: x => pgPhoto(x, id) };
  openPrint(`취약근로자 ${p.name}`, k === 'all' ? pgConsent(p) + pgPledge(p) + pgFact(p) + pgLog(p) + (photos(id).length ? pgPhoto(p, id) : '') : P[k](p));
}
const docsText = h => picked(h, DOCS).map(([, l]) => `${l}(O)`).join(', ');
function printLedger() {
  const l = people().sort((a, b) => (a.edu || '').localeCompare(b.edu || '') || (a.at || 0) - (b.at || 0)); if (!l.length) { U.toast('인쇄할 근로자가 없습니다'); return; }
  const sets = Math.max(1, Math.ceil(Math.max(...l.map(p => rounds(p).length)) / 2)), out = [];
  for (let s = 0; s < sets; s++) {
    const rc = c => `<td>${c ? dot(c.d).slice(2) : ''}</td><td>${c ? E(c.s) : ''}</td><td>${c ? E(c.di) : ''}</td><td>${c ? E(c.loc) : ''}</td><td class="l m">${c ? E(c.memo) : ''}</td>`;
    const hd = n => `<th rowspan="2" class="dk">날짜</th><th colspan="4">상담결과 (${n}차)</th>`, h2 = '<th>최고</th><th>최저</th><th>작업<br>위치</th><th>특이사항<br>(상담내용)</th>';
    out.push(`<section class="pg"><div class="no">양식3-2</div><h1>취약근로자 관리대장</h1><p style="margin:0 0 1mm">${SITE}</p><table><colgroup>${[3, 6, 7, 5, 5, 5, 6.5, 7, 3.2, 3.2, 3.2, 3.2, 3.2, 5, 3.2, 3.2, 5, 9.5, 5, 3.2, 3.2, 5, 9.5].map(w => `<col style="width:${w}%">`).join('')}</colgroup><thead>
      <tr><th rowspan="2">NO</th><th rowspan="2">신규교육<br>일자</th><th rowspan="2">협력회사</th><th rowspan="2">성명</th><th rowspan="2">생년월일</th><th rowspan="2">직종</th><th rowspan="2">분류</th><th rowspan="2">제출서류<br>(제출여부)</th><th colspan="2">최초혈압</th><th colspan="2" class="yl">검진(소견서)혈압</th><th rowspan="2">퇴사<br>여부</th>${hd(s * 2 + 1)}${hd(s * 2 + 2)}</tr>
      <tr><th>최고</th><th>최저</th><th class="yl">최고</th><th class="yl">최저</th>${h2}${h2}</tr></thead><tbody>
      ${l.map((p, j) => { const v = p.q || {}, r = rounds(p); return `<tr class="r"><td>${j + 1}</td><td>${dot(p.edu).slice(2)}</td><td>${E(p.co)}</td><td>${E(p.name)}</td><td>${E(bdot(p.birth))}</td><td>${E(p.trade)}</td><td>${E(catText(p.h))}</td><td>${E(docsText(p.h))}</td><td>${E(v.s0)}</td><td>${E(v.d0)}</td><td class="yl">${E(v.s1)}</td><td class="yl">${E(v.d1)}</td><td>${p.out ? 'O' : 'X'}</td>${rc(r[s * 2])}${rc(r[s * 2 + 1])}</tr>`; }).join('')}</tbody></table></section>`);
  }
  openPrint('취약근로자 관리대장', out.join(''), `@page{size:A4 landscape;margin:8mm}.pg{width:281mm;height:auto;overflow:visible;font-size:9px;line-height:1.25}h1{margin-bottom:2mm;font-size:22px}th,td{padding:.6mm .8mm}.r{height:9.6mm;break-inside:avoid}.m{font-size:8px}.yl{background:#ffff00}.dk{background:#808080;color:#fff}`);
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
  if (d.vphdel) { if (!confirm('이 줄의 사진을 삭제할까요? 되돌릴 수 없습니다.')) return true; await DB.set(`vul/ph/${sel}/${d.vphdel}`, null); delete PH[sel][d.vphdel]; ver++; ctx.rerender(); return true; }
  if (d.vsec) { if (d.vsec === 'ph') delete PH[sel]; sec = d.vsec; ctx.rerender(); return true; }
  if (d.vsave) { b.disabled = true; try { await save(d.vsave); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vcid != null) { if (draft[dk('c')] && !confirm('저장하지 않은 상담 내용이 있습니다. 버리고 넘어갈까요?')) return true; delete draft[dk('c')]; ver++; cid = d.vcid || null; ctx.rerender(); const x = document.getElementById('vRound'); if (x) x.scrollIntoView({ block: 'start' }); return true; }
  if (d.vcdel) { if (!confirm('이 상담 기록을 삭제할까요? 되돌릴 수 없습니다.')) return true; const id = cid; cid = null; delete draft[dk('c')]; await DB.update({ [`vul/w/${sel}/c/${id}`]: null, [`vul/w/${sel}/sig/c_${id}`]: null }); return true; }
  if (d.vqr) { b.disabled = true; try { await askSign(d.vqr); } finally { if (b.isConnected) b.disabled = false; } return true; }
  if (d.vpaper) { const p = W[sel], m = missing(p, d.vpaper); if (m) { U.toast(m); return true; } if (!confirm(`${p.name} 님이 인쇄한 종이에 직접 서명했습니까?\n서명한 종이는 따로 보관하세요.`)) return true;
    await DB.set(`vul/w/${sel}/sig/${d.vpaper}`, { at: Date.now() + off, via: 'paper', h: hash(p, d.vpaper), by: me.name || '' }); U.toast('종이 서명으로 기록했습니다'); return true; }
  if (d.vprint) { await printDoc(d.vprint); return true; }
  if (d.vledger) { printLedger(); return true; }
  if (d.vcsv) { csv(); return true; }
  if (d.vout) { await DB.set(`vul/w/${sel}/out`, today()); U.toast('퇴사로 처리했습니다'); return true; }
  if (d.vin) { await DB.set(`vul/w/${sel}/out`, null); return true; }
  if (d.vdel) { const p = W[sel], id = sel; if (!confirm(`${p.name} 님의 동의서·서약서·건강사실 확인서·상담 기록·사진을 모두 삭제합니다.\n되돌릴 수 없습니다. 삭제할까요?`)) return true;
    Object.keys(draft).forEach(k => { if (k.startsWith(id + '|')) delete draft[k]; }); delete PH[id]; await DB.update({ ['vul/w/' + id]: null, ['vul/ph/' + id]: null }); U.toast('삭제했습니다'); return true; }
  return false;
}
async function change(e) {
  const t = e.target;
  if (t.id === 'vPh') { const f = [...t.files]; if (f.length) try { await addPhotos(f); } catch (x) { U.toast(x.message); } return true; }
  if (t.id === 'vQ') { q = t.value; ctx.rerender(); return true; }
  if (t.id === 'vCo') { coF = t.value; ctx.rerender(); return true; }
  if (t.id === 'vOut') { showOut = t.checked; ctx.rerender(); return true; }
  return !!t.closest('#vul');
}
window.VulAdmin = { render, click, change };
})();
