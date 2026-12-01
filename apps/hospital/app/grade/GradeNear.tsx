'use client';
// 12/1: 내 주변 1등급 병원 — /grade-near.json 하나를 받아 휴대폰 안에서 거리를 잼(위치는 서버로 보내지 않음).
import {useEffect, useState} from 'react';
import {LocateCard, PosNote, here, km as dist, useMyPosition} from '@guidejung/ui/geo';
import {hospitalPath, km} from '../../lib/fmt';
import {GRADES} from '../../lib/grade';

type Row = [string, string, string, number, number, string];
let cache: Promise<Row[]> | null = null;
const rows = () => cache ??= fetch('/grade-near.json').then(r => r.json()).catch(() => []);

/** code가 있으면 그 항목 1등급만, 없으면 어느 항목이든 1등급인 병원(항목 이름 함께). */
export function GradeNear({code, name}: {code?: string; name?: string}) {
  const {pos, status, request} = useMyPosition();
  const [all, setAll] = useState<Row[] | null>(null);
  useEffect(() => {if (pos) rows().then(setAll);}, [pos]);
  const label = name ? `${name} 1등급` : '1등급';
  if (!pos?.precise && !all) return <LocateCard title={`내 주변 ${label} 병원 보기`} desc="가까운 순으로 보여 드려요 · 위치는 휴대폰 안에서만 써요" status={status} onClick={request}/>;
  if (!pos || !all) return <p className="hp-answer muted">내 주변 {label} 병원 찾는 중…</p>;
  const me = here(pos);
  const list = all.filter(r => !code || r[5].split(',').includes(code)).map(r => ({r, d: dist(me.lat, me.lon, r[3], r[4])})).sort((a, b) => a.d - b.d).slice(0, 6);
  if (!list.length) return null;
  const first = list[0];
  return <section className="hp-grade-near">
    <PosNote/>
    <p className="hp-answer">📍 {pos.precise ? '내 주변' : '접속 위치 주변'} 가장 가까운 {label} 병원은 <a href={hospitalPath(first.r[0])}><b>{first.r[1]}</b></a> {km(first.d)}{!pos.precise && <> <button type="button" className="gj-askpos" onClick={request}>정확한 내 위치로</button></>}</p>
    <ul className="hp-grade-list">{list.map(({r, d}) => <li key={r[0]}><a href={hospitalPath(r[0])} data-ev="hp_grade_near"><b>{r[1]}</b><small>{km(d)} · {r[2]}{!code && ` · 1등급 ${r[5].split(',').map(c => GRADES[c]?.name).filter(Boolean).slice(0, 3).join('·')}${r[5].split(',').length > 3 ? ` 외 ${r[5].split(',').length - 3}` : ''}`}</small></a></li>)}</ul>
  </section>;
}
