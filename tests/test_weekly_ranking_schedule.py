# -*- coding: utf-8 -*-
"""週次ランキングの確認が、朝1回の起動でも毎週必ず行われることのテスト。"""
import datetime
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "scripts"))
import offline_guard  # noqa: F401,E402
import fetch_badminton_alerts as f  # noqa: E402

JST = datetime.timezone(datetime.timedelta(hours=9))


class WeeklyRankingScheduleTest(unittest.TestCase):
    def test_morning_only_run_checks_every_week(self):
        state, sent = {}, []
        for d in range(28):
            now = datetime.datetime(2026, 11, 4, 6, 5, tzinfo=JST) + datetime.timedelta(days=d)
            if f.is_weekly_ranking_check_time(now, state):
                state["last_weekly_ranking_sent_week"] = f.ranking_week(now)
                sent.append(now.day)
        self.assertEqual(sent, [4, 11, 18, 25])

    def test_week_starts_tuesday_18(self):
        self.assertEqual(f.ranking_week(datetime.datetime(2026, 12, 15, 17, 59, tzinfo=JST)), "2026-12-08")
        self.assertEqual(f.ranking_week(datetime.datetime(2026, 12, 15, 18, 0, tzinfo=JST)), "2026-12-15")

    def test_retries_until_sent(self):
        now = datetime.datetime(2026, 12, 17, 6, 5, tzinfo=JST)
        self.assertTrue(f.is_weekly_ranking_check_time(now, {"last_weekly_ranking_check_date": "2026-12-16"}))


if __name__ == "__main__":
    unittest.main()
