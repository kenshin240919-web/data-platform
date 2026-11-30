'use client';
// 응급실 페이지: 시도별 목록은 접어 두고(정적 HTML에는 링크 그대로), 접속·내 위치의 시도만 펼친다.
import {useEffect} from 'react';
import {useMyPosition} from '@guidejung/ui/geo';
export function ErOpen({pts,names}:{pts:[number,number,number][];names:string[]}){
  const {pos}=useMyPosition();
  useEffect(()=>{if(!pos||!pts.length)return;
    const d=(p:[number,number,number])=>(p[0]-pos.lat)**2+((p[1]-pos.lon)*Math.cos(pos.lat*Math.PI/180))**2;
    const best=pts.reduce((a,b)=>d(b)<d(a)?b:a);document.getElementById(`er-${names[best[2]]}`)?.setAttribute('open','');},[pos?.lat,pos?.lon]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
