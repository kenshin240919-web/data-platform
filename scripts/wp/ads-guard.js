// 애드센스 무효 트래픽 방어(2026-12-01, 게재 제한 11/30 뒤 사용자 승인) — guidejung.com·gov·auto 정적 사이트 앞 Worker.
// 워드프레스(Site Kit)가 넣은 <script src=".../adsbygoogle.js?client=..."> 를 HTML을 내보낼 때만 아래 로더로 바꿈:
// 자동 브라우저(navigator.webdriver)·헤드리스·봇 UA에는 광고를 불러오지 않고, 리퍼러 없는 방문은 사람이 화면을 만진 뒤에만 부름.
// 글·테마·플러그인은 그대로. data-platform packages/ui/src/adsense-script.tsx 와 같은 규칙.
// 12/5: 한국 밖 방문(Cloudflare 응답 규칙 gj-cc가 넣는 gj_cc 쿠키가 KR·XX가 아님)은 광고 코드를 부르지 않고 광고 칸을 숨김.
const loader = src => `(function(src){if(navigator.webdriver||/HeadlessChrome|Lighthouse|PhantomJS|Puppeteer|Playwright|Selenium|bot\\b|crawl|spider|slurp/i.test(navigator.userAgent))return;var c=/(?:^|; )gj_cc=([A-Z0-9]{2})/.exec(document.cookie);if(c&&c[1]!=='KR'&&c[1]!=='XX'){var y=document.createElement('style');y.textContent='.ad-slot,ins.adsbygoogle{display:none!important}';document.head.appendChild(y);return;}var d=0,ok=!!document.referrer;function go(){if(d||!ok||window.gjAdsL)return;d=window.gjAdsL=1;var s=document.createElement('script');s.async=true;s.crossOrigin='anonymous';s.src=src;document.head.appendChild(s);}if(!ok){var ev=['wheel','touchmove','pointermove','pointerdown','touchstart','keydown'],u=function(e){if(!e.isTrusted)return;ok=1;ev.forEach(function(n){removeEventListener(n,u,true);});go();};ev.forEach(function(n){addEventListener(n,u,{capture:true,passive:true});});}go();})(${JSON.stringify(src).replace(/</g, '\\u003c')});`;

// 12/3: 옛 버전을 돌려 쓰는 Windows 데스크톱 크롬(120 밑, 꼬리 없는 순수 크롬) UA는 403 — data-platform packages/ui/src/bot.ts blockBot 과 같은 규칙.
const OLD_CHROME = /^Mozilla\/5\.0 \(Windows NT 10\.0; Win64; x64\) AppleWebKit\/537\.36 \(KHTML, like Gecko\) Chrome\/(\d+)\.[\d.]+ Safari\/537\.\d+$/;
const oldChrome = ua => { const m = OLD_CHROME.exec(ua); return !!m && +m[1] < 120; };

// 12/24: auto.guidejung.com만 — 실수 클릭 줄이기(사용자 승인). 글 파일·워드프레스는 그대로 두고 HTML을 내보낼 때만 고침.
// ① 자동광고 위아래 32px ② 퀴즈 상자(A·B 칸이 버튼처럼 보이는데 안 눌림) 뺌 ③ 글 끝에 글자로 보이는 깨진 JSON-LD 뺌
// ④ 파란 버튼(❯❯) 바로 밑 광고를 다음 소제목 첫 문단 뒤로 옮기고 '광고' 표시·높이 확보. 되돌리려면 AUTO 줄을 지우고 다시 배포.
const AUTO = /(^|-)auto[.-]guidejung\./;
const AUTO_CSS = '<style id="gj-ad-css">.google-auto-placed{margin-top:32px!important;margin-bottom:32px!important}.gj-ad{margin:40px 0;padding:8px 0;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;min-height:296px;box-sizing:border-box;clear:both}.gj-ad-l{font-size:12px;line-height:1.5;color:#6b7280;margin-bottom:6px}ins.adsbygoogle[data-ad-status^="unfill"],.gj-ad:has(ins.adsbygoogle[data-ad-status^="unfill"]),.google-auto-placed:has(ins.adsbygoogle[data-ad-status^="unfill"]){display:none!important}</style>';
const QUIZ = /<div style="margin: 30px 0; ?border: 1px solid #e1e4e8; ?border-radius: 12px; ?padding: 20px; ?background-color: #f8f9fa;?">\s*<div[^>]*>[^<]*상식 퀴즈<\/div>(?:(?!<h2|<\/article>)[\s\S])*?<\/details>\s*<\/div>/g;
const JSON_TEXT = /<p>\s*\{&#8220;@(?:context|type)&#8221;(?:(?!<p[ >]|<\/article>)[\s\S])*?<\/p>/g;
const AD = '(?:<!--[^>]*-->\\s*)?<script async[^>]*adsbygoogle\\.js[^>]*><\\/script>\\s*(?:<!--[^>]*-->\\s*)?(<ins class="adsbygoogle"[^>]*><\\/ins>\\s*<script>[^<]*<\\/script>)\\s*';
const AFTER_BTN = new RegExp(`(❯❯<\\/a>\\s*<\\/div>)\\s*((?:${AD})+)`);
function autoFix(html) {
  html = html.replace('</head>', () => AUTO_CSS + '</head>').replace(QUIZ, '').replace(JSON_TEXT, '');
  const m = AFTER_BTN.exec(html);
  if (!m) return html;
  let at = m.index + m[1].length;
  const spots = [], ads = [...m[2].matchAll(new RegExp(AD, 'g'))].map(x => x[1]), end = html.indexOf('</article>', at);
  let rest = html.slice(0, at) + html.slice(m.index + m[0].length);
  const stop = end - (m[0].length - m[1].length);
  while (spots.length < ads.length) {
    const h = rest.indexOf('<h2', at);
    let p = h < 0 ? -1 : rest.indexOf('</p>', h);
    while (p >= 0 && p < stop && rest.slice(p, p + 500).includes('❯❯')) p = rest.indexOf('</p>', p + 4);
    if (p < 0 || p >= stop) break;
    spots.push(at = p + 4);
  }
  for (let i = spots.length - 1; i >= 0; i--)
    rest = rest.slice(0, spots[i]) + `<div class="ad-slot gj-ad"><div class="gj-ad-l">광고</div>${ads[i]}</div>` + rest.slice(spots[i]);
  return rest;
}

export default {
  async fetch(req, env) {
    if (oldChrome(req.headers.get('user-agent') || '')) return new Response('Forbidden', { status: 403, headers: { 'cache-control': 'no-store' } });
    const auto = req.method === 'GET' && AUTO.test(new URL(req.url).hostname);
    if (auto && req.headers.has('if-none-match')) { // 예전 HTML을 304로 계속 쓰지 않게
      req = new Request(req);
      req.headers.delete('if-none-match');
    }
    let res = await env.ASSETS.fetch(req);
    if (!(res.headers.get('content-type') || '').includes('text/html')) return res;
    if (auto && res.status === 200) {
      const headers = new Headers(res.headers);
      headers.delete('etag');
      headers.delete('content-length');
      res = new Response(autoFix(await res.text()), { status: 200, headers });
    }
    return new HTMLRewriter()
      .on('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]', {
        element(e) {
          const src = e.getAttribute('src');
          if (src) e.replace(`<script>${loader(src)}</script>`, { html: true });
        },
      })
      .transform(res);
  },
};
