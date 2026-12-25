/* 시티오씨엘9단지 Safety Work Plan — 종이 양식 첨부 · 글자 인식(초안 만들기)
   · 저장: Firebase 무료 요금제(Spark)는 Storage를 쓸 수 없어, 그림을 긴 변 1600px JPEG(품질 0.7)로 줄여
     Realtime Database 에 글자(base64)로 저장합니다.  목록(작은 그림·인식 글)은 attach/, 원본 크기 그림·PDF는 attachData/.
   · 인식: 글자가 들어 있는 PDF → pdf.js 로 글자 추출 / 사진·스캔 → Tesseract.js(한국어+영어) 글자 인식.
     결과는 '추정 초안'일 뿐이며, 업체가 확인·수정한 뒤 저장합니다(자동 확정 없음). */
(function () {
'use strict';
const { C, U, DB, Risk, zonesIn, EQ_KINDS, blankItem } = SP;
const MAX_ENTRY = 1.5 * 1024 * 1024, MAX_PDF = 5 * 1024 * 1024, MAX_PAGES = 6;
const TESS_LANG = 'kor+eng';

function loadScript(src) { return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src + ' 를 불러오지 못했습니다')); document.head.appendChild(s); }); }
async function pdfjs() { if (!window.pdfjsLib) await loadScript('vendor/pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; return window.pdfjsLib; }
async function tess() { if (!window.Tesseract) await loadScript('vendor/tesseract.min.js'); return window.Tesseract; }
const readAs = (file, how) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r[how](file); });
function shrink(src, long = 1600, q = 0.7) {   // 그림(캔버스·이미지) → 긴 변 long px JPEG dataURL
  const w0 = src.naturalWidth || src.width, h0 = src.naturalHeight || src.height, k = Math.min(1, long / Math.max(w0, h0));
  const cv = document.createElement('canvas'); cv.width = Math.round(w0 * k); cv.height = Math.round(h0 * k);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(src, 0, 0, cv.width, cv.height);
  let url = cv.toDataURL('image/jpeg', q);
  while (url.length > MAX_ENTRY && q > 0.3) { q -= 0.1; url = cv.toDataURL('image/jpeg', q); }
  return url;
}
async function imgFromUrl(url) { const im = new Image(); im.src = url; await (im.decode ? im.decode() : new Promise(r => { im.onload = r; })); return im; }

/* 파일 하나 → { name, kind, pages:[jpeg dataURL], text(PDF 글자), pdf(원본 dataURL) } */
async function prepare(file, onStep) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) {
    const lib = await pdfjs(), buf = await file.arrayBuffer(), doc = await lib.getDocument({ data: buf.slice(0) }).promise;
    const pages = [], texts = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_PAGES); i++) {
      onStep && onStep(`PDF ${i}/${doc.numPages}쪽 읽는 중`);
      const pg = await doc.getPage(i), vp0 = pg.getViewport({ scale: 1 }), sc = 1600 / Math.max(vp0.width, vp0.height), vp = pg.getViewport({ scale: sc });
      const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
      await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      pages.push(shrink(cv));
      const tc = await pg.getTextContent(); let line = '', lastY = null; const lines = [];
      tc.items.forEach(it => { const y = Math.round(it.transform[5]); if (lastY != null && Math.abs(y - lastY) > 3) { lines.push(line); line = ''; } line += (line && !line.endsWith(' ') ? ' ' : '') + it.str; lastY = y; });
      lines.push(line); texts.push(lines.join('\n'));
    }
    const pdf = file.size <= MAX_PDF ? await readAs(file, 'readAsDataURL') : null;
    return { name: file.name, kind: 'pdf', pages, text: texts.join('\n').trim(), pdf, more: doc.numPages > MAX_PAGES ? doc.numPages : 0 };
  }
  if (!/^image\//.test(file.type)) throw new Error(file.name + ': PDF나 사진 파일만 첨부할 수 있습니다');
  const im = await imgFromUrl(await readAs(file, 'readAsDataURL'));
  return { name: file.name, kind: 'image', pages: [shrink(im)], text: '' };
}
/* 그림 글자 인식 */
async function ocr(pages, onProg) {
  const T = await tess();
  const worker = await T.createWorker(TESS_LANG, 1, { logger: m => { if (onProg && m.status === 'recognizing text') onProg(m.progress); } });
  const out = [];
  try { for (let i = 0; i < pages.length; i++) { onProg && onProg(0, `${i + 1}/${pages.length}쪽 글자 인식 중`); const r = await worker.recognize(pages[i]); out.push(r.data.text); } }
  finally { await worker.terminate(); }
  return out.join('\n');
}

