import Link from '@guidejung/ui/link';
import {CASE_ORDER,CASES} from '../../lib/yearendPages';
// 연말정산 입구 칩(11/30 요청서): 11/15~2/28만(빌드 날 기준 — 매일 다시 빌드). GA jb_yearend_chip(칸 이름 data-box).
const md=new Date(Date.now()+9*3600e3).toISOString().slice(5,10);
const on=md>='11-15'||md<='02-28';
export const YearendChips=()=>on?<nav className="jb-chips" aria-label="연말정산"><span>🧾 연말정산</span>
  <Link href="/calc/yearend" data-ev="jb_yearend_chip" data-box="calc">🧮 내 세금 계산</Link>
  <Link href="/calc/yearend/documents" data-ev="jb_yearend_chip" data-box="documents">🗂️ 서류·일정</Link>
  {CASE_ORDER.slice(0,6).map(k=><Link key={k} href={`/calc/yearend/${k}`} data-ev="jb_yearend_chip" data-box={k}>{CASES[k].icon} {CASES[k].short}</Link>)}
</nav>:null;
