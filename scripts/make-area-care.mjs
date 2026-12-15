// 12/15: 고속도로·시장·여행 → 같은 동네 병원·약국·일자리로 이어 보내는 칸(packages/ui/src/care.tsx)이 쓰는 작은 요약.
// 병원 summary.json·약국 pharmacies.json·일자리 places.json에서 시군구(충전소·약국·병원 지역 코드)마다 수와 대표 이름만 →
// packages/ui/src/area-care.json(정적 HTML에 실제 수·이름이 들어가게). hospital-collect.yml이 월요일 새벽에만 다시 만들어 커밋(packages/ui라 바뀌면 모든 사이트가 다시 배포됨).
// Usage: node scripts/make-area-care.mjs
import {readFileSync, writeFileSync} from 'node:fs';

const J = p => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const hos = J('apps/hospital/data/summary.json').regions;
const ph = J('apps/pharmacy/data/pharmacies.json');
const job = J('apps/job/data/places.json').items;

const out = {};
const at = code => (out[code] ??= {});
for (const r of hos) {
  const a = at(r.id);
  a.n = r.name;
  a.h = [r.count, r.cond.night, r.cond.sun];               // 병원·의원 수, 평일 20시 넘어서까지, 일요일
  if (r.late) a.hl = [r.late.id, r.late.name, r.late.close]; // 평일 가장 늦게까지 진료
  a.er = r.er.length;
}
for (const [code, s] of Object.entries(ph.stats)) at(code).p = [s.n, s.night ?? 0, s.sun ?? 0]; // 약국 수, 평일 밤 10시 이후, 일요일
const best = {};
for (const p of ph.items) if (p.wk_close && (!best[p.region] || p.wk_close > best[p.region].wk_close)) best[p.region] = p;
for (const [code, p] of Object.entries(best)) at(code).pl = [p.id, p.name, p.wk_close];
for (const x of job) {
  if (x.kind === 'agency' || x.kind === 'free') { const a = at(x.region); a.j = (a.j ?? 0) + 1; } // 직업소개소(유료·무료)
  if (x.kind === 'center') for (const c of x.juris ?? []) at(c).jc = [x.id, x.name];             // 관할 고용센터
}
for (const [k, v] of Object.entries(out)) if (!v.h && !v.p) delete out[k];
writeFileSync(new URL('../packages/ui/src/area-care.json', import.meta.url), JSON.stringify(out));
console.log(`area-care: 시군구 ${Object.keys(out).length}곳`);
