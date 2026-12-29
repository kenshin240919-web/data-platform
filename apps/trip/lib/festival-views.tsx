// 축제 달력(/festival, /calendar/2027-01[/지역])과 축제 상세 화면. Worker가 D1에서 그려 내보내고 React는 실행되지 않으므로 눌러서 거르는 동작은 CALENDAR_JS가 한다.
import Link from '../../../packages/ui/src/link';
import {detailPath} from '../../../packages/ui/src/kinds';
import {Actions} from '../../../packages/ui/src/favlist';
import {CareBox} from '../../../packages/ui/src/care';
import {AdSlot} from '../../../packages/ui/src/ads';
import {Cards} from '../../../packages/ui/src/cards';
import {safeUrl,type Nearby} from '../../../packages/ui/src/views';
import {Faq,JsonLd,breadcrumbLd,eun,type QA} from '../../../packages/ui/src/seo';
import {SITES,Connect,GENERIC,linksNear,nearArea} from '../../../packages/ui/src/network';
import {FESTIVAL_ADS,MIN_INDEX,SIDO_SLUG,THEMES,WEEK,addDays,addMonths,areaShort,byStart,cleanText,countByDay,dated,dayKo,diffDays,festivalTitle,grid,isLastYearText,isLong,monthLabel,monthRange,noteFor,overlaps,periodKo,previousDates,sidoLabel,sidoSlug,stateOf,themesOf,weekday,weekend,type DateRange,type FestivalNote,type FestivalNotes,type Place,type Theme} from './festival';

// 아래 둘은 packages/ui/src/views.tsx와 같은 코드. packages/를 고치면 모든 사이트가 다시 배포되므로 여행 쪽에 따로 둔다.
const hasPt=(p:{latitude?:unknown;longitude?:unknown})=>{const a=Number(p.latitude),o=Number(p.longitude);return Number.isFinite(a)&&Number.isFinite(o)&&a!==0&&o!==0;};
const NEAR_TITLE:Record<string,string>={place:'주변 가볼만한곳',food:'주변 맛집',stay:'근처 숙소',festival:'주변 축제·행사',shop:'주변 쇼핑',course:'주변 여행코스'};
const NEAR_TAB:Record<string,string>={place:'🏞️ 가볼만한곳',food:'🍽️ 맛집',stay:'🛏️ 숙소',festival:'🎉 축제',shop:'🛍️ 쇼핑',course:'🧭 여행코스'};
/** 주변 20km by kind as tabs (CSS-only radios: detail pages from the Worker have no React runtime). Up to 8 cards each. */
function NearbyTabs({groups,nearUrl}:{groups:Nearby[];nearUrl:(kind:string)=>string}){
  if(!groups.length)return null;
  return <section className="near-tabs" aria-label="주변에서 함께 둘러볼 곳"><div className="section-heading"><h2>주변에서 함께 둘러볼 곳</h2><span className="muted small">20km 안 · 가까운 순</span></div>
    {groups.map((g,i)=><input key={g.kind} type="radio" name="near-tab" id={`near-${g.kind}`} className="near-radio" defaultChecked={i===0}/>)}
    <div className="near-labels" role="tablist">{groups.map(g=><label key={g.kind} htmlFor={`near-${g.kind}`} className={`near-label near-label-${g.kind}`}>{NEAR_TAB[g.kind]??g.kind}<span>{Number(g.total??g.items.length).toLocaleString()}</span></label>)}</div>
    {groups.map(g=><div key={g.kind} className={`near-panel near-panel-${g.kind}`}><Cards items={g.items}/>{(g.total??0)>g.items.length&&<a className="near-more" href={nearUrl(g.kind)}>{NEAR_TITLE[g.kind]} {Number(g.total).toLocaleString()}곳 모두 보기 →</a>}</div>)}
  </section>;
}

const HOME='/festival',TRIP=SITES.trip.url;
export const calendarPath=(month:string,sido?:string|null)=>`/calendar/${month}${sido?'/'+sido:''}`;
const won=(n:number)=>n.toLocaleString('ko-KR');
const yes=(p:Place,k:string)=>p.conditions?.[k]===true;
const feeWord=(p:Place)=>yes(p,'free')?'무료':/유료|원/.test(p.fee??'')?'유료':'';
const range=(p:Place):DateRange=>[p.start_date!,p.end_date!];

