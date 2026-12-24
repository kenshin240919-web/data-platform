"""특정 통신사(ASN) 요청을 사이트·UA·경로 묶음으로 자세히 — Cloudflare 기록 읽기만(12/3 봇 차단 2차).

환경변수: ASNS=4766,9318  HOSTS=trip(비우면 전체)  HOURS=24. IP는 ASN·IP 수 세는 데만 쓰고 남기지 않음. 검색어·좌표가 든 쿼리는 이름만.
결과 reports/cf/상세-날짜-ASN.md
"""
import hashlib, importlib.util, os, re, time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault('DAYS', '2')
sp = importlib.util.spec_from_file_location('b', Path(__file__).with_name('cf-bots.py'))
b = importlib.util.module_from_spec(sp)
sp.loader.exec_module(b)
UA = os.environ.get('UA') or ''  # 12/8: UA 하나만(ASN 대신) — 한국 안·밖, IP당 쪽수, 화면 파일
ASNS = {int(x) for x in (os.environ.get('ASNS') or '0').split(',')}
HOURS = int(os.environ.get('HOURS') or 24)
KST = timezone(timedelta(hours=9))
Q = """query($z:String!,$a:Time!,$b:Time!,$h:String!){viewer{zones(filter:{zoneTag:$z}){
 x: httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b,clientRequestHTTPHost:$h,requestSource:"eyeball"UAF},orderBy:[count_DESC]){
  count dimensions{clientIP userAgent clientCountryName edgeResponseStatus edgeResponseContentTypeName clientRequestPath clientRequestQuery clientRequestHTTPMethodName securityAction securitySource}}}}}"""


if UA:  # 12/12: 몇 시에 어느 사이트를 열었는지(우리 PC 작업 기록과 맞춰 보기)
    Q = Q.replace('dimensions{', 'dimensions{datetimeHour ')
Q = Q.replace('UAF', ',userAgent:$u' if UA else '').replace('$h:String!)', '$h:String!,$u:String!)' if UA else '$h:String!)')


def ask(v):  # 요금제에 없는 칸은 빼고 다시
    global Q
    if UA:
        v['u'] = UA
    for _ in range(8):
        r = b.call(f'{b.API}/graphql', {'query': Q, 'variables': v})
        m = re.search(r"access to the field '(\w+)'", str(r.get('errors') or ''))
        if not m:
            break
        Q = ' '.join(w for w in Q.replace('}', ' } ').replace('{', ' { ').split() if w.lower() != m[1])
        print('뺀 칸', m[1])
    return r


def short(p):
    p = re.sub(r'/(place|food|stay|shop|course|festival|academy|hospital|pharmacy|store|center|parking|animal|market|photo)/[^/]+', r'/\1/*', p)
    p = re.sub(r'^/_next/.*', '/_next/*', p)
    p = re.sub(r'/\d{2,}', '/#', p)
    return p[:50]


