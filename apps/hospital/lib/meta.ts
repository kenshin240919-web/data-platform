// 12/16: 페이지별 <title>·description·og:title·og:description — 제목 30자(뒤 ' | 내근처 병원' 포함)·설명 80자 안쪽.
// 후보를 긴 것부터 넘기면 맞는 첫 것을 씀(꾸밈말 → 곳 수 순으로 뺀 후보를 뒤에). 정적 페이지와 Worker 상세가 함께 씀.
import weatherRegions from '../../weather/data/regions.json';

export const SUFFIX = ' | 내근처 병원';
export const TITLE_MAX = 30, DESC_MAX = 80;
export const fit = (xs: string[], max: number) => xs.find(x => x.length <= max) ?? xs[xs.length - 1];

// 시군구 이름만('수원시'), 같은 이름이 여러 시도에 있으면 시도를 붙임('부산 중구').
const ZONES = new Map<string, Set<string>>();
for (const r of weatherRegions as {name: string; sidoShort: string}[]) {
  const z = r.name.startsWith(r.sidoShort + ' ') ? r.name.slice(r.sidoShort.length + 1) : r.name;
  const k = z.split(' ')[0];
  if (!ZONES.has(k)) ZONES.set(k, new Set());
  ZONES.get(k)!.add(r.sidoShort);
}
/** '서울 강남구' → '강남구', '부산 중구' → '부산 중구'(중구가 여러 곳), '세종시' → '세종시'. */
export const area = (full: string) => {
  const [s, ...rest] = full.split(' ');
  const z = rest.join(' ');
  if (!z) return full;
  return (ZONES.get(z.split(' ')[0])?.size ?? 0) > 1 ? `${s} ${z}` : z;
};
/** 마감 시각 1930·2530 → '19시 30분'·'새벽 1시 30분'. */
export const hourText = (c: number) => {
  const h = Math.floor(c / 100), m = c % 100, hh = h >= 24 ? `새벽 ${h - 24}시` : `${h}시`;
  return m ? `${hh} ${m}분` : hh;
};
export type Fitted = {title: string; desc: string};
export const fitted = (titles: string[], descs: string[]): Fitted => ({title: fit(titles.map(t => t + SUFFIX), TITLE_MAX), desc: fit(descs, DESC_MAX)});
/** Next 메타데이터 — 레이아웃 템플릿을 거치지 않게 absolute, og는 레이아웃 값(그림·사이트 이름)을 다시 넣어 덮어써도 빠지지 않게. */
export const meta = (titles: string[], descs: string[], extra: Record<string, unknown> = {}) => {
  const f = fitted(titles, descs);
  return {title: {absolute: f.title}, description: f.desc,
    openGraph: {title: f.title, description: f.desc, images: '/og.png?v=2', siteName: '내근처 병원', locale: 'ko_KR', type: 'website'}, ...extra};
};