function Row({p,today,notes,year=today.slice(0,4)}:{p:Place;today:string;notes:FestivalNotes;year?:string}){
  const note=noteFor(p,notes),st=stateOf(p,today,note),themes=themesOf(p.name),fee=feeWord(p),photo=p.images?.[0];
  return <li className="fc-row" data-s={p.start_date} data-e={p.end_date} data-t={[...themes,...(yes(p,'free')?['free']:[]),...(yes(p,'kids')?['kids']:[])].join(' ')} data-r={sidoSlug(p.region_name)??''} data-long={isLong(p)?'1':undefined}>
    <a href={detailPath(p)} data-ev="fc_row"><span className="fc-pic" aria-hidden="true">{THEMES[themes[0]]?.icon??'🎪'}{photo&&<figure><img src={photo.url} alt="" loading="lazy"/></figure>}</span>
      <span className="fc-body"><span className="fc-top"><em className={`fc-state ${st.key}`}>{st.label}</em>{note&&<em className="fc-ok">날짜 확인함</em>}</span>
        <b>{p.name}</b><span className="fc-date">{periodKo(range(p),{year})}</span><span className="fc-meta">{areaShort(p.region_name)}{fee&&` · ${fee}`}</span></span></a></li>;
}
function Rows({title,items,today,notes,year}:{title:string;items:Place[];today:string;notes:FestivalNotes;year?:string}){
  return items.length?<section className="fc-sec"><h2>{title} <small>{won(items.length)}곳</small></h2><ul className="fc-list">{items.map(p=><Row key={p.id} p={p} today={today} notes={notes} year={year}/>)}</ul></section>:null;
}
/** 첫 화면 카드의 날짜 표: 지금 가장 필요한 날짜 하나를 크게(열리는 중이면 끝나는 날, 아직이면 시작하는 날). */
export function dateFace(p:Place,today:string,note?:FestivalNote){
  const st=stateOf(p,today,note),md=(d:string)=>`${Number(d.slice(5,7))}/${Number(d.slice(8))}`,w=(d:string)=>WEEK[weekday(d)]+'요일';
  if(st.key==='cancelled'||st.key==='postponed')return {top:st.label,big:md(p.start_date!),foot:st.key==='cancelled'?'올해는 안 열려요':'새 날짜 기다리는 중'};
  if(p.start_date!<=today)return p.end_date===today?{top:st.label,big:md(today),foot:'마지막 날'}:{top:st.label,big:'~'+md(p.end_date!),foot:w(p.end_date!)+'까지'};
  return {top:st.label,big:md(p.start_date!),foot:w(p.start_date!)+(p.start_date===p.end_date?' 하루':' 시작')};
}
function FaceCard({p,today,notes}:{p:Place;today:string;notes:FestivalNotes}){
  const note=noteFor(p,notes),themes=themesOf(p.name),fee=feeWord(p),f=dateFace(p,today,note);
  return <li className="fc-row" data-s={p.start_date} data-e={p.end_date} data-t={[...themes,...(yes(p,'free')?['free']:[]),...(yes(p,'kids')?['kids']:[])].join(' ')} data-r={sidoSlug(p.region_name)??''}>
    <a href={detailPath(p)} data-ev="fc_card"><span className={`fk-date ${themes[0]??'etc'}`}><em>{f.top}</em>{' '}<strong>{f.big}</strong>{' '}<span>{f.foot}</span></span>
      <span className="fk-body"><span className="fc-meta">{areaShort(p.region_name)}{fee&&` · ${fee}`}</span>{' '}<b>{p.name}</b>{' '}{p.start_date!<p.end_date!&&<><span className="fc-date">{p.start_date!<=today?`${dayKo(p.start_date!)}부터`:`${dayKo(p.end_date!)}까지`}</span>{' '}</>}{note&&<em className="fc-ok">날짜 확인함</em>}</span></a></li>;
}
function Faces({title,items,today,notes}:{title:string;items:Place[];today:string;notes:FestivalNotes}){
  return items.length?<section className="fc-sec"><h2>{title} <small>{won(items.length)}곳</small></h2><ul className="fk">{items.map(p=><FaceCard key={p.id} p={p} today={today} notes={notes}/>)}</ul></section>:null;
}
/** 오늘부터 5주를 한 줄로: 옆으로 밀어 날짜를 고른다(누르는 동작은 달력 칸과 같다). */
function Strip({from,to,items,today}:{from:string;to:string;items:Place[];today:string}){
  const n=countByDay(items,[from,to]),days=Array.from({length:diffDays(from,to)+1},(_,i)=>addDays(from,i));
  return <div className="fk-strip" role="group" aria-label="날짜 고르기">{days.map((d,i)=><button key={d} type="button" data-d={d} aria-pressed="false" className={weekday(d)===0?'sun':weekday(d)===6?'sat':''} aria-label={`${dayKo(d)} 축제 ${n[d]??0}곳`}><small>{d===today?'오늘':WEEK[weekday(d)]}</small><b>{i===0||d.endsWith('-01')?`${Number(d.slice(5,7))}/${Number(d.slice(8))}`:Number(d.slice(8))}</b><i>{n[d]||''}</i></button>)}</div>;
}

