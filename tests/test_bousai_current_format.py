"""あんぜんねっと公式Mastodonの現在の書式(「○○ 付近にて」)で、場所・時刻・終了を読めること(2026-12-25)。"""
import datetime as dt, os, sys, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "scripts"))
import fetch_news as fn  # noqa: E402
import mastodon_anzn as ma  # noqa: E402
NOW = dt.datetime(2026, 12, 25, 0, 24, tzinfo=ma.JST)


def post(art, city, kind, place, at, end=False):
    body = f"{place} 付近にて発生した {kind}は、活動を終了しました。" if end else f"只今 {place} 付近にて {kind} が、発生しております。"
    return ma.parse_post({"id": str(art), "created_at": at, "content":
        f"<p>#{city} {kind}<br />{body}<br />(災害発生情報より)<br />http://anzn.net/sp/?11217F&amp;i={art}</p>"})


class CurrentFormat(unittest.TestCase):
    def test_fields(self):
        i = post(315, "桶川市", "警戒", "桶川市大字川田谷", "2026-12-24T06:18:14Z", True)
        self.assertEqual((i["summary"], i["datetime"], i["status"]), ("警戒 桶川市大字川田谷", "12-24 15:18頃", "終了"))
        i = post(310, "鴻巣市", "交通事故救助", "外回り桶川加納→白岡菖蒲 98.8KP", "2026-12-23T23:03:16Z")
        self.assertEqual((i["summary"], i["status"]), ("交通事故救助 外回り桶川加納→白岡菖蒲 98.8KP", "発生"))

    def test_other_incident_not_hidden(self):
        state = {}
        fn.mark_bousai_shown([post(1, "北本市", "救急支援", "北本市本宿6丁目", "2026-12-24T02:23:21Z")], state, NOW)
        others = [post(2, "鴻巣市", "救急支援", "鴻巣市小谷", "2026-12-24T11:23:18Z"),
                  post(3, "北本市", "救急支援", "北本市本宿6丁目", "2026-12-24T09:00:00Z")]
        self.assertEqual(fn.filter_bousai_already_shown(others, state, NOW), (others, 0))

    def test_pair_is_one_line(self):
        items = [post(5, "鴻巣市", "救急支援", "鴻巣市小谷", "2026-12-24T12:18:14Z", True),
                 post(4, "鴻巣市", "救急支援", "鴻巣市小谷", "2026-12-24T11:23:18Z")]
        text = fn.build_bousai_section(items, "mastodon")
        self.assertIn("- 12-24 20:23頃 ［鴻巣市］救急支援 鴻巣市小谷（12-24 21:18 活動終了）", text)
        self.assertEqual(text.count("［鴻巣市］"), 1)
        self.assertIn("※救急支援＝", text)


if __name__ == "__main__":
    unittest.main()
