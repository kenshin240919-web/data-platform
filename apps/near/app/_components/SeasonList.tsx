'use client';
// '지금 챙길 것': 정적 HTML에는 모두 남기고(검색용), 브라우저에서 한국 날짜로 지난 시기를 아래로 접는다.
import {useEffect,useState} from 'react';
import Link from '@guidejung/ui/link';
export type SeasonItem={slug:string;icon:string;title:string;lead:string;until:string};
export function SeasonList({items}:{items:SeasonItem[]}){
  const [today,setToday]=useState('');
  useEffect(()=>{setToday(new Date(Date.now()+9*3600e3).toISOString().slice(0,10));},[]);
  const past=items.filter(s=>today>s.until);
  const grid=(list:SeasonItem[])=><div className="nr-situations">{list.map(s=><Link key={s.slug} href={`/season/${s.slug}`} className="nr-situation"><span aria-hidden="true">{s.icon}</span><b>{s.title}</b><small>{s.lead}</small></Link>)}</div>;
  return <>{grid(items.filter(s=>!past.includes(s)))}{past.length>0&&<details className="nr-past"><summary>지난 시기 {past.length}개</summary>{grid(past)}</details>}</>;
}
