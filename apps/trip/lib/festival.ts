// 축제 달력의 순수 계산(화면 없음): 날짜 격자, 유형, 상태, 지역 주소, 제목. tests/festival.check.ts가 Node로 바로 돌리므로 다른 파일을 가져오지 않는다(타입만).
import type {Place as BasePlace} from '../../../packages/ui/src/types';

/** 원천 날짜가 바뀔 때마다 남긴 기록(services/api/app/trip_auto.py keep_date_changes)이 붙은 장소. */
export type Place=BasePlace&{date_changes?:{from:[string,string];to:[string,string];at:string}[]};

/** 축제 달력·축제 상세에는 광고를 넣지 않는다(기획: 광고 게재 제한이 풀리고 대장님이 정하기 전까지). */
export const FESTIVAL_ADS=false;
/** 이보다 길면 '상시 행사'로 따로 모은다(1년 내내 하는 공연·교대의식이 매일 칸을 채우지 않게). */
export const LONG_DAYS=100;
/** 이보다 적은 달·지역 페이지는 검색에 내지 않는다(내용이 얇은 페이지). */
export const MIN_INDEX=5;

export type DateRange=[start:string,end:string];
/** 손으로 확인한 기록(apps/trip/data/festival-notes.json, 축제 id별). dates가 지금 자료의 날짜와 같을 때만 쓴다. */
export type FestivalNote={
  name:string;dates:DateRange;checked:string;source:{label:string;url:string};
  /** 바뀌기 전 날짜 */ previous?:DateRange;
  status?:'cancelled'|'postponed';
  summary?:string[];fees?:[string,string][];fee_note?:string;access?:string[];faq?:[string,string][];
};
export type FestivalNotes=Record<string,FestivalNote>;
type Dated=Pick<Place,'start_date'|'end_date'>;

const DAY=86400_000;
const at=(d:string)=>Date.parse(d+'T00:00:00Z');
export const isDate=(d:unknown):d is string=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!Number.isNaN(at(d))&&new Date(at(d)).toISOString().slice(0,10)===d;
export const addDays=(d:string,n:number)=>new Date(at(d)+n*DAY).toISOString().slice(0,10);
export const diffDays=(a:string,b:string)=>Math.round((at(b)-at(a))/DAY);
export const weekday=(d:string)=>new Date(at(d)).getUTCDay();
export const WEEK=['일','월','화','수','목','금','토'];

export const isMonth=(m:string)=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(m);
export function addMonths(m:string,n:number){const [y,mm]=m.split('-').map(Number);const d=new Date(Date.UTC(y,mm-1+n,1));return d.toISOString().slice(0,7);}
export const monthRange=(m:string):DateRange=>[m+'-01',addDays(addMonths(m,1)+'-01',-1)];
export const monthLabel=(m:string)=>`${Number(m.slice(0,4))}년 ${Number(m.slice(5))}월`;
/** 일요일부터 시작하는 주 단위 날짜 칸. in: [from,to] 안인지. */
export function grid(from:string,to:string){
  const start=addDays(from,-weekday(from)),end=addDays(to,6-weekday(to));
  const weeks:{date:string;in:boolean}[][]=[];
  for(let d=start;d<=end;d=addDays(d,7))weeks.push(Array.from({length:7},(_,i)=>{const x=addDays(d,i);return {date:x,in:x>=from&&x<=to};}));
  return weeks;
}
/** 이번 주말(토·일). 일요일이면 어제와 오늘 — search.ts range('weekend')와 같은 규칙. */
export function weekend(today:string):DateRange{const w=weekday(today);const s=w===0?addDays(today,-1):addDays(today,6-w);return [s,addDays(s,1)];}

export const dated=(p:Dated)=>isDate(p.start_date)&&isDate(p.end_date)&&p.start_date<=p.end_date;
export const overlaps=(p:Dated,[a,b]:DateRange)=>dated(p)&&p.start_date!<=b&&p.end_date!>=a;
export const lengthDays=(p:Dated)=>diffDays(p.start_date!,p.end_date!)+1;
export const isLong=(p:Dated)=>dated(p)&&lengthDays(p)>LONG_DAYS;

