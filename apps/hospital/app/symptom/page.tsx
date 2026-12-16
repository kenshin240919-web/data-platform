import type {Metadata} from 'next';
import Link from '@guidejung/ui/link';
import {Faq,breadcrumbLd,JsonLd} from '@guidejung/ui/seo';
import {DEPTS,DEPT_ICON,n,nation,SITE} from '../../lib/data';
import {meta} from '../../lib/meta';

// 증상별로 '보통 가는 진료과'만 안내(11/30). 진단·추천 문구는 쓰지 않고, 바로가기는 과목별 병원 찾기로.
const title='어느 과로 가야 할까? 증상별 진료과 찾기';
export const metadata:Metadata={...meta(['증상별 진료과 찾기'],['기침·열·치통·발목 삠처럼 흔한 증상에 맞는 진료과를 알려 드려요. 지금 진료 중인 그 과 병원으로 바로 가 보세요.']),alternates:{canonical:'/symptom'}};
const ROWS:[string,string[],string][]=[
  ['콧물·코막힘, 목 아픔, 귀 통증',['ent','pediatrics'],'아이는 소아청소년과로도 많이 가요'],
  ['기침·열, 배탈·설사',['internal','pediatrics'],'아이는 소아청소년과로 많이 가요'],
  ['발목 삠, 허리·무릎·어깨 통증',['ortho'],''],
  ['두드러기, 여드름, 가려움',['derma'],''],
  ['눈 충혈, 눈 가려움, 시력 저하',['eye'],''],
  ['치통, 잇몸 붓기',['dental'],''],
  ['생리통, 임신 확인·검진',['obgyn'],''],
];
export default function Symptom(){
  return <div className="page prose">
    <nav className="crumbs"><Link href="/">홈</Link> › 증상별 진료과</nav>
    <h1>🩺 {title}</h1>
    <p className="hp-answer">위급하면 <b>바로 119</b>, 정확한 판단은 <b>의사에게</b> 받으세요. 아래는 이런 증상일 때 사람들이 <b>보통 가는 진료과</b>와 그 과목 병원 바로가기예요.</p>
    <a className="hp-119" href="tel:119" data-ev="hp_119">📞 119 전화하기</a>
    <section><h2>이럴 때 보통 가는 진료과</h2>
      <table className="hp-hours hp-symptom"><thead><tr><th>이럴 때</th><th>보통 가는 진료과</th></tr></thead><tbody>
        {ROWS.map(([sym,ks,note])=><tr key={sym}><th>{sym}</th><td>{ks.map((k,i)=><span key={k}>{i>0&&' · '}<a href={`/search?dept=${k}`} data-ev={`hp_symptom_${k}`}>{DEPT_ICON[k]} {DEPTS[k]}</a> <small className="muted">{n(nation[k]??0)}곳</small></span>)}{note&&<><br/><small className="muted">{note}</small></>}</td></tr>)}
      </tbody></table>
      <p className="muted small">병원이 신고한 진료과목 기준으로 찾아요. 증상이 심하거나 오래가면 가까운 병원에 전화로 먼저 물어보세요.</p></section>
    <section><h2>함께 보면 좋은 곳</h2><div className="hp-area"><a href="/kids">🧒 밤·주말 소아과</a><a href="/er">🚑 응급실 남은 병상</a><a href="/search?cond=sunday">📅 일요일 진료</a><a href="https://pharmacy.guidejung.com/">💊 지금 문 연 약국</a></div></section>
    <Faq items={[
      ['어느 과로 가야 할지 모르겠어요.','흔한 증상은 위 표처럼 보통 가는 진료과가 있어요. 그래도 모르겠으면 가까운 내과·가정의학과(아이는 소아청소년과)에 전화로 물어보세요. 이 페이지는 진단을 하지 않아요.'],
      ['위급한 상황이면 어떻게 하나요?','숨쉬기 어렵거나 의식이 흐리거나 심한 통증·출혈이 있으면 바로 119에 전화하세요. 가까운 응급실과 남은 병상은 응급실 페이지에서 볼 수 있어요.'],
      ['지금 진료하는 그 과목 병원은 어떻게 찾나요?','표의 진료과를 누르면 그 과목 병원을 가까운 순으로, 지금 진료 중인지와 함께 보여 드려요.'],
    ]}/>
    <JsonLd data={breadcrumbLd([['내근처 병원',SITE+'/'],['증상별 진료과',SITE+'/symptom']])}/>
  </div>;
}
