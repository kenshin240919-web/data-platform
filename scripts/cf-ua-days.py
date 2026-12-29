"""UA 묶음(win: Windows 데스크톱 크롬 버전별, mac: Mac 크롬 159)이 한국 밖에서 날마다 얼마나 왔나 — Cloudflare 기록 읽기만(12/29 봇 차단 9차).

환경변수: KIND=win|mac START=2026-12-21T00:00 END=2026-12-29T19:00 CUT=2026-12-28T00:00(전후 비교, 모두 KST) HOSTS=trip,near(비우면 전체)
IP는 개수 세는 데만 쓰고 남기지 않음. 결과 reports/cf/UA날짜별-KIND-END.md
"""
import importlib.util, json, os, re, time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault('DAYS', '2')
os.environ['HOSTS'] = os.environ.get('HOSTS') or ''
sp = importlib.util.spec_from_file_location('b', Path(__file__).with_name('cf-bots.py'))
b = importlib.util.module_from_spec(sp)
sp.loader.exec_module(b)
KST = timezone(timedelta(hours=9))
P = lambda s: datetime.fromisoformat(s).replace(tzinfo=KST)  # noqa: E731
Z = lambda t: t.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')  # noqa: E731
START, END, CUT = P(os.environ['START']), P(os.environ['END']), P(os.environ['CUT'])
KIND = os.environ.get('KIND') or 'win'
OS = {'win': 'Windows NT 10.0; Win64; x64', 'mac': 'Macintosh; Intel Mac OS X 10_15_7'}[KIND]
LIKE = f'Mozilla/5.0 ({OS}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{"%" if KIND == "win" else "159"}.0.0.0 Safari/537.36'
Q = """query($z:String!,$a:Time!,$b:Time!,$u:String!){viewer{zones(filter:{zoneTag:$z}){
 x: httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b,requestSource:"eyeball",clientCountryName_neq:"KR",userAgent_like:$u,clientRequestPath_notlike:"/cdn-cgi/%"HF},orderBy:[count_DESC]){
  count dimensions{datetimeHour clientRequestHTTPHost clientIP userAgent clientCountryName clientRefererHost edgeResponseStatus edgeResponseContentTypeName clientRequestPath securityAction}}}}}"""
Q = Q.replace('HF', ',clientRequestHTTPHost_in:' + json.dumps(b.HOSTS) if os.environ['HOSTS'] else '')


def group(v):
    return '145~154' if 145 <= v <= 154 else '144 이하' if v < 145 else str(v)


def new():
    return {'n': 0, 'pg': 0, 'js': 0, 'blk': 0, 'ips': set(), 'pip': Counter(), 'ref': Counter(), 'cc': Counter(), 'host': Counter(), 'path': Counter(), 'asn': Counter(), 'sec': Counter(), 'ver': Counter()}