/** '1월 8일(금)~2월 9일(화)', 같은 달이면 '1월 22일(금)~24일(일)'. 해가 다르면 해도 적는다. days=false면 요일 없이. */
export function periodKo([s,e]:DateRange,{days=true,year=''}:{days?:boolean;year?:string}={}){
  const one=(d:string,ref:string)=>`${ref!==d.slice(0,4)?Number(d.slice(0,4))+'년 ':''}${Number(d.slice(5,7))}월 ${Number(d.slice(8))}일${days?`(${WEEK[weekday(d)]})`:''}`;
  const first=one(s,year||s.slice(0,4)),last=one(e,s.slice(0,4));
  return s===e?first:`${first}~${s.slice(0,7)===e.slice(0,7)?last.replace(/^.*?월 /,''):last}`;
}
export const dayKo=(d:string)=>`${Number(d.slice(5,7))}월 ${Number(d.slice(8))}일(${WEEK[weekday(d)]})`;

export type State={key:'now'|'soon'|'ended'|'cancelled'|'postponed';label:string};
/** 오늘 기준 상태. 취소·잠정 연기는 확인 기록이나 자료의 event_status에서만 온다. */
export function stateOf(p:Dated&{event_status?:string},today:string,note?:FestivalNote):State{
  const s=note?.status??(p.event_status==='cancelled'||p.event_status==='postponed'?p.event_status:undefined);
  if(s==='cancelled')return {key:'cancelled',label:'취소'};
  if(s==='postponed')return {key:'postponed',label:'잠정 연기'};
  if(p.end_date!<today)return {key:'ended',label:'끝남'};
  if(p.start_date!<=today)return p.end_date===today?{key:'now',label:'오늘까지'}:{key:'now',label:'진행 중'};
  return {key:'soon',label:`D-${diffDays(today,p.start_date!)}`};
}

export type Theme='winter'|'light'|'fire'|'flower'|'food'|'sunrise';
export const THEMES:Record<Theme,{label:string;icon:string}>={winter:{label:'겨울놀이',icon:'🎣'},light:{label:'빛',icon:'✨'},fire:{label:'불꽃',icon:'🎆'},flower:{label:'꽃',icon:'🌸'},food:{label:'먹거리',icon:'🍢'},sunrise:{label:'해맞이',icon:'🌅'}};
// 이름만 본다: 소개글에는 '불꽃 같은 무대'처럼 상관없는 말이 많다.
const THEME_RE:[Theme,RegExp][]=[
  ['winter',/송어|산천어|빙어|빙송어|얼음|눈꽃|썰매|꽁꽁|동장군|눈축제|스케이트|겨울왕국/],
  ['light',/빛|초롱|등축제|유등|라이트|트리|루미|미디어아트|크리스마스가든|야행/],
  ['fire',/불꽃|드론/],
  ['flower',/벚꽃|봄꽃|들꽃|(?<![눈불])꽃축제|꽃박람|장미|튤립|유채|매화|산수유|철쭉|진달래|국화|수국|코스모스|연꽃|해바라기|라벤더/],
  ['food',/곶감|군밤|오뎅|김치|김장|딸기|대게|한우|굴축제|커피|푸드|맛축제|숭어|전어|새우|사과|포도|복숭아|인삼|젓갈|빵|떡|치맥|맥주|막걸리|와인|마늘|고추|낙지|삼겹|미식|음식/],
  ['sunrise',/해맞이|해돋이|일출|해넘이|타종|새해맞이|제야|카운트다운/],
];
export function themesOf(name:string):Theme[]{return THEME_RE.filter(([,re])=>re.test(name)).map(([t])=>t);}

/** 달력 주소에 쓰는 지역 이름. 같은 곳의 옛 이름도 받는다(전남광주통합특별시). */
export const SIDO_SLUG:[slug:string,label:string,names:string[]][]=[
  ['seoul','서울',['서울특별시']],['busan','부산',['부산광역시']],['daegu','대구',['대구광역시']],['incheon','인천',['인천광역시']],
  ['jeonnam-gwangju','전남·광주',['전남광주통합특별시','전라남도','광주광역시']],['daejeon','대전',['대전광역시']],['ulsan','울산',['울산광역시']],['sejong','세종',['세종특별자치시']],
  ['gyeonggi','경기',['경기도']],['gangwon','강원',['강원특별자치도','강원도']],['chungbuk','충북',['충청북도']],['chungnam','충남',['충청남도']],
  ['jeonbuk','전북',['전북특별자치도','전라북도']],['gyeongbuk','경북',['경상북도']],['gyeongnam','경남',['경상남도']],['jeju','제주',['제주특별자치도']]];
