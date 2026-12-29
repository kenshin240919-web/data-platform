// 한국관광공사 자료에 없는 축제를 손으로 더한 목록(apps/trip/data/festival-extra.json). 지자체 발표나 언론 보도로 날짜를 확인한 것만 넣는다.
// 나중에 공사 자료에 같은 축제가 들어오면(같은 시군구, 이름에 alias가 들어 있음) 공사 자료를 쓰고 여기 것은 숨긴다.
import list from '../data/festival-extra.json';
import {overlaps,type DateRange,type FestivalNote,type FestivalNotes,type Place} from './festival';

type Extra={id:string;name:string;region_name:string;address:string;latitude:number;longitude:number;dates:DateRange;hours:string|null;organizer?:string;phone?:string;official_url?:string;alias:string[]}
  &Pick<FestivalNote,'checked'|'source'|'summary'|'access'|'status'>;
const LIST=list as unknown as Extra[];
const toPlace=(x:Extra)=>({id:x.id,kind:'festival',name:x.name,region_name:x.region_name,address:x.address,latitude:x.latitude,longitude:x.longitude,start_date:x.dates[0],end_date:x.dates[1],
  hours:x.hours,fee:null,phone:x.phone??null,organizer:x.organizer??null,official_url:x.official_url??null,description:x.summary?.join(' ')??'',conditions:{},evidence:{},facilities:[],images:[],
  source_url:x.source.url,event_status:x.status??'scheduled',indexable:true,is_demo:false,quality_score:0,updated_at:x.checked}) as unknown as Place;
export const EXTRA_NOTES:FestivalNotes=Object.fromEntries(LIST.map(x=>[x.id,{name:x.name,dates:x.dates,checked:x.checked,source:x.source,summary:x.summary,access:x.access,status:x.status}]));
export const isExtra=(id:string)=>id in EXTRA_NOTES;
export const extraPlace=(id:string)=>{const x=LIST.find(x=>x.id===id);return x?toPlace(x):null;};
/** 공사 자료 items에 없는 것만 [from,to] 기간에 맞춰 돌려준다. */
export function extrasBetween(from:string,to:string,items:{name:string;region_name:string}[]):Place[]{
  return LIST.filter(x=>!items.some(p=>p.region_name===x.region_name&&x.alias.some(a=>p.name.includes(a)))).map(toPlace).filter(p=>overlaps(p,[from,to]));
}
export const EXTRA_DATES=LIST.map(x=>({start_date:x.dates[0],end_date:x.dates[1]}));
export const EXTRA_IDS=LIST.map(x=>x.id);
