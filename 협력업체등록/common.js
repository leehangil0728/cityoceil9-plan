/* 시티오씨엘9단지 Safety Work Plan — 공통 모듈
   로그인(당사: 사번 / 업체: 업체명, 초기 비밀번호 0000) · 저장(Firebase 또는 시험 모드) ·
   양식 항목 · 필수 항목 검사 · 상태 · 위험 표시(상등급·고위험) · 배치도 · 원본 양식(xlsx/pptx)으로 내보내기 */
(function () {
'use strict';
const C = window.PLAN_CONFIG;
C.appName = C.appName || '시티오씨엘9단지 Safety Work Plan';
const FB = C.firebase || {};
const ONLINE = !!(FB.apiKey && FB.databaseURL && window.firebase);
const PW_SUFFIX = '#sos9';                       // Firebase 최소 6자 규칙 때문에 내부적으로 덧붙임
const HDC_DOMAIN = '@hdc.' + C.emailDomain, CO_DOMAIN = '@co.' + C.emailDomain;

/* ── 작은 도구 ─────────────────────────────── */
const U = {
  esc: s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  pad: n => String(n).padStart(2, '0'),
  iso: d => d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate()),
  addDays: (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return U.iso(d); },
  dow: iso => '일월화수목금토'[new Date(iso + 'T00:00:00').getDay()],
  clone: o => JSON.parse(JSON.stringify(o == null ? null : o)),
  fmtTime: t => t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '',
  hex: s => [...new TextEncoder().encode(String(s).trim())].map(b => b.toString(16).padStart(2, '0')).join(''),
  coKey: name => 'c' + U.hex(name),
  empKey: no => 'e' + String(no).trim().replace(/[^0-9A-Za-z]/g, ''),
  toast(msg) {
    let t = document.getElementById('__toast');
    if (!t) { t = document.createElement('div'); t.id = '__toast'; t.className = 'toast'; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('on'), 2600);
  },
  getPath(o, p) { return p.split('.').reduce((a, k) => a == null ? a : a[k], o); },
  setPath(o, p, v) { const ks = p.split('.'); let x = o; ks.slice(0, -1).forEach(k => { if (x[k] == null) x[k] = {}; x = x[k]; }); x[ks[ks.length - 1]] = v; },
  download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); },
};

/* ── 저장소: Firebase 또는 이 기기(시험 모드) ───────── */
let fdb = null, fauth = null;
const LS = 'siteplan_v2';
// 시험 모드에서 한 화면에 협력업체·관리자 화면을 같이 띄워 시험할 때 저장 공간을 나눠 씀
const SHARED = (() => { try { return window.parent !== window && window.parent.__SP_SHARED; } catch (e) { return null; } })();
let tree = {}; try { tree = JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) {}
if (SHARED) tree = SHARED.tree;
const persist = () => { try { localStorage.setItem(LS, JSON.stringify(tree)); } catch (e) {} if (SHARED) SHARED.notify(); };
const parts = p => String(p).split('/').filter(Boolean);
const lget = p => { let n = tree; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : U.clone(n); };
const lwatchers = [];
function lset(p, v) {
  const ks = parts(p); let n = tree;
  ks.slice(0, -1).forEach(k => { if (typeof n[k] !== 'object' || !n[k]) n[k] = {}; n = n[k]; });
  if (v == null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = U.clone(v);
}
function lnotify(paths) { persist(); lwatchers.forEach(w => { if (paths.some(p => p.startsWith(w.p) || w.p.startsWith(p))) w.cb(lget(w.p)); }); }
if (SHARED) SHARED.listeners.push(() => lwatchers.forEach(w => w.cb(lget(w.p))));

const DB = {
  online: ONLINE,
  async get(p) { if (!fdb) return lget(p); return (await fdb.ref(p).once('value')).val(); },
  async set(p, v) { if (!fdb) { lset(p, v); lnotify([p]); return; } return fdb.ref(p).set(v); },
  async update(map) { if (!fdb) { Object.entries(map).forEach(([p, v]) => lset(p, v)); lnotify(Object.keys(map)); return; } return fdb.ref().update(map); },
  key() { return fdb ? fdb.ref().push().key : 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
  watch(p, cb) {
    if (!fdb) { const w = { p, cb }; lwatchers.push(w); cb(lget(p)); return () => { const i = lwatchers.indexOf(w); if (i >= 0) lwatchers.splice(i, 1); }; }
    const ref = fdb.ref(p), h = ref.on('value', s => cb(s.val()), e => console.warn('watch', p, e.message));
    return () => ref.off('value', h);
  },
  async byCompany(root, coKey) {   // equip 처럼 coKey 로 거르는 목록
    if (!fdb) { const all = lget(root) || {}; return Object.fromEntries(Object.entries(all).filter(([, v]) => v && v.coKey === coKey)); }
    return (await fdb.ref(root).orderByChild('coKey').equalTo(coKey).once('value')).val() || {};
  },
};

/* ── 로그인 ─────────────────────────────────── */
const Auth = {
  me: null,
  async init() {
    if (!ONLINE) return 'local';
    firebase.initializeApp(FB);
    fauth = firebase.auth(); fdb = firebase.database();
    await new Promise(res => { const off = fauth.onAuthStateChanged(() => { off(); res(); }); });
    return 'online';
  },
  async resume() {           // 새로고침 후 로그인 유지
    if (ONLINE) { const u = fauth.currentUser; if (!u || u.isAnonymous || !u.email) return null; return this._profile(u.uid, u.email); }   // 익명(휴게실 QR 근로자)은 로그인 아님
    const s = sessionGet(); return s ? this._profile(s.uid, s.email) : null;
  },
  emailOf(kind, id) { return kind === 'hdc' ? U.empKey(id) + HDC_DOMAIN : U.coKey(id) + CO_DOMAIN; },
  async login(kind, id, pw) {
    id = String(id || '').trim(); pw = String(pw || '');
    if (!id || !pw) throw new Error(kind === 'hdc' ? '사번과 비밀번호를 입력하세요' : '업체명과 비밀번호를 입력하세요');
    const email = this.emailOf(kind, id);
    let uid, created = false;
    if (ONLINE) {
      try { uid = (await fauth.signInWithEmailAndPassword(email, pw + PW_SUFFIX)).user.uid; }
      catch (e) {
        if (pw !== '0000') throw new Error('비밀번호가 맞지 않습니다');
        try { uid = (await fauth.createUserWithEmailAndPassword(email, pw + PW_SUFFIX)).user.uid; created = true; }
        catch (e2) { throw new Error(e2.code === 'auth/email-already-in-use' ? '비밀번호가 맞지 않습니다 (이미 비밀번호를 바꾼 계정입니다)' : '로그인 실패: ' + e2.message); }
      }
    } else {
      const acc = lget('__auth/' + email.replace(/[.@]/g, '_'));
      if (acc) { if (acc.pw !== pw) throw new Error('비밀번호가 맞지 않습니다'); uid = acc.uid; }
      else { if (pw !== '0000') throw new Error('비밀번호가 맞지 않습니다'); uid = 'u' + Date.now().toString(36); lset('__auth/' + email.replace(/[.@]/g, '_'), { pw, uid }); persist(); created = true; }
      sessionSet({ uid, email });
    }
    // 등록된 사번/업체인지 확인 (당사는 명단이 비어 있으면 첫 로그인자가 관리자가 됨)
    const key = email.split('@')[0];
    if (kind === 'hdc') {
      const staff = await DB.get('staff');
      if (!staff || !Object.keys(staff).length) { await DB.update({ ['users/' + uid]: { mustChange: true, kind, key }, ['staff/' + key]: { no: id, name: '', title: '최초 관리자', addedAt: Date.now() } }); created = false; }
      else if (!staff[key]) { await this._reject(created); throw new Error('등록되지 않은 사번입니다. 당사 관리자에게 등록을 요청하세요'); }
    } else {
      const co = await DB.get('companies/' + key);
      if (!co) { await this._reject(created); throw new Error('등록되지 않은 업체입니다. 당사 안전관리자에게 등록을 요청하세요'); }
    }
    if (created) await DB.set('users/' + uid, { mustChange: true, kind, key });
    return this._profile(uid, email);
  },
  async _reject(created) {
    if (ONLINE) { try { if (created) await fauth.currentUser.delete(); else await fauth.signOut(); } catch (e) { await fauth.signOut(); } }
    else sessionSet(null);
  },
  async _profile(uid, email) {
    const key = email.split('@')[0], kind = email.endsWith(HDC_DOMAIN) ? 'hdc' : 'co';
    const p = await DB.get('users/' + uid) || {};
    const info = kind === 'hdc' ? await DB.get('staff/' + key) : await DB.get('companies/' + key);
    if (!info) { await this.logout(); return null; }
    this.me = { uid, email, key, kind, mustChange: p.mustChange !== false, name: kind === 'hdc' ? (info.name || info.no) : info.name, no: info.no || '', title: info.title || '' };
    return this.me;
  },
  async changePassword(npw, npw2) {
    npw = String(npw || '');
    if (npw.length < 4) throw new Error('비밀번호는 4자 이상으로 정하세요');
    if (npw === '0000') throw new Error('초기 비밀번호(0000)와 다른 비밀번호로 정하세요');
    if (npw !== npw2) throw new Error('두 번 입력한 비밀번호가 다릅니다');
    if (ONLINE) await fauth.currentUser.updatePassword(npw + PW_SUFFIX);
    else { const k = '__auth/' + this.me.email.replace(/[.@]/g, '_'); lset(k, { ...lget(k), pw: npw }); persist(); }
    await DB.set('users/' + this.me.uid + '/mustChange', false);
    this.me.mustChange = false;
  },
  async logout() { if (this.me) await Push.stop(); this.me = null; if (ONLINE) await fauth.signOut(); else sessionSet(null); },
};
function sessionGet() { try { return JSON.parse(sessionStorage.getItem('siteplan_session') || 'null'); } catch (e) { return window.__session || null; } }
function sessionSet(v) { window.__session = v; try { v ? sessionStorage.setItem('siteplan_session', JSON.stringify(v)) : sessionStorage.removeItem('siteplan_session'); } catch (e) {} }

/* ── 상태 ─────────────────────────────────── */
/* 확정 후 협력업체 수정 절차: confirmed → unlockReq(수정 요청) → [당사 승인] editing(잠금 해제·수정 중)
   → change(최종 승인대기) → [당사 최종 승인] confirmed.  당사는 어느 단계에서나 직접 수정 가능(기록 남김) */
const STATUS = {
  draft: { t: '작성중', c: '#b36b00', bg: '#fff4e0' },
  confirmed: { t: '확정', c: '#11845b', bg: '#e4f4ec' },
  unlockReq: { t: '수정요청(승인대기)', c: '#7a3fd1', bg: '#efe8fb' },
  editing: { t: '수정 중(잠금 해제)', c: '#2f6fde', bg: '#e8f0fe' },
  change: { t: '최종 승인대기', c: '#7a3fd1', bg: '#efe8fb' },
  cancelled: { t: '작업취소', c: '#d93025', bg: '#fdecea' },
};
const badge = st => { const s = STATUS[st || 'draft'] || STATUS.draft; return `<span class="badge" style="color:${s.c};background:${s.bg}">${s.t}</span>`; };

/* ── 위험 표시 ─────────────────────────────────
   상등급: 당사가 올린 I-Safety 위험성평가 상등급(hirisk) 과 업체명 + 작업 키워드 + 날짜로 맞춰 봄(추정).
   고위험: 당사가 ‘고위험작업 관리’에서 지정한 작업만(Haz). 낱말로 자동 표시하지 않음. */
const HI_RULES = [
  { name: '항타·인양', hz: /항타|리더|인양|기립|반입 및 조립/, work: /항타|천공|리더|로드|기중기|크레인|하역|조립|인양|기립/ },
  { name: '굴착', hz: /굴착|되메우기/, work: /굴착|터파기|되메우기|B\/H|백호|굴삭/ },
  { name: '침사지', hz: /침사지|슬라임/, work: /침사지|슬라임|SCW/i },
  { name: '내부작업', hz: /내부|전등|사다리/, work: /내부|전등|사다리|실내|에폭시|몰탈|화장실/ },
];
/* ── I-Safety 작업계획서 등록 확인 ──
   당사 화면이 I-Safety 자료를 받을 때 hirisk/wpReg = { at, co:{업체 키:['차량번호 끝 4자리|시작|종료', …]} } 를 만들어 둠(isafety-admin.js).
   업체·끝 4자리가 같고 사용기간을 모두 덮는 것이 있으면 등록된 것으로 봄. 자료가 3일 넘게 묵었으면 판단하지 않음.
   같은 판단이 알림서버(Code.gs wpNeed)에도 있음 — 고칠 때 둘 다 고칠 것 */
const WpReg = {
  v: null,
  last4: s => { const n = String(s || '').replace(/\D/g, ''); return n.length >= 4 ? n.slice(-4) : ''; },
  need(co, f) {   // 작성이 필요하면 까닭, 등록돼 있거나 알 수 없으면 ''
    const v = this.v, n = this.last4(f && f.regNo); if (!v || !v.at || Date.now() - v.at > 3 * 864e5 || !n || !f.from) return '';
    const hit = Object.values((v.co || {})[co] || {}).map(x => x.split('|')).filter(x => x[0] === n), to = f.to || f.from;
    if (hit.some(x => x[1] <= f.from && to <= x[2])) return '';
    return hit.length ? `등록번호 ${f.regNo}의 사용기간이 I-Safety 작업계획서와 맞지 않습니다(I-Safety: ${hit.map(x => x[1] + ' ~ ' + x[2]).sort().pop()}).` : `등록번호 ${f.regNo} 장비가 I-Safety 작업계획서에 없습니다.`;
  },
  at() { return U.fmtTime(this.v.at); },
};
/* 당사가 지정한 고위험작업(plans/{날짜}/{업체}/haz)을 계획서 작업에 맞춤 → Map(작업 → 지정). 작업에 고유 번호가 없어 내용으로 찾고,
   내용이 고쳐졌으면 같은 자리·같은 세부공종일 때만 잇고 changed 표시. 못 찾은 지정은 lost */
const Haz = {
  sig: it => [it.loc, it.floor, it.ho, it.sub, it.content].map(v => String(v || '').trim()).join('|'),
  of(p, items) {
    const out = new Map(), left = Object.entries((p && p.haz) || {}).map(([id, h]) => ({ ...h, id }));
    const put = (h, it, changed) => { out.set(it, changed ? { ...h, changed } : h); left.splice(left.indexOf(h), 1); };
    [...left].forEach(h => { const a = items.filter(it => !out.has(it) && this.sig(it) === h.sig); if (a.length) put(h, a.includes(items[h.i]) ? items[h.i] : a[0]); });
    [...left].forEach(h => { const it = items[h.i]; if (it && !out.has(it) && h.name && naless(it.sub) === h.name) put(h, it, true); });
    out.lost = left; return out;
  },
};
const normCo = s => String(s || '').replace(/주식회사|유한회사|\(주\)|㈜|\(유\)/g, '').replace(/[\s()·.,\-]/g, '').toLowerCase();
const ymd = iso => String(iso || '').replace(/-/g, '');
const Risk = {
  items: {}, meta: null, subs: [], on: false, RULES: HI_RULES, normCo,
  watch(cb) { this.subs.push(cb); if (this.on) { cb(); return; } this.on = true; DB.watch('hirisk', v => { this.items = (v && v.items) || {}; this.meta = (v && v.meta) || null; this.check = (v && v.check) || null; WpReg.v = (v && v.wpReg) || null; this.subs.forEach(f => f()); }); },
  sameCo(a, b) { a = normCo(a); b = normCo(b); return !!a && !!b && (a === b || (a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a)))); },
  inRange(h, date) { const d = ymd(date); return !d || ((!h.fr || h.fr <= d) && (!h.to || d <= h.to)); },
  active(company, date) { return Object.entries(this.items).filter(([, h]) => h && (!company || this.sameCo(h.co, company)) && this.inRange(h, date)).map(([id, h]) => Object.assign({ id }, h)); },
  isCommon: h => /보건/.test(h.mt || '') || /전공종/.test(h.wk || ''),
  hiOf(text, company, date) { return this.active(company, date).filter(h => !this.isCommon(h) && HI_RULES.some(r => r.work.test(text) && r.hz.test([h.dt, h.wk, h.hz].join(' ')))); },
  item(it, company, date, hz) { return { hi: this.hiOf([it.sub, it.content, it.loc].join(' '), company, date), hr: hz ? [hz.type] : [] }; },   // hz: 당사 지정(Haz.of)
  equip(f) { return { hi: f.hi === '해당' ? [{ hz: f.hiHz || '', cm: f.hiCm || '', dt: '', wk: '' }] : [], hr: [] }; },
  text(it) { return [it.sub, it.content].join(' '); },
  badges(r) { return (r.hi.length ? `<span class="rk hi" title="${U.esc('위험성평가 상등급: ' + r.hi.map(h => h.hz).join(' / '))}">상등급</span>` : '') + (r.hr.length ? `<span class="rk hr" title="${U.esc('고위험: ' + r.hr.join(', '))}">고위험</span>` : ''); },
};
/* ── 배치도(전경사진) 버전: 당사가 올림. 그 날짜부터 다음 버전 전날까지 적용(S.O.S 전경사진과 같은 방식) ──
   mapIndex/{YYYY-MM-DD} = { w, h, at, by, zones:{동이름:{x,y,w,h}} }  ·  maps/{YYYY-MM-DD}/img = 사진(data URL)
   버전이 없는 날짜는 기본 배치도(map.jpg)와 config.js 의 구역을 씀. 사진 버전에서 아직 위치를 안 정한 동은 이름만 있고 칸이 없음 */
