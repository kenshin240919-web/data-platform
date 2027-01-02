"""scripts/collect-civil.py: 원천을 못 받은 날 지난 목록 쓰기."""
import importlib.util
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('collect_civil', Path(__file__).resolve().parents[3] / 'scripts/collect-civil.py')
cc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cc)


class CollectCivilTest(unittest.TestCase):
    def test_reuse(self):
        post = {'id': 'p1', 'kind': 'post', 'name': '우체국', 'addr': '서울 중구 1'}  # 좌표를 못 찾아 lat·lon이 저장되지 않은 줄
        kiosk = {'id': 'k3000000-521', 'kind': 'kiosk', 'name': '발급기', 'addr': '서울 종로구 1', 'lat': 37.5, 'lon': 127.0, 'docs': [1]}
        a, b = cc.reuse([post, kiosk])
        self.assertIsNone(a['lat'])
        self.assertIsNone(a['org'])
        self.assertEqual((b['lat'], b['_key']), (37.5, '3000000-521'))
        self.assertEqual(cc.compact(a), post)


if __name__ == '__main__':
    unittest.main()
