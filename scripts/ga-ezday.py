"""이지데이(ezday.co.kr) 글 → gov.guidejung.com 방문 보고서.

easyday 프로그램(D:\\guidejung\\easyday)이 이지데이 생활 상식 게시판 글의 링크에 utm_source=ezday를 붙인다(11/29).
지난 14일(어제까지) 날짜별 이지데이 방문과 최근 7일 많이 들어온 글을 reports/ga/이지데이-YYYY-MM-DD.md로 저장한다.
GA 숫자만 담는다(애드센스 숫자 없음). ads-report(애드센스 보고) 세션이 월·수·금 보고에 같이 쓴다.
Secret·함수는 ga-weekly.py와 같다(서비스 계정은 '정부지원정책가이드' 계정 뷰어, 11/30 추가).
"""
import datetime as dt
import pathlib
import sys
from urllib.parse import unquote

# ga-weekly.py는 불러오면 바로 보고서를 만들므로, 앞부분(설정·함수)만 잘라 실행한다(ga-daily.py와 같은 방식).
src = pathlib.Path(__file__).with_name('ga-weekly.py').read_text(encoding='utf-8')
g = {'__file__': __file__}
exec(compile(src[:src.index('\ndef pct(')], 'ga-weekly-head', 'exec'), g)
report = g['report']

GOV = '553533196'  # gov.guidejung.com 속성 (측정 ID G-DGMPV6DW3W)
EZDAY = {'filter': {'fieldName': 'sessionSource', 'stringFilter': {'matchType': 'CONTAINS', 'value': 'ezday'}}}
METRICS = ['sessions', 'activeUsers', 'screenPageViews']
WEEKDAY = '월화수목금토일'

today = dt.date.today()
days = [today - dt.timedelta(days=i) for i in range(14, 0, -1)]


def by_date(extra=None):
    body = {'dateRanges': [{'startDate': str(days[0]), 'endDate': str(days[-1])}],
            'dimensions': [{'name': 'date'}], 'metrics': [{'name': m} for m in METRICS]}
    if extra:
        body['dimensionFilter'] = extra
    return {d[0]: v for d, v in report(GOV, body)}


total = by_date()
if not total:
    sys.exit('gov.guidejung.com 속성 응답 없음 — 서비스 계정 권한을 확인하세요')
ez = by_date(EZDAY)
key = lambda d: d.strftime('%Y%m%d')
week = lambda ds: sum(ez.get(key(d), [0])[0] for d in ds)

out = [f'# 이지데이 → gov.guidejung.com 방문 ({days[0]} ~ {days[-1]})', '',
       '자동 생성 · `scripts/ga-ezday.py` · 세션 소스에 `ezday`가 들어간 방문(이지데이 글 링크의 utm_source=ezday)', '',
       f'**최근 7일 이지데이 세션 {week(days[7:]):,.0f} · 그 전 7일 {week(days[:7]):,.0f}**', '',
       '## 날짜별', '', '| 날짜 | 이지데이 세션 | 사용자 | 조회 | gov 전체 세션 | 비중 |', '|---|---:|---:|---:|---:|---:|']
for d in days:
    s, u, v = ez.get(key(d), [0, 0, 0])
    t = total.get(key(d), [0])[0]
    out.append(f'| {d:%m/%d}({WEEKDAY[d.weekday()]}) | {s:,.0f} | {u:,.0f} | {v:,.0f} | {t:,.0f} | {(s / t * 100 if t else 0):.1f}% |')

rows = report(GOV, {'dateRanges': [{'startDate': str(days[7]), 'endDate': str(days[-1])}],
                    'dimensions': [{'name': 'landingPage'}], 'metrics': [{'name': 'sessions'}, {'name': 'screenPageViews'}],
                    'dimensionFilter': EZDAY, 'orderBys': [{'metric': {'metricName': 'sessions'}, 'desc': True}], 'limit': 15})
out += ['', f'## 최근 7일 많이 들어온 글 ({days[7]:%m/%d} ~ {days[-1]:%m/%d})', '']
if rows:
    out += ['| 첫 페이지 | 세션 | 조회 |', '|---|---:|---:|']
    out += [f'| `{unquote(d[0])}` | {v[0]:,.0f} | {v[1]:,.0f} |' for d, v in rows]
else:
    out.append('아직 이지데이에서 들어온 방문이 없습니다.')

path = pathlib.Path(__file__).resolve().parent.parent / 'reports' / 'ga' / f'이지데이-{today}.md'
path.parent.mkdir(parents=True, exist_ok=True)
path.write_text('\n'.join(out) + '\n', encoding='utf-8')
print('저장', path.name)
