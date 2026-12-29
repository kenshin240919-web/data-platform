// node tests/festival.check.ts — 축제 달력 계산(날짜 칸·상태·유형·확인 기록).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as F from '../packages/ui/src/festival.ts';

const f=(name:string,start_date:string,end_date:string,extra:object={})=>({id:name,name,start_date,end_date,...extra});
// 날짜
assert.deepEqual(F.monthRange('2028-02'),['2028-02-01','2028-02-29']);
assert.equal(F.addMonths('2026-12',1),'2027-01');assert.equal(F.addMonths('2027-01',-1),'2026-12');
assert.ok(!F.isMonth('2027-13')&&!F.isMonth('27-01')&&F.isMonth('2027-01'));
assert.ok(!F.isDate('2027-02-30')&&!F.isDate(undefined));
const jan=F.grid(...F.monthRange('2027-01'));  // 1월 1일은 금요일
assert.equal(jan[0].findIndex(d=>d.in),5);assert.equal(jan.flat().filter(d=>d.in).length,31);assert.ok(jan.every(w=>w.length===7));
assert.deepEqual(F.weekend('2026-12-30'),['2027-01-02','2027-01-03']);
assert.deepEqual(F.weekend('2027-01-03'),['2027-01-02','2027-01-03']);  // 일요일은 어제와 오늘
assert.equal(F.periodKo(['2027-01-08','2027-02-09']),'1월 8일(금)~2월 9일(화)');
assert.equal(F.periodKo(['2027-01-22','2027-01-24']),'1월 22일(금)~24일(일)');
assert.equal(F.periodKo(['2026-12-31','2027-01-01'],{days:false}),'12월 31일~2027년 1월 1일');
assert.equal(F.periodKo(['2027-01-01','2027-01-01'],{year:'2026'}),'2027년 1월 1일(금)');
// 상태
const trout=f('평창송어축제','2027-01-08','2027-02-09');
assert.deepEqual(F.stateOf(trout,'2026-12-30'),{key:'soon',label:'D-9'});
assert.equal(F.stateOf(trout,'2027-01-08').label,'진행 중');assert.equal(F.stateOf(trout,'2027-02-09').label,'오늘까지');assert.equal(F.stateOf(trout,'2027-02-10').key,'ended');
assert.equal(F.stateOf({...trout,event_status:'cancelled'},'2027-01-10').label,'취소');
// 유형: 눈꽃은 꽃이 아니라 겨울놀이, 광복로 '빛' 트리는 빛
assert.deepEqual(F.themesOf('대관령눈꽃축제'),['winter']);assert.deepEqual(F.themesOf('해운대 빛축제'),['light']);assert.deepEqual(F.themesOf('진해 벚꽃축제'),['flower']);
assert.deepEqual(F.themesOf('제천빨간오뎅축제'),['food']);assert.deepEqual(F.themesOf('간절곶 해맞이'),['sunrise']);assert.deepEqual(F.themesOf('운정호수공원 불꽃축제'),['fire']);assert.deepEqual(F.themesOf('페인터즈'),[]);
// 상시 행사는 날짜별 숫자에서 빠진다
const all=[trout,f('교대의식','2027-01-01','2027-12-31'),f('해맞이','2027-01-01','2027-01-01')];
const n=F.countByDay(all,F.monthRange('2027-01'));
assert.equal(n['2027-01-01'],1);assert.equal(n['2027-01-02'],undefined);assert.equal(n['2027-01-31'],1);
assert.deepEqual(F.monthCounts(all),{'2027-01':2,'2027-02':1});
// 확인 기록은 자료 날짜와 같을 때만 쓰인다
const note={name:'평창송어축제',dates:['2027-01-08','2027-02-09'] as F.DateRange,checked:'2026-12-30',source:{label:'공식',url:'https://festival700.or.kr/'},previous:['2027-01-01','2027-01-31'] as F.DateRange};
assert.ok(F.noteFor(trout,{[trout.id]:note}));assert.equal(F.noteFor({...trout,start_date:'2027-01-15'},{[trout.id]:note}),undefined);
assert.deepEqual(F.previousDates(trout,note),['2027-01-01','2027-01-31']);
const moved={...trout,date_changes:[{from:['2027-01-01','2027-01-31'],to:['2027-01-08','2027-02-09'],at:'2026-12-19'}] as any};
assert.deepEqual(F.previousDates(moved),['2027-01-01','2027-01-31']);assert.equal(F.previousDates({...moved,start_date:'2027-01-09'}),null);
assert.equal(F.previousDates(trout),null);
// 글
assert.equal(F.festivalTitle({...trout,fee:'유료'}),'평창송어축제 2027 일정·요금·가는 길 (1월 8일~2월 9일)');
assert.equal(F.cleanText('*하기 축제 내용은 2026년 축제 내용으로, 2027년도 축제 내용은 업데이트 중에 있습니다*철원 <b>축제</b>'),'철원 축제');
assert.ok(F.isLastYearText('*하기 축제 내용은 2026년 축제 내용으로, 2027년도 축제 내용은 업데이트 중에 있습니다*'));
// 지역 주소
assert.equal(F.sidoSlug('강원특별자치도 평창군'),'gangwon');assert.equal(F.sidoSlug('전남광주통합특별시 여수시'),'jeonnam-gwangju');assert.equal(F.areaShort('강원특별자치도 평창군'),'강원 평창군');assert.equal(F.sidoSlug('어딘가'),null);
// 손 기록 파일 형식
const notes=JSON.parse(readFileSync(new URL('../apps/trip/data/festival-notes.json',import.meta.url),'utf8')) as F.FestivalNotes;
for(const [id,x] of Object.entries(notes)){
  assert.match(id,/^[0-9a-f-]{36}$/);assert.ok(x.dates.every(F.isDate)&&x.dates[0]<=x.dates[1]&&F.isDate(x.checked),x.name);assert.match(x.source.url,/^https:\/\//);assert.ok(x.source.label);
  assert.ok(!x.previous||x.previous.every(F.isDate),x.name);
}
console.log('festival checks passed');