function LongRun({items,today,notes,year}:{items:Place[];today:string;notes:FestivalNotes;year?:string}){
  return items.length?<details className="fc-long"><summary>오래 열리는 상시 행사 {won(items.length)}곳</summary><p className="fc-note">석 달 넘게 이어지는 공연·전시·교대의식이라 달력의 숫자에는 넣지 않았어요.</p><ul className="fc-list">{items.map(p=><Row key={p.id} p={p} today={today} notes={notes} year={year}/>)}</ul></details>:null;
}

function Grid({from,to,items,today,label}:{from:string;to:string;items:Place[];today:string;label:string}){
  const n=countByDay(items,[from,to]),max=Math.max(1,...Object.values(n));
  return <table className="fc-cal" aria-label={label}><thead><tr>{WEEK.map((w,i)=><th key={w} scope="col" className={i===0?'sun':i===6?'sat':''}>{w}</th>)}</tr></thead>
    <tbody>{grid(from,to).map(week=><tr key={week[0].date}>{week.map(({date,in:inside},i)=>{
      const c=n[date]??0,first=date.endsWith('-01')||date===from;
      return <td key={date}>{inside?<button type="button" data-d={date} aria-pressed="false" className={[i===0?'sun':i===6?'sat':'',date===today?'today':'',date<today?'past':'',c?`h${Math.min(4,Math.ceil(c/max*4))}`:''].filter(Boolean).join(' ')} aria-label={`${dayKo(date)} 축제 ${c}곳`}><b>{first?`${Number(date.slice(5,7))}/${Number(date.slice(8))}`:Number(date.slice(8))}</b><i>{c||''}</i></button>:<span/>}</td>;})}</tr>)}</tbody></table>;
}
/** 유형·무료·아이, 지역 단추. 화면 안에서만 거르고 주소는 만들지 않는다(얇은 페이지 방지). */
function Filters({items,regions=true}:{items:Place[];regions?:boolean}){
  const short=items.filter(p=>!isLong(p)),count=(f:(p:Place)=>boolean)=>short.filter(f).length;
  const chips:[string,string,number][]=[...(Object.keys(THEMES) as Theme[]).map((t):[string,string,number]=>[t,`${THEMES[t].icon} ${THEMES[t].label}`,count(p=>themesOf(p.name).includes(t))]),['free','무료',count(p=>yes(p,'free'))],['kids','아이와 함께',count(p=>yes(p,'kids'))]];
  const areas=SIDO_SLUG.map(([slug,label]):[string,string,number]=>[slug,label,count(p=>sidoSlug(p.region_name)===slug)]).filter(x=>x[2]);
  return <div className="fc-filters"><div role="group" aria-label="유형">{chips.filter(x=>x[2]).map(([k,l,n])=><button key={k} type="button" data-f={k} aria-pressed="false">{l}<small>{n}</small></button>)}</div>
    {regions&&areas.length>1&&<div role="group" aria-label="지역">{areas.map(([k,l,n])=><button key={k} type="button" data-g={k} aria-pressed="false">{l}<small>{n}</small></button>)}</div>}</div>;
}
const Picked=()=><div className="fc-picked" hidden><p aria-live="polite"/><button type="button" className="fc-clear">모두 보기</button></div>;
const Empty=()=><p className="fc-none" hidden>고른 조건에 맞는 축제가 없어요. 다른 날짜나 지역을 눌러 보세요.</p>;

