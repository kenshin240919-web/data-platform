"""Cloudflare 영역 분석·규칙 권한 조사 — 읽기만(12/2). 개인 IP는 로그에 남기지 않고 대역(/24·/48)만."""
import json, os, urllib.request, urllib.error
from datetime import datetime, timedelta, timezone

T = os.environ['CLOUDFLARE_API_TOKEN']
API = 'https://api.cloudflare.com/client/v4'


def call(url, body=None):
    req = urllib.request.Request(url, method='POST' if body else 'GET', data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': f'Bearer {T}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read())
    except urllib.error.HTTPError as e:
        return {'http': e.code, 'body': e.read()[:300].decode('utf-8', 'replace')}


z = call(f'{API}/zones?name=guidejung.com')['result'][0]
zone = z['id']
print('plan', z['plan']['name'], 'perms', z.get('permissions'))
for p in ('rulesets', 'rulesets/phases/http_request_firewall_custom/entrypoint', 'rulesets/phases/http_ratelimit/entrypoint',
          'bot_management', 'firewall/access_rules/rules?per_page=5', 'settings/security_level'):
    print(p, json.dumps(call(f'{API}/zones/{zone}/{p}'), ensure_ascii=False)[:700])


def gql(q, **v):
    return call(f'{API}/graphql', {'query': q, 'variables': {'z': zone, **v}})


print(json.dumps(gql("""query($z:String!){viewer{zones(filter:{zoneTag:$z}){settings{
 httpRequestsAdaptiveGroups{enabled maxDuration notOlderThan maxPageSize availableFields}
 firewallEventsAdaptiveGroups{enabled maxDuration notOlderThan maxPageSize availableFields}
 firewallEventsAdaptive{enabled maxDuration notOlderThan maxPageSize availableFields}}}}}"""), ensure_ascii=False))
end = datetime.now(timezone.utc).replace(second=0, microsecond=0)
a, b = [x.isoformat().replace('+00:00', 'Z') for x in (end - timedelta(hours=24), end)]
for d in ('clientIP', 'clientAsn', 'clientASNDescription', 'clientCountryName', 'clientRefererHost', 'botManagementDecision', 'clientDeviceType', 'coloCode'):
    r = gql('query($z:String!,$a:Time!,$b:Time!){viewer{zones(filter:{zoneTag:$z}){x:httpRequestsAdaptiveGroups(limit:3,filter:{datetime_geq:$a,datetime_lt:$b},orderBy:[count_DESC]){count dimensions{%s}}}}}' % d, a=a, b=b)
    print(d, 'OK' if not r.get('errors') and r.get('data') else str(r)[:200])
r = gql('query($z:String!,$a:Time!,$b:Time!){viewer{zones(filter:{zoneTag:$z}){x:firewallEventsAdaptiveGroups(limit:30,filter:{datetime_geq:$a,datetime_lt:$b},orderBy:[count_DESC]){count dimensions{source action clientAsn clientASNDescription clientCountryName clientRequestHTTPHost}}}}}', a=a, b=b)
print('fwGroups', json.dumps(r, ensure_ascii=False)[:4000])