def main():
    global Q
    zone = b.call(f'{b.API}/zones?name=guidejung.com')['result'][0]['id']
    v = b.asn_table()
    day, prof, hour, errs, capped = defaultdict(new), defaultdict(new), defaultdict(new), [], 0
    todo, t = [], START
    while t < END:  # 자정에서 끊은 하루씩, 1만 묶음에 닿은 구간만 반으로 나눠 다시(빠르게)
        e = min((t + timedelta(days=1)).replace(hour=0, minute=0), END, CUT if t < CUT else END)
        todo.append((t, e))
        t = e
    while todo:
        t, e = todo.pop(0)
        var = {'z': zone, 'a': Z(t), 'b': Z(e), 'u': LIKE}
        for _ in range(6):  # 요금제에 없는 칸은 빼고 다시
            r = b.call(f'{b.API}/graphql', {'query': Q, 'variables': var})
            m = re.search(r"access to the field '(\w+)'", str(r.get('errors') or ''))
            if not m:
                break
            print('뺀 칸', m[1])
            Q = re.sub(rf'\b{m[1]}\b(?!:)', '', Q)
        if r.get('errors'):
            errs.append(f'{t:%m-%d %H}: {r["errors"][0].get("message", "")[:150]}')
            continue
        rows = r['data']['viewer']['zones'][0]['x']
        if len(rows) >= 10000 and e - t > timedelta(minutes=30):
            mid = t + (e - t) / 2
            todo[:0] = [(t, mid), (mid, e)]
            continue
        capped += len(rows) >= 10000
        for x in rows:
            d, c = x['dimensions'], x['count']
            hh = datetime.fromisoformat(d['datetimeHour'].replace('Z', '+00:00')).astimezone(KST) if d.get('datetimeHour') else t
            n, name = b.asn(v, d['clientIP'])
            if n == 15169:
                continue
            ver = int(re.search(r'Chrome/(\d+)', d['userAgent'])[1])
            page = d['edgeResponseStatus'] == 200 and d['edgeResponseContentTypeName'] == 'html'
            keys = [day[(f'{hh:%m-%d}', group(ver))], prof[('전' if t < CUT else '뒤', group(ver))]]
            if ver == 159 and KIND == 'mac' or 145 <= ver <= 154:
                keys.append(hour[f'{hh:%m-%d %H}'])
            for g in keys:
                g['n'] += c
                g['ips'].add(d['clientIP'])
                g['js'] += c if d['edgeResponseContentTypeName'] in b.ASSET and d['edgeResponseStatus'] == 200 else 0
                g['blk'] += c if d['edgeResponseStatus'] in (403, 429, 503) else 0
                g['sec'][d.get('securityAction') or '-'] += c
                if page:
                    g['pg'] += c
                    g['pip'][d['clientIP']] += c
                    g['ref'][d.get('clientRefererHost') or '(없음)'] += c
                    g['cc'][d['clientCountryName']] += c
                    g['host'][d['clientRequestHTTPHost'].split('.')[0]] += c
                    g['path'][d['clientRequestHTTPHost'].split('.')[0] + d['clientRequestPath'][:60]] += c
                    g['asn'][f'{n} {name[:22]}'] += c
                    g['ver'][ver] += c
        time.sleep(0.5)
    top = lambda c, k=10: ' · '.join(f'{x} {y:,}' for x, y in c.most_common(k)).replace('|', '/') or '없음'  # noqa: E731
    L = [f'# 한국 밖 `{OS}` 크롬 — {START:%m-%d %H:%M} ~ {END:%m-%d %H:%M} KST', '',
         f'사이트 {os.environ["HOSTS"] or "전체"} · 확인된 로봇·구글(AS15169) 제외 · 표본 집계라 수는 어림 · 한도 닿은 시간 {capped} · 오류 {errs[:4]}', '',
         '| 날짜 | 버전 | 요청 | HTML 200 | 받은 IP | 화면 파일 | 막힘·확인 화면 | IP |', '|---|---|--:|--:|--:|--:|--:|--:|']
    L += [f'| {k[0]} | {k[1]} | {g["n"]:,} | {g["pg"]:,} | {len(g["pip"]):,} | {g["js"]:,} | {g["blk"]:,} | {len(g["ips"]):,} |' for k, g in sorted(day.items())]
    L += ['', f'## 기준 시각 {CUT:%m-%d %H:%M} 전후', '']
    for k, g in sorted(prof.items(), key=lambda x: (x[0][0] == '뒤', -x[1]['pg'])):
        s = sorted(g['pip'].values(), reverse=True)
        L += [f'### {k[0]} · 크롬 {k[1]} — 요청 {g["n"]:,} · HTML 200 {g["pg"]:,} · IP {len(g["ips"]):,}', '',
              f'- 들어온 곳 {top(g["ref"], 15)}', f'- 나라 {top(g["cc"])}', f'- 통신사 {top(g["asn"])}', f'- 사이트 {top(g["host"], 20)}', f'- 버전 {top(g["ver"], 12)}',
              f'- IP당 쪽수: 가장 많은 IP {s[0] if s else 0:,} · 가운데 {s[len(s) // 2] if s else 0:,} · 1쪽만 {sum(x == 1 for x in s):,}/{len(s):,}',
              f'- 보안 {top(g["sec"], 8)}', f'- 받은 주소({len(g["path"]):,}가지) {top(g["path"], 30)}', '']
    L += [f'## 시간대별({"145~154" if KIND == "win" else "159"})', '', '| 시각 | 요청 | HTML 200 | 화면 파일 | 막힘·확인 화면 | IP |', '|---|--:|--:|--:|--:|--:|']
    L += [f'| {k}시 | {g["n"]:,} | {g["pg"]:,} | {g["js"]:,} | {g["blk"]:,} | {len(g["ips"]):,} |' for k, g in sorted(hour.items())[-60:]]
    (b.OUT / f'UA날짜별-{KIND}-{END:%Y-%m-%d_%H%M}.md').write_text('\n'.join(L) + '\n', encoding='utf-8')
    print('OK', KIND, 'capped', capped, 'errors', len(errs), errs[:3])


if __name__ == '__main__':
    main()