/** 달력을 눌러 거르는 동작. 화면이 바뀌어도(시안) 되도록 문서 전체에서 한 번만 듣는다. */
export const CALENDAR_JS=`(function(){if(window.__fc)return;window.__fc=1;var W='일월화수목금토';
function ko(d){var x=new Date(d+'T00:00:00Z');return (x.getUTCMonth()+1)+'월 '+x.getUTCDate()+'일('+W[x.getUTCDay()]+')';}
function on(r,a){return [].map.call(r.querySelectorAll('['+a+'][aria-pressed=true]'),function(b){return b.getAttribute(a);});}
function apply(r){var d=on(r,'data-d')[0],f=on(r,'data-f'),g=on(r,'data-g')[0],any=d||g||f.length,n=0,by={};
r.querySelectorAll('.fc-row').forEach(function(x){var t=(x.dataset.t||'').split(' '),ok=(!g||x.dataset.r===g)&&f.every(function(k){return t.indexOf(k)>=0;});
if(ok&&!x.dataset.long)r.querySelectorAll('[data-d]').forEach(function(b){var y=b.dataset.d;if(x.dataset.s<=y&&x.dataset.e>=y)by[y]=(by[y]||0)+1;});
ok=ok&&(!d||(x.dataset.s<=d&&x.dataset.e>=d));x.hidden=!ok;if(ok&&!x.dataset.long)n++;});
r.querySelectorAll('[data-d]').forEach(function(b){var c=by[b.dataset.d]||0;b.querySelector('i').textContent=c||'';b.classList.toggle('zero',!c);b.setAttribute('aria-label',ko(b.dataset.d)+' 축제 '+c+'곳');});
r.querySelectorAll('.fc-sec,.fc-long').forEach(function(s){s.hidden=!s.querySelector('.fc-row:not([hidden])');});
var p=r.querySelector('.fc-picked');p.hidden=!any;r.querySelector('.fc-none').hidden=n>0;
var names=[].map.call(r.querySelectorAll('[data-f][aria-pressed=true],[data-g][aria-pressed=true]'),function(b){return b.firstChild.textContent;});
p.querySelector('p').textContent=(d?ko(d)+' ':'')+(names.length?names.join(' · ')+' ':'')+'축제 '+n+'곳';}
document.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('.fc button');if(!b)return;var r=b.closest('.fc');
if(b.classList.contains('fc-clear')){r.querySelectorAll('[aria-pressed=true]').forEach(function(x){x.setAttribute('aria-pressed','false');});return apply(r);}
var a=b.dataset.d?'data-d':b.dataset.g?'data-g':b.dataset.f?'data-f':'';if(!a)return;var was=b.getAttribute('aria-pressed')==='true';
if(a!=='data-f')r.querySelectorAll('['+a+'][aria-pressed=true]').forEach(function(x){x.setAttribute('aria-pressed','false');});
b.setAttribute('aria-pressed',was?'false':'true');apply(r);
if(a==='data-d'&&!was){var p=r.querySelector('.fc-picked');if(p.getBoundingClientRect().top>innerHeight*0.7)p.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth',block:'center'});}});})();`;

/** 검색엔진용 행사 하나. 연기는 이전 시작일까지, 취소·잠정 연기는 그 상태로. */
export function eventLd(p:Place,note?:FestivalNote){
  const prev=previousDates(p,note),st=stateOf(p,p.start_date!,note).key;
  const status=st==='cancelled'?'EventCancelled':st==='postponed'?'EventPostponed':prev?'EventRescheduled':'EventScheduled';
  return {'@type':'Event',name:p.name,startDate:p.start_date,endDate:p.end_date,eventStatus:`https://schema.org/${status}`,...(status==='EventRescheduled'?{previousStartDate:prev![0]}:{}),eventAttendanceMode:'https://schema.org/OfflineEventAttendanceMode',
    url:TRIP+detailPath(p),location:{'@type':'Place',name:p.address||p.region_name,address:{'@type':'PostalAddress',streetAddress:p.address,addressRegion:p.region_name,addressCountry:'KR'},...(hasPt(p)?{geo:{'@type':'GeoCoordinates',latitude:Number(p.latitude),longitude:Number(p.longitude)}}:{})},
    ...(p.images?.length?{image:p.images.slice(0,3).map(i=>i.url)}:{}),...(yes(p,'free')?{isAccessibleForFree:true}:{}),...(p.organizer?{organizer:{'@type':'Organization',name:p.organizer}}:{})};
}
const SOURCE='축제 자료는 한국관광공사 공식 정보를 하루 여러 번 받아 고치고, ‘날짜 확인함’ 표시가 있는 축제는 주최 측 안내나 언론 보도와 날짜를 한 번 더 맞춰 봤어요. 지역 공연과 전시 같은 행사도 함께 들어 있어요.';
const some=(items:Place[],n=3)=>items.slice(0,n).map(p=>`${p.name}(${periodKo(range(p),{days:false})})`).join(', ');

