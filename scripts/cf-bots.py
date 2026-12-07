"""봇 대역·ASN 찾기 — Cloudflare 요청 분석(읽기만, 12/2 애드센스 무효 트래픽 제한 대응).

사이트별로 '확인된 로봇이 아닌' 바깥 요청을 IP·UA로 받아 공개 IP→ASN 목록(iptoasn.com)으로 묶는다.
공개 저장소라 방문자 IP는 남기지 않고 ASN 합계만 reports/cf/bots-날짜.md 에 쓴다.
환경변수: DAYS(최대 30), HOURS, HOSTS(비우면 전체), DAY=YYYY-MM-DD 또는 yesterday(한국 날짜 하루치 — 매일 자동).
"""
import bisect, gzip, json, os, re, time, urllib.error, urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
from pathlib import Path

T = os.environ['CLOUDFLARE_API_TOKEN']
DAYS = 1 if os.environ.get('DAY') else min(30, int(os.environ.get('DAYS') or 1))
HOURS = 24 if os.environ.get('DAY') else min(DAYS * 24, int(os.environ.get('HOURS') or DAYS * 24))  # 규칙을 켠 뒤만 볼 때
API = 'https://api.cloudflare.com/client/v4'
ALL = 'trip,weather,traffic,charge,academy,school,pharmacy,hospital,oil,parking,service,near,rest,pet,minwon,market,benefit,job,cvs,movie,stock,life,gov,auto,trend,product,cal,@,www'
HOSTS = [('guidejung.com' if h == '@' else f'{h}.guidejung.com') for h in (os.environ.get('HOSTS') or ALL).split(',')]
BIG = {'trip.guidejung.com'}
OUT = Path(__file__).resolve().parents[1] / 'reports/cf'
ASSET = ('js', 'css', 'woff2', 'png', 'svg', 'webp', 'ico')
# /cdn-cgi/(Cloudflare 차단·확인 화면의 css·그림, rum)는 우리 파일이 아니라 뺀다 — 12/6 gj-A로 막은 대역의 '화면 파일 200'이 이것뿐이었음
# 요약 세 줄에서 빼는 것: 통과시키는 AI 검색·우리 수집기 이름(cf-waf.py NAMES와 같게)
GOOD = ('perplexity', 'chatgpt-user', 'oai-searchbot', 'gptbot', 'claude', 'azureai-searchbot', 'guidejung')
OLD = re.compile(r'Windows NT 10\.0; Win64; x64\) AppleWebKit/537\.36 \(KHTML, like Gecko\) Chrome/(\d+)\.[\d.]+ Safari/537\.\d+$')


