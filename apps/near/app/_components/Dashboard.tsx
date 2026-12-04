'use client';
// 첫 화면 3초 답: 내 위치(또는 접속 지역) 하나로 자매 사이트의 '지금' 정보를 한 화면에.
// 카드마다 큰 답 한 줄 + 바로 할 일 버튼(전화·더 보기 — 길찾기는 상세에서). 가까운 곳에 없으면 반경을 넓혀 가장 가까운 곳을 보여 준다(빈 카드 대신 답).
import {useEffect,useState} from 'react';
import {LocateCard,PosNote,useMyPosition,here} from '@guidejung/ui/geo';
import type {Area} from '@guidejung/ui/network';
import * as L from '../../lib/live';
import {km,n} from '../../lib/site';

type Act={label:string;href:string};
type Card={icon:string;title:string;hint?:string;answer?:string;vs?:{icon:string;head:string;feel:string;kind:string};sub?:string;href:string;state?:'good'|'warn'|'none';badge?:string;acts?:Act[]};
type Res=Record<string,Card|null|undefined>;
type Place={id:string;name:string;km:number;lat?:number;lon?:number;tel?:string|null};
const U=L.SITE_URL;
const call=(p:Place)=>p.tel?{label:'📞 전화',href:`tel:${p.tel.replace(/[^0-9]/g,'')}`}:null;
/** 대략 위치(접속 지역·2km 칸)에서 잰 거리는 틀릴 수 있어 정확한 위치일 때만 보여 준다(10/29: 접속 지역 기준인데 '30m'로 나왔음). */
let precise=false;
const dist=(k:number)=>precise?` · ${km(k)}`:'';
const acts=(...a:(Act|null|false|undefined)[])=>a.filter(Boolean) as Act[];

/** 반경을 넓혀 가며 처음으로 결과가 나온 반경과 결과(모두 실패하면 null, 끝까지 0건이면 마지막 결과). */
async function widen<T extends {total:number}>(radii:number[],f:(km:number)=>Promise<T|null>):Promise<{r:number;d:T}|null>{
  let last:{r:number;d:T}|null=null;
  for(const r of radii){const d=await f(r);if(!d)return last;last={r,d};if(d.total>0)return last;}
  return last;
}

