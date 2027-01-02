# -*- coding: utf-8 -*-
"""
バドミントン速報配信(#推し 向け。2026-09-22、細川さんの指定により
#webhook_sports_culture から配信先を統合。「推し選手」中心の速報である
実態に合わせ、fetch_oshi_news.pyと同じ#推しチャンネル(DISCORD_WEBHOOK_OSHI)
へ送る。既送信記録(state/badminton_alerts_seen.json)はfetch_oshi_news.py側の
state/oshi_news_seen.jsonとキー空間が完全に分かれた別ファイルのため、
チャンネル統合後も両者は独立して重複排除できる。)

情報源は2系統(2026-09-06、バド×スピを追加して二本立てに変更):

0. 配信対象・除外方針(2026-09-06、細川さんの指定で確定):
   【欲しい】インターハイ(高校総体)・全国高校選抜・全中・インカレ・全日本総合・
   全日本ジュニア等の全国規模大会、日本代表(BIRD JAPAN)の国際大会速報。
   【除外】S/Jリーグ(実業団リーグ)の全試合・速報・告知は完全除外する。
   タイトル・本文のいずれかに「S/Jリーグ」「SJリーグ」「実業団」を含む記事は
   is_league_excluded() で判定しスキップする(sposoku.com側は記事タイトル、
   badspi.jp側はRSSのタイトル+summaryの両方をチェック)。

1. スポ速(sposoku.com) の大会別記事から (a) 指定選手の試合結果、
   (b) 全国規模大会の種目別結果サマリー(優勝/準優勝/第三位) を抽出する。
   1試合ずつ「〇選手名　2－0　×対戦相手名(国名)」の形式で1行に記載されている
   ことを、実際に取得したHTMLから正規表現で確認済み。
   対象は以下の指定選手を含む試合のみ(シングルスは完全一致、ダブルスは
   記事側が姓のみで表記されるため、指定選手名にその表記が含まれるかで判定)。
   【実装済み】種目(男子シングルス等)・ラウンド(1回戦〜決勝)は、記事内の
   見出し行(「男子シングルス」「■1回戦」等)を実際に確認し、順に走査しながら
   各試合結果に紐づける形で実装した。
   【推定表示】試合日は、記事冒頭の日程表(例:「1月6日(火)｜1回戦 10:00～」)
   からラウンド名で対応する日付を逆引きしている。これは「その大会の予定表」
   からの推定であり、順延等があった場合の実際の消化日とは異なる可能性がある
   (そのため常に「推定」であることを踏まえた表示にしている)。
   【未実装・既知の制約】世界ランキング(BWF)・大会グレード(Super 1000等)・
   ゲームごとの得点(21-18等)は、sposoku.com側に一切掲載されておらず、BWF公式
   サイト(bwfbadminton.com)も403で直接アクセスできないため実装していない。
   【既知の限界・2026-09-06確認】sposoku.comは学生スポーツ(高校総体・中体連・
   国スポ等)がメインのメディアで、BWFワールドツアー等の国際大会は不定期にしか
   扱われない。実際に2026-09-06時点で開催中だった中国マスターズ2026
   (Super750、9/1〜9/6)の記事が掲載されておらず、直近の国際大会速報が
   拾えなくなっていたことを確認した。これが下記2.を追加した理由。
   (b)全国大会結果サマリーについて: TARGET_PLAYERS(代表選手個人名)による
   マッチングでは学生選手が指定リストに含まれず一切拾えなかったため、
   選手名を問わず「■(種目名)」の直後に「優勝：」「準優勝：」「第三位：」
   (団体戦は「第四位：」も)が続く結果サマリー行のブロックを抽出する方式を
   追加した(extract_national_summary_results)。全試合(1大会あたり数十〜
   150件超になることを実データで確認)ではなく種目ごと数行のサマリーのみに
   絞ることで、Discordが荒れない粒度にしている。

2. バド×スピ(BADMINTON SPIRIT、badspi.jp)の新着記事フィードをそのまま速報
   として配信(2026-09-06追加)。日本代表専門メディアで、国際大会の日次速報・
   世界ランキング・国内大会情報を高頻度(実データで日次更新を確認)にカバー
   しており、1.の空白を補う。記事単位でタイトル+リンクをそのままEmbed配信
   する(1.のような選手名マッチング・スコア抽出は行わない、シンプルな
   新着通知)。

3. Google Newsの「バドミントン 日本代表」検索RSS(2026-09-06追加)。
   スポーツナビ・TBS NEWS・J SPORTS等、1.2.でカバーしきれない媒体の速報を
   補完する目的。本番テストでPR TIMES(企業提携告知)・楽天(独占販売告知)・
   イーファイト(ゴシップ)・スポーツナビ「究極の2択」(企画動画)が大量混入
   することを確認したため、ドメインブラックリスト(GNEWS_DOMAIN_BLACKLIST)
   とキーワードブラックリスト(GNEWS_KEYWORD_BLACKLIST)の二段構えで除外する
   (is_gnews_noise)。同一記事が複数ポータルに転載され二重配信されることも
   確認したため、タイトル単位の重複除去も行う。

4. 日本バドミントン協会(NBA)公式サイトの大会結果ページ(2026-09-06追加)。
   細川さん指定の一覧URL(/tournament/result/)自体は404で存在しないため、
   大会トップページ(NBA_TOURNAMENT_TOP_URL)に列挙されている個別結果ページ
   へのリンクからID一覧を収集する方式にした。個別結果ページのDOM構造
   (li.v-tournament-info__match-item以下に選手名・所属・勝敗クラス・
   ゲームスコアがクラス名で明確に分かれている)を実データで確認し、日本語
   文字を含む選手名が関与する試合の勝敗概要のみを抽出する(全試合ではなく
   日本選手関連のみに絞る設計は1.(b)と同じ考え方)。

時間帯による配信方針(2026-09-06、細川さんの指定で追加):
  ヨーロッパ開催時等、深夜(23:00〜翌05:59 JST)に試合が集中して終了し、
  バラバラ通知されるのを避けるため、get_time_band()で以下の3帯に分ける。
  - day(09:00〜22:59):     即時配信(15分間隔cronを想定)
  - night(23:00〜05:59):   Discordへは配信せず、digest_poolに積むだけ
  - morning(06:00〜08:59): 即時配信。かつプールに何か残っていれば
    「昨夜のバドミントン結果ダイジェスト」として1通(複数Embed)にまとめて
    先に配信してからプールを空にする(6:00ちょうどの専用cronが遅延しても、
    次にday/morning帯で実行された時点で必ず配信される設計)。

火曜18:00 JST 日本勢ランキングダイジェスト(2026-09-06追加):
  BWF世界ランキングは日曜の大会終了を受け毎週火曜午後に公式更新される
  ため、火曜18:00 JSTを週の起点とし、変化を配信するまで実行のたびに確認する
  (2026-12-18変更。起動が朝1回になり「火曜18時台だけ」では動かないため。
  state["last_weekly_ranking_sent_week"]で配信は週1回だけに制御)。
  日本人選手のランキング(順位+氏名、上位WEEKLY_RANKING_TOP_N人)を前回
  配信時のスナップショットと比較し、変化が無ければ「大会が無かった週」
  とみなして配信をスキップする(細川さん指定のフォールバック仕様)。
  変化があれば、NBA公式のナショナルチームページ(所属)+バドナビの選手
  詳細ページ(年齢、配信対象選手のみオンデマンド取得)を付加した
  ダイジェストを配信する。

環境変数:
  DISCORD_WEBHOOK_OSHI (必須。2026-09-22、#推しチャンネルへ統合)
"""
import datetime
import json
import os
import re
import sys
import time
import unicodedata
import urllib.parse

import feedparser
import requests
from bs4 import BeautifulSoup

import badminton_tournament_master as tournament_master
import badminton_handoff as BH
import atomic_io

JST = datetime.timezone(datetime.timedelta(hours=9))
STATE_PATH = os.path.join(os.path.dirname(__file__), "..", "state", "badminton_alerts_seen.json")
# 既送信記録の保持日数。sposoku.comは過去の大会記事を再掲示するため、30日で
# 記録を消すと古い結果が「新着」として再送される(2026-11-24に発生)。
# 再掲示されうる期間を超えるよう365日保持する。
STATE_RETENTION_DAYS = 365
REQUEST_TIMEOUT = 15
BADSPI_RSS_URL = "https://www.badspi.jp/feed/"
BADSPI_ITEM_LIMIT = 40  # 2026-11-04: 1日1回の実行で1日分を取りこぼさないよう 20→40
COLOR_BADSPI = 0x2B6CB0
GOOGLE_NEWS_BADMINTON_QUERY = "バドミントン 日本代表"
GOOGLE_NEWS_BADMINTON_ITEM_LIMIT = 40  # 2026-11-04: 20→40(同上)
COLOR_GNEWS_BADMINTON = 0x718096

# 2026-09-06、初回実装の本番テストで実際に混入したノイズを見て、細川さんの
# 指定により追加した除外リスト(実データ: PR TIMESの企業提携告知、楽天の
# 独占販売告知、イーファイト発のゴシップ記事等が混入することを確認済み)。
# ドメインはGoogle News RSSのentry.source.href(配信元の実ドメイン)で判定し、
# キーワードはタイトル全体に対して判定する(ゴシップ記事はYahoo!ニュース
# 転載など配信元ドメインだけでは判別できないため、内容キーワードで弾く)。
#
# 2026-09-13追加: 文春オンライン等の週刊誌・実話系メディアが「バドミントン」
# キーワードにヒットして「ライバー転身」「投げ銭トラブル」等の芸能・ゴシップ
# 記事を「結果ダイジェスト」として連投する事象が発生したため、細川さんの
# 指定によりドメインブラックリストに週刊誌・ゴシップ系メディアを追加した。
# これらのドメインはタイトルに「バドミントン」を含んでいても is_gnews_noise
# の先頭チェック(ドメイン一致)で無条件に破棄する(キーワード一致は見ない)。
GNEWS_DOMAIN_BLACKLIST = [
    "prtimes.jp", "efight.jp",
    "bunshun.jp",        # 文春オンライン
    "dailyshincho.jp",   # デイリー新潮
    "jisin.jp",          # 女性自身
    "nikkan-gendai.com",  # 日刊ゲンダイDIGITAL
]
# ゴシップ記事がYahoo!ニュース等の転載経由で配信元ドメイン判定をすり抜ける
# ケース向けの内容キーワード除外(2026-09-13、細川さんの指定により追加)。
GNEWS_KEYWORD_BLACKLIST = [
    "パートナーシップ", "独占販売", "クラウドファンディング", "協賛",
    "グラビア", "水着", "美ボディ", "9頭身", "温泉", "【究極の2択】",
    "ライバー転身", "投げ銭", "整形", "告白", "熱愛", "不倫", "スキャンダル", "暴露",
]


def is_gnews_noise(title, source_domain):
    if source_domain and any(d in source_domain for d in GNEWS_DOMAIN_BLACKLIST):
        return True
    return any(kw in title for kw in GNEWS_KEYWORD_BLACKLIST)
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)

TAG_PAGE_URL = "https://www.sposoku.com/tag/badminton/"

# ============================================================
# 【消去厳禁】固定監視選手(推し選手・最優先フィルタ)
# ============================================================
# 2026-09-06、細川さんの指定により恒久固定リストとして独立定義した。
# ここに掲載した選手は、以下のTARGET_PLAYERS(sposoku.com向けマッチング
# リスト)の生成元になっており、TARGET_PLAYERS側を誰かが後から編集・整理
# しても、FAVORITE_PLAYERS自体さえ残っていれば自動的に追跡対象へ含まれる
# (name一覧を動的に合成する設計、下記TARGET_PLAYERS参照)。
# category は BWF種目略称: MS=男子シングルス, WS=女子シングルス,
# MD=男子ダブルス, WD=女子ダブルス, XD=混合ダブルス。
FAVORITE_PLAYERS = [
    {"name": "渡辺勇大", "name_en": "Yuta Watanabe", "category": ["XD", "MD"]},
    {"name": "松友美佐紀", "name_en": "Misaki Matsutomo", "category": ["XD", "WD"]},
    {"name": "奥原希望", "name_en": "Nozomi Okuhara", "category": ["WS"]},
]

# 指定注目選手(現役選手に確定。引退選手は含めない)。
# この文字列が記事側の選手名表記に含まれる場合にマッチとする。
# 先頭はFAVORITE_PLAYERSから自動合成(上記の「消去厳禁」を参照)。
TARGET_PLAYERS = [p["name"] for p in FAVORITE_PLAYERS] + [
    "田口真彩",
    "志田千陽",
    "東野有紗", "五十嵐有紗",  # 東野有紗(旧姓:五十嵐有紗)。ダブルスでは旧姓表記の場合があるため両方登録
    "中西貴映",  # 岩永/中西ペア
    "高橋明日香",  # ※高橋沙也加(引退)とは別人。フルネームで区別する
    "福島由紀",  # 松本/福島ペア等
    "松山奈未",
]

# 1番目の選手にも国名が付くケース(例: 日本人同士の対戦「熊谷・西(日本) 2-0 霜上・野村(日本)」)
# が実データで見つかったため、両方の選手名に(...)をオプションで許容する。
MATCH_LINE_RE = re.compile(
    r"^([〇×])(.+?)(?:\(([^)]+)\))?　(\d+)[－\-](\d+)　([〇×])(.+?)(?:\(([^)]+)\))?$"
)

# 種目見出し(記事内で単独行として出現する。実データで確認済み)
EVENT_HEADINGS = [
    "男子シングルス", "女子シングルス", "男子ダブルス", "女子ダブルス",
    "混合ダブルス", "混合ミックスダブルス",
]

# ラウンド見出し(「■」始まりの単独行。実データで確認済み)
ROUND_HEADING_RE = re.compile(r"^■(.+?)(?:\(.*\))?$")
# 「■最終成績」は個々の試合結果ではなくサマリー見出しなので、ラウンドとしては扱わない
NON_ROUND_HEADINGS = {"最終成績"}

# 大会日程表の行(例: "1月6日(火)｜1回戦 10:00～")からラウンド→日付を逆引きするための正規表現。
# ラウンド名自体に数字が含まれる(「1回戦」等)ため、数字除外はせず、｜の直後の
# 最初のトークン(次の空白まで)をそのままラウンド名として扱う。
SCHEDULE_LINE_RE = re.compile(r"(\d{1,2})月(\d{1,2})日\([月火水木金土日]\)[｜|]\s*([^\s　]+)")

COLOR_BADMINTON = 0x38A169