/** /festival: 오늘부터 5주 달력. 달별 페이지와 내용이 겹치지 않게 이번 주말 중심으로 보여 준다. */
export const HOME_DAYS=35;
export const homeRange=(today:string):DateRange=>[addDays(today,-weekday(today)),addDays(today,HOME_DAYS-1-weekday(today))];
export function FestivalHome({items,months,today,notes}:{items:Place[];months:string[];today:string;notes:FestivalNotes}){
  const [,to]=homeRange(today),we=weekend(today),open=items.filter(p=>dated(p)&&p.end_date!>=today&&p.start_date!<=to);
  const short=open.filter(p=>!isLong(p)).sort((a,b)=>diffDays(a.start_date!,a.end_date!)-diffDays(b.start_date!,b.end_date!)||byStart(a,b));
  const wk=short.filter(p=>overlaps(p,we)),before=short.filter(p=>!overlaps(p,we)&&p.start_date!<=we[1]).sort(byStart),next=short.filter(p=>p.start_date!>we[1]).sort(byStart);
  const now=short.filter(p=>p.start_date!<=today);
  const qa:QA[]=[['이번 주말에 열리는 축제는 무엇인가요?',wk.length?`${periodKo(we)}에는 전국에서 ${won(wk.length)}곳이 열립니다. ${some(wk)} 등이 있습니다.`:''],
    ['내 주변 축제는 어떻게 찾나요?','‘내 주변 축제’를 누르고 위치를 허용하면 가까운 순서로 보여 드립니다. 달력에서 지역 단추를 눌러도 됩니다.'],['축제 날짜는 믿을 수 있나요?',SOURCE+' 날씨에 따라 갑자기 바뀔 수 있으니 떠나기 전에 문의처로 확인하세요.']];
  return <section className="section fc fk-home" data-fc="home"><nav className="breadcrumbs" aria-label="현재 위치"><Link href="/">여행</Link><span>/</span><span>축제 달력</span></nav>
    <div className="fk-head"><h1>전국 축제 달력</h1><a className="fk-cal" href={calendarPath(we[0].slice(0,7))}>🗓️ 달력으로 보기</a></div>
    <p className="fc-lead">오늘 {dayKo(today)}, 전국에서 축제 <b>{won(now.length)}곳</b>이 열리고 있어요. 이번 주말에는 <b>{won(wk.length)}곳</b>에 갈 수 있어요.</p>
    <Strip from={today} to={to} items={short} today={today}/><Filters items={open}/><Picked/><Empty/>
    <Faces title="주말 전에 볼 수 있어요" items={before} today={today} notes={notes}/><Faces title={`이번 주말 (${periodKo(we,{days:false})})`} items={wk} today={today} notes={notes}/>
    {FESTIVAL_ADS&&<AdSlot/>}<Faces title="곧 시작해요" items={next} today={today} notes={notes}/><LongRun items={open.filter(isLong)} today={today} notes={notes}/>
    <div className="fc-go"><a className="button" href="/search?kind=festival" data-ev="fc_near">📍 내 주변 축제</a>{months.map(m=><a key={m} className="fc-month" href={calendarPath(m)}>{Number(m.slice(5))}월 달력</a>)}</div>
    <p className="fc-source">{SOURCE}</p><Connect title="떠나기 전에 확인하세요" items={[GENERIC.weather,GENERIC.traffic,GENERIC.parking,GENERIC.charge]}/><Faq items={qa}/>
    <JsonLd data={breadcrumbLd([['내근처 여행',TRIP+'/'],['축제 달력',TRIP+HOME]])}/><JsonLd data={{'@context':'https://schema.org','@type':'ItemList',name:'이번 주말 전국 축제',itemListElement:wk.slice(0,20).map((p,i)=>({'@type':'ListItem',position:i+1,item:eventLd(p,noteFor(p,notes))}))}}/></section>;
}