/* ── 인식한 글 → 양식 항목 추정 ── */
const squeeze = s => String(s || '').replace(/\s+/g, '');
const nameAfter = (t, label) => { const m = String(t).replace(/\([^)]{0,12}\)/g, ' ').match(new RegExp(label + '[^가-힣]{0,12}([가-힣](?:[ \\t]?[가-힣]){1,3})')); return m ? squeeze(m[1]).replace(/인$/, '') : ''; };
const PHONE = /0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/;
const EQ_NAMES = /굴착기|백호|천공기|항타기|기중기|크레인|덤프|살수차|로더|롤러|고소작업차|지게차|펌프카|카고|스카이/;
const WORK_VERB = /설치|타설|조립|해체|작업|운반|굴착|천공|용접|반입|반출|정리|청소|양중|시공|철거|보수|점검/;
const HEADER = /계획서|작업위치|세부공종|안전관리대책|현장명|작업일|협력회사|작성자|인원\(명\)|성\s*명|비상연락처|관리감독자|장비명|장비수|신규투입|비\s*고|투\s*입\s*장\s*비|근로자 투입|대응체계|병원|경찰서|소방서|공단|노동부|본사/;
function guessDaily(text) {
  const lines = String(text).split(/\n+/).map(l => l.replace(/[|｜]/g, ' ').replace(/\s{2,}/g, ' ').trim()).filter(l => l.length > 1);
  const f = {}, got = [];
  const wt = C.workTypes.find(w => text.includes(w)); if (wt) { f.workType = wt; got.push(['공종', wt]); }
  const wr = nameAfter(text, '작성자'); if (wr) { f.writer = wr; got.push(['작성자', wr]); }
  const ch = nameAfter(text, '책임자'); if (ch) { f.chief = ch; got.push(['책임자', ch]); }
  f.items = []; f.staff = []; f.equip = [];
  lines.forEach(l => {
    if (PHONE.test(l)) { const role = (l.match(/소장|관리|공사\s?\d?|안전/) || [''])[0].replace(/\s/g, ''); const nm = (l.replace(PHONE, ' ').replace(/소장|관리|공사|안전/g, ' ').match(/[가-힣](?:\s?[가-힣]){1,3}/) || [''])[0]; f.staff.push({ role: role || '', name: squeeze(nm), phone: l.match(PHONE)[0].replace(/[\s.]/g, '-'), duty: '' }); return; }
    if (HEADER.test(l)) return;
    if (EQ_NAMES.test(l) && /\d+\s*대/.test(l)) { f.equip.push({ name: (l.match(EQ_NAMES) || [''])[0] + ((l.match(/\d+(\.\d+)?\s*(W|톤|t|ton)/i) || [''])[0] ? ' ' + l.match(/\d+(\.\d+)?\s*(W|톤|t|ton)/i)[0] : ''), count: (l.match(/(\d+)\s*대/) || [, ''])[1], newCount: '', plan: '', docs: '', ndt: '' }); return; }
    const z = zonesIn(l);
    if ((z.length || WORK_VERB.test(l)) && l.length >= 4 && f.items.length < 12) {
      const w = l.match(/(\d{1,3})\s*명/);
      f.items.push(Object.assign(blankItem(), { loc: z.length ? z[0].n : '', content: l.replace(/(\d{1,3})\s*명/, '').trim(), workers: w ? w[1] : '' }));
    }
  });
  if (f.items.length) got.push(['작업', f.items.length + '건']); if (f.staff.length) got.push(['책임자 연락처', f.staff.length + '명']); if (f.equip.length) got.push(['장비', f.equip.length + '종']);
  return { f, got };
}
function guessEquip(text) {
  const t = String(text), f = {}, got = [], put = (k, l, v) => { if (v) { f[k] = v; got.push([l, v]); } };
  const kinds = EQ_KINDS.filter(k => new RegExp('■\\s*' + k.replace(/\s/g, '\\s*')).test(t)); if (kinds.length) { f.kinds = kinds; got.push(['작업 구분', kinds.join(', ')]); }
  const mline = t.split('\n').find(l => /건설기계명/.test(l)) || t.split('\n').find(l => EQ_NAMES.test(l)) || '';
  put('machine', '건설기계명', mline.replace(/.*건설기계명/, '').replace(/[|:：]/g, ' ').trim().slice(0, 30) || (mline.match(EQ_NAMES) || [''])[0]);
  put('regNo', '등록번호', squeeze((t.match(/[가-힣]{2}\s?\d{2,3}\s?[가-힣]\s?\d{4}/) || [''])[0]));
  const ds = [...t.matchAll(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/g)].map(m => `${m[1]}-${U.pad(+m[2])}-${U.pad(+m[3])}`);
  const rng = t.match(/사용기간[^\n]*/); const rd = rng ? [...rng[0].matchAll(/(20\d{2})\s*[.\-/]\s*(\d{1,2})\s*[.\-/]\s*(\d{1,2})/g)].map(m => `${m[1]}-${U.pad(+m[2])}-${U.pad(+m[3])}`) : [];
  const use = rd.length ? rd : ds.slice(-2);
  if (use[0]) put('from', '사용 시작', use[0]); if (use[1]) put('to', '사용 종료', use[1]);
  const pl = t.match(/사용장소[\s:：|]*([^\n|]+)/); put('place', '사용장소', pl ? pl[1].trim().slice(0, 40) : (zonesIn(t)[0] || {}).n);
  put('director', '작업지휘자', nameAfter(t, '작업지휘자')); put('signal', '신호수', nameAfter(t, '신호수')); put('operator', '운전원', nameAfter(t, '운전원'));
  put('licenseNo', '면허번호', (t.match(/[가-힣]{0,2}\d{2}-\d{4}-\d{4}-\d{2}/) || [''])[0]);
  put('licenseType', '면허 종류', ((t.match(/건설기계조종사[^\n|]{0,15}/) || [''])[0]).trim());
  const meth = t.match(/세부작업방법([\s\S]{0,400}?)(중점안전|1\.\s*작업장소|$)/); if (meth && meth[1].trim().length > 4) put('method', '세부작업방법', meth[1].replace(/중점안전관리사항|점검결과/g, '').trim());
  return { f, got };
}

