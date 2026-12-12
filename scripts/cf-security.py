"""Cloudflare 보안 규칙에 걸린 건수를 사이트별로 — 매일 reports/cf/보안-YYYY-MM-DD.md (12/2, 애드센스 무효 트래픽 제한 대응).

어제(한국 날짜) firewallEventsAdaptive(차단·사람 확인·Bot Fight Mode·속도 제한)를 1시간씩 읽어 규칙×사이트, ASN, '막히면 안 되는' 로봇 걸림을 센다.
방문자 IP는 남기지 않는다. 애드센스 숫자 없음. 환경변수 DAY=YYYY-MM-DD(비우면 어제).
"""
import json, os, re, socket, sys, time, urllib.error, urllib.request
from functools import lru_cache
from ipaddress import ip_address, ip_network
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

T = os.environ['CLOUDFLARE_API_TOKEN']
API = 'https://api.cloudflare.com/client/v4'
KST = timezone(timedelta(hours=9))
OUT = Path(__file__).resolve().parents[1] / 'reports/cf'
# 규칙 설명(우리 규칙은 이름 앞에 A/B/C/S, Bot Fight Mode 는 source=botFight)
GOOD = re.compile(r'Googlebot|Mediapartners|AdsBot|Google-InspectionTool|Yeti|Daum|bingbot|kakaotalk|Perplexity|ChatGPT|OAI-SearchBot|GPTBot|Claude|GuideJung|guidejung-alert', re.I)
Q = """query($z:String!,$a:Time!,$b:Time!){viewer{zones(filter:{zoneTag:$z}){
 x: firewallEventsAdaptive(limit:10000,filter:{datetime_geq:$a,datetime_lt:$b},orderBy:[datetime_ASC]){
  action source description ruleId clientAsn clientASNDescription clientCountryName clientRequestHTTPHost userAgent sampleInterval clientIP clientRequestPath clientRequestHTTPMethodName datetime}}}}"""


@lru_cache(None)
def bing_nets():
    req = urllib.request.Request('https://www.bing.com/toolbox/bingbot.json', headers={'User-Agent': 'Mozilla/5.0'})
    return [ip_network(list(p.values())[0]) for p in json.loads(urllib.request.urlopen(req, timeout=30).read())['prefixes']]


@lru_cache(None)
def real_bot(ua, ip):
    """12/12: bingbot·Googlebot 이름이 진짜인지 — 공식 IP 목록(빙)과 역방향+정방향 DNS. IP는 보고서에 남기지 않음."""
    dom = ('.search.msn.com',) if 'bingbot' in ua.lower() else ('.googlebot.com', '.google.com') if 'googlebot' in ua.lower() else None
    if not dom:
        return ''
    try:
        listed = dom[0] == '.search.msn.com' and any(ip_address(ip) in n for n in bing_nets() if n.version == ip_address(ip).version)
    except Exception:
        listed = None  # 목록을 못 받음
    try:
        host = socket.gethostbyaddr(ip)[0]
        dns = host.endswith(dom) and ip in {a[4][0] for a in socket.getaddrinfo(host, None)}
    except OSError:
        dns = False
    t = '진짜' if dns or listed else '사칭(공식 IP 목록·역방향 DNS 모두 아님)' if listed is False else 'DNS 아님·목록 못 받음'
    return f' · **{t}**'