const BY_NAME=new Map(SIDO_SLUG.flatMap(([slug,,names])=>names.map(n=>[n,slug] as const)));
export const sidoSlug=(region:string)=>BY_NAME.get(region.split(' ')[0])??null;
export const sidoLabel=(slug:string)=>SIDO_SLUG.find(x=>x[0]===slug)?.[1]??null;
export const areaShort=(region:string)=>{const [a,...rest]=region.split(' ');const l=sidoLabel(BY_NAME.get(a)??'');return [l??a,...rest].join(' ');};

/** 날짜마다 열리는 축제 수(상시 행사 제외). */
export function countByDay(items:Dated[],[a,b]:DateRange){
  const n:Record<string,number>={};
  for(const p of items){if(!overlaps(p,[a,b])||isLong(p))continue;
    for(let d=p.start_date!<a?a:p.start_date!;d<=p.end_date!&&d<=b;d=addDays(d,1))n[d]=(n[d]??0)+1;}
  return n;
}
/** 짧은 축제 먼저 볼 수 있게: 시작일 → 끝나는 날 → 이름. */
export const byStart=(a:Dated&{name:string},b:Dated&{name:string})=>a.start_date!.localeCompare(b.start_date!)||a.end_date!.localeCompare(b.end_date!)||(a.name<b.name?-1:1);

/** 확인 기록은 날짜가 지금 자료와 같을 때만 '확인함'으로 쓴다. 자료 날짜가 바뀌면 기록은 자동으로 빠지고 '확인 전'이 된다. */
export function noteFor(p:Dated&{id:string},notes:FestivalNotes):FestivalNote|undefined{
  const n=notes[p.id];return n&&n.dates[0]===p.start_date&&n.dates[1]===p.end_date?n:undefined;
}
/** 바뀌기 전 날짜: 손 기록 → 자료 수집 때 남긴 기록(date_changes, 마지막 변경이 지금 날짜와 같을 때). */
export function previousDates(p:Dated&{date_changes?:Place['date_changes']},note?:FestivalNote):DateRange|null{
  const last=p.date_changes?.at(-1);
  const r=note?.previous??(last&&last.to[0]===p.start_date&&last.to[1]===p.end_date?last.from:null);
  return r&&isDate(r[0])&&isDate(r[1])&&(r[0]!==p.start_date||r[1]!==p.end_date)?r:null;
}

const strip=(t:string)=>t.replace(/<[^>]*>/g,' ').replace(/\*\s*(하기|아래)[^*]*\*/g,' ').replace(/\s+/g,' ').trim();
/** 관광공사 소개글에서 '*하기 … 업데이트 중*' 안내를 뺀 글. */
export const cleanText=(t:string|null|undefined)=>strip(t??'');
/** 자료 스스로 '지난해 내용'이라고 밝힌 경우. */
export const isLastYearText=(t:string|null|undefined)=>/\*\s*(하기|아래)[^*]*20\d{2}년[^*]*업데이트[^*]*\*/.test(t??'');

/** '평창송어축제 2027 일정·요금·주차 (1월 8일~2월 9일)' */
export function festivalTitle(p:Dated&{name:string;fee?:string|null}){
  const y=p.start_date!.slice(0,4),has=/20\d{2}/.test(p.name);
  return `${p.name}${has?'':' '+y} 일정·${p.fee?'요금·':''}가는 길 (${periodKo([p.start_date!,p.end_date!],{days:false,year:y})})`;
}
/** 이 축제 때문에 데이터가 있는 달(사이트맵·앞뒤 달 단추): 짧은 축제만 센다. */
export function monthCounts(items:Dated[]){
  const n:Record<string,number>={};
  for(const p of items){if(!dated(p)||isLong(p))continue;for(let m=p.start_date!.slice(0,7);m<=p.end_date!.slice(0,7);m=addMonths(m,1))n[m]=(n[m]??0)+1;}
  return n;
}
