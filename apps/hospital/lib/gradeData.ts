// 질환별 1등급 병원(apps/hospital/data/grade.json — scripts/collect-hira-spec.py가 매일 수집 때 씀). Server components only.
import raw from '../data/grade.json';
import {GRADES, GRADE_PAGES} from './grade';
import {region, sidoOf, type Region} from './data';

type G = {at: string | null; items: Record<string, string[]>; h: Record<string, [string, string, string, number?, number?]>};
const D = raw as unknown as G;
export type GH = {id: string; name: string; div: string; r: Region | undefined};
export const gradeAt = D.at;
const one = (id: string): GH => {const [name, div, rid] = D.h[id]; return {id, name, div, r: region(rid)};};
/** 페이지가 있는 항목(1등급이 1곳 이상). */
export const gradeItems = GRADE_PAGES.filter(c => GRADES[c] && D.items[c]?.length).map(c => ({code: c, ...GRADES[c], list: D.items[c].map(one)}));
export const gradeItem = (slug: string) => gradeItems.find(g => g.slug === slug);
/** 시도(이름·시도 코드 두 자리)별로 묶음, 시도 코드 순. */
export const bySido = (list: GH[]) => {
  const m = new Map<string, {code: string; name: string; list: GH[]}>();
  for (const h of list) {if (!h.r) continue; const code = h.r.id.slice(0, 2), name = sidoOf(h.r); if (!m.has(code)) m.set(code, {code, name, list: []}); m.get(code)!.list.push(h);}
  return [...m.values()].sort((a, b) => a.code.localeCompare(b.code));
};
/** '상급종합병원 12·종합병원 40·…' */
export const divCounts = (list: GH[]) => Object.entries(list.reduce<Record<string, number>>((a, h) => {const d = h.div || '기타'; a[d] = (a[d] ?? 0) + 1; return a;}, {})).sort((a, b) => b[1] - a[1]);
/** 내 주변 1등급(브라우저 계산용 /grade-near.json): [id, 이름, 종류, 위도, 경도, 1등급 항목 코드들] — 페이지가 있는 항목만, 좌표 있는 곳만. */
export const nearRows = () => {
  const codes = new Map<string, string[]>();
  for (const g of gradeItems) for (const h of g.list) codes.set(h.id, [...(codes.get(h.id) ?? []), g.code]);
  return [...codes.entries()].filter(([id]) => D.h[id][3] != null).map(([id, cs]) => [id, D.h[id][0], D.h[id][1], D.h[id][3], D.h[id][4], cs.join(',')]);
};