def load_seen_state():
    if os.path.exists(STATE_PATH):
        try:
            with open(STATE_PATH, encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return {}
    return {}


def save_seen_state(state):
    os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
    atomic_io.write_json_atomic(STATE_PATH, state, ensure_ascii=False, indent=2)


def _prune_dict(seen, cutoff):
    pruned = {}
    for key, iso_ts in seen.items():
        try:
            ts = datetime.datetime.fromisoformat(iso_ts)
        except ValueError:
            continue
        if ts >= cutoff:
            pruned[key] = iso_ts
    return pruned


def prune_old_entries(state, now):
    cutoff = now - datetime.timedelta(days=STATE_RETENTION_DAYS)
    state["seen_matches"] = _prune_dict(state.get("seen_matches", {}), cutoff)
    state["seen_badspi_urls"] = _prune_dict(state.get("seen_badspi_urls", {}), cutoff)
    state["seen_national_summaries"] = _prune_dict(state.get("seen_national_summaries", {}), cutoff)
    state["seen_gnews_urls"] = _prune_dict(state.get("seen_gnews_urls", {}), cutoff)
    state["seen_nba_result_ids"] = _prune_dict(state.get("seen_nba_result_ids", {}), cutoff)
    state["seen_finals_digest_ids"] = _prune_dict(state.get("seen_finals_digest_ids", {}), cutoff)
    return state


def is_target_player(name):
    # ダブルスは記事側が「姓・姓」の形式(例: 岩永・中西)で表記されるため、
    # 「・」で分割してペアの片方だけでも指定選手と一致すれば検出する。
    parts = re.split("[・･]", name) + [name]
    return any(
        target in part or part in target
        for part in parts
        for target in TARGET_PLAYERS
    )


def fetch_tournament_article_urls():
    try:
        resp = requests.get(TAG_PAGE_URL, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] バドミントンタグページの取得に失敗しました: {err}")
        return []

    soup = BeautifulSoup(resp.text, "html.parser")
    urls = set()
    for a in soup.select("article a[href]"):
        href = a.get("href", "")
        if href.startswith("https://www.sposoku.com/") and href.count("/") == 4:
            urls.add(href)
    return list(urls)


def build_round_to_date_map(lines):
    """記事冒頭の日程表(例: "1月6日(火)｜1回戦 10:00～")から、
    ラウンド名(例: "1回戦")→日付("1/6")の対応表を作る。
    同じラウンドが複数日にまたがる場合(例: 1回戦が2日間)は、最初に
    出現した日付(=そのラウンドの開始日)を採用する。
    見つからないラウンドは単に対応が無い(=推定表示できない)ものとして扱う。
    """
    mapping = {}
    for line in lines:
        m = SCHEDULE_LINE_RE.search(line)
        if m:
            month, day, round_label = m.groups()
            mapping.setdefault(round_label, f"{int(month)}/{int(day)}")
    return mapping


LEAGUE_EXCLUDE_KEYWORDS = ["S/Jリーグ", "SJリーグ", "実業団"]


def is_league_excluded(text):
    """S/Jリーグ(実業団リーグ)関連の記事・速報を除外するための判定
    (2026-09-06、細川さんの指定により追加)。"""
    return any(kw in text for kw in LEAGUE_EXCLUDE_KEYWORDS)


def fetch_article_content(url):
    """大会記事を1回だけ取得し、(tournament_title, lines) を返す。
    取得失敗、またはタイトルがS/Jリーグ(実業団)関連の場合は (None, None)。
    選手名マッチング抽出・全国大会結果サマリー抽出の両方がこの結果を
    共有することで、記事ごとのHTTPリクエストを1回に抑える。
    """
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] 大会記事の取得に失敗しました({url}): {err}")
        return None, None

    soup = BeautifulSoup(resp.text, "html.parser")
    title_tag = soup.find("h1") or soup.find("title")
    tournament_title = title_tag.get_text(strip=True) if title_tag else url

    if is_league_excluded(tournament_title):
        print(f"[INFO] S/Jリーグ(実業団)関連記事のため除外します: {tournament_title}")
        return None, None

    lines = soup.get_text("\n", strip=True).split("\n")
    return tournament_title, lines


def extract_target_player_matches(url, tournament_title, lines):
    round_date_map = build_round_to_date_map(lines)

    matches = []
    current_event = None
    current_round = None

    for line in lines:
        if line in EVENT_HEADINGS:
            current_event = line
            current_round = None  # 種目が変わったらラウンドをリセット
            continue

        round_m = ROUND_HEADING_RE.match(line)
        if round_m:
            round_label = round_m.group(1)
            if round_label not in NON_ROUND_HEADINGS:
                current_round = round_label
            else:
                current_round = None
            continue

        m = MATCH_LINE_RE.match(line)
        if not m:
            continue
        w_mark, w_name, w_country, w_set, l_set, l_mark, l_name, l_country = m.groups()
        if not (is_target_player(w_name) or is_target_player(l_name)):
            continue

        # 記事の表記ルール: 通常は1番目(w_name)に国名は付かず(日本選手側)、
        # 2番目(l_name)にだけ国名が付くが、日本人同士の対戦では両方に
        # 「(日本)」が付くケースも実データで確認したため、両方を個別に
        # キャプチャして、それぞれの選手名にそのまま紐づける
        # (以前は2番目の国名を常に敗者側に付けており、日本選手が負けた
        # 試合では対戦相手の国名が誤って日本選手の方に表示されるバグがあった)。
        is_w_winner = w_mark == "〇"
        matches.append({
            "tournament": tournament_title,
            "event": current_event,
            "round": current_round,
            "date_estimate": round_date_map.get(current_round) if current_round else None,
            "winner": w_name if is_w_winner else l_name,
            "winner_country": (w_country or "") if is_w_winner else (l_country or ""),
            "loser": l_name if is_w_winner else w_name,
            "loser_country": (l_country or "") if is_w_winner else (w_country or ""),
            "score": f"{max(w_set, l_set)}-{min(w_set, l_set)}",
            "url": url,
            "raw_line": line,
        })
    return matches


# ============================================================
# 全国規模大会(インターハイ・全中・選抜・国スポ等)の種目別結果サマリー
# ============================================================
# sposoku.comの大会記事は、種目見出し「■(種目名)」の直後に「優勝：」
# 「準優勝：」「第三位：」(団体戦は「第四位：」も)が続く結果サマリー
# ブロックを持つ(記事冒頭に全種目分まとめて出る場合と、各種目のブラケット
# 末尾に「■最終成績」という見出しで個別に出る場合の両方を実データで確認済み)。
# TARGET_PLAYERS(代表選手個人名)によるマッチングでは、学生選手が指定
# リストに含まれないため一切拾えなかった。この関数は選手名を問わず、
# 「優勝/準優勝/第三位」という結果サマリー行のブロックだけを抽出することで、
# 全試合(1回戦から数えると大会あたり数十〜150件超)ではなく、種目ごと数行の
# サマリーのみを配信対象にする(2026-09-06追加)。
#
# 【既知の罠・実データで確認済み】各記事には今年度の結果に続けて「歴代優勝者
# アーカイブ」が同じ「■(見出し)+優勝/準優勝/第三位」形式で掲載されている。
# 区切り方が記事によって2パターンあることを確認した:
#   (a) 明示的な区切り行「過去大会結果」がある(例: interhigh-badminton)。
#       この行以降は無条件で走査を打ち切る。
#   (b) 見出しラベル自体が西暦4桁+「年」になっている(例: zenchu-badmintonの
#       「■2026年」「■2025年」...)。この場合は今年(now.year)以外の年度を
#       除外する。
# これらを無視すると、初回実行時などに何年分もの過去優勝者情報が「新着」
# として大量配信されてしまう。
ARCHIVE_SECTION_MARKER = "過去大会結果"
# 「2026年」「2025年結果」「2020年度結果」等、表記ゆれを許容するため
# 先頭一致(西暦4桁+「年」)のみで判定する(末尾は問わない)。
YEAR_ONLY_LABEL_RE = re.compile(r"^(\d{4})年")
FINAL_RESULT_HEADING_RE = re.compile(r"^■(.+)$")
FINAL_RESULT_LINE_RE = re.compile(r"^(優勝|準優勝|第三位|第四位)：(.+)$")


def extract_national_summary_results(lines, now):
    results = []
    i = 0
    while i < len(lines):
        if lines[i] == ARCHIVE_SECTION_MARKER:
            break  # (a) これ以降は歴代優勝者アーカイブなので走査を打ち切る

        heading_m = FINAL_RESULT_HEADING_RE.match(lines[i])
        if heading_m and i + 1 < len(lines) and FINAL_RESULT_LINE_RE.match(lines[i + 1]):
            label = heading_m.group(1)

            year_m = YEAR_ONLY_LABEL_RE.match(label)
            if year_m and int(year_m.group(1)) != now.year:
                # (b) 見出し自体が過去年度のアーカイブブロックなのでスキップ
                # (ただし本文行は消費して次のブロック探索へ進める)
                j = i + 1
                while j < len(lines) and FINAL_RESULT_LINE_RE.match(lines[j]):
                    j += 1
                i = j
                continue

            summary_lines = []
            j = i + 1
            while j < len(lines) and FINAL_RESULT_LINE_RE.match(lines[j]):
                summary_lines.append(lines[j])
                j += 1
            results.append({"label": label, "summary_lines": summary_lines})
            i = j
            continue
        i += 1
    return results


STALE_MATCH_DAYS = 7  # 試合日がこの日数より前の結果は配信しない(2026-11-24細川さん指定)


def is_stale_match_date(date_estimate, now):
    """「M/D」形式の推定試合日(年なし)が、現在から STALE_MATCH_DAYS 日より前
    なら True。年は「今日以前で最も新しい該当日」を採用する(結果記事は過去の
    試合を扱うため。例: 11/24時点の「1/6」は2026年1月6日と解釈)。
    日付が無い・解釈できない場合は判定できないので False を返す。"""
    if not date_estimate:
        return False
    try:
        month, day = (int(x) for x in date_estimate.split("/"))
    except ValueError:
        return False
    today = now.date()
    past_dates = []
    for year in (today.year - 1, today.year):
        try:
            d = datetime.date(year, month, day)
        except ValueError:
            continue
        if d <= today:
            past_dates.append(d)
    if not past_dates:
        return False
    match_date = max(past_dates)
    return (today - match_date).days > STALE_MATCH_DAYS


def entry_published_iso(entry):
    """RSSエントリの公開日時をJSTのISO文字列にする(取得できなければ None)。"""
    st = entry.get("published_parsed")
    if not st:
        return None
    utc = datetime.datetime(*st[:6], tzinfo=datetime.timezone.utc)
    return utc.astimezone(JST).isoformat()


def is_stale_article(published_iso, now):
    """記事の公開日(JST)が現在から STALE_MATCH_DAYS 日より前なら True。
    公開日が無い・解釈できない記事は判定できないので False を返す。
    ※記事の公開日は試合日の代用(試合当日〜翌日に出ることが多い)。"""
    if not published_iso:
        return False
    try:
        published = datetime.datetime.fromisoformat(published_iso)
    except ValueError:
        return False
    return (now.date() - published.astimezone(JST).date()).days > STALE_MATCH_DAYS


def build_badminton_embeds(matches, now):
    embeds = []
    for m in matches:
        if is_stale_match_date(m["date_estimate"], now):
            print(f"[SKIP] 試合日が{STALE_MATCH_DAYS}日以上前の結果のため配信しない: {m['date_estimate']} {m['winner']} vs {m['loser']}")
            continue
        winner_display = m["winner"] + (f"({m['winner_country']})" if m["winner_country"] else "")
        loser_display = m["loser"] + (f"({m['loser_country']})" if m["loser_country"] else "")

        tournament_short = extract_tournament_short_name(m["tournament"])

        title_parts = [f"🏸 【{tournament_short}】"]
        if m["event"]:
            title_parts.append(m["event"])
        if m["round"]:
            title_parts.append(m["round"])
        title = " ".join(title_parts)
        if m["date_estimate"]:
            title += f"（{m['date_estimate']}・推定）"
        else:
            # 大会日程表からラウンド名が逆引きできなかった場合(見出し表記の
            # ゆらぎ等)のフォールバック。試合日そのものではなく、この結果を
            # 検知・取得した日時であることが分かるように明記する。
            title += f"（取得: {now.strftime('%m/%d %H:%M')}）"

        embeds.append({
            "title": title[:256],  # Discord Embedのtitle上限
            "description": f"**{winner_display}** {m['score']} {loser_display}" +
                            f"\n[詳細を見る](<{m['url']}>)",
            "color": COLOR_BADMINTON,
        })
    return embeds


def extract_tournament_short_name(tournament_title):
    """記事タイトル(例: "【高校総体インターハイバドミントン2026】速報、結果、
    組み合わせ、日程、ライブ配信")から【】内の大会名部分だけを取り出す
    (無ければ記事タイトル全体を使う)。"""
    m = re.match(r"【(.+?)】", tournament_title)
    return m.group(1) if m else tournament_title


def build_national_summary_embeds(summaries, now):
    """全国規模大会(インターハイ・全中・選抜・国スポ等)の種目別結果サマリー
    をEmbed化する。"""
    embeds = []
    for s in summaries:
        tournament_short = extract_tournament_short_name(s["tournament"])
        label = s["label"] if s["label"] != "最終成績" else "最終成績"
        title = f"🏸 【{tournament_short}】{label}"
        embeds.append({
            "title": title[:256],
            "description": "\n".join(s["summary_lines"]) + f"\n[詳細を見る](<{s['url']}>)",
            "color": COLOR_BADMINTON,
            "footer": {"text": f"取得: {now.strftime('%m/%d %H:%M')}"},
        })
    return embeds


# ============================================================
# バド×スピ(badspi.jp)新着記事速報
# ============================================================

def fetch_badspi_articles(limit=BADSPI_ITEM_LIMIT):
    """バド×スピの新着記事フィードを取得する。取得失敗時は空リストを返し、
    sposoku.com側の処理には影響させない。"""
    try:
        resp = requests.get(
            BADSPI_RSS_URL,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "application/rss+xml, application/xml, text/xml, */*;q=0.8",
                "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
            },
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] バド×スピRSSの取得に失敗しました: {err}")
        return []

    feed = feedparser.parse(resp.content)
    # 2026-11-04: 件数を記録し、上限で切り捨てた場合は取りこぼしの可能性を警告する
    print(f"[INFO] バド×スピRSS: {len(feed.entries)}件(取得上限{limit}件)")
    if len(feed.entries) > limit:
        print(f"[WARN] 取りこぼしの可能性: バド×スピRSSは{len(feed.entries)}件中{limit}件のみ取得しました")
    items = []
    for entry in feed.entries[:limit]:
        if not entry.get("link") or not entry.get("title"):
            continue
        title = entry.get("title", "")
        summary = entry.get("summary", "")
        # タイトル・本文(RSSのsummary)のどちらかにS/Jリーグ(実業団)関連の
        # キーワードが含まれる記事は除外する(2026-09-06、細川さんの指定)。
        if is_league_excluded(title) or is_league_excluded(summary):
            print(f"[INFO] S/Jリーグ(実業団)関連記事のため除外します: {title}")
            continue
        items.append({"title": title, "url": entry.get("link", ""),
                      "published": entry_published_iso(entry)})
    return items