def call(url, body=None):
    for i in range(4):
        req = urllib.request.Request(url, method='POST' if body else 'GET', data=json.dumps(body).encode() if body else None,
                                     headers={'Authorization': f'Bearer {T}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            if e.code != 429 or i == 3:
                sys.exit(f'HTTP {e.code} {e.read()[:200]}')
            time.sleep(60)


def main():
    day = os.environ.get('DAY') or f'{datetime.now(KST) - timedelta(days=1):%Y-%m-%d}'
    start = datetime.strptime(day, '%Y-%m-%d').replace(tzinfo=KST).astimezone(timezone.utc)
    zone = call(f'{API}/zones?name=guidejung.com')['result'][0]['id']
    iso = lambda t: t.isoformat().replace('+00:00', 'Z')  # noqa: E731
    rule, asn, good, capped = defaultdict(Counter), Counter(), Counter(), 0
    hosts, rate = Counter(), {}
    for h in range(24):
        a = start + timedelta(hours=h)
        r = call(f'{API}/graphql', {'query': Q, 'variables': {'z': zone, 'a': iso(a), 'b': iso(a + timedelta(hours=1))}})
        if r.get('errors'):
            sys.exit(f'조회 오류: {r["errors"][0].get("message")}')
        rows = r['data']['viewer']['zones'][0]['x']
        capped += len(rows) >= 10000
        for x in rows:
            if x['action'] in ('skip', 'allow', 'log'):
                continue
            c = x['sampleInterval'] or 1
            key = f'{x["source"]} · {x["action"]}' + (f' · {x["description"]}' if x.get('description') else '')
            host = x['clientRequestHTTPHost']
            rule[key][host] += c
            hosts[host] += c
            asn[(x['clientAsn'], (x['clientASNDescription'] or '')[:36].replace('|', ' '))] += c
            if x['source'] == 'ratelimit':  # 사람을 막았는지 보려고 같은 IP·UA끼리(IP는 묶는 데만 쓰고 남기지 않음)
                e = rate.setdefault((x['clientIP'], x['userAgent']), {'n': 0, 'asn': (x['clientASNDescription'] or '')[:24], 'ua': x['userAgent'] or '',
                                                                   't': [], 'h': Counter(), 'p': Counter(), 'q': 0})
                e['n'] += c
                e['t'].append(x['datetime'])
                e['h'][host.split('.')[0]] += c
                e['p'][x['clientRequestPath'][:50]] += c
                e['q'] += c if x['clientRequestHTTPMethodName'] == 'GET' else 0
            if GOOD.search(x['userAgent'] or ''):
                good[(key, (x['clientASNDescription'] or '')[:24].replace('|', ' '), (x['userAgent'] or '')[:90].replace('|', ' ') + '`' + real_bot(x['userAgent'] or '', x['clientIP']))] += c
    L = [f'# Cloudflare 보안 규칙에 걸린 요청 {day} (한국 날짜)', '', f'합계 {sum(hosts.values()):,}건' + (f' (1시간 1만 건 한도에 닿은 시간 {capped}개 — 실제는 더 많음)' if capped else ''), '',
         '## 규칙별', '', '| 규칙 | 건수 | 많은 사이트 |', '|---|--:|---|']
    for k, v in sorted(rule.items(), key=lambda t: -sum(t[1].values())):
        L.append(f'| {k.replace("|", "/")} | {sum(v.values()):,} | ' + ' '.join(f'{h.split(".")[0]} {c:,}' for h, c in v.most_common(6)) + ' |')
    keys = sorted(rule, key=lambda k: -sum(rule[k].values()))[:6]
    L += ['', '## 사이트별', '', '| 사이트 | 합계 | ' + ' | '.join(k.replace('|', '/')[:40] for k in keys) + ' |', '|---|--:|' + '--:|' * len(keys)]
    L += [f'| {h} | {c:,} | ' + ' | '.join(f'{rule[k][h]:,}' for k in keys) + ' |' for h, c in hosts.most_common()]
    L += ['', '## ASN 상위 25', '', '| ASN | 이름 | 건수 |', '|--:|---|--:|'] + [f'| {n} | {d} | {c:,} |' for (n, d), c in asn.most_common(25)]
    L += ['', f'## 속도 제한(gj-C)에 걸린 방문자 {len(rate)}명(IP·UA 묶음) — 많은 순 30', '', f'GET {sum(e["q"] for e in rate.values()):,}건 · GET이 한 번이라도 막힌 방문자 {sum(e["q"] > 0 for e in rate.values())}명 (HEAD는 Next 링크 미리 받기 — 사람이 누른 것이 아님)', '', '| 건수 | 통신사 | 사이트 | 시각(KST) | 다른 경로 수 | GET | 많이 걸린 경로 | UA |', '|--:|---|---|---|--:|--:|---|---|']
    hm = lambda t: f"{datetime.fromisoformat(t.replace('Z', '+00:00')).astimezone(KST):%H:%M}"  # noqa: E731
    for e in sorted(rate.values(), key=lambda e: -e['n'])[:30]:
        L.append(f"| {e['n']:,} | {e['asn']} | {' '.join(e['h'])} | {hm(min(e['t']))}~{hm(max(e['t']))} | {len(e['p'])} | {e['q']:,} | "
                 + ' '.join(f'{p}({n})' for p, n in e['p'].most_common(4)).replace('|', ' ') + f" | {e['ua'][:150].replace('|', ' ')} |")
    L += ['', '## 막히면 안 되는 이름(검색·AI 로봇, 우리 수집기)이 걸린 것', '', 'UA 이름만 보므로 사칭도 섞임 — 통신사 이름으로 진짜인지 판단.', '']
    L += [f'- {c:,} · {k} · {d} · `{u}' for (k, d, u), c in good.most_common(25)] or ['- 없음']
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f'보안-{day}.md').write_text('\n'.join(L) + '\n', encoding='utf-8')
    print(f'{day}: {sum(hosts.values()):,}건, 규칙 {len(rule)}개')


if __name__ == '__main__':
    main()
