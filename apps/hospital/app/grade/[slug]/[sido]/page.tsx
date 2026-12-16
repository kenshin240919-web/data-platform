import type {Metadata} from 'next';
import Link from '@guidejung/ui/link';
import {notFound} from 'next/navigation';
import {Faq, breadcrumbLd, JsonLd} from '@guidejung/ui/seo';
import {Connect, genericFor} from '@guidejung/ui/network';
import {n, SITE, zoneOf} from '../../../../lib/data';
import {gradeLabel, gradeShort} from '../../../../lib/grade';
import {meta} from '../../../../lib/meta';
import {bySido, divCounts, gradeAt, gradeItem, gradeItems, type GH} from '../../../../lib/gradeData';
import {GradeList} from '../../GradeList';

export const dynamicParams = false;
export function generateStaticParams() {return gradeItems.flatMap(g => bySido(g.list).map(s => ({slug: g.slug, sido: s.code})));}
type P = {params: Promise<{slug: string; sido: string}>};
const word = (code: string) => code === '16' ? '양호기관' : '1등급';
const find = async (params: P['params']) => {const {slug, sido} = await params; const g = gradeItem(slug); const s = g && bySido(g.list).find(x => x.code === sido); return g && s ? {g, s} : null;};
export async function generateMetadata({params}: P): Promise<Metadata> {
  const x = await find(params); if (!x) return {};
  const {g, s} = x, S = gradeShort(g.code), N = n(s.list.length), names = s.list.map(h => h.name);
  const head = (k: number) => `${s.name}에서 ${S} 1등급 병원을 찾을 때, 심평원 평가 ${N}곳: ${names.slice(0, k).join(', ')}${s.list.length > k ? ' 등' : ''}.`;
  return {...meta([`${s.name} ${S} 1등급 병원 ${N}곳`, `${s.name} ${S} 1등급 병원`], [`${head(2)} 시군구별 목록을 보세요.`, head(2), `${head(1)} 시군구별 목록을 보세요.`, head(1)]),
    alternates: {canonical: `/grade/${g.slug}/${s.code}`}};
}
export default async function GradeSido({params}: P) {
  const x = await find(params); if (!x) notFound();
  const {g, s} = x, label = gradeLabel(g.code);
  const zones = new Map<string, GH[]>();
  for (const h of s.list) {const z = h.r ? zoneOf(h.r) : '기타'; zones.set(z, [...(zones.get(z) ?? []), h]);}
  const zs = [...zones.entries()].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
  const others = bySido(g.list).filter(o => o.code !== s.code);
  return <div className="page">
    <nav className="crumbs"><Link href="/">홈</Link> › <Link href="/grade">질환별 1등급 병원</Link> › <Link href={`/grade/${g.slug}`}>{g.name}</Link> › {s.name}</nav>
    <h1>🏅 {s.name} {label} 병원</h1>
    <p className="hp-answer"><b>{s.name}</b>에서 건강보험심사평가원 {g.name} 병원평가 {word(g.code)}을 받은 곳은 <b>{n(s.list.length)}곳</b>이에요({divCounts(s.list).slice(0, 4).map(([d, c]) => `${d} ${n(c)}`).join(' · ')}). {gradeAt && <span className="muted">({gradeAt.replaceAll('-', '.')} 받은 자료)</span>}</p>
    {zs.length > 1 && <div className="hp-chips">{zs.map(([z, l], i) => <a key={z} className="hp-chip" href={`#z${i}`}>{z} <small>{n(l.length)}</small></a>)}</div>}
    {zs.map(([z, l], i) => <section key={z} id={`z${i}`}><h2>{z} <span className="muted">{n(l.length)}곳</span></h2><GradeList list={l} zone={false}/></section>)}
    <p className="muted small">등급은 건강보험심사평가원 공개 자료이고 평가 시기마다 바뀌어요. 병원 이름을 누르면 진료 시간·전문의 수·장비를 볼 수 있어요.</p>
    <Faq items={[
      [`${s.name} ${label} 병원은 몇 곳인가요?`, `건강보험심사평가원 자료로 ${s.name}에 ${n(s.list.length)}곳입니다(${zs.slice(0, 6).map(([z, l]) => `${z} ${n(l.length)}곳`).join(', ')}${zs.length > 6 ? ' 등' : ''}).`],
      [`${s.name}에서 ${label}을 받은 큰 병원은?`, s.list.slice(0, 5).map(h => `${h.name}(${h.div})`).join(', ') + '입니다.'],
    ]}/>
    <p className="muted small">다른 시도: {others.map((o, i) => <span key={o.code}>{i ? ' · ' : ''}<Link href={`/grade/${g.slug}/${o.code}`}>{o.name} {n(o.list.length)}</Link></span>)}</p>
    <Connect items={genericFor('hospital')}/>
    <JsonLd data={breadcrumbLd([['내근처 병원', SITE + '/'], ['질환별 1등급 병원', SITE + '/grade'], [label, `${SITE}/grade/${g.slug}`], [s.name, `${SITE}/grade/${g.slug}/${s.code}`]])}/>
  </div>;
}