# ============================================================
# 記事本文から「試合結果・成績」を抽出して通知本文に展開する(2026-09-22追加)
# ============================================================
# 課題: バド×スピ / Google Newsの新着通知が「タイトル+記事を読む」だけで、誰がどんな
# 試合をして勝ったのかがDiscord上で分からなかった。
# 方針: 記事本文(Google Newsは配信元URLへ解決して取得)をGeminiで構造化し、
#   ・団体戦の対戦カード(第1単・第2複…)、ゲームカウント、各ゲームの得点
#   ・試合のポイント/次戦の相手の要約(2〜3行)
#  を通知本文に埋め込む。
# ハルシネーション対策: Geminiが返したスコア・選手名・国名・次戦相手が「取得した本文に実在する
#  文字列か」を機械的に照合し、照合できない項目は載せない(対戦ごと捨てる)。本文に
#  スコアが無い記事は、団体戦に限り検索で補完ページを探し、同様に照合できた場合のみ採用する。
#  それでも無ければ「スコア詳細は記事に記載なし」と明記する(推測で埋めない)。
GEMINI_MODEL_NAME = "gemini-3.6-flash"
ARTICLE_TEXT_LIMIT = 15000
_ENRICH_CACHE = {}
_TIE_SUPPLEMENT_CACHE = {}  # 対戦ID -> (rubbers, 出典URL) | None(補完ページ無し)
_GEMINI_CLIENT = None
# 2026-09-22追加: 団体戦の補完検索しきい値を緩めた際、1回の実行内で
# 補完検索(Google検索グラウンディング1〜2回+候補URL最大6件の再取得+
# 再Gemini抽出)が対戦の数だけ無制限に走ると1回の実行が非常に長くなる
# (ワークフローのtimeout-minutes: 25に迫った実行を実機で確認したため
# 導入)。1回の実行あたりの補完検索"試行"回数(対戦単位、キャッシュ済みの
# 再利用は含まない)に上限を設け、それを超えたら残りは次回実行に回す
# (歯抜けが1回の実行で全部埋まらなくても、次回以降の巡回で解消される
# ため実害は小さい)。
SUPPLEMENT_SEARCH_BUDGET_PER_RUN = 8
_supplement_search_used = 0

DETAIL_PROMPT = """あなたはバドミントン記事の事実抽出器です。以下は実際に取得した記事本文です。
試合結果の情報だけをJSONオブジェクトで返してください。

厳守ルール:
- 本文に明記されていない値は絶対に推測せず null / 空配列にする。選手名・国名・スコアは本文の表記のまま。
- rubbers は「本文に対戦カード・スコアが明記された試合」だけ。団体戦なら第1シングルス・第1ダブルス等のラベルを付ける。
- 個人戦は、記事の主役の選手の試合を rubbers に入れ、label は「準々決勝」等のラウンド名にする。
- side_a は日本(記事の主役)側、side_b は相手側。ダブルスは「A/B」表記。
- games は各ゲームの得点を "21-10" の形式で(日本側の得点を先に)。
- summary は試合のポイント・次戦の相手・注目点を2〜3行(各60字以内)。本文の内容のみ。rubbers の内容の繰り返し(誰が2-0で勝った等)は書かない。
  記事が選手コメント・インタビュー中心の場合は、一般論ではなく「選手名「発言の要約」」の形で
  誰の発言かが分かるように書く(例:「奥原「最後のアジア大会、出だしから集中できた」」)。
キー: is_match_report(bool), headline(例「男子団体 準々決勝：日本 3 - 0 カザフスタン」。本文から組める場合のみ),
 team_a, team_b, tie_score("3-0"等), rubbers[{label, side_a, side_b, game_count("2-0"), games[]}],
 next_opponent, summary[]
記事タイトル: {title}
--- 本文 ---
{text}
"""


def _gemini():
    global _GEMINI_CLIENT
    if _GEMINI_CLIENT is None:
        key = os.environ.get("GEMINI_API_KEY", "").strip()
        if not key:
            return None
        from google import genai
        _GEMINI_CLIENT = genai.Client(api_key=key)
    return _GEMINI_CLIENT


def _norm_text(t):
    """照合用の正規化: NFKC・各種ハイフン統一・空白除去。"""
    t = unicodedata.normalize("NFKC", t or "")
    t = re.sub(r"[－―–−ー‐]", "-", t)
    return re.sub(r"\s+", "", t)


