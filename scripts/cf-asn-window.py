"""정한 기간(KST)에 특정 통신사(ASN)가 특정 사이트에 보낸 요청을 시간대·UA·경로·IP 반복으로 — Cloudflare 기록 읽기만(12/16).

환경변수: START=2026-12-12T00:00 END=2026-12-15T00:00(KST) ASNS=9318 HOSTS=hospital,pharmacy,traffic
FOCUS=hospital:/,pharmacy:/,traffic:/rest/ (자세히 볼 경로, 앞부분 일치) CUT=2026-12-13T14:32(전후 비교 시각)
IP는 저장하지 않고 실행마다 새로 만든 비밀값으로 짧은 이름(IP-xxxx)만 남김. 결과 reports/cf/구간-{START}-{ASNS}.md
"""
import hashlib, hmac, importlib.util, os, re, secrets, time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault('DAYS', '2')
sp = importlib.util.spec_from_file_location('b', Path(__file__).with_name('cf-bots.py'))
b = importlib.util.module_from_spec(sp)
sp.loader.exec_module(b)
KST = timezone(timedelta(hours=9))
P = lambda s: datetime.fromisoformat(s).replace(tzinfo=KST)  # noqa: E731
START, END, CUT = P(os.environ['START']), P(os.environ['END']), P(os.environ.get('CUT') or '2026-12-13T14:32')
ALL = os.environ.get('ASNS', '9318').strip() == 'all'  # 12/16: 모든 통신사(약국·고속도로 클릭이 어디서 왔나)
ASNS = set() if ALL else {int(x) for x in os.environ.get('ASNS', '9318').split(',')}
HOSTS = ['guidejung.com' if h == 'guidejung' else f'{h}.guidejung.com' for h in (os.environ.get('HOSTS') or 'hospital').split(',')]
FOCUS = [tuple(x.split(':', 1)) for x in (os.environ.get('FOCUS') or 'hospital:/,pharmacy:/,traffic:/rest/').split(',')]
KEY = secrets.token_bytes(16)
tag = lambda ip: 'IP-' + hmac.new(KEY, ip.encode(), hashlib.sha256).hexdigest()[:4]  # noqa: E731
Q = """query($z:String!,$a:Time!,$b:Time!,$h:String!){viewer{zones(filter:{zoneTag:$z}){
 x: httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b,clientRequestHTTPHost:$h,requestSource:"eyeball"},orderBy:[count_DESC]){
  count dimensions{datetimeFifteenMinutes clientIP userAgent clientRefererHost edgeResponseStatus edgeResponseContentTypeName clientRequestPath clientRequestHTTPMethodName securityAction securitySource}}}}}"""


def ask(v):
    global Q
    for _ in range(8):
        r = b.call(f'{b.API}/graphql', {'query': Q, 'variables': v})
        m = re.search(r"access to the field '(\w+)'", str(r.get('errors') or ''))
        if not m:
            return r
        Q = ' '.join(w for w in Q.replace('}', ' } ').replace('{', ' { ').split() if w.lower() != m[1].lower())
        print('뺀 칸', m[1])
    return r


def short(p):
    p = re.sub(r'/(hospital|pharmacy|rest|region|road|search|grade)/[^/]+', r'/\1/*', p)
    return re.sub(r'^/_next/.*', '/_next/*', p)[:90]


def ua_short(u):
    u = u or '(빈 값)'
    m = re.search(r'\(([^)]*)\)', u)
    dev = (m[1] if m else '')[:40]
    br = re.findall(r'(SamsungBrowser/\d+|Whale/\d+|NAVER\(inapp[^)]*\)|KAKAOTALK \S+|HeadlessChrome/\d+|Edg/\d+|Firefox/\d+|Chrome/\d+|Version/[\d.]+ (?:Mobile/\S+ )?Safari)', u)
    return f'{dev} · {" ".join(br[:2]) or u[:40]}'


def hours_of(rs):
    c = Counter()
    for r in rs:
        c[f"{r['t']:%m-%d %H}"] += r['n']
    return c


