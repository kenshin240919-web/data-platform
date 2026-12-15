// 12/15: 고속도로·시장·여행에 온 사람을 같은 동네 병원·약국(·일자리)으로 — 첫 화면 안에 두는 연결 칸.
// 수·이름은 scripts/make-area-care.mjs가 만든 area-care.json(정적 HTML에 그대로 들어감). '지금 진료 중' 상태는 링크한 지역 페이지에서.
// data-ev: {ev}_link_hospital|pharmacy|job (GA 이벤트 이름 그대로, ga-weekly '연결 칸 클릭'). 광고 문구·배치와 무관.
import care from './area-care.json';
import {nearArea, SITES} from './network';

type Care = {n: string; h?: number[]; hl?: [string, string, number]; er?: number; p?: number[]; pl?: [string, string, number]; j?: number; jc?: [string, string]};
const C = care as unknown as Record<string, Care>;
const n = (v: number) => v.toLocaleString('ko-KR');
const hm = (c: number) => {const h = Math.floor(c / 100), m = String(c % 100).padStart(2, '0'); return h >= 24 ? `새벽 ${String(h - 24).padStart(2, '0')}:${m}` : `${h}:${m}`;};

/** code(약국·병원 지역 코드)가 없으면 좌표로 가장 가까운 시군구. job: 일자리 줄(시장). */
export function CareBox({lat, lon, code, ev, title, job = false}: {lat?: number; lon?: number; code?: string; ev: string; title: string; job?: boolean}) {
  const a = code ?? (lat != null && lon != null ? nearArea(lat, lon).charge : undefined);
  const c = a ? C[a] : undefined;
  if (!a || !c || (!c.h && !c.p)) return null;
  const area = c.n.split(' ').slice(1).join(' ') || c.n;
  return <section className="gj-care" aria-label={title}>
    <h2>{title} <small>{c.n}</small></h2>
    <div className="gj-care-grid">
      {c.h && <a href={`${SITES.hospital.url}/region/${a}`} data-ev={`${ev}_link_hospital`}>
        <span aria-hidden="true">🏥</span><span><b>{area} 병원·의원 {n(c.h[0])}곳</b>
        <small>평일 저녁 8시 넘어서까지 {n(c.h[1])}곳 · 일요일 {n(c.h[2])}곳{c.hl ? ` · 가장 늦게까지 ${c.hl[1]} ${hm(c.hl[2])}` : ''}</small>
        <em>지금 진료 중인 병원 보기 →</em></span></a>}
      {c.p && <a href={`${SITES.pharmacy.url}/region/${a}`} data-ev={`${ev}_link_pharmacy`}>
        <span aria-hidden="true">💊</span><span><b>{area} 약국 {n(c.p[0])}곳</b>
        <small>평일 밤 10시 넘어서까지 {n(c.p[1])}곳 · 일요일 {n(c.p[2])}곳{c.pl ? ` · 가장 늦게까지 ${c.pl[1]} ${hm(c.pl[2])}` : ''}</small>
        <em>지금 문 연 약국 보기 →</em></span></a>}
      {job && <a href={`${SITES.job.url}/calc`} data-ev={`${ev}_link_job`}>
        <span aria-hidden="true">💼</span><span><b>연말정산·최저임금·실업급여 계산기</b>
        <small>{c.jc ? `${area} 관할 ${c.jc[1]}` : `${area} 고용센터`}{c.j ? ` · 직업소개소·인력사무소 ${n(c.j)}곳` : ''}</small>
        <em>계산해 보기 →</em></span></a>}
    </div>
  </section>;
}