def resolve_gnews_url(link):
    """Google Newsのリダイレクト用URLから配信元の実URLを取り出す。失敗時はNone。"""
    if "news.google.com" not in link:
        return link
    try:
        r = requests.get(link, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        node = BeautifulSoup(r.text, "html.parser").find(attrs={"data-n-a-sg": True})
        if node is None:
            return None
        gid = link.split("/articles/")[1].split("?")[0]
        inner = json.dumps(["garturlreq", [["X", "X", ["X", "X"], None, None, 1, 1, "US:en", None, 1, None, None, None, None,
                                            None, 0, 1], "X", "X", 1, [1, 1, 1], 1, 1, None, 0, 0, None, 0],
                            gid, int(node["data-n-a-ts"]), node["data-n-a-sg"]])
        body = "f.req=" + urllib.parse.quote(json.dumps([[["Fbv4je", inner, None, "generic"]]]))
        rr = requests.post("https://news.google.com/_/DotsSplashUi/data/batchexecute", data=body, timeout=REQUEST_TIMEOUT,
                           headers={"Content-Type": "application/x-www-form-urlencoded;charset=UTF-8", "User-Agent": USER_AGENT})
        m = re.search(r'\\"garturlres\\",\\"(https?://[^"\\]+)', rr.text)
        return m.group(1) if m else None
    except Exception:  # noqa: BLE001
        return None


def fetch_article_text(url):
    """(実URL, 本文テキスト)。取得不可・PDF等は (None, '')。"""
    real = resolve_gnews_url(url)
    if not real:
        return None, ""
    try:
        r = requests.get(real, headers={"User-Agent": USER_AGENT, "Accept-Language": "ja"}, timeout=REQUEST_TIMEOUT)
        if r.status_code >= 400 or "html" not in r.headers.get("Content-Type", "").lower():
            return None, ""
        r.encoding = r.apparent_encoding or r.encoding
        soup = BeautifulSoup(r.text, "html.parser")
        for t in soup(["script", "style", "noscript", "nav", "header", "footer", "aside", "form"]):
            t.decompose()
        root = soup.find("article") or soup.find("main") or soup.body or soup
        text = re.sub(r"\n\s*\n+", "\n", root.get_text("\n", strip=True))
        return r.url, text[:ARTICLE_TEXT_LIMIT]
    except Exception:  # noqa: BLE001
        return None, ""


def _extract_details(title, text):
    client = _gemini()
    if client is None or len(text) < 80:
        return None
    from google.genai import types
    try:
        resp = client.models.generate_content(
            model=GEMINI_MODEL_NAME, contents=DETAIL_PROMPT.replace("{title}", title).replace("{text}", text),
            config=types.GenerateContentConfig(response_mime_type="application/json"))
        d = json.loads(resp.text)
        return d if isinstance(d, dict) else None
    except Exception:  # noqa: BLE001
        return None


def _names_in_text(name, text_n):
    """『A/B』『A・B』形式の選手名/チーム名の各要素が本文に実在するか。"""
    toks = [t for t in re.split(r"[/／・&＆,、]", _norm_text(name or "")) if t]
    return bool(toks) and all(len(t) >= 2 and t in text_n for t in toks)


def verify_details(d, text):
    """Gemini出力を本文と照合し、実在が確認できた項目だけを残す。"""
    tn = _norm_text(text)
    out = {"headline": None, "tie_score": None, "rubbers": [], "summary": [], "next_opponent": None,
           "is_match_report": bool(d.get("is_match_report")), "team_a": None, "team_b": None}
    ts = _norm_text(str(d.get("tie_score") or ""))
    if re.fullmatch(r"\d-\d", ts) and ts in tn:
        out["tie_score"] = ts
    for k in ("team_a", "team_b"):
        v = d.get(k)
        if v and _norm_text(v) in tn:
            out[k] = v
    if out["tie_score"] and out["team_a"] and out["team_b"] and d.get("headline"):
        out["headline"] = str(d["headline"])[:120]
    for r in d.get("rubbers") or []:
        if not isinstance(r, dict) or not _names_in_text(r.get("side_a"), tn) or not _names_in_text(r.get("side_b"), tn):
            continue
        games = [_norm_text(g) for g in (r.get("games") or []) if re.fullmatch(r"\d{1,2}-\d{1,2}", _norm_text(str(g)))]
        games = [g for g in games if g in tn]
        gc = _norm_text(str(r.get("game_count") or ""))
        gc = gc if (re.fullmatch(r"\d-\d", gc) and gc in tn) else None
        if not games and not gc:
            continue  # スコアが本文で確認できない対戦は載せない
        out["rubbers"].append({"label": str(r.get("label") or "")[:20], "side_a": r["side_a"], "side_b": r["side_b"],
                               "game_count": gc, "games": games})
    no = d.get("next_opponent")
    if no and _norm_text(no) in tn:
        out["next_opponent"] = no
    out["summary"] = [str(x)[:90] for x in (d.get("summary") or []) if str(x).strip()][:3]
    return out


def _search_score_pages(team_a, team_b, headline_or_title, exclude_url):
    """団体戦のスコア補完用に、検索グラウンディングで候補ページURL(最大6件)を集める。"""
    client = _gemini()
    if client is None:
        return []
    from google.genai import types
    queries = [f"{team_a} {team_b} バドミントン 団体戦 各試合 第1シングルス スコア 結果 {datetime.datetime.now().year}",
               f"{headline_or_title} 対戦結果 選手 スコア 詳細"]
    urls = []
    for q in queries:
        try:
            resp = client.models.generate_content(
                model=GEMINI_MODEL_NAME, contents=f"次の試合の各対戦の選手名とゲームスコアが載っているページを検索: {q}",
                config=types.GenerateContentConfig(tools=[types.Tool(google_search=types.GoogleSearch())]))
        except Exception:  # noqa: BLE001
            continue
        for cand in resp.candidates or []:
            gm = getattr(cand, "grounding_metadata", None)
            for ch in (getattr(gm, "grounding_chunks", None) or []):
                u = getattr(getattr(ch, "web", None), "uri", None)
                if u and u not in urls and u != exclude_url:
                    urls.append(u)
    return urls[:6]


def _rubber_key(r):
    return r["label"] or _norm_text(f"{r['side_a']}|{r['side_b']}")


def _rubber_completeness(r):
    """対戦データの情報量(ゲームごとの得点が何件わかっているか)。
    同じ対戦の複数バージョンからより詳しい方を選ぶための比較に使う。"""
    return len(r.get("games") or [])


def _merge_rubbers(base, extra):
    """baseと extra を対戦(label、無ければ選手名の組)単位で統合し、同じ
    対戦が両方にあれば情報量(_rubber_completeness)がより多い版を採用する
    (2026-09-22追加。当初は「baseに無いものだけ追加」だったため、同じ対戦の
    "スコア無し"版が先に来ると、後から来た"ゲーム得点まで揃った"版があっても
    差し替わらず、団体戦の一部試合だけ得点内訳が欠けたままになるバグが
    あった。1記事だけでなく、同じ対戦を扱う複数記事(選手コメント記事等)を
    束ねる用途にも使う)。"""
    merged = {}
    order = []
    for r in list(base) + list(extra):
        k = _rubber_key(r)
        if k not in merged:
            merged[k] = r
            order.append(k)
        elif _rubber_completeness(r) > _rubber_completeness(merged[k]):
            merged[k] = r
    return [merged[k] for k in order]


def _rubbers_score(rubbers):
    """rubbers全体の情報量を(得点判明ゲーム数の合計, 対戦数)で比較する。
    件数だけでなく「既存の対戦の得点内訳が増えた」ケースも改善とみなすため
    (2026-09-22追加、旧実装は件数増加でしか改善を検知できなかった)。"""
    return (sum(_rubber_completeness(r) for r in rubbers), len(rubbers))


TEAM_TIE_MAX_RUBBERS = 5  # トマス杯/ユーバー杯/スジルマン杯・アジア大会団体戦の最大対戦数

# 団体戦の正式な試合順(細川さんの指定: 第1単→第1複→第2単→第2複→第3単…)。
# Geminiの抽出順は記事内での登場順のままバラバラなため、表示直前に必ず
# この順に並べ替える(2026-09-22追加)。
RUBBER_LABEL_RE = re.compile(r"第(\d+)(単|複)")


def _rubber_sort_key(indexed_rubber):
    idx, r = indexed_rubber
    m = RUBBER_LABEL_RE.match(r.get("label") or "")
    if m:
        return (0, int(m.group(1)), 0 if m.group(2) == "単" else 1, idx)
    return (1, 0, 0, idx)  # 「第◯単/複」形式に一致しないラベルは末尾へ(元の順序は保つ)


def sort_rubbers(rubbers):
    """団体戦の対戦順を第1単→第1複→第2単→第2複→第3単…の正式順に並べ替える。"""
    return [r for _, r in sorted(enumerate(rubbers), key=_rubber_sort_key)]


def enrich_article(a):
    """記事 {title,url} に試合詳細(details)を付与して返す。失敗時は details=None(従来のリンクのみ表示に退避)。"""
    key = a["url"]
    if key in _ENRICH_CACHE:
        return _ENRICH_CACHE[key]
    res = dict(a, details=None, real_url=None, excerpt="")
    try:
        real, text = fetch_article_text(a["url"])
        if real:
            res["real_url"] = real
            good = [ln for ln in text.split("\n") if len(ln) >= 30]
            res["excerpt"] = " ".join(good[:2])[:150]
            raw = _extract_details(a["title"], text)
            if raw:
                det = verify_details(raw, text)
                # 団体戦で本文の対戦別スコアが揃っていない → 検索で補完ページを探し、
                # 同じ照合を通った対戦だけをbaseに追加する(2026-09-22、しきい値を
                # 「2件未満」から「団体戦最大想定件数(5)未満」に緩和。旧しきい値だと
                # 記事側が2〜3試合しか書いていない団体戦で第2マッチ等が歯抜けの
                # まま確定してしまい、それ以上の補完検索が一切走らないバグだった)。
                if det["tie_score"] and det["team_a"] and det["team_b"] and len(det["rubbers"]) < TEAM_TIE_MAX_RUBBERS:
                    global _supplement_search_used
                    orig_n = _norm_text(text)
                    tie_id = _norm_text(f"{det['team_a']}|{det['team_b']}|{det['tie_score']}")
                    if tie_id in _TIE_SUPPLEMENT_CACHE:  # 同じ対戦の関連記事では再検索しない(キャッシュ再利用は予算を消費しない)
                        cached = _TIE_SUPPLEMENT_CACHE[tie_id]
                        if cached:
                            det["rubbers"], det["score_source"] = cached
                        candidates = []
                    elif _supplement_search_used >= SUPPLEMENT_SEARCH_BUDGET_PER_RUN:
                        print(f"[INFO] 補完検索の予算({SUPPLEMENT_SEARCH_BUDGET_PER_RUN}件/回)を使い切ったため今回はスキップします(次回実行で再試行): {det['team_a']} vs {det['team_b']}")
                        candidates = []
                    else:
                        _supplement_search_used += 1
                        candidates = _search_score_pages(det["team_a"], det["team_b"], det["headline"] or a["title"], real)
                        _TIE_SUPPLEMENT_CACHE[tie_id] = None
                    for u in candidates:
                        if len(det["rubbers"]) >= TEAM_TIE_MAX_RUBBERS:
                            break  # 既に想定最大件数まで揃ったので以降の候補は見なくてよい
                        r2, t2 = fetch_article_text(u)
                        if not r2:
                            continue
                        t2n = _norm_text(t2)
                        # 同じ大会・同じ対戦のページだけを採用する(過去大会の同名対戦を掴まないための3重チェック)
                        #  ① URLに別の年(2010〜2025)が含まれない ② 今年の表記がページ内にある
                        #  ③ 両チーム名がページ内にある
                        year = str(datetime.datetime.now(JST).year) if "JST" in globals() else str(datetime.datetime.now().year)
                        if re.search(r"20(1\d|2[0-4])", r2) and year not in r2:
                            continue
                        if year not in t2n or _norm_text(det["team_a"]) not in t2n or _norm_text(det["team_b"]) not in t2n:
                            continue
                        raw2 = _extract_details(a["title"], t2)
                        d2 = verify_details(raw2, t2) if raw2 else None
                        if not d2 or not d2["rubbers"] or d2["tie_score"] not in (None, det["tie_score"]):
                            continue
                        # ④ 補完ページの出場選手が、元記事に登場する選手と一致すること
                        if not any(_names_in_text(r["side_a"], orig_n) or _names_in_text(r["side_b"], orig_n) for r in d2["rubbers"]):
                            continue
                        merged = _merge_rubbers(det["rubbers"], d2["rubbers"])
                        if _rubbers_score(merged) > _rubbers_score(det["rubbers"]):
                            det["rubbers"], det["score_source"] = merged, u
                            _TIE_SUPPLEMENT_CACHE[tie_id] = (merged, u)
                res["details"] = det
    except Exception as err:  # noqa: BLE001
        print(f"[WARN] 試合詳細の抽出に失敗(リンクのみで通知します): {a['title'][:30]}: {err}")
    _ENRICH_CACHE[key] = res
    return res


def _format_tie_body(headline, rubbers, summaries, wr_rankings):
    """headline・rubbers(正式順に並べ替え+WR付与済み)・注目コメントを
    本文の行リストに整形する(render_article_descriptionと_build_tie_embedが
    共有、2026-09-22追加)。"""
    lines = []
    if headline:
        lines.append(f"**{headline}**")
    sorted_rubbers = sort_rubbers(rubbers)
    for r in sorted_rubbers:
        gc = f" {r['game_count'].replace('-', ' - ')}" if r["game_count"] else ""
        games = f"（{', '.join(r['games'])}）" if r["games"] else ""
        side_a = annotate_side_with_wr(r["side_a"], wr_rankings)
        side_b = annotate_side_with_wr(r["side_b"], wr_rankings)
        lines.append(f"・{r['label'] + '：' if r['label'] else ''}{side_a}{gc} {side_b}{games}")
    if summaries:
        if sorted_rubbers:
            lines.append("━" * 24)
        lines.append("📝 **主要コメント・要点**")
        lines.extend(f"・{s}" for s in summaries[:6])
    return lines


def render_article_description(a, wr_rankings=None):
    """通知本文(description)を組み立てる(個人戦・単独記事向け。団体戦で
    複数記事にまたがる場合はbuild_article_embeds内の_build_tie_embedが
    まとめて処理する、2026-09-22変更)。詳細が取れない記事は本文冒頭の抜粋+リンク。"""
    wr = wr_rankings or {}
    e = enrich_article(a)
    url = e.get("real_url") or a["url"]
    det = e.get("details")
    lines = []
    if det and (det["headline"] or det["rubbers"]):
        lines.extend(_format_tie_body(det["headline"], det["rubbers"], det["summary"], wr))
        if det["next_opponent"] and not any(det["next_opponent"] in x for x in det["summary"]):
            lines.append(f"※次戦の相手: {det['next_opponent']}")
        if det["is_match_report"] and not det["rubbers"] and not det["headline"]:
            lines.append("（対戦別のスコア詳細は記事本文に記載がありませんでした）")
    if not lines and e.get("excerpt"):
        lines.append(f"本文冒頭: {e['excerpt']}…")
    lines.append(f"[記事全文を読む](<{url}>)")
    return "\n".join(lines)[:4000]


def _tie_group_key(det):
    """記事の抽出結果detから、同一対戦カードを束ねるためのキーを作る。
    見つからなければNone(=単独記事として個別にEmbed化する)。"""
    if not det:
        return None
    if det.get("headline"):
        return _norm_text(det["headline"])
    if det.get("tie_score") and det.get("team_a") and det.get("team_b"):
        return _norm_text(f"{det['team_a']}|{det['team_b']}|{det['tie_score']}")
    return None


def _build_tie_embed(items, wr_rankings, color):
    """同一対戦カード(tie_key)の記事1件以上から、rubbers・注目コメントを
    合成して1つのEmbedにまとめる(2026-09-22追加)。同じ対戦の「選手コメント」
    記事が複数配信されても、通知は対戦カードにつき1通にする。"""
    merged_rubbers = []
    headline = None
    next_opponent = None
    summaries = []
    seen_summary = set()
    primary_url = None
    fallback_title = items[0][0]["title"]
    for a, e in items:
        det = e.get("details") or {}
        headline = headline or det.get("headline")
        merged_rubbers = _merge_rubbers(merged_rubbers, det.get("rubbers") or [])
        next_opponent = next_opponent or det.get("next_opponent")
        for s in det.get("summary") or []:
            if s not in seen_summary:
                seen_summary.add(s)
                summaries.append(s)
        if primary_url is None:
            primary_url = e.get("real_url") or a["url"]

    lines = _format_tie_body(headline, merged_rubbers, summaries, wr_rankings)
    if not merged_rubbers and not headline:
        lines.append("（対戦別のスコア詳細は記事本文に記載がありませんでした）")
    if next_opponent and not any(next_opponent in s for s in summaries):
        lines.append(f"※次戦の相手: {next_opponent}")
    lines.append(f"[記事全文を読む](<{primary_url}>)")
    return {
        "title": f"🏸 {headline or fallback_title}"[:256],
        "description": "\n".join(lines)[:4000],
        "color": color,
    }


# 大会マスター(2026-10-08)。main()が設定する。未設定(テスト・単体実行)なら記事Embedは従来のまま。
_TOURNAMENT_META = None


def set_tournament_meta(service):
    global _TOURNAMENT_META
    _TOURNAMENT_META = service


def decorate_embed_with_tournament_meta(embed, article_titles):
    """記事Embedの先頭に、BWF公式から補完した大会メタ情報(大会格・レベル・ポイント・日本選手)を付ける。
    大会を特定できない記事には何も付けない。
    大会メタ情報が『確認中』だけになる記事は None を返し、配信しない(2026-11-06追加。
    中身の無い告知記事を通知しないため)。補完に失敗しても記事の配信は止めない。"""
    svc = _TOURNAMENT_META
    if svc is None:
        return embed
    try:
        info = {"kind": "none"}
        for t in article_titles:
            info = svc.resolve(t)
            if info["kind"] != "none":
                break
        if tournament_master.is_placeholder_only(info, svc):
            print(f"[INFO] 大会情報が『確認中』のみの記事のため配信を見送ります: {article_titles[0][:50]}")
            return None
        title_ja, meta = tournament_master.render_meta(info, svc)
    except Exception as err:  # noqa: BLE001
        print(f"[WARN] 大会メタ情報の補完に失敗しました(記事は従来の表示で配信します): {err}")
        return embed
    if not meta:
        return embed
    body = embed["description"]
    if title_ja:
        original = embed["title"][2:].strip() if embed["title"].startswith("🏸") else embed["title"]
        head = f"{meta}{tournament_master.SEP}\n**{original}**\n"
        embed = {**embed, "title": f"🏸 {title_ja}"[:256]}
    else:
        head = meta
    embed = {**embed, "description": (head + body)[:4000]}
    return embed


def build_article_embeds(articles, wr_rankings, color):
    """記事群からEmbedを組み立てる(badspi/Google News共通)。同一対戦カード
    (tie_key)を検知した記事が複数あれば1通に統合し(2026-09-22追加。修正前は
    「選手コメント-1」「-2」…と同じ対戦の関連記事が来るたびに、ほぼ空の
    「(この対戦のスコアは前の通知に掲載済み)」Embedを連投していた)、
    tie判定できない記事(個人戦の速報等)は従来どおり1記事1Embedのまま出す。"""
    wr = wr_rankings or {}
    now = datetime.datetime.now(JST)
    fresh = []
    for a in articles:
        if is_stale_article(a.get("published"), now):
            print(f"[SKIP] 記事公開から{STALE_MATCH_DAYS}日以上経過のため配信しない: {a['title']}")
            continue
        fresh.append(a)
    articles = fresh
    enriched = [(a, enrich_article(a)) for a in articles]

    embeds = []
    emitted_ties = set()
    for a, e in enriched:
        tie_key = _tie_group_key(e.get("details"))
        if tie_key is None:
            decorated = decorate_embed_with_tournament_meta({
                "title": f"🏸 {a['title']}"[:256],
                "description": render_article_description(a, wr),
                "color": color,
            }, [a["title"]])
            if decorated is not None:  # None = 『確認中』のみで中身が無い記事は配信しない
                embeds.append(decorated)
        elif tie_key not in emitted_ties:
            emitted_ties.add(tie_key)
            group_items = [(a2, e2) for a2, e2 in enriched if _tie_group_key(e2.get("details")) == tie_key]
            embeds.append(_build_tie_embed(group_items, wr, color))
    return embeds


def build_badspi_embeds(articles, wr_rankings=None):
    """記事単位でタイトル+リンクをそのままEmbed化する(選手名マッチングは
    行わず、バド×スピが日本代表・国内大会関連の記事を書いた時点でそのまま
    通知する新着速報)。同一対戦カードの複数記事は1通にまとめる
    (build_article_embeds参照)。"""
    return build_article_embeds(articles, wr_rankings, COLOR_BADSPI)


# ============================================================
# Google News「バドミントン 日本代表」検索RSS
# ============================================================

def fetch_google_news_badminton(limit=GOOGLE_NEWS_BADMINTON_ITEM_LIMIT, retries=2):
    """Google Newsの「バドミントン 日本代表」検索RSSを取得する。短時間の
    連続リクエストでレート制限(503)されることが他スクリプトで確認済みの
    ため、同じ対策(間隔+リトライ)を踏襲する。"""
    q = urllib.parse.quote(GOOGLE_NEWS_BADMINTON_QUERY)
    url = f"https://news.google.com/rss/search?q={q}&hl=ja&gl=JP&ceid=JP:ja"
    time.sleep(2.0)

    resp = None
    for attempt in range(retries):
        try:
            resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            break
        except Exception as err:  # noqa: BLE001
            print(f"[WARN] Google News RSS取得に失敗(試行{attempt + 1}/{retries}): {err}")
            resp = None
            time.sleep(5.0)

    if resp is None:
        print("[ERROR] Google News RSS取得に失敗しました(バドミントン 日本代表)")
        return []

    feed = feedparser.parse(resp.content)
    print(f"[INFO] Google News(バドミントン): {len(feed.entries)}件(取得上限{limit}件)")
    if len(feed.entries) > limit:
        print(f"[WARN] 取りこぼしの可能性: Google Newsは{len(feed.entries)}件中{limit}件のみ取得しました")
    items = []
    seen_titles_in_batch = set()
    for entry in feed.entries[:limit]:
        title = entry.get("title", "")
        url_ = entry.get("link", "")
        if not title or not url_:
            continue

        source = entry.get("source") or {}
        source_domain = source.get("href", "")
        source_name = source.get("title", "")
        # タイトル末尾の "... - 配信元名" は表示上冗長なので、source_nameが
        # 一致する場合のみ取り除く(一致しない場合はタイトルをそのまま使う)。
        if source_name and title.endswith(f" - {source_name}"):
            title = title[: -len(f" - {source_name}")]

        # S/Jリーグ(実業団)関連記事の除外。
        if is_league_excluded(title):
            print(f"[INFO] S/Jリーグ(実業団)関連記事のため除外します: {title}")
            continue
        # PR TIMES(企業提携告知)・イーファイト(ゴシップ)等のノイズ除外
        # (2026-09-06、本番テストで実際に混入したノイズを見て追加)。
        if is_gnews_noise(title, source_domain):
            print(f"[INFO] ノイズ記事のため除外します({source_domain}): {title}")
            continue
        # 同一記事が複数ポータル(TBS NEWS DIG / Infoseek等)に転載され、
        # タイトルだけ実質同じで二重配信されるケースがあるため、
        # タイトル単位でも重複除去する。
        if title in seen_titles_in_batch:
            continue
        seen_titles_in_batch.add(title)

        items.append({"title": title, "url": url_,
                      "published": entry_published_iso(entry)})
    return items


def build_google_news_badminton_embeds(articles, wr_rankings=None):
    """記事単位でタイトル+リンクをそのままEmbed化する(badspi.jpと同じ
    シンプルな新着通知形式)。同一対戦カードの複数記事は1通にまとめる
    (build_article_embeds参照)。"""
    return build_article_embeds(articles, wr_rankings, COLOR_GNEWS_BADMINTON)


# ============================================================
# BWF世界ランキング(バドナビ経由、2026-09-06追加)
# ============================================================
# BWF公式サイト(bwfbadminton.com/rankings/)は既知の通り403で直接アクセス
# 不可のため、日本語のバドミントン用具レビューサイト「バドナビ」
# (badminton-navi.net)が掲載している世界ランキング表(男女シングルス・
# ダブルス・混合ダブルスの5種目、各上位100件)を情報源にする。実データで
# table.rankingTable の構造(.rankCell=順位、.nameCell .nameTxt=日本語表記、
# .nameCell の残りテキスト=アルファベット表記)を確認済み。ダブルス種目も
# ペア単位ではなく選手個人ごとに1行でランクインしていることを確認したため、
# ペアの各選手をそれぞれ個別に検索する設計で問題ない。
# 選手名の表記ゆれ(スペース有無・読み仮名括弧)を吸収するため、
# 正規化キー(空白・括弧除去+大文字化)で照合する。
WR_RANKING_URLS = {
    "male_singles": "https://badminton-navi.net/player/ranking_detail/world/men/single",
    "female_singles": "https://badminton-navi.net/player/ranking_detail/world/women/single",
    "male_doubles": "https://badminton-navi.net/player/ranking_detail/world/men/double",
    "female_doubles": "https://badminton-navi.net/player/ranking_detail/world/women/double",
    "mixed_doubles": "https://badminton-navi.net/player/ranking_detail/world/mixed/double",
}
WR_RANKINGS_CACHE_HOURS = 24  # ランキングは頻繁に変わらないためstateにキャッシュする


def _normalize_player_key(name):
    name = re.sub(r"[（(].*?[）)]", "", name)  # 読み仮名括弧(例:「（シー・ユーチ）」)を除去
    name = re.sub(r"[\s.．・]+", "", name)  # 空白・ピリオド・中黒を除去(イニシャル表記ゆれの吸収)
    return name.strip().upper()


CATEGORY_LABELS_JA = {
    "male_singles": "男子シングルス",
    "female_singles": "女子シングルス",
    "male_doubles": "男子ダブルス",
    "female_doubles": "女子ダブルス",
    "mixed_doubles": "混合ダブルス",
}


def _token_key(name):
    """欧文名の語順違い(「HE Zhi Wei」と「Zhi Wei HE」)を同一視するための比較キー。
    欧文の語が2つ以上あるときだけ作る(1語は同姓が多く、誤って同一人物にしないため)。"""
    tokens = re.findall(r"[A-Za-z][A-Za-z'\-]*", name or "")
    return " ".join(sorted(t.upper() for t in tokens)) if len(tokens) >= 2 and len(tokens) == len(re.findall(r"\S+", name)) else ""


def _add_category_index(index, jp_name, alpha_name, rank):
    """種目別の順位インデックスに登録する。完全一致キーは上位優先、語順違いキーは同名で順位が割れたら登録しない。"""
    for raw in (jp_name, alpha_name):
        key = _normalize_player_key(raw) if raw else ""
        if key and key not in index:
            index[key] = rank
    tk = _token_key(alpha_name)
    if tk:
        tkey = "TOK:" + tk
        if tkey in index and index[tkey] != rank:
            index[tkey] = None      # 同じ語の組で順位が割れる=別人の可能性。使わない
        elif tkey not in index:
            index[tkey] = rank


def lookup_category_rank(name, index):
    """その種目の世界ランキング表(index)から、完全一致または欧文の語順違いだけで順位を引く。
    部分一致などの推測はしない。見つからなければNone。"""
    if not index:
        return None
    key = _normalize_player_key(name)
    if key and key in index:
        return index[key]
    tk = _token_key(name)
    return index.get("TOK:" + tk) if tk else None


def fetch_wr_rankings():
    """従来互換: (rankings, japan_rankings) だけを返す。種目別の順位は fetch_wr_rankings_detailed()。"""
    rankings, japan_rankings, _by_category = fetch_wr_rankings_detailed()
    return rankings, japan_rankings


def fetch_wr_rankings_detailed():
    """バドナビからBWF世界ランキング5種目を取得する。
    戻り値は (rankings, japan_rankings, by_category) のタプル。
    by_category は {種目キー: {正規化名: 順位}}(大会結果の表示で、その種目の順位を使うため。2026-10-08追加)。
    - rankings: 選手名の正規化キー→順位の辞書(WR注釈付与に使う、既存仕様)。
    - japan_rankings: {category: [{"rank","name_jp","name_alpha","player_id"}, ...]}
      国旗が"JPN"の行だけを順位順に集めたもの(火曜の日本勢ランキング
      ダイジェスト配信に使う、2026-09-06追加)。
    種目単位で取得失敗してもその種目だけスキップし、処理は継続する。
    """
    rankings = {}
    japan_rankings = {}
    by_category = {}
    for category, url in WR_RANKING_URLS.items():
        try:
            resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
        except Exception as err:  # noqa: BLE001
            print(f"[WARN] 世界ランキング取得に失敗しました({category}): {err}")
            continue
        soup = BeautifulSoup(resp.text, "html.parser")
        count = 0
        japan_list = []
        for tr in soup.select("table.rankingTable tr"):
            rank_tag = tr.select_one(".rankCell b")
            name_cell = tr.select_one(".nameCell")
            if not (rank_tag and name_cell):
                continue
            try:
                rank = int(rank_tag.get_text(strip=True))
            except ValueError:
                continue
            name_txt_tag = name_cell.select_one(".nameTxt")
            jp_name = name_txt_tag.get_text(strip=True) if name_txt_tag else ""
            # nameCell内には氏名の<a>タグの他に.pointCell(獲得ポイント数)も
            # 同居しているため、<a>タグの範囲だけからアルファベット表記を
            # 取り出す(nameCell全体から取るとポイント数の文字列が混入する
            # バグがあったため2026-09-06修正)。
            name_link = name_cell.select_one("a")
            alpha_name = name_link.get_text(" ", strip=True) if name_link else name_cell.get_text(" ", strip=True)
            if jp_name:
                alpha_name = alpha_name.replace(jp_name, "").strip()
            for raw_name in (jp_name, alpha_name):
                key = _normalize_player_key(raw_name) if raw_name else ""
                if key and key not in rankings:  # 既に(より上位の)登録があれば上書きしない
                    rankings[key] = rank
            _add_category_index(by_category.setdefault(category, {}), jp_name, alpha_name, rank)
            count += 1

            country_img = tr.select_one(".contryCell img")
            if country_img and country_img.get("alt") == "JPN":
                player_link = name_cell.select_one('a[href*="/player/detail/"]')
                player_id_m = re.search(r"/player/detail/(\d+)", player_link.get("href", "")) if player_link else None
                japan_list.append({
                    "rank": rank,
                    "name_jp": jp_name,
                    "name_alpha": alpha_name,
                    "player_id": player_id_m.group(1) if player_id_m else None,
                })
        japan_rankings[category] = sorted(japan_list, key=lambda p: p["rank"])
        print(f"[INFO] 世界ランキング取得({category}): {count}件(うち日本人{len(japan_list)}人)")
    return rankings, japan_rankings, by_category


def _find_wr_rank(name, wr_rankings):
    """選手名から世界ランキングを検索する。まず完全一致(正規化キー)、
    見つからなければ部分一致(いずれかの登録名がもう一方に含まれる、
    3文字以上)を試す(2026-09-22追加)。海外選手はニュース記事側の
    カタカナ表記(例:「V.S.プサルラ」)とbadminton-navi側の表記(フル
    ネームや姓のみ等)が完全には一致しないことが多く、完全一致だけでは
    対戦相手側のWRがほぼ拾えていなかったための緩和措置。3文字未満の
    部分一致は姓の一部同士が偶然一致するだけの誤爆が出やすいため対象外。"""
    key = _normalize_player_key(name)
    if not key:
        return None
    if key in wr_rankings:
        return wr_rankings[key]
    for k, rank in wr_rankings.items():
        if len(k) >= 3 and (k in key or key in k):
            return rank
    return None


def annotate_player_with_wr(name, wr_rankings):
    """選手名に世界ランキング(世界◯位)を付与する(見つからなければそのまま)。"""
    rank = _find_wr_rank(name, wr_rankings)
    return f"{name}（世界{rank}位）" if rank else name


def annotate_side_with_wr(side, wr_rankings):
    """対戦カードの片側(例:"松山/志田"、単複問わず)に世界ランキングを
    付与する(2026-09-22追加、Gemini抽出パイプライン向け)。BWFのダブルス
    ランキングはペア単位(badminton-naviの掲載も同一ペアの各選手が同じ
    順位で並ぶ実データを確認済み)のため、ペアの片方でも順位が判明すれば
    側全体に[WR◯]を1つだけ付与する。誰も見つからなければ元の表記のまま
    (存在しない順位を捏造しない)。"""
    for n in re.split(r"[／/・,、&＆]", side or ""):
        n = n.strip()
        if not n:
            continue
        rank = _find_wr_rank(n, wr_rankings)
        if rank:
            return f"{side}（世界{rank}位）"
    return side


# ============================================================
# 火曜18:00 JST 日本勢ランキングダイジェスト(2026-09-06追加)
# ============================================================
# BWF世界ランキングは日曜の大会終了を受けて毎週火曜午後に公式更新される
# ため、火曜18:00 JSTを週の起点とする。起動は朝1回なので時刻は問わず、
# その週の変化を配信するまで実行のたびに確認する(2026-12-18変更)。
# 配信はstate["last_weekly_ranking_sent_week"]で週1回だけに制御する。
# 前回配信時の日本人ランキング(順位+氏名)のスナップショットと比較し、
# 変化が無ければ「大会が無かった週」とみなして配信をスキップする
# (細川さん指定のフォールバック仕様)。
WEEKLY_RANKING_TOP_N = 5  # 種目ごとに配信・年齢取得の対象にする上位人数
NBA_NATIONAL_TEAM_URLS = [
    "https://www.badminton.or.jp/national/player?gender=male",
    "https://www.badminton.or.jp/national/player?gender=female",
    "https://www.badminton.or.jp/national/player?gender=male&category[]=u24",
    "https://www.badminton.or.jp/national/player?gender=female&category[]=u24",
]


def is_weekly_ranking_check_time(now, state):
    """今週(火曜18:00起点)の順位変化をまだ配信していなければTrue。変化が無い日は送らず、翌日も確認する。"""
    return state.get("last_weekly_ranking_sent_week") != ranking_week(now)


def ranking_week(now):
    """直近の火曜18:00を起点とする週の名前。起動が朝1回でも、週内のどこかで必ず確認できるようにする。"""
    start = now - datetime.timedelta(days=(now.weekday() - 1) % 7)
    if now.weekday() == 1 and now.hour < 18:
        start -= datetime.timedelta(days=7)
    return start.strftime("%Y-%m-%d")


def fetch_nba_team_affiliations():
    """NBA公式のナショナルチームページ(男女+U24男女)から、選手名の正規化
    キー→所属の辞書を構築する(実データでDOM構造
    .p-player__item > .p-player__name / .p-player__prof を確認済み)。"""
    affiliations = {}
    for url in NBA_NATIONAL_TEAM_URLS:
        try:
            resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
        except Exception as err:  # noqa: BLE001
            print(f"[WARN] NBA代表選手一覧の取得に失敗しました({url}): {err}")
            continue
        soup = BeautifulSoup(resp.text, "html.parser")
        for item in soup.select(".p-player__item"):
            name_tag = item.select_one(".p-player__name")
            prof_tag = item.select_one(".p-player__prof")
            if not (name_tag and prof_tag):
                continue
            name = name_tag.get_text(strip=True)
            prof_lines = prof_tag.get_text("\n", strip=True).split("\n")
            affiliation = prof_lines[0].split("/")[0].strip() if prof_lines else ""
            key = _normalize_player_key(name)
            if key and affiliation:
                affiliations[key] = affiliation
    return affiliations


def fetch_badnavi_player_age(player_id):
    """バドナビの選手詳細ページから年齢を取得する(取得できなければNone)。
    配信対象(各種目上位WEEKLY_RANKING_TOP_N人)の日本人選手のみに限定して
    呼ぶ設計(全ランキング選手分を取得すると無駄なリクエストになるため)。
    """
    if not player_id:
        return None
    url = f"https://badminton-navi.net/player/detail/{player_id}"
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[WARN] バドナビ選手詳細の取得に失敗しました({url}): {err}")
        return None
    m = re.search(r"年齢\D*(\d+)歳", resp.text)
    return int(m.group(1)) if m else None


def build_weekly_ranking_snapshot(japan_rankings):
    """種目ごとの上位WEEKLY_RANKING_TOP_N人の(順位, 氏名)をタプル化した
    比較用スナップショットを作る(前回配信時との差分検知に使う)。"""
    snapshot = {}
    for category, players in japan_rankings.items():
        snapshot[category] = [
            [p["rank"], p["name_jp"] or p["name_alpha"]]
            for p in players[:WEEKLY_RANKING_TOP_N]
        ]
    return snapshot


def build_weekly_ranking_digest_embed(japan_rankings, affiliations, now):
    """日本勢上位ランキング(年齢・所属付き)のEmbedを1つ組み立てる。"""
    lines = []
    for category, players in japan_rankings.items():
        top = players[:WEEKLY_RANKING_TOP_N]
        if not top:
            continue
        label = CATEGORY_LABELS_JA.get(category, category)
        lines.append(f"**【{label}】**")
        for p in top:
            name = p["name_jp"] or p["name_alpha"]
            affiliation = affiliations.get(_normalize_player_key(name), "")
            age = fetch_badnavi_player_age(p["player_id"])
            age_text = f"・{age}歳" if age else ""
            affiliation_text = f"・{affiliation}" if affiliation else ""
            lines.append(f"　{p['rank']}位 {name}{age_text}{affiliation_text}")
    if not lines:
        return None
    return {
        "title": "🏆 日本勢 世界ランキング(火曜更新ダイジェスト)",
        "description": "\n".join(lines) + f"\n\n({now.strftime('%Y-%m-%d')} JST時点・バドナビ調べ)",
        "color": 0xC53030,
    }


# ============================================================
# 日本バドミントン協会(NBA)公式サイトの大会結果ページ(2026-09-06追加)
# ============================================================
# 大会トップページ(NBA_TOURNAMENT_TOP_URL)に個別大会結果ページへの
# リンク(/tournament/result/{id})が列挙されているのを実データで確認済み
# (細川さん指定の一覧URL "/tournament/result/" 自体は404で存在しないため、
# 代わりにこちらから収集する)。個別結果ページのDOM構造
# (li.v-tournament-info__match-item 以下に選手名・所属・勝敗クラス・
# ゲームスコアがクラス名で明確に分かれている)を実データで確認し、
# 日本語文字を含む選手名が関与する試合だけを抽出する。
# 「すべて」タブ(#panel-1)には全種目が重複なく含まれ、種目別タブ
# (#panel-2以降)は同じ試合の重複表示だったため、#panel-1のみを対象にする。
NBA_TOURNAMENT_TOP_URL = "https://www.badminton.or.jp/tournament/"
NBA_RESULT_URL_TEMPLATE = "https://www.badminton.or.jp/tournament/result/{id}"
NBA_RESULT_ID_LIMIT = 30
NBA_TITLE_RE = re.compile(r"^(\d{4}年\d{1,2}月\d{1,2}日)\s*\|\s*(.+?)\s*\|\s*大会結果")
JAPANESE_CHAR_RE = re.compile(r"[ぁ-んァ-ヶ一-龠]")
COLOR_NBA = 0x1A365D


def fetch_nba_result_ids(limit=NBA_RESULT_ID_LIMIT):
    """NBA公式サイトの大会トップページから、個別の大会結果ページの
    ID一覧を収集する(トップページに掲載されている範囲のみ。過去の
    全結果を遡るページネーションは追わない)。"""
    try:
        resp = requests.get(NBA_TOURNAMENT_TOP_URL, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] NBA大会トップページの取得に失敗しました: {err}")
        return []

    soup = BeautifulSoup(resp.text, "html.parser")
    ids = []
    seen_in_batch = set()
    for a in soup.select('a[href*="/tournament/result/"]'):
        m = re.search(r"/tournament/result/(\d+)", a.get("href", ""))
        if m and m.group(1) not in seen_in_batch:
            seen_in_batch.add(m.group(1))
            ids.append(m.group(1))
    return ids[:limit]


def is_japanese_name(name):
    return bool(JAPANESE_CHAR_RE.search(name))


def extract_match_games(center_div):
    """.v-tournament-info__match-center から各ゲームの(左スコア, 右スコア)
    のリストを抽出する(2026-09-06追加。実データでDOM構造を確認済み:
    .v-tournament-info__match-score 1つ=1ゲームで、中に
    .v-tournament-info__match-score-num が2つ(左→右の順)入っている)。
    """
    games = []
    if not center_div:
        return games
    for score_div in center_div.select(".v-tournament-info__match-score"):
        nums = score_div.select(".v-tournament-info__match-score-num")
        if len(nums) != 2:
            continue
        try:
            left_score = int(nums[0].get_text(strip=True))
            right_score = int(nums[1].get_text(strip=True))
        except ValueError:
            continue
        games.append((left_score, right_score))
    return games


def format_match_score(games):
    """ゲームリストから「セット数（ゲームごとの得点）」の表示文字列を作る。
    例: "2-0（21-14, 21-18）"。ゲーム情報が無ければ空文字を返す。
    """
    if not games:
        return ""
    left_sets = sum(1 for l, r in games if l > r)
    right_sets = sum(1 for l, r in games if r > l)
    game_scores = ", ".join(f"{l}-{r}" for l, r in games)
    return f"{left_sets}-{right_sets}（{game_scores}）"


def _parse_nba_match_item(item, wr_rankings):
    """1試合分のDOMを解析する共通ヘルパー(日本語フィルタなし)。
    japan_matches(既存仕様)と決勝結果ダイジェスト(2026-09-06追加)の
    両方がこれを共有する。解析できなければNoneを返す。"""
    head = item.select_one(".v-tournament-info__match-head")
    left = item.select_one(".v-tournament-info__match-left")
    right = item.select_one(".v-tournament-info__match-right")
    if not (head and left and right):
        return None

    # ダブルスは左右それぞれの側に選手が2人分(.v-tournament-info__match-name
    # が2つ)入っていることを実データで確認したため、select_oneではなく
    # select()で両者とも取得して結合する(select_oneだと1人目しか
    # 拾えず、2人目の名前が欠落するバグがあった)。
    left_names = [n.get_text(strip=True) for n in left.select(".v-tournament-info__match-name")]
    right_names = [n.get_text(strip=True) for n in right.select(".v-tournament-info__match-name")]
    if not (left_names and right_names):
        return None

    left_player_div = left.select_one(".v-tournament-info__match-player")
    right_player_div = right.select_one(".v-tournament-info__match-player")
    left_win = bool(left_player_div and any("win" in c for c in left_player_div.get("class", [])))
    right_win = bool(right_player_div and any("win" in c for c in right_player_div.get("class", [])))

    left_teams = [t.get_text(strip=True) for t in left.select(".v-tournament-info__match-team")]
    right_teams = [t.get_text(strip=True) for t in right.select(".v-tournament-info__match-team")]
    left_team = left_teams[0] if left_teams else ""
    right_team = right_teams[0] if right_teams else ""

    wr = wr_rankings or {}
    left_display = "・".join(annotate_player_with_wr(n, wr) for n in left_names) + left_team
    right_display = "・".join(annotate_player_with_wr(n, wr) for n in right_names) + right_team

    center = item.select_one(".v-tournament-info__match-center")
    games = extract_match_games(center)
    score_text = format_match_score(games)

    return {
        "round_event": head.get_text(strip=True),
        "left_names": left_names,
        "right_names": right_names,
        "games": games,  # (左スコア, 右スコア)のリスト。視点を変えた再フォーマット用(2026-09-06追加)
        "left_team": left_team,
        "right_team": right_team,
        "left_teams": left_teams,     # ダブルスの両選手分(2026-10-08追加。従来キーは据え置き)
        "right_teams": right_teams,
        "left_win": left_win,
        "right_win": right_win,
        "score_text": score_text,
        "left": left_display,
        "right": right_display,
    }


def fetch_nba_result_detail(result_id, wr_rankings=None, wr_by_category=None):
    """個別の大会結果ページを取得し、大会名・更新日・日本選手が関与する
    試合の概要(japan_matches)と、全試合の生データ(all_matches、決勝結果
    ダイジェスト用、2026-09-06追加)の両方を返す。取得失敗・S/Jリーグ
    (実業団)関連・結果がまだ1件も掲載されていない場合はNoneを返す。"""
    url = NBA_RESULT_URL_TEMPLATE.format(id=result_id)
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] NBA大会結果ページの取得に失敗しました({url}): {err}")
        return None

    soup = BeautifulSoup(resp.text, "html.parser")
    title_tag = soup.find("title")
    title_text = title_tag.get_text(strip=True) if title_tag else ""
    m = NBA_TITLE_RE.match(title_text)
    if not m:
        print(f"[WARN] NBA大会結果ページのタイトル形式が想定外のためスキップします({url}): {title_text}")
        return None
    update_date, tournament_name = m.groups()

    if is_league_excluded(tournament_name) or is_league_excluded(title_text):
        print(f"[INFO] S/Jリーグ(実業団)関連大会のため除外します: {tournament_name}")
        return None

    panel1 = soup.select_one("#panel-1")
    raw_items = panel1.select("li.v-tournament-info__match-item") if panel1 else []
    if not raw_items:
        return None  # まだ結果が1件も掲載されていない(大会前の告知ページ等)

    all_matches = [m for m in (_parse_nba_match_item(item, wr_rankings) for item in raw_items) if m]

    japan_matches = []
    for pm in all_matches:
        if not (any(is_japanese_name(n) for n in pm["left_names"]) or any(is_japanese_name(n) for n in pm["right_names"])):
            continue  # 日本選手が関与しない試合は対象外
        japan_matches.append({
            "view": build_match_view(pm, wr_by_category),   # 大会結果の表示用(2026-10-08追加)。旧データには無い
            "round_event": pm["round_event"],
            "left": pm["left"],
            "right": pm["right"],
            "left_win": pm["left_win"],
            "right_win": pm["right_win"],
            "score_text": pm["score_text"],
        })

    return {
        "id": result_id,
        "tournament": tournament_name,
        "update_date": update_date,
        "url": url,
        "japan_matches": japan_matches,
        "all_matches": all_matches,
    }