const DEF_ZONES = JSON.parse(JSON.stringify(C.zones));
const placed = z => z && z.w > 0 && z.h > 0;
/* 배치도 종류(계획서마다 form.mapK): 'base' = 동이 적힌 기본 배치도(고정, 고칠 수 없음) · 'YYYY-MM-DD' = 그 날 올린 전경사진.
   없으면(예전 계획서) 그 날짜에 적용되는 배치도. 업체는 계획서마다 둘 중 골라 작업 구간을 그림 */
const MapV = {
  idx: {}, cur: null, src: 'map.jpg', info: null, imgs: {}, date: null, want: null, on: false, subs: [],
  start() { if (this.on) return; this.on = true; DB.watch('mapIndex', v => { this.idx = v || {}; if (this.date) this.use(this.date, true).then(ch => ch && this.subs.forEach(f => f())); }); },
  onChange(f) { this.subs.push(f); },
  keyFor(d) { let k = null; Object.keys(this.idx).sort().forEach(x => { if (x <= d) k = x; }); return k; },
  kOf(mk, d) { return mk === 'base' ? 'base' : mk && this.idx[mk] ? mk : (this.keyFor(d) || 'base'); },
  get k() { return this.cur || 'base'; },
  zonesK(k) { return k === 'base' || !this.idx[k] ? JSON.parse(JSON.stringify(DEF_ZONES)) : this.zonesOf(this.idx[k]); },
  aspectK(k) { const i = k !== 'base' && this.idx[k]; return i && i.w ? i.w / i.h : 1500 / 1122; },
  // 예전 계획서(종류 없음)를 다른 날짜로 복사할 때: 원래 날짜의 배치도 종류를 적어 둠(구간 위치가 어긋나지 않게)
  fixK(f, srcDate) { if (f && f.mapK == null) f.mapK = this.kOf(null, srcDate); return f; },
  aspect() { return this.info && this.info.w ? this.info.w / this.info.h : 1500 / 1122; },
  async img(k) { if (!this.imgs[k]) { const v = await DB.get('maps/' + k + '/img'); if (v) this.imgs[k] = v; } return this.imgs[k] || null; },
  zonesOf(info) {
    if (!info) return JSON.parse(JSON.stringify(DEF_ZONES));
    const zz = info.zones || {};
    return DEF_ZONES.map((z, i) => zz[z.n] ? { n: z.n, ...zz[z.n] } : i === 0 ? { n: z.n, x: 0.5, y: 0.5, w: 99, h: 99 } : { n: z.n, x: 0, y: 0, w: 0, h: 0 })
      .concat(Object.keys(zz).filter(n => !DEF_ZONES.some(z => z.n === n)).map(n => ({ n, ...zz[n] })));
  },
  // 이 날짜 배치도로 바꿈. 바뀌었으면 true (화면 다시 그리기)
  //  want: 'base' | 전경사진 날짜 | null(그 날짜 것). 생략하면 지금 고른 것 그대로
  async use(d, force, want = this.want) {
    this.date = d; this.want = want == null ? null : want;
    const k0 = this.kOf(want, d), k = k0 === 'base' ? null : k0, info = k ? this.idx[k] : null;
    if (k === this.cur && !force && JSON.stringify(info) === JSON.stringify(this.info)) return false;
    const src = k ? (await this.img(k)) || 'map.jpg' : 'map.jpg';
    if (this.date !== d || this.want !== (want == null ? null : want)) return false;
    this.cur = k; this.info = info; this.src = src;
    C.zones.splice(0, C.zones.length, ...this.zonesOf(info));
    document.querySelectorAll('.mapv:not([data-fixed]) > img').forEach(i => { if (i.getAttribute('src') !== src) i.src = src; });
    return true;
  },
};
/* 다른 배치도(동 배치도 ↔ 전경사진)에 그린 표시를 지금 보는 배치도로 옮김: 같은 이름의 동 칸끼리 맞춤.
   동 밖(토목부지 등)이거나 그 배치도에 그 동 위치가 아직 없으면 null */
