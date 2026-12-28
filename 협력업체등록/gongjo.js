/* 고위험작업 → 시티오씨엘 현장 공조 사이트(9단지만)
   공조 사이트의 hazards 에 본인 공조 계정으로 직접 저장함. 공조 쪽 화면·규칙은 그대로 두고, 그쪽 규칙(본인 이름·우리 현장만)을 그대로 지킴.
   - 기록 이름을 'swp9-'+지정 번호로 정해, 우리가 올린 것만 고치거나 지움. 공조에서 직접 등록한 작업은 건드리지 않음
   - 공조에서 표시한 지도 위치·색은 다시 올려도 남김
   - 연결 정보는 config.js 의 gongjo. 비어 있으면 이 기능이 나타나지 않음 */
(function () {
'use strict';
const { U, Auth, C } = SP, SITE = '9', PRE = 'swp9-';
const MAX = { name: 60, place: 100, co: 40, lead: 20, check: 20, watch: 40, equip: 60, risk: 500, plan: 500 };
const KEYS = ['type', 'time', 'people', ...Object.keys(MAX)];
const wait = (p, ms = 15000) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('응답이 없습니다. 인터넷 연결을 확인하세요')), ms))]);
const why = e => /permission/i.test((e.code || '') + e.message) ? '공조 사이트가 저장을 막았습니다. 공조 계정이 승인된 9단지 계정인지 확인하세요' : e.message;

