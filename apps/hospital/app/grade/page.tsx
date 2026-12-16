import type {Metadata} from 'next';
import Link from '@guidejung/ui/link';
import {Faq, breadcrumbLd, JsonLd} from '@guidejung/ui/seo';
import {Connect, genericFor} from '@guidejung/ui/network';
import {n, SITE} from '../../lib/data';
import {gradeLabel} from '../../lib/grade';
import {gradeAt, gradeItems} from '../../lib/gradeData';
import {GradeNear} from './GradeNear';
import {meta} from '../../lib/meta';

const total = new Set(gradeItems.flatMap(g => g.list.map(h => h.id))).size;
export const metadata: Metadata = {...meta(['질환별 1등급 병원'], [`수술·입원 병원을 고를 때, 심평원 평가 1등급 병원 ${n(total)}곳을 질환·지역별로. 뇌졸중·암 등 ${gradeItems.length}개 항목을 확인하세요.`, `수술·입원 병원을 고를 때, 심평원 평가 1등급 병원 ${n(total)}곳을 질환·지역별로. 뇌졸중·암 등 ${gradeItems.length}개 항목.`]),
  alternates: {canonical: '/grade'},
};
export default function GradeHub() {
  return <div className="page">
    <nav className="crumbs"><Link href="/">홈</Link> › 질환별 1등급 병원</nav>
    <h1>🏅 질환별 1등급 병원</h1>
    <p className="hp-answer">건강보험심사평가원 병원평가에서 <b>1등급</b>을 받은 병원을 질환·항목별로 모았어요. {gradeItems.length}가지 항목에 병원 <b>{n(total)}곳</b>. {gradeAt && <span className="muted">({gradeAt.replaceAll('-', '.')} 받은 자료)</span>}</p>
    <GradeNear/>
    <h2>질환·항목별</h2>
    <ol className="hp-rank hp-grade-hub">{gradeItems.map(g => <li key={g.code}><Link href={`/grade/${g.slug}`}><b>{g.code === '16' ? gradeLabel(g.code) : g.name}</b><span>{n(g.list.length)}곳</span></Link></li>)}</ol>
    <p className="muted small">병원평가는 건강보험심사평가원이 진료 과정·결과를 지표로 평가해 1~5등급으로 공개하는 자료예요(1등급이 가장 좋음). 평가 대상이 아니거나 환자 수가 적어 등급 제외된 병원은 목록에 없어요. 등급은 평가 시기마다 바뀌니 자세한 기준은 심평원 누리집에서 확인하세요.</p>
    <Faq items={[
      ['1등급 병원은 어떻게 정해지나요?', '건강보험심사평가원이 질환·항목마다 진료 과정과 결과를 지표로 평가해 1~5등급을 매겨 공개합니다. 이 페이지는 그 공개 자료(병원평가정보서비스) 중 1등급 병원만 모았습니다.'],
      ['가장 많은 병원이 1등급을 받은 항목은?', [...gradeItems].sort((a, b) => b.list.length - a.list.length).slice(0, 3).map(g => `${gradeLabel(g.code)} ${n(g.list.length)}곳`).join(', ') + '입니다.'],
      ['우리 동네 1등급 병원은 어디서 보나요?', '항목을 고른 뒤 시도를 누르면 시군구별로 1등급 병원을 볼 수 있어요. 병원 이름을 누르면 진료 시간·전문의 수·장비도 함께 나와요.'],
    ]}/>
    <Connect items={genericFor('hospital')}/>
    <JsonLd data={breadcrumbLd([['내근처 병원', SITE + '/'], ['질환별 1등급 병원', SITE + '/grade']])}/>
  </div>;
}