export const monthTitle=(m:string,sido?:string|null)=>`${monthLabel(m)} ${sido?sidoLabel(sido):'전국'} 축제 일정`;
export function monthDescription(m:string,sido:string|null,items:Place[]){
  const s=items.filter(p=>!isLong(p));return `${monthLabel(m)} ${sido?sidoLabel(sido)+' 지역':'전국'}에서 열리는 축제 ${won(s.length)}곳을 날짜별 달력으로 정리했어요. ${some([...s].sort((a,b)=>byStart(b,a)))} 등 기간·요금·장소를 확인하세요.`;
}
/** 달별(시도별) 달력. items: 그 달에 하루라도 열리는 축제(시도 페이지면 그 시도만). regions: 5곳 이상이라 따로 페이지가 있는 시도. */
export function CalendarView({month,sido,items,regions,months,today,notes}:{month:string;sido:string|null;items:Place[];regions:{slug:string;n:number}[];months:string[];today:string;notes:FestivalNotes}){
  const r=monthRange(month),mine=items.filter(p=>overlaps(p,r)),short=mine.filter(p=>!isLong(p)).sort(byStart),fresh=short.filter(p=>p.start_date!>=r[0]),on=short.filter(p=>p.start_date!<r[0]);
  const place=sido?sidoLabel(sido)!:'전국',mm=`${Number(month.slice(5))}월`,free=short.filter(p=>yes(p,'free'));
  const nav=(m:string,l:string)=>months.includes(m)?<a href={calendarPath(m)}>{l}</a>:<span/>;const title=monthTitle(month,sido);
  const qa:QA[]=[[`${title}은 몇 곳인가요?`,`${monthLabel(month)}에 ${place}에서 열리는 축제는 ${won(short.length)}곳이고, 이 가운데 ${won(fresh.length)}곳이 ${mm}에 시작합니다(석 달 넘게 이어지는 상시 행사는 뺀 수).`],
    [`${mm}에 새로 시작하는 ${place} 축제는 무엇인가요?`,fresh.length?`${some(fresh,6)} 등이 있습니다.`:''],[`무료로 갈 수 있는 ${mm} 축제가 있나요?`,free.length?`입장이 무료인 축제는 ${won(free.length)}곳입니다. ${some(free,4)} 등이 있습니다. 체험은 따로 돈을 낼 수 있습니다.`:''],
    ['축제 날짜가 바뀌기도 하나요?','네. 겨울 얼음 축제와 봄꽃 축제는 날씨에 따라 자주 바뀝니다. 바뀐 축제는 상세 화면에 이전 날짜를 함께 적어 두었고, 떠나기 전에 문의처로 확인하시는 것이 안전합니다.']];
  return <section className="section fc" data-fc="month"><nav className="breadcrumbs" aria-label="현재 위치"><Link href="/">여행</Link><span>/</span><a href={HOME}>축제 달력</a>{sido&&<><span>/</span><a href={calendarPath(month)}>{monthLabel(month)}</a></>}</nav>
    <h1>{title}</h1><p className="fc-lead">{place}에서 축제 <b>{won(short.length)}곳</b>이 열려요. {fresh.length>0&&<>그 가운데 <b>{won(fresh.length)}곳</b>이 {mm}에 시작해요.</>}</p>
    <nav className="fc-nav" aria-label="다른 달">{nav(addMonths(month,-1),`← ${Number(addMonths(month,-1).slice(5))}월`)}<strong>{monthLabel(month)}</strong>{nav(addMonths(month,1),`${Number(addMonths(month,1).slice(5))}월 →`)}</nav>
    <Grid from={r[0]} to={r[1]} items={short} today={today} label={`${title} 달력`}/><p className="fc-hint">날짜를 누르면 그날 열리는 축제만 보여요. 숫자는 열리는 축제 수예요.</p>
    <Filters items={mine} regions={!sido}/><Picked/><Empty/>
    <Rows title={`${mm}에 시작하는 축제`} items={fresh} today={today} notes={notes} year={month.slice(0,4)}/>{FESTIVAL_ADS&&<AdSlot/>}<Rows title="지난달부터 이어지는 축제" items={on} today={today} notes={notes} year={month.slice(0,4)}/><LongRun items={mine.filter(isLong)} today={today} notes={notes} year={month.slice(0,4)}/>
    {regions.length>0&&<nav className="fc-areas" aria-label={`${mm} 지역별 축제`}><h2>{sido?`${mm} 다른 지역 축제`:`${mm} 축제, 지역별로 보기`}</h2><div>{regions.filter(x=>x.slug!==sido).map(x=><a key={x.slug} href={calendarPath(month,x.slug)}>{sidoLabel(x.slug)} <small>{won(x.n)}곳</small></a>)}{sido&&<a href={calendarPath(month)}>전국 모두 보기</a>}</div></nav>}
    <p className="fc-source">{SOURCE}</p><Connect title="떠나기 전에 확인하세요" items={[GENERIC.weather,GENERIC.traffic,GENERIC.parking,GENERIC.charge]}/><Faq items={qa}/>
    <JsonLd data={breadcrumbLd([['내근처 여행',TRIP+'/'],['축제 달력',TRIP+HOME],[monthLabel(month),TRIP+calendarPath(month)],...(sido?[[sidoLabel(sido)!,TRIP+calendarPath(month,sido)] as [string,string]]:[])])}/>
    <JsonLd data={{'@context':'https://schema.org','@type':'ItemList',name:title,numberOfItems:short.length,itemListElement:[...fresh,...on].slice(0,50).map((p,i)=>({'@type':'ListItem',position:i+1,item:eventLd(p,noteFor(p,notes))}))}}/></section>;
}
export const indexMonth=(items:Place[],month:string)=>items.filter(p=>overlaps(p,monthRange(month))&&!isLong(p)).length>=MIN_INDEX;