# ------------------------------------------------------------
# 大会結果の表示(2026-10-08): 選手名を主役にし、種目ごとのセクション・1試合ごとの余白・
# 世界ランキング(自分・相手)を日本語で見せる。ランキングは元データ(バドナビの種目別ランキング表)に
# 無ければ推測せず「—」にする。
# ------------------------------------------------------------
WR_CATEGORY_BY_EVENT = {
    "男子シングルス": "male_singles", "女子シングルス": "female_singles",
    "男子ダブルス": "male_doubles", "女子ダブルス": "female_doubles", "混合ダブルス": "mixed_doubles",
}
# NBA公式の国・地域欄が英語/略号で入っていた場合だけ日本語にする(日本語表記ならそのまま使う)
COUNTRY_JA = {
    "JPN": "日本", "CHN": "中国", "KOR": "韓国", "TPE": "チャイニーズ・タイペイ", "HKG": "香港", "INA": "インドネシア",
    "MAS": "マレーシア", "THA": "タイ", "IND": "インド", "SGP": "シンガポール", "VIE": "ベトナム", "PHI": "フィリピン",
    "DEN": "デンマーク", "FRA": "フランス", "GER": "ドイツ", "ESP": "スペイン", "NED": "オランダ", "ENG": "イングランド",
    "SCO": "スコットランド", "USA": "アメリカ", "CAN": "カナダ", "AUS": "オーストラリア", "NZL": "ニュージーランド",
    "BRA": "ブラジル", "SUI": "スイス", "SWE": "スウェーデン", "NOR": "ノルウェー", "FIN": "フィンランド", "POL": "ポーランド",
    "ITA": "イタリア", "BEL": "ベルギー", "BUL": "ブルガリア", "CZE": "チェコ", "HUN": "ハンガリー", "IRL": "アイルランド",
    "TUR": "トルコ", "UKR": "ウクライナ", "EGY": "エジプト", "RSA": "南アフリカ",
    "JAPAN": "日本", "CHINA": "中国", "KOREA": "韓国", "FRANCE": "フランス", "CANADA": "カナダ", "DENMARK": "デンマーク",
    "INDIA": "インド", "INDONESIA": "インドネシア", "MALAYSIA": "マレーシア", "THAILAND": "タイ", "GERMANY": "ドイツ",
}
RESULT_SEP = "-# ──────────"
EMBED_BODY_BUDGET = 3500   # 1 Embedの本文の目安(上限4096・1メッセージ合計6000に余裕を持たせる)


