"""봇 차단 10차(12/31) 조사 — Cloudflare 기록·KV 읽기만. 결과 reports/cf/조사-맥크롬159-END.md
① 한국 밖 HTML 사람 확인(gj-D)이 시간대별로 얼마나 풀렸나(맥 크롬 159 / 그 밖) ② 병원 /join에 누가 어떻게 왔나 ③ 신청(/api/join POST) 수와 KV에 남은 신청 수(이름·연락처·IP는 읽지도 적지도 않음)
환경변수 W=START|END (KST)"""
import importlib.util, json, os, urllib.error, urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault('DAYS', '2')
os.environ['HOSTS'] = ''
sp = importlib.util.spec_from_file_location('b', Path(__file__).with_name('cf-bots.py'))
b = importlib.util.module_from_spec(sp)
sp.loader.exec_module(b)
KST = timezone(timedelta(hours=9))
START, END = (datetime.fromisoformat(x).replace(tzinfo=KST) for x in os.environ['W'].split('|'))
Z = lambda t: t.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')  # noqa: E731
MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36'
ZONE = b.call(f'{b.API}/zones?name=guidejung.com')['result'][0]['id']
errs = []


def rows(flt, dims, start=START, end=END):
    """하루씩 끊어 읽음"""
    t = start
    while t < end:
        e = min(t + timedelta(days=1), end)
        q = f'''query($z:String!,$a:Time!,$b:Time!){{viewer{{zones(filter:{{zoneTag:$z}}){{x:httpRequestsAdaptiveGroups(limit:10000,orderBy:[count_DESC],
          filter:{{datetime_geq:$a,datetime_lt:$b,requestSource:"eyeball",{flt}}}){{count dimensions{{{dims}}}}}}}}}}}'''
        r = b.call(f'{b.API}/graphql', {'query': q, 'variables': {'z': ZONE, 'a': Z(t), 'b': Z(e)}})
        if r.get('errors'):
            errs.append(f'{t:%m-%d}: {r["errors"][0].get("message", "")[:140]}')
        else:
            x = r['data']['viewer']['zones'][0]['x']
            if len(x) >= 10000:
                errs.append(f'{t:%m-%d}: 한도 1만 묶음')
            yield from ((g['dimensions'], g['count']) for g in x)
        t = e


hh = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00')).astimezone(KST).strftime('%m-%d %H시')  # noqa: E731
top = lambda c, k=12: ' · '.join(f'{x} {y:,}' for x, y in c.most_common(k)).replace('|', '/') or '없음'  # noqa: E731
L = [f'# 맥 크롬 159 조사 — {START:%m-%d %H:%M} ~ {END:%m-%d %H:%M} KST', '', '확인된 로봇도 들어간 전체 요청(① 은 /cdn-cgi/ 제외) · 표본 집계라 수는 어림', '',
     '## ① 한국 밖 요청의 사람 확인 결과(시간대별)', '',
     '| 시각 | 맥159 확인 화면 | 맥159 풀고 통과 | 맥159 HTML 200 | 그 밖 확인 화면 | 그 밖 풀고 통과 | 그 밖 HTML 200 | 그 밖 막음 |', '|---|--:|--:|--:|--:|--:|--:|--:|']
t1 = defaultdict(Counter)
solved = Counter()
for name, f in (('맥', f'userAgent:{json.dumps(MAC)}'), ('밖', f'userAgent_neq:{json.dumps(MAC)}')):
    for d, n in rows(f'clientCountryName_neq:"KR",clientRequestPath_notlike:"/cdn-cgi/%",{f}', 'datetimeHour securityAction edgeResponseStatus edgeResponseContentTypeName'):
        a, k = d['securityAction'], t1[hh(d['datetimeHour'])]
        solved[f'{name}:{a}'] += n
        k[name + '확인'] += n if a == 'managed_challenge' else 0
        k[name + '통과'] += n if 'bypassed' in a or 'solved' in a else 0
        k[name + '막음'] += n if a == 'block' else 0
        k[name + '쪽'] += n if d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] == 'html' else 0
