import {ADSENSE_CLIENT} from './adsense';
import {AdsAfterHydrate} from './ads-after-hydrate';
// Auto ads loader; ad formats (anchor, side rail, vignette, in-page) are switched on in the AdSense dashboard, not here.
// 11/9: 내 컴퓨터·시험 화면(localhost·127.0.0.1·사설망 주소)에서는 광고 코드를 아예 불러오지 않음 — 애드센스 보고서에 127.0.0.1 조회가 잡혀
// 통계가 섞이고 무효 트래픽으로 보일 수 있었음. 실제 사이트에서는 전과 같이 <head>에서 바로 불러옴.
export const ADS_LOCAL_RE='^(localhost|127\\.|0\\.0\\.0\\.0|10\\.|192\\.168\\.|\\[::1\\])|\\.local$';
// 11/14: 병원 휴대폰 화면에서 자동광고가 React가 화면을 붙이기(hydration) 전에 본문 안에 끼어들어 React 오류 #418 → 화면 전체를 다시 그리며
// 자동광고가 지워졌음(no_div). Next 페이지는 AdsAfterHydrate의 첫 useEffect에서 광고 코드를 부르고(5초 안에 안 오면 그냥 부름),
// Next 스크립트가 없는 Worker 상세 페이지는 문서를 다 읽자마자 부름.
// 12/1: 애드센스 '무효 트래픽' 게재 제한(11/30) — 자동 브라우저(navigator.webdriver: Playwright·Selenium·Puppeteer)와
// 헤드리스·봇 표시 UA에는 광고를 아예 불러오지 않음. 사람 방문자는 그대로.
// 리퍼러 없는 방문(GA 11/16~23 여행 데스크톱 직접 유입 봇 약 1만 7천 세션)은 사람이 스크롤·터치·마우스·키를 쓴 뒤에만 광고를 부름.
// 12/5: 한국 밖 방문은 광고 코드를 부르지 않음 — Cloudflare 응답 규칙 gj-cc(scripts/cf-waf.py)가 HTML 응답에 gj_cc=나라 코드 쿠키를 넣고,
// KR·XX(모름)가 아니면 광고 칸을 숨기고 끝냄. 쿠키가 없으면(확인된 로봇·구글 15169·규칙 꺼짐) 전과 같음. 사람 확인을 통과한 해외 봇 대응.
export const ADS_BOT_RE='HeadlessChrome|Lighthouse|PhantomJS|Puppeteer|Playwright|Selenium|bot\\b|crawl|spider|slurp';
export const adsLoaderJs=(client=ADSENSE_CLIENT)=>`(function(h){if(new RegExp(${JSON.stringify(ADS_LOCAL_RE)}).test(h)||navigator.webdriver||new RegExp(${JSON.stringify(ADS_BOT_RE)},'i').test(navigator.userAgent))return;var c=/(?:^|; )gj_cc=([A-Z0-9]{2})/.exec(document.cookie);if(c&&c[1]!=='KR'&&c[1]!=='XX'){var y=document.createElement('style');y.textContent='.ad-slot,ins.adsbygoogle{display:none!important}';document.head.appendChild(y);return;}var d=0,w=0,ok=!!document.referrer;function go(){w=1;if(d||!ok)return;d=1;var s=document.createElement('script');s.async=true;s.crossOrigin='anonymous';s.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}';document.head.appendChild(s);}window.gjAdsGo=go;if(!ok){var ev=['wheel','touchmove','pointermove','pointerdown','touchstart','keydown'],u=function(e){if(!e.isTrusted)return;ok=1;ev.forEach(function(n){removeEventListener(n,u,true);});if(w)go();};ev.forEach(function(n){addEventListener(n,u,{capture:true,passive:true});});}document.addEventListener('DOMContentLoaded',function(){if(document.querySelector('script[src*="/_next/"]'))setTimeout(go,5000);else go();});})(location.hostname);`;
export function AdSenseScript(){return <><script dangerouslySetInnerHTML={{__html:adsLoaderJs()}}/><AdsAfterHydrate/></>;}