def _clean_team(team):
    return (team or "").strip().strip("()（）").strip()


def country_ja(text):
    t = _clean_team(text)
    return COUNTRY_JA.get(t.upper(), t)


def side_world_rank(names, event_label, wr_by_category):
    """その種目の世界ランキング表から、片側(シングルスは1人・ダブルスはペア)の順位を返す。
    ダブルスはペアの順位が各選手に同じ値で載る前提で、載っている順位が1つに定まる場合だけ採用する
    (割れる・どちらも無い・種目が不明・ランキング表が無い場合は None=「—」)。推測はしない。"""
    category = WR_CATEGORY_BY_EVENT.get(event_label)
    index = (wr_by_category or {}).get(category) if category else None
    if not index:
        return None
    ranks = {r for r in (lookup_category_rank(n, index) for n in names) if r}
    return ranks.pop() if len(ranks) == 1 else None


def build_match_view(pm, wr_by_category=None):
    """_parse_nba_match_item の1試合を、表示用の構造(JSON化できる辞書)に変換する。
    日本選手の側を「自分」、もう一方を「相手」とする(日本人同士は左を自分側)。"""
    event_label, round_label = split_round_event(pm["round_event"])
    left_jp = any(is_japanese_name(n) for n in pm["left_names"])
    right_jp = any(is_japanese_name(n) for n in pm["right_names"])
    own_is_left = left_jp or not right_jp
    if own_is_left:
        own, opp = ("left", "right")
    else:
        own, opp = ("right", "left")
    own_names, opp_names = pm[f"{own}_names"], pm[f"{opp}_names"]
    games = pm.get("games") or []
    if own_is_left:
        mine = [(l, r) for l, r in games]
    else:
        mine = [(r, l) for l, r in games]
    own_win, opp_win = pm[f"{own}_win"], pm[f"{opp}_win"]
    def uniq(items):
        out = []
        for x in items:
            if x and x not in out:
                out.append(x)
        return out
    own_teams = pm.get(f"{own}_teams") or ([pm[f"{own}_team"]] if pm.get(f"{own}_team") else [])
    opp_teams = pm.get(f"{opp}_teams") or ([pm[f"{opp}_team"]] if pm.get(f"{opp}_team") else [])
    affil = uniq(_clean_team(t) for t in own_teams)
    countries = uniq(player_nationality_display([n], t) for n, t in zip(opp_names, opp_teams or [""] * len(opp_names)))
    return {
        "event": event_label,
        "round": round_label,
        "own": {"names": list(own_names), "rank": side_world_rank(own_names, event_label, wr_by_category), "affil": affil},
        "opp": {"names": list(opp_names), "rank": side_world_rank(opp_names, event_label, wr_by_category),
                "country": "／".join(countries) or player_nationality_display(opp_names, pm[f"{opp}_team"])},
        "result": "win" if own_win else ("loss" if opp_win else "unknown"),
        "own_sets": sum(1 for a, b in mine if a > b) if mine else None,
        "opp_sets": sum(1 for a, b in mine if b > a) if mine else None,
        "games": [f"{a}-{b}" for a, b in mine],
    }


def _rank_text(rank):
    return f"世界{rank}位" if rank else "世界—位"


def render_match_view(v):
    """1試合を、余白と階層のある複数行にする(主役=選手名・勝敗・スコア、補足=ラウンド/所属/ゲーム/相手の順位と国)。"""
    result_label = {"win": "**勝利**", "loss": "敗戦", "unknown": "—"}[v["result"]]
    own = "・".join(v["own"]["names"])
    sub = [x for x in (v.get("round"), "・".join(v["own"].get("affil") or [])) if x]
    if v["own_sets"] is None:
        score, games = "スコアなし", ""
    else:
        score, games = f"{v['own_sets']} – {v['opp_sets']}", " / ".join(v["games"])
    opp_sub = _rank_text(v["opp"]["rank"]) + (f"・{'／'.join(country_ja(c) for c in v['opp']['country'].split('／'))}" if v["opp"].get("country") else "")
    lines = [f"**{own}**　{_rank_text(v['own']['rank'])}　{result_label}"]
    if sub:
        lines.append("-# " + "　・　".join(sub))
    lines += ["", f"**{score}**"]
    if games:
        lines.append(f"-# {games}")
    lines += ["", "・".join(v["opp"]["names"]), f"-# {opp_sub}"]
    return "\n".join(lines)


def _legacy_match_line(m):
    score = f" {m['score_text']}" if m.get("score_text") else ""
    if m["left_win"]:
        return f"◯ **{m['left']}**{score} {m['right']} ({m['round_event']})"
    if m["right_win"]:
        return f"{m['left']}{score} **{m['right']}** ◯ ({m['round_event']})"
    return f"{m['left']}{score} {m['right']} ({m['round_event']})"


def build_result_sections(matches):
    """日本選手が関与する試合を種目ごとのセクションにする。戻り値: [(見出し, [試合の本文, ...]), ...]
    旧形式(view無し)のデータは「その他」にまとめて従来の1行表示のまま出す(情報を落とさない)。"""
    order = [*CATEGORY_EVENT_LABELS]
    grouped, others = {}, []
    for m in matches:
        v = m.get("view")
        if not v:
            others.append(_legacy_match_line(m))
            continue
        label = v["event"] if v["event"] in order else None
        if label:
            grouped.setdefault(label, []).append(render_match_view(v))
        else:
            others.append(render_match_view(v))
    sections = [(label, grouped[label]) for label in order if label in grouped]
    if others:
        sections.append(("その他", others))
    return sections


def pack_result_embed_bodies(sections, budget=EMBED_BODY_BUDGET):
    """セクションを Embed 本文に詰める。長い場合は試合の区切りで分け、続きの先頭に見出しを繰り返す。"""
    bodies, cur, cur_len = [], [], 0
    for heading_text, blocks in sections:
        in_section = False
        for block in blocks:
            tail = f"{block}\n\n{RESULT_SEP}\n"
            head = f"**{heading_text}**" if not in_section else f"**{heading_text}（続き）**"
            if cur and cur_len + len(tail) + len(head) + 4 > budget:
                bodies.append("\n".join(cur).strip())
                cur, cur_len = [], 0
                in_section = in_section          # 次のEmbedの先頭では見出しを付け直す
                head = f"**{heading_text}**" if not in_section else f"**{heading_text}（続き）**"
                need_head = True
            else:
                need_head = not in_section or not cur
            piece = (("\n" if cur and not in_section else "") + head + "\n\n" if need_head else "") + tail
            cur.append(piece)
            cur_len += len(piece)
            in_section = True
    if cur:
        bodies.append("\n".join(cur).strip())
    return bodies


def build_nba_result_embeds(results):
    embeds = []
    for r in results:
        sections = build_result_sections(r["japan_matches"])
        bodies = pack_result_embed_bodies(sections) or ["(日本選手が関与する試合結果はまだ掲載されていません)"]
        footer = f"\n-# 日本バドミントン協会（NBA公式）　{r['update_date']}更新\n[詳細を見る](<{r['url']}>)"
        for i, body in enumerate(bodies):
            last = i == len(bodies) - 1
            suffix = "" if i == 0 else "（続き）"
            embeds.append({
                "title": f"🏸 {r['tournament']}　大会結果{suffix}"[:256],
                "description": (body + (footer if last else ""))[:4096],
                "color": COLOR_NBA,
            })
    return embeds


# ============================================================
# 決勝結果ダイジェスト(WR入り、注目選手結果付き)(2026-09-06追加)
# ============================================================
# NBA公式の結果ページに「決勝(戦)」ラウンドのデータが載った時点で、その
# 大会は終了したとみなし、種目別の優勝/準優勝(WRランキング付き)+注目選手
# (FAVORITE_PLAYERS)の直近結果をまとめた専用フォーマットで配信する。
# トリガーは「決勝データを新規検出した実行タイミング」そのもの(BWFの
# 大会日程を別途取得する手段が無い=既知の制約のため、日程判定ではなく
# 結果データの有無で間接的に大会終了を検知する設計。多くの大会が日曜に
# 決勝を迎えるため、実質的に月曜前後の巡回で検知されることが多い)。
FINAL_ROUND_RE = re.compile(r"^決勝(戦)?")
CATEGORY_EVENT_LABELS = ["男子シングルス", "女子シングルス", "男子ダブルス", "女子ダブルス", "混合ダブルス"]


def extract_final_matches(all_matches):
    """全試合データ(_parse_nba_match_item由来)から、種目ごとの決勝戦
    だけを抽出する({種目名: match_dict})。"""
    finals = {}
    for pm in all_matches:
        if not FINAL_ROUND_RE.match(pm["round_event"]):
            continue
        for event_label in CATEGORY_EVENT_LABELS:
            if event_label in pm["round_event"]:
                finals[event_label] = pm
                break
    return finals


