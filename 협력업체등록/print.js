/* 시티오 Safety Work Plan — 인쇄
   templates/ 의 원본 양식 파일(xlsx·pptx)을 직접 읽어 칸·병합·테두리·글꼴·글상자를 같은 배치의 A4 HTML로 그린 뒤
   window.print() 합니다. 양식 파일을 바꾸면 인쇄물도 그대로 따라 바뀝니다(칸 위치는 common.js 의 dailyCells·equipCells). */
(function () {
'use strict';
const { C, U } = SP;
const EMU_PT = 12700, EMU_MM = 36000;
const ch = (el, n) => el ? [...el.children].filter(x => x.localName === n) : [];
const c1 = (el, n) => ch(el, n)[0] || null;
const deep = (el, n) => el ? [...el.getElementsByTagNameNS('*', n)] : [];
const at = (el, a, d) => { const v = el && el.getAttribute(a); return v == null ? d : v; };
const esc = s => U.esc(s).replace(/\n/g, '<br>');
const P = () => new DOMParser();
async function readXml(zip, p) { const f = zip.file(p); return f ? P().parseFromString(await f.async('string'), 'application/xml') : null; }
const relTarget = (base, t) => { if (t.startsWith('/')) return t.slice(1); const parts = base.split('/'); parts.pop(); t.split('/').forEach(s => { if (s === '..') parts.pop(); else if (s !== '.') parts.push(s); }); return parts.join('/'); };
async function relsOf(zip, path) {
  const i = path.lastIndexOf('/'), rp = path.slice(0, i) + '/_rels/' + path.slice(i + 1) + '.rels', x = await readXml(zip, rp), m = {};
  if (x) deep(x.documentElement, 'Relationship').forEach(r => { m[r.getAttribute('Id')] = relTarget(path, r.getAttribute('Target')); });
  return m;
}

/* ── 색 ── */
function themeColors(th) {
  const cs = th && deep(th.documentElement, 'clrScheme')[0]; if (!cs) return {};
  const out = {}; [...cs.children].forEach(e => { const s = c1(e, 'srgbClr'), y = c1(e, 'sysClr'); out[e.localName] = '#' + (s ? s.getAttribute('val') : y ? (y.getAttribute('lastClr') || '000000') : '000000'); });
  return out;
}
function tint(hex, t) {
  if (!t) return hex; const n = parseInt(hex.slice(1), 16), rgb = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t));
  return '#' + rgb.map(v => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');
}
const IDX = ['#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF', '#000000', '#FFFFFF', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF'];

/* ═════════ 엑셀 시트 → HTML ═════════ */
async function xlsxPage(zip, sheetPath, values, opt = {}) {
  const ws = await readXml(zip, sheetPath), sst = await readXml(zip, 'xl/sharedStrings.xml'), sty = await readXml(zip, 'xl/styles.xml');
  const th = themeColors(await readXml(zip, 'xl/theme/theme1.xml'));
  const tOrder = ['lt1', 'dk1', 'lt2', 'dk2', 'accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6', 'hlink', 'folHlink'];
  const color = e => { if (!e || e.getAttribute('auto') === '1') return null; const rgb = e.getAttribute('rgb'); let c = rgb ? '#' + rgb.slice(-6) : e.getAttribute('theme') != null ? th[tOrder[+e.getAttribute('theme')]] : e.getAttribute('indexed') != null ? IDX[+e.getAttribute('indexed')] : null; return c ? tint(c, +at(e, 'tint', 0)) : null; };
  const strs = sst ? ch(sst.documentElement, 'si').map(si => deep(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  const S = sty.documentElement;
  const fonts = ch(c1(S, 'fonts'), 'font').map(f => { const g = n => c1(f, n), on = n => !!g(n) && at(g(n), 'val', '1') !== '0'; return { b: on('b'), i: on('i'), u: !!g('u'), sz: +at(g('sz'), 'val', 11), color: color(g('color')) }; });
  const fills = ch(c1(S, 'fills'), 'fill').map(f => { const pf = c1(f, 'patternFill'); return pf && pf.getAttribute('patternType') === 'solid' ? color(c1(pf, 'fgColor')) : null; });
  const bw = { thin: '.6pt solid', medium: '1.3pt solid', thick: '2pt solid', double: '2.2pt double', dashed: '.6pt dashed', mediumDashed: '1.3pt dashed', dotted: '.6pt dotted', hair: '.4pt dotted', dashDot: '.6pt dashed', mediumDashDot: '1.3pt dashed', dashDotDot: '.6pt dotted', slantDashDot: '1.3pt dashed' };
  const borders = ch(c1(S, 'borders'), 'border').map(b => Object.fromEntries(['left', 'right', 'top', 'bottom'].map(s => { const e = c1(b, s), st = e && e.getAttribute('style'); return [s, st ? (bw[st] || '.6pt solid') + ' ' + (color(c1(e, 'color')) || '#000') : null]; })));
  const xfs = ch(c1(S, 'cellXfs'), 'xf').map(x => { const al = c1(x, 'alignment'); return { f: fonts[+at(x, 'fontId', 0)] || fonts[0], fill: fills[+at(x, 'fillId', 0)], bd: borders[+at(x, 'borderId', 0)] || {}, h: at(al, 'horizontal', ''), v: at(al, 'vertical', 'bottom'), wrap: at(al, 'wrapText', '0') === '1' }; });
  const W = ws.documentElement, fmt = c1(W, 'sheetFormatPr');
  const defH = +at(fmt, 'defaultRowHeight', 15), defW = +at(fmt, 'defaultColWidth', +at(fmt, 'baseColWidth', 8) + 0.71);
  const colW = {}; ch(c1(W, 'cols'), 'col').forEach(c => { for (let i = +c.getAttribute('min'); i <= Math.min(+c.getAttribute('max'), 200); i++) colW[i] = c.getAttribute('hidden') === '1' ? 0 : +at(c, 'width', defW); });
  const num = ref => ref.replace(/\d+/g, '').split('').reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0), rown = ref => +ref.replace(/\D+/g, '');
  const L = n => { let s = ''; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = (n - m - 1) / 26; } return s; };
  const rows = {}, cells = {};
  ch(c1(W, 'sheetData'), 'row').forEach(r => {
    const rn = +r.getAttribute('r'); rows[rn] = { ht: r.getAttribute('hidden') === '1' ? 0 : +at(r, 'ht', defH), s: r.getAttribute('s') };
    ch(r, 'c').forEach(c => { const t = c.getAttribute('t'), v = c1(c, 'v'); let txt = ''; if (t === 's' && v) txt = strs[+v.textContent] || ''; else if (t === 'inlineStr') txt = deep(c, 't').map(x => x.textContent).join(''); else if (v) txt = v.textContent; cells[c.getAttribute('r')] = { s: c.getAttribute('s'), txt }; });
  });
  const merges = deep(W, 'mergeCell').map(m => { const [a, b] = m.getAttribute('ref').split(':'); return { r1: rown(a), c1: num(a), r2: rown(b || a), c2: num(b || a) }; });
  // 쓰는 범위: 글자·병합이 있는 칸
  let r2 = 1, cA = 999, cB = 1;
  const touch = (r, c) => { r2 = Math.max(r2, r); cA = Math.min(cA, c); cB = Math.max(cB, c); };
  Object.entries(cells).forEach(([ref, c]) => { if (c.txt !== '') touch(rown(ref), num(ref)); });
  merges.forEach(m => { touch(m.r2, m.c1); touch(m.r2, m.c2); });
  Object.keys(values).forEach(ref => touch(rown(ref), num(ref)));
  const cw = c => (colW[c] != null ? colW[c] : defW), wpt = c => cw(c) ? (Math.trunc(cw(c) * 7 + 5)) * 0.75 : 0;  // 글자 너비 → pt
  const rh = r => rows[r] ? rows[r].ht : defH;
  // A4 한 장에 맞추기(여백은 양식의 인쇄 설정)
  const pm = c1(W, 'pageMargins'), mg = k => +at(pm, k, 0.5) * 72;
  const pageW = 595.3, pageH = 841.9, availW = pageW - mg('left') - mg('right'), availH = pageH - mg('top') - mg('bottom');
  let natW = 0; for (let c = cA; c <= cB; c++) natW += wpt(c);
  let natH = 0; for (let r = 1; r <= r2; r++) natH += rh(r);
  const k = Math.min(availW / natW, availH / natH, 1.15);
  const covered = new Set(), mAt = {};
  merges.forEach(m => { mAt[m.r1 + ':' + m.c1] = m; for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ':' + c); });
  const xfOf = (r, c) => { const cell = cells[L(c) + r]; const s = cell && cell.s != null ? cell.s : rows[r] && rows[r].s; return xfs[+(s || 0)] || xfs[0]; };
  let h = `<table class="xl" style="width:${(natW * k).toFixed(1)}pt"><colgroup>`;
  for (let c = cA; c <= cB; c++) h += `<col style="width:${(wpt(c) * k).toFixed(2)}pt">`;
  h += '</colgroup>';
  for (let r = 1; r <= r2; r++) {
    h += `<tr style="height:${(rh(r) * k).toFixed(2)}pt">`;
    for (let c = cA; c <= cB; c++) {
      if (covered.has(r + ':' + c)) continue;
      const m = mAt[r + ':' + c], x = xfOf(r, c), ref = L(c) + r;
      const xr = m ? xfOf(r, m.c2) : x, xb = m ? xfOf(m.r2, c) : x;
      let hh = 0; for (let i = r; i <= (m ? m.r2 : r); i++) hh += rh(i);
      const val = values[ref] !== undefined ? values[ref] : (cells[ref] || {}).txt || '';
      const isNum = typeof val === 'number' || (/^-?\d+(\.\d+)?$/.test(String(val)) && !(values[ref] !== undefined && typeof values[ref] === 'string'));
      const al = { center: 'center', centerContinuous: 'center', right: 'right', left: 'left', distributed: 'center', justify: 'justify', fill: 'left' }[x.h] || (isNum ? 'right' : 'left');
      const va = { center: 'center', top: 'flex-start', bottom: 'flex-end', distributed: 'center', justify: 'center' }[x.v] || 'flex-end';
      const st = [x.bd.left && 'border-left:' + x.bd.left, x.bd.top && 'border-top:' + x.bd.top, xr.bd.right && 'border-right:' + xr.bd.right, xb.bd.bottom && 'border-bottom:' + xb.bd.bottom, x.fill && 'background:' + x.fill].filter(Boolean).join(';');
      // 양식의 '입력 예시'용 연회색 글자는, 값을 채운 칸에서는 검정으로(읽기 쉽게)
      const light = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 140; };
      const fcol = x.f.color && x.f.color.toLowerCase() !== '#000000' && !(values[ref] !== undefined && light(x.f.color)) ? x.f.color : null;
      const fs = `font-size:${(x.f.sz * k).toFixed(2)}pt;${x.f.b ? 'font-weight:700;' : ''}${x.f.i ? 'font-style:italic;' : ''}${x.f.u ? 'text-decoration:underline;' : ''}${fcol ? 'color:' + fcol + ';' : ''}`;
      const body = val && typeof val === 'object' ? val.html : esc(val);
      const wrap = x.wrap || /\n/.test(String(val && val.html || val)) || (values[ref] !== undefined && m);
      h += `<td${m ? ` rowspan="${m.r2 - m.r1 + 1}" colspan="${m.c2 - m.c1 + 1}"` : ''} style="${st}"><div class="xc${wrap ? ' w' : ''}" style="height:${(hh * k - 1).toFixed(2)}pt;justify-content:${va};text-align:${al};${fs}">${body ? `<span>${body}</span>` : ''}</div></td>`;
    }
    h += '</tr>';
  }
  h += '</table>';
  // 글상자(비상연락망 등)
  let shapes = '';
  const dr = (await relsOf(zip, sheetPath)), drawEl = c1(W, 'drawing');
  if (drawEl) {
    const rid = drawEl.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id'), dp = dr[rid], dx = dp && await readXml(zip, dp);
    if (dx) {
      const colX = (c, off) => { let x = 0; for (let i = cA; i < c + 1; i++) x += wpt(i); return (x + off / EMU_PT) * k; };   // c: 0부터
      const rowY = (r, off) => { let y = 0; for (let i = 1; i < r + 1; i++) y += rh(i); return (y + off / EMU_PT) * k; };
      const pos = a => { const f = c1(a, 'from'), t = c1(a, 'to'), g = (e, n) => +(c1(e, n) || { textContent: 0 }).textContent;
        const x = colX(g(f, 'col'), g(f, 'colOff')), y = rowY(g(f, 'row'), g(f, 'rowOff'));
        if (t) return { x, y, w: colX(g(t, 'col'), g(t, 'colOff')) - x, h: rowY(g(t, 'row'), g(t, 'rowOff')) - y };
        const e = c1(a, 'ext'); return { x, y, w: +at(e, 'cx', 0) / EMU_PT * k, h: +at(e, 'cy', 0) / EMU_PT * k }; };
      [...dx.documentElement.children].forEach(a => {
        if (!/Anchor$/.test(a.localName)) return;
        const p = pos(a), sp = c1(a, 'sp'), cx = c1(a, 'cxnSp');
        if (cx) { const fl = deep(cx, 'xfrm')[0], fh = at(fl, 'flipH', '0') === '1', fv = at(fl, 'flipV', '0') === '1'; shapes += `<svg class="xs" style="left:${p.x}pt;top:${p.y}pt;width:${Math.max(p.w, 1)}pt;height:${Math.max(p.h, 1)}pt" viewBox="0 0 ${Math.max(p.w, 1)} ${Math.max(p.h, 1)}" preserveAspectRatio="none"><line x1="${fh ? p.w : 0}" y1="${fv ? p.h : 0}" x2="${fh ? 0 : p.w}" y2="${fv ? 0 : p.h}" stroke="#000" stroke-width=".8"/></svg>`; return; }
        if (!sp) return;
        const paras = deep(sp, 'p').map(pp => ({ t: deep(pp, 't').map(t => t.textContent).join(''), sz: +at(deep(pp, 'rPr')[0] || deep(pp, 'endParaRPr')[0], 'sz', 1000) / 100, b: at(deep(pp, 'rPr')[0], 'b', '0') === '1', al: at(c1(pp, 'pPr'), 'algn', 'l') }));
        const ln = deep(sp, 'ln')[0], noLn = !ln || c1(ln, 'noFill'), geom = at(deep(sp, 'prstGeom')[0], 'prst', 'rect');
        const fill = c1(c1(sp, 'spPr'), 'solidFill') ? '#fff' : 'transparent';
        if (!paras.some(x => x.t) && noLn) return;
        shapes += `<div class="xs" style="left:${p.x}pt;top:${p.y}pt;width:${p.w}pt;height:${p.h}pt;overflow:hidden;background:${fill};${noLn ? '' : 'border:.6pt solid #000;'}${geom === 'roundRect' ? 'border-radius:4pt;' : ''}">${paras.map(x => `<div style="font-size:${(x.sz * k).toFixed(2)}pt;${x.b ? 'font-weight:700;' : ''}text-align:${{ ctr: 'center', r: 'right' }[x.al] || 'left'}">${esc(x.t) || '&nbsp;'}</div>`).join('')}</div>`;
      });
    }
  }
  // 양식의 인쇄 설정(가운데 맞춤)을 따름
  const po = c1(W, 'printOptions'), hC = at(po, 'horizontalCentered', '0') === '1', vC = at(po, 'verticalCentered', '0') === '1';
  const offY = vC ? Math.max(0, (availH - natH * k) / 2) : 0;
  return `<div class="pp-page" style="width:210mm;height:296mm;padding:${mg('top')}pt ${mg('right')}pt 0 ${mg('left')}pt"><div class="pp-wrap" style="position:relative;width:${(natW * k).toFixed(1)}pt;${hC ? 'margin-left:auto;margin-right:auto;' : ''}${offY ? `margin-top:${offY.toFixed(1)}pt;` : ''}">${h}${shapes}</div>${opt.foot ? `<div class="pp-foot">${opt.foot}</div>` : ''}</div>`;
}

