import {hospitalPath, zoneOf} from '../../lib/data';
import type {GH} from '../../lib/gradeData';

/** 1등급 병원 목록(링크 = 병원 상세). zone=true면 시군구 이름도. */
export function GradeList({list, zone = true}: {list: GH[]; zone?: boolean}) {
  return <ul className="hp-grade-list">{list.map(h => <li key={h.id}><a href={hospitalPath(h.id)}><b>{h.name}</b><small>{[h.div, zone && h.r ? zoneOf(h.r) : ''].filter(Boolean).join(' · ')}</small></a></li>)}</ul>;
}