function convShape(s, from, to) {
  if (!s || from === to || s.auto) return s;
  const A = MapV.zonesK(from).slice(1).filter(placed), B = MapV.zonesK(to), r2 = v => Math.round(v * 100) / 100;
  const zoneAt = (x, y) => A.find(z => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
  const by = (za, x, y) => { const zb = B.find(z => z.n === za.n); return placed(zb) ? { x: zb.x + (x - za.x) / za.w * zb.w, y: zb.y + (y - za.y) / za.h * zb.h, sx: zb.w / za.w, sy: zb.h / za.h } : null; };
  const pt = p => { const z = zoneAt(p.x, p.y), q = z && by(z, p.x, p.y); return q ? { x: r2(q.x), y: r2(q.y) } : null; };
  if (Array.isArray(s.pts)) { const pts = s.pts.map(pt); return pts.some(p => !p) ? null : { ...s, pts }; }
  if (s.w != null) { const z = zoneAt(s.x + s.w / 2, s.y + s.h / 2), q = z && by(z, s.x, s.y); return q ? { ...s, x: r2(q.x), y: r2(q.y), w: r2(s.w * q.sx), h: r2(s.h * q.sy), z: z.n } : null; }
  const p = pt(s); return p ? { ...s, ...p } : null;
}
/* 작업위치 글자에서 배치도 구역 찾기 (901~909동, 토목부지) */
function zonesIn(text, zones = C.zones) {
  const t = String(text || ''), out = [];
  zones.forEach(z => { const num = z.n.replace(/동$/, ''); if (t.includes(z.n) || (/^\d+$/.test(num) && new RegExp('(^|[^0-9])' + num + '([^0-9]|$)').test(t))) out.push(z); });
  return out;
}

/* ── 양식 항목 ─────────────────────────────── */
const EQ_KINDS = ['굴착 작업', '차량계 건설기계', '하역운반기계', '중량물 취급'];
const CHECKS = ['작업장소의 지반 및 지장물 상태를 파악여부 확인', '운행경로의 지정 및 작업지휘자, 신호수(유도원)의 배치 확인', '작업구간 타근로자 접근통제 조치의 확인', '전도등의 방지조치 확인(갓길의 붕괴방지, 도로 폭)', '과부하방지장치, 권과방지장치등 방호장치의 작동유무', '제동/조종/하역/유압 장치 및 바퀴의 기능 이상 유무', '전도/후미/방향지시기 및 경보장치 기능 이상 유무', '고압선 등 작업반경내 장애물과의 접촉위험 시상 유무'];
const SURVEY = [['terrain', '작업구간 지형 및 지반상태'], ['shape', '형상·지질 및 지층의 상태'], ['crack', '균열·함수·용수 및 동결의 유무 또는 상태'], ['buried', '매설물 등의 유무 또는 상태'], ['water', '지반의 지하수위 상태']];
// SOS 등록 항목(작업시간·조출·작업지휘자·감시단·사용장비·작업대·절단공구·유해위험물질·CCTV·재해유형·작업제외구역·비고)도 작업 1건마다 둠
const blankItem = () => ({ loc: '', floor: '', ho: '', sub: '', content: '', measure: '', workers: '', leader: '', isNew: false, regions: [],
  tStart: '07:00', tEnd: '16:00', early: '정규', earlyTime: '06:00', director: '', guard: '배치', guardName: '', equipUse: '', platform: '', cutTool: '', hazmat: '미반입', cctv: '미설치', hazardType: '', exclusion: '', remarks: '' });
// 결재라인 (공종)책임자: 공종을 고르고, 이름을 비우면 그 공종 담당자(건축은 원래 양식 이름 정주현)
const GONGS = ['토목', '건축', '전기', '설비'];
const GONG_CHIEF = { 토목: '김원규', 건축: '정주현', 전기: '조민혁', 설비: '심상율' };
const gongChief = g => GONG_CHIEF[g] || '';
const gongNames = g => [...new Set([...(g ? [gongChief(g)] : Object.values(GONG_CHIEF)), ...(C.supervisorsHDC || []).filter(s => !g || s.includes('(' + g + ')')).map(s => s.replace(/\(.*\)/, ''))].filter(Boolean))];
// 이 날짜 작업분부터 결재라인 이름은 모두 직접 고름·적음(비우면 넣던 기본 이름 없음). 그 전 계획서는 다시 인쇄해도 예전 그대로
const SIGN_REQ = '2026-12-27';
const blankDaily = () => ({ workType: '', writer: '', chief: '', items: [blankItem()], staff: [{ role: '소장', name: '', phone: '', duty: '' }], equip: [], sign: { chief: '', construct: '', sigong: '', safety: '', site: '' } });
// ‘해당 없음’으로 적은 값(필수 칸을 채우려고 적은 것)은 배치도 이름표·양식의 위치 칸·S.O.S에는 빈칸처럼 다룸
const isNA = v => /^(없음|해당\s*없음|무|-|n\/?a)$/i.test(String(v == null ? '' : v).trim());
const naless = v => isNA(v) ? '' : String(v == null ? '' : v).trim();
const sfx = v => naless(v) ? ' ' + naless(v) : '';
const blankEquip = from => ({ hi: '', hiHz: '', hiCm: '', kinds: [], writeDate: U.iso(new Date()), machine: '', regNo: '', from: from || '', to: from || '', place: '', director: '', signal: '', operator: '', licenseType: '', licenseNo: '', survey: {}, lifts: [{ kind: '', max: '', ok: '' }], method: '', checks: CHECKS.map(() => ''), map: { work: [], signal: [], guide: [], director: [], equip: [], route: [] }, sign: { chief: '', construct: '', part: '', safety: '', site: '' } });
function normDaily(f) { f = Object.assign(blankDaily(), U.clone(f) || {}); f.items = (f.items || []).map(i => Object.assign(blankItem(), i, { regions: i.regions || [] })); if (!f.items.length) f.items = [blankItem()]; f.staff = f.staff || []; f.equip = f.equip || []; f.sign = Object.assign({ chief: '', construct: '', sigong: '', safety: '', site: '' }, f.sign || {}); return f; }
function normEquip(f) { const b = blankEquip(); f = Object.assign(b, U.clone(f) || {}); f.map = Object.assign({ work: [], signal: [], guide: [], director: [], equip: [], route: [] }, f.map || {}); f.checks = CHECKS.map((_, i) => (f.checks || [])[i] || ''); f.lifts = f.lifts && f.lifts.length ? f.lifts : [{ kind: '', max: '', ok: '' }]; f.survey = f.survey || {}; f.kinds = f.kinds || []; f.sign = Object.assign({ chief: '', construct: '', part: '', safety: '', site: '' }, f.sign || {}); return f; }

/* ── 필수 항목 검사 → [{path, label}] ───────────── */
const blank = v => v == null || String(v).trim() === '';
function validateDaily(f) {
  const m = [], need = (p, l) => { if (blank(U.getPath(f, p))) m.push({ path: p, label: l }); };
  need('workType', '공종'); need('writer', '작성자'); need('chief', '책임자'); need('sign.chief', '결재라인 협력회사 소장'); need('sign.gong', '결재라인 공종 구분'); need('sign.sigong', '결재라인 공종 책임자'); need('sign.safety', '결재라인 안전보건책임자'); need('sign.site', '결재라인 현장소장');
  const items = f.items.filter(i => !blank(i.loc) || !blank(i.sub) || !blank(i.content));
  if (!items.length) m.push({ path: 'items.0.content', label: '작업내용 1건 이상' });
  f.items.forEach((it, i) => {
    if (!items.includes(it) && f.items.length > 1) return;
    [['loc', '작업위치'], ['sub', '세부공종'], ['content', '작업 내용'], ['measure', '안전관리대책'], ['leader', '작업팀장']].forEach(([k, l]) => need(`items.${i}.${k}`, `${i + 1}번 작업 ${l}`));
    if (!(+it.workers > 0)) m.push({ path: `items.${i}.workers`, label: `${i + 1}번 작업 인원` });
    // 작성 칸은 모두 필수(현장 요청 2026-12-26). 해당이 없으면 ‘해당 없음’·0 으로 적음
    [['floor', '층'], ['ho', '호'], ['tStart', '작업 시작'], ['tEnd', '작업 종료'], ['director', '작업지휘자'], ['equipUse', '사용 장비'], ['platform', '작업대 수량'], ['cutTool', '절단공구 수량'], ['hazardType', '재해유형'], ['exclusion', '작업제외구역'], ['remarks', '비고']].concat(it.early === '조출' ? [['earlyTime', '조출 시간']] : [], it.guard !== '미배치' ? [['guardName', '감시단·안전전담자 성명']] : []).forEach(([k, l]) => need(`items.${i}.${k}`, `${i + 1}번 작업 ${l}`));
    // 배치도 구간: 토목 공종은 직접 그려야 함. 그 밖에는 작업위치에 동 이름(예: 905동)이 있으면 그 동으로 자동
    if (!(it.regions || []).length && (f.workType === '토목' || !zonesIn(it.loc).filter(placed).length)) m.push({ path: `items.${i}.regions`, label: f.workType === '토목' ? `${i + 1}번 작업 배치도 구간(토목은 직접 표시)` : `${i + 1}번 작업 위치(동 이름) 또는 배치도 구간` });
  });
  if (!f.staff.length) m.push({ path: 'staff', label: '상주 책임자 1명 이상' });
  f.staff.forEach((s, i) => { need(`staff.${i}.role`, `책임자 ${i + 1} 구분`); need(`staff.${i}.name`, `책임자 ${i + 1} 근무자`); need(`staff.${i}.phone`, `책임자 ${i + 1} 비상연락처`); need(`staff.${i}.duty`, `책임자 ${i + 1} 담당업무`); });
  f.equip.forEach((e, i) => { need(`equip.${i}.name`, `장비 ${i + 1} 장비명`); if (!(+e.count > 0)) m.push({ path: `equip.${i}.count`, label: `장비 ${i + 1} 대수` }); need(`equip.${i}.newCount`, `장비 ${i + 1} 신규투입`); ['plan', 'docs', 'ndt'].forEach((k, j) => need(`equip.${i}.${k}`, `장비 ${i + 1} ${['작업계획서', '장비관련 서류', '비파괴 검사'][j]} 여부`)); });
  return m;
}
function validateEquip(f) {
  const m = [], need = (p, l) => { if (blank(U.getPath(f, p))) m.push({ path: p, label: l }); };
  if (!f.kinds.length) m.push({ path: 'kinds', label: '작업 구분' });
  need('hi', '위험성평가 상등급 여부'); if (f.hi === '해당') { need('hiHz', '상등급 위험요인'); need('hiCm', '상등급 개선대책'); }
  [['machine', '건설기계명'], ['regNo', '등록번호'], ['from', '사용 시작일'], ['to', '사용 종료일'], ['writeDate', '작성일자'], ['place', '사용장소'], ['director', '작업지휘자'], ['signal', '신호수'], ['operator', '운전원'], ['licenseType', '면허 종류'], ['licenseNo', '면허번호'], ['method', '세부작업방법']].forEach(([k, l]) => need(k, l));
  if (f.from && f.to && f.from > f.to) m.push({ path: 'to', label: '사용 종료일이 시작일보다 빠름' });
  SURVEY.forEach(([k, l]) => need('survey.' + k, '사전조사: ' + l));
  f.checks.forEach((v, i) => { if (blank(v)) m.push({ path: 'checks.' + i, label: `점검 ${i + 1}번 결과` }); });
  // 양중물은 ‘중량물 취급’을 골랐을 때만 적고, 그때는 필수(‘해당 없음’ 불가)
  if (f.kinds.includes('중량물 취급')) f.lifts.forEach((l, i) => {
    if (isNA(l.kind)) { m.push({ path: `lifts.${i}.kind`, label: `양중물 ${i + 1} 종류(중량물 취급)` }); return; }
    need(`lifts.${i}.kind`, `양중물 ${i + 1} 종류`);
    need(`lifts.${i}.max`, `양중물 ${i + 1} 최대중량`); need(`lifts.${i}.ok`, `양중물 ${i + 1} 안전성`);
  });
  if (!f.map.work.length) m.push({ path: 'map.work', label: '작업계획도: 작업위치' });
  // 신호수·유도원 중 하나만 표시해도 됨(현장 요청)
  if (!(f.map.signal || []).length && !(f.map.guide || []).length) m.push({ path: 'map.signal', label: '작업계획도: 신호수 또는 유도원 위치' });
  if (!f.map.director.length) m.push({ path: 'map.director', label: '작업계획도: 작업지휘자 위치' });
  if (!f.map.equip.length) m.push({ path: 'map.equip', label: '작업계획도: 장비 위치' });
  if (f.map.route.length < 2) m.push({ path: 'map.route', label: '작업계획도: 장비 이동경로(2점 이상)' });

  need('sign.chief', '결재라인 협력회사 소장'); need('sign.gong', '결재라인 공종 구분'); /* 공종 담당자는 없을 수 있어 필수 아님(현장 요청) */ need('sign.part', '결재라인 공종 책임자'); need('sign.safety', '결재라인 안전보건책임자'); need('sign.site', '결재라인 현장소장');
  return m;
}
/* 변경 전/후 비교 → [{label, before, after}] */
function diff(a, b, prefix = '') {
  const out = [], LAB = { workType: '공종', writer: '작성자', chief: '책임자', loc: '작업위치', sub: '세부공종', content: '작업 내용', measure: '안전관리대책', workers: '인원', leader: '작업팀장', isNew: '신규자', regions: '배치도 구간', role: '구분', name: '이름/장비명', phone: '연락처', duty: '담당업무', count: '대수', newCount: '신규', plan: '작업계획서', docs: '서류', ndt: '비파괴', machine: '건설기계명', regNo: '등록번호', from: '사용 시작', to: '사용 종료', place: '사용장소', director: '작업지휘자', signal: '신호수', operator: '운전원', licenseType: '면허종류', licenseNo: '면허번호', method: '세부작업방법', kinds: '작업 구분', items: '작업', staff: '책임자', equip: '장비', lifts: '양중물', checks: '점검', survey: '사전조사', map: '작업계획도', kind: '종류', max: '최대중량', ok: '안전성', tStart: '작업 시작', tEnd: '작업 종료', early: '조출 여부', earlyTime: '조출 시간', guard: '감시단 배치', guardName: '감시단 성명', equipUse: '사용 장비', platform: '작업대 수량', cutTool: '절단공구 수량', hazmat: '유해위험물질', cctv: '이동식 CCTV', hazardType: '재해유형', exclusion: '작업제외구역', remarks: '비고', mapK: '배치도 종류', hi: '상등급 여부', hiHz: '상등급 위험요인', hiCm: '상등급 개선대책', writeDate: '작성일자', sign: '결재라인', construct: '공종 담당자', gong: '공종 구분', part: '공종 책임자', safety: '안전보건책임자', site: '현장소장', sigong: '공종 책임자' };
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  keys.forEach(k => {
    const x = (a || {})[k], y = (b || {})[k], lab = (prefix ? prefix + ' ' : '') + (/^\d+$/.test(k) ? (+k + 1) + '번' : (LAB[k] || k));
    if (k === 'regions' || k === 'map' || k === 'kinds') { if (JSON.stringify(x || []) !== JSON.stringify(y || [])) out.push({ label: lab, before: k === 'kinds' ? (x || []).join(', ') : '(변경됨)', after: k === 'kinds' ? (y || []).join(', ') : '(배치도 수정)' }); return; }
    if (x && typeof x === 'object' || y && typeof y === 'object') out.push(...diff(x || {}, y || {}, lab));
    else if (String(x ?? '') !== String(y ?? '')) out.push({ label: lab, before: String(x ?? ''), after: String(y ?? '') });
  });
  return out;
}

/* ── 배치도 ─────────────────────────────────
   shapes: {t:'rect',x,y,w,h,c,lb,dash,del} {t:'pin',x,y,c,lb,del} {t:'line',pts,c} */
function MapView(el, opts = {}) {
  el.classList.add('mapv'); if (opts.src) el.dataset.fixed = '1';   // opts.src: 정해진 그림(배치도 관리) — 날짜별 배치도로 바뀌지 않음
  el.innerHTML = `<img src="${U.esc(opts.src || MapV.src)}" alt="현장 배치도" draggable="false"><svg viewBox="0 0 100 100" preserveAspectRatio="none"></svg><div class="mv-layer"></div>`;
  const svg = el.querySelector('svg'), layer = el.querySelector('.mv-layer');
  let dels = [], mode = null, onDraw = null, st = null, tmp = null;
  const pct = e => { const r = el.getBoundingClientRect(); return { x: +Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)).toFixed(2), y: +Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100)).toFixed(2) }; };
  const api = {
    render(shapes) {
      dels = [];
      svg.innerHTML = shapes.filter(s => s.t === 'line' && s.pts.length).map(s => `<polyline points="${s.pts.map(p => (+p.x) + ',' + (+p.y)).join(' ')}" fill="none" stroke="${s.c || '#7a3fd1'}" stroke-dasharray="2 1.2" vector-effect="non-scaling-stroke" style="stroke-width:3px"/>` + s.pts.map(p => `<circle cx="${+p.x}" cy="${+p.y}" r="0.8" fill="${s.c || '#7a3fd1'}"/>`).join('')).join('');
      layer.innerHTML = shapes.filter(s => s.t !== 'line').map(s => {
        const i = s.del ? dels.push(s.del) - 1 : -1, x = i >= 0 ? `<button class="mv-x" data-i="${i}" aria-label="지우기">✕</button>` : '';
        return s.t === 'rect'
          ? `<div class="mv-rect ${s.cls || ''}" ${s.tip ? `title="${U.esc(s.tip)}"` : ''} style="left:${+s.x}%;top:${+s.y}%;width:${+s.w}%;height:${+s.h}%;border-color:${s.c};${s.dash ? 'border-style:dashed;' : ''}${s.fill ? 'background:' + s.fill + ';' : ''}${s.dim ? 'opacity:.35;' : ''}"><span class="mv-lb" style="background:${s.c}">${U.esc(s.lb || '')}</span>${x}</div>`
          : `<div class="mv-pin" style="left:${+s.x}%;top:${+s.y}%;background:${s.c}">${U.esc(s.lb || '')}${x}</div>`;
      }).join('');
    },
    draw(m, cb) { mode = m; onDraw = cb; el.classList.toggle('mv-draw', !!m); },
  };
  layer.addEventListener('click', e => { const b = e.target.closest('.mv-x'); if (b) { e.stopPropagation(); dels[+b.dataset.i](); opts.onChange && opts.onChange(); } });
  el.addEventListener('pointerdown', e => {
    if (!mode || e.target.closest('.mv-x')) return;
    const p = pct(e);
    if (mode !== 'rect') { onDraw({ t: 'point', ...p }); return; }
    st = p; tmp = document.createElement('div'); tmp.className = 'mv-tmp'; el.appendChild(tmp);
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
  });
  el.addEventListener('pointermove', e => { if (!st) return; const p = pct(e); Object.assign(tmp.style, { left: Math.min(st.x, p.x) + '%', top: Math.min(st.y, p.y) + '%', width: Math.abs(p.x - st.x) + '%', height: Math.abs(p.y - st.y) + '%' }); });
  el.addEventListener('pointerup', e => {
    if (!st) return; const p = pct(e); tmp.remove();
    const r = { x: Math.min(st.x, p.x), y: Math.min(st.y, p.y), w: +Math.abs(p.x - st.x).toFixed(2), h: +Math.abs(p.y - st.y).toFixed(2) }; st = null;
    if (r.w < 1.5 || r.h < 1.5) return;
    const z = C.zones.slice(1).filter(placed).find(z => r.x + r.w / 2 >= z.x && r.x + r.w / 2 <= z.x + z.w && r.y + r.h / 2 >= z.y && r.y + r.h / 2 <= z.y + z.h);
    r.z = z ? z.n : C.zones[0].n; onDraw({ t: 'rect', ...r });
  });
  return api;
}
const COLORS = ['#2f6fde', '#11845b', '#b36b00', '#7a3fd1', '#0f8b9e', '#c2410c', '#4d7c0f', '#be185d', '#334155', '#0369a1'];
// 작업계획도에 누르기로 찍는 표시 [키, 이름, 색]
const MAP_PINS = [['signal', '신호수', '#b36b00'], ['guide', '유도원', '#0b6bcb'], ['director', '작업지휘자', '#11845b'], ['equip', '장비', '#334155']];
/* ── 층: '기초층'·'지하2층'·'B1'·'12층'·'3~5층'·'지붕층' 등을 숫자 범위로 ── */
const FLOOR_NAMES = { '기초층': -3, '기초': -3, '지하2층': -2, 'B2': -2, '지하1층': -1, 'B1': -1, '지붕층': 999, '지붕': 999, 'RF': 999 };
const floorNum = s => { s = String(s || '').trim().replace(/\s+/g, ''); if (s in FLOOR_NAMES) return FLOOR_NAMES[s]; const b = s.match(/^(?:B|지하)(\d+)층?$/i); if (b) return -+b[1]; const n = s.match(/^(\d+)(?:F|층)?$/i); return n ? +n[1] : null; };
function floorRanges(txt) {   // '3~5층, 지붕층' → [[3,5],[999,999]]
  return String(txt || '').replace(/\s*[~\-]\s*/g, '~').split(/[,·/\s]+/).filter(Boolean).map(t => { const [a, b] = t.split('~'); const x = floorNum(a), y = b != null && b !== '' ? floorNum(b) : x; return x == null || y == null ? null : [Math.min(x, y), Math.max(x, y)]; }).filter(Boolean);
}
const floorLabel = n => n === -3 ? '기초층' : n === -2 ? '지하2층' : n === -1 ? '지하1층' : n === 999 ? '지붕층' : n + '층';
// 동별 최고층(배치도 표기 기준)
const DONG_TOP = { '901동': 47, '902동': 48, '903동': 49, '904동': 48, '905동': 40, '906동': 47, '907동': 48, '908동': 48, '909동': 43 };
const floorList = dong => dong in DONG_TOP ? [-3, -2, -1, ...Array.from({ length: DONG_TOP[dong] }, (_, i) => i + 1), 999] : [-3, -2, -1, ...Array.from({ length: 49 }, (_, i) => i + 1), 999];
// 배치도(map.jpg 1500×1122) 위 동 이름표·호 이름표의 가운데 위치(px) — 당사 배치도에서 눌러 보기용
const DONG_UNITS_PX = {
  '906동': { d: [325, 38], ho: { 5: [190, 80], 4: [240, 128], 3: [290, 172], 2: [342, 218], 1: [415, 165] } },
  '907동': { d: [667, 68], ho: { 5: [553, 75], 4: [597, 122], 3: [643, 165], 2: [690, 212], 1: [729, 168] } },
  '908동': { d: [963, 120], ho: { 5: [858, 120], 4: [894, 165], 3: [938, 208], 2: [983, 252], 1: [1023, 212] } },
  '909동': { d: [1230, 90], ho: { 5: [1145, 178], 4: [1191, 240], 3: [1246, 200], 2: [1307, 150], 1: [1387, 145] } },
  '905동': { d: [310, 540], ho: { 5: [165, 550], 4: [215, 600], 3: [262, 643], 2: [312, 690], 1: [378, 633] } },
  '904동': { d: [1068, 611], ho: { 5: [1001, 706], 4: [1062, 753], 3: [1113, 706], 2: [1164, 661], 1: [1216, 613] } },
  '902동': { d: [726, 742], ho: { 5: [582, 744], 4: [632, 794], 3: [683, 840], 2: [730, 886], 1: [792, 842] } },
  '901동': { d: [252, 862], ho: { 5: [178, 960], 4: [240, 1014], 3: [292, 977], 2: [342, 934], 1: [392, 860] } },
  '903동': { d: [1001, 980], ho: { 3: [1077, 917], 2: [1073, 1032], 1: [1163, 1012] } }
};
const DONG_UNITS = Object.fromEntries(Object.entries(DONG_UNITS_PX).map(([k, v]) => [k, { d: [v.d[0] / 15, v.d[1] / 11.22], ho: Object.fromEntries(Object.entries(v.ho).map(([n, p]) => [n, [p[0] / 15, p[1] / 11.22]])) }]));   // → % 좌표
// 호수: '1호', '1~3호', '1,2호', '전체' → 번호 목록. 동별 호수(배치도 표기 기준)
const DONG_HO = { '901동': 5, '902동': 5, '903동': 3, '904동': 5, '905동': 5, '906동': 5, '907동': 5, '908동': 5, '909동': 5 };
function hoList(txt, dong) {
  const s = String(txt || '').replace(/\s*[~\-]\s*/g, '~'); if (!s.trim()) return [];
  if (/전체|전호/.test(s)) return Array.from({ length: DONG_HO[dong] || 5 }, (_, i) => i + 1);
  const out = new Set(); s.split(/[,·/\s]+/).forEach(t => { const m = t.match(/^(\d+)(?:호)?(?:~(\d+)(?:호)?)?$/); if (m) { const a = +m[1], b = m[2] ? +m[2] : a; for (let n = Math.min(a, b); n <= Math.max(a, b) && n <= 20; n++) out.add(n); } });
  return [...out];
}
// 층·호 칸이 비어 있으면 작업위치·작업 내용 글에서 읽음(예: '906동 1호 ~ 5호 슬라브', '12~15층 거푸집')
const itemFloor = it => isNA(it.floor) ? '' : String(it.floor || '').trim() || (String([it.loc, it.sub, it.content].join(' ')).match(/(?:기초층|지붕층|지하\s*\d\s*층|B\d)(?:\s*~\s*(?:\d+\s*층|지붕층))?|\d+\s*층?\s*~\s*\d+\s*층|\d+\s*층/g) || []).map(s => s.replace(/\s+/g, '')).join(',');
const itemHo = it => isNA(it.ho) ? '' : String(it.ho || '').trim() || (String([it.loc, it.sub, it.content].join(' ')).match(/\d+\s*호?\s*~\s*\d+\s*호(?!기)|\d+\s*호(?!기)/g) || []).map(s => s.replace(/\s+/g, '')).join(',');
// 배치도 구간: 직접 그린 구간이 있으면 그것, 없으면(토목 제외) 작업위치의 동 구역을 자동으로
const itemRegions = (it, workType, zones = C.zones) => (it.regions || []).length ? it.regions : workType === '토목' ? [] : zonesIn(it.loc, zones).filter(placed).map(z => ({ x: z.x, y: z.y, w: z.w, h: z.h, z: z.n, auto: true }));
// 작업 1건이 놓인 동들(그린 구간의 구역 + 작업위치 글)
const itemDongs = it => [...new Set([...(it.regions || []).map(g => g.z).filter(Boolean), ...zonesIn([it.loc, it.content].join(' ')).map(z => z.n)])];
function equipShapes(f, editable, onChange) {
  const m = f.map, del = editable ? (arr, i) => () => { arr.splice(i, 1); onChange && onChange(); } : () => null, out = [];
  out.push({ t: 'line', pts: m.route || [], c: '#7a3fd1' });
  (m.route || []).forEach((p, i) => out.push({ t: 'pin', ...p, c: '#7a3fd1', lb: i ? '경로 ' + (i + 1) : '경로 1 출발', del: editable ? del(m.route, i) : null }));
  (m.work || []).forEach((r, i) => out.push({ t: 'rect', ...r, c: '#d93025', lb: '작업위치', del: editable ? del(m.work, i) : null }));
  MAP_PINS.forEach(([k, l, c]) => (m[k] || []).forEach((p, i) => out.push({ t: 'pin', ...p, c, lb: k === 'equip' && f.machine ? f.machine : l, del: editable ? del(m[k], i) : null })));
  return out;
}