export {festivalTitle};
export function festivalDescription(p:Place,note?:FestivalNote){
  const prev=previousDates(p,note),text=`${p.name}: ${periodKo(range(p),{days:false})}, ${areaShort(p.region_name)}.${prev?` 원래 ${periodKo(prev,{days:false})}에서 바뀐 날짜예요.`:''} ${(note?.summary??[cleanText(p.description)]).join(' ')}`;
  return text.length>155?text.slice(0,154).replace(/\s+\S*$/,'')+'…':text;
}
/** 축제 상세: 날짜·상태 → 핵심 표 → 확인일·출처 → 가는 길 → 볼거리 → 근처 → 자주 묻는 질문. */
export function FestivalDetail({place:p,nearby,today,notes}:{place:Place;nearby:Nearby[];today:string;notes:FestivalNotes}){
  const note=noteFor(p,notes),st=stateOf(p,today,note),prev=previousDates(p,note),pt=hasPt(p),lat=Number(p.latitude),lon=Number(p.longitude),month=(p.start_date!<today&&p.end_date!>=today?today:p.start_date!).slice(0,7);
  const official=p.official_url&&safeUrl(p.official_url)!=='#'?safeUrl(p.official_url):null,tel=(p.phone??'').match(/\d{2,4}-\d{3,4}(-\d{4})?/)?.[0];
  const about=cleanText(p.description),old=isLastYearText(p.description),program=(p.facilities??[]).filter(f=>f.name!=='행사소개').map(f=>({name:f.name,text:cleanText(f.description)})).filter(f=>f.text);
  const long=diffDays(p.start_date!,p.end_date!)+1,src=p.source_modified_at&&/^\d{8}/.test(p.source_modified_at)?`${Number(p.source_modified_at.slice(4,6))}월 ${Number(p.source_modified_at.slice(6,8))}일`:'';
  const qa:QA[]=[[`${p.name} 기간은 언제인가요?`,`${periodKo(range(p))}${long>1?`, ${won(long)}일 동안`:' 하루'} 열립니다.`+(prev?` 원래 ${periodKo(prev)}였다가 바뀌었습니다.`:'')],
    [`${p.name} 요금은 얼마인가요?`,note?.fees?`${note.fees.map(([a,b])=>`${a} ${b}`).join(', ')}입니다.${note.fee_note?' '+note.fee_note:''}`:p.fee&&p.fee!=='유료'?`한국관광공사 자료에는 "${cleanText(p.fee)}"로 나와 있습니다.`:p.fee?'유료입니다. 금액은 아직 확인하지 못했으니 공식 안내나 문의처에서 확인하세요.':''],
    ...(note?.faq??[]),[`${eun(p.name)} 어디에서 열리나요?`,p.address?`${p.address}에서 열립니다.`:'']];
  const Fact=({k,children}:{k:string;children:React.ReactNode})=><div><dt>{k}</dt><dd>{children}</dd></div>;
  return <section className="section detail fd"><nav className="breadcrumbs" aria-label="현재 위치"><Link href="/">여행</Link><span>/</span><a href={HOME}>축제 달력</a><span>/</span><a href={calendarPath(month)}>{monthLabel(month)}</a></nav>
    <h1>{p.name}</h1>
    <div className={`fd-when ${st.key}`}><em className={`fc-state ${st.key}`}>{st.label}</em><strong>{periodKo(range(p),{year:today.slice(0,4)})}</strong>{prev&&<p>날짜가 바뀌었어요. 원래는 <s>{periodKo(prev)}</s>였어요.</p>}
      {st.key==='ended'&&<p>올해 축제는 끝났어요. 다음 날짜가 나오면 이 화면에 그대로 올려요.</p>}{st.key==='cancelled'&&<p>올해는 열리지 않아요.</p>}{st.key==='postponed'&&<p>새 날짜가 아직 나오지 않았어요.</p>}</div>
    <Actions/>
    <h2 className="fd-h">한눈에 보기</h2><dl className="fd-facts"><Fact k="시간">{cleanText(p.hours)||'아직 확인하지 못했어요'}</Fact><Fact k="장소">{p.address||p.region_name}</Fact>
      <Fact k="요금">{note?.fees?<ul className="fd-fees">{note.fees.map(([a,b])=><li key={a}><span>{a}</span><b>{b}</b></li>)}</ul>:cleanText(p.fee)||'아직 확인하지 못했어요'}{note?.fee_note&&<small>{note.fee_note}</small>}</Fact>
      {p.phone&&<Fact k="문의">{tel?<a href={`tel:${tel}`} data-ev="fd_tel">{cleanText(p.phone)}</a>:cleanText(p.phone)}</Fact>}{p.organizer&&<Fact k="주최">{cleanText(p.organizer)}</Fact>}
      {official&&<Fact k="홈페이지"><a href={official} target="_blank" rel="noopener noreferrer" data-ev="fd_official">공식 안내 보기 ↗</a></Fact>}</dl>
    <p className={`fd-check${note?' ok':''}`}>{note?<><b>날짜 확인함</b> {dayKo(note.checked)}에 <a href={safeUrl(note.source.url)} target="_blank" rel="noopener noreferrer">{note.source.label}</a>에서 날짜를 맞춰 봤어요.</>:<><b>날짜 확인 전</b> 한국관광공사 자료{src&&`(${src} 수정)`}에 나온 날짜예요. 주최 측 안내와는 아직 맞춰 보지 못했으니, 떠나기 전에 문의처로 확인하세요.</>}</p>
    <h2 className="fd-h">가는 길</h2>{note?.access?.map(t=><p key={t}>{t}</p>)}<div className="fd-way">{pt?<a className="button" href={`https://map.kakao.com/link/to/${encodeURIComponent(p.name)},${lat},${lon}`} target="_blank" rel="noopener" data-ev="fd_map">🧭 길찾기</a>:<a className="button" href={`https://map.kakao.com/?q=${encodeURIComponent(p.address||p.name)}`} target="_blank" rel="noopener">🗺️ 지도에서 찾기</a>}{pt&&<a className="fc-month" href={`https://map.kakao.com/link/map/${encodeURIComponent(p.name)},${lat},${lon}`} target="_blank" rel="noopener">지도에서 위치 보기</a>}</div>
    {pt&&<p className="parking-near fd-park" data-lat={lat.toFixed(5)} data-lon={lon.toFixed(5)}><a href={`${SITES.parking.url}/region/${nearArea(lat,lon).charge}`}>🅿️ 근처 공영·무료 주차장 보기 →</a></p>}
    <h2 className="fd-h">어떤 축제인가요?</h2>{note?.summary?<><ul className="fd-sum">{note.summary.map(t=><li key={t}>{t}</li>)}</ul>{(about||program.length>0)&&<details className="fc-long"><summary>한국관광공사 소개글과 행사 내용</summary>{old&&<p className="fc-note">이 소개글에는 지난해 내용이 섞여 있어요.</p>}<p>{about}</p>{program.map(f=><p key={f.name}><b>{f.name}</b> {f.text}</p>)}</details>}</>
      :<>{old&&<p className="fc-note">한국관광공사가 지난해 내용이라고 밝힌 글이에요. 올해 내용은 달라질 수 있어요.</p>}<p className="description">{about||'소개를 확인하고 있어요.'}</p>{program.map(f=><p key={f.name}><b>{f.name}</b> {f.text}</p>)}</>}
    {p.images&&p.images.length>0&&<div className="photo-gallery">{p.images.slice(0,3).map(i=><figure key={i.url}><img src={i.url} alt={i.alt} loading="lazy"/><figcaption>{i.credit} · 공공누리 {i.license==='Type1'?'1':'3'}유형</figcaption></figure>)}</div>}
    {FESTIVAL_ADS&&<AdSlot/>}
    {pt&&<Connect title="가기 전에 확인하세요" items={linksNear(lat,lon,'trip')}/>}<NearbyTabs groups={nearby} nearUrl={k=>`/search?lat=${p.latitude}&lon=${p.longitude}&radius_km=20&kind=${k}`}/>
    {pt&&<CareBox lat={lat} lon={lon} ev="tr" title="여행 중 아플 때, 근처 병원·약국"/>}
    <Faq items={qa}/><nav className="fc-areas" aria-label="다른 축제"><h2>다른 축제도 볼까요?</h2><div><a href={calendarPath(month)}>{monthLabel(month)} 축제 달력</a><a href={HOME}>이번 주말 축제</a>{pt&&<a href={`/search?lat=${p.latitude}&lon=${p.longitude}&radius_km=50&kind=festival`}>50km 안 축제</a>}</div></nav>
    <p className="fc-source">자료: <a href={safeUrl(p.source_url)} target="_blank" rel="noopener noreferrer">한국관광공사 TourAPI</a>. 날씨와 현장 사정에 따라 바뀔 수 있어요.</p>
    <JsonLd data={breadcrumbLd([['내근처 여행',TRIP+'/'],['축제 달력',TRIP+HOME],[monthLabel(month),TRIP+calendarPath(month)],[p.name,TRIP+detailPath(p)]])}/>{p.indexable&&<JsonLd data={{'@context':'https://schema.org',...eventLd(p,note),description:festivalDescription(p,note)}}/>}</section>;
}
