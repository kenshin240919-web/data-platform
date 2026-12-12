"""한국 밖 광고 요청이 새는 경로 찾기(12/12, 읽기만) — 하루치 HTML 200 + 화면 파일을 방문자(IP+UA) 단위로 묶음.

환경변수: DAY=2026-12-11(KST)  HOSTS=@,traffic(@ = guidejung.com). IP는 묶는 데만 쓰고 남기지 않음.
결과 reports/cf/누수-날짜.md — ① 한국 밖 나라로 HTML 200을 받고 화면 파일까지 받은 방문자 ② 나라는 KR인데 통신사가 한국이 아닌 방문자(구글과 나라가 달라질 수 있음)
"""
import importlib.util, os, time
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

sp = importlib.util.spec_from_file_location('b', Path(__file__).with_name('cf-bots.py'))
b = importlib.util.module_from_spec(sp)
sp.loader.exec_module(b)
KST = timezone(timedelta(hours=9))
DAY = os.environ['DAY']
Q = """query($z:String!,$a:Time!,$b:Time!,$h:String!){viewer{zones(filter:{zoneTag:$z}){
 x: httpRequestsAdaptiveGroups(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b,clientRequestHTTPHost:$h,requestSource:"eyeball",edgeResponseStatus_in:[200,304]},orderBy:[count_DESC]){
  count dimensions{clientIP userAgent clientCountryName edgeResponseContentTypeName datetimeHour}}}}}"""

def main():
    zone = b.call(f'{b.API}/zones?name=guidejung.com')['result'][0]['id']
    v = b.asn_table()
    rt = b.ris_table(v)

    s = datetime.fromisoformat(DAY).replace(tzinfo=KST).astimezone(timezone.utc)
    L = [f'# 한국 밖 광고 요청 누수 점검 — {DAY} (KST)', '']
    for h in b.HOSTS:
        G = defaultdict(lambda: {'html': 0, 'file': 0, 'json': 0, 'hr': Counter()})
        errs, cap = [], 0
        for k in range(0, 24, 2):
            a, e = s + timedelta(hours=k), s + timedelta(hours=k + 2)
            iso = lambda t: t.isoformat().replace('+00:00', 'Z')  # noqa: E731
            r = b.call(f'{b.API}/graphql', {'query': Q, 'variables': {'z': zone, 'a': iso(a), 'b': iso(e), 'h': h}})
            if r.get('errors'):
                errs.append(r['errors'][0].get('message', '')[:120])
                break
            rows = r['data']['viewer']['zones'][0]['x']
            cap += len(rows) >= 10000
            for x in rows:
                d, c = x['dimensions'], x['count']
                g = G[(d['clientIP'], d['userAgent'], d['clientCountryName'])]
                t = d['edgeResponseContentTypeName']
                g['html' if t == 'html' else 'json' if t == 'json' else 'file'] += c
                g['hr'][f"{datetime.fromisoformat(d['datetimeHour'].replace('Z', '+00:00')).astimezone(KST):%H}"] += c
            time.sleep(0.9)
        out, odd, east = [], [], []
        ccs = defaultdict(set)  # 같은 UA가 다른 나라로도 왔는지(로밍·VPN·통신망 갈아탐)
        for (ip, ua, cc) in G:
            ccs[ua].add(cc)
        for (ip, ua, cc), g in G.items():
            n, name = b.asn(v, ip)
            if not n:
                n, name = b.ris(rt, ip)
            row = (g['html'], g['file'], g['json'], cc, n, name[:34], ua[:260], ' '.join(sorted(g['hr'])))
            if cc != 'KR' and cc in ('CN', 'JP', 'SG', 'HK', 'TW') and n != 15169 and 'bot' not in ua.lower():
                east.append(row)
            if cc == 'KR' and 'KR' in ccs[ua] and len(ccs[ua]) > 1 and ccs[ua] & {'CN', 'JP', 'SG', 'HK', 'TW'} and len(ccs[ua]) <= 3 and len(ua) > 130:
                east.append(row)
            if cc != 'KR' and g['html'] and g['file'] >= 3:
                out.append(row)
            elif cc == 'KR' and g['html'] and not any(w in name.upper() for w in ('KR', 'KOREA', 'KAKAO', 'NAVER', 'LG', 'SK ', 'DLIVE', 'HCN', 'CMB')):
                odd.append(row)
        for name, rows in (('한국 밖 나라인데 HTML + 화면 파일 3개 이상', out), ('나라는 KR인데 통신사 이름이 한국이 아님', odd),
                           ('동아시아 나라(CN·JP·SG·HK·TW) 전부와 같은 UA로 온 KR', east)):
            rows.sort(key=lambda r: -r[1])
            L += [f'## {h} — {name}: {len(rows)}명', '', f'오류 {errs} · 한도 닿음 {cap}', '', '| HTML | 파일 | json | 나라 | 통신사 | 시각(KST) | UA |', '|---|---|---|---|---|---|---|']
            L += [f'| {a} | {f} | {j} | {cc} | AS{n} {nm} | {hr} | `{ua.replace("|", "/")}` |' for a, f, j, cc, n, nm, ua, hr in rows[:40]] + ['']
    (b.OUT / f'누수-{DAY}.md').write_text('\n'.join(L), encoding='utf-8')
    print('OK')

if __name__ == '__main__':
    main()
