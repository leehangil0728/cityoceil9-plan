/* 시티오씨엘9단지 Safety Work Plan — 인쇄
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

/* ═════════ 엑셀 도형(DrawingML) → SVG + 글 ═════════
   n: xdr:sp · xdr:cxnSp · xdr:grpSp, b: 놓일 자리 {x,y,w,h}(pt), th: 테마 색, k: 배율, tx: 고정 글 바꾸기 */
const hex2 = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const rgb2 = a => '#' + a.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function hsl(a) { const [r, g, b] = a.map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l]; const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h / 6, s, l]; }
function rgbOf([h, s, l]) { if (!s) return [l * 255, l * 255, l * 255]; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q, f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => v * 255); }
function dmlColor(el, th) {   // el: 색을 담은 요소(solidFill 등)
  const s = el && [...el.children].find(x => /^(srgbClr|schemeClr|sysClr|prstClr|scrgbClr)$/.test(x.localName)); if (!s) return null;
  const SCH = { bg1: th.lt1 || '#ffffff', tx1: th.dk1 || '#000000', bg2: th.lt2 || '#eeece1', tx2: th.dk2 || '#1f497d', lt1: th.lt1, dk1: th.dk1, lt2: th.lt2, dk2: th.dk2, accent1: th.accent1, accent2: th.accent2, accent3: th.accent3, accent4: th.accent4, accent5: th.accent5, accent6: th.accent6, hlink: th.hlink, folHlink: th.folHlink };
  const v = s.getAttribute('val'); let c = s.localName === 'srgbClr' ? '#' + v : s.localName === 'schemeClr' ? SCH[v] || '#000000' : s.localName === 'sysClr' ? '#' + (s.getAttribute('lastClr') || '000000') : s.localName === 'scrgbClr' ? rgb2(['r', 'g', 'b'].map(k => +s.getAttribute(k) / 100000 * 255)) : ({ white: '#ffffff', black: '#000000' })[v] || '#000000';
  let a = hex2(c), alpha = 1;
  [...s.children].forEach(m => { const x = +m.getAttribute('val') / 100000;
    if (m.localName === 'shade') a = a.map(v => v * x); else if (m.localName === 'tint') a = a.map(v => v * x + 255 * (1 - x));
    else if (m.localName === 'lumMod') { const q = hsl(a); q[2] *= x; a = rgbOf(q); } else if (m.localName === 'lumOff') { const q = hsl(a); q[2] = Math.min(1, q[2] + x); a = rgbOf(q); }
    else if (m.localName === 'satMod') { const q = hsl(a); q[1] = Math.min(1, q[1] * x); a = rgbOf(q); } else if (m.localName === 'alpha') alpha = x; });
  return { c: rgb2(a), a: alpha };
}
function drawShape(n, b, th, k, tx, o = {}) {
  const spPr = c1(n, 'spPr') || c1(n, 'grpSpPr'), xf = c1(spPr, 'xfrm'), off = c1(xf, 'off'), ext = c1(xf, 'ext');
  if (n.localName === 'grpSp') {   // 묶음: 안쪽 도형 위치를 묶음 상자에 맞춰 옮김
    const co = c1(xf, 'chOff'), ce = c1(xf, 'chExt'), ox = +at(co, 'x', 0), oy = +at(co, 'y', 0), cw = +at(ce, 'cx', 1) || 1, chh = +at(ce, 'cy', 1) || 1;
    return [...n.children].filter(x => /^(sp|cxnSp|grpSp)$/.test(x.localName)).map(x => { const xx = c1(c1(x, 'spPr') || c1(x, 'grpSpPr'), 'xfrm'), o = c1(xx, 'off'), e = c1(xx, 'ext'); return drawShape(x, { x: b.x + (+at(o, 'x', 0) - ox) / cw * b.w, y: b.y + (+at(o, 'y', 0) - oy) / chh * b.h, w: +at(e, 'cx', 0) / cw * b.w, h: +at(e, 'cy', 0) / chh * b.h }, th, k, tx); }).join('');
  }
  const st = c1(n, 'style'), W = Math.max(b.w, .5), H = Math.max(b.h, .5);
  const ref = (nm) => { const r = c1(st, nm); return r && +at(r, 'idx', 0) > 0 ? dmlColor(r, th) : null; };
  // 채우기·테두리
  let fill = null; if (c1(spPr, 'solidFill')) fill = dmlColor(c1(spPr, 'solidFill'), th); else if (c1(spPr, 'gradFill')) { const g = deep(c1(spPr, 'gradFill'), 'gs')[0]; fill = g ? dmlColor(g, th) : null; } else if (!c1(spPr, 'noFill')) fill = ref('fillRef');
  const ln = c1(spPr, 'ln'); let stroke = null, sw = 0, dash = '';
  if (ln && c1(ln, 'noFill')) stroke = null; else if (ln && c1(ln, 'solidFill')) stroke = dmlColor(c1(ln, 'solidFill'), th); else stroke = ref('lnRef');
  if (stroke) { sw = Math.max((+at(ln, 'w', 9525)) / EMU_PT * k, .35); const pd = at(c1(ln, 'prstDash'), 'val', 'solid'); if (pd !== 'solid') dash = `stroke-dasharray="${/dot/i.test(pd) ? `${sw} ${sw * 2}` : `${sw * 4} ${sw * 3}`}"`; }
  // 모양
  const prst = at(c1(spPr, 'prstGeom'), 'prst', ''), cg = c1(spPr, 'custGeom'), fh = at(xf, 'flipH', '0') === '1', fv = at(xf, 'flipV', '0') === '1', rot = +at(xf, 'rot', 0) / 60000;
  const ecx = +at(ext, 'cx', 0) || 1, ecy = +at(ext, 'cy', 0) || 1;
  const paint = `fill="${fill ? fill.c : 'none'}"${fill && fill.a < 1 ? ` fill-opacity="${fill.a}"` : ''} stroke="${stroke ? stroke.c : 'none'}" stroke-width="${sw.toFixed(2)}" ${dash} stroke-linejoin="round"`;
  let g = '';
  if (cg) {
    let d = ''; deep(cg, 'path').forEach(pth => { const pw = +at(pth, 'w', 0) || ecx, ph = +at(pth, 'h', 0) || ecy, P = q => `${(+q.getAttribute('x') / pw * W).toFixed(2)},${(+q.getAttribute('y') / ph * H).toFixed(2)}`;
      [...pth.children].forEach(c => { const q = ch(c, 'pt'); if (q.some(x => isNaN(+x.getAttribute('x')) || isNaN(+x.getAttribute('y')))) return; d += c.localName === 'moveTo' ? 'M' + P(q[0]) : c.localName === 'lnTo' ? 'L' + P(q[0]) : c.localName === 'cubicBezTo' ? 'C' + q.map(P).join(' ') : c.localName === 'quadBezTo' ? 'Q' + q.map(P).join(' ') : c.localName === 'close' ? 'Z' : ''; }); });
    if (d) g = `<path d="${d}" ${paint}/>`;
  } else if (/line|Connector/i.test(prst) || n.localName === 'cxnSp') {
    const mk = e => { const t = at(e, 'type', 'none'); return t !== 'none'; }, he = mk(c1(ln, 'headEnd')), te = mk(c1(ln, 'tailEnd')), col = stroke ? stroke.c : '#000';
    const id = 'ar' + Math.random().toString(36).slice(2, 8);
    g = `${he || te ? `<defs><marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" fill="${col}"/></marker></defs>` : ''}<line x1="0" y1="0" x2="${+at(ext, 'cx', 0) ? W : 0}" y2="${+at(ext, 'cy', 0) ? H : 0}" stroke="${col}" stroke-width="${(sw || .6).toFixed(2)}" ${dash}${he ? ` marker-start="url(#${id})"` : ''}${te ? ` marker-end="url(#${id})"` : ''}/>`;
  } else if (prst === 'roundRect') { const adj = deep(c1(spPr, 'prstGeom'), 'gd').find(x => x.getAttribute('name') === 'adj'), r = Math.min(W, H) * (adj ? +String(adj.getAttribute('fmla')).replace(/\D+/g, '') / 100000 : .16667); g = `<rect x="0" y="0" width="${W}" height="${H}" rx="${r.toFixed(2)}" ${paint}/>`; }
  else if (prst === 'ellipse' || prst === 'flowChartConnector') g = `<ellipse cx="${W / 2}" cy="${H / 2}" rx="${W / 2}" ry="${H / 2}" ${paint}/>`;
  else if (fill || stroke) g = `<rect x="0" y="0" width="${W}" height="${H}" ${paint}/>`;
  const tf = [rot ? `rotate(${rot} ${W / 2} ${H / 2})` : '', fh || fv ? `translate(${fh ? W : 0} ${fv ? H : 0}) scale(${fh ? -1 : 1} ${fv ? -1 : 1})` : ''].filter(Boolean).join(' ');
  const svg = g ? `<svg style="position:absolute;left:0;top:0;width:${W}pt;height:${H}pt;overflow:visible" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><g${tf ? ` transform="${tf}"` : ''}>${g}</g></svg>` : '';
  // 글
  const body = c1(n, 'txBody'); let text = '';
  if (body && deep(body, 't').some(t => t.textContent.trim())) {
    const bp = c1(body, 'bodyPr'), ins = (a, d) => o.center ? 0 : (+at(bp, a, d)) / EMU_PT * k, anc = o.center ? 'center' : { ctr: 'center', b: 'flex-end' }[at(bp, 'anchor', 't')] || 'flex-start', nowrap = at(bp, 'wrap', 'square') === 'none';
    const fcol = (() => { const fr = c1(st, 'fontRef'); return fr ? dmlColor(fr, th) : null; })();
    const def = deep(c1(body, 'lstStyle'), 'defRPr')[0];
    const runCss = pr => { const sz = +at(pr, 'sz', 0) || +at(def, 'sz', 0) || 1100, cl = pr && c1(pr, 'solidFill') ? dmlColor(c1(pr, 'solidFill'), th) : fcol, ea = at(c1(pr, 'ea'), 'typeface', '') || at(c1(pr, 'latin'), 'typeface', '');
      return `font-size:${(sz / 100 * k).toFixed(2)}pt;${at(pr, 'b', '0') === '1' ? 'font-weight:700;' : ''}${at(pr, 'i', '0') === '1' ? 'font-style:italic;' : ''}${cl && cl.c.toLowerCase() !== '#000000' ? 'color:' + cl.c + ';' : ''}${ea && !/^\+/.test(ea) ? `font-family:"${ea}","Malgun Gothic","맑은 고딕",sans-serif;` : ''}`; };
    const paras = ch(body, 'p').map(pp => {
      const runs = ch(pp, 'r'), raw = runs.map(r => deep(r, 't').map(t => t.textContent).join('')).join(''), now = tx(raw), al = o.center ? 'center' : { ctr: 'center', r: 'right', just: 'justify' }[at(c1(pp, 'pPr'), 'algn', 'l')] || 'left';
      const inner = !raw ? `<span style="${runCss(c1(pp, 'endParaRPr'))}">&nbsp;</span>` : now !== raw ? `<span style="${runCss(c1(runs[0], 'rPr'))}">${esc(now)}</span>` : runs.map(r => `<span style="${runCss(c1(r, 'rPr'))}">${esc(deep(r, 't').map(t => t.textContent).join(''))}</span>`).join('');
      return `<div style="text-align:${al};line-height:1.2;font-size:1px">${inner}</div>`; }).join('');
    text = `<div style="position:absolute;left:0;top:0;width:${W}pt;height:${H}pt;box-sizing:border-box;padding:${ins('tIns', 45720).toFixed(2)}pt ${ins('rIns', 91440).toFixed(2)}pt ${ins('bIns', 45720).toFixed(2)}pt ${ins('lIns', 91440).toFixed(2)}pt;display:flex;flex-direction:column;justify-content:${anc};${nowrap ? 'white-space:nowrap;' : ''}">${paras}</div>`;
  }
  if (!svg && !text) return '';
  return `<div class="xs xd" style="left:${b.x}pt;top:${b.y}pt;width:${W}pt;height:${H}pt;padding:0">${svg}${text}</div>`;
}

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
  const tx = s => s && opt.text ? opt.text(s) : s;   // 양식 고정 글 바꾸기(SP.FormText)
  let rows = {}, cells = {};
  ch(c1(W, 'sheetData'), 'row').forEach(r => {
    const rn = +r.getAttribute('r'); rows[rn] = { ht: r.getAttribute('hidden') === '1' ? 0 : +at(r, 'ht', defH), s: r.getAttribute('s') };
    ch(r, 'c').forEach(c => { const t = c.getAttribute('t'), v = c1(c, 'v'); let txt = ''; if (t === 's' && v) txt = strs[+v.textContent] || ''; else if (t === 'inlineStr') txt = deep(c, 't').map(x => x.textContent).join(''); else if (v) txt = v.textContent; cells[c.getAttribute('r')] = { s: c.getAttribute('s'), txt }; });
  });
  let merges = deep(W, 'mergeCell').map(m => { const [a, b] = m.getAttribute('ref').split(':'); return { r1: rown(a), c1: num(a), r2: rown(b || a), c2: num(b || a) }; });
  // 줄 늘이고 줄이기(opt.rowsOut[i] = 출력 i+1번째 줄이 본뜰 원본 줄): 줄 모양·칸 합치기를 그대로 복사, 여러 줄 합친 칸은 해당 출력 줄 전체로
  let o2r = null;
  if (opt.rowsOut) {
    const map = opt.rowsOut, nr = {}, nc = {}, nm = [];
    map.forEach((s, i) => { if (rows[s]) nr[i + 1] = rows[s]; });
    Object.entries(cells).forEach(([ref, c]) => { const s = rown(ref), col = ref.replace(/\d+/g, ''); map.forEach((x, i) => { if (x === s) nc[col + (i + 1)] = c; }); });
    merges.forEach(m => { const outs = []; map.forEach((x, i) => { if (x >= m.r1 && x <= m.r2) outs.push(i + 1); }); if (!outs.length) return; if (m.r1 === m.r2) outs.forEach(o => nm.push({ ...m, r1: o, r2: o })); else nm.push({ ...m, r1: Math.min(...outs), r2: Math.max(...outs) }); });
    rows = nr; cells = nc; merges = nm;
    o2r = s => { const i = map.findIndex(x => x >= s); return i < 0 ? map.length + 1 : i + 1; };   // 원본 줄 → 출력 줄(글상자 위치용)
  }
  // 쓰는 범위: 글자·병합이 있는 칸
  let r2 = 1, cA = 999, cB = 1;
  const touch = (r, c) => { r2 = Math.max(r2, r); cA = Math.min(cA, c); cB = Math.max(cB, c); };
  Object.entries(cells).forEach(([ref, c]) => { if (c.txt !== '') touch(rown(ref), num(ref)); });
  merges.forEach(m => { touch(m.r2, m.c1); touch(m.r2, m.c2); });
  Object.keys(values).forEach(ref => touch(rown(ref), num(ref)));
  const widen = opt.widen || {};   // 열 너비 배율(예: { B: 1.18 }) — 글자가 칸에 붙는 열을 조금 넓힘
  const cw = c => (colW[c] != null ? colW[c] : defW), wpt = c => (cw(c) ? (Math.trunc(cw(c) * 7 + 5)) * 0.75 : 0) * (widen[L(c)] || 1);  // 글자 너비 → pt
  const rh = r => rows[r] ? rows[r].ht : defH;
  // A4 한 장에 맞추기(여백은 양식의 인쇄 설정)
  // A4(595×842pt)에서 사방 7mm(≈19.8pt)를 뺀 안전 영역에 맞춤 — 가운데 정렬은 stage()의 시트가 함
  const availW = 595.3 - 2 * 19.85, availH = 840.5 - 2 * 19.85;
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
      const val = values[ref] !== undefined ? values[ref] : tx((cells[ref] || {}).txt || '');
      const isNum = typeof val === 'number' || (/^-?\d+(\.\d+)?$/.test(String(val)) && !(values[ref] !== undefined && typeof values[ref] === 'string'));
      // 테두리 없는 칸(현장명·작업일처럼 옆 빈칸으로 글이 이어지는 칸)은 원래 정렬 그대로 두고 글자도 줄이지 않음
      const nb = !(x.bd.left || xr.bd.right);   // 좌우 테두리가 없으면 글이 옆으로 이어지는 칸
      const al = opt.center && !nb ? 'center' : { center: 'center', centerContinuous: 'center', right: 'right', left: 'left', distributed: 'center', justify: 'justify', fill: 'left' }[x.h] || (isNum ? 'right' : 'left');
      const va = opt.center && !nb ? 'center' : { center: 'center', top: 'flex-start', bottom: 'flex-end', distributed: 'center', justify: 'center' }[x.v] || 'flex-end';
      const st = [x.bd.left && 'border-left:' + x.bd.left, x.bd.top && 'border-top:' + x.bd.top, xr.bd.right && 'border-right:' + xr.bd.right, xb.bd.bottom && 'border-bottom:' + xb.bd.bottom, x.fill && 'background:' + x.fill].filter(Boolean).join(';');
      // 양식의 '입력 예시'용 연회색 글자는, 값을 채운 칸에서는 검정으로(읽기 쉽게)
      const light = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) > 140; };
      const fcol = x.f.color && x.f.color.toLowerCase() !== '#000000' && !(values[ref] !== undefined && light(x.f.color)) ? x.f.color : null;
      const fs = `font-size:${(x.f.sz * k).toFixed(2)}pt;${x.f.b ? 'font-weight:700;' : ''}${x.f.i ? 'font-style:italic;' : ''}${x.f.u ? 'text-decoration:underline;' : ''}${fcol ? 'color:' + fcol + ';' : ''}`;
      const body = val && typeof val === 'object' ? val.html : esc(val);
      const wrap = x.wrap || /\n/.test(String(val && val.html || val)) || (values[ref] !== undefined && m);
      h += `<td${m ? ` rowspan="${m.r2 - m.r1 + 1}" colspan="${m.c2 - m.c1 + 1}"` : ''} style="${st}"><div class="xc${wrap ? ' w' : ''}${nb ? ' nb' : ''}" style="height:${(hh * k - 1).toFixed(2)}pt;justify-content:${va};text-align:${al};${fs}">${body ? `<span>${body}</span>` : ''}</div></td>`;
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
      const pos = a => { const f = c1(a, 'from'), t = c1(a, 'to'), g0 = (e, n) => +(c1(e, n) || { textContent: 0 }).textContent, g = (e, n) => n === 'row' && o2r ? o2r(g0(e, n) + 1) - 1 : g0(e, n);
        const x = colX(g(f, 'col'), g(f, 'colOff')), y = rowY(g(f, 'row'), g(f, 'rowOff'));
        if (t) return { x, y, w: colX(g(t, 'col'), g(t, 'colOff')) - x, h: rowY(g(t, 'row'), g(t, 'rowOff')) - y };
        const e = c1(a, 'ext'); return { x, y, w: +at(e, 'cx', 0) / EMU_PT * k, h: +at(e, 'cy', 0) / EMU_PT * k }; };
      // 엑셀 도형을 원본처럼 그림(현장 요청 2026-12-10: 비상시 대응체계 그림): 자유형·둥근 상자·선의 모양, 채우기·테두리 색(테마 색 포함), 글꼴·굵기·색
      const items = [];
      [...dx.documentElement.children].forEach(a => { if (/Anchor$/.test(a.localName)) { const p = pos(a); [...a.children].filter(n => /^(sp|cxnSp|grpSp)$/.test(n.localName)).forEach(n => items.push({ n, p })); } });
      // 원(도넛) 안에 놓인 글상자(‘현장사무실’)는 원의 정가운데로 맞춤(현장 요청)
      const ring = items.find(x => /도넛|donut/i.test(at(deep(x.n, 'cNvPr')[0], 'name', '')));
      items.forEach(({ n, p }) => {
        const hasTx = deep(n, 't').some(t => t.textContent.trim()), cx = p.x + p.w / 2, cy = p.y + p.h / 2;
        const inRing = ring && n !== ring.n && hasTx && cx > ring.p.x && cx < ring.p.x + ring.p.w && cy > ring.p.y && cy < ring.p.y + ring.p.h;
        shapes += drawShape(n, inRing ? ring.p : p, th, k, tx, inRing ? { center: true } : {});
      });
    }
  }
  return `<div class="pp-page" style="width:${(natW * k + 2).toFixed(1)}pt;padding:1pt"><div class="pp-wrap" style="position:relative;width:${(natW * k).toFixed(1)}pt">${h}${shapes}</div>${opt.foot ? `<div class="pp-foot">${opt.foot}</div>` : ''}</div>`;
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
      if (n.localName === 'pic') { const b = deep(n, 'blip')[0]; if (opt.onlyImages && b && !opt.onlyImages.includes((rels[b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')] || '').split('/').pop())) continue; const u = b ? await imgUrl(b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')) : ''; if (u) { const nm = b ? (rels[b.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed')] || '').split('/').pop() : ''; out += `<img class="ps"${opt.images && opt.images[nm] ? ` data-fit="${opt.fitMode || 1}"` : ''} src="${u}" style="${pos}" alt="">`; } continue; }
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
#__print table.pt td{overflow:hidden;word-break:keep-all;overflow-wrap:anywhere;font-size:1px}
#__print.fitm table.pt td{letter-spacing:.4px}
#__print .rkp{color:#d00;font-weight:700}
#__print .pp-sheet{position:relative;width:210mm;height:296.5mm;overflow:hidden;background:#fff;box-sizing:border-box}
#__print .pp-foot{position:absolute;left:8mm;right:8mm;bottom:2.2mm;font-size:5.5pt;color:#888;text-align:right}
@page{size:A4 portrait;margin:0}`;
function stage(html) {
  let st = document.getElementById('__printcss'); if (!st) { st = document.createElement('style'); st.id = '__printcss'; st.textContent = CSS; document.head.appendChild(st); }
  let box = document.getElementById('__print'); if (!box) { box = document.createElement('div'); box.id = '__print'; document.body.appendChild(box); }
  box.innerHTML = html;
  // 칸보다 글이 길면 글자를 줄여서 칸 안에 맞춤
  box.querySelectorAll('.xc.w, table.pt td, div.xs').forEach(el => { let n = 0; const cs = el.querySelectorAll('span, div[style*="font-size"]'); while ((el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) && n++ < 14) cs.forEach(s => { const f = parseFloat(getComputedStyle(s).fontSize); if (f > 5) s.style.fontSize = (f * 0.9) + 'px'; }); });
  // 한 줄 칸(줄바꿈 없음)도 칸보다 길면 글자를 줄임 — 옆 칸으로 넘쳐 겹치지 않게, 칸 양옆에 폭의 약 10% 여유
  // (글자 묶음은 칸 폭만큼 늘어나 있으므로 실제 글자 폭을 따로 잼)
  const textW = s => { const r = document.createRange(); r.selectNodeContents(s); return r.getBoundingClientRect().width; };
  box.querySelectorAll('.xc:not(.w):not(.nb)').forEach(el => { const s = el.querySelector('span'); if (!s) return; let n = 0; const cw = el.getBoundingClientRect().width; while (textW(s) > cw - Math.max(8, cw * 0.1) && n++ < 12) { const f = parseFloat(getComputedStyle(s).fontSize); if (f <= 5) break; s.style.fontSize = (f * 0.92) + 'px'; } });
  // (칸 기본 글자 크기를 1px로 둔 것도 같은 까닭: 글자를 줄여도 칸의 기본 줄 높이 때문에 줄이 늘어나던 것을 막음)
  // 표 칸 글이 양식에 정한 줄 높이보다 길면 줄이 늘어나 표 전체가 아래로 밀리고, 맨 아래 결재 줄이 쪽 밖으로 잘림(현장 요청)
  // → 칸마다 정해진 높이 안에 들도록 위아래 여백·글자를 줄임. 인쇄할 때 글자 폭이 조금 달라져도 넘치지 않게 글자를 약간 넓힌 상태로 잼
  box.classList.add('fitm');
  box.querySelectorAll('table.pt').forEach(t => {
    const hs = [...t.rows].map(r => parseFloat(r.style.height) * 96 / 25.4 || 0);
    t.querySelectorAll('td').forEach(td => {
      const ri = td.parentElement.rowIndex, want = hs.slice(ri, ri + td.rowSpan).reduce((a, b) => a + b, 0); if (!want) return;
      const z = td.getBoundingClientRect().height / td.offsetHeight || 1, cs = () => getComputedStyle(td);
      const tall = () => { const r = document.createRange(); r.selectNodeContents(td); return r.getBoundingClientRect().height / z + parseFloat(cs().paddingTop) + parseFloat(cs().paddingBottom) > want - 1; };
      if (!tall()) return;
      if (!(td.innerText || '').trim()) { td.style.paddingTop = td.style.paddingBottom = '0'; td.querySelectorAll('span').forEach(s => { s.style.fontSize = '1px'; }); td.querySelectorAll('div').forEach(d => { d.style.lineHeight = '1'; }); return; }
      td.style.paddingTop = Math.min(parseFloat(cs().paddingTop), 1.5) + 'px'; td.style.paddingBottom = Math.min(parseFloat(cs().paddingBottom), 1.5) + 'px';
      const ss = td.querySelectorAll('span'); let n = 0;
      while (tall() && n++ < 16) ss.forEach(s => { const f = parseFloat(getComputedStyle(s).fontSize); if (f > 5) s.style.fontSize = (f * 0.93) + 'px'; });
    });
  });
  box.classList.remove('fitm');
  // 바꿔 넣은 그림(작업계획도): 그림이 놓인 칸 안으로, 제목·안내 글·범례 상자를 피해서 비율 맞춰 넣음
  box.querySelectorAll('img[data-fit]').forEach(img => {
    const page = img.closest('.pp-page'), pr = page.getBoundingClientRect(), z = pr.width / page.offsetWidth || 1;
    const R = el => { const r = el.getBoundingClientRect(); return { l: (r.left - pr.left) / z, t: (r.top - pr.top) / z, r: (r.right - pr.left) / z, b: (r.bottom - pr.top) / z }; };
    const I = R(img), cx = (I.l + I.r) / 2, cy = (I.t + I.b) / 2, inside = (a, x, y) => a.l <= x && x <= a.r && a.t <= y && y <= a.b;
    // 그림 가운데가 들어 있는 가장 작은 표 칸 = 그림 자리
    const cells = [...page.querySelectorAll('table.pt td')].map(td => ({ td, a: R(td) })).filter(c => inside(c.a, cx, cy)).sort((p, q) => (p.a.r - p.a.l) * (p.a.b - p.a.t) - (q.a.r - q.a.l) * (q.a.b - q.a.t));
    const home = cells[0];
    // 범례 상자([고려사항]·작업위치·작업지휘자·신호수·장비이동경로와 그 기호)를 지워 그림 자리를 넓힘(현장 요청)
    if (home && img.dataset.fit === 'max') {
      const lg = [...page.querySelectorAll('.ps:not(img)')].filter(el => /^\s*(\[?고려사항\]?|작업위치|작업지휘자|신호수|장비\s*이동경로)/.test(el.innerText || '')).map(R).filter(a => inside(home.a, (a.l + a.r) / 2, (a.t + a.b) / 2));
      if (lg.length) {
        const u = { l: Math.min(...lg.map(a => a.l)) - 3, t: Math.min(...lg.map(a => a.t)) - 3, r: Math.max(...lg.map(a => a.r)) + 3, b: Math.max(...lg.map(a => a.b)) + 3 };
        [...page.querySelectorAll('.ps:not(img)')].forEach(el => { const a = R(el); if (inside(u, (a.l + a.r) / 2, (a.t + a.b) / 2)) el.remove(); });
      }
      // 그림 아래 안내 글([작업장소에 따른 위치도…])은 칸 폭 전체에 한 줄로, 칸 맨 아래에 붙임
      [...page.querySelectorAll('.ps:not(img)')].filter(el => /^\s*\[작업장소/.test(el.innerText || '')).forEach(el => {
        const a = R(el); if (!inside(home.a, (a.l + a.r) / 2, (a.t + a.b) / 2)) return;
        Object.assign(el.style, { left: (home.a.l + 2) + 'px', width: (home.a.r - home.a.l - 4) + 'px', whiteSpace: 'nowrap', padding: '0', height: 'auto', justifyContent: 'flex-end' });
        el.querySelectorAll('div').forEach(d => { d.style.textAlign = 'center'; d.style.whiteSpace = 'nowrap'; });
        el.style.top = (home.a.b - 2 - el.offsetHeight) + 'px';
      });
    }
    let box2 = { ...I };
    if (home) box2 = img.dataset.fit === 'max' ? { l: home.a.l + 3, t: home.a.t + 3, r: home.a.r - 3, b: home.a.b - 3 } : { l: Math.max(box2.l, home.a.l + 2), t: Math.max(box2.t, home.a.t + 2), r: Math.min(box2.r, home.a.r - 2), b: Math.min(box2.b, home.a.b - 2) };
    // 겹치는 글·상자는 피함
    const obst = [...page.querySelectorAll('table.pt td, .ps:not(img)')].filter(el => (!home || el !== home.td) && ((el.innerText || '').trim() || el.tagName === 'svg' || /border/.test(el.getAttribute('style') || '')));
    obst.forEach(el => {
      const o = R(el); if (inside(o, cx, cy)) return;   // 그림 자리를 감싸는 큰 칸은 제외
      if (o.r <= box2.l || o.l >= box2.r || o.b <= box2.t || o.t >= box2.b) return;
      // 위·아래·왼·오른쪽 중 그림이 가장 크게 남는 쪽으로 잘라 냄
      const cand = [{ ...box2, t: o.b + 2 }, { ...box2, b: o.t - 2 }, { ...box2, l: o.r + 2 }, { ...box2, r: o.l - 2 }].filter(c => c.r > c.l && c.b > c.t);
      if (!cand.length) return;
      const area = img.dataset.fit === 'max' ? c => (c.r - c.l) * (c.b - c.t) : c => { const w = c.r - c.l, h = c.b - c.t, ar =I.r - I.l ? (I.b - I.t) / (I.r - I.l) : 1; return Math.min(w, h / ar) * Math.min(h, w * ar); };   // 비율 유지했을 때 그림 크기
      box2 = cand.sort((p, q) => area(q) - area(p))[0];
    });
    if (box2.r - box2.l > 40 && box2.b - box2.t > 40) Object.assign(img.style, { left: box2.l + 'px', top: box2.t + 'px', width: (box2.r - box2.l) + 'px', height: (box2.b - box2.t) + 'px' });
    img.style.objectFit = 'contain';
  });
  // 작업(변경)계획서 ‘사전조사’ 제목 줄(현장 요청): 제목은 칸 가운데, ‘※ 해당시 작성’은 줄바꿈 없이 같은 칸 오른쪽 안에(아래 ‘확인’ 칸을 덮지 않게)
  box.querySelectorAll('.pp-page').forEach(page => {
    const td = [...page.querySelectorAll('table.pt td')].find(t => (t.innerText || '').replace(/\s/g, '') === '사전조사'); if (!td) return;
    td.style.textAlign = 'center'; td.querySelectorAll('*').forEach(x => { x.style.textAlign = 'center'; if (getComputedStyle(x).display === 'flex') x.style.alignItems = 'center'; });
    const note = [...page.querySelectorAll('.ps')].find(el => /해당시\s*작성/.test(el.innerText || '')); if (!note) return;
    const wrap = note.offsetParent || page, wr = wrap.getBoundingClientRect(), z = wr.width / wrap.offsetWidth || 1;
    const R = el => { const r = el.getBoundingClientRect(); return { l: (r.left - wr.left) / z, t: (r.top - wr.top) / z, r: (r.right - wr.left) / z, b: (r.bottom - wr.top) / z }; };
    const c = R(td);
    Object.assign(note.style, { whiteSpace: 'nowrap', width: 'auto', height: 'auto', padding: '0 2pt', display: 'block', lineHeight: '1.1' });
    note.querySelectorAll('*').forEach(x => { x.style.whiteSpace = 'nowrap'; x.style.lineHeight = '1.1'; x.style.margin = '0'; x.style.padding = '0'; });
    const maxW = (c.r - c.l) * 0.3; let n = 0;   // 칸의 오른쪽 30% 안(가운데 제목과 겹치지 않게)
    while (note.offsetWidth > maxW && n++ < 12) note.querySelectorAll('span, div').forEach(s => { const f = parseFloat(getComputedStyle(s).fontSize); if (f > 5) s.style.fontSize = (f * 0.9) + 'px'; });
    note.style.left = (c.r - 2 - note.offsetWidth) + 'px';
    note.style.top = (c.t + (c.b - c.t - note.offsetHeight) / 2) + 'px';
  });
  // A4 한 장 = 시트. 프린터가 못 찍는 가장자리(약 4~5mm)를 피하려고 사방 7mm 안쪽에 양식을 통째로 줄여 넣고 정가운데에 둠
  const MM = 96 / 25.4, SW = 210 * MM, SH = 296.5 * MM, M = 7 * MM;
  [...box.children].filter(p => p.classList.contains('pp-page')).forEach(p => {
    const w = p.offsetWidth, h = p.offsetHeight, s = Math.min((SW - 2 * M) / w, (SH - 2 * M) / h, 1);
    const sheet = document.createElement('div'); sheet.className = 'pp-sheet'; box.insertBefore(sheet, p); sheet.appendChild(p);
    const foot = [...p.children].find(c => c.classList.contains('pp-foot')); if (foot) sheet.appendChild(foot);
    Object.assign(p.style, { position: 'absolute', left: ((SW - w * s) / 2) + 'px', top: ((SH - h * s) / 2) + 'px', transform: `scale(${s})`, transformOrigin: '0 0', margin: '0' });
  });
  return box;
}
/* 인쇄 미리보기: 양식을 만드는 데 1~2초 걸려 클릭 직후가 아니게 되면 휴대폰·앱 안 브라우저는 window.print()를 무시함
   → 미리보기를 먼저 띄우고, 그 화면의 [인쇄] 버튼(사용자 클릭)으로 바로 인쇄 */
function preview(box) {
  let bar = document.getElementById('__pvbar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = '__pvbar';
    bar.innerHTML = `<b>인쇄 미리보기</b><span class="pv-hint">A4 세로 · 가장자리 7mm 안쪽에 맞춤 · 인쇄 창에서 배율은 ‘기본(100%)’으로</span><span style="flex:1"></span><button type="button" class="pri" id="__pvgo">🖨 인쇄</button><button type="button" id="__pvx">닫기</button>`;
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
  const { path } = await SP.dailySheet(zip); await SP.signRow(zip, path);
  // 상주 책임자 줄은 적은 만큼, 투입 장비는 5줄 넘으면 늘림 · 작업내용의 상등급·고위험 표시는 넣지 않음(현장 요청 2026-12-10)
  const { v, layout } = SP.dailyCells(form, meta, { grow: true });
  await SP.FormText.ready();
  const text = s => SP.FormText.get(s, opt.textMap);   // 제목·비고·비상연락처 등 고정 글(당사 ‘양식 문구’ 탭)
  // 현장 요청: 모든 글자 가운데 정렬, 협력회사책임자(B)·안전보건책임자(F) 열과
  // 투입 장비의 YES/NO 체크 칸(E 작업계획서·F 장비관련 서류·G 비파괴 검사)을 넓혀 글자가 칸에 붙지 않게
  let html = await xlsxPage(zip, path, v, { center: true, widen: { B: 1.18, E: 1.3, F: 1.3, G: 1.3 }, rowsOut: layout, text, foot: stamp() + (meta.status ? ' · ' + meta.status : '') });
  // 2쪽: 배치도 작업 구간
  // 현장 요청으로 기본은 배치도 쪽 없이 양식 1장만(opt.withMap === true 일 때만 2쪽 배치도)
  if (opt.withMap === true && form.items.some(i => (i.regions || []).length)) {
    let mapHtml;
    try { mapHtml = `<img src="${await dailyMapPng(form, meta)}" style="width:100%;border:.6pt solid #000" alt="">`; }
    catch (e) { console.warn('배치도 그림 변환 실패 → HTML로 그림', e); mapHtml = await dailyMapHtml(form, meta); }
    html += `<div class="pp-page" style="width:210mm;height:296mm;padding:15mm 10mm"><div style="font-size:15pt;font-weight:700;text-align:center;margin-bottom:4mm">작업 구간 배치도 — ${U.esc(meta.company)} · ${U.esc(meta.date)}</div>${mapHtml}<div style="font-size:9pt;margin-top:3mm">${form.items.filter(i => (i.regions || []).length).map((i, n) => `<div>${form.items.indexOf(i) + 1}. ${U.esc(i.loc)} ${U.esc(i.sub)} — ${U.esc((i.content || '').split('\n')[0])}</div>`).join('')}</div><div class="pp-foot">${stamp()}</div></div>`;
  }
  return go(stage(html), opt.dry);
}
// 그림판(canvas)을 못 쓰는 PC용: 배치도 그림 위에 구간 상자를 겹쳐 그림(인쇄 결과는 같음)
async function dailyMapHtml(form, meta) {
  const img = await SP.mapImage(SP.MapV.kOf(form.mapK, meta.date));   // 이 계획서가 고른 배치도(동 배치도·전경사진)
  const box = form.items.map((it, i) => { const hi = SP.Risk.item(it, meta.company, meta.date).hi.length, c = hi ? '#d93025' : SP.COLORS[i % 10];
    return (it.regions || []).map(r => `<div style="position:absolute;left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%;box-sizing:border-box;border:${hi ? 2.4 : 1.6}pt solid ${c};background:${hi ? 'rgba(217,48,37,.25)' : 'rgba(255,255,255,.15)'}"><span style="position:absolute;left:0;top:0;background:${c};color:#fff;font:700 9pt sans-serif;padding:0 3pt">${i + 1}${hi ? ' 상등급' : ''}</span></div>`).join(''); }).join('');
  return `<div style="position:relative;border:.6pt solid #000;line-height:0"><img src="${img.src}" style="width:100%;display:block" alt="">${box}</div>`;
}
async function dailyMapPng(form, meta, w = 1400) {
  const img = await SP.mapImage(SP.MapV.kOf(form.mapK, meta.date));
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
  const v = SP.equipCells(form, meta);   // 건설기계명 옆 ‘■상등급’ 표시는 넣지 않음(현장 요청)
  const images = {};
  try { const png = await SP.planPng(form); if (png) images['image6.png'] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); }); } catch (e) { console.warn(e); }
  // 양식 파일에 들어 있는 예시 서명 그림(image3~5)은 빼고 작업계획도(image6)만 씀
  const html = await pptxPage(zip, 'ppt/slides/slide1.xml', v, { images, onlyImages: ['image6.png'], fitMode: 'max', foot: stamp() + (meta.status ? ' · ' + meta.status : '') });
  const box = stage(html);
  // 양식 범례를 지워 넓어진 칸에 맞춰 다시 그림
  const im = box.querySelector('img[data-fit]');
  if (im && parseFloat(im.style.height) > 0) {
    try { const a = parseFloat(im.style.width) / parseFloat(im.style.height), png = await SP.planSheet(form, a);   // 현장 요청: 배치도 전체를 칸 높이에 꽉 차게 + 오른쪽 빈 자리에 색깔별 담당자
      im.src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); }); } catch (e) { console.warn('작업계획도 확대 실패', e); }
  }
  return go(box, opt.dry);
}

/* ── 작업(변경)계획서 여러 장 한번에 인쇄(업체 요청): list = [{ form, meta }] → 장마다 A4 1장 ── */
async function printEquipMany(list, opt = {}) {
  if (!window.JSZip) throw new Error('인쇄 도구를 불러오지 못했습니다');
  if (!list.length) throw new Error('인쇄할 계획서가 없습니다');
  const buf = await SP.loadTemplate('equip.pptx'); let html = '';
  for (const { form, meta } of list) {
    const zip = await JSZip.loadAsync(buf), v = SP.equipCells(form, meta);   // 건설기계명 옆 ‘■상등급’ 표시 없음(현장 요청)
    const images = {};
    try { const png = await SP.planPng(form); if (png) images['image6.png'] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); }); } catch (e) { console.warn(e); }
    html += await pptxPage(zip, 'ppt/slides/slide1.xml', v, { images, onlyImages: ['image6.png'], fitMode: 'max', foot: stamp() + (meta.status ? ' · ' + meta.status : '') });
  }
  const box = stage(html);
  // 장마다 작업계획도를 크게 다시 그림(1장 인쇄와 같게)
  const pages = [...box.querySelectorAll('.pp-page')];
  for (let i = 0; i < pages.length && i < list.length; i++) {
    const im = pages[i].querySelector('img[data-fit]'); if (!im || !(parseFloat(im.style.height) > 0)) continue;
    try { const png = await SP.planSheet(list[i].form, parseFloat(im.style.width) / parseFloat(im.style.height)); if (png) im.src = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(png); }); } catch (e) { console.warn('작업계획도 확대 실패', e); }
  }
  return go(box, opt.dry);
}

/* 그리는 자리(#__print)가 하나라 한 번에 하나씩만 그림. 화면용 양식은 인쇄 미리보기가 닫힌 뒤에 그림 */
let line = Promise.resolve();
const turn = f => (...a) => { const p = line.then(() => f(...a)); line = p.catch(() => {}); return p; };
const shown = () => { const b = document.getElementById('__print'); return !!b && b.classList.contains('show'); };
/* 당사 화면에 인쇄물과 같은 모양으로 보여 줌: el 안에 작은 창(iframe)으로 넣고 폭에 맞춰 줄임. 같은 내용은 다시 그리지 않음 */
const drawn = new Map();
const drawSheet = turn(async (key, kind, form, meta) => {
  if (drawn.has(key)) return drawn.get(key);
  while (shown()) await new Promise(r => setTimeout(r, 400));
  const h = await (kind === 'daily' ? printDaily : printEquip)(form, meta, { dry: true });
  document.getElementById('__print').innerHTML = '';
  const doc = `<!DOCTYPE html><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden;background:#fff}${CSS}#__print{font-size:16px}#__print .pp-foot{display:none}</style><div id="__print">${h}</div>`;
  drawn.set(key, doc); if (drawn.size > 12) drawn.delete(drawn.keys().next().value);
  return doc;
});
async function paper(el, kind, form, meta) {
  if (!el) return;
  const key = JSON.stringify([kind, form, meta, SP.FormText.over]); el.dataset.key = key;
  const put = doc => {
    if (!el.isConnected || el.dataset.key !== key) return;
    const f = document.createElement('iframe'); f.setAttribute('sandbox', ''); f.title = '작성된 양식(인쇄 모양)'; f.srcdoc = doc;
    el.replaceChildren(f); const fit = () => { f.style.transform = `scale(${el.clientWidth / 794})`; }; fit(); new ResizeObserver(fit).observe(el);
  };
  if (drawn.has(key)) return put(drawn.get(key));
  el.innerHTML = '<p class="mut">양식을 그리는 중…</p>';
  try { put(await drawSheet(key, kind, form, meta)); } catch (e) { if (el.isConnected) el.innerHTML = '<p class="mut"></p>', el.firstChild.textContent = '양식을 그리지 못했습니다: ' + e.message; }
}
SP.paper = paper; SP.printDaily = turn(printDaily); SP.printEquip = turn(printEquip); SP.printEquipMany = turn(printEquipMany); SP.xlsxPage = xlsxPage; SP.pptxPage = pptxPage;
})();
