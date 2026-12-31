// The stylesheet of report.html. It names no file and no address: the page
// loads nothing.
export const STYLE = `:root{color-scheme:light;--ink:#0E1F43;--soft:#55617A;--line:#E3DECF;--strong:#D7D1BF;--accent:#D96200}
*{box-sizing:border-box}
body{margin:0;background:#EFEBE0;color:var(--ink);font:14px/1.6 Sora,system-ui,sans-serif;overflow-wrap:anywhere;-webkit-text-size-adjust:100%}
main{max-width:1120px;min-height:100vh;margin:0 auto;padding:48px;background:#F4F1EA}
section+section{margin-top:56px}
h1{max-width:18em;margin:8px 0 32px;font-size:48px;font-weight:800;line-height:1.12;letter-spacing:-.02em}
h2{margin:0 0 8px;font-size:28px;font-weight:700;line-height:1.25;letter-spacing:-.01em}
h3{margin:28px 0 8px;font-size:18px;font-weight:700}
h4{margin:20px 0 8px;font-size:14px;font-weight:700}
p{margin:0}
b{font-weight:700}
small{font-size:inherit;font-weight:400;color:var(--soft)}
ul{margin:4px 0;padding-left:20px}
a{color:inherit;text-decoration:underline;text-decoration-color:var(--accent);text-underline-offset:3px}
a:hover{text-decoration-thickness:2px}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;border-radius:2px}
.target{font-size:15px;font-weight:600;color:var(--soft)}
.target a{color:var(--ink)}
.intro{max-width:52em;margin-bottom:20px;color:var(--soft)}
.dot{display:inline-block;font-style:normal;line-height:1}
.card{padding:24px;background:#FFFFFF;border:1px solid var(--line);border-radius:12px}
.bar{display:flex;gap:3px;height:28px;margin-bottom:16px;border-radius:6px;overflow:hidden}
.bar span{min-width:4px;flex-basis:0}
.bar .fail{background:#DD2E44}
.bar .warn{background:#F9C937}
.bar .pass{background:#1F8A5B}
.bar .skip{background:#FFFFFF;border:1px solid #8A8675;border-radius:0 6px 6px 0}
.bar .skip:first-child{border-radius:6px}
.tally ul{display:flex;flex-wrap:wrap;gap:8px 28px;margin:0;padding:0;list-style:none}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-top:32px}
.cards h2{margin:0 0 8px;font-size:15px;letter-spacing:0}
.cards p{color:var(--soft)}
.cards .figure{margin-bottom:8px;font-size:32px;font-weight:800;line-height:1.25;color:var(--ink)}
.figure small{font-size:15px}
.meter{height:8px;margin-bottom:12px;background:var(--line);border-radius:2px}
.meter span{display:block;height:100%;background:var(--ink);border-radius:2px}
summary{display:flex;align-items:center;gap:8px;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
summary::after{content:"";flex:none;width:8px;height:8px;margin:0 4px 4px 12px;border:solid var(--ink);border-width:0 2px 2px 0;transform:rotate(45deg)}
details[open]>summary::after{margin-bottom:-4px;transform:rotate(225deg)}
.jobs{background:#FFFFFF;border:1px solid var(--line);border-radius:12px}
.job+.job{border-top:1px solid var(--strong)}
.job>summary{padding:20px 24px}
.job .number{flex:none;width:40px;font-size:24px;font-weight:800}
.job .name{flex:1;font-size:18px;font-weight:700;line-height:1.35}
.job>.rule,.job>.prompt{margin:0 24px 0 72px}
.job>.prompt{padding-bottom:14px}
.job>.rule:last-child{padding-bottom:28px}
.tag{flex:none;padding:3px 8px;background:#F4F1EA;border:1px solid var(--line);border-radius:2px;font-size:12px;font-weight:700;color:var(--soft)}
.tag.high{background:var(--ink);border-color:var(--ink);color:#FFFFFF}
.rule{display:flex;gap:12px;padding:14px 0;border-top:1px solid var(--line)}
.rule>.dot{flex:none;margin-top:4px}
.rule>div{flex:1;min-width:0}
.rule p,.rule li{color:var(--soft)}
.rule b{color:var(--ink)}
.rule .goal{margin-bottom:4px;font-style:normal}
.links a{margin-left:6px;color:var(--ink)}
.prompt{margin-top:8px}
.prompt>summary{font-size:12px;font-weight:700;color:var(--soft)}
.prompt pre{margin:8px 0 0;padding:12px 14px;background:#F4F1EA;border:1px solid var(--line);border-radius:8px;font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--ink);white-space:pre-wrap;-webkit-user-select:all;user-select:all}
.columns{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 40px;margin-top:20px}
.scroll{overflow-x:auto;background:#FFFFFF;border:1px solid var(--line);border-radius:12px}
table{width:100%;min-width:600px;border-collapse:collapse}
th,td{padding:12px 14px;text-align:left;vertical-align:top;font-weight:400}
thead th{background:#FAF8F3;font-size:12px;font-weight:700;color:var(--soft)}
tbody tr{border-top:1px solid var(--line)}
tbody th{width:46%}
td ul{margin:0;padding-left:16px}
td a{margin-right:6px}
.category{margin-top:8px;background:#FAF8F3;border:1px solid var(--line);border-radius:12px;overflow:hidden}
.category>summary:focus-visible,.category>.scroll:focus-visible{outline-offset:-2px}
.category>summary{padding:12px 16px}
.category .name{flex:none;width:112px;font-size:15px;font-weight:700;text-transform:capitalize}
.category .dots{flex:1;font-size:15px;line-height:1.5}
.category .counts{flex:none;max-width:40%;font-size:12px;color:var(--soft)}
.category>.scroll{border-width:1px 0 0;border-radius:0}
footer{margin-top:56px;padding-top:16px;border-top:1px solid var(--strong);font-size:12px;color:var(--soft)}
@media (max-width:760px){
main{padding:20px}
h1{font-size:34px}
h2{font-size:24px}
.columns{grid-template-columns:minmax(0,1fr)}
.job>summary{flex-wrap:wrap;position:relative;padding:16px 44px 16px 16px}
.job .number{width:24px}
.job .name{flex:1 0 calc(100% - 32px)}
.job .number+.name+.tag{margin-left:32px}
.job>summary::after{position:absolute;top:24px;right:16px}
.job>.rule,.job>.prompt{margin:0 16px}
.category>summary{flex-wrap:wrap}
.category .name{flex:1}
.category .dots{order:1;flex:1 0 100%}
.category .counts{order:2;flex:1 0 100%;max-width:none}
}
@media print{
*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
main{max-width:none;padding:0}
details::details-content{content-visibility:visible;block-size:auto}
.prompt{display:none}
.scroll{overflow:visible}
.rule,tr{break-inside:avoid}
}
`;

// Only for a page with findings of an add-on. The long texts may break
// anywhere, as on the rest of the page; a level, a count and a heading keep
// their words whole, which would else give way to the long texts.
export const FINDINGS_STYLE = `[id^=addon-] thead th{white-space:nowrap}
[id^=addon-] tbody th{width:30%}
[id^=addon-]:not([id$=-unmapped]) tbody th,[id^=addon-] td{overflow-wrap:break-word}
[id^=addon-]:not([id$=-unmapped]) td:nth-child(2),[id^=addon-] td:nth-child(5){min-width:12em;overflow-wrap:anywhere}
[id$=-unmapped] tbody th{width:60%}
`;
