// 축제 달력용 D1 조회. 달력 칸에는 목록용 card에 요금·주최·날짜 변경 기록만 더해서 쓴다(본문 전체는 읽지 않음).
import {withEventStatus} from '../../../packages/ui/src/search';
import {dated,monthCounts,type Place} from '../lib/festival';
import {EXTRA_DATES,extrasBetween} from '../lib/festival-extra';
import type {D1} from './db';

type Row={card:string;fee:string|null;organizer:string|null;changes:string|null};
/** [from,to]에 하루라도 열리는 축제 전부. */
export async function festivalsBetween(db:D1,from:string,to:string,today:string):Promise<Place[]>{
  const rows=(await db.prepare("SELECT card,json_extract(body,'$.fee') AS fee,json_extract(body,'$.organizer') AS organizer,json_extract(body,'$.date_changes') AS changes FROM places WHERE kind='festival' AND end_date>=? AND start_date<=? ORDER BY start_date,end_date,name").bind(from,to).all<Row>()).results;
  const items=rows.map(r=>withEventStatus({...JSON.parse(r.card),fee:r.fee,organizer:r.organizer,date_changes:r.changes?JSON.parse(r.changes):undefined} as Place,today)).filter(dated);
  return [...items,...extrasBetween(from,to,items).map(p=>withEventStatus(p,today))].sort((a,b)=>a.start_date!<b.start_date!?-1:a.start_date!>b.start_date!?1:0);
}
/** 달마다 열리는 축제 수(상시 행사 제외). */
export async function festivalMonths(db:D1){
  const rows=(await db.prepare("SELECT start_date,end_date FROM places WHERE kind='festival' AND start_date IS NOT NULL AND end_date IS NOT NULL").all<{start_date:string;end_date:string}>()).results;
  return monthCounts([...rows,...EXTRA_DATES]);
}