/* ── 저장 · 보기 ── */
const listPath = (o) => o.kind === 'daily' ? `attach/d/${o.date}/${o.coKey}` : `attach/e/${o.coKey}/${o.eqId}`;
async function save(o, prep, text, by) {
  const id = DB.key(), thumb = shrink(await imgFromUrl(prep.pages[0]), 220, 0.6), upd = {};
  upd[`${listPath(o)}/${id}`] = { name: prep.name, kind: prep.kind, pages: prep.pages.length, thumb, text: String(text || '').slice(0, 6000), at: Date.now(), by, hasPdf: !!prep.pdf };
  prep.pages.forEach((p, i) => { upd[`attachData/${o.coKey}/${id}/p${i}`] = p; });
  await DB.update(upd);
  if (prep.pdf) { try { await DB.set(`attachData/${o.coKey}/${id}/pdf`, prep.pdf); } catch (e) { U.toast('원본 PDF는 저장하지 못했습니다(그림으로는 저장됨)'); } }
  return id;
}
async function remove(o, id) { await DB.update({ [`${listPath(o)}/${id}`]: null, [`attachData/${o.coKey}/${id}`]: null }); }
function thumbs(list, canDel) {
  const ids = Object.keys(list || {}).sort((a, b) => list[a].at - list[b].at);
  if (!ids.length) return '';
  return `<div class="att">${ids.map(id => { const a = list[id]; return `<div class="th" data-attview="${id}" title="${U.esc(a.name)}"><img src="${a.thumb}" alt="${U.esc(a.name)}"><span>${U.esc(a.name)}</span>${canDel ? `<button class="mv-x" data-attdel="${id}" aria-label="첨부 지우기" style="right:2px;top:2px">✕</button>` : ''}</div>`; }).join('')}</div>`;
}
async function view(o, id, meta) {
  const w = document.createElement('div'); w.className = 'modal';
  w.innerHTML = `<div class="card" style="max-width:900px"><h2>${U.esc(meta.name)} <small>${meta.pages}쪽 · ${U.fmtTime(meta.at)} · ${U.esc(meta.by || '')}</small></h2><div id="avBody"><p class="empty">불러오는 중…</p></div>${meta.text ? `<details style="margin-top:8px"><summary>인식한 글 보기</summary><div class="ocrtxt">${U.esc(meta.text)}</div></details>` : ''}<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button id="avPdf" ${meta.hasPdf ? '' : 'hidden'}>원본 PDF 내려받기</button><button id="avX">닫기</button></div></div>`;
  document.body.appendChild(w);
  w.querySelector('#avX').onclick = () => w.remove();
  w.onclick = e => { if (e.target === w) w.remove(); };
  const pages = await DB.get(`attachData/${o.coKey}/${id}`) || {};
  w.querySelector('#avBody').innerHTML = Object.keys(pages).filter(k => /^p\d+$/.test(k)).sort((a, b) => +a.slice(1) - +b.slice(1)).map(k => `<img src="${pages[k]}" style="width:100%;border:1px solid var(--line);border-radius:8px;margin-bottom:8px" alt="첨부 ${+k.slice(1) + 1}쪽">`).join('') || '<p class="empty">그림을 찾지 못했습니다</p>';
  w.querySelector('#avPdf').onclick = () => { if (!pages.pdf) return; fetch(pages.pdf).then(r => r.blob()).then(b => U.download(b, meta.name)); };
}