L += [f'| {h} | ' + ' | '.join(f'{k[x]:,}' for x in ('맥확인', '맥통과', '맥쪽', '밖확인', '밖통과', '밖쪽', '밖막음')) + ' |' for h, k in sorted(t1.items())]
L += ['', f'보안 처리 이름별: {top(solved, 20)}', '', '## ② 병원 /join', '']
J = 'clientRequestHTTPHost:"hospital.guidejung.com",clientRequestPath:"/join"'
g = defaultdict(Counter)
qs = Counter()
for d, n in rows(J, 'clientCountryName clientRequestHTTPMethodName edgeResponseStatus securityAction userAgent'):
    who = '한국' if d['clientCountryName'] == 'KR' else '맥 크롬 159(한국 밖)' if d['userAgent'] == MAC else '그 밖(한국 밖)'
    c = g[who]
    c['요청'] += n
    if who.startswith('그'):
        qs[f"{d['userAgent'][:110]} [{d['securityAction']}]"] += n
    c['200'] += n if d['edgeResponseStatus'] == 200 else 0
    c['GET 아님'] += n if d['clientRequestHTTPMethodName'] != 'GET' else 0
L += [f'- {w}: {top(c)}' for w, c in g.items()]
L += ['- 그 밖에서 많이 온 이름:'] + [f"  - {k.replace('|', '/')} {n:,}" for k, n in qs.most_common(8)]
qs.clear()
# 물음표 뒤 값(?h=병원)은 Cloudflare 분석 요금제에 없어 Worker 기록에서 읽어 봄(권한이 없으면 건너뜀)
try:
    q = {'queryId': 'join', 'view': 'events', 'limit': 1000, 'timeframe': {'from': int((END - timedelta(hours=12)).timestamp() * 1000), 'to': int(END.timestamp() * 1000)},
         'parameters': {'datasets': ['cloudflare-workers'], 'filterCombination': 'and', 'filters': [
             {'key': '$metadata.service', 'operation': 'eq', 'type': 'string', 'value': 'guidejung-hospital'}, {'key': '$metadata.trigger', 'operation': 'includes', 'type': 'string', 'value': '/join'}]}}
    req = urllib.request.Request(f"{b.API}/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/workers/observability/telemetry/query", json.dumps(q).encode(),
                                 {'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN'], 'Content-Type': 'application/json'})
    ev = json.load(urllib.request.urlopen(req, timeout=60))['result'].get('events', {}).get('events', [])
    for x in ev:
        u = str(((x.get('$workers') or {}).get('event') or {}).get('request', {}).get('url', ''))
        qs[u.split('?', 1)[1][:30] if '?' in u else '(없음)'] += 1
    L += [f'- Worker 기록 최근 12시간 /join {len(ev):,}건, 물음표 뒤 값 {len(qs):,}가지, 많은 순 {top(qs, 6)}']
except Exception as e:  # noqa: BLE001
    L += [f'- Worker 기록은 못 읽음({getattr(e, "code", type(e).__name__)})']
L += ['', '## ③ 신청(POST)', '']
p = Counter()
for d, n in rows('clientRequestHTTPHost:"hospital.guidejung.com",clientRequestPath_like:"/api/join%"', 'date clientCountryName clientRequestHTTPMethodName clientRequestPath edgeResponseStatus',
                 max(START, END - timedelta(days=7)) if START > END - timedelta(days=7) else END - timedelta(days=7)):
    p[f"{d['date']} {'한국' if d['clientCountryName'] == 'KR' else '한국 밖'} {d['clientRequestHTTPMethodName']} {d['clientRequestPath']} {d['edgeResponseStatus']}"] += n
L += [f'- 최근 7일 /api/join 요청: {top(p, 20)}']
KV = f"{b.API}/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/storage/kv/namespaces/78659f07655e4ab99683b85951a377e3"


def kv(path):
    try:
        return urllib.request.urlopen(urllib.request.Request(KV + path, headers={'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN']}), timeout=30).read()
    except urllib.error.HTTPError as e:
        return None if e.code == 404 else errs.append(f'KV HTTP {e.code}')


ids = json.loads(kv('/values/hospital%3Ajoin%3Alist') or '[]')
st = Counter()
for i in ids[:100]:
    r = json.loads(kv(f'/values/hospital%3Ajoin%3A{i}') or '{}')
    st[f"{(r.get('at') or '?')[:10]} {r.get('status', '?')}"] += 1
