"""나라별 실제 방문(GA4, 최근 28일) — 해외 사람 확인 규칙(gj-D) 켜기 전 확인. 사이트 목록은 ga-weekly.py SITES. 결과 reports/ga/나라별-날짜.md"""
import importlib.util, pathlib, sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone

DAYS = int(sys.argv[1]) if len(sys.argv) > 1 else 28
src = pathlib.Path(__file__).with_name('bot-check.py').read_text(encoding='utf-8')
sys.argv = ['x', 'x']
ns = {'__file__': str(pathlib.Path(__file__).with_name('bot-check.py')), '__name__': 'bc'}
exec(compile(src[:src.index('\ndef props')], 'bc', 'exec'), ns)
exec(compile('def props' + src.split('\ndef props')[1].split('\n\n\n')[0], 'bc2', 'exec'), ns)
S, SITES = ns['S'], ns['SITES']
P = ns['props']()


def rep(pid, dims, flt=None):
    body = {'dateRanges': [{'startDate': f'{DAYS}daysAgo', 'endDate': 'yesterday'}], 'dimensions': [{'name': d} for d in dims], 'limit': 2000,
            'metrics': [{'name': m} for m in ('activeUsers', 'sessions', 'engagedSessions', 'screenPageViews')]}
    if flt:
        body['dimensionFilter'] = flt
    j = S.post(f'https://analyticsdata.googleapis.com/v1beta/properties/{pid}:runReport', json=body, timeout=60).json()
    return [([x['value'] for x in r['dimensionValues']], [int(x['value']) for x in r['metricValues']]) for r in j.get('rows', [])]


C, SRC, site = defaultdict(lambda: [0] * 4), defaultdict(lambda: [0] * 4), {}
for s, pid in P.items():
    kr, ab = [0] * 4, [0] * 4
    for (c, dev, ch), m in rep(pid, ['country', 'deviceCategory', 'sessionSourceMedium']):
        for t in ([kr] if c == 'South Korea' else [ab, C[c], SRC[(dev, ch)]]):
            for i in range(4):
                t[i] += m[i]
    site[s] = (kr, ab)
f = lambda a: ' | '.join(f'{x:,}' for x in a)  # noqa: E731
kr, ab = [sum(v[0][i] for v in site.values()) for i in range(4)], [sum(v[1][i] for v in site.values()) for i in range(4)]
H = '| 사용자(어림 합) | 세션 | 참여 세션 | 조회 |'
L = [f'# 나라별 방문 — 최근 {DAYS}일(GA4, {datetime.now(timezone(timedelta(hours=9))):%Y-%m-%d})', '', '참여 세션 = 10초 넘게 머물거나 2쪽 넘게 봄. 봇은 거의 참여 0이라 진짜 방문은 참여 세션으로 어림.', '',
     f'| | {H[2:]}', '|---|--:|--:|--:|--:|', f'| 한국 | {f(kr)} |', f'| 한국 밖 | {f(ab)} |', '', '## 사이트별', '', '| 사이트 | 한국 참여 세션 | 한국 밖 세션 | 한국 밖 참여 세션 | 한국 밖 조회 |', '|---|--:|--:|--:|--:|']
L += [f'| {s} | {k[2]:,} | {a[1]:,} | {a[2]:,} | {a[3]:,} |' for s, (k, a) in sorted(site.items(), key=lambda t: -t[1][1][2])]
L += ['', '## 나라 상위 25(참여 세션 순)', '', f'| 나라 {H}', '|---|--:|--:|--:|--:|'] + [f'| {c} | {f(m)} |' for c, m in sorted(C.items(), key=lambda t: -t[1][2])[:25]]
L += ['', '## 한국 밖 기기·유입 상위 25(참여 세션 순)', '', f'| 기기 · 출처 {H}', '|---|--:|--:|--:|--:|'] + [f'| {d} · {s} | {f(m)} |' for (d, s), m in sorted(SRC.items(), key=lambda t: -t[1][2])[:25]]
o = pathlib.Path(__file__).resolve().parent.parent / f'reports/ga/나라별-{datetime.now(timezone(timedelta(hours=9))):%Y-%m-%d}.md'
o.write_text('\n'.join(L) + '\n', encoding='utf-8')
print(len(P), '사이트')