export function Dashboard({areas}:{areas:Area[]}){
  const [fav,setFav]=useState<string[]>([]);
  useEffect(()=>{try{const v=JSON.parse(localStorage.getItem('gj.near.fav')??'[]');if(Array.isArray(v))setFav(v.filter(x=>typeof x==='string'));}catch{}},[]);
  const toggle=(k:string)=>{const next=fav.includes(k)?fav.filter(x=>x!==k):[...fav,k];setFav(next);try{localStorage.setItem('gj.near.fav',JSON.stringify(next));}catch{}};
  const {pos,status,request}=useMyPosition();const [res,setRes]=useState<Res>({});
  const a=pos?L.nearestArea(areas,here(pos).lat,here(pos).lon,pos.pick):null;precise=!!pos?.precise;
  useEffect(()=>{if(!pos||!a)return;let on=true;const {lat,lon}=pos;setRes({});
    const put=(k:string,v:Card|null)=>{if(on)setRes(r=>({...r,[k]:v}));};
    L.weather(a).then(w=>{if(!w)return put('weather',null);const rain=(w.pop??0)>=60,bad=w.air==='나쁨'||w.air==='매우 나쁨';
      put('weather',{icon:'🌤️',title:`${a.n} 날씨`,answer:w.temp!=null?`지금 ${w.temp.toFixed(1)}°`:w.sky??'',vs:w.vs??undefined,badge:rain?'☔ 우산 챙기세요':bad?'😷 마스크 챙기세요':undefined,
        sub:[w.min!=null&&w.max!=null?`오늘 ${w.min}~${w.max}°`:'',w.pop!=null?`비 ${w.pop}%`:'',w.air?`미세먼지 ${w.air}`:''].filter(Boolean).join(' · '),
        href:`${U.weather}/region/${a.w}`,state:rain||bad?'warn':'good',acts:[{label:'⏱️ 48시간 예보',href:`${U.weather}/region/${a.w}`},{label:'👕 옷차림',href:`${U.weather}/wear`}]});});
    widen([2,5,10],r=>L.pharmacyOpen(lat,lon,r)).then(x=>{if(!x)return put('pharmacy',null);const p=x.d.items[0] as Place|undefined;
      put('pharmacy',{icon:'💊',title:'지금 문 연 약국',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'10km 안에 없어요',badge:p?'지금 영업 중':undefined,
        sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${dist(p.km)}`:'밤·휴일 약국은 지역 페이지에서',href:p?`${U.pharmacy}/pharmacy/${p.id}`:`${U.pharmacy}/region/${a.c}`,state:x.d.total?'good':'warn',
        acts:p?acts(call(p),{label:'목록',href:`${U.pharmacy}/region/${a.c}`}):[{label:'🌙 밤·휴일 약국',href:`${U.pharmacy}/region/${a.c}`}]});});
    widen([2,5,10],r=>L.hospitalOpen(lat,lon,r)).then(x=>{if(!x)return put('hospital',null);const p=x.d.items[0] as (Place&{div?:string|null})|undefined;
      put('hospital',{icon:'🏥',title:'지금 진료하는 병원',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'10km 안에 없어요',badge:p?'지금 진료 중':undefined,
        sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${p.div?`(${p.div})`:''}${dist(p.km)}`:'응급실은 24시간 — 남은 병상 보기',href:p?`${U.hospital}/hospital/${p.id}`:`${U.hospital}/er`,state:x.d.total?'good':'warn',
        acts:acts(p&&call(p),{label:'🚨 응급실',href:`${U.hospital}/er`})});});
    widen([3,5,10],r=>L.cheapOil(lat,lon,r)).then(x=>{if(!x)return put('oil',null);const b=x.d.best as (Place&{prices:{B027?:number|null}})|null;
      put('oil',{icon:'⛽',title:'가까운 최저가 주유소',answer:b?`휘발유 ${n(b.prices.B027!)}원`:'가격 정보 없음',sub:b?`${b.name} · ${x.r}km 안 가장 싼 곳${dist(b.km)}`:'',
        href:b?`${U.oil}/station/${b.id}`:a.o?`${U.oil}/region/${a.o}`:U.oil,acts:acts({label:'경유 최저가',href:`${U.oil}/diesel`})});});
    widen([1,3],r=>L.freeParking(lat,lon,r)).then(async x=>{if(!x)return put('parking',null);let p=x.d.items[0] as Place|undefined,free=!!p;
      if(!p){const any=await widen([1,3,5],r=>L.parking(lat,lon,r));p=any?.d.items[0] as Place|undefined;}  // 무료가 없으면 가장 가까운 주차장(유료)이라도
      put('parking',{icon:'🅿️',title:free?'무료 공영 주차장':'가까운 공영 주차장',answer:free?`${x.r}km 안 무료 ${n(x.d.total)}곳`:p?`무료는 없어요${precise?` · 유료 ${km(p.km)}`:''}`:'5km 안에 없어요',
        sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${dist(p.km)}`:'시간별 예상 요금은 주차장 사이트에서',href:p?`${U.parking}/parking/${p.id}`:`${U.parking}/region/${a.c}`,state:free?'good':'none',
        acts:acts({label:'💰 시간별 요금',href:U.parking})});});
    L.chargers(a).then(d=>put('charge',d?{icon:'⚡',title:`${a.n} 전기차 충전`,answer:`급속 ${n(d.ok)}대 비어 있음`,badge:d.ok?'지금 충전 가능':undefined,sub:`충전소 ${n(d.stations)}곳 · 급속 ${n(d.fast)}대`,
      href:`${U.charge}/region/${a.c}`,state:d.ok?'good':'warn',acts:[{label:'📍 가까운 순 보기',href:U.charge}]}:null));
    L.trip(lat,lon,'&kind=place,festival',20).then(d=>{const i=d?.items[0];put('trip',d?{icon:'🚗',title:'가까운 가볼만한곳',answer:d.total?`20km 안 ${n(d.total)}곳`:'20km 안에 없어요',sub:i?`가까운 곳 ${i.name}`:'',
      href:i?L.tripPath(i):`${U.trip}/search?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius_km=20`,acts:[{label:'전체 보기',href:`${U.trip}/search?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius_km=20`},{label:'🍽️ 맛집',href:`${U.trip}/search?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius_km=5&kind=food`}]}:null);});
    widen([2,5,10],r=>L.repair(lat,lon,'repair',r)).then(x=>{if(!x)return put('service',null);const p=x.d.items[0] as (Place&{sub?:string})|undefined;
      put('service',{icon:'🔧',title:'자동차 정비소',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'10km 안에 없어요',sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${p.sub?`(${p.sub})`:''}${dist(p.km)}`:'',
        href:p?`${U.service}/center/${p.id}`:`${U.service}/region/${a.c}`,acts:acts(p&&call(p),{label:'🔍 검사소',href:`${U.service}/inspection`})});});
    // 10/29 사용자: 16개 사이트 모두 카드로(위치를 알면 숫자, 모르면 바로 가기).
    L.benefit(a).then(d=>put('benefit',d?{icon:'🎁',title:`${d.name} 혜택·지원금`,answer:`받을 수 있는 혜택 ${n(d.total)}가지`,badge:d.dueN?`한 달 안 마감 ${n(d.dueN)}건`:undefined,
      sub:d.due[0]?`곧 마감: ${d.due[0][1]}`:`시군구 혜택 ${n(d.local)}가지`,href:`${U.benefit}/region/${a.c}`,state:'good',
      acts:[{label:'🎯 나에게 맞는 것만',href:`${U.benefit}/find`},{label:'📅 마감 임박',href:`${U.benefit}/deadline`}]}:null));
    widen([2,5,10],r=>L.petHospital(lat,lon,r)).then(x=>{if(!x)return put('pet',null);const p=x.d.items[0] as (Place&{sub?:string|null})|undefined;
      put('pet',{icon:'🐾',title:'가까운 동물병원',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'10km 안에 없어요',sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${p.sub?`(${p.sub})`:''}${dist(p.km)}`:'',
        href:p?`${U.pet}/place/${p.id}`:U.pet,acts:acts(p&&call(p),{label:'🌙 24시',href:`${U.pet}/24h`},{label:'💊 동물약국',href:`${U.pet}/pharmacy`})});});
    widen([1,2,5],r=>L.market(lat,lon,r)).then(x=>{if(!x)return put('market',null);const m=[...x.d.markets].sort((p,q)=>p.km-q.km)[0];
      put('market',{icon:'🏪',title:'온누리상품권 쓰는 곳',answer:x.d.total?`${x.r}km 안 가맹점 ${n(x.d.total)}곳`:'5km 안에 없어요',sub:m?`가까운 시장 ${m.name}${dist(m.km)}`:'',
        href:m?`${U.market}/market/${m.id}`:U.market,acts:[{label:'📅 오늘 장날',href:`${U.market}/jang`}]});});
    widen([1,2,5],r=>L.kiosk(lat,lon,r)).then(x=>{if(!x)return put('civil',null);const p=x.d.items[0] as Place|undefined;
      put('civil',{icon:'🖨️',title:'지금 쓰는 무인민원발급기',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}대`:'5km 안에 없어요',sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${dist(p.km)}`:'주민센터·우체국은 서류 사이트에서',
        href:p?`${U.civil}/place/${p.id}`:U.civil,state:x.d.total?'good':'none',acts:[{label:'📄 떼는 서류 찾기',href:`${U.civil}/doc`}]});});
    L.school(lat,lon,2).then(d=>{const p=d?.items[0];put('school',d?{icon:'🏫',title:'가까운 학교 · 오늘 급식',answer:d.total?`2km 안 학교 ${n(d.total)}곳`:'2km 안에 없어요',
      sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${dist(p.km)}`:'',href:p?`${U.school}/school/${p.code}`:U.school,acts:acts(p&&{label:'🍱 오늘 급식',href:`${U.school}/school/${p.code}`})}:null);});
    widen([1,3],r=>L.academy(lat,lon,r)).then(x=>{if(!x)return put('academy',null);
      put('academy',{icon:'🎓',title:'우리 동네 학원',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'3km 안에 없어요',sub:'수강료 공개 학원부터 보기',
        href:`${U.academy}/region/${a.c}`,acts:[{label:'💰 학원비 순위',href:`${U.academy}/rank`}]});});
    L.highway().then(d=>put('traffic',d?{icon:'🛣️',title:'전국 고속도로 지금',answer:`정체 ${n(d.jam)}구간`,sub:`서행 ${n(d.slow)}구간 · 내 근처 노선·CCTV는 고속도로 사이트에서`,
      href:U.traffic,state:d.jam>=30?'warn':'good',acts:[{label:'🚧 사고·공사',href:`${U.traffic}/incidents`}]}:null));
    widen([2,5,10],r=>L.sauna(lat,lon,r)).then(x=>{if(!x)return put('rest',null);const p=x.d.items[0] as Place|undefined;
      put('rest',{icon:'♨️',title:'찜질방·사우나',answer:x.d.total?`${x.r}km 안 ${n(x.d.total)}곳`:'10km 안에 없어요',sub:p?`${precise?'가장 가까운 곳':'근처'} ${p.name}${dist(p.km)}`:'',
        href:p?`${U.rest}/shop/${p.id}`:U.rest,acts:acts(p&&call(p))});});
    return ()=>{on=false;};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[pos?.lat,pos?.lon]);
  const order=['weather','pharmacy','hospital','benefit','oil','parking','trip','charge','pet','market','civil','school','academy','service','traffic','rest'];
  // 별표한 카드를 위로(별표한 순서대로). 이 기기에만 저장. 정적 HTML과 첫 그림은 기본 순서, 그다음 localStorage를 읽는다.
  const shown=[...fav.filter(k=>order.includes(k)),...order.filter(k=>!fav.includes(k))];
  const base:Record<string,Card>={weather:{icon:'🌤️',title:'우리 동네 날씨',href:U.weather,hint:'어제보다 추운지 · 우산 챙길지'},pharmacy:{icon:'💊',title:'지금 문 연 약국',href:U.pharmacy,hint:'일요일·공휴일·심야 약국도'},hospital:{icon:'🏥',title:'지금 진료하는 병원',href:U.hospital,hint:'소아과·야간·응급실 병상까지'},oil:{icon:'⛽',title:'가까운 최저가 주유소',href:U.oil,hint:'휘발유·경유 가장 싼 곳'},parking:{icon:'🅿️',title:'무료 공영 주차장',href:U.parking,hint:'몇 시간 세우면 얼마인지'},charge:{icon:'⚡',title:'전기차 충전',href:U.charge,hint:'지금 비어 있는 급속 충전기'},trip:{icon:'🚗',title:'가까운 가볼만한곳',href:U.trip,hint:'축제·맛집·숙소까지'},service:{icon:'🔧',title:'자동차 정비소',href:U.service,hint:'정비소·검사소·세차장'},
    benefit:{icon:'🎁',title:'우리 동네 혜택·지원금',href:U.benefit,hint:'나이·상황으로 맞춤 찾기'},pet:{icon:'🐾',title:'가까운 동물병원',href:U.pet,hint:'24시 동물병원·동물약국'},market:{icon:'🏪',title:'온누리상품권 쓰는 곳',href:U.market,hint:'가맹점·오늘 장날'},
    civil:{icon:'🖨️',title:'무인민원발급기·서류',href:U.civil,hint:'주말에도 쓰는 발급기·주민센터'},school:{icon:'🏫',title:'우리 학교 오늘 급식',href:U.school,hint:'급식·시험 D-day·시간표'},academy:{icon:'🎓',title:'우리 동네 학원',href:U.academy,hint:'공개 수강료 비교'},
    traffic:{icon:'🛣️',title:'고속도로 지금 막혀?',href:U.traffic,hint:'정체 구간·CCTV'},rest:{icon:'♨️',title:'찜질방·사우나',href:U.rest,hint:'찜질방·사우나·목욕탕'}};
  return <section className="nr-board" aria-label="내 주변 지금">
    <p className="nr-where">{a?<>📍 <b>{a.n}</b> {pos?.precise?'내 위치':'접속 지역'} 기준 · 지금</>:status==='locating'?'위치 확인 중…':'위치를 알면 우리 동네 정보로 바로 바꿔 드려요'}</p>
    <PosNote/>{!pos?.precise&&<LocateCard title="내 위치로 한 번에 보기" desc="날씨·문 연 약국·병원·최저가 주유소·무료 주차장을 내 주변 기준으로" status={status} onClick={request} approxLabel={pos&&a?a.n:undefined}/>}
    <p className="nr-fav-tip">☆를 누르면 자주 쓰는 정보가 맨 위로 올라와요</p>
    <div className="nr-cards">{shown.map(k=>{const c=res[k]===undefined||res[k]===null?base[k]:res[k]!;const loading=pos&&res[k]===undefined;
      const isFav=fav.includes(k);
      return <div key={k} className={`nr-card ${c.state??''}`}>
        <button type="button" className={`nr-fav${isFav?' on':''}`} aria-pressed={isFav} aria-label={`${c.title} ${isFav?'맨 위에서 내리기':'맨 위로 올리기'}`} onClick={()=>toggle(k)}>{isFav?'★':'☆'}</button>
        <a className="nr-card-main" href={c.href}><span className="nr-card-icon" aria-hidden="true">{c.icon}</span><span className="nr-card-body">{c.answer||loading?<><small className="nr-card-title">{c.title}</small>
          <b>{loading?'불러오는 중…':c.answer}</b></>:<><b className="nr-card-name">{c.title}</b>{c.hint&&res[k]!==null&&<small className="nr-card-sub">{c.hint}</small>}</>}{c.vs&&<span className={`nr-vs ${c.vs.kind}`}>{c.vs.icon} {c.vs.head}{c.vs.feel&&<> · <span className="nr-vs-feel">{c.vs.feel}</span></>}</span>}{c.badge&&<span className="nr-badge">{c.badge}</span>}{c.sub&&<small className="nr-card-sub">{c.sub}</small>}{res[k]===null&&<small className="nr-card-sub">지금은 불러오지 못했어요 · 눌러서 보기</small>}</span><span className="nr-go" aria-hidden="true">›</span></a>
        {!!c.acts?.length&&<span className="nr-acts">{c.acts.map(x=><a key={x.label} href={x.href}{...(x.href.startsWith('https://map.')?{target:'_blank',rel:'noopener'}:{})}>{x.label}</a>)}</span>}
      </div>;})}</div>
    <div className="nr-quick" aria-label="자주 찾는 것"><b>바로 찾기</b>
      <a href={`${U.hospital}/search?dept=pediatrics`}>🧒 소아과 진료 중</a><a href={`${U.hospital}/er`}>🚨 응급실 남은 병상</a>
      <a href={a?`${U.pharmacy}/region/${a.c}`:U.pharmacy}>🌙 밤·휴일 약국</a><a href={`${U.oil}/diesel`}>⛽ 경유 최저가</a>
      <a href={U.parking}>🅿️ 1시간 주차 싼 곳</a><a href={`${U.service}/inspection`}>🔍 자동차 검사소</a>
      <a href={U.school}>🍱 오늘 급식</a><a href={`${U.academy}/rank`}>🎓 동네 학원비 순위</a></div>
  </section>;
}