rl = json.loads(kv('/keys?prefix=hospital%3Ajoinrl%3A&limit=1000') or '{}').get('result', [])
L += [f'- KV에 남은 신청 {len(ids):,}건(날짜·상태): {top(st, 30)}', f'- 최근 이틀 신청한 IP 수(제한 기록): {len(rl):,}', '', f'오류 {errs}']
if os.environ.get('CUT'):  # 켜기 전후 같은 길이로, 7곳의 한국 밖 HTML 200을 브라우저 이름별로(통과 규칙 skip 제외) — 이름을 바꿔 다시 왔나
    cut = datetime.fromisoformat(os.environ['CUT']).replace(tzinfo=KST)
    seven = json.dumps([f'{h}.guidejung.com' for h in 'trip hospital service job parking pharmacy school'.split()])
    cmp, hosts = defaultdict(Counter), defaultdict(Counter)
    for w, s0, e0 in (('전', cut - (END - cut), cut), ('뒤', cut, END)):
        for scope, hf in (('7곳', f'clientRequestHTTPHost_in:{seven}'), ('나머지', f'clientRequestHTTPHost_notin:{seven}')):
            for d, n in rows(f'clientCountryName_neq:"KR",clientRequestPath_notlike:"/cdn-cgi/%",{hf}', 'userAgent edgeResponseStatus edgeResponseContentTypeName securityAction clientRequestHTTPHost', s0, e0):
                if d['securityAction'] == 'skip':
                    continue
                mac = d['userAgent'] == MAC
                if mac:
                    cmp[f'(맥 크롬 159 합계 · {scope})'][w + '요청'] += n
                    cmp[f'(맥 크롬 159 합계 · {scope})'][w + '막음'] += n if d['securityAction'] == 'block' else 0
                if d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] == 'html':
                    cmp[f'(전체 합계 · {scope})'][w] += n
                    cmp[f'(맥 크롬 159 합계 · {scope})'][w] += n if mac else 0
                    cmp[d['userAgent'][:150] + ' · ' + scope][w] += n
                    hosts[scope + w][d['clientRequestHTTPHost'].split('.')[0]] += n if mac else 0
    L += ['', f'## ④ 켜기 전후({cut:%m-%d %H:%M} 기준, 앞뒤 {(END - cut).total_seconds() / 60:.0f}분) 한국 밖 HTML 200 — 통과 규칙(로봇) 제외, 구글 직원망 포함', '', '| 브라우저 이름 | 전 | 뒤 | 비고 |', '|---|--:|--:|---|']
    for k, c in sorted(cmp.items(), key=lambda x: (not x[0].startswith('('), -x[1]['뒤'], -x[1]['전']))[:45]:
        L += [f"| {k.replace('|', '/')} | {c['전']:,} | {c['뒤']:,} | " + (f"요청 {c['전요청']:,} → {c['뒤요청']:,} · 규칙 차단 {c['전막음']:,} → {c['뒤막음']:,}" if '맥 크롬 159 합계' in k else '') + ' |']
    L += [''] + [f'- 맥 크롬 159 HTML 200 {k}: {top(+c)}' for k, c in hosts.items()]
L += ['', '## ⑤ 영역 설정을 바꾼 시각', '']
try:
    r = json.load(urllib.request.urlopen(urllib.request.Request(f'{b.API}/zones/{ZONE}/settings', headers={'Authorization': 'Bearer ' + os.environ['CLOUDFLARE_API_TOKEN']}), timeout=30))['result']
    L += [f"- {x['id']} {x.get('value') if isinstance(x.get('value'), (str, int)) else ''} {x['modified_on']}" for x in r if (x.get('modified_on') or '') > '2026-12-20'] or ['- 12/20 뒤 바뀐 것 없음']
except urllib.error.HTTPError as e:
    L += [f'- 읽을 권한 없음(HTTP {e.code})']
f = b.OUT / f'조사-맥크롬159-{END:%Y-%m-%d_%H%M}.md'
f.write_text('\n'.join(L) + '\n', encoding='utf-8')
print('OK 오류', len(errs), errs[:4])
