"""trot.guidejung.com CNAME 레코드 하나만 추가한다. 이미 있으면 멈추고, 앞뒤로 다른 레코드가 그대로인지 비교한다."""
import json, os, sys, urllib.error, urllib.request

API = 'https://api.cloudflare.com/client/v4'
HOST, TARGET = 'trot.guidejung.com', 'kenshin240919-web.github.io'


def call(path, method='GET', body=None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None,
                                 headers={'Authorization': f'Bearer {os.environ["CLOUDFLARE_API_TOKEN"]}', 'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            d = json.loads(r.read())
    except urllib.error.HTTPError as e:
        d = json.loads(e.read() or b'{}') | {'http': e.code}
    if not d.get('success'):
        sys.exit(f'{method} 실패: HTTP {d.get("http")} {d.get("errors")}')
    return d


def snapshot(z):
    d = call(f'/zones/{z}/dns_records?per_page=1000')
    assert d['result_info']['total_pages'] <= 1, '레코드가 한 쪽을 넘음'
    return {r['id']: (r['type'], r['name'], r['content'], r.get('proxied'), r['ttl']) for r in d['result']}


z = call('/zones?name=guidejung.com')['result'][0]['id']
before = snapshot(z)
if any(v[1] == HOST for v in before.values()):
    sys.exit(f'{HOST} 레코드가 이미 있음 — 아무것도 바꾸지 않음')
r = call(f'/zones/{z}/dns_records', 'POST', {'type': 'CNAME', 'name': HOST, 'content': TARGET, 'proxied': False, 'ttl': 1})['result']
print('추가:', r['type'], r['name'], '→', r['content'], '프록시', r['proxied'])
after = snapshot(z)
after.pop(r['id'], None)
print('다른 레코드', len(before), '개 그대로:', after == before)
