'use strict';

// 样式只在面板的 Shadow DOM 内生效。
globalThis.UniLaw.panelStyles = /* css */ `
:host { color-scheme:light; }
*, *::before, *::after { box-sizing:border-box; }
[hidden] { display:none !important; }
.sr { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:pre; }
section {
  --accent:#00786d; --ink:#132d40; --sub:#53697a; --line:#dbe4e9; --pad:18px;
  font:13px/1.55 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;
  font-variant-numeric:tabular-nums; text-align:left; color:var(--ink); color-scheme:light;
  width:min(354px,94vw); background:#fff; border-radius:18px;
  box-shadow:0 16px 46px -9px #102a4152,0 4px 12px #162e4114,0 0 0 1px #102a4112;
  overflow:hidden; display:flex; flex-direction:column; max-height:92vh;
  max-height:min(92dvh,760px); overflow-wrap:anywhere; -webkit-font-smoothing:antialiased;
}
button,select,input { font:inherit; color:inherit; margin:0; }
button,summary,select,.scope { cursor:pointer; }
button { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:0; background:none;
  border:0; border-radius:8px; line-height:1.3; font-weight:550; min-height:32px; }
svg { flex-shrink:0; display:block; }
button:disabled { cursor:default; }
button:focus-visible,summary:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible {
  outline:3px solid #14867e; outline-offset:2px;
}
header button:focus-visible { outline-color:#84f7dd; }
.row { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.truncate { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; min-width:0; }

/* 标题栏与进度 */
.top { background:radial-gradient(ellipse at 110% 0%,#1a555e99,transparent 75%),
  linear-gradient(118deg,#10263b,#12374a); color:#fff; flex:none; }
header { display:flex; align-items:center; gap:5px; padding:11px 11px 9px var(--pad); }
.brand { display:flex; align-items:center; gap:8px; flex:none; }
#heading { display:flex; align-items:center; gap:10px; font-size:15px; line-height:22px; letter-spacing:.2px; font-weight:650; }
#state { display:inline-flex; align-items:center; gap:5px; font-size:11.5px; font-weight:500;
  padding:0 8px; border-radius:12px; color:#d5e5ed; background:#cedfe916; white-space:nowrap; }
#state::before { content:''; width:6px; height:6px; background:currentColor; border-radius:50%; }
[data-tone=good] #state { color:#85f9d9; background:#38d8b923; }
[data-tone=warn] #state { color:#ffda95; background:#f6ab351f; }
header button { color:#d9eaf0; min-width:32px; }
header button:hover { background:#ffffff18; color:#fff; }
#history { margin-left:auto; padding:0 7px; font-size:12px; }
.folded #history { display:none; }
.folded #toggle { margin-left:auto; }
#toggle svg { width:18px; height:18px; }
#hero { padding:4px var(--pad) 18px; display:grid; gap:9px; }
.metric { display:flex; align-items:baseline; justify-content:space-between; gap:8px; flex-wrap:wrap; }
.value { display:flex; align-items:baseline; gap:6px; line-height:1.25; font-size:13px; color:#c5dbe3; min-width:0; flex-wrap:wrap; }
#number { font-size:30px; font-weight:600; letter-spacing:-.8px; color:#fff; line-height:1.12; }
#number.phrase { font-size:20px; line-height:1.45; letter-spacing:0; }
#number.long { font-size:22px; }
#unit { font-size:13px; }
#position { font-size:12px; color:#c5dbe3; max-width:55%; }
#overline { font-size:13px; color:#d9eaf0; }
#gap { color:#83f6d9; font-weight:600; text-align:right; }
#meter { display:flex; gap:4px; height:6px; }
#meter i { flex:1; border-radius:3px; background:#ffffff30; }
#meter i.done { background:#69ebcc; }
#meter.single { display:block; border-radius:4px; background:#ffffff30; overflow:hidden; }
#meter.single i { display:block; height:100%; background:#69ebcc; width:var(--done); }
#subline { display:flex; justify-content:space-between; flex-wrap:wrap; gap:1px 10px; font-size:12px; color:#c5dbe3; }
#period { white-space:nowrap; }
#caption { flex:none; }

/* 折叠状态 */
#mini { display:none; font-size:12px; color:#bcf9eb; text-align:right; flex:1; padding-left:4px; }
.folded { border-radius:15px; width:min(252px,94vw); }
.folded:not([data-action=""]) { width:min(294px,94vw); }
.folded #label { display:none; }
.folded #heading { gap:0; }
.folded .brand { gap:7px; }
.folded header { padding:8px 8px 8px 13px; gap:4px; }
.folded #mini { display:block; padding-inline:2px; text-align:center; }
.folded #hero,.folded footer { display:none; }
.folded #toggle svg { transform:rotate(180deg); }
#quick { color:#84f7dd; background:#ffffff10; }

/* 任务配置 */
footer { display:flex; flex-direction:column; min-height:0; }
.content { min-height:0; overflow:auto; overscroll-behavior:contain; scrollbar-width:thin;
  padding:16px var(--pad) 0; display:grid; grid-template-columns:minmax(0,1fr); grid-auto-rows:max-content; gap:13px; }
.content > * { min-width:0; }
.content::after { content:''; height:2px; }
.fields { display:grid; grid-template-columns:1fr 1.2fr; gap:12px; }
.caption { display:flex; align-items:center; gap:5px; font-weight:550; height:21px; margin-bottom:6px; }
.caption small { font-size:12px; color:var(--sub); font-weight:400; }
.field { position:relative; min-width:0; }
select,#target { border-radius:9px; width:100%; border:1px solid #cfdbe2; background:#fbfcfd;
  height:39px; padding:0 11px; padding-right:31px; font-size:14px; appearance:none; }
.field .suffix { position:absolute; right:11px; bottom:0; height:39px; display:flex; align-items:center;
  pointer-events:none; color:var(--sub); }
select:hover,#target:hover { border-color:#9bb2bf; }
#target::placeholder { color:#596f7e; }
select:focus,#target:focus { outline:none; background:white; border-color:var(--accent); box-shadow:0 0 0 3px #00786d1a; }
#target[aria-invalid=true] { border-color:#bc522f; box-shadow:0 0 0 3px #cc421412; }
.scope { display:flex; gap:12px; justify-content:space-between; align-items:center; margin-top:14px; }
.scope + .scope { margin-top:11px; }
.scope strong { font-weight:550; }
#scopeNote { text-align:center; font-size:12px; color:var(--sub); padding:0 var(--pad) 14px; }
footer:has(#scopeNote:not([hidden])) .actions { padding-bottom:8px; }
.scope input { appearance:none; background:#8196a3; width:36px; height:21px; padding:3px; flex:none;
  border-radius:18px; cursor:pointer; }
.scope input::before { display:block; content:''; width:15px; height:15px; border-radius:50%; background:#fff; box-shadow:0 1px 3px #05182638; }
.scope input:checked { background:var(--accent); }
.scope input:checked::before { transform:translateX(15px); }
a { color:#006b61; text-underline-offset:3px; font-weight:550; }

/* 提示与统计 */
.note,#issues { font-size:12px; line-height:1.65; white-space:pre-line; border-radius:9px; }
.note { color:var(--sub); }
#help { background:#f1f6f8; padding:9px 11px; }
#hint { font-size:13px; }
[data-action=running] #hint:not(.caution) { white-space:nowrap; text-overflow:ellipsis; overflow:hidden; }
#hint.caution,#issues { background:#fff5e4; color:#854606; padding:9px 11px; }
#issues summary { font-weight:600; }
#issues div { margin-top:6px; user-select:text; }
#context { color:var(--sub); font-size:12px; }
#context strong { color:var(--ink); font-weight:600; font-size:13px; }
#context span { flex:none; max-width:45%; }
#stats { display:grid; grid-template-columns:repeat(4,1fr); text-align:center; color:var(--sub);
  font-size:12px; margin:0 -8px; }
#stats div + div { border-left:1px solid #e0e8ed; }
#stats b { display:block; font-size:19px; font-weight:600; color:var(--ink); line-height:1.32; margin-bottom:1px; }
#stats #confirmed { color:var(--accent); }
#stats #missed.hasIssues { color:#9e5306; }

/* 操作区 */
.actions { padding:5px var(--pad) 17px; display:flex; gap:10px; }
.actions button { flex:1 1 auto; min-width:0; min-height:41px; padding:6px 7px; font-size:13px; border-radius:10px;
  background:white; border:1px solid #d3dfe5; box-shadow:0 1px 2px #1028390a; }
.actions .primary { flex-grow:1.45; font-size:14px; background:var(--accent); color:#fff; border-color:transparent;
  box-shadow:0 2px 5px #00786d21; }
.actions #end { color:#a13830; }
.actions button:enabled:hover { background:#f3f8fa; border-color:#9fb4bf; }
.actions .primary:enabled:hover { background:#00655d; border-color:transparent; }
.actions #end:hover { background:#fff3f1; border-color:#e7c1bb; }
.actions button:disabled { color:#647782; background:#eff3f5; border-color:transparent; box-shadow:none; }
#configure[aria-expanded=true] { color:var(--accent); border-color:#65b9ab; background:#ebf8f5; }
.actions button:enabled:active { transform:translateY(1px); }
.actions svg { width:15px; height:15px; }
[data-icon=Play] svg, [data-icon=Pause] svg, [data-icon=Square] svg { fill:currentColor; stroke-width:1.2; width:14px; height:14px; }

/* 历史记录与二次确认 */
dialog {
  --ink:#132d40; --sub:#53697a;
  font:13px/1.6 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;
  box-sizing:border-box; width:min(402px,92vw); max-width:92vw;
  max-height:85dvh; padding:20px; border:0; border-radius:18px;
  color:var(--ink); background:#fff; box-shadow:0 18px 62px #071e3440;
  overscroll-behavior:contain; overflow-wrap:anywhere;
}
dialog::backdrop { background:#0a20364d; }
dialog h2 { font-size:17px; margin:0; font-weight:650; }
dialog p { margin:10px 0 0; color:var(--sub); }
dialog button { padding:0 8px; }
dialog button:hover { background:#f0f5f7; }
#historyDialog[open] { display:flex; flex-direction:column; }
#back { margin-left:auto; width:32px; }
#clearHistory { margin-left:auto; color:#ad352f; }
#clearHistory:not([hidden]) + #back { margin-left:0; }
#historyScope { font-size:12px; margin:3px 0 10px; }
#historyNotice { text-align:center; padding:24px 0; }
#records { list-style:none; margin:0; padding:0; overflow:auto; overscroll-behavior:contain; }
#records li { padding:13px 2px; border-top:1px solid #e0e9ef; }
#records time { font-size:12px; color:var(--sub); font-variant-numeric:tabular-nums; }
#records strong { color:#00786d; }
#records .interrupted { color:#995407; }
#records p { margin:4px 0 0; font-size:12px; }
#records .info { color:var(--ink); font-size:13px; font-weight:550; }
#clearDialog { width:min(356px,92vw); }
#clearDialog .row { margin-top:20px; }
#clearDialog button { flex:1; min-height:39px; border:1px solid #d3dfe5; }
#confirmClear { color:#fff; background:#ba352d; border-color:#ba352d; }
#confirmClear:hover { background:#9e2822; }

/* 动效、窗口尺寸与高对比度模式 */
@media (prefers-reduced-motion:no-preference) {
  button,.scope input,.scope input::before,#toggle svg { transition:background-color .16s,transform .16s,border-color .16s; }
  #meter i { transition:background-color .2s,width .28s ease; }
}
@media (max-width:360px) {
  section { --pad:14px; }
  .actions,.fields { gap:8px; }
  .actions button { gap:5px; padding-inline:5px; }
}
@media (max-width:309px) {
  #state::before,.actions svg { display:none; }
  #heading { gap:5px; }
  .actions button { font-size:12px; }
  .fields { grid-template-columns:1fr; }
}
@media (max-height:485px) {
  .top { max-height:51dvh; overflow:auto; }
  header { padding-block:6px; }
  #hero { gap:5px; padding-block:0 12px; }
  #number { font-size:22px; }
  .actions { padding-bottom:10px; }
  #scopeNote { padding-bottom:8px; }
  .content { padding-top:10px; gap:9px; }
}
@media (max-height:370px) {
  #subline { display:none; }
  header { padding-block:3px; }
  #hero { gap:3px; padding-bottom:9px; }
  .actions button { min-height:35px; }
}
@media (forced-colors:active) {
  .scope input { appearance:auto; }
  .scope input::before { display:none; }
  #meter i { border:1px solid CanvasText; }
  #meter i.done,#meter.single i { forced-color-adjust:none; background:Highlight; }
  button { border:1px solid ButtonText; }
}
`;
