"""scripts/collect-market.py: 장 서는 날(5일장 주기) 해석, 가맹점 파일 칸, 못 찾은 곳 캐시."""
import importlib.util
import tempfile
import unittest
from datetime import date
from pathlib import Path

spec = importlib.util.spec_from_file_location('collect_market', Path(__file__).resolve().parents[3] / 'scripts/collect-market.py')
cm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(cm)


class CollectMarketTest(unittest.TestCase):
    def test_jang_days(self):
        self.assertEqual(cm.jang_days('2일+7일'), {'days': [2, 7, 12, 17, 22, 27]})
        self.assertEqual(cm.jang_days('5일+10일'), {'days': [5, 10, 15, 20, 25, 30]})
        self.assertEqual(cm.jang_days('1일+6일')['days'][-1], 26)  # 31일은 넣지 않음
        self.assertEqual(cm.jang_days('15일+30일'), {'days': [15, 30]})
        self.assertEqual(cm.jang_days('매주 토요일'), {'wd': [6]})
        for c in ('매일', '음력 1일+6일', '', None, '수시'):
            self.assertIsNone(cm.jang_days(c))

    def rows(self, text):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / 'a.csv'
            f.write_text(text, encoding='utf-8-sig')
            return cm.onnuri_rows(f)[0]

    def test_onnuri_columns(self):
        old = self.rows('가맹점명,소속 시장명(또는 상점가),소재지,취급품목,지류형 가맹 여부,디지털형 가맹 여부,가맹 등록년도\n가게,남대문시장,서울,의류,Y,Y,2024\n')
        new = self.rows('가맹점명,소속 시장명(또는 상점가),시도,시군구,주소,업종,취급품목,지류형 가맹 여부,디지털형 가맹 여부,가맹 등록년도\n'
                        '가게,남대문시장,서울특별시,중구,남대문시장4길 21,소매,의류,Y,Y,2024\n')
        self.assertEqual(old, new)  # 시도 이름이 같아야 시장 번호가 그대로
        self.assertEqual(new[0]['sido'], '서울')
        with self.assertRaises(SystemExit):
            self.rows('가맹점명,소속 시장명\n가게,남대문시장\n')

    def test_miss_entry(self):
        by_name = {'lat': 37.5, 'lon': 127.0, 'addr': 'a', 'jibun': 'b', 'kname': '시장', 'at': '2026-10-28'}
        by_dong = {'lat': 37.5, 'lon': 127.0, 'addr': None, 'jibun': 'b', 'dong': '일곡동', 'at': '2026-10-28'}
        self.assertEqual(cm.miss_entry(by_name, date(2026, 11, 27))['kname'], '시장')
        self.assertEqual(cm.miss_entry(by_dong, date(2026, 11, 27))['dong'], '일곡동')
        self.assertEqual(cm.miss_entry(None, date(2026, 11, 27)), {'miss': '2026-11-27', 'v': cm.FIND_V})


if __name__ == '__main__':
    unittest.main()