/* ═════════ 파워포인트 슬라이드 → HTML ═════════ */
async function pptxPage(zip, slidePath, values, opt = {}) {
  const sd = await readXml(zip, slidePath), pres = await readXml(zip, 'ppt/presentation.xml');
  const sz = deep(pres.documentElement, 'sldSz')[0], SW = +sz.getAttribute('cx'), SH = +sz.getAttribute('cy');
  const rels = await relsOf(zip, slidePath);
  const themes = Object.keys(zip.files).filter(n => /^ppt\/theme\/theme\d+\.xml$/.test(n)).sort();
  const th = themeColors(themes.length ? await readXml(zip, themes[0]) : null);
  const scheme = { tx1: th.dk1 || '#000', bg1: th.lt1 || '#fff', tx2: th.dk2, bg2: th.lt2, dk1: th.dk1, lt1: th.lt1, dk2: th.dk2, lt2: th.lt2, accent1: th.accent1, accent2: th.accent2, accent3: th.accent3, accent4: th.accent4, accent5: th.accent5, accent6: th.accent6 };
  const clr = e => { if (!e) return null; const s = c1(e, 'srgbClr'), k = c1(e, 'schemeClr'); return s ? '#' + s.getAttribute('val') : k ? (scheme[k.getAttribute('val')] || '#000') : null; };
  const mm = v => (v / EMU_MM).toFixed(2) + 'mm';
  const imgUrl = async rid => { const p = rels[rid]; if (!p) return ''; if (opt.images && opt.images[p.split('/').pop()]) return opt.images[p.split('/').pop()]; const f = zip.file(p); if (!f) return ''; const b64 = await f.async('base64'); return `data:image/${/\.jpe?g$/i.test(p) ? 'jpeg' : 'png'};base64,${b64}`; };
  const runCss = r => { const pr = c1(r, 'rPr') || r; const s = +at(pr, 'sz', 1000) / 100; const c = clr(pr); return `font-size:${s}pt;${at(pr, 'b', '0') === '1' ? 'font-weight:700;' : ''}${at(pr, 'u', 'none') !== 'none' ? 'text-decoration:underline;' : ''}${c && c !== '#000000' ? 'color:' + c + ';' : ''}`; };
  const paraHtml = (p, override) => {
    const pPr = c1(p, 'pPr'), al = { ctr: 'center', r: 'right', just: 'justify', dist: 'center' }[at(pPr, 'algn', 'l')] || 'left';
    const lsp = deep(pPr, 'spcPct')[0], lh = lsp && lsp.parentNode.localName === 'lnSpc' ? Math.max(0.85, +lsp.getAttribute('val') / 100000 * 1.2) : 1.2;
    const runs = ch(p, 'r'), end = c1(p, 'endParaRPr');
    let inner;
    if (override != null) inner = `<span style="${runCss(runs[0] || end || p)}">${override && typeof override === 'object' ? override.html : esc(override)}</span>`;
    else inner = runs.map(r => `<span style="${runCss(r)}">${esc(deep(r, 't').map(t => t.textContent).join(''))}</span>`).join('') || `<span style="${runCss(end || p)}">&nbsp;</span>`;
    return `<div style="text-align:${al};line-height:${lh}">${inner}</div>`;
  };
  const bodyHtml = (txBody, val) => {
    const ps = ch(txBody, 'p');
    if (val === undefined) return ps.map(p => paraHtml(p)).join('');
    if (typeof val === 'function') return ps.map(p => { const nt = val(deep(p, 't').map(t => t.textContent).join('')); return paraHtml(p, nt == null ? undefined : nt); }).join('');
    if (val && typeof val === 'object') return paraHtml(ps[0], val);
    return String(val == null ? '' : val).split('\n').map(line => paraHtml(ps[0], line)).join('');
  };
  const lnCss = e => { if (!e || c1(e, 'noFill')) return null; const w = Math.max(+at(e, 'w', 12700) / EMU_PT, 0.5); return `${w.toFixed(2)}pt solid ${clr(e) || '#000'}`; };
  let out = '';
  const walk = async (nodes, gx) => {
    for (const n of nodes) {
      const xf = deep(n, 'xfrm')[0], off = c1(xf, 'off'), ext = c1(xf, 'ext');
      const box = off && ext ? gx({ x: +off.getAttribute('x'), y: +off.getAttribute('y'), w: +ext.getAttribute('cx'), h: +ext.getAttribute('cy') }) : null;
      if (n.localName === 'grpSp') {
        const gp = c1(n, 'grpSpPr'), gxf = c1(gp, 'xfrm'), o = c1(gxf, 'off'), e = c1(gxf, 'ext'), co = c1(gxf, 'chOff'), ce = c1(gxf, 'chExt');
        const sx = ce && +ce.getAttribute('cx') ? +e.getAttribute('cx') / +ce.getAttribute('cx') : 1, sy = ce && +ce.getAttribute('cy') ? +e.getAttribute('cy') / +ce.getAttribute('cy') : 1;
        const tr = b => gx({ x: +o.getAttribute('x') + (b.x - (co ? +co.getAttribute('x') : 0)) * sx, y: +o.getAttribute('y') + (b.y - (co ? +co.getAttribute('y') : 0)) * sy, w: b.w * sx, h: b.h * sy });
        await walk([...n.children].filter(x => /^(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(x.localName)), tr); continue;
      }
      if (!box) continue;
      const pos = `left:${mm(box.x)};top:${mm(box.y)};width:${mm(box.w)};height:${mm(box.h)}`;
      if (n.localName === 'pic') { const b = deep(n, 'blip')[0]; if (opt.onlyImages && b && !opt.onlyImages.includes((rels[b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')] || '').split('/').pop())) continue; const u = b ? await imgUrl(b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')) : ''; if (u) { const nm = b ? (rels[b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')] || '').split('/').pop() : ''; out += `<img class="ps"${opt.images && opt.images[nm] ? ' data-fit="1"' : ''} src="${u}" style="${pos}" alt="">`; } continue; }
      if (n.localName === 'graphicFrame') {
        const tbl = deep(n, 'tbl')[0]; if (!tbl) continue;
        const cols = deep(c1(tbl, 'tblGrid'), 'gridCol').map(g => +g.getAttribute('w'));
        let t = `<table class="pt" style="${pos};height:auto"><colgroup>${cols.map(w => `<col style="width:${mm(w)}">`).join('')}</colgroup>`;
        ch(tbl, 'tr').forEach((tr, ri) => {
          t += `<tr style="height:${mm(+tr.getAttribute('h'))}">`;
          ch(tr, 'tc').forEach((tc, ci) => {
            if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') return;
            const pr = c1(tc, 'tcPr'), gs = +at(tc, 'gridSpan', 1), rs = +at(tc, 'rowSpan', 1);
            const bd = ['L', 'R', 'T', 'B'].map(s => { const c = lnCss(c1(pr, 'ln' + s)); return c ? `border-${{ L: 'left', R: 'right', T: 'top', B: 'bottom' }[s]}:${c}` : ''; }).filter(Boolean).join(';');
            const fill = clr(pr && c1(pr, 'solidFill') ? pr : null);
            const va = { ctr: 'middle', b: 'bottom' }[at(pr, 'anchor', 't')] || 'top';
            const pad = `padding:${(+at(pr, 'marT', 45720) / EMU_MM).toFixed(2)}mm ${(+at(pr, 'marR', 91440) / EMU_MM).toFixed(2)}mm ${(+at(pr, 'marB', 45720) / EMU_MM).toFixed(2)}mm ${(+at(pr, 'marL', 91440) / EMU_MM).toFixed(2)}mm`;
            t += `<td${gs > 1 ? ` colspan="${gs}"` : ''}${rs > 1 ? ` rowspan="${rs}"` : ''} style="${bd};${fill ? 'background:' + fill + ';' : ''}vertical-align:${va};${pad}">${bodyHtml(c1(tc, 'txBody'), values[ri + ',' + ci])}</td>`;
          });
          t += '</tr>';
        });
        out += t + '</table>'; continue;
      }
      if (n.localName === 'sp' || n.localName === 'cxnSp') {
        const spPr = c1(n, 'spPr'), geom = at(deep(spPr, 'prstGeom')[0], 'prst', 'rect'), ln = c1(spPr, 'ln');
        const fill = c1(spPr, 'noFill') ? null : clr(spPr), stroke = ln && !c1(ln, 'noFill') ? (clr(ln) || '#000') : null, sw = ln ? Math.max(+at(ln, 'w', 9525) / EMU_PT, 0.5) : 0;
        const tx = c1(n, 'txBody'), bp = c1(tx, 'bodyPr');
        const text = tx && deep(tx, 't').some(t => t.textContent.trim()) ? bodyHtml(tx) : '';
        if (geom === 'rect' || geom === 'roundRect' || geom === 'flowChartConnector' || geom === 'ellipse') {
          out += `<div class="ps" style="${pos};${fill ? 'background:' + fill + ';' : ''}${stroke ? `border:${sw.toFixed(2)}pt solid ${stroke};` : ''}${/Connector|ellipse/.test(geom) ? 'border-radius:50%;' : geom === 'roundRect' ? 'border-radius:2mm;' : ''}display:flex;flex-direction:column;justify-content:${{ ctr: 'center', b: 'flex-end' }[at(bp, 'anchor', 't')] || 'flex-start'};padding:${mm(+at(bp, 'tIns', 45720))} ${mm(+at(bp, 'rIns', 91440))} ${mm(+at(bp, 'bIns', 45720))} ${mm(+at(bp, 'lIns', 91440))};overflow:visible">${text}</div>`;
        } else {
          const W = box.w / EMU_MM, H = box.h / EMU_MM;
          const pts = geom === 'triangle' ? `${W / 2},0 ${W},${H} 0,${H}` : geom === 'star5' ? [...Array(10)].map((_, i) => { const r = i % 2 ? 0.38 : 0.5, a = -Math.PI / 2 + i * Math.PI / 5; return `${W / 2 + Math.cos(a) * r * W},${H / 2 + Math.sin(a) * r * H}`; }).join(' ') : `0,0 ${W},0 ${W},${H} 0,${H}`;
          out += `<svg class="ps" style="${pos}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${geom === 'line' || n.localName === 'cxnSp' ? `<line x1="0" y1="0" x2="${W}" y2="${H}" stroke="${stroke || '#000'}" stroke-width=".3"/>` : `<polygon points="${pts}" fill="${fill || 'none'}" stroke="${stroke || 'none'}" stroke-width=".3"/>`}</svg>`;
          if (text) out += `<div class="ps" style="${pos}">${text}</div>`;
        }
      }
    }
  };
  await walk([...deep(sd.documentElement, 'spTree')[0].children].filter(x => /^(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(x.localName)), b => b);
  return `<div class="pp-page pp-slide" style="width:${mm(SW)};height:${mm(SH)}">${out}${opt.foot ? `<div class="pp-foot">${opt.foot}</div>` : ''}</div>`;
}

/* ── 인쇄 틀 ── */
const CSS = `#__print{font-family:"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo",sans-serif;color:#000}
#__print .pp-page{position:relative;box-sizing:border-box;background:#fff;overflow:hidden}
#__print table.xl{border-collapse:collapse;table-layout:fixed}
#__print table.xl td{padding:0;overflow:visible;position:relative}
#__print .xc{display:flex;flex-direction:column;padding:0 1.5pt;line-height:1.15;overflow:hidden;white-space:nowrap}
#__print .xc.w{white-space:normal;word-break:keep-all;overflow-wrap:anywhere}
#__print .xc:not(.w){overflow:visible}
#__print .xs{position:absolute;box-sizing:border-box;padding:1pt 3pt;line-height:1.2}
#__print .ps{position:absolute;box-sizing:border-box}
#__print table.pt{position:absolute;border-collapse:collapse;table-layout:fixed}
#__print table.pt td{overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
#__print .rkp{color:#d00;font-weight:700}
#__print .pp-foot{position:absolute;left:8mm;right:8mm;bottom:1.2mm;font-size:6pt;color:#777;text-align:right}
#__print .pp-slide{max-height:296.6mm}
#__print .pp-slide .pp-foot{top:1.2mm;bottom:auto;text-align:center;font-size:5.5pt}
@page{size:A4 portrait;margin:0}`;
function stage(html) {
  let st = document.getElementById('__printcss'); if (!st) { st = document.createElement('style'); st.id = '__printcss'; st.textContent = CSS; document.head.appendChild(st); }
  let box = document.getElementById('__print'); if (!box) { box = document.createElement('div'); box.id = '__print'; document.body.appendChild(box); }
  box.innerHTML = html;
  // 칸보다 글이 길면 글자를 줄여서 칸 안에 맞춤
  box.querySelectorAll('.xc.w, table.pt td, div.xs').forEach(el => { let n = 0; const cs = el.querySelectorAll('span, div[style*="font-size"]'); while ((el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) && n++ < 14) cs.forEach(s => { const f = parseFloat(getComputedStyle(s).fontSize); if (f > 5) s.style.fontSize = (f * 0.9) + 'px'; }); });
  // 한 줄 칸(줄바꿈 없음)도 칸보다 길면 글자를 줄임 — 옆 칸으로 넘쳐 겹치지 않게
  box.querySelectorAll('.xc:not(.w)').forEach(el => { const s = el.querySelector('span'); if (!s) return; let n = 0; while (s.offsetWidth > el.clientWidth + 1 && n++ < 10) { const f = parseFloat(getComputedStyle(s).fontSize); if (f <= 5) break; s.style.fontSize = (f * 0.92) + 'px'; } });
  // 바꿔 넣은 그림(작업계획도)이 위쪽 제목 칸을 덮으면, 제목 아래로 내리고 그 틀 안에 비율 맞춰 넣음
  box.querySelectorAll('img[data-fit]').forEach(img => {
    const page = img.closest('.pp-page'), pr = page.getBoundingClientRect(), z = pr.width / page.offsetWidth || 1;
    const ir = img.getBoundingClientRect(); let top = ir.top;
    page.querySelectorAll('td, .ps:not(img)').forEach(el => { if (!el.innerText || !el.innerText.trim()) return; const r = el.getBoundingClientRect(); if (r.top < ir.top + 4 && r.bottom > ir.top && r.bottom < ir.top + ir.height / 3 && r.right > ir.left && r.left < ir.right) top = Math.max(top, r.bottom + 1); });
    if (top > ir.top) { img.style.top = ((top - pr.top) / z) + 'px'; img.style.height = ((ir.bottom - top) / z) + 'px'; }
    img.style.objectFit = 'contain';
  });
  return box;
}
/* 인쇄 미리보기: 양식을 만드는 데 1~2초 걸려 클릭 직후가 아니게 되면 휴대폰·앱 안 브라우저는 window.print()를 무시함
   → 미리보기를 먼저 띄우고, 그 화면의 [인쇄] 버튼(사용자 클릭)으로 바로 인쇄 */
function preview(box) {
  let bar = document.getElementById('__pvbar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = '__pvbar';
    bar.innerHTML = `<b>인쇄 미리보기</b><span class="pv-hint">A4 세로 · 여백 없음 · ‘PDF로 저장’도 가능</span><span style="flex:1"></span><button type="button" class="pri" id="__pvgo">🖨 인쇄</button><button type="button" id="__pvx">닫기</button>`;
    document.body.appendChild(bar);
    bar.querySelector('#__pvgo').onclick = () => window.print();
    bar.querySelector('#__pvx').onclick = closePreview;
    addEventListener('keydown', e => { if (e.key === 'Escape' && box.classList.contains('show')) closePreview(); });
  }
  const fit = () => { const pw = 794 + 24; box.style.zoom = innerWidth < pw ? Math.max(.3, (innerWidth - 8) / pw).toFixed(3) : ''; };
  fit(); addEventListener('resize', fit);
  box.classList.add('show'); bar.classList.add('show'); box.scrollTop = 0;
  document.documentElement.style.overflow = 'hidden';
}
function closePreview() {
  const box = document.getElementById('__print'), bar = document.getElementById('__pvbar');
  if (box) { box.classList.remove('show'); box.style.zoom = ''; } if (bar) bar.classList.remove('show');
  document.documentElement.style.overflow = '';
}
function go(box, dry) { if (dry) return box.innerHTML; preview(box); return box.innerHTML; }
const stamp = () => `${C.appName} · 인쇄 ${new Date().toLocaleString('ko-KR')}`;

/* ── 명일 안전작업계획서 인쇄 ── */
async function printDaily(form, meta, opt = {}) {
  if (!window.JSZip) throw new Error('인쇄 도구를 불러오지 못했습니다');
  const zip = await JSZip.loadAsync(await SP.loadTemplate('daily.xlsx'));
  const { path } = await SP.dailySheet(zip);
  const { v, rows } = SP.dailyCells(form, meta);
  // 상등급·고위험 표시(인쇄물에도 빨간 글씨로)
  Object.entries(rows).forEach(([r, it]) => {
    const rk = SP.Risk.item(it, meta.company, meta.date), tags = [];
    if (rk.hi.length) tags.push('■상등급'); if (rk.hr.length) tags.push('▲고위험(' + rk.hr.join('·') + ')');
    if (tags.length) v['D' + r] = { html: `<b class="rkp">${tags.join(' ')}</b><br>${esc(v['D' + r])}` };
  });
  let html = await xlsxPage(zip, path, v, { foot: stamp() + (meta.status ? ' · ' + meta.status : '') });
  // 2쪽: 배치도 작업 구간
  if (opt.withMap !== false && form.items.some(i => (i.regions || []).length)) {
    let mapHtml;
    try { mapHtml = `<img src="${await dailyMapPng(form, meta)}" style="width:100%;border:.6pt solid #000" alt="">`; }
    catch (e) { console.warn('배치도 그림 변환 실패 → HTML로 그림', e); mapHtml = await dailyMapHtml(form, meta); }
    html += `<div class="pp-page" style="width:210mm;height:296mm;padding:15mm 10mm"><div style="font-size:15pt;font-weight:700;text-align:center;margin-bottom:4mm">작업 구간 배치도 — ${U.esc(meta.company)} · ${U.esc(meta.date)}</div>${mapHtml}<div style="font-size:9pt;margin-top:3mm">${form.items.filter(i => (i.regions || []).length).map((i, n) => `<div>${form.items.indexOf(i) + 1}. ${U.esc(i.loc)} ${U.esc(i.sub)} — ${U.esc((i.content || '').split('\n')[0])}</div>`).join('')}</div><div class="pp-foot">${stamp()}</div></div>`;
  }
  return go(stage(html), opt.dry);
}
// 그림판(canvas)을 못 쓰는 PC용: 배치도 그림 위에 구간 상자를 겹쳐 그림(인쇄 결과는 같음)
async function dailyMapHtml(form, meta) {
  const img = await SP.mapImage();
  const box = form.items.map((it, i) => { const hi = SP.Risk.item(it, meta.company, meta.date).hi.length, c = hi ? '#d93025' : SP.COLORS[i % 10];
    return (it.regions || []).map(r => `<div style="position:absolute;left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%;box-sizing:border-box;border:${hi ? 2.4 : 1.6}pt solid ${c};background:${hi ? 'rgba(217,48,37,.25)' : 'rgba(255,255,255,.15)'}"><span style="position:absolute;left:0;top:0;background:${c};color:#fff;font:700 9pt sans-serif;padding:0 3pt">${i + 1}${hi ? ' 상등급' : ''}</span></div>`).join(''); }).join('');
  return `<div style="position:relative;border:.6pt solid #000;line-height:0"><img src="${img.src}" style="width:100%;display:block" alt="">${box}</div>`;
}
async function dailyMapPng(form, meta, w = 1400) {
  const img = await SP.mapImage();
  const h = Math.round(w * img.naturalHeight / img.naturalWidth), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), X = v => v / 100 * w, Y = v => v / 100 * h;
  g.drawImage(img, 0, 0, w, h); g.font = 'bold 30px sans-serif';
  form.items.forEach((it, i) => {
    const hi = SP.Risk.item(it, meta.company, meta.date).hi.length, c = hi ? '#d93025' : SP.COLORS[i % 10];
    (it.regions || []).forEach(r => { g.lineWidth = hi ? 8 : 5; g.strokeStyle = c; g.fillStyle = hi ? 'rgba(217,48,37,.25)' : 'rgba(255,255,255,.15)'; g.fillRect(X(r.x), Y(r.y), X(r.w), Y(r.h)); g.strokeRect(X(r.x), Y(r.y), X(r.w), Y(r.h)); const lb = (i + 1) + (hi ? ' 상등급' : ''); const tw = g.measureText(lb).width + 20; g.fillStyle = c; g.fillRect(X(r.x), Y(r.y), tw, 40); g.fillStyle = '#fff'; g.fillText(lb, X(r.x) + 10, Y(r.y) + 30); });
  });
  return cv.toDataURL('image/jpeg', 0.85);
}

/* ── 작업(변경)계획서 인쇄 ── */
async function printEquip(form, meta, opt = {}) {
  if (!window.JSZip) throw new Error('인쇄 도구를 불러오지 못했습니다');
  const zip = await JSZip.loadAsync(await SP.loadTemplate('equip.pptx'));
  const v = SP.equipCells(form, meta);
  const rk = SP.Risk.equip(form, meta.company, meta.date);
  if (rk.hi.length) v['4,2'] = { html: `${esc(form.machine)} <b class="rkp">■상등급</b>` };
  const images = {};
  try { const png = await SP.planPng(form); if (png) images['image6.png'] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); }); } catch (e) { console.warn(e); }
  // 양식 파일에 들어 있는 예시 서명 그림(image3~5)은 빼고 작업계획도(image6)만 씀
  const html = await pptxPage(zip, 'ppt/slides/slide1.xml', v, { images, onlyImages: ['image6.png'], foot: stamp() + (meta.status ? ' · ' + meta.status : '') });
  return go(stage(html), opt.dry);
}

SP.printDaily = printDaily; SP.printEquip = printEquip; SP.xlsxPage = xlsxPage; SP.pptxPage = pptxPage;
})();
