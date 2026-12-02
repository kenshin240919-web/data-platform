"""봇 의심 유입(12/1 — 애드센스 무효 트래픽 게재 제한 11/30): 사이트별 '데스크톱 + 리퍼러 없음(direct)' 세션과 참여율.
11/16~23 여행 사이트에 이 꼴(참여율 0%)이 1만 7천 세션 들어온 것이 제한 원인 후보 → 다시 늘지 않는지 보고서마다 확인.
Secret GA_SERVICE_ACCOUNT_JSON. 사이트 목록은 ga-weekly.py의 SITES를 그대로 읽음.
Usage: python scripts/bot-check.py OUT.md [--days 7]
"""
import ast, json, os, pathlib, re, sys
import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

ROOT = pathlib.Path(__file__).resolve().parent.parent
SITES = ast.literal_eval(re.search(r'^SITES = (\{.*?^\})', (ROOT / 'scripts/ga-weekly.py').read_text(encoding='utf-8'), re.S | re.M).group(1))
days = int(sys.argv[sys.argv.index('--days') + 1]) if '--days' in sys.argv else 7
cred = service_account.Credentials.from_service_account_info(
    json.loads(os.environ['GA_SERVICE_ACCOUNT_JSON']), scopes=['https://www.googleapis.com/auth/analytics.readonly'])
cred.refresh(Request())
S = requests.Session()
S.headers['Authorization'] = f'Bearer {cred.token}'


def props():
    found, token = {}, ''
    while True:
        j = S.get('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200' + (f'&pageToken={token}' if token else ''), timeout=30).json()
        for a in j.get('accountSummaries', []):
            for p in a.get('propertySummaries', []):
                pid = p['property'].split('/')[-1]
                for s in S.get(f'https://analyticsadmin.googleapis.com/v1beta/properties/{pid}/dataStreams', timeout=30).json().get('dataStreams', []):
                    w = s.get('webStreamData') or {}
                    mid, host = w.get('measurementId'), (w.get('defaultUri') or '').split('//')[-1].strip('/')
                    if mid in SITES:
                        found[SITES[mid][0]] = pid
                    elif host == 'guidejung.com' or host.endswith('.guidejung.com'):  # 12/2: 워드프레스 3곳 등 목록 밖 사이트도
                        found.setdefault(host, pid)
        token = j.get('nextPageToken')
        if not token:
            return found


def direct_desktop(pid, start, end):
    body = {'dateRanges': [{'startDate': start, 'endDate': end}], 'metrics': [{'name': 'sessions'}, {'name': 'engagedSessions'}],
            'dimensionFilter': {'andGroup': {'expressions': [
                {'filter': {'fieldName': 'deviceCategory', 'stringFilter': {'value': 'desktop'}}},
                {'filter': {'fieldName': 'sessionSource', 'stringFilter': {'value': '(direct)'}}}]}}}
    r = S.post(f'https://analyticsdata.googleapis.com/v1beta/properties/{pid}:runReport', json=body, timeout=60)
    rows = r.json().get('rows', []) if r.status_code == 200 else []
    return [float(m['value']) for m in rows[0]['metricValues']] if rows else [0.0, 0.0]


rows = []
for name, pid in sorted(props().items()):
    s, e = direct_desktop(pid, f'{days}daysAgo', 'yesterday')
    ps, _ = direct_desktop(pid, f'{days * 2}daysAgo', f'{days + 1}daysAgo')
    rate = e / s if s else 0  # 12/2: 30세션 밑도 모두 표시(어느 사이트로 옮겨 갔는지 보려고)
    rows.append((name, s, ps, rate, '⚠️ 봇 의심' if s >= 30 and rate < 0.1 else '👀 늘어남' if s >= 20 and s >= ps * 2 and rate < 0.3 else ''))
rows.sort(key=lambda r: -r[1])
L = [f'## 봇 의심 유입 (GA 데스크톱 + 리퍼러 없음, 최근 {days}일 · 앞 {days}일)', '']
if rows:
    L += ['| 사이트 | 세션 | 앞 기간 | 참여율 | |', '|---|---:|---:|---:|---|']
    L += [f'| {n} | {round(s):,} | {round(p):,} | {r * 100:.0f}% | {f} |' for n, s, p, r, f in rows]
    bad = [n for n, s, p, r, f in rows if '의심' in f]
    L += ['', f'- 한 줄: ' + (f'봇 의심 {len(bad)}곳({", ".join(bad)}) — 광고 코드는 리퍼러 없는 방문에 사람이 화면을 만진 뒤에만 광고를 부름(12/1).' if bad else '봇 의심(참여율 10% 미만·30세션 이상) 사이트 없음.')]
else:
    L += ['- 한 줄: GA 속성을 하나도 못 읽음.']
pathlib.Path(sys.argv[1]).write_text('\n'.join(L) + '\n', encoding='utf-8')
print(f'봇 확인: 사이트 {len(rows)}곳 · 목록에서 못 읽은 곳 {sorted(set(v[0] for v in SITES.values()) - {r[0] for r in rows})} 표 작성(숫자는 비공개 보고서에만)')