const Gj = {
  st: 'none',        // none(기능 없음) · load · out(연결 전) · bad(쓸 수 없는 계정) · on
  msg: '', who: '', uid: '', cur: null, date: '', cb: () => {},
  sabun: () => Auth.me.key.slice(1).toLowerCase(),
  start(cb) {
    const g = C.gongjo; if (this.app || !g || !g.firebase || !window.firebase || !Auth.me) return;
    this.cb = cb; this.st = 'load';
    this.app = firebase.initializeApp(g.firebase, 'gongjo');
    this.app.auth().onAuthStateChanged(u => this.check(u).catch(e => { this.st = 'bad'; this.msg = why(e); this.cb(); }));
  },
  async check(u) {
    this.stop(); this.uid = ''; this.msg = '';
    if (u && String(u.email).split('@')[0] !== this.sabun()) { await this.app.auth().signOut(); return; }   // 같은 PC를 쓴 다른 직원의 계정으로 올리지 않음
    if (!u) { this.st = 'out'; this.cb(); return; }
    const get = p => wait(this.app.database().ref(p).get()).then(s => s.val());
    const [me, ad] = await Promise.all([get('users/' + u.uid), get('admins/' + u.uid)]);
    this.msg = !me ? '공조 사이트에 가입 정보가 없습니다' : me.status !== 'approved' ? '공조 사이트에서 아직 가입 승인을 받지 않았습니다' : me.site !== SITE && ad !== true ? '공조 사이트에 9단지로 가입한 계정만 올릴 수 있습니다' : '';
    this.st = this.msg ? 'bad' : 'on'; this.who = me ? me.name : ''; this.uid = u.uid;
    const d = this.date; this.date = ''; if (d) this.watch(d);
    this.cb();
  },
  stop() { if (this.off) this.off(); this.off = null; this.cur = null; },
  watch(d) {   // 보고 있는 날짜의 공조 기록
    if (d === this.date && (this.off || this.st !== 'on')) return;
    this.stop(); this.date = d; if (this.st !== 'on') return;
    const q = this.app.database().ref('hazards').orderByChild('date').equalTo(d);
    const f = q.on('value', s => { this.cur = this.ours(s.val()); this.cb(); }, e => { this.st = 'bad'; this.msg = why(e); this.cb(); });
    this.off = () => q.off('value', f);
  },
  ours: v => Object.fromEntries(Object.entries(v || {}).filter(([k, h]) => k.startsWith(PRE) && h.site === SITE)),
  /* 지정한 작업 한 줄 → 공조 기록. 공조에서 꼭 필요한 칸이 비었으면 글(까닭) */
  row(x, d) {
    const v = { name: [...new Set([x.sub, x.con])].filter(Boolean).join(' · '), place: x.place, co: x.co, lead: x.lead, check: x.check, watch: x.watch, equip: x.equip, risk: x.risk, plan: x.plan };
    Object.keys(MAX).forEach(k => { v[k] = String(v[k] || '').trim().slice(0, MAX[k]).trim() || null; });
    const no = [['작업위치', v.place], ['인원', Number.isInteger(x.people) && x.people > 0 && x.people < 1000], ['유해위험요인', v.risk], ['감소대책', v.plan]].filter(a => !a[1]).map(a => a[0]);
    return no.length ? no.join('·') : { site: SITE, date: d, type: x.type, time: x.time, people: x.people, ...v };
  },
  /* 지금 공조에 있는 것과 견줌. 계획서가 바뀐 작업(changed)은 당사가 확인해 저장할 때까지 공조 기록을 그대로 둠 */
  plan(rows, d, cur) {
    const o = { set: {}, del: [], bad: [], hold: 0, n: 0 }, seen = new Set();
    rows.filter(x => x.h).forEach(x => { const id = PRE + x.h.id, c = cur[id]; seen.add(id);
      if (x.h.changed) { o.hold++; if (c) o.n++; return; }
      const v = this.row(x, d); if (typeof v === 'string') { o.bad.push({ name: x.sub || x.con, no: v }); if (c) o.del.push(id); return; }
      o.n++; if (!c || KEYS.some(k => (c[k] == null ? null : c[k]) !== v[k])) o.set[id] = v; });
    o.del.push(...Object.keys(cur).filter(id => !seen.has(id))); o.diff = Object.keys(o.set).length + o.del.length;
    return o;
  },
  async send(rows, d) {
    if (this.st !== 'on') throw new Error('공조 사이트에 연결되지 않았습니다');
    const db = this.app.database(), cur = this.ours((await wait(db.ref('hazards').orderByChild('date').equalTo(d).get())).val()), p = this.plan(rows, d, cur), up = {};
    Object.entries(p.set).forEach(([id, v]) => { const c = cur[id] || {}; up['hazards/' + id] = { ...v, x: c.x == null ? null : c.x, y: c.y == null ? null : c.y, zone: c.zone || null, tone: c.tone == null ? null : c.tone, by: this.uid, byName: this.who, at: firebase.database.ServerValue.TIMESTAMP }; });
    p.del.forEach(id => { up['hazards/' + id] = null; });
    if (p.diff) { try { await wait(db.ref().update(up)); } catch (e) { throw new Error(why(e)); } }
    return p;
  },
  /* 고위험작업 관리 위쪽 한 줄. ready: 그 날짜 계획서를 다 받았는지 */
  bar(rows, d, ready) {
    if (this.st === 'none' || !ready) return '';
    const box = (t, b = '', c = '') => `<div class="gj ${c}" role="status"><b>공조 사이트</b><span>${t}</span>${b}</div>`;
    if (this.st === 'load') return box('연결 확인 중…');
    if (this.st === 'out') return box('연결하면 지정한 고위험작업이 9단지로 바로 올라갑니다.', '<button type="button" class="sm pri" data-gj="on">공조 연결</button>');
    if (this.st === 'bad') return box(U.esc(this.msg), '<button type="button" class="sm" data-gj="off">연결 해제</button>', 'bad');
    if (!this.cur) return box('불러오는 중…');
    const p = this.plan(rows, d, this.cur), bad = p.bad.map(b => `<small>‘${U.esc(b.name)}’은(는) 계획서에 ${U.esc(b.no)}이(가) 없어 올릴 수 없습니다.</small>`).join('') + (p.hold ? `<small>계획서가 바뀐 ${p.hold}건은 ‘수정’에서 확인하고 저장하면 올라갑니다.</small>` : '');
    return p.diff ? box(`아직 반영하지 않은 내용이 ${p.diff}건 있습니다.${bad}`, '<button type="button" class="sm pri" data-gj="send">공조에 반영</button>', 'bad')
      : box(`${p.n ? `9단지에 ${p.n}건 올라가 있습니다.` : '올린 고위험작업이 없습니다.'}${bad}`, '<button type="button" class="sm" data-gj="off">연결 해제</button>', bad ? 'bad' : '');
  },
  dialog() {
    const w = document.createElement('div'), back = document.activeElement; w.className = 'modal';
    w.innerHTML = `<form class="card" role="dialog" aria-modal="true" aria-label="공조 연결"><h2>공조 사이트 연결</h2><p class="mut">시티오씨엘 현장 공조에서 쓰는 비밀번호를 넣으세요. 이 기기에서 한 번만 하면 됩니다.</p>
      <label>사번<input autocomplete="username" value="${U.esc(this.sabun())}" readonly></label><label>공조 비밀번호<input type="password" autocomplete="current-password" required></label>
      <p class="hzerr" role="alert"></p><div class="btns"><button type="button" data-x="1">닫기</button><button class="pri">연결</button></div></form>`;
    document.body.appendChild(w);
    const f = w.firstChild, pw = f.querySelector('[type=password]'), er = f.querySelector('.hzerr'), ok = f.querySelector('.pri'), close = () => { w.remove(); if (back && back.isConnected) back.focus(); };
    pw.focus(); w.onkeydown = e => { if (e.key === 'Escape') close(); }; f.querySelector('[data-x]').onclick = close;
    f.onsubmit = async e => { e.preventDefault(); ok.disabled = true; er.textContent = '';
      try { await wait(this.app.auth().signInWithEmailAndPassword(this.sabun() + '@' + C.gongjo.domain, pw.value)); close(); }
      catch (x) { er.textContent = /too-many/.test(x.code) ? '여러 번 틀려 잠시 막혔습니다. 조금 뒤 다시 해 주세요.' : /network/.test(x.code) ? '인터넷 연결을 확인하세요.' : /^auth\//.test(x.code || '') ? '사번 또는 비밀번호가 맞지 않습니다.' : x.message; ok.disabled = false; pw.focus(); } };
  },
};
SP.Gj = Gj;
})();
