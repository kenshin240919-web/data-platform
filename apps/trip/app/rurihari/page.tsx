import type {Metadata} from 'next';
import {JsonLd,breadcrumbLd,Faq} from '@guidejung/ui/seo';
import stays from '../../data/rurihari.json';
import '../trip.css';
import '../trip.dark.css';
// 인스타그램 @rurihari_dad 릴스에 나온 숙소 모음. 새 릴스는 data/rurihari.json 맨 위에 한 줄 추가하면 카드가 생김.
// photo(선택): public 안의 그림 주소(예: '/rurihari/1.jpg') — 릴스 화면 캡처만, 쿠팡 상품 사진은 쓰지 않음.
type Stay={name:string;area:string;title:string;coupang:string;reel:string;photo?:string};
const LIST=stays as Stay[];
const PAGE='https://trip.guidejung.com/rurihari';
const TITLE='루리하리 아빠가 고른 아이랑 숙소';
const IG='https://www.instagram.com/rurihari_dad/';
const AD='[광고] 이 페이지는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
const DESC=`두 딸 아빠가 릴스로 소개한 아이랑 갈 숙소 ${LIST.length}곳(키즈풀빌라·키즈펜션·키즈호텔). 마음에 드는 숙소를 눌러 쿠팡에서 가격과 날짜를 확인해 보세요.`;
export const metadata:Metadata={title:`${TITLE} | 내근처 여행`,description:DESC,alternates:{canonical:PAGE},robots:{index:true,follow:true},
  openGraph:{images:'https://trip.guidejung.com/og.png?v=2',title:TITLE,description:DESC,url:PAGE,siteName:'내근처 여행',locale:'ko_KR',type:'website'},twitter:{card:'summary_large_image'}};

export default function Rurihari(){
  return <article className="section rh">
    <nav className="breadcrumbs"><a href="/">내근처 여행</a><span>›</span><a href="/kids">아이와 함께 갈 곳</a><span>›</span><span>루리하리 아빠 숙소</span></nav>
    <h1>{TITLE}</h1>
    <p className="rh-lead">두 딸 아빠가 릴스로 소개한 숙소를 한곳에 모았어요. 마음에 드는 숙소를 눌러 가격과 날짜를 확인해 보세요.</p>
    <a className="rh-ig" href={IG} target="_blank" rel="noopener" data-ev="rh_instagram" data-box="top">📷 인스타그램 @rurihari_dad</a>
    <p className="rh-ad">{AD}</p>
    <ol className="rh-list">{LIST.map((s,i)=><li key={s.reel} className="rh-card">
      {s.photo&&<img className="rh-photo" src={s.photo} alt={`${s.name} 릴스 화면`} loading={i<2?'eager':'lazy'}/>}
      <div className="rh-body">
        <p className="rh-area">📍 {s.area}</p>
        <h2>{s.name}</h2>
        <p className="rh-title">“{s.title}”</p>
        <div className="rh-actions">
          <a className="button rh-buy" href={s.coupang} target="_blank" rel="sponsored nofollow noopener" data-ev="rh_coupang" data-box={String(i+1)}>쿠팡에서 가격 보기</a>
          <a className="rh-reel" href={s.reel} target="_blank" rel="noopener" data-ev="rh_reel" data-box={String(i+1)}>릴스 보기 ›</a>
        </div>
      </div>
    </li>)}</ol>
    <p className="rh-note">가격과 시설은 날짜·객실마다 달라요. 예약 전에 꼭 확인해 주세요.</p>
    <p className="rh-ad">{AD}</p>
    <a className="rh-more" href="/kids">🧒 아이와 함께 갈 곳 더 보기 — 한국관광공사 정보로 모은 여행지 ›</a>
    <Faq items={[
      ['어떤 숙소가 있나요?',`인스타그램 @rurihari_dad 릴스에 나온 아이랑 갈 숙소 ${LIST.length}곳입니다. 최근 릴스 순으로 ${LIST.slice(0,3).map(s=>`${s.name}(${s.area})`).join('·')} 등이 있습니다.`],
      ['가격과 예약 가능한 날짜는 어디서 보나요?','숙소마다 ‘쿠팡에서 가격 보기’를 누르면 쿠팡에서 날짜별 가격과 객실을 확인할 수 있습니다. 가격과 시설은 날짜·객실마다 달라 이 페이지에는 적지 않았습니다.'],
    ]}/>
    <JsonLd data={breadcrumbLd([['내근처 여행','https://trip.guidejung.com/'],['아이와 함께 갈 곳','https://trip.guidejung.com/kids'],[TITLE,PAGE]])}/>
    <JsonLd data={{'@context':'https://schema.org','@type':'ItemList',name:TITLE,itemListElement:LIST.map((s,i)=>({'@type':'ListItem',position:i+1,name:`${s.name} (${s.area})`}))}}/>
  </article>;
}