def main():
    zone = b.call(f'{b.API}/zones?name=guidejung.com')['result'][0]['id']
    v = b.asn_table()
    rt = b.ris_table(v)
    end = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
    G = defaultdict(lambda: {'n': 0, 'ips': set(), 'path': Counter(), 'st': Counter(), 'ct': Counter(), 'm': Counter(), 'sec': Counter(), 'hr': Counter(), 'q': Counter()})
    tot = defaultdict(lambda: [0, set()])
    U = defaultdict(lambda: {'n': 0, 'ips': Counter(), 'ct': Counter(), 'sec': Counter(), 'cc': Counter(), 'asn': Counter(), 'host': Counter(), 'path': Counter(), 'hh': Counter()})
    errs, capped = [], 0
    for h in b.HOSTS:
        step = 2 if h in b.BIG else 6
        for k in range(0, HOURS, step):
            e = end - timedelta(hours=k)
            a = max(e - timedelta(hours=step), end - timedelta(hours=HOURS))
            r = ask({'z': zone, 'a': a.isoformat().replace('+00:00', 'Z'), 'b': e.isoformat().replace('+00:00', 'Z'), 'h': h})
            if r.get('errors'):
                errs.append(f'{h}: {r["errors"][0].get("message", "")[:150]}')
                break
            rows = r['data']['viewer']['zones'][0]['x']
            capped += len(rows) >= 10000
            for x in rows:
                d, c = x['dimensions'], x['count']
                n, _ = b.asn(v, d['clientIP'])
                n = n or b.ris(rt, d['clientIP'])[0]
                if UA:
                    kr = d['clientCountryName'] == 'KR'
                    u = U['kr' if kr else 'out']
                    u['n'] += c
                    u['ips'][d['clientIP']] += c if d['edgeResponseContentTypeName'] == 'html' and d['edgeResponseStatus'] == 200 else 0
                    u['ct'][f"{d['edgeResponseContentTypeName']} {d['edgeResponseStatus']}"] += c
                    u['sec'][f"{d.get('securitySource')}/{d.get('securityAction')}"] += c
                    u['cc'][d['clientCountryName']] += c
                    u['asn'][n] += c
                    u['host'][h.split('.')[0]] += c
                    u['path'][short(d['clientRequestPath'])] += c
                    if d.get('datetimeHour'):
                        t = datetime.fromisoformat(d['datetimeHour'].replace('Z', '+00:00')).astimezone(KST)
                        u['hh'][(f'{t:%m-%d %H}시', h.split('.')[0], n)] += c
                    continue
                if n not in ASNS:
                    continue
                g = G[(n, h.split('.')[0] if h != 'guidejung.com' else '@', d['userAgent'] or '(빈 값)')]
                g['n'] += c
                g['ips'].add(d['clientIP'])
                g['path'][short(d['clientRequestPath'])] += c
                g['st'][d['edgeResponseStatus']] += c
                g['ct'][d['edgeResponseContentTypeName']] += c
                g['m'][d['clientRequestHTTPMethodName']] += c
                g['sec'][f"{d.get('securitySource')}/{d.get('securityAction')}"] += c
                g['hr'][f'{a.astimezone(KST):%H}'] += c
                for q in re.findall(r'[?&]([A-Za-z_]{1,20})=', d.get('clientRequestQuery') or ''):
                    g['q'][q] += c
                tot[(n, h)][0] += c
                tot[(n, h)][1].add(d['clientIP'])
            time.sleep(0.9)
    names = rt[1]
    top = lambda c, k=5: ' '.join(f'{x} {y:,}' for x, y in c.most_common(k)).replace('|', ' ')  # noqa: E731
    if UA:
        L = [f'# UA 상세 — 최근 {HOURS}시간(~{end.astimezone(KST):%m-%d %H}시 KST)', '', f'`{UA}`', '', f'한도 닿음 {capped} · 오류 {errs[:5]}', '']
        for k, name in (('out', '한국 밖'), ('kr', '한국 안')):
            u = U[k]
            pages = sorted(u['ips'].values(), reverse=True)
            got = [x for x in pages if x]
            L += [f'## {name}: 요청 {u["n"]:,} · IP {len(pages):,}', '',
                  f'- IP당 HTML 200 쪽수: 받은 IP {len(got):,} · 가장 많은 IP {got[0] if got else 0:,} · 가운데 {got[len(got)//2] if got else 0:,} · 1쪽만 받은 IP {sum(1 for x in got if x == 1):,}',
                  f'- 종류·상태 {top(u["ct"], 10)}', f'- 보안 {top(u["sec"], 6)}', f'- 나라 {top(u["cc"], 10)}',
                  f'- 통신사 {top(Counter({f"{a}({names.get(a, chr(63))[:20]})": c for a, c in u["asn"].items()}), 10)}',
                  f'- 사이트 {top(u["host"], 10)}', f'- 경로({len(u["path"]):,}가지) {top(u["path"], 40)}',
                  '- 시각(KST)·사이트·통신사 ' + ' / '.join(f'{t} {h} AS{a} {c:,}' for (t, h, a), c in sorted(u['hh'].items())[:80]), '']
        (b.OUT / f"상세-{end.astimezone(KST):%Y-%m-%d}-UA-{hashlib.sha1(UA.encode()).hexdigest()[:4]}.md").write_text(chr(10).join(L), encoding='utf-8')
        print('OK UA', errs[:3])
        return
    L = [f'# 통신사 상세 — 최근 {HOURS}시간(~{end.astimezone(KST):%m-%d %H}시 KST)', '', f'대상 {sorted(ASNS)} · 사이트 {os.environ.get("HOSTS") or "전체"} · 한도 닿음 {capped} · 오류 {errs[:5]}', '']
    for n in sorted(ASNS):
        L += [f'## AS{n} {names.get(n, "")}', '', '사이트별: ' + ', '.join(f'{h} {c:,}요청·{len(i)} IP' for (m, h), (c, i) in sorted(tot.items(), key=lambda t: -t[1][0]) if m == n)[:900], '']
        for (m, h, ua), g in [t for t in sorted(G.items(), key=lambda t: -t[1]['n']) if t[0][0] == n][:25]:
            L += [f"- **{g['n']:,}** {h} · IP {len(g['ips'])} · `{ua[:170]}`",
                  f"  - 경로 {top(g['path'], 7)}",
                  f"  - 상태 {top(g['st'])} · 종류 {top(g['ct'])} · 방식 {top(g['m'])} · 보안 {top(g['sec'], 4)}",
                  f"  - 시각(KST, 묶음 시작) {' '.join(f'{k}시:{c:,}' for k, c in sorted(g['hr'].items()))}" + (f" · 쿼리 이름 {top(g['q'], 8)}" if g['q'] else '')]
        L.append('')
    (b.OUT / f"상세-{end.astimezone(KST):%Y-%m-%d}-{'_'.join(map(str, sorted(ASNS)))}.md").write_text('\n'.join(L), encoding='utf-8')
    print('OK', len(G), errs[:3])


if __name__ == '__main__':
    main()
