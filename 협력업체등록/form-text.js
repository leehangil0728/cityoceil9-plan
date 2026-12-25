/* 시티오씨엘9단지 Safety Work Plan — 당사 ‘양식 문구’ 탭(현장 요청 2026-12-10)
   명일 안전작업계획서 양식의 고정 글(맨 위 제목·칸 제목·투입 장비 비고·비상시 대응체계 글상자 등)을 당사가 직접 고침.
   원본 양식 파일은 그대로 두고, 인쇄·엑셀 내려받기 때 여기 글로 바꿔 넣음(common.js FormText).
   저장: hirisk/formText = { daily: [{ f: 원래 글, t: 바꿀 글 }], at, by } — 기본 바꿈(DAILY_SUBS)과 다른 것만 저장 */
(function () {
'use strict';
const { U, DB, FormText } = SP;
let list = null, loading = null, err = '', edits = {}, watching = false, bound = null;

async function load(rerender) {
  if (list || loading) return;
  loading = (async () => {
    try {
      const zip = await JSZip.loadAsync(await SP.loadTemplate('daily.xlsx'));
      const { path } = await SP.dailySheet(zip);
      list = await SP.dailyTexts(zip, path);
    } catch (e) { err = e.message; list = []; }
    loading = null; rerender();
  })();
}
const cur = f => Object.prototype.hasOwnProperty.call(edits, f) ? edits[f] : FormText.get(f);
const rowsOf = s => Math.min(10, Math.max(1, String(s).split('\n').length));

function render(main, ctx) {
  if (!watching) { watching = true; FormText.watch(() => { if (ctx.isOn()) ctx.rerender(); }); }
  load(ctx.rerender);
  if (bound !== main) { bound = main; main.addEventListener('input', e => { const t = e.target.closest('[data-ft]'); if (t && list) edits[list[+t.dataset.ft].f] = t.value; }); }
  const m = FormText.meta, n = Object.keys(edits).filter(f => edits[f] !== FormText.get(f)).length;
  main.innerHTML = `<div class="card"><h2>양식 문구 <small>명일 안전작업계획서 · 인쇄와 엑셀 내려받기에 들어가는 고정 글</small></h2>
    <p class="hint" style="margin:0 0 8px">양식의 제목·칸 제목·비고·비상연락처처럼 업체가 적지 않는 글을 여기서 고칩니다. 원본 양식 파일은 그대로 두고 인쇄할 때 이 글로 바꿔 찍으며, 저장하면 업체 화면에도 바로 적용됩니다.
    칸 크기는 그대로라 글이 길어지면 글자가 작게 찍힙니다 — 고친 뒤 <b>미리보기</b>로 확인하세요. 여러 줄은 줄바꿈(Enter)으로 나눕니다.</p>
    ${m && m.at ? `<p class="mut" style="margin:0 0 8px">마지막 저장: ${new Date(m.at).toLocaleString('ko-KR')}${m.by ? ' · ' + U.esc(m.by) : ''}</p>` : ''}
    ${!list ? '<p class="mut">양식 파일을 읽는 중…</p>' : err ? `<p class="warn">양식 파일을 읽지 못했습니다: ${U.esc(err)}</p>` : `
    <table class="t"><thead><tr><th style="width:80px">위치</th><th style="width:34%">원래 양식 글</th><th>인쇄에 쓸 글</th><th style="width:90px"></th></tr></thead><tbody>
    ${list.map((x, i) => { const v = cur(x.f), ch = v !== x.f; return `<tr><td class="mut">${U.esc(x.where)}</td><td style="white-space:pre-wrap;color:#667085;font-size:12.5px">${U.esc(x.f)}</td>
      <td><textarea data-ft="${i}" rows="${rowsOf(v)}" style="width:100%;font:inherit;${ch ? 'background:#fffbea;border-color:#e0b400' : ''}">${U.esc(v)}</textarea></td>
      <td>${ch ? `<button class="sm" data-ftorig="${i}" title="원래 양식 글로 되돌림">원래대로</button>` : ''}</td></tr>`; }).join('')}
    </tbody></table>
    <div class="btns"><span class="mut" style="align-self:center">${n ? `저장 안 한 수정 ${n}건` : ''}</span><button data-ftprev="1">미리보기</button><button class="pri" data-ftsave="1">저장</button></div>`}</div>`;
}

function sample() {
  return SP.normDaily({ workType: '토목', writer: '홍길동', chief: '홍길동', items: [{ loc: '905동', sub: '예시 공종', content: '미리보기용 예시 작업', measure: '예시 안전대책', workers: 3, leader: '홍길동' }],
    staff: [{ role: '소장', name: '홍길동', phone: '010-0000-0000', duty: '예시 담당업무' }], equip: [{ name: '굴착기 06W', count: 1, newCount: 0, plan: 'YES', docs: 'YES', ndt: 'NO' }] });
}
function mapNow() { const out = {}; (list || []).forEach(x => { out[x.f] = cur(x.f); }); return out; }

async function click(e, ctx) {
  const b = e.target.closest('[data-ftsave],[data-ftprev],[data-ftorig]'); if (!b || !list) return false;
  if (b.dataset.ftorig != null) { const x = list[+b.dataset.ftorig]; edits[x.f] = x.f; ctx.rerender(); return true; }
  if (b.dataset.ftprev) { U.toast('미리보기를 준비합니다…'); await SP.printDaily(sample(), { company: '(미리보기)', date: U.addDays(U.iso(new Date()), 1), status: '양식 문구 미리보기' }, { textMap: mapNow() }); return true; }
  // 저장: 기본 바꿈 결과와 다른 것만 남김(기본으로 충분한 글은 저장하지 않음)
  const arr = list.map(x => ({ f: x.f, t: cur(x.f) })).filter(x => x.t !== FormText.base(x.f));
  await DB.set('hirisk/formText', { daily: arr.length ? arr : null, at: Date.now(), by: (ctx.me && ctx.me.name) || '' });
  edits = {}; U.toast('양식 문구를 저장했습니다 — 업체 인쇄에도 바로 적용됩니다'); ctx.rerender(); return true;
}

window.FormTextAdmin = { render, click };
})();