/* ── 원본 양식으로 내보내기 ─────────────────────── */
// 양식은 templates.js(엑셀·PPT를 글자로 바꿔 담은 스크립트)에서 먼저 읽음 — 회사 PC 보안 프로그램이
// 웹에서 .xlsx/.pptx 받기를 막아 'Failed to fetch'가 나는 경우가 있어서. 안 되면 원본 파일을 직접 받음
const jsLoading = {};
function loadJsOnce(file, ready) {
  if (ready()) return Promise.resolve(true);
  if (!jsLoading[file]) jsLoading[file] = new Promise(res => { const s = document.createElement('script'); s.src = file + '?v=' + (window.APP_V || Date.now()); s.onload = () => res(!!ready()); s.onerror = () => { delete jsLoading[file]; res(false); }; document.head.appendChild(s); });
  return jsLoading[file];
}
const loadTemplatesJs = () => loadJsOnce('templates.js', () => window.TEMPLATES);
// 배치도 그림: mapdata.js(글자로 담은 그림)를 쓰면 회사 보안 프로그램을 거쳐도 그림판(canvas)이 '다른 곳 그림'으로
// 막히지 않음(Tainted canvases 오류 방지). 없으면 map.jpg
async function mapImage(k = MapV.k) {
  const img = new Image(), ph = k !== 'base' ? await MapV.img(k) : null;
  if (ph && /^data:/.test(ph)) img.src = ph;   // 당사가 올린 전경사진
  else { await loadJsOnce('mapdata.js', () => window.MAP_DATA); img.src = window.MAP_DATA || 'map.jpg'; }
  await (img.decode ? img.decode().catch(() => new Promise(r => { img.onload = r; img.onerror = r; })) : new Promise(r => { img.onload = r; img.onerror = r; }));
  return img;
}
async function loadTemplate(name) {
  await loadTemplatesJs();
  if (window.TEMPLATES && window.TEMPLATES[name]) { const b = atob(window.TEMPLATES[name]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  let r;
  try { r = await fetch('templates/' + name); } catch (e) { throw new Error('양식 파일을 받지 못했습니다. 인터넷 연결이나 회사 보안 프로그램을 확인하세요(' + e.message + ')'); }
  if (!r.ok) throw new Error('양식 파일을 찾지 못했습니다(templates/' + name + ')'); return new Uint8Array(await r.arrayBuffer());
}
const XNS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const colNum = ref => ref.replace(/\d+/g, '').split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
function xlSet(doc, ref, val) {
  const rn = +ref.match(/\d+/)[0], sd = doc.getElementsByTagNameNS(XNS, 'sheetData')[0];
  let row = [...sd.children].find(r => +r.getAttribute('r') === rn);
  if (!row) { row = doc.createElementNS(XNS, 'row'); row.setAttribute('r', rn); sd.insertBefore(row, [...sd.children].find(r => +r.getAttribute('r') > rn) || null); }
  let c = [...row.children].find(x => x.getAttribute('r') === ref);
  if (!c) { c = doc.createElementNS(XNS, 'c'); c.setAttribute('r', ref); row.insertBefore(c, [...row.children].find(x => colNum(x.getAttribute('r')) > colNum(ref)) || null); }
  while (c.firstChild) c.removeChild(c.firstChild);
  c.removeAttribute('t');
  if (val === '' || val == null) return;
  if (typeof val === 'number') { const v = doc.createElementNS(XNS, 'v'); v.textContent = String(val); c.appendChild(v); return; }
  c.setAttribute('t', 'inlineStr');
  const is = doc.createElementNS(XNS, 'is'), t = doc.createElementNS(XNS, 't');
  t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); t.textContent = String(val); is.appendChild(t); c.appendChild(is);
}
const yn = v => v === 'YES' ? 'YES ■, NO □' : v === 'NO' ? 'YES □, NO ■' : 'YES □, NO □';
/* 명일 안전작업계획서 칸 위치 (원본양식 '명일 작업계획서 양식(REV.1).xlsx' 기준, 2026-11-28 재확인)
   B3 현장명 · H3 작업일 · D4 협력회사 · G4 공종 · J4 작성자(인) · 작업 8~18행(짝수, 2행 병합) B/C/D/G/J/K ·
   신규자 21·23행 · J25 총원 · 책임자 29~34행 B/C/D/F · C35 계 · 장비 38~42행 B~G · C43/D43 계 · C50 협력회사책임자(인)
   → 값 표 {셀: 값} 과 각 행에 들어간 작업 rows {행: 작업} 을 돌려줌(인쇄에서도 같은 표 사용) */
/* opt.grow(인쇄용, 현장 요청 2026-12-10): 상주 책임자 줄은 적은 사람 수만큼(1줄부터), 투입 장비 줄은 5줄을 넘으면 늘어남.
   이때 layout = 출력 줄마다 원본 양식의 몇 번째 줄을 본떠 그리는지(print.js xlsxPage 의 rowsOut). 내려받기(xlsx)는 양식 줄 수 그대로 */
const blockRows = (a, b, n) => n <= b - a + 1 ? Array.from({ length: n }, (_, i) => a + i) : [...Array.from({ length: b - a }, (_, i) => a + i), ...Array(n - (b - a + 1)).fill(b - 1), b];
function dailyCells(form, meta, opt = {}) {
  const v = {}, rows = {}, [y, mo, d] = meta.date.split('-');
  const nS = opt.grow ? Math.max(form.staff.length, 1) : 6, nE = opt.grow ? Math.max(form.equip.length, 5) : 5, dS = nS - 6, dE = nE - 5;
  const R = r => r <= 28 ? r : r <= 37 ? r + dS : r + dS + dE;   // 원본 줄 번호 → 출력 줄 번호(책임자·장비 칸 아래)
  const layout = [...Array.from({ length: 28 }, (_, i) => i + 1), ...blockRows(29, 34, nS), 35, 36, 37, ...blockRows(38, 42, nE), ...Array.from({ length: 18 }, (_, i) => 43 + i)];
  v.B3 = '현장명 : ' + C.siteName; v.H3 = `작업일 : ${y.slice(2)} 년 ${mo} 월 ${d} 일`;
  v.D4 = meta.company; v.G4 = form.workType; v.J4 = (form.writer || '') + '   (인)';
  // 결재라인 5칸(signRow 로 나눈 맨 아래 줄) — 작업(변경)계획서와 같은 순서. SIGN_REQ 전 계획서는 비운 이름에 예전 양식의 이름
  const sg = form.sign || {}, r50 = R(50), old = n => meta.date < SIGN_REQ ? n : '', sgn = (l, n) => `${l} : ${n || ''}\u00a0(인)`;
  v['B' + r50] = sgn('협력회사 소장', sg.chief || form.chief); v['D' + r50] = sg.construct ? sgn(`${sg.gong || '공종'} 담당자`, sg.construct) : `${sg.gong || '공종'} 담당자 : N/A`;
  v['F' + r50] = sgn(`${sg.gong || '공종'} 책임자`, sg.sigong || old(sg.gong ? gongChief(sg.gong) : '정주현')); v['G' + r50] = sgn('안전보건책임자', sg.safety || old('정헌재')); v['I' + r50] = sgn('현장소장', sg.site || old('이재호'));
  const fill = (rr, list) => {
    const extra = list.slice(rr.length);
    rr.forEach((r, i) => {
      const it = list[i] || {}; if (list[i]) rows[r] = list[i];
      let content = it.content || '';
      if (i === rr.length - 1 && extra.length) content += '\n' + extra.map(e => `· ${e.loc} ${e.sub}: ${e.content} (${e.workers}명)`).join('\n');
      v['B' + r] = [it.loc, naless(it.floor), naless(it.ho)].filter(Boolean).join(' ') || ''; v['C' + r] = it.sub || ''; v['D' + r] = content; v['G' + r] = it.measure || '';
      v['J' + r] = it.workers ? +it.workers + (i === rr.length - 1 ? extra.reduce((s, e) => s + (+e.workers || 0), 0) : 0) : ''; v['K' + r] = it.leader || '';
    });
    return extra.length;
  };
  const items = form.items.filter(i => i.content || i.sub);
  const over = fill([8, 10, 12, 14, 16, 18], items.filter(i => !i.isNew)) + fill([21, 23], items.filter(i => i.isNew));
  v.J25 = items.reduce((s, i) => s + (+i.workers || 0), 0);
  for (let i = 0; i < nS; i++) { const r = 29 + i, s = form.staff[i] || {}; v['B' + r] = s.role || ''; v['C' + r] = s.name || ''; v['D' + r] = s.phone || ''; v['F' + r] = s.duty ? 'ㆍ' + s.duty : ''; }
  v['C' + R(35)] = form.staff.filter(s => s.name).length;
  // 장비를 적은 줄에만 YES/NO 체크 칸(빈 줄은 체크 칸 없이 비움 — 현장 요청)
  for (let i = 0; i < nE; i++) { const r = 38 + dS + i, e = form.equip[i]; v['B' + r] = e ? e.name : ''; v['C' + r] = e ? +e.count || 0 : ''; v['D' + r] = e ? +e.newCount || 0 : ''; v['E' + r] = e ? yn(e.plan) : ''; v['F' + r] = e ? yn(e.docs) : ''; v['G' + r] = e ? yn(e.ndt) : ''; }
  v['C' + R(43)] = form.equip.reduce((s, e) => s + (+e.count || 0), 0); v['D' + R(43)] = form.equip.reduce((s, e) => s + (+e.newCount || 0), 0);
  return { v, rows, over, layout: opt.grow ? layout : null };
}
/* ── 양식 고정 글 바꾸기(현장 요청 2026-12-10) ──
   원본 양식 파일(templates/daily.xlsx)은 그대로 두고, 인쇄·엑셀 내려받기 때 고정 글(제목·비고·비상연락처 글상자 등)만 바꿔 넣음.
   ① 기본 바꿈(DAILY_SUBS) ② 그 위에 당사가 ‘양식 문구’ 탭에서 직접 고친 글: hirisk/formText/daily = [{ f: 원래 글, t: 바꿀 글 }]
   (hirisk 는 업체·당사 모두 읽고 당사만 쓰는 자리라 규칙을 새로 게시하지 않아도 됨) */
const DAILY_SUBS = [
  [/명일 안전작업 계획서\(협력회사\)/, '명일 안전작업계획서'],
  [/장비보험\(대인:무한,\s*대물:5천이상\)\s*사본/, '장비보험(대인:무한, 대물:2억이상) 사본'],
  [/\r?\n[ \t]*6\.\s*운전원 개인상해보험[^\n]*/, ''],
  [/7\.(\s*)비파괴/, '6.$1비파괴'],
  [/HDC\s*본사/, '현대산업개발 본사'],
  [/고용노동부\s*중부지청/, '중부지방고용노동청'],
];
const FormText = {
  over: {}, loaded: false, meta: null,
  base(s) { return DAILY_SUBS.reduce((a, [re, to]) => a.replace(re, to), String(s == null ? '' : s)); },
  get(s, map) { const m = map || this.over, k = String(s == null ? '' : s).trim(); return Object.prototype.hasOwnProperty.call(m, k) ? m[k] : this.base(s); },
  set(v) { this.over = Object.fromEntries(((v && v.daily) || []).filter(x => x && x.f != null).map(x => [String(x.f).trim(), x.t == null ? '' : String(x.t)])); this.meta = v ? { at: v.at, by: v.by } : null; this.loaded = true; },
  async ready() { if (this.loaded) return; try { this.set(await DB.get('hirisk/formText')); } catch (e) { this.loaded = true; } },
  watch(cb) { return DB.watch('hirisk/formText', v => { this.set(v); if (cb) cb(); }); }
};
/* 양식 시트의 고정 글 목록(값을 채우는 칸·YES/NO 칸 제외) + 글상자 문단 — ‘양식 문구’ 탭이 씀 */
/* 명일 양식 맨 아래 결재 줄(50줄)을 4칸 → 5칸으로 나눔. 원본 양식 파일은 그대로 두고 인쇄·내려받기 때만 바꿈 */
async function signRow(zip, path) {
  let s = await zip.file(path).async('string'), st = await zip.file('xl/styles.xml').async('string');
  const m = st.match(/<cellXfs count="(\d+)">/), row = s.match(/<row r="50"[^>]*>[\s\S]*?<\/row>/);
  if (!m || !row || !s.includes('<mergeCell ref="H50:I50"/>') || !s.includes('<mergeCell ref="J50:K50"/>')) throw new Error('양식 파일의 결재라인 칸을 찾지 못했습니다');
  // 글꼴: 양식의 결재라인 글꼴(15번)을 8pt 로 줄여 ‘토목 책임자 : 이름 (인)’이 한 줄에 들어가게
  const fm = st.match(/<fonts count="(\d+)"([^>]*)>([\s\S]*?)<\/fonts>/), f15 = fm && (fm[3].match(/<font>[\s\S]*?<\/font>|<font\/>/g) || [])[15];
  if (!f15) throw new Error('양식 파일의 결재라인 글꼴을 찾지 못했습니다');
  st = st.replace(fm[0], () => `<fonts count="${+fm[1] + 1}"${fm[2]}>${fm[3]}${f15.replace(/<sz val="[^"]*"\/>/, '<sz val="8"/>')}</fonts>`);
  const n = +m[1], xf = b => `<xf numFmtId="0" fontId="${fm[1]}" fillId="0" borderId="${b}" xfId="14" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`;
  st = st.replace(m[0], `<cellXfs count="${n + 3}">`).replace('</cellXfs>', xf(94) + xf(95) + xf(96) + '</cellXfs>');   // 94 왼쪽 굵은 선 · 95 가운데 · 96 오른쪽 굵은 선
  s = s.replace(row[0], row[0].match(/^<row[^>]*>/)[0] + [...'BCDEFGHIJK'].map(c => `<c r="${c}50" s="${c === 'B' ? n : c === 'K' ? n + 2 : n + 1}"/>`).join('') + '</row>')
    .replace('<mergeCell ref="H50:I50"/>', '<mergeCell ref="B50:C50"/><mergeCell ref="D50:E50"/>').replace('<mergeCell ref="J50:K50"/>', '<mergeCell ref="G50:H50"/><mergeCell ref="I50:K50"/>')
    .replace(/<mergeCells count="(\d+)"/, (_, k) => `<mergeCells count="${+k + 2}"`);
  zip.file(path, s); zip.file('xl/styles.xml', st);
}
async function dailyTexts(zip, path) {
  const P = new DOMParser(), fill = dailyCells(normDaily({}), { date: '2026-01-01', company: '' }).v;
  const sst = zip.file('xl/sharedStrings.xml') ? P.parseFromString(await zip.file('xl/sharedStrings.xml').async('string'), 'application/xml') : null;
  const strs = sst ? [...sst.getElementsByTagNameNS(XNS, 'si')].map(si => [...si.getElementsByTagNameNS(XNS, 't')].filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const ws = P.parseFromString(await zip.file(path).async('string'), 'application/xml'), out = [];
  [...ws.getElementsByTagNameNS(XNS, 'c')].forEach(c => {
    const ref = c.getAttribute('r'), v = c.getElementsByTagNameNS(XNS, 'v')[0]; if (fill[ref] !== undefined || /^[B-K]50$/.test(ref) || c.getAttribute('t') !== 's' || !v) return;
    const t = strs[+v.textContent] || ''; if (t.trim() && !/^YES\s*□/.test(t)) out.push({ where: ref + ' 칸', f: t.trim() });
  });
  for (const dp of await drawingsOf(zip, path)) {
    const dx = P.parseFromString(await zip.file(dp).async('string'), 'application/xml');
    [...dx.getElementsByTagNameNS(ANS, 'p')].forEach(p => { const t = [...p.getElementsByTagNameNS(ANS, 't')].map(x => x.textContent).join(''); if (t.trim()) out.push({ where: '글상자', f: t.trim() }); });
  }
  const seen = new Set(); return out.filter(x => !seen.has(x.f) && seen.add(x.f));
}
async function drawingsOf(zip, path) {
  const i = path.lastIndexOf('/'), rp = path.slice(0, i) + '/_rels/' + path.slice(i + 1) + '.rels'; if (!zip.file(rp)) return [];
  const x = await zip.file(rp).async('string');
  return [...x.matchAll(/Target="([^"]*drawings\/[^"]+\.xml)"/g)].map(m => 'xl/drawings/' + m[1].split('/').pop()).filter(p => zip.file(p));
}
/* 엑셀 내려받기: 공유 글 목록·글상자의 고정 글을 FormText 로 바꿔 씀 */
async function xlFormText(zip, path) {
  const P = new DOMParser(), S = new XMLSerializer();
  if (zip.file('xl/sharedStrings.xml')) {
    const sst = P.parseFromString(await zip.file('xl/sharedStrings.xml').async('string'), 'application/xml');
    [...sst.getElementsByTagNameNS(XNS, 'si')].forEach(si => {
      const t = [...si.getElementsByTagNameNS(XNS, 't')].filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''), n = FormText.get(t);
      if (!t.trim() || n === t || n === t.trim()) return;
      while (si.firstChild) si.removeChild(si.firstChild);
      const e = sst.createElementNS(XNS, 't'); e.setAttribute('xml:space', 'preserve'); e.textContent = n; si.appendChild(e);
    });
    zip.file('xl/sharedStrings.xml', S.serializeToString(sst));
  }
  for (const dp of await drawingsOf(zip, path)) {
    const dx = P.parseFromString(await zip.file(dp).async('string'), 'application/xml');
    [...dx.getElementsByTagNameNS(ANS, 'p')].forEach(p => { const ts = [...p.getElementsByTagNameNS(ANS, 't')], t = ts.map(x => x.textContent).join(''), n = FormText.get(t); if (!t.trim() || n === t || n === t.trim()) return; ts.forEach((x, i) => { x.textContent = i ? '' : n; }); });
    zip.file(dp, S.serializeToString(dx));
  }
}
/* 양식 파일 안에서 협력사 작성용 시트 찾기: 이름에 '명일'·'협력사'가 들어간 시트 중 빈 양식(예시 값이 없는 것)을 우선 */
async function dailySheet(zip) {
  const P = new DOMParser();
  const wb = P.parseFromString(await zip.file('xl/workbook.xml').async('string'), 'application/xml');
  const sheets = [...wb.getElementsByTagNameNS(XNS, 'sheet')];
  const rels = P.parseFromString(await zip.file('xl/_rels/workbook.xml.rels').async('string'), 'application/xml');
  const pathOf = s => { const rid = s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'); return 'xl/' + [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid).getAttribute('Target').replace(/^\/?xl\//, ''); };
  const cands = sheets.map((s, i) => ({ s, i, path: pathOf(s) })).filter(x => /명일/.test(x.s.getAttribute('name')) && /협력사/.test(x.s.getAttribute('name')));
  if (!cands.length) throw new Error('양식 파일에서 명일 안전작업계획서(협력사작성용) 시트를 찾지 못했습니다');
  for (const c of cands) { const x = await zip.file(c.path).async('string'); c.blank = !/<c r="D4"[^>]*>(<f>[^<]*<\/f>)?<v>/.test(x); }
  const pick = cands.find(c => c.blank) || cands[0];
  return { wb, sheets, idx: pick.i, path: pick.path, others: cands.filter(c => c !== pick) };
}
async function exportDaily(form, meta) {
  if (!window.JSZip) throw new Error('내보내기 도구를 불러오지 못했습니다(인터넷 연결 확인)');
  const zip = await JSZip.loadAsync(await loadTemplate('daily.xlsx'));
  const P = new DOMParser(), S = new XMLSerializer();
  const { wb, idx, path, others } = await dailySheet(zip); await signRow(zip, path);
  await FormText.ready(); await xlFormText(zip, path);   // 제목·비고·비상연락처 등 고정 글(당사 ‘양식 문구’)
  const doc = P.parseFromString(await zip.file(path).async('string'), 'application/xml');
  const { v, over } = dailyCells(form, meta);
  Object.entries(v).forEach(([ref, val]) => xlSet(doc, ref, val));
  zip.file(path, S.serializeToString(doc));
  // 계산 체인 제거(값을 직접 넣었으므로) · 이 시트를 열리게 · 예시가 들어 있는 다른 시트는 숨김
  if (zip.file('xl/calcChain.xml')) {
    zip.remove('xl/calcChain.xml');
    const ct = await zip.file('[Content_Types].xml').async('string'); zip.file('[Content_Types].xml', ct.replace(/<Override[^>]*calcChain[^>]*\/>/, ''));
    zip.file('xl/_rels/workbook.xml.rels', (await zip.file('xl/_rels/workbook.xml.rels').async('string')).replace(/<Relationship[^>]*calcChain[^>]*\/>/, ''));
  }
  others.forEach(o => o.s.setAttribute('state', 'hidden'));
  const bv = wb.getElementsByTagNameNS(XNS, 'workbookView')[0]; if (bv) { bv.setAttribute('activeTab', idx); bv.removeAttribute('firstSheet'); }
  zip.file('xl/workbook.xml', S.serializeToString(wb));
  for (const f of Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n))) {
    let s = await zip.file(f).async('string'); s = s.replace(/ tabSelected="1"/g, ''); if (f === path) s = s.replace(/<sheetView /, '<sheetView tabSelected="1" '); zip.file(f, s);
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  U.download(blob, `명일안전작업계획서_${meta.company}_${meta.date}.xlsx`);
  return over;
}
const ANS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
function pSet(doc, tc, text) {
  const body = tc.getElementsByTagNameNS(ANS, 'txBody')[0], ps = [...body.getElementsByTagNameNS(ANS, 'p')], p0 = ps[0];
  const r0 = p0 && p0.getElementsByTagNameNS(ANS, 'r')[0];
  const rPr = r0 ? r0.getElementsByTagNameNS(ANS, 'rPr')[0] : p0 && p0.getElementsByTagNameNS(ANS, 'endParaRPr')[0];
  const pPr = p0 && p0.getElementsByTagNameNS(ANS, 'pPr')[0];
  ps.forEach(p => body.removeChild(p));
  String(text == null ? '' : text).split('\n').forEach(line => {
    const p = doc.createElementNS(ANS, 'a:p'); if (pPr) p.appendChild(pPr.cloneNode(true));
    const r = doc.createElementNS(ANS, 'a:r');
    if (rPr) { const rp = doc.createElementNS(ANS, 'a:rPr'); [...rPr.attributes].forEach(a => rp.setAttribute(a.name, a.value)); [...rPr.childNodes].forEach(n => rp.appendChild(n.cloneNode(true))); r.appendChild(rp); }
    const t = doc.createElementNS(ANS, 'a:t'); t.textContent = line; r.appendChild(t); p.appendChild(r); body.appendChild(p);
  });
}
// 작업계획도 그림. aspect(가로/세로)를 주면 표시한 곳 둘레를 그 비율로 잘라 크게 보여 줌.
//  fill=false: 표시가 모두 들어가게(모자라면 흰 여백) / fill=true: 칸을 꽉 채움(작업위치·장비·이동경로 가운데 기준).
//  fill 일 때 그림 밖으로 나간 신호수·유도원 등은 가장자리로 끌어와 화살표(↑↓←→)로 방향을 알려 줌
//  dots=true: 이름표 없이 색깔 점만(옆에 색깔별 인원을 적는 인쇄용)
async function planCanvas(f, w = 1100, aspect = null, fill = false, dots = false) {
  const img = await mapImage(MapV.kOf(f.mapK, f.from)), IW = img.naturalWidth, IH = img.naturalHeight, m = f.map;
  let crop = { x: 0, y: 0, w: 100, h: 100 };   // 잘라 낼 영역(배치도 % 좌표)
  const pinPts = MAP_PINS.flatMap(([k]) => m[k] || []);
  const pts = [].concat((m.work || []).flatMap(r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }]), m.route || [], pinPts);
  if (aspect && pts.length) {
    const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    // 여백: 이름표(작업위치·장비 이름 등)가 잘리지 않게 위쪽은 더 넉넉히
    const padX = Math.max((x1 - x0) * 0.12, 7), padY = Math.max((y1 - y0) * 0.12, 7);
    x0 -= padX; x1 += padX; y0 -= padY * 1.4; y1 += padY;
    const pw0 = Math.min(IW, Math.max(x1 - x0, 30) / 100 * IW), ph0 = Math.min(IH, (y1 - y0) / 100 * IH);   // 꼭 보여야 하는 크기(px)
    let pw, ph, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (fill) {
      // 칸 비율 그대로(빈 곳 없이). 필요한 폭·높이 중 큰 쪽에 맞추되 배치도 크기를 넘지 않게
      pw = Math.min(IW, Math.max(pw0, ph0 * aspect)); ph = pw / aspect; if (ph > IH) { ph = IH; pw = ph * aspect; }
      // 다 못 담으면 작업위치 가운데·장비·이동경로를 기준으로
      if (ph < ph0 * 0.98 || pw < pw0 * 0.98) {
        const core = [].concat((m.work || []).map(r => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })), m.equip || [], m.route || []);
        if (core.length) { cx = core.reduce((s, p) => s + p.x, 0) / core.length; cy = core.reduce((s, p) => s + p.y, 0) / core.length; }
      }
    } else {
      pw = Math.max(pw0, ph0 * aspect); ph = pw / aspect;
      if (pw > IW) { pw = IW; ph = Math.min(IH, Math.max(ph0, IW / aspect)); }
      if (ph > IH) ph = IH;
    }
    const cw = pw / IW * 100, ch = ph / IH * 100;
    crop = { x: Math.min(Math.max(cx - cw / 2, 0), 100 - cw), y: Math.min(Math.max(cy - ch / 2, 0), 100 - ch), w: cw, h: ch };
  }
  const sx = crop.x / 100 * IW, sy = crop.y / 100 * IH, sw = crop.w / 100 * IW, sh = crop.h / 100 * IH;
  const h = Math.round(w * sh / sw), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), X = v => (v - crop.x) / crop.w * w, Y = v => (v - crop.y) / crop.h * h, WX = v => v / crop.w * w, WY = v => v / crop.h * h;
  const fs = Math.round(Math.max(30, w / 28));                               // 글자 크기(그림 폭 기준)
  g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h); g.lineWidth = Math.max(5, fs / 6); g.font = `bold ${fs}px sans-serif`; g.textBaseline = 'middle';
  // 그림 밖 표시는 가장자리 안쪽으로 끌어오고 방향 화살표를 붙임
  // 화살표는 표시가 실제로 그림 밖에 있을 때만. 안에 있어도 이름표가 잘리지 않게 위치만 안쪽으로 조금 옮김
  const edge = (x, y, mx, my) => { const a = x < 0 ? '←' : x > w ? '→' : y < 0 ? '↑' : y > h ? '↓' : ''; return { x: Math.min(Math.max(x, mx), w - mx), y: Math.min(Math.max(y, my), h - my), a }; };
  // 작업위치(사각형은 그림 밖으로 나가면 잘린 채로 그림)
  g.lineWidth = Math.max(5, fs / 6);
  (m.work || []).forEach(r => { g.strokeStyle = '#d93025'; g.fillStyle = 'rgba(217,48,37,.12)'; g.fillRect(X(r.x), Y(r.y), WX(r.w), WY(r.h)); g.strokeRect(X(r.x), Y(r.y), WX(r.w), WY(r.h)); if (dots) return;
    const t = '작업위치', tw = g.measureText(t).width + 20, lx = Math.min(Math.max(X(r.x), 0), w - tw), ly = Math.max(Y(r.y), fs * 1.35); g.fillStyle = '#d93025'; g.fillRect(lx, ly - fs * 1.35, tw, fs * 1.35); g.fillStyle = '#fff'; g.fillText(t, lx + 10, ly - fs * 0.67); });
  // 이동경로: 점선 + 방향 화살표 + 순번(①부터, 첫 점에 '출발')
  const rt = m.route || [];
  if (rt.length > 1) {
    g.strokeStyle = '#7a3fd1'; g.lineWidth = Math.max(5, fs / 6); g.setLineDash([fs * 0.8, fs * 0.45]); g.beginPath(); rt.forEach((p, i) => i ? g.lineTo(X(p.x), Y(p.y)) : g.moveTo(X(p.x), Y(p.y))); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#7a3fd1';
    for (let i = 1; i < rt.length; i++) { const ax = X(rt[i - 1].x), ay = Y(rt[i - 1].y), bx = X(rt[i].x), by = Y(rt[i].y), a = Math.atan2(by - ay, bx - ax), mx = (ax + bx) / 2, my = (ay + by) / 2, s = fs * 0.55;
      g.beginPath(); g.moveTo(mx + Math.cos(a) * s, my + Math.sin(a) * s); g.lineTo(mx + Math.cos(a + 2.5) * s, my + Math.sin(a + 2.5) * s); g.lineTo(mx + Math.cos(a - 2.5) * s, my + Math.sin(a - 2.5) * s); g.closePath(); g.fill(); }
  }
  // 신호수·유도원·작업지휘자·장비: 찍은 자리는 점으로, 이름표는 다른 표시와 겹치지 않는 가까운 곳에(멀어지면 선으로 이음)
  const PINS = MAP_PINS.flatMap(([k, l0, c]) => (m[k] || []).map(p => { const l = k === 'equip' && f.machine ? f.machine : l0, x = X(p.x), y = Y(p.y), q = edge(x, y, fs * 0.5, fs * 0.5); return { l: l + (q.a ? ' ' + q.a : ''), c, x: q.x, y: q.y }; }));
  const busy = PINS.map(p => [p.x - fs * 0.4, p.y - fs * 0.4, fs * 0.8, fs * 0.8]).concat(rt.map((p, i) => [X(p.x) - fs * (i ? 0.7 : 1.3), Y(p.y) - fs * 0.7, fs * (i ? 1.4 : 2.6), fs * (i ? 1.4 : 2.7)]), (m.work || []).map(r => [Math.max(X(r.x), 0), Math.max(Y(r.y), fs * 1.35) - fs * 1.35, g.measureText('작업위치').width + 20, fs * 1.35]));
  const hit = (a, b) => Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  if (dots) PINS.forEach(p => { g.fillStyle = p.c; g.strokeStyle = '#fff'; g.lineWidth = fs / 8; g.beginPath(); g.arc(p.x, p.y, fs * 0.55, 0, Math.PI * 2); g.fill(); g.stroke(); });
  else {
  PINS.forEach(p => {
    const tw = g.measureText(p.l).width + fs, th = fs * 1.5; let best = null;
    for (let d = 0; d < 5 && !(best && best.s === 0); d++) for (const [ux, uy] of [[0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]]) {
      const cx = p.x + ux * (tw / 2 + fs * (0.5 + d * 0.8)), cy = p.y + uy * (th / 2 + fs * (0.5 + d * 0.9));
      const bx = [Math.min(Math.max(cx - tw / 2, 4), w - tw - 4), Math.min(Math.max(cy - th / 2, 4), h - th - 4), tw, th];
      const s = busy.reduce((n, o) => n + hit(bx, o), 0); if (!best || s < best.s - 1) best = { s, bx, d };
      if (s === 0) break;
    }
    p.bx = best.bx; busy.push(best.bx);
  });
  PINS.forEach(p => { g.strokeStyle = p.c; g.lineWidth = Math.max(4, fs / 9); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.bx[0] + p.bx[2] / 2, p.bx[1] + p.bx[3] / 2); g.stroke(); });
  PINS.forEach(p => {
    g.fillStyle = p.c; g.strokeStyle = '#fff'; g.lineWidth = Math.max(3, fs / 12); g.beginPath(); g.arc(p.x, p.y, fs * 0.34, 0, Math.PI * 2); g.fill(); g.stroke();
    const [x, y, tw, th] = p.bx; g.beginPath(); g.roundRect ? g.roundRect(x, y, tw, th, th / 2) : g.rect(x, y, tw, th); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.fillText(p.l, x + fs / 2, y + th / 2 + 1);
  });
  }
  // 이동경로 순번은 맨 위에(이름표에 가리지 않게)
  rt.forEach((p, i) => { const r = fs * 0.62, q = edge(X(p.x), Y(p.y), r + 2, r + 2); g.fillStyle = '#7a3fd1'; g.beginPath(); g.arc(q.x, q.y, r, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(String(i + 1), q.x, q.y + 1); g.textAlign = 'left';
    if (i === 0 && !dots) { const t = '출발' + (q.a ? ' ' + q.a : ''), tw = g.measureText(t).width + 16, tx = Math.min(Math.max(q.x - tw / 2, 0), w - tw), ty = q.y + r + fs * 0.75 > h - fs * 0.6 ? q.y - r - fs * 0.75 : q.y + r + fs * 0.75; g.fillStyle = '#7a3fd1'; g.fillRect(tx, ty - fs * 0.6, tw, fs * 1.2); g.fillStyle = '#fff'; g.fillText(t, tx + 8, ty); } });
  return cv;
}
const cvBlob = cv => new Promise((r, j) => { try { cv.toBlob(r, 'image/png'); } catch (e) { j(e); } });
async function planPng(...a) { return cvBlob(await planCanvas(...a)); }
/* 인쇄용 작업계획도(현장 요청): 배치도 전체를 칸 높이에 꽉 차게 왼쪽에 놓고, 남는 오른쪽에 색깔별로 누구인지 적음. aspect = 칸의 가로/세로 */
async function planSheet(f, aspect, H = 1200) {
  const mp = await planCanvas(f, 1900, null, false, true), W = Math.round(H * aspect), mw = Math.round(H * mp.width / mp.height), side = W - mw;
  if (!(side > H * 0.35)) return planPng(f, 1900);   // 옆자리가 좁으면 이름표를 붙인 배치도만
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), m = f.map, has = k => (m[k] || []).length > 0, F = (n, b) => `${b ? 'bold ' : ''}${n}px "Malgun Gothic", sans-serif`;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(mp, 0, 0, mw, H);
  // [구분, 색, 이름, 덧붙임]. 이름을 안 적었으면 표시한 수(2명·3대)를 적음. 양식의 성명 칸은 '신호수(유도자)' 하나라 유도원만 찍었으면 그 이름을 유도원에 적음
  const who = (k, name, u = '명') => { const n = m[k].length, t = String(name || '').trim(); return t ? [t, n > 1 && !/[,·\/]/.test(t) ? n + u : ''] : [n + u, '']; };
  const rows = [
    has('work') && ['작업위치', '#d93025', f.place, ''],
    has('director') && ['작업지휘자', '#11845b', ...who('director', f.director)],
    has('signal') && ['신호수', '#b36b00', ...who('signal', f.signal)],
    has('guide') && ['유도원', '#0b6bcb', ...who('guide', has('signal') ? '' : f.signal)],
    has('equip') && (([a, b]) => ['장비', '#334155', a, [b, f.operator ? '운전원 ' + f.operator : ''].filter(Boolean).join(' · ')])(who('equip', f.machine, '대')),
    (m.route || []).length > 1 && ['이동경로', '#7a3fd1', '번호 순서대로 이동', ''],
  ].filter(Boolean);
  const pad = 30, x0 = mw + pad, cw = side - pad * 2, rh = Math.min(H / Math.max(rows.length, 1), 260), top = (H - rh * rows.length) / 2;
  const roleF = Math.min(70, Math.floor(cw / 11)), sym = roleF * 1.7, tx = x0 + sym + roleF * 5.5, tw = x0 + cw - tx;
  g.textBaseline = 'middle';
  // 글이 칸보다 길면 두 줄까지 나누고, 그래도 길면 글자를 줄임
  const fit = (t, max, min, b, lines) => { for (let n = max; ; n -= 2) { g.font = F(n, b); const out = ['']; for (const ch of t) { if (g.measureText(out[out.length - 1] + ch).width > tw) out.push(''); out[out.length - 1] += ch; } if (out.length <= lines || n <= min) return { n, out: out.slice(0, lines).map(s => s.trim()) }; } };
  rows.forEach(([k, c, name, sub], i) => {
    const y = top + rh * i, cy = y + rh / 2, sx = x0 + sym * 0.4, R = roleF * 0.5;
    if (i) { g.strokeStyle = '#c9ced6'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + cw, y); g.stroke(); }
    // 배치도에 그린 것과 같은 모양: 작업위치 = 빨간 네모, 이동경로 = 번호 동그라미, 나머지 = 색깔 점
    g.fillStyle = g.strokeStyle = c;
    if (k === '작업위치') { g.lineWidth = 9; g.strokeRect(sx - R, cy - R, R * 2, R * 2); }
    else { g.beginPath(); g.arc(sx, cy, R, 0, Math.PI * 2); g.fill(); if (k === '이동경로') { g.fillStyle = '#fff'; g.font = F(roleF * 0.7, true); g.textAlign = 'center'; g.fillText('1', sx, cy + 2); g.textAlign = 'left'; } }
    g.fillStyle = c; g.font = F(roleF, true); g.fillText(k, x0 + sym, cy + 2);
    const a = fit(String(name || '').trim(), sub && rh < 230 ? 60 : 76, 30, true, 2), b = sub ? fit(sub, 48, 28, false, 1) : { n: 0, out: [] };
    const hh = a.out.length * a.n * 1.2 + b.out.length * b.n * 1.3; let yy = cy - hh / 2;
    g.fillStyle = '#111'; g.font = F(a.n, true); a.out.forEach(t => { g.fillText(t, tx, yy + a.n * 0.6); yy += a.n * 1.2; });
    g.fillStyle = '#333'; g.font = F(b.n || 20); b.out.forEach(t => { g.fillText(t, tx, yy + b.n * 0.65); yy += b.n * 1.3; });
  });
  return cvBlob(cv);
}
/* 작업(변경)계획서 칸 위치 (표의 행,열 — 원본양식 REV.3 기준). 값이 함수면 '작업 구분' 줄처럼 문단 단위로 바꿈 */
function equipCells(form, meta) {
  const v = {}, dot = s => s ? s.replace(/-/g, '.') : '';
  v['0,0'] = t => /[■□]/.test(t) ? EQ_KINDS.map(k => (form.kinds.includes(k) ? '■ ' : '□ ') + k).join('     ') : null;
  v['1,1'] = C.siteName; v['1,9'] = dot(form.writeDate);
  v['4,2'] = form.machine; v['5,2'] = form.regNo; v['6,2'] = meta.company; v['7,2'] = `${dot(form.from)} – ${dot(form.to)}`; v['8,2'] = form.place;
  v['9,2'] = form.director + '  (인)'; v['10,2'] = form.signal + '  (인)'; v['11,2'] = form.operator + '  (인)'; v['12,4'] = form.licenseType; v['13,4'] = form.licenseNo;
  [[5, 'terrain'], [7, 'shape'], [8, 'crack'], [9, 'buried'], [10, 'water']].forEach(([r, k]) => { v[r + ',11'] = form.survey[k] || ''; });
  [12, 13].forEach((r, i) => { const l = form.lifts[i] || {}; v[r + ',6'] = l.kind || ''; v[r + ',9'] = l.max || ''; v[r + ',11'] = `${l.ok === 'OK' ? '■' : '□'} OK,   ${l.ok === 'NO' ? '■' : '□'} NO`; });
  v['17,0'] = form.method;
  form.checks.forEach((x, i) => { v[(17 + i) + ',10'] = (x === '양호' ? '■' : '□') + ' 양호'; v[(17 + i) + ',12'] = (x === '불량' ? '■' : '□') + ' 불량'; });
  const sg = form.sign || {};   // 결재라인(작성 화면에서 입력)
  v['25,0'] = `협력회사 소장 :  ${sg.chief || meta.chief || ''}  (인)`; v['25,3'] = `${sg.gong || '공종'} 담당자 :  ${sg.construct ? sg.construct + '  (인)' : 'N/A'}`; v['25,5'] = `${sg.gong || '공종'} 책임자 :  ${sg.part || (sg.gong && (form.from || '') < SIGN_REQ ? gongChief(sg.gong) : '')}  (인)`; v['25,7'] = `안전보건책임자 :  ${sg.safety || ''}  (인)`; v['25,10'] = `현장소장 :  ${sg.site || ''}  (인)`;
  return v;
}
async function exportEquip(form, meta) {
  if (!window.JSZip) throw new Error('내보내기 도구를 불러오지 못했습니다(인터넷 연결 확인)');
  const zip = await JSZip.loadAsync(await loadTemplate('equip.pptx'));
  const P = new DOMParser(), S = new XMLSerializer();
  const doc = P.parseFromString(await zip.file('ppt/slides/slide1.xml').async('string'), 'application/xml');
  const rows = [...doc.getElementsByTagNameNS(ANS, 'tbl')[0].getElementsByTagNameNS(ANS, 'tr')];
  const cell = (r, c) => [...rows[r].children].filter(n => n.localName === 'tc')[c];
  Object.entries(equipCells(form, meta)).forEach(([k, val]) => {
    const [r, c] = k.split(',').map(Number), tc = cell(r, c);
    if (typeof val !== 'function') { pSet(doc, tc, val); return; }
    [...tc.getElementsByTagNameNS(ANS, 'p')].forEach(p => { const nt = val(p.textContent); if (nt == null) return; const rs = [...p.getElementsByTagNameNS(ANS, 'r')]; if (!rs.length) return; rs.slice(1).forEach(r => p.removeChild(r)); rs[0].getElementsByTagNameNS(ANS, 't')[0].textContent = nt; });
  });
  // 양식 파일의 예시 서명 그림(작업계획도 image6 이외의 그림)은 지움 — 서명은 내려받은 뒤 직접
  try {
    const rx = await zip.file('ppt/slides/_rels/slide1.xml.rels').async('string');
    const keep = new Set([...rx.matchAll(/Id="([^"]+)"[^>]*Target="[^"]*image6\.png"|Target="[^"]*image6\.png"[^>]*Id="([^"]+)"/g)].map(m => m[1] || m[2]));
    [...doc.getElementsByTagNameNS('*', 'pic')].forEach(p => { const b = p.getElementsByTagNameNS(ANS, 'blip')[0], id = b && b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed'); if (id && !keep.has(id)) p.parentNode.removeChild(p); });
  } catch (e) { console.warn('예시 서명 그림 제거 실패', e); }
  zip.file('ppt/slides/slide1.xml', S.serializeToString(doc));
  // 작업계획도 그림 교체 (원본 위치도 자리: image6.png)
  // 양식의 그림 틀(97×73mm) 비율로 작업 구간 둘레를 크게
  try { const png = await planPng(form, 1600); if (png) zip.file('ppt/media/image6.png', png); } catch (e) { console.warn('작업계획도 그림 실패', e); }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 }, mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
  U.download(blob, `작업(변경)계획서_${meta.company}_${form.machine}_${form.from}.pptx`);
}

/* ── S.O.S(현장 고위험 작업 등록 플랫폼)로 옮기기 ─────────────────
   SOS는 고치지 않음. 당사가 승인한 작업을 SOS ‘작업등록’ 화면 입력칸 값(task)으로 바꿔 두면,
   SOS 화면에서 ‘SOS 입력 도우미’(sosfill.js)가 그 값으로 입력칸을 채우고, 사람이 확인 후 SOS의 [작업 등록하기]를 누름.
   작업 1건 = SOS 작업 1건. 배치도 구간은 SOS 배치도(2000×1140, 같은 도면)에 맞게 좌표를 바꿈(동 이름표 9곳으로 맞춘 값, 오차 2px 이내) */
const SOS = {
  url: 'https://hdciparksos.github.io/cityoceil9/', origin: 'https://hdciparksos.github.io',
  RISK: ['타워크레인 설치/인상/해체', '호이스트 설치/인상/해체', '갱폼 설치/인상/해체', '시스템비계 및 동바리 설치/해체', '옥탑 구조물 작업', '로프,곤돌라 작업', '제연덕트 설치 작업', '밀폐공간 작업', '해당 없음'],
  BLD: ['901동', '902동', '903동', '904동', '905동', '906동', '907동', '908동', '909동'],
  WORKTYPES: ['골조', '토목', '철근', '거푸집', '비계', '양중', '마감', '설비', '전기'],
  r2: v => Math.round(v * 100) / 100,
  //  from: 이 구간을 그린 배치도 종류. S.O.S는 그 날짜에 적용되는 전경사진(없으면 기본 도면)을 쓴다고 봄 → 그쪽으로 옮김. 못 옮기면 null
  region(g, from = MapV.k, d = MapV.date) {
    const sk = MapV.keyFor(d) || 'base';
    if (from !== sk) { g = convShape(g, from, sk); if (!g) return null; }
    if (sk !== 'base') {   // 전경사진: S.O.S도 같은 사진을 1000:572 틀에 꽉 차게(가운데 기준 잘림) 보여 줌 → 잘린 만큼 옮김
      const Fa = 1000 / 572, A = MapV.aspectK(sk); let { x, y, w, h } = g;
      if (A < Fa) { const v = A / Fa, o = (1 - v) / 2 * 100; y = (y - o) / v; h = h / v; } else { const u = Fa / A, o = (1 - u) / 2 * 100; x = (x - o) / u; w = w / u; }
      return { x: SOS.r2(x), y: SOS.r2(y), w: SOS.r2(w), h: SOS.r2(h) };
    }
    const X = 15 * 1.01207 / 20, Y = 11.22 * 1.0098 / 11.4; return { x: SOS.r2(g.x * X - 0.0275), y: SOS.r2(g.y * Y + 0.0613), w: SOS.r2(g.w * X), h: SOS.r2(g.h * Y) }; },
  floors(it) {   // '3~5층, 지붕층' → ['3층','4층','5층','지붕층'] (SOS 층 목록에 있는 것만)
    const out = []; SP_floorRanges(SP_itemFloor(it)).forEach(([a, b]) => SP_floorList(null).forEach(n => { if (a <= n && n <= b) { const l = SP_floorLabel(n); if (!out.includes(l)) out.push(l); } }));
    return out;
  },
  sig(t) { const s = JSON.stringify(t, Object.keys(t).sort()); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h.toString(36); },
  /* 명일 안전작업계획서 1장 → [{i, task, warn}]  meta: {date, company, status, sos(당사 승인 정보), today} */
  tasks(form, meta) {
    const f = normDaily(form), s = meta.sos || {}, today = meta.today || U.iso(new Date());
    const eqNames = f.equip.filter(e => e.name).map(e => e.name + (+e.count > 1 ? ' ' + e.count + '대' : ''));
    const planYes = f.equip.some(e => e.name && e.plan === 'YES');
    return f.items.map((it, i) => ({ it, i })).filter(({ it }) => it.sub || it.content).map(({ it, i }) => {
      const si = (s.items || {})[i] || {}, warn = [];
      const dongs = itemDongs(it), bld = dongs.filter(d => SOS.BLD.includes(d));
      const buildings = bld.length ? bld : [dongs[0] || (f.workType === '토목' ? '토목부지' : String(it.loc || '').trim() || '기타')];
      const floors = SOS.floors(it); if (!floors.length) warn.push('층 없음 — SOS에서 층을 골라야 함');
      const ho = SP_itemHo(it), rk = Risk.item(it, meta.company, meta.date);
      const equipText = isNA(it.equipUse) ? '' : String(it.equipUse || '').trim() || eqNames.join(', ');
      const task = {
        date: meta.date, company: meta.company,
        taskName: [it.loc, SP_itemFloor(it), ho, it.sub].map(x => String(x || '').trim()).filter(Boolean).join(' ').slice(0, 60),
        workType: f.workType || '기타',
        status: meta.status === 'cancelled' ? '작업취소' : meta.date > today ? '예정' : '진행중',
        buildings, floors, location: [it.loc, ho].map(x => String(x || '').trim()).filter(Boolean).join(' '),
        workers: +it.workers || 0, timeStart: it.tStart || '07:00', timeEnd: it.tEnd || '16:00',
        detail: [String(it.content || '').trim(), it.measure ? '[안전관리대책] ' + String(it.measure).trim() : ''].filter(Boolean).join('\n'),
        equipmentUsed: !!equipText, equipmentType: equipText,
        highRisk: (si.hr && si.hr.length) ? si.hr : ['해당 없음'],
        platform: +it.platform || 0, cutTool: +it.cutTool || 0,
        riskGradeHigh: si.rg != null ? !!si.rg : rk.hi.length > 0,
        hazmat: it.hazmat === '반입', workPlanRequired: si.wp != null ? !!si.wp : planYes,
        director: it.director || '', supervisorCo: f.chief || '',
        supervisorHDC: s.supHDC || '', safetyManagerHDC: s.safHDC || '',
        guardDeployed: it.guard !== '미배치', guardName: it.guard !== '미배치' ? (it.guardName || '') : '',
        remarks: [naless(it.remarks), it.isNew ? '신규자 투입' : '', it.leader ? '작업팀장 ' + it.leader : ''].map(x => String(x || '').trim()).filter(Boolean).join(' · '),
        hazardType: naless(it.hazardType), earlyStart: it.early === '조출', earlyStartTime: it.early === '조출' ? (it.earlyTime || '06:00') : '',
        exclusionZone: naless(it.exclusion), mobileCCTV: it.cctv === '설치',
        regions: [],
      };
      // 직접 그린 구간은 그린 배치도에서 S.O.S 배치도로 옮기고, 자동 구간(작업위치의 동)은 S.O.S 배치도의 동 칸으로
      const from = MapV.kOf(f.mapK, meta.date), rg = itemRegions(it, f.workType, MapV.zonesK(MapV.keyFor(meta.date) || 'base')).map(g => SOS.region(g, g.auto ? (MapV.keyFor(meta.date) || 'base') : from, meta.date));
      task.regions = rg.filter(Boolean);
      if (rg.length > task.regions.length) warn.push(`배치도 구간 ${rg.length - task.regions.length}곳을 S.O.S 배치도로 옮기지 못함(동 위치 미지정) — S.O.S에서 직접 그리세요`);
      if (!task.workers) warn.push('인원 없음');
      if (!s.supHDC) warn.push('관리감독자(HDC) 미선택');
      if (!s.safHDC) warn.push('안전관리자(HDC) 미선택');
      return { i, task, warn, sig: SOS.sig(task) };
    });
  },
};
const SP_floorRanges = t => floorRanges(t), SP_itemFloor = it => itemFloor(it), SP_itemHo = it => itemHo(it), SP_floorList = d => floorList(d), SP_floorLabel = n => floorLabel(n);

/* ── 로그인 화면(공통) ─────────────────────────── */
// 하나의 로그인 화면: ‘당사’와 ‘협력업체’ 중 골라 로그인. 로그인한 계정 종류에 맞는 화면으로 자동 이동
//  (당사 → admin.html 당사 관리 / 협력업체 → index.html 작성 화면). page: 지금 열린 화면이 받는 계정 종류
const pageOf = kind => kind === 'hdc' ? 'admin.html' : 'index.html';
function loginScreen(root, page, onDone) {
  let kind = page;
  const draw = () => {
    const isHdc = kind === 'hdc';
    root.innerHTML = `<div class="gate"><header class="lhead" hidden><img class="lg-k" src="logo.png" alt="IPARK현대산업개발" loading="lazy" width="822" height="88"><img class="lg-w" src="logo-w.png" alt="IPARK현대산업개발" loading="lazy" width="822" height="88"><div><h1>${U.esc(C.appName)}</h1><p>안전작업계획을 함께 봅니다</p></div><img class="slog" src="slogan-w.png" alt="IPARK 삶을 바꾸는 비전" loading="lazy" width="724" height="72"></header><div class="login card">
      <p class="brand">${U.esc(C.appName)}</p>
      <p class="mut" style="margin-top:-4px">${U.esc(C.siteName)}${DB.online ? '' : ' · <b style="color:#b36b00">시험 모드(이 기기에만 저장)</b>'}</p>
      <div class="chips lgkind" style="margin:10px 0 4px"><button type="button" data-k="hdc" class="${isHdc ? 'on' : ''}">당사</button><button type="button" data-k="co" class="${isHdc ? '' : 'on'}">협력업체</button></div>
      <label>${isHdc ? '사번' : '업체명'}<input id="lgId" ${isHdc ? 'inputmode="numeric" placeholder="예: 2807226"' : 'list="lgCo" placeholder="업체명 그대로"'} autocomplete="username"></label>
      <label>비밀번호<input id="lgPw" type="password" autocomplete="current-password"></label>
      <button class="pri wide" id="lgGo">로그인</button>${appBtn()}
      <p class="mut sm">처음 로그인할 때 비밀번호는 <b>0000</b> 입니다. 로그인하면 바로 새 비밀번호를 정합니다.<br>${isHdc ? '당사 직원은 사번으로 로그인하면 당사 관리 화면이 열립니다.' : '협력업체는 업체명으로 로그인하면 작업계획서 작성 화면이 열립니다. 당사 자료는 볼 수만 있고 고칠 수 없습니다.'}</p>
      ${isHdc ? '' : `<datalist id="lgCo">${C.companies.map(c => `<option value="${U.esc(c)}">`).join('')}</datalist>`}
    </div></div>`;
    root.querySelectorAll('.lgkind [data-k]').forEach(b => { b.onclick = () => { kind = b.dataset.k; draw(); root.querySelector('#lgId').focus(); }; });
    const go = async () => {
      const b = root.querySelector('#lgGo'); b.disabled = true; b.textContent = '확인 중…';
      try {
        const me = await Auth.login(kind, root.querySelector('#lgId').value, root.querySelector('#lgPw').value);
        const next = m => { if (m.kind !== page) { location.replace(pageOf(m.kind)); return; } onDone(m); };   // 다른 종류 계정이면 그 화면으로
        me.mustChange ? pwScreen(root, next) : next(me);
      } catch (e) { U.toast(e.message); b.disabled = false; b.textContent = '로그인'; }
    };
    root.querySelector('#lgGo').onclick = go;
    root.querySelector('#lgPw').onkeydown = e => { if (e.key === 'Enter') go(); };
  };
  draw();
}
/* 머리 띠 오른쪽(이름 · 비밀번호 변경 · 로그아웃) — 로그인 뒤 모든 화면에서 보임(휴대폰은 머리 띠가 위에 붙어 있음) */
function headerWho(me, extra = '') {
  const w = document.getElementById('who'); if (!w) return;
  w.innerHTML = `<b class="who-name">${U.esc(me.name)}</b>${extra}<button id="pwBtn" class="hide-sm">비밀번호 변경</button><button id="outBtn" class="out">로그아웃</button>`;
  w.querySelector('#outBtn').onclick = async () => { await Auth.logout(); location.reload(); };
  w.querySelector('#pwBtn').onclick = () => pwScreen(document.getElementById('root'), () => location.reload(), true);
}
function pwScreen(root, onDone, voluntary) {
  if (Auth.me) headerWho(Auth.me);
  root.innerHTML = `<div class="login card">
    <h2>${voluntary ? '비밀번호 변경' : '새 비밀번호 정하기'}</h2>
    <p class="mut">${U.esc(Auth.me.name)} — ${voluntary ? '새 비밀번호를 정하세요.' : '처음 로그인하셨습니다. 비밀번호를 바꿔야 다음 화면으로 넘어갑니다.'}</p>
    <label>새 비밀번호 (4자 이상, 0000 제외)<input id="pw1" type="password" autocomplete="new-password"></label>
    <label>새 비밀번호 한 번 더<input id="pw2" type="password" autocomplete="new-password"></label>
    <button class="pri wide" id="pwGo">비밀번호 바꾸기</button>
    ${voluntary ? '<button class="wide" id="pwBack">돌아가기</button>' : ''}
    <button class="wide" id="pwOut">로그아웃</button>
  </div>`;
  if (voluntary) root.querySelector('#pwBack').onclick = () => location.reload();
  root.querySelector('#pwGo').onclick = async () => {
    try { await Auth.changePassword(root.querySelector('#pw1').value, root.querySelector('#pw2').value); U.toast('비밀번호를 바꿨습니다'); onDone(Auth.me); }
    catch (e) { U.toast(e.code === 'auth/requires-recent-login' ? '다시 로그인한 뒤 바꿔 주세요' : e.message); }
  };
  root.querySelector('#pwOut').onclick = async () => { await Auth.logout(); location.reload(); };
}

/* 계획서 삭제: 계획서 + 승인함 알림 + 첨부(목록·원본) + 업체 제출내역 표시를 한 번에 지움
   o = { kind: 'daily'|'equip', date, coKey, eqId }, doc = 지우는 계획서(state.pendingId 확인용)
   업체는 작업취소 아닌 자기 계획서만, 당사는 모두 지울 수 있음(Firebase 규칙) */
async function deleteDoc(o, doc) {
  const upd = {};
  if (o.kind === 'daily') { upd[`plans/${o.date}/${o.coKey}`] = null; upd[`coIndex/${o.coKey}/${o.date}`] = null; }
  else upd['equip/' + o.eqId] = null;
  const pid = doc && doc.state && doc.state.pendingId; if (pid) upd['pending/' + pid] = null;
  const lp = o.kind === 'daily' ? `attach/d/${o.date}/${o.coKey}` : `attach/e/${o.coKey}/${o.eqId}`;
  try { Object.keys(await DB.get(lp) || {}).forEach(id => { upd[`${lp}/${id}`] = null; upd[`attachData/${o.coKey}/${id}`] = null; }); } catch (e) {}
  await DB.update(upd);
}

/* ── 근로자 화면(한파 건강·휴게실 QR)의 업체 고르기 ──
   근로자(익명)는 companies 를 못 읽으므로, 당사 화면이 업체 이름만 pub/coNames 에 옮겨 둠(syncPub).
   목록을 못 읽으면 config.js 의 업체 목록으로. 목록에 없는 업체는 ‘기타’를 골라 직접 입력 */
const CoPick = {
  names: null,
  T: { ko: ['업체를 고르세요', '기타 (목록에 없음)', '업체명을 직접 입력'], zh: ['请选择公司', '其他（列表中没有）', '请直接输入公司名称'], vi: ['Chọn công ty', 'Khác (không có trong danh sách)', 'Nhập tên công ty'],
    en: ['Choose your company', 'Other (not in the list)', 'Type your company name'], ru: ['Выберите компанию', 'Другая (нет в списке)', 'Введите название компании'] },
  async load() {
    if (this.names) return this.names;
    let m = null; try { m = await DB.get('pub/coNames'); } catch (e) {}
    const list = m && Object.keys(m).length ? Object.values(m) : (C.companies || []);
    this.names = [...new Set(list.map(n => String(n || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko'));
    return this.names;
  },
  // 이미 쓴 업체명이 목록 업체와 띄어쓰기·(주) 표기만 다르면 그 업체로 맞춤
  norm: s => String(s || '').replace(/\s+/g, '').replace(/\(주\)|㈜|주식회사|\(유\)|㈕/g, '').toLowerCase(),
  match(v) { const n = this.norm(v); return n ? (this.names || C.companies || []).find(x => this.norm(x) === n) || '' : ''; },
  canon(v) { return this.match(v) || v; },   // 당사 집계: 띄어쓰기·(주)만 다른 업체명을 등록 업체 이름으로
  html(id, value, lang) {
    const t = this.T[lang] || this.T.ko, names = this.names || [], hit = this.match(value), etc = !!value && !hit;
    return `<select id="${id}" data-copick="1"><option value="">${U.esc(t[0])}</option>${names.map(n => `<option value="${U.esc(n)}" ${n === hit ? 'selected' : ''}>${U.esc(n)}</option>`).join('')}<option value="__etc" ${etc ? 'selected' : ''}>${U.esc(t[1])}</option></select>
      <input type="text" id="${id}_x" maxlength="40" placeholder="${U.esc(t[2])}" value="${etc ? U.esc(value) : ''}" style="margin-top:8px${etc ? '' : ';display:none'}">`;
  },
  bind(id) { const s = document.getElementById(id), x = document.getElementById(id + '_x'); if (!s || !x) return;
    s.onchange = () => { const on = s.value === '__etc'; x.style.display = on ? '' : 'none'; if (on) x.focus(); }; },
  val(id) { const s = document.getElementById(id), x = document.getElementById(id + '_x'); if (!s) return '';
    return s.value === '__etc' ? (x ? x.value : '') : s.value; },
  // 당사 화면: 등록 업체가 바뀌면 이름 목록을 pub/coNames 에 맞춰 둠(당사 계정만 쓰기 가능)
  _pub: undefined,
  async syncPub(companies) {
    const want = Object.fromEntries(Object.entries(companies || {}).filter(([, c]) => c && c.name).map(([k, c]) => [k, c.name]));
    if (!Object.keys(want).length) return;
    this.names = [...new Set(Object.values(want))].sort((a, b) => a.localeCompare(b, 'ko'));
    try { if (this._pub === undefined) this._pub = await DB.get('pub/coNames') || {};
      if (JSON.stringify(Object.entries(this._pub).sort()) === JSON.stringify(Object.entries(want).sort())) return;
      await DB.set('pub/coNames', want); this._pub = want;
    } catch (e) { console.warn('pub/coNames', e.message); }
  },
};

/* ── 협력업체 사용 중지: 당사가 기간을 정해 업체 화면(index.html)을 막음 ──
   저장 hirisk/coLock = { on, from, until, msg, at, by } (hirisk 자리: 업체 읽기·당사만 쓰기 → 규칙 추가 없음) */
const CoLock = {
  async get() { try { return await DB.get('hirisk/coLock'); } catch (e) { return null; } },
  active(v, d) { d = d || U.iso(new Date()); return !!(v && v.on && (!v.from || d >= v.from) && (!v.until || d <= v.until)); },
  covers(v) { return !!(v && v.on && (!v.until || U.iso(new Date()) <= v.until)); },   // 사용 중지가 걸려 있으면(시작 전 포함, 끝날 전까지) 어느 날짜든 작성 못 함
  soon(v, d) { d = d || U.iso(new Date()); return !!(v && v.on && v.from && d < v.from && (!v.until || v.until >= v.from)); },   // 아직 시작 전(예고)
  period(v) { return v ? `${v.from || '지금'}부터 ${v.until ? v.until + '까지' : '다시 열 때까지'}` : ''; },
};

/* ── 당사: 근로자가 직접 쓴 업체명 정리(한파 건강·휴게관리) ──
   쓴 그대로의 업체명별로 근로자 수·기록 수를 보여 주고, 고른 등록 업체 이름으로 등록 정보와 지난 기록을 한꺼번에 바꿈 */
const CoFix = {
  SRC: {
    health: { title: '한파 건강', workers: 'health/workers', wCo: 'company', team: 'health/team', log: 'health/log', depth: 2, lCo: 'co' },
    rest: { title: '휴게관리', workers: 'rest/workers', wCo: 'company', log: 'rest/log', depth: 3, lCo: 'co' },
  },
  async scan(kind) {
    const s = this.SRC[kind], [w, t, l] = await Promise.all([DB.get(s.workers), s.team ? DB.get(s.team) : null, DB.get(s.log)]);
    const m = {}, add = (name, f, path) => { const k = String(name || '').trim() || '(비어 있음)'; const x = m[k] || (m[k] = { name: k, raw: name || '', w: 0, r: 0, paths: [], who: new Set() }); x[f]++; x.paths.push(path); };
    Object.entries(w || {}).forEach(([uid, x]) => { if (x && x.name) { add(x[s.wCo], 'w', `${s.workers}/${uid}/${s.wCo}`); m[String(x[s.wCo] || '').trim() || '(비어 있음)'].who.add(x.name); } });
    Object.entries(t || {}).forEach(([uid, g]) => Object.entries(g || {}).forEach(([k, x]) => { if (x && x.name) { add(x.company, 'w', `${s.team}/${uid}/${k}/company`); m[String(x.company || '').trim() || '(비어 있음)'].who.add(x.name); } }));
    const walk = (o, p, n) => Object.entries(o || {}).forEach(([k, v]) => { if (!v || typeof v !== 'object') return; if (n > 1) walk(v, p + '/' + k, n - 1); else if (v.n) add(v[s.lCo], 'r', `${p}/${k}/${s.lCo}`); });
    walk(l, s.log, s.depth);
    return Object.values(m).sort((a, b) => (CoPick.names || []).includes(a.name) - (CoPick.names || []).includes(b.name) || (b.w + b.r) - (a.w + a.r));
  },
  async open(kind, done) {
    const s = this.SRC[kind], md = document.createElement('div'); md.className = 'modal';
    md.innerHTML = `<div class="card" style="max-width:860px;width:96vw"><h2>업체명 정리 <small>${s.title} · 근로자가 직접 쓴 업체명</small></h2><p class="mut">불러오는 중…</p></div>`;
    document.body.appendChild(md);
    let rows = [];
    const names = CoPick.names || [];
    const draw = () => {
      const opt = (sel) => `<option value="">— 그대로 —</option>${names.map(n => `<option ${n === sel ? 'selected' : ''}>${U.esc(n)}</option>`).join('')}<option value="__etc">직접 입력…</option>`;
      md.innerHTML = `<div class="card" style="max-width:860px;width:96vw;max-height:90vh;overflow:auto"><h2>업체명 정리 <small>${s.title} · 근로자가 직접 쓴 업체명 ${rows.length}가지</small></h2>
        <p class="mut" style="margin:0 0 8px">바꿀 업체를 고르고 ‘바꾸기’를 누르면 그 업체명으로 등록한 근로자 정보와 <b>지난 기록 전부</b>가 고른 이름으로 바뀝니다. 띄어쓰기·(주)만 다른 이름은 미리 골라 두었습니다.</p>
        <div style="overflow-x:auto"><table class="t"><thead><tr><th>쓴 업체명</th><th>근로자</th><th>기록</th><th>바꿀 업체</th></tr></thead><tbody>
        ${rows.map((r, i) => { const reg = names.includes(r.name), sug = reg ? '' : CoPick.match(r.raw);
          return `<tr><td><b>${U.esc(r.name)}</b> ${reg ? '<span class="tag" style="background:#e4f4ec;color:#11845b">등록 업체</span>' : ''}<div class="sm mut">${U.esc([...r.who].slice(0, 4).join(', '))}${r.who.size > 4 ? ` 외 ${r.who.size - 4}명` : ''}</div></td><td style="white-space:nowrap">${r.w}명</td><td style="white-space:nowrap">${r.r}건</td>
            <td><select data-cfi="${i}" style="min-width:180px">${opt(sug)}</select><input data-cfx="${i}" placeholder="업체명" maxlength="40" style="display:none;margin-top:4px"></td></tr>`; }).join('') || '<tr><td colspan="4" class="empty">근로자가 쓴 업체명이 없습니다.</td></tr>'}</tbody></table></div>
        <div class="btns" style="margin-top:10px"><button data-cfclose="1">닫기</button><button class="pri" data-cfgo="1">고른 것 바꾸기</button></div></div>`;
    };
    try { rows = await this.scan(kind); draw(); } catch (e) { md.innerHTML = `<div class="card"><h2>업체명 정리</h2><p class="err">불러오지 못했습니다: ${U.esc(e.message)}</p><button data-cfclose="1">닫기</button></div>`; }
    md.onchange = e => { const i = e.target.dataset.cfi; if (i != null) { const x = md.querySelector(`[data-cfx="${i}"]`); x.style.display = e.target.value === '__etc' ? '' : 'none'; if (e.target.value === '__etc') x.focus(); } };
    md.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.cfclose) { md.remove(); return; }
      if (b.dataset.cfgo) {
        const up = {}, plan = [];
        md.querySelectorAll('[data-cfi]').forEach(sel => { const r = rows[+sel.dataset.cfi]; let to = sel.value === '__etc' ? md.querySelector(`[data-cfx="${sel.dataset.cfi}"]`).value : sel.value;
          to = String(to || '').trim().replace(/\s+/g, ' ').slice(0, 40); if (!to || to === r.raw) return; plan.push(`${r.name} → ${to} (근로자 ${r.w}명 · 기록 ${r.r}건)`); r.paths.forEach(p => { up[p] = to; }); });
        if (!plan.length) { U.toast('바꿀 업체를 고르세요'); return; }
        if (!confirm(`아래처럼 바꿉니다. 지난 기록도 함께 바뀌고 되돌리려면 다시 바꿔야 합니다.\n\n${plan.join('\n')}`)) return;
        b.disabled = true;
        try { const ks = Object.keys(up); for (let i = 0; i < ks.length; i += 400) await DB.update(Object.fromEntries(ks.slice(i, i + 400).map(k => [k, up[k]])));
          U.toast(`${plan.length}가지 업체명을 바꿨습니다`); rows = await this.scan(kind); draw(); if (done) done();
        } catch (x) { b.disabled = false; U.toast('바꾸지 못했습니다: ' + x.message); }
      }
    };
  },
};

/* 메뉴 아이콘(선 그림) — SP.navBtn(키, 이름, 켜짐, 숫자 html) */
const ICO = {
  day: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>', reg: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>', chk: '<path d="M9 5H6v16h12V5h-3M9 3h6v4H9zM9 14l2 2 4-4"/>',
  chg: '<path d="M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5"/>', isafety: '<path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/>', hi: '<path d="M12 4l9 16H3zM12 10v4M12 17v.01"/>',
  rest: '<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 11h1a2.500 2.500 0 0 1 0 5h-1M8 3v3M12 3v3"/>', health: '<path d="M12 20s-8-4.700-8-10.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8 2.500C20 15.300 12 20 12 20z"/>', map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>',
  form: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>', acct: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-6 8-6s8 2 8 6"/>',
  daily: '<path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4"/>', equip: '<path d="M3 16h11v-6H8l-2 3H3zM14 12l4-7 3 3-2 4"/><circle cx="6" cy="18.500" r="1.800"/><circle cx="12" cy="18.500" r="1.800"/>', hist: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3 2"/>', cold: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9"/>',
};
const NAV_MAIN = ['day', 'chk', 'chg', 'isafety', 'daily', 'equip', 'hist', 'cold'];   // 휴대폰 아래 메뉴에 바로 보이는 것. 나머지는 전체 메뉴에서
const navBtn = (k, label, on, cnt = '') => `<button type="button" data-tab="${k}" class="${on ? 'on' : ''}${NAV_MAIN.includes(k) ? '' : ' sub2'}" ${on ? 'aria-current="page"' : ''}><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICO[k] || ''}</svg><span>${label}</span>${cnt}</button>`;
const NAV_ALL = '<button type="button" class="all" data-menu="1"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>전체</span></button>';
/* 휴대폰 ‘전체’ 메뉴: 위 메뉴 단추를 그대로 옮겨 보여 주고, 누르면 원래 단추를 눌러 줌 */
document.addEventListener('click', e => {
  if (!e.target.closest || !e.target.closest('[data-menu]')) return;
  const tabs = [...document.querySelectorAll('nav.tabs [data-tab]')], w = document.createElement('div'); w.className = 'modal';
  w.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="전체 메뉴"><h2>전체 메뉴</h2><div class="menu">${tabs.map((b, i) => `<button type="button" data-i="${i}">${b.innerHTML}</button>`).join('')}</div>${appBtn()}<button type="button" class="wide" data-x="1">닫기</button></div>`;
  const close = () => { w.remove(); removeEventListener('keydown', esc); }, esc = ev => { if (ev.key === 'Escape') close(); };
  w.onclick = ev => { const b = ev.target.closest('[data-i]'); if (ev.target.closest('[data-install]')) { close(); return; } if (b) { const k = tabs[+b.dataset.i].dataset.tab; close(); const t = document.querySelector(`nav.tabs [data-tab="${k}"]`); if (t) { t.click(); scrollTo(0, 0); } } else if (ev.target === w || ev.target.closest('[data-x]')) close(); };
  addEventListener('keydown', esc); document.body.appendChild(w); w.querySelector('button').focus();
});
/* ── 휴대폰 앱(홈 화면에 설치) ── manifest.json 을 연결한 화면(당사·협력업체)에서만 동작 */
let installEvt = null;
const APP_PAGE = !!document.querySelector('link[rel="manifest"]');
const canInstall = () => APP_PAGE && matchMedia('(pointer:coarse)').matches && !matchMedia('(display-mode: standalone)').matches && navigator.standalone !== true;
const appBtn = () => canInstall() ? '<button type="button" class="wide" data-install="1">휴대폰에 앱으로 설치</button>' : '';
if (APP_PAGE) {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
  addEventListener('appinstalled', () => { installEvt = null; document.querySelectorAll('[data-install]').forEach(b => b.remove()); U.toast('앱을 설치했습니다. 홈 화면에서 여세요'); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.info('앱 파일 보관을 쓰지 않음:', e.message));
  const ft = document.querySelector('.ft'); if (ft) ft.insertAdjacentHTML('beforeend', appBtn());
  document.addEventListener('click', async e => {
    if (!e.target.closest || !e.target.closest('[data-install]')) return;
    if (installEvt) { const ev = installEvt; installEvt = null; ev.prompt(); return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), other = /SamsungBrowser|KAKAOTALK|NAVER|; wv\)/i.test(ua);
    const w = document.createElement('div'); w.className = 'modal';
    w.innerHTML = `<div class="card" role="dialog" aria-modal="true" aria-label="앱 설치 방법"><h2>앱 설치 방법</h2><ol class="how">${ios
      ? '<li>Safari로 이 주소를 엽니다.</li><li>공유 버튼(네모에 위쪽 화살표)을 누릅니다.</li><li>‘홈 화면에 추가’를 누릅니다.</li>'
      : (other ? '<li>아래 ‘Chrome으로 열기’를 누릅니다.</li>' : '') + '<li>Chrome 오른쪽 위 점 세 개(⋮)를 누릅니다.</li><li>‘홈 화면에 추가’ 또는 ‘앱 설치’를 누릅니다.</li>'}</ol>
      ${!ios && other ? `<a class="btnlink" href="intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end">Chrome으로 열기</a>` : ''}<button type="button" class="wide" data-x="1">닫기</button></div>`;
    const close = () => { w.remove(); removeEventListener('keydown', esc); }, esc = ev => { if (ev.key === 'Escape') close(); };
    w.onclick = ev => { if (ev.target === w || ev.target.closest('[data-x]')) close(); };
    addEventListener('keydown', esc); document.body.appendChild(w); w.querySelector('[data-x]').focus();
  });
}
/* ── 휴대폰 알림(앱을 닫아 두어도 옴) ──
   기기 등록은 push/hdc/{사번 키}/{기기} · push/co/{업체 키}/{기기}. 누구에게 무엇을 보낼지는 알림서버(Apps Script)가 DB를 읽어 정함 */
const Push = {
  token: null, busy: false, err: '',
  ready() { return !!(APP_PAGE && ONLINE && C.vapidKey && C.pushUrl && 'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window && firebase.messaging && firebase.messaging.isSupported()); },
  path() { const m = Auth.me; return `push/${m.kind === 'hdc' ? 'hdc' : 'co'}/${m.key}/`; },
  wait(p, ms, what) { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error(what)), ms); })]).finally(() => clearTimeout(t)); },
  /* ask: 단추를 눌렀을 때만 허용 창을 띄움. 이미 허용한 기기는 앱을 열 때마다 조용히 다시 등록 */
  async start(ask) {
    if (this.busy || this.token || !this.ready() || !Auth.me || (!ask && Notification.permission !== 'granted')) return;
    this.busy = true; this.err = ''; this.draw();
    try {
      const p = Notification.permission === 'granted' ? 'granted' : await this.wait(Notification.requestPermission(), 30000, '허용을 묻는 창이 응답하지 않습니다. Chrome으로 열어 보세요');
      if (p !== 'granted') throw new Error(p === 'denied' ? '휴대폰이나 브라우저 설정에서 이 앱의 알림을 허용해 주세요' : '허용 창에서 ‘허용’을 눌러 주세요');
      const reg = await this.wait(navigator.serviceWorker.ready, 15000, '앱 준비가 끝나지 않았습니다. 앱을 닫았다가 다시 열어 주세요');
      const get = () => firebase.messaging().getToken({ vapidKey: C.vapidKey, serviceWorkerRegistration: reg });
      const t = await this.wait(get().catch(async () => { const s = await reg.pushManager.getSubscription(); if (s) await s.unsubscribe(); return get(); }), 60000, '알림 등록이 늦어지고 있습니다. 잠시 뒤 다시 눌러 주세요');
      await DB.set(this.path() + t, Date.now()); this.token = t;
      if (ask) U.toast('이 기기의 알림을 켰습니다');
    } catch (e) { console.warn('push', e); this.err = e.message || String(e); }
    this.busy = false; this.draw();
  },
  async stop() {   // 로그아웃: 다음에 쓰는 사람에게 알림이 가지 않게 등록을 지움
    const t = this.token; if (!t) return; this.token = null;
    try { await this.wait(DB.set(this.path() + t, null).then(() => firebase.messaging().deleteToken()), 5000, '응답 없음'); } catch (e) { console.warn('push stop', e); }
  },
  /* 화면 맨 위 안내(켤 때까지, ‘나중에’를 누르면 7일 쉼) + PC 머리 단추 */
  draw() {
    const old = document.getElementById('pushBox'); if (old) old.remove();
    const nt = document.getElementById('ntf'); if (nt && this.ready()) { nt.textContent = this.token ? '알림 켜짐' : this.busy ? '등록 중…' : '알림 켜기'; nt.disabled = this.busy || !!this.token; }
    const bar = document.getElementById('daybar'); if (!bar || !Auth.me || this.token) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), iosWeb = ios && navigator.standalone !== true && !!(C.vapidKey && C.pushUrl);
    if (!this.ready() && !iosWeb) return;
    let off = 0; try { off = +localStorage.getItem('swp_push_later') || 0; } catch (e) {}
    if (!this.err && !this.busy && Date.now() - off < 7 * 864e5) return;
    if (this.busy && Notification.permission === 'granted' && !this.asked) return;   // 조용히 다시 등록하는 중
    const b = document.createElement('div'); b.id = 'pushBox'; b.className = 'notice'; b.setAttribute('role', 'status');
    b.innerHTML = iosWeb ? '<b>알림을 받으려면 앱으로 설치하세요</b><span>Safari 공유 버튼 → ‘홈 화면에 추가’ 뒤, 홈 화면의 앱으로 여세요.</span><div><button type="button" data-p="later">나중에</button></div>'
      : `<b>${this.busy ? '알림을 등록하는 중입니다' : Auth.me.kind === 'hdc' ? '승인 요청을 휴대폰 알림으로 받으세요' : '승인·보완 요청을 휴대폰 알림으로 받으세요'}</b>${this.err ? `<span class="perr">켜지 못했습니다: ${U.esc(this.err)}</span>` : ''}<div><button type="button" class="pri" data-p="on" ${this.busy ? 'disabled' : ''}>${this.busy ? '등록 중…' : '알림 켜기'}</button><button type="button" data-p="later">나중에</button></div>`;
    b.onclick = e => { const k = (e.target.closest('[data-p]') || { dataset: {} }).dataset.p; if (k === 'on') { this.asked = true; this.start(true); } if (k === 'later') { this.err = ''; try { localStorage.setItem('swp_push_later', Date.now()); } catch (x) {} b.remove(); } };
    bar.after(b);
  },
  /* 알림서버에 '이 건이 바뀌었다'고만 알림. 실패해도 저장에는 영향 없음 */
  async ping(kind, path) {
    if (!ONLINE || !C.pushUrl) return;
    try { const t = await fauth.currentUser.getIdToken(); await fetch(C.pushUrl, { method: 'POST', mode: 'no-cors', keepalive: true, body: JSON.stringify({ t, kind, path }) }); } catch (e) { console.warn('ping', e); }
  },
};
if (APP_PAGE && 'serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {   // 앱이 열려 있을 때 알림을 누름
  const to = e.data && e.data.go; if (!to || !to.startsWith(new URL('./', location.href).href)) return;
  if (/[?&]hdc=1/.test(location.search) && !confirm('알림 화면으로 옮길까요?\n저장하지 않은 당사 수정 내용은 사라집니다.')) return;
  location.href = to;
});

window.SP = { Haz, signRow, isNA, naless, sfx, Push, WpReg, ICO, navBtn, NAV_ALL, C, U, DB, Auth, STATUS, badge, GONGS, gongChief, gongNames, Risk, zonesIn, EQ_KINDS, CHECKS, SURVEY, blankItem, blankDaily, blankEquip, normDaily, normEquip, validateDaily, validateEquip, diff, MapView, COLORS, equipShapes, MAP_PINS, floorNum, floorRanges, floorLabel, floorList, itemDongs, DONG_TOP, DONG_HO, hoList, itemRegions, itemFloor, itemHo, DONG_UNITS, loadTemplate, mapImage, dailyCells, dailySheet, FormText, dailyTexts, equipCells, planPng, planSheet, exportDaily, exportEquip, loginScreen, pwScreen, headerWho, pageOf, SOS, MapV, placed, convShape, deleteDoc, CoPick, CoFix, CoLock };
})();
