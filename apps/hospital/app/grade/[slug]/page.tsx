import type {Metadata} from 'next';
import Link from '@guidejung/ui/link';
import {notFound} from 'next/navigation';
import {Faq, breadcrumbLd, JsonLd} from '@guidejung/ui/seo';
import {Connect, genericFor} from '@guidejung/ui/network';
import {n, SITE} from '../../../lib/data';
import {gradeLabel} from '../../../lib/grade';
import {bySido, divCounts, gradeAt, gradeItem, gradeItems} from '../../../lib/gradeData';
import {GradeList} from '../GradeList';
import {GradeNear} from '../GradeNear';

export const dynamicParams = false;
export function generateStaticParams() {return gradeItems.map(g => ({slug: g.slug}));}
type P = {params: Promise<{slug: string}>};
const SHOW = 8;  // 시도마다 먼저 보여 줄 수(큰 병원 먼저), 나머지는 시도 페이지
const word = (code: string) => code === '16' ? '양호기관' : '1등급';
export async function generateMetadata({params}: P): Promise<Metadata> {
  const g = gradeItem((await params).slug); if (!g) return {};
  const ss = bySido(g.list).sort((a, b) => b.list.length - a.list.length);
  return {title: `${gradeLabel(g.code)} 병원 전국 ${n(g.list.length)}곳 — 지역별 목록`,
    description: `건강보험심사평가원 ${g.name} 병원평가 ${word(g.code)} 전국 ${n(g.list.length)}곳: ${ss.slice(0, 5).map(s => `${s.name} ${n(s.list.length)}곳`).join(', ')}. 시도·시군구별 병원 목록과 진료 시간.`,
    alternates: {canonical: `/grade/${g.slug}`}};
}
export default async function GradePage({params}: P) {
  const g = gradeItem((await params).slug); if (!g) notFound();
  const ss = bySido(g.list), dc = divCounts(g.list), label = gradeLabel(g.code);
  const big = [...ss].sort((a, b) => b.list.length - a.list.length);
  return <div className="page">
    <nav className="crumbs"><Link href="/">홈</Link> › <Link href="/grade">질환별 1등급 병원</Link> › {g.name}</nav>
    <h1>🏅 {label} 병원</h1>
    <p className="hp-answer">건강보험심사평가원 <b>{g.name}</b> 병원평가 {word(g.code)}은 전국 <b>{n(g.list.length)}곳</b>이에요({dc.slice(0, 4).map(([d, c]) => `${d} ${n(c)}`).join(' · ')}). 가장 많은 곳은 {big.slice(0, 3).map(s => `${s.name} ${n(s.list.length)}곳`).join(', ')}. {gradeAt && <span className="muted">({gradeAt.replaceAll('-', '.')} 받은 자료)</span>}</p>
    <GradeNear code={g.code} name={g.name}/>
    <h2>지역별</h2>
    <div className="hp-chips">{ss.map(s => <Link key={s.code} className="hp-chip" href={`/grade/${g.slug}/${s.code}`}>{s.name} <small>{n(s.list.length)}</small></Link>)}</div>
    {ss.map(s => <section key={s.code} id={`s${s.code}`}><h2>{s.name} <span className="muted">{n(s.list.length)}곳</span></h2>
      <GradeList list={s.list.slice(0, SHOW)}/>
      {s.list.length > SHOW && <p><Link className="hp-more-link" href={`/grade/${g.slug}/${s.code}`}>{s.name} {label} {n(s.list.length)}곳 모두 보기 →</Link></p>}
    </section>)}
    <p className="muted small">등급은 건강보험심사평가원이 진료 과정·결과를 지표로 평가해 공개한 자료예요. 평가 대상이 아니거나 환자 수가 적어 등급 제외된 병원은 없고, 평가 시기마다 바뀌어요. 진료 여부·시간은 병원에 전화로 확인하세요.</p>
    <Faq items={[
      [`${label} 병원은 몇 곳인가요?`, `건강보험심사평가원 자료로 전국 ${n(g.list.length)}곳입니다(${dc.map(([d, c]) => `${d} ${n(c)}곳`).join(', ')}).`],
      [`${label} 병원이 가장 많은 지역은?`, big.slice(0, 5).map(s => `${s.name} ${n(s.list.length)}곳`).join(', ') + '입니다.'],
      ['평가 등급은 어디서 나온 정보인가요?', '건강보험심사평가원 병원평가정보서비스(공공데이터포털)의 공개 자료입니다. 1~5등급 중 1등급이 가장 좋고, 등급은 평가 시기마다 바뀔 수 있습니다.'],
    ]}/>
    <p className="muted small">다른 항목: {gradeItems.filter(x => x.code !== g.code).map((x, i) => <span key={x.code}>{i ? ' · ' : ''}<Link href={`/grade/${x.slug}`}>{x.name}</Link></span>)}</p>
    <Connect items={genericFor('hospital')}/>
    <JsonLd data={breadcrumbLd([['내근처 병원', SITE + '/'], ['질환별 1등급 병원', SITE + '/grade'], [label, `${SITE}/grade/${g.slug}`]])}/>
  </div>;
}