# NBA公式結果ページのteam欄は、海外選手の場合は国名(漢字表記を含む)で
# 入っている実データを確認済み。中国・台湾・香港等の選手名は漢字表記のため
# is_japanese_name(選手名の文字種判定)だけでは「中国人選手なのに国籍=日本」
# と誤判定してしまうバグがあった(2026-09-06、決勝ダイジェスト機能の
# テスト中に発見)。team欄の値がバドミントン強豪国としてよく登場する
# 国名リストに一致する場合はteam欄をそのまま国籍として優先採用し、
# 一致しない場合のみ選手名の文字種で「日本」判定する(消去法)。
KNOWN_NON_JAPAN_TEAM_NAMES = [
    "中国", "韓国", "インドネシア", "マレーシア", "タイ", "インド", "台湾", "チャイニーズ・タイペイ",
    "デンマーク", "フランス", "スペイン", "ドイツ", "オランダ", "イングランド", "スコットランド",
    "アメリカ", "カナダ", "シンガポール", "香港", "ホンコン・チャイナ", "ベトナム", "フィリピン",
    "オーストラリア", "ニュージーランド", "ブラジル", "スイス", "スウェーデン", "ノルウェー",
    "フィンランド", "ロシア", "ウクライナ", "ポーランド", "イタリア", "ベルギー", "エジプト",
    "南アフリカ", "ブルガリア", "チェコ", "ハンガリー", "ラトビア", "アイルランド", "トルコ",
]


def player_nationality_display(names, team):
    """選手側の国籍表記を決める。team欄が既知の海外国名と一致すれば
    それを優先し(漢字圏の選手名を誤って「日本」と判定するのを防ぐ)、
    一致しなければ選手名の文字種から「日本」と判定する。"""
    team_clean = (team or "").strip("()（）")
    if team_clean in KNOWN_NON_JAPAN_TEAM_NAMES:
        return team_clean
    if any(is_japanese_name(n) for n in names):
        return "日本"
    return team_clean or "国籍不明"


def format_final_side(names, team, wr_rankings):
    """決勝の片側(優勝/準優勝いずれか)を「氏名（国籍 / WR ○位）」形式で
    整形する(ダブルスは「・」区切りで両選手分)。ランキング未掲載の選手は
    「WR未掲載」と明記する(ペア再編等で暫定的にランク付けが無い場合の
    注記も兼ねる)。"""
    nationality = player_nationality_display(names, team)
    parts = []
    for n in names:
        rank = wr_rankings.get(_normalize_player_key(n))
        rank_text = f"世界{rank}位" if rank else "世界—位"
        parts.append(f"{n}（{nationality} / {rank_text}）")
    return "・".join(parts)


def find_favorite_player_matches(all_matches, favorite_players):
    """FAVORITE_PLAYERSの各選手について、この大会での最終戦(出場していれば
    最も進んだラウンド=敗退or優勝したカード)を返す({氏名: match_dict})。
    NBA結果ページはラウンド順(1回戦→…→決勝)に並んでいる実データを確認
    済みのため、最後にマッチしたものを採用すれば最終戦になる。"""
    results = {}
    for fav in favorite_players:
        name = fav["name"]
        matched = None
        for pm in all_matches:
            if name in pm["left_names"] or name in pm["right_names"]:
                matched = pm
        results[name] = matched
    return results


# 2026-09-06追記: 当初は「ダブルスでも自分側のパートナー名は一切表示
# しない」仕様で実装していたが、渡辺勇大・松友美佐紀のように複数の
# FAVORITE_PLAYERSが同じペアを組むケースで「同一試合が選手ごとに重複配信
# される」「見出しがペアなのに個人名単独になる」バグとして問題視された
# ため、ペア単位(選手A／選手B)で1試合1ブロックにまとめる方式に修正した。
# 以下の _match_favorite_side / collect_unique_favorite_matches が
# 重複排除の核。


def _match_favorite_side(match, favorite_names):
    """試合の左右どちらに注目選手が含まれるかを返す
    ("left" / "right" / 両方に含まれる場合は"both" / どちらにも無ければNone)。"""
    left_has = any(n in favorite_names for n in match["left_names"])
    right_has = any(n in favorite_names for n in match["right_names"])
    if left_has and right_has:
        return "both"  # 注目選手同士の対戦(稀だが理論上あり得る)
    if left_has:
        return "left"
    if right_has:
        return "right"
    return None


def collect_unique_favorite_matches(all_matches, favorite_players):
    """FAVORITE_PLAYERSの誰か(1人以上)が関与する試合を、重複無しで集める。
    ダブルスパートナー同士が両方ともFAVORITE_PLAYERSに含まれる場合でも
    同じ試合オブジェクトは1回しか含めない(id()による同一オブジェクト判定。
    find_favorite_player_matchesが選手ごとに同じdictを指すため機能する)。
    戻り値は (重複排除済み試合リスト, その大会に一切エントリーが無かった
    選手名のリスト) のタプル。
    """
    favorite_matches = find_favorite_player_matches(all_matches, favorite_players)

    unique_matches = []
    seen_ids = set()
    for fav in favorite_players:
        m = favorite_matches.get(fav["name"])
        if m is None or id(m) in seen_ids:
            continue
        seen_ids.add(id(m))
        unique_matches.append(m)

    entered_names = set()
    for m in unique_matches:
        entered_names |= set(m["left_names"]) | set(m["right_names"])
    not_entered = [fav["name"] for fav in favorite_players if fav["name"] not in entered_names]

    return unique_matches, not_entered


def format_favorite_match_line(match, wr_rankings, favorite_names):
    """注目選手が関わる1試合を1行に整形する(決勝結果ダイジェストの
    【注目選手結果】欄用)。ダブルスはペア両名を「／」区切りで表示する。"""
    side = _match_favorite_side(match, favorite_names)
    if side == "right":
        own_names, opp_names, opp_team, won = match["right_names"], match["left_names"], match["left_team"], match["right_win"]
    else:
        own_names, opp_names, opp_team, won = match["left_names"], match["right_names"], match["right_team"], match["left_win"]

    own_display = "／".join(own_names)
    opp_nationality = player_nationality_display(opp_names, opp_team)
    opp_ranked = []
    for n in opp_names:
        rank = wr_rankings.get(_normalize_player_key(n))
        opp_ranked.append(f"{n}（世界{rank}位）" if rank else n)
    opp_display = "／".join(opp_ranked)

    result_text = "勝利" if won else "敗退"
    score = match["score_text"] or "スコア不明"
    return f"・{own_display}：{match['round_event']} {result_text} {score} ({opp_display} / {opp_nationality})"


# ============================================================
# 注目選手 結果速報(専用フォーマット、2026-09-06追加)
# ============================================================
# 細川さん指定の詳細ブロック形式(種目/ラウンド・結果・セット数・各セットの
# 点数・対戦相手(国籍/WR)を1試合ごとに独立したブロックで表示)。
# ダブルスはペア両名を見出し・対戦相手表記の両方で「／」区切り表示する。


def split_round_event(round_event):
    """"1回戦 男子シングルス" のような文字列を (種目, ラウンド) に分割する。
    種目名がCATEGORY_EVENT_LABELSに一致しない場合はラウンド側を空にする。"""
    for label in CATEGORY_EVENT_LABELS:
        if round_event.endswith(label):
            round_part = round_event[: -len(label)].strip()
            return label, (round_part or round_event)
        if round_event.startswith(label):            # 実データは「混合ダブルス 1回戦」の並び(2026-10-08対応)
            return label, round_event[len(label):].strip()
    return round_event, ""


def format_score_from_perspective(games, is_left):
    """ゲームリストを、自分側(is_left)から見た視点で
    (セット数文字列, ゲームごとの得点文字列) に整形する。
    例: is_left=Falseなら左右を入れ替えて「自分-相手」の順にする。"""
    if not games:
        return None, None
    if is_left:
        own_sets = sum(1 for l, r in games if l > r)
        opp_sets = sum(1 for l, r in games if r > l)
        game_scores = ", ".join(f"{l}-{r}" for l, r in games)
    else:
        own_sets = sum(1 for l, r in games if r > l)
        opp_sets = sum(1 for l, r in games if l > r)
        game_scores = ", ".join(f"{r}-{l}" for l, r in games)
    return f"{own_sets}-{opp_sets}", game_scores


def format_favorite_match_block(match, wr_rankings, favorite_names):
    """注目選手が関わる1試合を、細川さん指定の詳細ブロック形式(種目/
    ラウンド・結果・スコア・対戦相手)で整形する。ダブルスは見出し・
    対戦相手表記の両方でペア両名を「／」区切り表示する
    (2026-09-06、個人名単独見出し+重複配信のバグを修正)。"""
    side = _match_favorite_side(match, favorite_names)
    is_left = side != "right"  # "left"または"both"は暫定的に左側を自分側として扱う
    if is_left:
        own_names, opp_names, opp_team, won = match["left_names"], match["right_names"], match["right_team"], match["left_win"]
    else:
        own_names, opp_names, opp_team, won = match["right_names"], match["left_names"], match["left_team"], match["right_win"]

    event_label, round_label = split_round_event(match["round_event"])
    set_score, game_scores = format_score_from_perspective(match.get("games", []), is_left)

    result_mark = "○" if won else "●"
    result_text = "勝利" if won else "敗退"
    result_line = f"{result_mark} {result_text}" + (f"（{set_score}）" if set_score else "")
    score_line = game_scores if game_scores else "不明"

    opp_nationality = player_nationality_display(opp_names, opp_team)
    opp_parts = []
    for n in opp_names:
        rank = wr_rankings.get(_normalize_player_key(n))
        opp_parts.append(f"{n}（世界{rank}位）" if rank else f"{n}（世界—位）")
    opp_display = "／".join(opp_parts) + f"（{opp_nationality}）"

    header = "／".join(own_names)
    return (
        f"**【{header}】**\n"
        f"・種目 / ラウンド：{event_label}（{round_label}）\n"
        f"・結果：{result_line}\n"
        f"・スコア：{score_line}\n"
        f"・対戦相手：{opp_display}"
    )


def build_favorite_players_report_embed(all_matches, wr_rankings):
    """FAVORITE_PLAYERS全員分の結果速報を1つのEmbedにまとめる。ダブルスで
    ペア両名がFAVORITE_PLAYERSに含まれる場合も、同じ試合は1ブロックだけ
    (ペア表記)で出す(2026-09-06、選手ごとの重複配信バグを修正)。
    誰も出場していなければNoneを返す(全員「エントリーなし」の空更新を
    送らないため)。"""
    favorite_names = {fav["name"] for fav in FAVORITE_PLAYERS}
    unique_matches, not_entered = collect_unique_favorite_matches(all_matches, FAVORITE_PLAYERS)
    if not unique_matches:
        return None

    blocks = [format_favorite_match_block(m, wr_rankings, favorite_names) for m in unique_matches]
    blocks.extend(f"**【{name}】**\n・今大会エントリーなし" for name in not_entered)

    separator = "━" * 24
    description = separator + "\n" + "\n\n".join(blocks) + "\n" + separator
    return {
        "title": "🏸 【バドミントン 注目選手 結果速報】",
        "description": description[:4096],
        "color": 0x2C5282,
    }


def build_finals_digest_embed(result, wr_rankings):
    """1大会分の決勝結果ダイジェストEmbedを組み立てる。決勝データが
    1種目も無ければNoneを返す。"""
    finals = extract_final_matches(result["all_matches"])
    if not finals:
        return None

    lines = []

    favorite_names = {fav["name"] for fav in FAVORITE_PLAYERS}
    unique_favorite_matches, _ = collect_unique_favorite_matches(result["all_matches"], FAVORITE_PLAYERS)
    favorite_lines = [
        format_favorite_match_line(m, wr_rankings, favorite_names) for m in unique_favorite_matches
    ]
    if favorite_lines:
        lines.append("**【注目選手結果】**")
        lines.extend(favorite_lines)
        lines.append("－" * 20)

    for event_label in CATEGORY_EVENT_LABELS:
        match = finals.get(event_label)
        if not match:
            continue
        if match["left_win"]:
            winner_names, winner_team = match["left_names"], match["left_team"]
            loser_names, loser_team = match["right_names"], match["right_team"]
        else:
            winner_names, winner_team = match["right_names"], match["right_team"]
            loser_names, loser_team = match["left_names"], match["left_team"]

        lines.append(f"**【{event_label}】**")
        lines.append(f"・優勝：{format_final_side(winner_names, winner_team, wr_rankings)}")
        lines.append(f"・スコア：{match['score_text'] or '不明'}")
        lines.append(f"・準優勝：{format_final_side(loser_names, loser_team, wr_rankings)}")
        if event_label in ("男子シングルス", "女子シングルス") and any(is_japanese_name(n) for n in winner_names):
            lines.append(f"・日本勢結果：{winner_names[0]}（優勝）")
        lines.append("")

    description = "\n".join(lines).strip()
    description += f"\n\n出典: NBA公式（{result['update_date']}更新） / [詳細を見る](<{result['url']}>)"

    return {
        "title": f"🏸 【{result['tournament']}】決勝結果"[:256],
        "description": description[:4096],  # Discord Embed description上限
        "color": 0x744210,
    }


def _embed_chars(e):
    return len(e.get("title", "")) + len(e.get("description", "")) + sum(
        len(f.get("name", "")) + len(f.get("value", "")) for f in e.get("fields", []))


def split_embed_batches(embeds, batch_size=10, max_chars=5500):
    """Discordは1メッセージにつきEmbed10件・合計6000文字までのため、件数と合計文字数の両方で分ける。"""
    batches, cur, cur_chars = [], [], 0
    for e in embeds:
        n = _embed_chars(e)
        if cur and (len(cur) >= batch_size or cur_chars + n > max_chars):
            batches.append(cur)
            cur, cur_chars = [], 0
        cur.append(e)
        cur_chars += n
    if cur:
        batches.append(cur)
    return batches


def send_embeds_to_discord(webhook_url, embeds, batch_size=10):
    if not webhook_url:
        print("[ERROR] DISCORD_WEBHOOK_OSHI が設定されていないため送信をスキップします。")
        return False
    ok = True
    for batch in split_embed_batches(embeds, batch_size):
        try:
            resp = requests.post(webhook_url, json={"embeds": batch}, timeout=REQUEST_TIMEOUT)
            if resp.status_code >= 300:
                print(f"[ERROR] Discord送信に失敗しました(HTTP {resp.status_code}): {resp.text[:300]}")
                ok = False
            else:
                print(f"[OK] Discord送信成功(HTTP {resp.status_code}, {len(batch)}件)")
        except Exception as err:  # noqa: BLE001
            print(f"[ERROR] Discord送信中に例外が発生しました: {err}")
            ok = False
    return ok


EMPTY_DIGEST_POOL = {"matches": [], "summaries": [], "badspi": [], "gnews": [], "nba": []}


def get_time_band(now):
    """JST時刻から配信帯を判定する(2026-09-06、細川さんの指定により追加)。
    - day:     09:00〜22:59 (試合が行われやすい時間帯、15分間隔cronに対応) → 即時配信
    - night:   23:00〜05:59 (深夜〜早朝、ヨーロッパ開催時の試合終了が集中) → 配信せずプール
    - morning: 06:00〜08:59 → 即時配信(かつ、この帯の最初の実行でプールを
               「昨夜のダイジェスト」としてまとめて配信する)
    dayとmorningのどちらも「即時配信モード」だが、プールの有無をチェックする
    処理は両方に共通で入れている(6:00ちょうどの専用cronが遅延・失敗しても、
    次の通常実行で必ずダイジェストが送られるようにするため)。
    """
    hour = now.hour
    if 9 <= hour <= 22:
        return "day"
    if hour == 23 or hour <= 5:
        return "night"
    return "morning"