def call(url, body=None):
    for i in range(5):
        req = urllib.request.Request(url, method='POST' if body else 'GET', data=json.dumps(body).encode() if body else None,
                                     headers={'Authorization': f'Bearer {T}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == 4:
                return {'errors': [{'message': f'HTTP {e.code}'}]}
            time.sleep(60)


def asn_table():
    req = urllib.request.Request('https://iptoasn.com/data/ip2asn-combined.tsv.gz', headers={'User-Agent': 'Mozilla/5.0'})
    raw = gzip.decompress(urllib.request.urlopen(req, timeout=120).read()).decode('utf-8', 'replace')
    v = {4: ([], []), 6: ([], [])}
    for ln in raw.splitlines():
        a, b, n, cc, name = ln.split('\t', 4)
        if n == '0':
            continue
        x = ip_address(a)
        v[x.version][0].append(int(x))
        v[x.version][1].append((int(ip_address(b)), int(n), name))
    return v


def ris_table(v):  # iptoasn에 없는 IP는 RIPE RIS 라우팅 목록(가장 긴 대역)으로 — IP는 밖으로 보내지 않고 목록을 받아 맞춤
    names = {n: nm for k in v for _, n, nm in v[k][1]}
    t = {4: defaultdict(dict), 6: defaultdict(dict)}
    for k in (4, 6):
        req = urllib.request.Request(f'https://www.ris.ripe.net/dumps/riswhoisdump.IPv{k}.gz', headers={'User-Agent': 'Mozilla/5.0'})
        for ln in gzip.decompress(urllib.request.urlopen(req, timeout=180).read()).decode('ascii', 'replace').splitlines():
            c = ln.split('	')
            if len(c) == 3 and c[0].isdigit() and int(c[2]) >= 10:
                a, m = c[1].split('/')
                t[k][int(m)][int(ip_address(a))] = int(c[0])
    return t, names


def ris(tn, ip):
    t, names = tn
    x = ip_address(ip)
    w = 32 if x.version == 4 else 128
    for m in sorted(t[x.version], reverse=True):
        n = t[x.version][m].get(int(x) >> (w - m) << (w - m))
        if n and m >= 8:
            return n, names.get(n, '(이름 없음)') + ' (RIS)'
    return 0, '?'


def asn(v, ip):
    try:
        x = ip_address(ip)
    except ValueError:
        return 0, '?'
    s, d = v[x.version]
    i = bisect.bisect_right(s, int(x)) - 1
    return (d[i][1], d[i][2]) if i >= 0 and int(x) <= d[i][0] else (0, '?')


Q = """query($z:String!,$a:Time!,$b:Time!,$h:String!){viewer{zones(filter:{zoneTag:$z}){
 x: httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b,clientRequestHTTPHost:$h,requestSource:"eyeball",verifiedBotCategory:"",clientRequestPath_notlike:"/cdn-cgi/%"},orderBy:[count_DESC]){
  count dimensions{clientIP userAgent clientCountryName edgeResponseStatus edgeResponseContentTypeName}}}}}"""


def main():
    zone = call(f'{API}/zones?name=guidejung.com')['result'][0]['id']
    v = asn_table()
    rt = ris_table(v)
    end = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    kst, day = timezone(timedelta(hours=9)), os.environ.get('DAY') or ''
    if os.environ.get('END'):  # 켜기 전후 비교: END=2026-12-03T20:54 (한국 시각)
        end = datetime.strptime(os.environ['END'], '%Y-%m-%dT%H:%M').replace(tzinfo=kst).astimezone(timezone.utc)
    if day:
        day = f'{datetime.now(kst) - timedelta(days=1):%Y-%m-%d}' if day == 'yesterday' else day
        end = (datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=kst) + timedelta(days=1)).astimezone(timezone.utc)
    iso = lambda t: t.isoformat().replace('+00:00', 'Z')  # noqa: E731
    A = defaultdict(lambda: {'req': 0, 'html': 0, 'asset': 0, 'blk': 0, 'old': 0, 'ips': set(), 'ua': Counter(), 'cc': Counter(),
                             'host': Counter(), 'day': Counter(), 'name': ''})
    hosts = defaultdict(lambda: defaultdict(lambda: [0, 0, set()]))
    capped, errs, total = [], [], Counter()
    ab = Counter()  # 한국 밖 요약
    uas = defaultdict(lambda: [0, set(), set(), Counter(), Counter()])
    for dd in range(DAYS):
        for h in HOSTS:
            step = 4 if h in BIG else 24
            for k in range(0, 24, step):
                b = end - timedelta(days=dd, hours=k)
                a = max(b - timedelta(hours=step), end - timedelta(hours=HOURS))
                if a >= b:
                    continue
                r = call(f'{API}/graphql', {'query': Q, 'variables': {'z': zone, 'a': iso(a), 'b': iso(b), 'h': h}})
                if r.get('errors'):
                    errs.append(f'{h} {a:%m-%d}: {r["errors"][0].get("message", "")[:120]}')
                    continue
                rows = r['data']['viewer']['zones'][0]['x']
                if len(rows) >= 10000:
                    capped.append(f'{h} {a:%m-%d %H}시')
                for x in rows:
                    d, c = x['dimensions'], x['count']
                    n, name = asn(v, d['clientIP'])
                    if not n:
                        n, name = ris(rt, d['clientIP'])
                    e = A[n]
                    e['name'] = name
                    e['req'] += c
                    e['ips'].add(d['clientIP'])
                    e['cc'][d['clientCountryName']] += c
                    e['host'][h] += c
                    e['day'][f'{a:%m-%d}'] += c
                    ua = d['userAgent'] or '(빈 값)'
                    e['ua'][ua] += c
                    ext = d['clientCountryName'] != 'KR' and not any(k in ua.lower() for k in GOOD) and n != 15169
                    if ext:
                        ab['html'] += c if d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] == 'html' else 0
                        ab['asset'] += c if d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] in ASSET else 0
                        ab['blk'] += c if d['edgeResponseStatus'] in (403, 429, 503) else 0
                    if d['clientCountryName'] != 'KR' and d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] == 'html':
                        u = uas[ua]
                        u[0] += c
                        u[1].add(d['clientIP'])
                        u[2].add(n)
                        u[3][h] += c
                        u[4][d['clientCountryName']] += c
                    m = OLD.search(ua)
                    if m and int(m[1]) < 120:
                        e['old'] += c
                    t = d['edgeResponseContentTypeName']
                    html = t == 'html' and d['edgeResponseStatus'] == 200
                    if html:
                        e['html'] += c
                    elif t in ASSET and d['edgeResponseStatus'] == 200:
                        e['asset'] += c
                    if d['edgeResponseStatus'] in (403, 429, 503):
                        e['blk'] += c
                    q = hosts[h][n]
                    q[0] += c
                    q[1] += c if html else 0
                    q[2].add(d['clientIP'])
                    total[h] += c
                time.sleep(0.9)
    if os.environ.get('END'):
        day = f'{end.astimezone(kst):%Y-%m-%d_%H%M}까지{HOURS}시간'
    L = [f'# 봇 대역 찾기 — 확인된 로봇 제외 바깥 요청, ' + (f'{day} 하루(한국 날짜)' if day else f'최근 {HOURS}시간(~{end:%Y-%m-%d %H}시 UTC)'), '',
         f'- **한국 밖 HTML 200 쪽수: {ab["html"]:,}**', f'- **화면 파일을 받은 한국 밖 요청 수: {ab["asset"]:,}**', f'- **막힌 건수(한국 밖 403·429·503): {ab["blk"]:,}**', '',
         '세 줄은 확인된 로봇·AI 검색 로봇·우리 수집기·구글(AS15169) 제외, 사람 확인을 통과한 방문은 들어감.', '',
         'ASN은 공개 목록(iptoasn.com)으로 맞춤. 방문자 IP는 저장하지 않음. 표본 집계라 수는 어림.', '',
         '## 전체 ASN 상위 70', '',
         '| ASN | 이름 | 나라 | 요청 | HTML 200 | 화면 파일 | 막힘(403 등) | 옛 크롬 | IP 수 | UA 종류 | 많이 온 사이트 |',
         '|--:|---|---|--:|--:|--:|--:|--:|--:|--:|---|']
    for n, e in sorted(A.items(), key=lambda t: -t[1]['req'])[:70]:
        L.append(f'| {n} | {e["name"][:38].replace("|", " ")} | {e["cc"].most_common(1)[0][0]} | {e["req"]:,} | {e["html"]:,} | {e["asset"]:,} | '
                 f'{e["blk"]:,} | {e["old"]:,} | {len(e["ips"]):,} | {len(e["ua"])} | '
                 + ' '.join(f'{k.split(".")[0]} {c:,}' for k, c in e['host'].most_common(4)) + ' |')
    L += ['', '## 사이트별 ASN 상위 12 (HTML 200 기준)', '']
    for h in HOSTS:
        if not total[h]:
            continue
        L += [f'### {h} — 요청 {total[h]:,}', '', '| ASN | 이름 | 요청 | HTML 200 | IP 수 |', '|--:|---|--:|--:|--:|']
        for n, q in sorted(hosts[h].items(), key=lambda t: -t[1][1])[:12]:
            L.append(f'| {n} | {A[n]["name"][:40].replace("|", " ")} | {q[0]:,} | {q[1]:,} | {len(q[2]):,} |')
        L.append('')
    L += ['## 한국 밖에서 HTML 200을 받은 UA 상위 15 (통신사가 흩어진 봇 찾기)', '', '| HTML 200 | IP 수 | ASN 수 | 많은 나라 | 많은 사이트 | UA |', '|--:|--:|--:|---|---|---|']
    for ua, (c, ips, ns, hs, cc) in sorted(uas.items(), key=lambda t: -t[1][0])[:15]:
        L.append(f'| {c:,} | {len(ips):,} | {len(ns):,} | ' + ' '.join(f'{k} {x:,}' for k, x in cc.most_common(4)) + ' | '
                 + ' '.join(f'{k.split(".")[0]} {x:,}' for k, x in hs.most_common(6)) + f' | {ua[:140].replace("|", " ")} |')
    L += ['', '## 상위 30 ASN의 날짜별 요청과 UA 3개', '']
    for n, e in sorted(A.items(), key=lambda t: -t[1]['req'])[:30]:
        L.append(f'- **{n} {e["name"][:30]}** ' + ' '.join(f'{k}:{c:,}' for k, c in sorted(e['day'].items())))
        L += [f'  - {c:,} `{u[:150]}`' for u, c in e['ua'].most_common(3)]
    L += ['', f'한도(1만 묶음)에 닿은 조회: {len(capped)} {capped[:10]}', f'오류: {errs[:10]}', '']
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f'bots-{day or f"{end.date()}-최근{HOURS}시간"}.md').write_text('\n'.join(L), encoding='utf-8')
    print(f'ASN {len(A)}개, 요청 {sum(total.values()):,}, 한도 {len(capped)}, 오류 {errs[:3]}')


if __name__ == '__main__':
    main()
