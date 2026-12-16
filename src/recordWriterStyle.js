// 생기부 작성 화면의 색·테두리 규칙(학급담임·교과담임·점검·봉사활동·동아리·학년 자료 공통)
// 고른 것은 주황, 메뉴와 표는 1px 칸 테두리. 머리 띠(.krw-head)는 uiMode.js에 있어요.
export const RECORD_STYLE = `
:root .krw{--rw-acc:#c2410c;--rw-tint:#fff1e8;--rw-tint-line:#f3c3a5;--rw-line:#e2e5ea;--rw-cell:#d5dae1;--rw-hd:#eef2f7;--rw-ink:#191f28;--rw-soft:#4e5968;--rw-sf:#fff;--rw-sf2:#f4f6f8;--rw-warn:#fffaf0;--rw-warn-line:#eec27e;gap:12px}
:root :is(.krw,.krw .krw-body,.krw :is(.kvc,.kvc-forms,.kcf)){grid-template-columns:minmax(0,1fr)}
:root[data-kd-ui="dark"] .krw{--rw-acc:#ff9a66;--rw-tint:#3a251b;--rw-tint-line:#6f4129;--rw-line:#333943;--rw-cell:#3d4450;--rw-hd:#232a35;--rw-ink:#eef1f6;--rw-soft:#b5bdc9;--rw-sf:#1a1d23;--rw-sf2:#23272f;--rw-warn:#2b2213;--rw-warn-line:#5f4718}

/* 도구 줄 */
:root .krw .krw-bar{gap:8px;padding:8px 10px;box-shadow:none;border-color:var(--rw-line);z-index:8}
:root .krw .krw-views{padding:0;gap:0;background:var(--rw-sf);border:1px solid var(--rw-cell);border-radius:10px;box-shadow:none;overflow:hidden}
:root .krw .krw-views button{min-height:34px;padding:0 11px;font-size:14px;border-radius:0;background:none!important;box-shadow:none!important;color:var(--rw-soft)!important}
:root .krw .krw-views button:hover{background:var(--rw-sf2)!important}
:root .krw .krw-views button+button{border-left:1px solid var(--rw-cell)!important}
:root .krw .krw-views button[aria-pressed="true"]{background:var(--rw-tint)!important;color:var(--rw-acc)!important}
:root .krw .krw-bar .krw-scope{margin-left:6px;white-space:nowrap}
:root .krw .krw-progress{font-size:13px;white-space:nowrap}
:root .krw .krw-progress button{min-height:32px;font-size:13px}
:root .krw .krw-progress button[aria-pressed="true"]{background:var(--rw-tint)!important;border-color:var(--rw-tint-line)!important;color:var(--rw-acc)!important}
:root .krw .krw-filter button:not([aria-pressed="true"],.f-over,.f-issue) .n{background:var(--rw-sf2)!important;color:var(--rw-ink)!important}
:root .krw .krw-filter button[aria-pressed="true"] .n{background:var(--rw-sf)!important;color:var(--rw-acc)!important}
:root .krw .krw-bar .krw-btn.pri,:root .krw .krw-chk-steps .krw-btn.pri,:root .krw .krw-acts .add button{background:#c2410c!important;color:#fff!important;border-color:transparent!important}
:root .krw .krw-bar .krw-btn.pri:disabled{background:var(--rw-sf2)!important;color:var(--rw-soft)!important;opacity:1}
:root .krw .krw-dupbtn{display:inline-flex;align-items:center;gap:5px;min-height:36px;padding:0 11px;border-radius:10px;border:1px solid #eec27e;background:#fff7e6;color:#8a4b00;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap}
:root .krw .krw-dupbtn:hover{border-color:#d99a3a}
:root[data-kd-ui="dark"] .krw .krw-dupbtn{background:#33270f!important;border-color:#6b4f1a!important;color:#f7cf85!important}
:root .krw .krw-more{position:relative}
:root .krw .krw-more>.krw-btn svg{transition:transform .15s ease}
:root .krw .krw-more>.krw-btn[aria-expanded="true"] svg{transform:rotate(180deg)}
:root .krw .krw-more-pop{position:absolute;right:0;top:calc(100% + 8px);z-index:40;display:grid;width:240px;max-height:min(560px,calc(100vh - 150px));overflow:auto;padding:6px;border-radius:14px;background:var(--rw-sf);border:1px solid var(--rw-line);box-shadow:0 18px 40px rgba(20,24,33,.2)}
:root .krw .krw-more-pop .krw-menus{display:contents}
:root .krw .krw-more-pop button{display:flex!important;align-items:center;justify-content:flex-start;gap:10px;width:100%;min-height:38px;margin:0;padding:0 10px!important;border:0!important;border-radius:9px!important;background:none!important;color:var(--rw-ink)!important;font:inherit;font-size:14px!important;font-weight:600!important;text-align:left;cursor:pointer}
:root .krw .krw-more-pop button:hover{background:var(--rw-sf2)!important}
:root .krw .krw-more-pop button:disabled{opacity:.45;cursor:default}
:root .krw .krw-more-pop button svg{flex:none;width:16px;height:16px;color:var(--rw-soft)!important}
:root .krw .krw-more-pop .lb{display:inline!important}
:root .krw .krw-more-pop .krw-menu-pop{position:static;min-width:0;gap:0;margin:0 0 4px 17px;padding:0 0 0 8px;border:0;border-left:1px solid var(--rw-cell);border-radius:0;background:none;box-shadow:none}
:root .krw .krw-more-pop .krw-menu-pop .one svg{display:none}
:root .krw .krw-more-pop .krw-menu-pop small{padding:4px 10px;font-size:13px;color:var(--rw-soft)}
:root .krw .krw-more-pop .krw-check{border-top:1px solid var(--rw-line)!important;border-radius:0 0 9px 9px!important;margin-top:4px;min-height:42px}
:root .krw .krw-more-pop .krw-check em{margin-left:auto;font-style:normal;font-size:13px;font-weight:700;color:var(--rw-soft)}
:root .krw .krw-more-pop .krw-check.is-on em{color:#15803d}
:root[data-kd-ui="dark"] .krw .krw-more-pop .krw-check.is-on em{color:#6ee7a0!important}

/* 학생 목록: 번호 칸이 있는 표처럼 */
:root .krw .krw-list{gap:0;padding:0;border-radius:16px;border-color:var(--rw-cell);top:66px}
:root .krw .krw-list .krw-find{margin:8px}
:root .krw .krw-list>button{min-height:33px;padding:0 10px 0 0;border-radius:0;border-top:1px solid var(--rw-cell)}
:root .krw .krw-list>button .no{align-self:stretch;display:grid;place-items:center;min-width:38px;margin-right:4px;border-right:1px solid var(--rw-cell);text-align:center;font-size:13px;background:var(--rw-hd)}
:root .krw .krw-list .nm{font-size:14px}
:root .krw .krw-list>button.is-on,:root .krw .krw-list>button.is-on:hover{background:var(--rw-tint)!important;color:var(--rw-acc)!important}
:root .krw .krw-list>button.is-on :is(.no,.b){color:var(--rw-acc)!important}
:root .krw .krw-list>button.is-on .no{background:transparent;border-right-color:var(--rw-tint-line)}
:root .krw .krw-list>button.is-on .fill i:not(.on){background:var(--rw-tint-line)}

/* 고른 학생 */
:root .krw .krw-pane{grid-template-columns:minmax(0,1fr);gap:0;border:1px solid var(--rw-cell);border-radius:16px;background:var(--rw-sf);overflow:clip}
:root .krw .krw-pane>*{min-width:0;border-radius:0}
:root .krw .krw-pane-hd{gap:8px;padding:10px 12px 10px 16px;background:var(--rw-tint)!important;color:var(--rw-ink)!important;border-bottom:1px solid var(--rw-tint-line)}
:root .krw .krw-pane-hd>div{flex:none;display:grid;margin-right:auto;text-align:left}
:root .krw .krw-pane-hd b{font-size:17px;color:var(--rw-acc)!important;white-space:nowrap}
:root .krw .krw-pane-hd small{font-size:13px;color:var(--rw-soft)!important;white-space:nowrap}
:root .krw .krw-pane-hd>button{min-width:34px;height:34px;border:1px solid var(--rw-tint-line)!important;border-radius:9px;background:var(--rw-sf)!important;color:var(--rw-ink)!important}
:root .krw .krw-pane-hd .krw-hope{flex:1;min-width:0;margin-left:8px;padding:2px 10px;border:1px solid var(--rw-tint-line);border-radius:10px;background:var(--rw-sf)}
:root .krw .krw-hope span{font-size:13px;color:var(--rw-soft)!important}
:root .krw .krw-hope input{font-size:14px;text-overflow:ellipsis}
:root .krw .krw-focus{gap:0;padding:0;border:0;border-bottom:1px solid var(--rw-cell);background:var(--rw-hd)}
:root .krw .krw-focus button{grid-template-columns:minmax(0,auto) auto;justify-content:start;gap:1px 0;padding:9px 8px 10px 10px;border-radius:0;background:none}
:root .krw .krw-focus button::before{display:none}
:root .krw .krw-focus button+button{border-left:1px solid var(--rw-cell)}
:root .krw .krw-focus button:last-child{grid-template-columns:auto;justify-content:center;white-space:nowrap}
:root .krw .krw-focus button>.krw-dot{position:static;grid-area:1/2;align-self:center;margin-left:5px}
:root .krw .krw-focus button>em{position:static;grid-area:2/2;align-self:center;display:grid;place-items:center;min-width:18px;height:18px;margin-left:5px;padding:0 4px;font-size:13px}
:root .krw .krw-focus button b{max-width:100%;overflow:hidden;text-overflow:ellipsis;font-size:14px}:root .krw .krw-focus small{grid-area:2/1;font-size:13px;font-weight:600;white-space:nowrap}
:root .krw .krw-focus button[aria-selected="true"]{background:var(--rw-sf)!important;box-shadow:inset 0 3px 0 var(--c)}
:root .krw .krw-focus button[aria-selected="true"] b{color:var(--c)}
:root[data-kd-ui="dark"] .krw .krw-focus button[aria-selected="true"] b{color:color-mix(in srgb,var(--c) 55%,#fff)!important}
:root .krw .krw-pane .krw-field{padding:12px 16px 14px;border:0;background:none;box-shadow:none}
:root .krw .krw-field::before{display:none}
:root .krw .krw-field-hd{flex-wrap:wrap}
:root .krw .krw-pane .krw-field+.krw-field{border-top:1px solid var(--rw-cell)}
:root .krw .krw-pane .krw-field textarea{font-size:16px;line-height:1.75}
:root .krw .krw-pane.is-one .krw-field-hd>b{display:none}
:root .krw :is(.krw-field small,.krw-bytes,.krw-ok,.krw-chip){font-size:13px}
:root .krw .krw-pane .krw-dupnote{margin:0 16px 16px;border:1px solid var(--rw-warn-line);border-radius:12px;background:var(--rw-warn)!important;box-shadow:none}
:root .krw .krw-dupnote li button{font-size:13px}
:root .krw .krw-mini:not(:disabled){color:var(--rw-ink)!important}
:root[data-kd-ui="dark"] .krw .krw-focus small.on{color:#6ee7a0!important}
:root .krw .krw-budget-sticky .krw-budget{border:0;border-bottom:1px solid var(--rw-cell);border-radius:0;box-shadow:none}

/* 옆 자료 칸 */
:root .krw .krw-side{border-radius:16px;border-color:var(--rw-cell);top:66px}
:root .krw .krw-side-note{font-size:13px}
:root .krw .krw-side-tabs{padding:0;gap:0;background:var(--rw-hd);border:1px solid var(--rw-cell);border-radius:10px;overflow:hidden}
:root .krw .krw-side-tabs button{border-radius:0}
:root .krw .krw-side-tabs button+button{border-left:1px solid var(--rw-cell)}
:root .krw .krw-side-tabs button[aria-pressed="true"]{background:var(--rw-tint)!important;color:var(--rw-acc)!important;box-shadow:none}
:root .krw .krw-side .krw-memo>textarea{height:230px;min-height:0}
:root .krw .krw-side .krw-memo-cats button{font-size:13px;color:var(--rw-ink)!important}
:root .krw .krw-side .krw-memo-cats button[aria-pressed="true"]{background:var(--rw-tint)!important;border-color:var(--rw-tint-line)!important;color:var(--rw-acc)!important}
:root .krw .krw-side .krw-btn.pri{background:var(--rw-sf)!important;border:1px solid var(--rw-acc)!important;color:var(--rw-acc)!important}

/* 안쪽 메뉴: 붙은 칸 + 칸막이 선, 고른 칸은 주황 */
:root .krw :is(.kvc-bar>.kvc-tabs,.kvc-grade,.kcf-parts,.kcf-seg,.kvc-order,.krw-chk-view){display:inline-flex;gap:0;padding:0;border:1px solid var(--rw-cell);border-radius:10px;background:var(--rw-sf)!important;overflow:hidden}
:root .krw .krw-chk-view{justify-self:start}
:root .krw :is(.kvc-tabs,.kvc-grade,.kcf-parts,.kcf-seg,.kvc-order,.krw-chk-view,.krw-gdseg) button{border-radius:0;box-shadow:none!important}
:root .krw :is(.kvc-tabs,.kvc-grade,.kcf-parts,.kcf-seg,.kvc-order,.krw-chk-view,.krw-gdseg) button+button{border-left:1px solid var(--rw-cell)}
:root .krw :is(.kvc-tabs,.kvc-grade,.kcf-parts,.kcf-seg,.kvc-order,.krw-chk-view) button:not([aria-selected="true"],[aria-checked="true"]){background:var(--rw-sf)!important;color:var(--rw-soft)!important}
:root .krw :is(.kvc-tabs,.kvc-grade,.kcf-parts,.kcf-seg,.kvc-order,.krw-chk-view,.krw-gdseg) button:is([aria-selected="true"],[aria-checked="true"]){background:var(--rw-tint)!important;color:var(--rw-acc)!important}
:root .krw .kvc-tabs button[aria-selected="true"] em{background:var(--rw-sf)!important;color:var(--rw-acc)!important}
:root .krw .kcf-parts button:disabled{opacity:1}
:root .krw :is(.kvc-cls,.kcf-cls) button[aria-checked="true"]{background:var(--rw-tint)!important;border-color:var(--rw-acc)!important;color:var(--rw-acc)!important}
:root .krw :is(.kvc-cls,.kcf-cls) button[aria-checked="true"] small{color:var(--rw-soft)!important}
:root .krw .krw-gdseg{gap:0;padding:0;border-color:var(--rw-cell);border-radius:12px;overflow:hidden}
:root .krw .krw-gdseg small{font-size:13px;color:var(--rw-soft)!important}
:root .krw .krw-seg{border-color:var(--rw-cell)}
:root .krw .krw-seg>button:not(.krw-btn){border-radius:10px;border-color:var(--rw-cell)}
:root .krw .krw-seg>button[aria-pressed="true"]{background:var(--rw-tint)!important;border-color:var(--rw-acc)!important;color:var(--rw-acc)!important}
:root .krw .krw-seg em{font-size:13px}

/* 영역별 몰아쓰기: 학생마다 머리줄 */
:root .krw .krw-area .krw-field{padding:12px 16px 14px;border:1px solid var(--rw-cell);border-radius:14px;background:var(--rw-sf)!important;box-shadow:none}
:root .krw .krw-area .krw-field .krw-field-hd{margin:-12px -16px 0;padding:9px 16px;border-bottom:1px solid var(--rw-tint-line);background:var(--rw-tint);border-radius:13px 13px 0 0}
:root .krw .krw-area .krw-field .krw-field-hd>b{color:var(--rw-acc)}

/* 표: 칸마다 1px, 머리글 가운데 */
:root .krw .krw-table-wrap{border-color:var(--rw-cell);border-radius:12px}
:root .krw .krw-table-wrap table tr>*{border:0;border-right:1px solid var(--rw-cell);border-bottom:1px solid var(--rw-cell)}
:root .krw .krw-table-wrap table tr>*:last-child{border-right:0}
:root .krw .krw-table-wrap table tbody tr:last-child>*{border-bottom:0}
:root .krw .krw-table-wrap table thead th{padding:9px 10px;background:var(--rw-hd)!important;text-align:center;vertical-align:middle}
:root .krw .krw-grid thead th .h small{font-size:13px;color:var(--rw-soft)!important}
:root .krw .krw-grid tbody tr th.nm{background:var(--rw-hd)!important}
:root .krw .krw-grid tbody tr:nth-child(n) td{background:var(--rw-sf)!important;vertical-align:top}
:root .krw .krw-grid textarea{font-size:15px}
:root .krw .krw-grid textarea:not(.has-block,.has-warn,:focus){background:transparent!important;border-color:transparent!important}
:root .krw .krw-grid textarea.has-block{background:var(--rw-sf)!important}
:root .krw .krw-grid tbody th.nm .no{background:var(--rw-sf)!important;border:1px solid var(--rw-cell);color:var(--rw-ink)!important;font-size:13px}
:root .krw .krw-grid tbody th.nm .no.is-full{background:#e6f4ec!important;border-color:#a9d6bd;color:#13804f!important}
:root[data-kd-ui="dark"] .krw .krw-grid tbody th.nm .no.is-full{background:#16301f!important;border-color:#2c5b3d!important;color:#86efac!important}
/* 봉사활동 학생 표: 이름이 잘리지 않는 칸 너비 */
:root .krw :is(.kvl-box,.kvt-wrap){border-color:var(--rw-cell)}
:root .krw :is(.kvl-h,.kvl button){grid-template-columns:38px minmax(0,1fr) 58px 46px}
:root .krw .kvl button>span{padding:0 4px}
:root .krw :is(.kvl-h>*+*,.kvl button>span+span){border-left:1px solid var(--rw-cell)}
:root .krw .kvl li+li{border-top-color:var(--rw-cell)}
/* 다크: 행사(보라)·영역 표시 글자가 바탕에 묻히지 않게 */
:root[data-kd-ui="dark"] .krw :is(.krw-evstrip .lb,.krw-evbox .hd,.krw-evdot,.krw-focus button>em){color:#c4b5fd!important}
:root[data-kd-ui="dark"] .krw .krw-evstrip .chip .a{color:#a9c4ff!important}:root[data-kd-ui="dark"] .krw .krw-evstrip .chip .a.is-career{color:#86efac!important}

@media (min-width:1280px){
  :root .krw .krw-bar.is-one-row{gap:6px}
  :root .krw .is-one-row>*{flex-shrink:0}:root .krw .is-one-row>.sp{flex:1 1 0}
  :root .krw .is-one-row>select{max-width:240px}
  :root .krw .is-one-row .krw-progress{gap:6px}:root .krw .is-one-row .krw-progress button{padding:0 8px}
  :root .krw .is-one-row>.krw-btn,:root .krw .is-one-row .krw-more>.krw-btn{padding:0 10px}
  :root .krw .is-one-row .krw-views button{padding:0 9px}
  :root .krw .is-one-row .krw-find.is-inline{flex:50 1 84px;width:84px;min-width:0;max-width:130px;margin:0;padding:0 8px}
  :root .krw .is-one-row .krw-find.is-inline input{width:100%;min-width:0}
}
@media (max-width:760px){
  :root .krw .krw-bar{position:static;gap:6px}
  :root .krw .krw-bar>.sp,:root .krw .krw-bar>.krw-save.is-ok{display:none}
  :root .krw .krw-views{flex:1 1 100%}:root .krw .krw-views button{flex:1;justify-content:center;min-height:44px;padding:0 6px}
  :root .krw .krw-bar .krw-scope{margin-left:2px}
  :root .krw .krw-progress{flex-wrap:wrap;white-space:normal}
  :root .krw .krw-bar :is(.krw-dupbtn,.krw-btn){padding:0 9px;gap:4px}
  :root .krw .krw-split,:root .krw .krw-split.has-side{grid-template-columns:minmax(0,1fr)}
  :root .krw .krw-list{position:static;display:flex;flex-wrap:nowrap;gap:6px;max-height:none;padding:6px;overflow-x:auto}
  :root .krw .krw-list .krw-find{flex:0 0 104px;margin:0}
  :root .krw .krw-list>button{flex:none;width:auto;min-height:44px;padding:0 12px 0 0;border:1px solid var(--rw-cell);border-radius:10px;overflow:hidden}
  :root .krw .krw-pane-hd{flex-wrap:wrap}:root .krw .krw-pane-hd>div{flex:1}
  :root .krw .krw-pane-hd .krw-hope{order:5;flex:1 1 100%;margin:0}
  :root .krw .krw-focus{display:flex;overflow-x:auto}:root .krw .krw-focus button{flex:none}
  :root .krw .krw-focus{scrollbar-width:none}
  :root .krw .krw-acts .add button{flex:none;white-space:nowrap}:root .krw .krw-acts .add input{min-width:0}
  :root .krw .kcf-stu col.c-num{width:40px}:root .krw .kcf-stu col.c-name{width:72px}:root .krw .kcf-stu col.c-teach{width:72px}:root .krw .kcf-stu :is(th,td){padding:7px 4px}
  :root .krw .kcf-parts button{white-space:nowrap;padding-inline:10px}:root .krw .kcf-parts button svg{display:none}
  :root .krw :is(.kvc-main,.kvc-split){grid-template-columns:minmax(0,1fr)}:root .krw :is(.kvc,.kvc-split,.kvc-main)>*{min-width:0}
  :root .krw .kvc-tabs{max-width:100%;overflow-x:auto;scrollbar-width:none}:root .krw .kvc-tabs button{flex:none;white-space:nowrap}
}
@media (prefers-reduced-motion:reduce){:root .krw .krw-more>.krw-btn svg{transition:none}}
`;