def main():
    zone = b.call(f'{b.API}/zones?name=guidejung.com')['result'][0]['id']
    v = b.asn_table()
    rt = b.ris_table(v)
    rows, errs, capped = [], [], 0
    for h in HOSTS:
        t = START
        while t < END:
            e = min(t + timedelta(hours=1), END)
            r = ask({'z': zone, 'a': t.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z'), 'b': e.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z'), 'h': h})
            if r.get('errors'):
                errs.append(f'{h} {t:%m-%d %H}: {r["errors"][0].get("message", "")[:120]}')
                t = e
                continue
            got = r['data']['viewer']['zones'][0]['x']
            capped += len(got) >= 10000
            for x in got:
                d = x['dimensions']
                n = b.asn(v, d['clientIP'])[0] or b.ris(rt, d['clientIP'])[0]
                ts = d.get('datetimeFifteenMinutes')
                when = datetime.fromisoformat(ts.replace('Z', '+00:00')).astimezone(KST) if ts else t
                rows.append({'n': x['count'], 'asn': n, 'host': h.split('.')[0], 'ip': tag(d['clientIP']), 'ua': d['userAgent'] or '',
                             'ref': d.get('clientRefererHost') or '', 'st': d['edgeResponseStatus'], 'ct': d['edgeResponseContentTypeName'],
                             'path': d['clientRequestPath'], 'm': d['clientRequestHTTPMethodName'], 'sec': f"{d.get('securitySource')}/{d.get('securityAction')}", 't': when})
            t = e
            time.sleep(0.8)
    me = rows if ALL else [r for r in rows if r['asn'] in ASNS]
    top = lambda c, k=8: ' · '.join(f'{x} {y:,}' for x, y in c.most_common(k)).replace('|', '/')  # noqa: E731
    page = lambda r: r['ct'] == 'html' and r['st'] == 200  # noqa: E731
    L = [f'# 통신사 {sorted(ASNS)} 구간 분석 — {START:%m-%d %H:%M} ~ {END:%m-%d %H:%M} KST', '',
         f'사이트 {[h.split(".")[0] for h in HOSTS]} · 확인된 로봇 제외(eyeball) · 15분 단위 · 한도 닿은 시간 {capped} · 오류 {errs[:4]}',
         'IP는 저장하지 않고 이번 실행에서만 쓰는 비밀값으로 만든 이름(IP-xxxx). 표본 집계라 수는 어림.', '']
    # 0) 통신사별 — 화면 코드(js)를 받은 요청이 있어야 광고 코드도 불렸을 수 있음
    A = defaultdict(lambda: {'n': 0, 'pg': 0, 'js': 0, 'ips': set(), 'day': Counter(), 'host': Counter(), 'sec': Counter(), 'ua': Counter()})
    for r in me:
        a = A[r['asn']]
        a['n'] += r['n']; a['ips'].add(r['ip']); a['host'][r['host']] += r['n']; a['sec'][r['sec']] += r['n']
        if page(r):
            a['pg'] += r['n']; a['day'][f"{r['t']:%m-%d}"] += r['n']; a['ua'][ua_short(r['ua'])] += r['n']
        if r['ct'] in ('js', 'javascript') or r['path'].endswith('.js'):
            a['js'] += r['n']
    names = rt[1]
    L += ['## 통신사별(HTML 200 쪽 많은 순 30)', '', '| 통신사 | 요청 | 쪽 | 스크립트 받음 | IP | 날짜별 쪽 | 사이트 | 많은 기기·브라우저 | 보안 |', '|---|---:|---:|---:|---:|---|---|---|---|']
    for n_, a in sorted(A.items(), key=lambda t: -t[1]['pg'])[:30]:
        L.append(f"| AS{n_} {str(names.get(n_, ''))[:22]} | {a['n']:,} | {a['pg']:,} | {a['js']:,} | {len(a['ips'])} | {' '.join(f'{d}:{c}' for d, c in sorted(a['day'].items()))} | {top(a['host'], 3)} | `{a['ua'].most_common(1)[0][0] if a['ua'] else ''}` | {top(a['sec'], 2)} |")
    L.append('')
    # 1) 시간대별
    for h in HOSTS:
        hh = h.split('.')[0]
        cnt, pg, ips = Counter(), Counter(), defaultdict(set)
        for r in me:
            if r['host'] != hh:
                continue
            k = f'{r["t"]:%m-%d %H}'
            cnt[k] += r['n']
            pg[k] += r['n'] if page(r) else 0
            ips[k].add(r['ip'])
        L += [f'## {hh} 시간대별(요청 / HTML 200 쪽 / IP 수)', '', '| 시각 | 요청 | 쪽 | IP |', '|---|---:|---:|---:|']
        L += [f'| {k}시 | {cnt[k]:,} | {pg[k]:,} | {len(ips[k])} |' for k in sorted(cnt)] + ['']
    # 2) UA·경로
    ua_n, ua_ip, path_n = Counter(), defaultdict(set), Counter()
    for r in me:
        ua_n[(r['host'], ua_short(r['ua']))] += r['n']
        ua_ip[(r['host'], ua_short(r['ua']))].add(r['ip'])
        if page(r):
            path_n[(r['host'], short(r['path']))] += r['n']
    L += ['## 많이 나온 기기·브라우저', '', '| 사이트 | 기기 · 브라우저 | 요청 | IP |', '|---|---|---:|---:|']
    L += [f'| {h} | `{u}` | {c:,} | {len(ua_ip[(h, u)])} |' for (h, u), c in ua_n.most_common(25)] + ['']
    full = Counter()
    for r in me:
        full[(r['host'], r['ua'])] += r['n']
    L += ['## 전체 UA 글자(요청 많은 순 30)', ''] + [f'- {h} {c:,} `{u[:220]}`' for (h, u), c in full.most_common(30)] + ['']
    L += ['## 많이 연 페이지(HTML 200)', '', ' · '.join(f'{h} `{p}` {c:,}' for (h, p), c in path_n.most_common(60)), '']
    # 3) IP 반복
    G = defaultdict(lambda: {'asn': 0, 'n': 0, 'pg': 0, 'ua': Counter(), 'hrs': set(), 'host': Counter(), 'first': None, 'last': None, 'sec': Counter(), 'pre': Counter(), 'post': Counter()})
    for r in me:
        g = G[r['ip']]
        g['asn'] = r['asn']
        g['n'] += r['n']
        g['pg'] += r['n'] if page(r) else 0
        g['ua'][ua_short(r['ua'])] += r['n']
        g['hrs'].add(f'{r["t"]:%m-%d %H}')
        g['host'][r['host']] += r['n']
        g['sec'][r['sec']] += r['n']
        g['first'] = min(g['first'] or r['t'], r['t'])
        g['last'] = max(g['last'] or r['t'], r['t'])
        (g['pre'] if r['t'] < CUT else g['post'])[ua_short(r['ua'])] += r['n']
    L += [f'## 같은 IP 반복(요청 많은 순, IP {len(G):,}개 중 상위 25)', '',
          '| IP | 요청 | 쪽 | 활동 시간 수 | 처음~마지막 | 사이트 | UA 가짓수 | 많이 쓴 UA | 보안 |', '|---|---:|---:|---:|---|---|---:|---|---|']
    for ip, g in sorted(G.items(), key=lambda t: -t[1]['n'])[:25]:
        L.append(f"| {ip} AS{g['asn']} | {g['n']:,} | {g['pg']:,} | {len(g['hrs'])} | {g['first']:%m-%d %H:%M}~{g['last']:%m-%d %H:%M} | {top(g['host'], 3)} | {len(g['ua'])} | `{g['ua'].most_common(1)[0][0]}` | {top(g['sec'], 2)} |")
    L.append('')
    # 4) 차단 뒤 기기 이름을 바꾼 흔적: CUT 전에 자동 브라우저 UA(HeadlessChrome·Pixel 7 Chrome/142)를 쓴 IP가 CUT 뒤 다른 UA로
    auto = lambda u: 'HeadlessChrome' in u or ('Pixel 7' in u and 'Chrome/142' in u)  # noqa: E731
    L += [f'## {CUT:%m-%d %H:%M} 자동 브라우저 차단 전후 같은 IP의 UA', '']
    hit = 0
    for ip, g in sorted(G.items(), key=lambda t: -t[1]['n']):
        if any(auto(u) for u in g['pre']) or (g['pre'] and g['post'] and set(g['pre']) != set(g['post']) and len(g['post']) >= 1 and g['n'] >= 30):
            hit += 1
            if hit <= 20:
                L.append(f"- {ip}: 전 {top(g['pre'], 3)} → 뒤 {top(g['post'], 3) or '없음'}")
    L += ['' if hit else '- 해당 IP 없음', '']
    # 5) 집중 경로
    for hh, pre in FOCUS:
        sel = [r for r in rows if r['host'] == hh and (r['path'] == pre if pre == '/' else r['path'].startswith(pre)) and r['m'] == 'GET' and r['ct'] == 'html']
        by_asn = Counter()
        for r in sel:
            by_asn[r['asn']] += r['n']
        mine = [r for r in sel if r['asn'] in ASNS]
        L += [f'## {hh} `{pre}` 방문(HTML GET)', '', f'- 통신사별: {top(Counter({f"AS{a}": c for a, c in by_asn.items()}), 8)}',
              f'- 대상 통신사 시간대(KST): ' + ' '.join(f'{k}:{c:,}' for k, c in sorted(hours_of(mine).items())),
              f'- 대상 통신사 IP·UA·들어온 곳(상위 15):']
        ipu = Counter()
        for r in mine:
            ipu[(r['ip'], ua_short(r['ua']), r['ref'] or '(없음)')] += r['n']
        L += [f'  - {ip} `{u}` · 들어온 곳 {ref} · {c:,}' for (ip, u, ref), c in ipu.most_common(15)] + ['']
    out = b.OUT / f'구간-{START:%Y-%m-%d}-{"전체" if ALL else "_".join(map(str, sorted(ASNS)))}-{"_".join(h.split(".")[0] for h in HOSTS)}.md'
    out.write_text('\n'.join(L), encoding='utf-8')
    print('OK', out.name, len(rows), 'rows', len(me), 'mine', errs[:2])


if __name__ == '__main__':
    main()