/* ── 첨부·인식 창(협력업체) ──
   o: {kind:'daily'|'equip', date, coKey, eqId, company}  apply(f): 추정 값을 양식에 넣는 함수 */
function dialog(o, apply, by) {
  const w = document.createElement('div'); w.className = 'modal';
  w.innerHTML = `<div class="card" style="max-width:720px"><h2>종이 양식 첨부 · 글자 인식 <small>${o.kind === 'daily' ? '명일 안전작업계획서' : '작업(변경)계획서'}</small></h2>
    <p class="mut" style="margin:0 0 8px">이미 종이로 작성한 양식을 <b>PDF 또는 사진</b>으로 올리면 그대로 첨부되고, 글자를 읽어 <b>입력 초안</b>을 만듭니다.
    손글씨·흐린 사진은 잘 읽히지 않을 수 있습니다. 초안은 반드시 확인·수정한 뒤 확정하세요(자동으로 확정되지 않습니다).</p>
    <label>파일 선택 (PDF·사진, 여러 개 가능)<input type="file" id="atFile" accept="application/pdf,image/*" multiple></label>
    <div id="atStep" class="hint"></div><div class="prog" id="atProg" hidden><i></i></div>
    <div id="atOut"></div>
    <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px"><button id="atX">닫기</button><button id="atSave" disabled>첨부만 저장</button><button class="pri" id="atApply" disabled>초안에 넣고 첨부 저장</button></div></div>`;
  document.body.appendChild(w);
  const $ = s => w.querySelector(s), step = t => { $('#atStep').textContent = t || ''; $('#atStep').className = 'hint on'; }, prog = p => { $('#atProg').hidden = p == null; if (p != null) $('#atProg').firstChild.style.width = Math.round(p * 100) + '%'; };
  let preps = [], guess = null;
  $('#atX').onclick = () => w.remove();
  $('#atFile').onchange = async e => {
    const files = [...e.target.files]; if (!files.length) return;
    $('#atSave').disabled = $('#atApply').disabled = true; preps = []; $('#atOut').innerHTML = '';
    try {
      for (const f of files) { step(f.name + ' 준비 중…'); preps.push(await prepare(f, step)); }
      let text = preps.map(p => p.text).join('\n').trim(), how = 'PDF 글자';
      if (text.replace(/\s/g, '').length < 30) {
        how = '그림 글자 인식(Tesseract)';
        step('글자 인식 도구를 불러오는 중… (처음 한 번은 1~2분 걸릴 수 있습니다)'); prog(0);
        try { text = await ocr(preps.flatMap(p => p.pages), (p, msg) => { if (msg) step(msg); prog(p); }); }
        catch (x) { text = ''; U.toast('글자 인식을 하지 못했습니다(인터넷 연결 확인). 첨부만 저장할 수 있습니다'); console.warn(x); }
        prog(null);
      }
      guess = o.kind === 'daily' ? guessDaily(text) : guessEquip(text);
      const rk = { hi: Risk.hiOf(text, o.company, o.date), hr: Risk.hrOf(text) };
      step(`${preps.reduce((s, p) => s + p.pages.length, 0)}쪽 준비됨 · ${how}`);
      $('#atOut').innerHTML = `<div class="att" style="margin:8px 0">${preps.flatMap(p => p.pages.map(u => `<div class="th"><img src="${u}" alt=""><span>${U.esc(p.name)}</span></div>`)).join('')}</div>
        ${preps.some(p => p.more) ? '<p class="hint">PDF는 앞 ' + MAX_PAGES + '쪽까지만 저장합니다.</p>' : ''}
        ${rk.hi.length || rk.hr.length ? `<div class="notice hi">인식한 내용에 ${SP.Risk.badges(rk)} 작업이 있습니다. ${rk.hi.length ? '위험성평가 상등급 관련 작업입니다 — 안전관리대책을 꼭 적으세요.' : ''}</div>` : ''}
        <h2 style="margin-top:10px">추정한 입력값 <small>${guess.got.length ? '체크한 것만 넣습니다 · 빈 칸만 채우고 작업은 뒤에 추가' : '양식 항목을 찾지 못했습니다'}</small></h2>
        <div class="list">${guess.got.map(([l, v], i) => `<label class="chk" style="font-size:14px"><input type="checkbox" data-gi="${i}" checked> <b>${U.esc(l)}</b> ${U.esc(v)}</label>`).join('')}</div>
        <details style="margin-top:8px"><summary>인식한 글 전체</summary><textarea id="atText" style="min-height:140px">${U.esc(text)}</textarea></details>`;
      $('#atSave').disabled = false; $('#atApply').disabled = !guess.got.length;
    } catch (x) { step(''); U.toast(x.message); console.warn(x); }
  };
  const store = async () => { const text = ($('#atText') || {}).value || ''; for (const p of preps) await save(o, p, text, by); };
  $('#atSave').onclick = async () => { $('#atSave').disabled = true; try { await store(); U.toast('첨부했습니다'); w.remove(); } catch (x) { U.toast('저장 실패: ' + x.message); $('#atSave').disabled = false; } };
  $('#atApply').onclick = async () => {
    const off = new Set([...w.querySelectorAll('[data-gi]')].filter(c => !c.checked).map(c => guess.got[+c.dataset.gi][0]));
    const f = U.clone(guess.f);
    const label = { workType: '공종', writer: '작성자', chief: '책임자', machine: '건설기계명', regNo: '등록번호', from: '사용 시작', to: '사용 종료', place: '사용장소', director: '작업지휘자', signal: '신호수', operator: '운전원', licenseNo: '면허번호', licenseType: '면허 종류', method: '세부작업방법', kinds: '작업 구분' };
    Object.keys(label).forEach(k => { if (off.has(label[k])) delete f[k]; });
    if (off.has('작업')) f.items = []; if (off.has('책임자 연락처')) f.staff = []; if (off.has('장비')) f.equip = [];
    $('#atApply').disabled = true;
    try { await store(); apply(f); U.toast('초안에 넣었습니다 — 인식 결과는 추정입니다. 하나씩 확인·수정하세요'); w.remove(); }
    catch (x) { U.toast('저장 실패: ' + x.message); $('#atApply').disabled = false; }
  };
}

SP.Attach = { dialog, thumbs, view, remove, listPath, guessDaily, guessEquip, prepare, shrink };
})();
