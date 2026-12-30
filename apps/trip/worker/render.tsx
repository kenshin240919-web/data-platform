// Detail page HTML for places served from D1: the same ShellView/DetailView as the static build, plus the same <head>.
import {renderToString} from 'react-dom/server';
import type {Place,Status} from '../../../packages/ui/src/types';
import {DetailView,PARKING_NEAR,ShellView,placeDescription,type Nearby} from '../../../packages/ui/src/views';
import {detailPath,IMAGE_FALLBACK} from '../../../packages/ui/src/kinds';
import {ADSENSE_CLIENT,AD_FILL} from '../../../packages/ui/src/adsense';
import {adsLoaderJs} from '../../../packages/ui/src/adsense-script';
import {CALENDAR_JS,CalendarView,FestivalDetail,FestivalHome,calendarPath,festivalDescription,festivalTitle,indexMonth,monthDescription,monthTitle} from '../lib/festival-views';
import {FESTIVAL_ADS,dated,noteFor,type FestivalNotes} from '../lib/festival';
import {EXTRA_NOTES} from '../lib/festival-extra';
import festivalNotes from '../data/festival-notes.json';
import {gaInline} from '../../../packages/ui/src/ga-script';

const ORIGIN='https://trip.guidejung.com';
const NAVER='195cb1e9feccc177b628910264a591df2668c259';
const CLARITY='yxgv6hkcoz';
const GA='G-WN326BYC7E';
const esc=(s:string)=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]!));

export const NOTES:FestivalNotes={...festivalNotes as unknown as FestivalNotes,...EXTRA_NOTES};

/** One page: the same <head> as the static build. styles: its <link rel="stylesheet"> tags (hashed file names change every build).
 *  ads=false: no ad loader and no ad slots on the page. */
function page({path,title,description,image=ORIGIN+'/og.png?v=2',index,styles,body,script,ads=true}:{path:string;title:string;description:string;image?:string;index:boolean;styles:string;body:string;script:string;ads?:boolean}){
  const url=ORIGIN+path,T=esc(title),DESC=esc(description);
  const clarity=`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY}");`;
  return `<!DOCTYPE html><html lang="ko"><head><meta charSet="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="color-scheme" content="light dark"/><script async src="https://www.googletagmanager.com/gtag/js?id=${GA}"></script><script>${gaInline(GA)}</script><script>${IMAGE_FALLBACK}</script>${styles}`
    +(ads?`<script>${adsLoaderJs(ADSENSE_CLIENT)}</script>`:'')
    +`<title>${T}</title><meta name="description" content="${DESC}"/><meta name="robots" content="${index?'index':'noindex'}, follow"/>`
    +`<link rel="canonical" href="${url}"/><link rel="alternate" type="application/rss+xml" href="${ORIGIN}/rss.xml"/><meta name="naver-site-verification" content="${NAVER}"/>`
    +`<meta property="og:title" content="${T}"/><meta property="og:description" content="${DESC}"/><meta property="og:url" content="${url}"/><meta property="og:site_name" content="내근처 여행"/><meta property="og:locale" content="ko_KR"/><meta property="og:type" content="website"/><meta property="og:image" content="${esc(image)}"/>`
    +`<meta name="twitter:card" content="summary_large_image"/><meta name="twitter:image" content="${esc(image)}"/><meta name="twitter:title" content="${T}"/><meta name="twitter:description" content="${DESC}"/><link rel="icon" href="/icon.svg"/><link rel="apple-touch-icon" href="/apple-touch-icon.png"/><link rel="manifest" href="/manifest.webmanifest"/><script>${clarity}</script></head>`
    // Not hydrated (no Next.js runtime): fill the manual ad slots here.
    +`<body>${body}${ads?AD_FILL:''}<script>${script}</script></body></html>`;
}

export function detailHtml({place,nearby,status,styles,today}:{place:Place;nearby:Nearby[];status:Status|null;styles:string;today:string}){
  // 축제는 날짜·확인 표시가 먼저 나오는 전용 화면(날짜가 없는 자료는 예전 화면 그대로).
  const fest=place.kind==='festival'&&dated(place),note=fest?noteFor(place,NOTES):undefined;
  const view=fest?<FestivalDetail place={place} nearby={nearby} today={today} notes={NOTES}/>:<DetailView place={place} nearby={nearby} today={today}/>;
  return page({path:detailPath(place),title:`${fest?festivalTitle(place):place.name} | 내근처 여행`,description:fest?festivalDescription(place,note):placeDescription(place),image:place.images?.[0]?.url||undefined,
    index:place.indexable&&!place.is_demo,styles,body:renderToString(<ShellView status={status}>{view}</ShellView>),script:PARKING_NEAR,ads:!fest||FESTIVAL_ADS});
}

type Cal={status:Status|null;styles:string;today:string;items:Place[];months:string[]};
export function festivalHomeHtml({status,styles,today,items,months}:Cal){
  return page({path:'/festival',title:'전국 축제 달력: 이번 주말 축제 일정 | 내근처 여행',description:'오늘 열리는 축제와 이번 주말 축제를 달력에서 날짜별로 찾아보세요. 전국 축제의 기간·시간·요금과 날짜가 바뀐 소식까지 한곳에 모았어요.',
    index:true,styles,ads:FESTIVAL_ADS,script:CALENDAR_JS,body:renderToString(<ShellView status={status}><FestivalHome items={items} months={months} today={today} notes={NOTES}/></ShellView>)});
}
export function calendarHtml({status,styles,today,items,months,month,sido,regions}:Cal&{month:string;sido:string|null;regions:{slug:string;n:number}[]}){
  return page({path:calendarPath(month,sido),title:`${monthTitle(month,sido)}: 날짜별 달력 | 내근처 여행`,description:monthDescription(month,sido,items),index:indexMonth(items,month),styles,ads:FESTIVAL_ADS,script:CALENDAR_JS,
    body:renderToString(<ShellView status={status}><CalendarView month={month} sido={sido} items={items} regions={regions} months={months} today={today} notes={NOTES}/></ShellView>)});
}
