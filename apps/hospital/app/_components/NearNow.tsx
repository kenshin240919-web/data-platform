'use client';
// 메인 3초 답: 내 위치 주변 지금 진료 중인 병원(과목 버튼으로 바꿈) + 가까운 응급실과 실시간 남은 병상.
import {useEffect,useState} from 'react';
import {LocateCard,PickBox,PosNote,useCanPick,useMyPosition,fixKmNow,padKm,padLimit,within} from '@guidejung/ui/geo';
import {closeToday,DEPTS,DEPT_ICON,hmMin,hospitalPath,km,MAIN_DEPTS,statusOf,type Card} from '../../lib/fmt';
import {StatusList,useNow} from './StatusList';
type Er=Card&{beds:number|null;updated:string|null};
export function NearNow({initialDept=''}:{initialDept?:string}={}){
  const {pos,status,request}=useMyPosition();const now=useNow();
  const [dept,setDept]=useState(initialDept);const [items,setItems]=useState<Card[]|null>(null);const [radius,setRadius]=useState(0);const [er,setEr]=useState<Er[]|null>(null);const [area,setArea]=useState<{code:string;name:string}|null>(null);const [pages,setPages]=useState<Record<string,string[]>|null>(null);
  const [pick,setPick]=useState(false);const canPick=useCanPick();
  useEffect(()=>{if(area&&!pages)fetch('/area-pages.json').then(x=>x.json()).then(setPages).catch(()=>setPages({}));},[area,pages]);
  const has=(k:string)=>!!(area&&pages?.[area.code]?.includes(k));
  useEffect(()=>{if(!pos)return;let live=true;setItems(null);
    const load=(k:number):Promise<void>=>fetch(`/api/near?lat=${pos.lat.toFixed(4)}&lon=${pos.lon.toFixed(4)}&km=${padKm(k)}&limit=${padLimit(100)}${dept?`&dept=${dept}`:''}`).then(x=>x.json()).then(fixKmNow).then(within(k)).then((d:{items:Card[];area?:{code:string;name:string}|null}):Promise<void>|void=>{if(!live)return;if(d.area)setArea(d.area);
      const open=d.items.filter(p=>statusOf(p).state!=='closed').length;if(!open&&k<10)return load(k*2);setItems(d.items);setRadius(k);});
    load(pos.precise?2:5).catch(()=>{if(live)setItems([]);});return ()=>{live=false;};},[pos?.lat,pos?.lon,pos?.precise,dept]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{if(!pos)return;let live=true;fetch(`/api/er?lat=${pos.lat.toFixed(4)}&lon=${pos.lon.toFixed(4)}`).then(x=>x.json()).then(fixKmNow).then(d=>{if(live)setEr(d.items);}).catch(()=>{if(live)setEr([]);});return ()=>{live=false;};},[pos?.lat,pos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  const open=items&&now?items.filter(p=>statusOf(p,now).state!=='closed'):[];
  const first=open[0];const label=dept?DEPTS[dept]:'병원';
  // 오늘 가장 늦게까지 진료하는 곳(아직 진료가 끝나지 않은 곳 중) — '몇 시까지 하지?'에 바로 답
  const late=items&&now?items.map(p=>({p,c:closeToday(p,now)})).filter((x):x is {p:Card;c:number}=>x.c!=null&&x.c>now.min).sort((a,b)=>b.c-a.c||(a.p.km??0)-(b.p.km??0)):[];
  const after8=late.filter(x=>x.c>20*60).length;
  const town=area?area.name.split(' ').slice(-1)[0]:undefined;
  // 11/30: 위치 권한 없이 접속 위치로 보여 줄 때 어느 동네 기준인지 크게(첫 화면 빠른 뒤로가기 최다 — 엉뚱한 동네로 보였을 수 있음)
  const where=pos?.src==='ip'&&town&&<><p className="hp-where">📍 <b>{town}</b> 부근 기준 · {canPick?<button type="button" onClick={()=>setPick(o=>!o)} data-ev="hp_where_pick">동네 바꾸기</button>:<a href="/region" data-ev="hp_where_region">동네 바꾸기</a>}</p>{pick&&<PickBox onClose={()=>setPick(false)}/>}</>;
  const ask=!pos?.precise&&<LocateCard title="내 위치 주변 지금 진료하는 병원 보기" desc="가까운 순으로 지금 진료 중인 곳과 마감 시간을 보여 드려요" status={status} onClick={request} approxLabel={town}/>;
  const askTop=!pos||!items||status!=='idle';
  const exact=!pos?.precise&&<button type="button" className="gj-askpos" onClick={request}>정확한 내 위치로</button>;
  return <section className="hp-near">
    <div className="hp-depts" role="group" aria-label="진료과목">{[['','전체'],...MAIN_DEPTS.map(k=>[k,DEPTS[k]])].map(([k,l])=><button type="button" key={k} className={dept===k?'on':''} aria-pressed={dept===k} onClick={()=>setDept(k)}><span aria-hidden="true">{k?DEPT_ICON[k]:'🏥'}</span>{l}</button>)}</div>
    {/* 11/12: 휴대폰 첫 화면에 결과가 먼저(스크롤 35~45%뿐) — 접속 위치로 결과가 나오면 위치 카드는 목록 아래로, 결과 줄에 '정확한 내 위치로' */}
    <PosNote/>{askTop&&ask}
    {pos&&!items&&<p className="hp-answer muted">내 주변 {label} 찾는 중…</p>}
    {items&&now&&<>
      {where}
      <p className={`hp-answer ${first?'open':'closed'}`}><span className="hp-dot" aria-hidden="true"></span>{first?<>📍 {pos?.precise?'내 주변':'접속 위치 주변'} {radius}km 안 <b>지금 진료 중 {label} {open.length.toLocaleString('ko-KR')}곳</b> · 가장 가까운 곳 <a href={hospitalPath(first.id)}><b>{first.name}</b></a> {first.km!=null&&km(first.km)} ({statusOf(first,now).label}){exact}</>
        :<>📍 {radius}km 안에 지금 진료 중인 {label}이 없어요. 아래에서 진료 시간을 확인하거나 응급실을 이용하세요.</>}</p>
      {late[0]&&late[0].c>now.min+60&&<p className="hp-late">🌙 오늘 가장 늦게까지 <a href={hospitalPath(late[0].p.id)}><b>{late[0].p.name}</b></a> <b className="hp-late-t">{hmMin(late[0].c)}까지</b>{late[0].p.km!=null&&<> · {km(late[0].p.km)}</>}{after8>1&&<span className="muted"> · 저녁 8시 넘어서까지 {after8.toLocaleString('ko-KR')}곳</span>}</p>}
      {/* 12/16: 애드센스 무효 트래픽 게재 제한(12/14) — 12/13~14 클릭이 첫 화면에 몰려 목록 사이 광고 칸(앞 1곳 뒤)을 잠시 뺌. 되살리려면 ad={1} */}
      <StatusList items={items} initial={first?'open':'all'} sortOpen={false} limit={10}/>
      {!askTop&&ask}
      {/* 11/14: 내 동네 지역 페이지로 바로 — 과목을 골랐으면 그 과목, 아니면 소아과·야간·일요일(GA hp_chip) */}
      {area&&<div className="hp-area"><a href={`/region/${area.code}`} data-ev="hp_chip_area">📍 <b>{area.name.split(' ').slice(-1)[0]}</b> 병원 전체</a>
        {(dept?[[dept,DEPTS[dept]]]:[['pediatrics','소아과']]).filter(([k])=>has(k)).map(([k,l])=><a key={k} href={`/region/${area.code}/${k}`} data-ev={`hp_chip_${k}`}>{DEPT_ICON[k]} {l}</a>)}
        {has('night')&&<a href={`/region/${area.code}/night`} data-ev="hp_chip_night">🌙 야간 진료</a>}{has('sunday')&&<a href={`/region/${area.code}/sunday`} data-ev="hp_chip_sunday">📅 일요일 진료</a>}</div>}
    </>}
    {er&&er.length>0&&<div className="hp-er"><a className="hp-119 small" href="tel:119" data-ev="hp_119">📞 위급하면 119</a><h2>🚑 가까운 응급실</h2><div className="hp-er-list">{er.slice(0,4).map(e=><a key={e.id} href={hospitalPath(e.id)} className="hp-er-card"><b>{e.name}</b><span>{e.km!=null&&km(e.km)}{e.beds!=null&&<> · 응급실 남은 병상 <strong>{e.beds}</strong></>}</span>{e.updated&&<small className="muted">{e.updated} 기준</small>}</a>)}</div><p><a className="hp-more-link" href="/er">응급실 더 보기 →</a></p></div>}
  </section>;
}