def build_digest_embeds(pool, now, wr_rankings=None):
    """深夜帯(23:00〜05:59)にプールされた新着を、朝にまとめて1回で配信する
    ためのEmbed群を組み立てる。先頭に見出しEmbedを付け、以降は通常の各
    ビルダーを流用する(配信フォーマットの一貫性を保つため)。"""
    body_embeds = (
        build_badminton_embeds(pool.get("matches", []), now)
        + build_national_summary_embeds(pool.get("summaries", []), now)
        + build_badspi_embeds(pool.get("badspi", []), wr_rankings)
        + build_google_news_badminton_embeds(pool.get("gnews", []), wr_rankings)
        + build_nba_result_embeds(pool.get("nba", []))
    )
    if not body_embeds:
        return []
    header = {
        "title": "🌙 昨夜のバドミントン結果ダイジェスト",
        "description": f"23:00〜{now.strftime('%m/%d')} 05:59 JSTの間に検知した新着 {len(body_embeds)}件をまとめてお届けします。",
        "color": 0x2D3748,
    }
    return [header] + body_embeds


def _run_test_favorite_report_pseudo(webhook):
    """【一時的なテスト専用フック】ダブルス重複配信バグ修正後の表示を
    実際のDiscordチャンネルで確認するための擬似データ送信。
    TEST_FAVORITE_REPORT_PSEUDO=1のときのみ実行。確認完了後は削除する
    前提の使い捨てコード(2026-09-06)。"""
    wr_rankings = {
        _normalize_player_key("黄東萍"): 2,
        _normalize_player_key("アン・セヨン"): 1,
    }
    all_matches = [
        # 渡辺勇大・松友美佐紀ペア(両方ともFAVORITE_PLAYERS)→ペア1ブロックのみになるはず
        {"round_event": "準々決勝 混合ダブルス",
         "left_names": ["馮彦哲", "黄東萍"], "right_names": ["渡辺勇大", "松友美佐紀"],
         "left_team": "(中国)", "right_team": "(NTT東日本)",
         "left_win": False, "right_win": True,
         "games": [(18, 21), (21, 15), (16, 21)]},
        {"round_event": "1回戦 女子シングルス",
         "left_names": ["奥原希望"], "right_names": ["アン・セヨン"],
         "left_team": "(再春館製薬所)", "right_team": "(韓国)",
         "left_win": True, "right_win": False,
         "games": [(21, 12), (21, 14)]},
    ]
    embed = build_favorite_players_report_embed(all_matches, wr_rankings)
    if not embed:
        print("[ERROR] テスト用Embedの生成に失敗しました。")
        sys.exit(1)
    ok = send_embeds_to_discord(webhook, [embed])
    print("[OK] テスト送信成功" if ok else "[ERROR] テスト送信失敗")
    sys.exit(0 if ok else 1)


def main():
    webhook = os.environ.get("DISCORD_WEBHOOK_OSHI")
    if not webhook:
        print("[ERROR] 環境変数 DISCORD_WEBHOOK_OSHI が設定されていません。")
        sys.exit(1)

    if os.environ.get("TEST_FAVORITE_REPORT_PSEUDO") == "1":
        _run_test_favorite_report_pseudo(webhook)
        return  # 上でsys.exit()するため実際には到達しない

    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    band = get_time_band(now)
    print(f"=== 時間帯判定: {band} ({now.strftime('%Y-%m-%d %H:%M')} JST) ===")

    state = load_seen_state()
    state = prune_old_entries(state, now)
    seen = state.setdefault("seen_matches", {})
    seen_badspi = state.setdefault("seen_badspi_urls", {})
    seen_summaries = state.setdefault("seen_national_summaries", {})
    seen_gnews = state.setdefault("seen_gnews_urls", {})
    seen_nba = state.setdefault("seen_nba_result_ids", {})
    pool = state.setdefault("digest_pool", dict(EMPTY_DIGEST_POOL))
    intl_seen = state.setdefault("intl_results_seen", {})
    BH.prune_seen(intl_seen, now)
    for key, default in EMPTY_DIGEST_POOL.items():
        pool.setdefault(key, list(default))

    article_urls = fetch_tournament_article_urls()
    print(f"=== 大会記事: {len(article_urls)}件を巡回します ===")

    new_matches = []
    new_summaries = []
    for url in article_urls:
        tournament_title, lines = fetch_article_content(url)
        if tournament_title is None:
            continue  # 取得失敗、またはS/Jリーグ(実業団)関連記事のため除外済み

        for match in extract_target_player_matches(url, tournament_title, lines):
            key = f"{match['url']}::{match['raw_line']}"
            if key in seen:
                continue
            new_matches.append(match)
            seen[key] = now.isoformat()

        for summary in extract_national_summary_results(lines, now):
            # labelを含めないキーにする(「男子学校対抗」の冒頭サマリーと
            # 「最終成績」の詳細ブラケット末尾サマリーが同一内容で重複する
            # ことを実データで確認したため、内容一致で重複排除する)。
            key = f"{url}::{''.join(summary['summary_lines'])}"
            if key in seen_summaries:
                continue
            summary["tournament"] = tournament_title
            summary["url"] = url
            new_summaries.append(summary)
            seen_summaries[key] = now.isoformat()

    print(f"=== 指定選手の新着試合結果: {len(new_matches)}件 ===")
    for m in new_matches:
        print(f"  [{m['event']}/{m['round']}] {m['tournament']}: {m['winner']} {m['score']} {m['loser']}")

    print(f"=== 全国大会の新着結果サマリー: {len(new_summaries)}件 ===")
    for s in new_summaries:
        print(f"  [{s['tournament']}] {s['label']}: {s['summary_lines']}")

    badspi_articles = fetch_badspi_articles()
    new_badspi_articles = []
    for a in badspi_articles:
        if a["url"] in seen_badspi:
            continue
        new_badspi_articles.append(a)
        seen_badspi[a["url"]] = now.isoformat()

    print(f"=== バド×スピ新着記事: {len(new_badspi_articles)}件 ===")
    for a in new_badspi_articles:
        print(f"  {a['title']}")

    gnews_articles = fetch_google_news_badminton()
    new_gnews_articles = []
    for a in gnews_articles:
        if a["url"] in seen_gnews:
            continue
        new_gnews_articles.append(a)
        seen_gnews[a["url"]] = now.isoformat()

    print(f"=== Google News新着記事: {len(new_gnews_articles)}件 ===")
    for a in new_gnews_articles:
        print(f"  {a['title']}")

    nba_ids = fetch_nba_result_ids()

    # 世界ランキングはstateにキャッシュし、WR_RANKINGS_CACHE_HOURS以内なら
    # 再取得しない(頻繁に変わらない情報のため、実行のたびに5種目分の
    # リクエストを送るのは無駄かつ相手サイトへの負荷になる)。ただし
    # 火曜18:00のチェック時は、BWF公式が火曜午後に更新したばかりの最新
    # ランキングを反映したいため、キャッシュの新旧に関わらず必ず再取得する。
    weekly_check_time = is_weekly_ranking_check_time(now, state)

    wr_cache = state.get("wr_rankings") or {}
    wr_updated_at = wr_cache.get("updated_at")
    wr_stale = True
    if wr_updated_at:
        try:
            wr_stale = (now - datetime.datetime.fromisoformat(wr_updated_at)) > datetime.timedelta(hours=WR_RANKINGS_CACHE_HOURS)
        except ValueError:
            wr_stale = True
    japan_rankings = {}
    wr_by_category = wr_cache.get("by_category") or {}
    if wr_stale or weekly_check_time or not wr_cache.get("data") or not wr_by_category:
        reason = "火曜定期更新チェック" if weekly_check_time else "キャッシュが無い/古い"
        print(f"[INFO] 世界ランキングを再取得します({reason})。")
        wr_rankings, japan_rankings, fetched_by_category = fetch_wr_rankings_detailed()
        if wr_rankings:
            wr_by_category = fetched_by_category
            state["wr_rankings"] = {"updated_at": now.isoformat(), "data": wr_rankings, "by_category": wr_by_category}
        else:
            wr_rankings = wr_cache.get("data", {})  # 取得失敗時は古いキャッシュをそのまま使う
    else:
        wr_rankings = wr_cache.get("data", {})
        print(f"[INFO] 世界ランキングのキャッシュを使用します(更新: {wr_updated_at})。")

    # 大会マスター(BWF公式から補完。同じ大会・年は再利用し、必要なときだけ公式を再検証する)
    meta_service = tournament_master.TournamentMaster(now=now)
    set_tournament_meta(meta_service)

    if weekly_check_time:
        state["last_weekly_ranking_check_date"] = now.strftime("%Y-%m-%d")  # 最後に確認した日(記録用)
        if not japan_rankings:
            print("[WARN] 週次チェックのランキング取得に失敗しました。次回の実行で再確認します。")
        else:
            new_snapshot = build_weekly_ranking_snapshot(japan_rankings)
            if new_snapshot == state.get("last_weekly_ranking_snapshot"):
                print("[INFO] 日本人ランキングに変化がないため(大会が無かった週)、ダイジェスト配信をスキップします。")
            else:
                print("[INFO] 日本人ランキングに変化を検知したため、ダイジェストを配信します。")
                affiliations = fetch_nba_team_affiliations()
                digest_embed = build_weekly_ranking_digest_embed(japan_rankings, affiliations, now)
                if digest_embed and send_embeds_to_discord(webhook, [digest_embed]):
                    state["last_weekly_ranking_snapshot"] = new_snapshot
                    state["last_weekly_ranking_sent_week"] = ranking_week(now)

    # 決勝結果ダイジェスト(2026-09-06追加)は、japan_matchesとは別の観点
    # (「決勝データの有無」)で大会を再チェックする必要があるため、
    # 一度seen_nbaに登録済みの大会でも、seen_finals未登録なら
    # (=まだ決勝ダイジェストを送っていなければ)結果ページを再取得する。
    # 「決勝データが無い(大会継続中)」大会はseen_finalsに登録されないため
    # 毎回リトライされる。もしチェック"試行"件数の方に上限を掛けると、
    # 常に同じ先頭の未完了大会だけを消費し続けて後方の大会に到達できなく
    # なるバグがあった(2026-09-06、本番テストで発見)ため、判定チェック
    # 自体は毎回nba_ids全件に対して行い、実際に「配信する」件数だけを
    # 制限する設計にした(導入時に既存の完了済み大会が一斉に「決勝あり」
    # 判定されてDiscordが荒れるのを避けるため。残りは次回以降の実行で
    # 少しずつ処理される)。
    seen_finals = state.setdefault("seen_finals_digest_ids", {})
    FINALS_DIGEST_PER_RUN_LIMIT = 3

    new_nba_results = []
    finals_digest_sent = []
    for result_id in nba_ids:
        need_japan_check = result_id not in seen_nba
        need_finals_check = result_id not in seen_finals
        if not (need_japan_check or need_finals_check):
            continue

        detail = fetch_nba_result_detail(result_id, wr_rankings, wr_by_category)
        if need_japan_check:
            seen_nba[result_id] = now.isoformat()  # 除外・結果無しでも再取得しないよう既読化
        if detail is None:
            continue

        if need_japan_check:
            new_nba_results.append(detail)

        if need_finals_check and len(finals_digest_sent) < FINALS_DIGEST_PER_RUN_LIMIT:
            finals_embed = build_finals_digest_embed(detail, wr_rankings)
            if finals_embed:
                if send_embeds_to_discord(webhook, [finals_embed]):
                    seen_finals[result_id] = now.isoformat()
                    finals_digest_sent.append(detail["tournament"])
                    print(f"[OK] 決勝結果ダイジェストを配信しました: {detail['tournament']}")
            # 決勝データがまだ無い(大会継続中)場合はseen_finalsに登録せず、
            # 次回以降の実行で再度チェックする。

    print(f"=== NBA公式の新着大会結果: {len(new_nba_results)}件 ===")
    for r in new_nba_results:
        print(f"  [{r['tournament']}] 日本選手関連{len(r['japan_matches'])}試合")

    print(f"=== 決勝結果ダイジェスト配信: {len(finals_digest_sent)}件 ===")
    for t in finals_digest_sent:
        print(f"  {t}")

    had_error = False

    if band == "night":
        # 深夜帯: Discordへは配信せず、プールに積むだけ。
        pool["matches"].extend(new_matches)
        pool["summaries"].extend(new_summaries)
        pool["badspi"].extend(new_badspi_articles)
        pool["gnews"].extend(new_gnews_articles)
        pool["nba"].extend(new_nba_results)
        pooled_total = sum(len(v) for v in pool.values())
        print(f"[INFO] 深夜帯(23:00〜05:59)のためプールに追加しました(今回追加"
              f"{len(new_matches) + len(new_summaries) + len(new_badspi_articles) + len(new_gnews_articles) + len(new_nba_results)}"
              f"件、プール合計{pooled_total}件)。")
    else:
        # day/morning: 通常の即時配信。プールに何か残っていれば
        # (=夜間帯からの繰り越し、または前回ダイジェスト送信の失敗分)
        # 「昨夜のダイジェスト」として先にまとめて送り、プールを空にする。
        pooled_total = sum(len(v) for v in pool.values())
        if pooled_total:
            digest_embeds = build_digest_embeds(pool, now, wr_rankings)
            print(f"=== 昨夜のダイジェストを配信します({pooled_total}件) ===")
            if send_embeds_to_discord(webhook, digest_embeds):
                for key in EMPTY_DIGEST_POOL:
                    pool[key] = []
            else:
                had_error = True
                print("[WARN] ダイジェスト送信に失敗したため、プールは保持し次回リトライします。")

        embeds = (
            build_badminton_embeds(new_matches, now)
            + build_national_summary_embeds(new_summaries, now)
            + build_badspi_embeds(new_badspi_articles, wr_rankings)
            + build_google_news_badminton_embeds(new_gnews_articles, wr_rankings)
            + build_nba_result_embeds(new_nba_results)
        )
        # 試合結果ハンドオフ（ローカルジョブのJSON）は朝の配信にだけ同じメッセージへ追加する。
        # 読めない・古い・未検証などの場合は新規0件として扱い、既存配信は従来どおり送る。
        intl_marks = []
        if band == "morning":
            try:
                handoff_path = os.environ.get("BADMINTON_HANDOFF_PATH", "").strip()
                if handoff_path:
                    intl_embeds, intl_marks, intl_reason = BH.collect_embeds(
                        handoff_path, now, intl_seen, exclude_player=is_target_player)
                else:
                    intl_embeds, intl_reason = [], "no_path"
                if intl_reason != "ok":
                    print(f"[INFO] 試合結果ハンドオフは使用しません（{intl_reason}）。既存配信のみ送ります。")
                embeds = embeds + intl_embeds
            except Exception as err:  # noqa: BLE001 - 新機能の障害で既存配信を止めない
                intl_marks = []
                print(f"[WARN] 試合結果ハンドオフの処理で例外（既存配信は継続）: {type(err).__name__}")
        if embeds:
            if send_embeds_to_discord(webhook, embeds):
                BH.apply_marks(intl_seen, intl_marks, now)  # 送信成功後にのみ既送信として記録
            else:
                had_error = True
        else:
            print("[INFO] 配信対象の新着はありませんでした。")

    if meta_service.dirty:
        tournament_master.save_master(meta_service.master)
    for msg in meta_service.errors:
        print(f"[WARN] 大会マスター: {msg}")
    save_seen_state(state)

    if had_error:
        sys.exit(1)


if __name__ == "__main__":
    main()
