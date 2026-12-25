# -*- coding: utf-8 -*-
"""
ニュース自動配信bot(北本市安全安心情報・地域/主要ニュース・株価/経済ニュース)

30分ごとに実行される想定の「準リアルタイム」配信。前回までに送信済みの記事URL/IDは
state/news_seen.json に記録し、そのURL/IDと重複するものはスキップして
「新しく見つかった記事のみ」を都度Discordへ送信する(株価は都度変動するため
重複排除の対象外で、実行するたびに最新値を送る)。

配信内容(2026-08-26、ローカル/全国を別Webhookに完全分離):
  DISCORD_WEBHOOK_LOCAL  : 北本市安全安心情報(新着) + 埼玉・県央ローカルニュース
  DISCORD_WEBHOOK_NEWS   : 全国・総合主要ニュース(Yahoo!トップピックス)
  DISCORD_WEBHOOK_MARKET : 株価(日経平均/ドル円) + 経済ニュース

ローカル系(あんぜんねっと・埼玉ローカルニュース)と全国系(主要ニュース)は、
1つのDiscordメッセージに混在させず、送信先Webhookも完全に分離している。

情報源:
  - 北本市安全安心情報: あんぜんねっと(https://anzn.net/sp/?11217F&r1=1)
    ※このページはEUC-JPエンコーディングなので明示的にデコードする
  - 埼玉・県央ローカルニュース: Google ニュース検索RSS(個人利用目的)に加え、
    2026-09-06から一次情報源を追加した。「埼玉県」丸ごとの検索だと県全体の
    広域予算ニュースや、埼玉県民が他県で巻き込まれた事故・事件、ドラマの
    ロケ地情報等のノイズが多かったため、北本市・桶川市・鴻巣市・上尾市・
    さいたま市大宮区の市区町村名によるOR検索 + ノイズ除外キーワード
    (is_saitama_local_noise、2026-08-26追加)に変更した。
    2026-09-06追加(LOCAL_DIRECT_RSS_FEEDS): 北本市公式note(自治体一次情報)
    と、地域ニュースメディア「号外NET」の上尾市・桶川市版/鴻巣市・北本市版を
    直接RSS購読で追加した(いずれもYahoo!ニュース非経由・実データで生存確認
    済み)。号外NETは「上尾市・桶川市」「鴻巣市・北本市」で別ドメインの
    サイトに分かれている点に注意(統合ドメインは存在しない)。
  - 主要ニュース(2026-08-28改修): Yahoo!ニュース トップピックスRSSで見出しを
    取得し、各記事のYahoo!ニュース pickupページ(id="uamods-pickup")から
    ペイウォールの無いリード文を抽出する(読売・朝日・毎日・日経等の公式サイト
    直リンクだと有料記事の壁で読めないため、Yahoo!が無料公開している範囲の
    本文のみを情報源にする実データ確認済みの方式)。取得したリード文をGemini
    に渡し、重要トピック4〜6件を選んでカテゴリ分け・3行の事実要約を生成する
    (本文に無い情報は補わない)。長期国債先物(10年国債先物)はマーケット
    情報の一部として扱うのが適切なため、fetch_culture_news.pyから移管し
    ここ(#webhook_market)で配信する。
  - 経済ニュース(2026-08-26改修): Yahoo!ニュースの「business」カテゴリRSSは
    自動車カスタム系メディア(VAGUE/Auto Messe Web/WEB CARTOP等)やライフスタイル
    コラムが大量混入する(実データで確認済み)ため廃止。経済特化のGoogle News RSS
    検索(site:指定、ECONOMY_NEWS_QUERIES参照)に切り替えた。reuters.com/
    bloomberg.co.jpは直接のsite:検索だと0件になる組み合わせが多かったため、
    実際にヒットが確認できたクエリ(reuters.com/markets/japan配下限定、
    ブルームバーグはsite:指定なしの固有名詞検索)を採用している。
    さらに、site:検索だけでは除外しきれない自動車趣味記事等を弾くため、
    ECONOMY_NEWS_BLACKLISTによるタイトルベースの除外フィルタも併用する。
    2026-09-06追加: 東洋経済オンラインの公式RSS(TOYOKEIZAI_RSS)を直接購読
    で追加した(無料・本文リードあり、実データで生存確認済み)。ただしこの
    フィードは経済専門カテゴリ別ではなく東洋経済オンライン全体の最新記事
    フィード(レシピ・高校野球・書評等を含む)であることが本番実行で判明
    したため、site:検索を使わない緩いクエリと同じFINANCE_REQUIRED_KEYWORDS
    必須フィルタ(is_finance_relevant)+ECONOMY_NEWS_BLACKLISTの両方を適用
    する。
  - 日経平均株価: Yahoo!ファイナンスの銘柄ページに埋め込まれたJSONを抽出
  - ドル円: open.er-api.com(無料・APIキー不要の為替レートAPI)
  - 日経CNBC: 2026-09-22、scripts/fetch_nikkei_cnbc_digest.py(要約付き・新着全件を
    別ワークフローで配信)に分離統合した。このスクリプトからは削除済み。

環境変数:
  DISCORD_WEBHOOK_LOCAL  (必須)
  DISCORD_WEBHOOK_NEWS   (必須)
  DISCORD_WEBHOOK_MARKET (必須)
  GEMINI_API_KEY         (必須。主要ニュースの要約生成用)
"""
import datetime
import difflib
import hashlib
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
import atomic_io

import market_news_curation
import discord_style
import kitamoto_origin
import local_news_filter
import mastodon_anzn
import gemini_budget
import gemini_guard
import news_alerts

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0 Safari/537.36"
)
REQUEST_TIMEOUT = 15
DISCORD_CHUNK_LIMIT = 1900  # Discordの2000文字制限に対する安全マージン
GEMINI_MODEL_NAME = "gemini-3.6-flash"
NATIONAL_NEWS_CANDIDATE_LIMIT = 15  # Geminiに渡す候補記事数(本文取得コスト対策)
NATIONAL_NEWS_BODY_MAX_CHARS = 1500  # 1記事あたり本文リード文の上限文字数

ANZN_URL = "https://anzn.net/sp/?11217F&r1=1"

# 「埼玉県」丸ごとでの検索は、県全体の広域予算ニュースや、埼玉県民が他県で
# 巻き込まれた事故・事件、ドラマのロケ地情報等のノイズが多かったため、
# 北本市を中心とした生活圏(県央エリア)の市区町村名だけをOR検索する
# クエリに変更した(2026-08-26)。
# 2026-10-06: #webhook_local は「北本・鴻巣・桶川周辺で地元の会話材料になるニュース」にする。
# 検索は中心3市と生活圏(周辺市)を分け、さいたま市(大宮区)は外した。選別は local_news_filter.py。
SAITAMA_LOCAL_AREAS = ["北本市", "桶川市", "鴻巣市"]
SAITAMA_NEARBY_AREAS = ["上尾市", "久喜市", "伊奈町", "蓮田市", "加須市", "白岡市"]

# 2026-09-06追加: Google News検索の補完として、一次情報源・地域専門メディアの
# RSSを直接購読する。北本市公式noteは自治体の一次情報(広報・イベント)、
# 号外NETは地元密着の開店・イベント速報が中心で、いずれもYahoo!ニュース
# 転載ではない。号外NETは「上尾市・桶川市」版と「鴻巣市・北本市」版で
# ドメインが分かれている(統合ドメインは存在しないことを実データで確認済み。
# 細川さんから提示された統合ドメイン案は404/未登録サブドメインだったため、
# 正しい個別ドメインに差し替えている)。
KITAMOTO_NOTE_RSS = "https://kitamoto-city.note.jp/rss"
GOGUYNET_AGEO_OKEGAWA_RSS = "https://ageo-okegawa.goguynet.jp/feed/"
GOGUYNET_KOUNOSU_KITAMOTO_RSS = "https://kounosu-kitamoto.goguynet.jp/feed/"
LOCAL_DIRECT_RSS_FEEDS = [
    KITAMOTO_NOTE_RSS,
    GOGUYNET_AGEO_OKEGAWA_RSS,
    GOGUYNET_KOUNOSU_KITAMOTO_RSS,
]


def _build_saitama_local_rss_url(areas=None):
    query = "(" + " OR ".join(areas or SAITAMA_LOCAL_AREAS) + ") when:1d"
    q = urllib.parse.quote(query)
    return f"https://news.google.com/rss/search?q={q}&hl=ja&gl=JP&ceid=JP:ja"


GOOGLE_NEWS_SAITAMA_RSS = _build_saitama_local_rss_url()
GOOGLE_NEWS_NEARBY_RSS = _build_saitama_local_rss_url(SAITAMA_NEARBY_AREAS)
# 2026-10-06: 北本ゆかり型(台帳の人物名で検索。台帳が空ならNone)。判定は kitamoto_origin.py
GOOGLE_NEWS_ORIGIN_RSS = kitamoto_origin.search_url()
# 2026-10-07: 北本市行政の問題(不祥事・事務ミス・返還・謝罪等)。報道タイトルに「北本市」が無いこともあるため
# 『北本市』×問題語の検索でも拾う(判定は local_news_filter.is_admin_issue。検索に出ただけでは採用しない)
ADMIN_ISSUE_TERMS = ["懲戒処分", "不祥事", "不適切", "ミス", "誤り", "誤通知", "返還", "謝罪", "再発防止", "過大", "未徴収", "情報漏えい",
                     "公印", "公文書"]
GOOGLE_NEWS_ADMIN_RSS = ("https://news.google.com/rss/search?q=" + urllib.parse.quote(
    '"北本市" (' + " OR ".join(ADMIN_ISSUE_TERMS) + ") when:3d") + "&hl=ja&gl=JP&ceid=JP:ja")

# 上記のOR検索だけでは除外しきれない広域政治・予算ニュースや、地域名の
# 偶然の一致(例: 「北本市の男性が(他県)で事故」のような他県発の事件・事故に
# 埼玉県央の居住者が巻き込まれただけの記事)を弾くための追加フィルタ。
SAITAMA_NOISE_KEYWORDS = [
    "予算案", "補正予算", "当初予算", "県議会", "県知事", "県政",
    "ロケ地", "撮影地", "撮影スポット", "聖地巡礼",
]
SAITAMA_INCIDENT_KEYWORDS = ["死亡", "死去", "事故", "事件", "逮捕", "重体", "重傷", "遺体", "行方不明"]
# 県央エリア以外の主要地名(これらと事件・事故キーワードが同時に出てくる場合、
# 「埼玉県央の住民が他県で事故等に遭った」という実質県外ニュースとみなして除外する)
NON_LOCAL_PLACE_HINTS = [
    "伊豆", "静岡", "山梨", "長野", "新潟", "群馬", "栃木", "茨城",
    "千葉", "東京", "神奈川", "北海道", "沖縄", "大阪", "京都", "兵庫",
    "福岡", "愛知", "岐阜", "三重", "滋賀", "奈良", "和歌山",
]


def is_saitama_local_noise(title):
    """埼玉地域ニュースの候補記事のうち、県央の生活圏ニュースとして
    ふさわしくないもの(広域政治・予算ニュース、他県で起きた事故・事件に
    県央住民が巻き込まれただけの記事、ドラマのロケ地情報等)をTrueで返す。
    """
    if any(kw in title for kw in SAITAMA_NOISE_KEYWORDS):
        return True
    if any(kw in title for kw in SAITAMA_INCIDENT_KEYWORDS) and \
            any(place in title for place in NON_LOCAL_PLACE_HINTS):
        return True
    return False


YAHOO_TOP_PICKS_RSS = "https://news.yahoo.co.jp/rss/topics/top-picks.xml"
# 2026-09-26(N4): トップピックスは8件しかなく、実行間隔の間に丸ごと入れ替わって取りこぼしていた
# ため、カテゴリ別の「国内」「国際」を候補に追加する(トップピックスを優先し、URL重複は除去)。
YAHOO_CATEGORY_RSS = [
    "https://news.yahoo.co.jp/rss/topics/domestic.xml",
    "https://news.yahoo.co.jp/rss/topics/world.xml",
]
YAHOO_FINANCE_NIKKEI225_URL = "https://finance.yahoo.co.jp/quote/998407.O"
EXCHANGE_RATE_API_URL = "https://open.er-api.com/v6/latest/USD"

# 経済ニュース(#webhook_market向け)の取得元。実際にGoogle News RSS検索で
# ヒット件数・記事の質を確認した上で採用したクエリのみを列挙している
# (reuters.com/bloomberg.co.jpへのsite:検索は、キーワードとの組み合わせに
# よって0件になることが多く実データで確認できた組み合わせのみ採用した)。
ECONOMY_NEWS_QUERIES = [
    "site:nikkei.com 市場",
    "site:nikkei.com 企業",
    "site:finance.yahoo.co.jp 株式市場",
    "site:reuters.com/markets/japan",
    "ブルームバーグ 日本 経済",
]

# 2026-09-06追加: 東洋経済オンライン公式RSS(直接購読)。無料・本文リードあり
# であることを実データで確認済み。
TOYOKEIZAI_RSS = "https://toyokeizai.net/list/feed/rss"

# 経済ニュースのタイトルに以下が含まれる場合は、site:検索だけでは除外し
# きれない自動車趣味記事・ライフスタイルコラム等とみなして即座に除外する。
ECONOMY_NEWS_BLACKLIST = [
    "カスタム", "エアロ", "試乗", "ワンオフ", "ポルシェ", "セレナ",
    "デコトラ", "愛車", "年金一覧表", "草ボーボー", "散歩ガイド",
]

# site:指定なしの緩いクエリ(ブルームバーグ等、site:検索だと0件になるため
# 固有名詞ベースの検索を使わざるを得ないもの)は、稀に市況と無関係な
# ライフスタイルコラム等を拾うことが実データで確認できた(例:「60歳は
# 高齢なのか？老いない日本のロックスターが打ち破る固定観念」)。そのため
# site:検索を使わないクエリの結果に限り、以下のいずれかを含む記事のみ
# 経済ニュースとして許可する追加フィルタをかける。
FINANCE_REQUIRED_KEYWORDS = [
    "市況", "日経平均", "株式", "株価", "円", "債券", "金利", "決算", "業績",
    "相場", "為替", "GDP", "インフレ", "利上げ", "利下げ", "日銀", "FRB", "市場",
]


# 2026-09-25追加: 鮮度フィルタ。Google News検索は新しい順ではなく関連度順で返すため、
# 以下のクエリは実データで上位10件の大半が数か月〜数年前の記事だった
# (Reuters: 2020〜2022年の記事が8/10件、site:reuters.com/markets/japan に when:7d を
# 付けると0件=直近の記事が1本も索引されていない。ブルームバーグ: 半年前の記事が混入)。
# 既送信stateは14日で掃除されるうえ、検索結果100件の中で表示される記事が入れ替わるため、
# 古い記事が「未送信=新着」として何度も配信されていた。この2クエリに限り、公開日時が
# ECONOMY_NEWS_MAX_AGE_HOURS より古い記事を候補から外す(日時不明の記事は従来どおり残す)。
# 土日をまたぐ金曜夜→月曜朝(約60時間)でも落とさないよう72時間とした。
ECONOMY_NEWS_MAX_AGE_HOURS = 72
ECONOMY_NEWS_FRESHNESS_QUERIES = {
    "site:reuters.com/markets/japan",
    "ブルームバーグ 日本 経済",
}


def is_stale_economy_item(item, query, now_utc):
    """鮮度フィルタ対象クエリの記事で、公開日時が上限より古ければTrue。"""
    if query not in ECONOMY_NEWS_FRESHNESS_QUERIES or not item.get("published_at"):
        return False
    published = datetime.datetime.fromisoformat(item["published_at"])
    return now_utc - published > datetime.timedelta(hours=ECONOMY_NEWS_MAX_AGE_HOURS)


def is_economy_news_blacklisted(title):
    return any(kw in title for kw in ECONOMY_NEWS_BLACKLIST)


def is_finance_relevant(title, query):
    """site:検索を使わない緩いクエリの結果にのみ、金融キーワード必須の
    追加フィルタを適用する(site:検索は情報源自体が経済専門メディアの
    ため、このフィルタは不要かつ過剰除外のリスクがある)。
    """
    if query.startswith("site:"):
        return True
    return any(kw in title for kw in FINANCE_REQUIRED_KEYWORDS)

# 米国株価指数(株探・米国株版。サーバーサイドレンダリングで静的HTMLから
# 取得可能なことを実際に確認済み)。日経取引終了後(夜間)の表示に使う。
KABUTAN_US_INDICES = [
    {"label": "NYダウ", "url": "https://us.kabutan.jp/indexes/%5EDJI"},
    {"label": "S&P500", "url": "https://us.kabutan.jp/indexes/%5ESPX"},
    {"label": "NASDAQ総合", "url": "https://us.kabutan.jp/indexes/%5EIXIC"},
    {"label": "SOX半導体指数", "url": "https://us.kabutan.jp/indexes/%5ESOX"},
]

# 先物・コモディティ(2026-08-28、細川さんの指定によりyfinance採用)。
# WTI原油先物・金先物は静的な日本語サイトで信頼できる取得元が見つからず
# 長らく未実装だったが、yfinance(Yahoo Financeの非公式無料API・APIキー
# 不要)経由で取得できることを実際に確認できたため切り替えた。日経先物は
# NK=Fが廃止銘柄で取得不可、NIY=F(Yahoo Finance上のCME日経225先物)なら
# 実データで取得できることを確認済み。
FUTURES_TICKERS = {
    "WTI原油先物": "CL=F",
    "金先物": "GC=F",
    "コーヒー先物": "KC=F",  # ICE Coffee C(アラビカ種)。単位はセント/lb
    "ダウ先物": "YM=F",
    "S&P500先物": "ES=F",
    "ナスダック先物": "NQ=F",
    "日経平均先物": "NIY=F",
}
# yfinance上の単位が分かりにくい銘柄だけ、表示に単位を付ける。
FUTURES_UNITS = {
    "コーヒー先物": "セント/lb",
}

# 2026-09-14追加: 主要株価指数がスクレイピング先(Yahoo!ファイナンス/株探)
# の失敗時に「取得できませんでした」のまま空欄になる不具合の修正用。
# yfinanceのhistory(daily)は取引時間外でも直近の確定終値(前営業日終値)を
# 返すため、スクレイピングが失敗した場合のフォールバック取得元として使う。
YF_FALLBACK_TICKERS = {
    "日経平均株価": "^N225",
    "NYダウ": "^DJI",
    "S&P500": "^GSPC",
    "NASDAQ総合": "^IXIC",
    "SOX半導体指数": "^SOX",
}


def fetch_index_with_fallback(label, primary_fetch_fn):
    """スクレイピング(primary_fetch_fn)を先に試し、失敗したらyfinanceの
    確定終値(前営業日終値)にフォールバックする。フォールバック使用時は
    is_fallback=Trueを立てて返し、表示側で「(前営業日終値)」等を明記できる
    ようにする。両方失敗した場合のみNoneを返す。
    """
    data = primary_fetch_fn()
    if data:
        return data, False

    symbol = YF_FALLBACK_TICKERS.get(label)
    if not symbol:
        return None, False
    quote = fetch_yf_quote(symbol)
    if not quote:
        return None, False
    print(f"[INFO] {label}: スクレイピング失敗のためyfinance({symbol})の確定終値にフォールバックしました。")
    return {
        "price": f"{quote['price']:,.2f}",
        "change": f"{quote['change']:+.2f}",
        "change_rate": f"{quote['change_rate']:+.2f}",
    }, True


# 日経の取引時間中(9:00〜15:30 JST、平日)かどうかで、表示する先物・指数の
# セットを切り替える(細川さん指定の構成)。
NIKKEI_TRADING_START = datetime.time(9, 0)
NIKKEI_TRADING_END = datetime.time(15, 30)


def is_nikkei_trading_hours(now):
    """日経平均の取引時間中(平日9:00〜15:30 JST)かどうかを判定する。
    祝日カレンダーまでは考慮しない(平日判定のみの簡易版)。
    """
    if now.weekday() >= 5:  # 土日
        return False
    return NIKKEI_TRADING_START <= now.time() < NIKKEI_TRADING_END


# 米国市場(NYSE/NASDAQ)の通常取引時間はJSTで夜間〜未明帯になる。サマータイム
# (EDT)とウィンター(EST)で1時間ずれるが、祝日カレンダー同様に厳密な判定は
# 行わず簡易的にEDT側(22:30〜05:00 JST)を採用する(2026-09-14、朝7時台に
# 「取得できませんでした」となる不具合の修正で追加。この時間帯外なら
# 株探の値は前営業日終値とみなして表示にその旨を明記する)。
US_TRADING_START = datetime.time(22, 30)
US_TRADING_END = datetime.time(5, 0)


def is_us_trading_hours(now):
    """米国株式市場の取引時間中(目安、平日22:30〜翌5:00 JST)かどうかを判定する。"""
    t = now.time()
    if t >= US_TRADING_START:
        return now.weekday() < 5  # 月〜金の夜(取引開始日基準)
    if t < US_TRADING_END:
        return now.weekday() != 5  # 日本時間の土曜未明 = 米国はまだ金曜夜なので取引中
    return False


def fetch_yf_quote(symbol):
    """yfinance(Yahoo Financeの非公式API、APIキー不要・無料)で直近の
    終値と前日比を取得する。ネットワーク先が外部サービスのため失敗しうる。
    取得できなければNoneを返し、推測で埋めない。

    period="5d"は通常の連休(土日+祝日1日程度)なら直近2営業日分の
    ローソク足を含むが、年末年始等の連休や一時的なデータ欠損で
    2本に満たないケースに備え、その場合は period="1mo" で再取得する
    (2026-09-14、休場時間帯に「取得できませんでした」となる不具合の
    修正で追加。単一のperiod指定だけに頼らず代替の取得幅を試すことで、
    直近ローソク足の終値を極力空欄にしない)。
    """
    try:
        import yfinance as yf
        ticker = yf.Ticker(symbol)
        hist = ticker.history(period="5d")
        if hist.empty or len(hist) < 2:
            hist = ticker.history(period="1mo")
        if hist.empty or len(hist) < 2:
            print(f"[WARN] yfinanceで{symbol}のデータが取得できませんでした。")
            return None
        price = float(hist.iloc[-1]["Close"])
        prev_close = float(hist.iloc[-2]["Close"])
        change = price - prev_close
        change_rate = (change / prev_close * 100) if prev_close else 0.0
        return {"price": price, "change": change, "change_rate": change_rate}
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] yfinance取得に失敗しました({symbol}): {err}")
        return None


def format_yf_line(label, symbol):
    quote = fetch_yf_quote(symbol)
    if not quote:
        return f"- {label}: 取得できませんでした"
    arrow = "🔺" if quote["change"] >= 0 else "🔻"
    unit = FUTURES_UNITS.get(label, "")
    price_text = f"{quote['price']:,.2f}{unit}"
    return (f"- {label}: **{price_text}** {arrow} "
            f"{quote['change']:+.2f} ({quote['change_rate']:+.2f}%)")

# 重複排除に使う「見た記事」の記録先。取得件数を少し多めに見ておき、
# 30分間隔のポーリングで新着を取りこぼしにくくする。
ANZN_ITEM_LIMIT = 10
RSS_ITEM_LIMIT = 10
# 2026-10-07: 地域ニュース(Google News検索: core/nearby/ゆかり型/行政問題)の候補取得数。
# 1日窓でも core 13件・nearby 34件ほどあり、10件では11件目以降がフィルター前に落ちていた。
# 経済・全国ニュース・直接フィードは従来の RSS_ITEM_LIMIT のまま(配信内容を変えないため分けている)。
LOCAL_RSS_ITEM_LIMIT = 30

STATE_PATH = "state/news_seen.json"
STATE_RETENTION_DAYS = 14  # 古い記録は掃除して肥大化を防ぐ

# MLB・メジャーリーグ関連のニュースは、細川さんの指示により配信対象から完全に除外する
# (#webhook_news にも #webhook_sports_culture にも流さず、その場で捨てる)。
# NPB(日本のプロ野球)は対象外 ── 順位表・試合結果は別ワークフローで継続配信する。
MLB_EXCLUDE_KEYWORDS = [
    "MLB", "ＭＬＢ", "メジャーリーグ", "大リーグ", "メジャー移籍", "メジャー挑戦", "メジャー契約",
    "大谷翔平", "ドジャース", "ヤンキース", "レッドソックス", "パドレス",
    "エンゼルス", "カブス", "メッツ", "ワールドシリーズ", "ナ・リーグ", "ア・リーグ",
    "山本由伸", "ダルビッシュ", "鈴木誠也", "吉田正尚", "今永昇太", "菊池雄星",
]


def is_mlb_related(title):
    return any(kw in title for kw in MLB_EXCLUDE_KEYWORDS)


# 一般ニュースフィード(Yahoo!トップピックス等)にスポーツ記事が混入した場合、
# #webhook_news ではなく #webhook_sports_culture へ振り分けるためのキーワード。
# タイトルにこれらの語が含まれていれば「スポーツニュース」とみなす。
# ※ MLB / 大谷翔平 は上の MLB_EXCLUDE_KEYWORDS 側で先に弾かれるためここには置かない。
SPORTS_KEYWORDS = [
    "野球", "プロ野球", "セ・リーグ", "パ・リーグ", "甲子園",
    "西武", "日本ハム", "ドーム", "1軍", "2軍", "内野手", "外野手", "投手",
    "負傷交代", "スタメン", "先発", "本塁打", "打点", "防御率",
    "阪神", "巨人", "読売ジャイアンツ", "ロッテ", "ソフトバンク", "楽天イーグルス",
    "オリックス", "DeNA", "ベイスターズ", "ヤクルト", "広島東洋カープ", "中日ドラゴンズ",
    "Jリーグ", "サッカー", "J1", "J2", "バドミントン", "F1", "MotoGP", "モータースポーツ",
    # 2026-10-29: 少年・高校の競技と、埼玉の地元チーム名を追加(「野球」「サッカー」の部分一致で漏れていた分)
    "少年野球", "少年サッカー", "高校野球", "高校サッカー", "浦和ビッグウェイブ", "浦和レッズ",
    "ベルマーレ", "アルビレックス", "ブラウブリッツ",
]


def is_sports_related(title):
    return any(kw in title for kw in SPORTS_KEYWORDS)


# ============================================================
# 既送信記事の状態管理(state/news_seen.json)
# ============================================================

def normalize_url(url):
    """記事URLの重複判定キーを正規化する(2026-09-13追加)。

    クエリパラメータ(utm_source等のトラッキングパラメータ含む)とフラグメントを
    除去し、scheme+netloc+pathだけのベースURLに揃えることで、同じ記事が
    パラメータ違いのURLで複数回取得されても「同一記事」と判定できるようにする。
    Discordへ実際に投稿するリンク(item["url"])自体は書き換えず、重複判定の
    キーとしてのみこの正規化後の値を使う。
    """
    if not url:
        return url
    try:
        parts = urllib.parse.urlsplit(url)
        # 2026-10-13: http/https・ホスト名の大文字小文字・末尾スラッシュの違いを同一記事とみなす
        scheme = "https" if parts.scheme in ("http", "https") else parts.scheme
        path = parts.path.rstrip("/") if parts.path not in ("", "/") else parts.path
        return urllib.parse.urlunsplit((scheme, parts.netloc.lower(), path, "", ""))
    except ValueError:
        return url


class StateCorruptError(Exception):
    """既送信記録(news_seen.json)が壊れている。空として扱うと全件を再送するため、送信せず停止する。"""


def migrate_url_keys(state):
    """http:// で保存された既送信キーを normalize_url() の形へ移す(既存のhttps記録があれば残す)。"""
    for key in [k for k in state if k.startswith("http://")]:
        canon = normalize_url(key)
        if canon not in state:
            state[canon] = state[key]
        del state[key]
    return state


def load_seen_state():
    if not os.path.exists(STATE_PATH):
        return {}
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            data = json.load(f)
    except (json.JSONDecodeError, OSError) as err:
        raise StateCorruptError(f"{STATE_PATH} を読み込めません: {err}") from err
    if not isinstance(data, dict):
        raise StateCorruptError(f"{STATE_PATH} の形式が想定外です(dictではありません)")
    return migrate_url_keys(data)


def save_seen_state(state):
    os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
    atomic_io.write_json_atomic(STATE_PATH, state, ensure_ascii=False, indent=2, sort_keys=True)


def parse_seen_at(value):
    """既送信記録の日時を aware な datetime にする。解析できなければ None。

    値は ISO 8601 文字列(末尾に「|投稿ID」が付くことがある)。タイムゾーンの無い値は JST とみなす。
    """
    if not isinstance(value, str):
        return None
    try:
        parsed = datetime.datetime.fromisoformat(value.split("|", 1)[0])
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=JST_TZ)
    return parsed


def prune_old_entries(state, now):
    """STATE_RETENTION_DAYS より古い既送信記録を削除し、残った state を返す。

    2026-10-29: 全項目を文字列として比較していたため、整数の管理項目(_gemini_budget:YYYY-MM-DD)で
    TypeError となり実行が止まった。以下の方針に変更する。
      - "_" で始まるキーは管理項目(カーソル・アラート時刻・予算カウンタ等)なので触らない。
      - 日時として解析できる既送信記録だけ、期限(タイムゾーン込みの時刻比較)で判定する。
      - 解析できない値は「送信済みか分からない」ので削除しない(削除すると再配信につながるため)。件数を表示する。
    """
    cutoff = now - datetime.timedelta(days=STATE_RETENTION_DAYS)
    kept = {}
    removed = 0
    unparsed = []
    for key, value in state.items():
        if key.startswith("_"):
            kept[key] = value
            continue
        seen_at = parse_seen_at(value)
        if seen_at is None:
            kept[key] = value
            unparsed.append(key)
        elif seen_at >= cutoff:
            kept[key] = value
        else:
            removed += 1
    if removed:
        print(f"[INFO] 既送信記録を{removed}件削除しました({STATE_RETENTION_DAYS}日より古いもの)")
    if unparsed:
        print(f"[WARN] 日時として解析できない既送信記録を{len(unparsed)}件残しました(再配信防止のため削除しない)")
    return kept


def dedupe_new_items(items, key_field, state, now):
    """
    itemsのうちstateに無いもの(=未送信)だけを残して返す。
    stateには副作用として今回分のキーを書き込む(呼び出し側でsave_seen_stateすること)。
    key_fieldが"url"の場合はnormalize_url()でクエリパラメータ・フラグメントを
    除去した値をキーにする(同一記事がパラメータ違いのURLで再取得されても
    重複と判定できるようにするため、2026-09-13追加)。
    """
    new_items = []
    for item in items:
        raw_key = item.get(key_field)
        if not raw_key:
            # URL等が取れない項目は重複判定できないため、常に「新着」として扱う
            new_items.append(item)
            continue
        key = normalize_url(raw_key) if key_field == "url" else raw_key
        if key in state:
            continue
        state[key] = now.isoformat()
        new_items.append(item)
    return new_items


# ============================================================
# 北本市安全安心情報(あんぜんねっと)
# ============================================================

ANZN_HEADERS = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
    "Referer": "https://anzn.net/",
}


# 直近のfetch_anzn_new_arrivals()が取得に成功したか(防災まとめで「取得失敗」と
# 「該当なし」を区別するため。2026-09-26追加)。
ANZN_LAST_FETCH_OK = None


def anzn_via_mac():
    """ANZN_SOURCE=mac のとき、あんぜんねっとは自宅Mac(scripts/anzn_local.py)から配信し、
    このスクリプト(GitHub Actions)では取得しない(2026-09-26追加。未設定なら従来どおり)。"""
    return os.environ.get("ANZN_SOURCE", "").strip().lower() == "mac"


ANZN_RETRY_WAITS = (5, 15)  # 一時的な5xx・タイムアウト時の再試行間隔(秒)。2026-11-20: HTTP 500が1回で済まず代替経路に落ちていたため追加


def _anzn_get_with_retry(waits=ANZN_RETRY_WAITS):
    """あんぜんねっと本体を取得する。5xx・タイムアウト・接続エラーだけ再試行し、403/404などは即失敗にする
    (IPブロックは待っても直らないため、待ち時間を無駄にしない)。最大 len(waits)+1 回。"""
    for attempt in range(len(waits) + 1):
        try:
            resp = requests.get(ANZN_URL, headers=ANZN_HEADERS, timeout=REQUEST_TIMEOUT)
            if resp.status_code < 500:
                return resp  # 200 はもちろん 4xx も呼び出し側の raise_for_status に任せる
            err = requests.HTTPError(f"{resp.status_code} Server Error: {resp.reason} for url: {ANZN_URL}")
        except (requests.Timeout, requests.ConnectionError) as e:
            err = e
        if attempt == len(waits):
            raise err
        print(f"[WARN] あんぜんねっと取得の一時エラー(再試行 {attempt + 1}/{len(waits)}): {news_alerts.short_error(err)}")
        time.sleep(waits[attempt])


def fetch_anzn_new_arrivals(limit=ANZN_ITEM_LIMIT):
    """あんぜんねっとの新着(鴻巣市・桶川市・北本市の消防出動情報等)を取得する。
    2026-09-06: GitHub ActionsのIPから403(ローカル環境からは200)になる事象を
    確認したため、ブラウザ相当のAccept/Accept-Language/Refererヘッダーを
    追加して再検証した(coffee-station.jp等と同様、クラウドIP自体をブロック
    している場合はヘッダーでは回避できない可能性が高いが、まず試す)。
    2026-11-20: 5xx・タイムアウトは _anzn_get_with_retry で再試行してから失敗扱いにする。
    """
    global ANZN_LAST_FETCH_OK
    ANZN_LAST_FETCH_OK = False
    try:
        resp = _anzn_get_with_retry()
        resp.raise_for_status()
        # ページのmeta charsetがEUC-JPなので明示的にデコードする
        html = resp.content.decode("euc-jp", errors="replace")
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] あんぜんねっとの取得に失敗しました: {news_alerts.redact(err)}")   # Webhook URL等を伏せてログに出す(2026-10-11)
        # 2026-11-24: 取得側のHTTP 5xx(サーバー側の一時障害)は、連続2回失敗したときだけ通知する(Gemini 503と同じ扱い)
        kind = "anzn_fetch:http5xx" if re.search(r"\b5\d\d\b", str(err)) else "anzn_fetch"
        news_alerts.record(kind, "local", "あんぜんねっと(北本市安全安心情報)",
                           f"取得失敗 {news_alerts.short_error(err)}",
                           ("本体は未取得 → 公式Mastodonで代替確認(地域ニュースは継続)" if anzn_via_mac()
                            else "一部スキップ(安全安心情報の新着を取得できず/地域ニュースは継続)"))
        return []

    # 2026-11-20: 解析の失敗(HTML変更など)も「取得失敗」扱いにする。例外で止まると代替経路(Mastodon)が動かないため。
    try:
        items = _parse_anzn_blocks(html, limit)
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] あんぜんねっとの解析に失敗しました: {news_alerts.redact(err)}")
        news_alerts.record("anzn_fetch", "local", "あんぜんねっと(北本市安全安心情報)",
                           f"解析失敗 {news_alerts.short_error(err)}",
                           ("本体は未取得 → 公式Mastodonで代替確認(地域ニュースは継続)" if anzn_via_mac()
                            else "一部スキップ(安全安心情報の新着を取得できず/地域ニュースは継続)"))
        return []
    ANZN_LAST_FETCH_OK = True
    return items


def _parse_anzn_blocks(html, limit):
    soup = BeautifulSoup(html, "html.parser")
    items = []
    for block in soup.select('div[data-role="collapsible"]')[:limit]:
        h3 = block.find("h3")
        if not h3:
            continue
        small_tags = h3.find_all("small")
        datetime_text = small_tags[0].get_text(strip=True) if len(small_tags) > 0 else ""
        city_text = small_tags[1].get_text(strip=True) if len(small_tags) > 1 else ""

        # h3内、small/img以外のテキスト(種別・場所)を抽出
        for tag in h3.find_all(["small", "img"]):
            tag.extract()
        summary_text = h3.get_text(" ", strip=True)

        permalink_tag = block.select_one("a.cPLnk")
        permalink = permalink_tag["href"] if permalink_tag and permalink_tag.has_attr("href") else ""

        items.append({
            "datetime": datetime_text,
            "city": city_text,
            "summary": summary_text,
            "url": permalink,
        })
    return items


# ============================================================
# RSSフィード(Google News / Yahoo!ニュース)
# ============================================================

def format_published_jst(entry):
    """feedparserのエントリから公開日時を取得し、JSTの "MM/DD HH:MM" 形式で返す。
    取得できない場合(フィード側に日時情報が無い等)は "-" を返す。
    """
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if not parsed:
        return "-"
    try:
        dt_utc = datetime.datetime(*parsed[:6], tzinfo=datetime.timezone.utc)
    except (TypeError, ValueError):
        return "-"
    dt_jst = dt_utc.astimezone(datetime.timezone(datetime.timedelta(hours=9)))
    return dt_jst.strftime("%m/%d %H:%M")


def published_at_iso(entry):
    """feedparserのエントリの公開日時をUTCのISO形式で返す(年を含む。取得不可ならNone)。
    表示用の format_published_jst() は年を落とすため、鮮度判定にはこちらを使う。
    """
    parsed = entry.get("published_parsed") or entry.get("updated_parsed")
    if not parsed:
        return None
    try:
        return datetime.datetime(*parsed[:6], tzinfo=datetime.timezone.utc).isoformat()
    except (TypeError, ValueError):
        return None


def fetch_rss_items(url, limit=RSS_ITEM_LIMIT):
    try:
        feed = feedparser.parse(url)
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] RSS取得に失敗しました({url}): {err}")
        return []

    items = []
    for entry in feed.entries[:limit]:
        items.append({
            "title": entry.get("title", "(タイトル不明)"),
            "url": entry.get("link", ""),
            "published": format_published_jst(entry),
        })
    return items


def fetch_google_news_query(query, limit=RSS_ITEM_LIMIT, retries=2):
    """Google News RSS検索を取得する。経済ニュースの複数クエリを短時間に
    連続して叩くとレート制限(503)されることがあるため、リクエスト間隔を
    空け、失敗時は1回リトライする(fetch_culture_news.py等と同じ対策)。
    """
    q = urllib.parse.quote(query)
    url = f"https://news.google.com/rss/search?q={q}&hl=ja&gl=JP&ceid=JP:ja"
    time.sleep(2.0)

    resp = None
    for attempt in range(retries):
        try:
            resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            break
        except Exception as err:  # noqa: BLE001
            print(f"[WARN] Google News RSS取得に失敗(試行{attempt + 1}/{retries})({query}): {err}")
            resp = None
            time.sleep(5.0)

    if resp is None:
        print(f"[ERROR] Google News RSS取得に失敗しました({query})")
        news_alerts.record("google_news_fetch", "market", "経済ニュース(Google News検索)",
                           f"取得失敗(リトライ後も失敗): {query}", "継続(このクエリ分の記事のみ欠落)")
        return []

    feed = feedparser.parse(resp.content)
    items = []
    for entry in feed.entries[:limit]:
        items.append({
            "title": entry.get("title", "(タイトル不明)"),
            "url": entry.get("link", ""),
            "published": format_published_jst(entry),
            "published_at": published_at_iso(entry),  # 鮮度判定用(2026-09-25追加)
        })
    return items


def fetch_direct_rss_items(url, limit=RSS_ITEM_LIMIT, retries=2):
    """一次情報源・専門メディア自身のRSSを直接取得する(Google News検索を
    経由しないため、Yahoo!ニュース転載記事が混入する余地がない)。
    一部サイトはCloudflare等でクラウド系IP(GitHub Actionsランナー含む)を
    ブロック・タイムアウトさせる場合があり、その場合はそのフィードだけ
    0件として扱い、処理は継続する(fetch_culture_news.pyのfetch_direct_rss
    と同じ設計)。
    """
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "application/rss+xml, application/xml, text/xml, */*;q=0.8",
        "Accept-Language": "ja,en-US;q=0.9,en;q=0.8",
    }
    resp = None
    for attempt in range(retries):
        try:
            resp = requests.get(url, headers=headers, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            break
        except Exception as err:  # noqa: BLE001
            print(f"[WARN] 直接RSS取得に失敗(試行{attempt + 1}/{retries})({url}): {err}")
            resp = None
    if resp is None:
        return []
    feed = feedparser.parse(resp.content)
    items = []
    for entry in feed.entries[:limit]:
        if not entry.get("link") or not entry.get("title"):
            continue
        items.append({
            "title": entry.get("title", "(タイトル不明)"),
            "url": entry.get("link", ""),
            "published": format_published_jst(entry),
        })
    return items


def fetch_economy_news_candidates():
    """ECONOMY_NEWS_QUERIESの各クエリ + TOYOKEIZAI_RSS(直接購読)を取得し、
    URL重複除去とブラックリストフィルタを適用した候補リストを返す
    (この時点ではまだ既送信排除はしない)。

    TOYOKEIZAI_RSSは「東洋経済オンライン」全体の最新記事フィードであり、
    経済専門のカテゴリ別RSSではない(カテゴリ別RSSの存在は調査したが
    見つからなかった)。実際に本番実行したところ、料理レシピ・高校野球・
    博物館の集客記事等、経済と無関係な記事が大量に混入することを確認した
    ため、site:検索を使わない緩いGoogle Newsクエリと同じ
    FINANCE_REQUIRED_KEYWORDS必須フィルタ(is_finance_relevant)を適用する。
    """
    # 2026-09-13: 複数クエリ・複数フィードにまたがる同一記事の重複を防ぐため、
    # 生URLではなくnormalize_url()した値をバッチ内重複判定キーにする
    # (同じ記事がクエリ違いでトラッキングパラメータ違いのURLとして
    # 返ってきても、1回の実行内で1度しか候補に残らないようにする)。
    candidates = []
    seen_in_batch = set()
    now_utc = datetime.datetime.now(datetime.timezone.utc)
    for query in ECONOMY_NEWS_QUERIES:
        stale_count = 0
        for item in fetch_google_news_query(query):
            if is_stale_economy_item(item, query, now_utc):
                stale_count += 1
                continue
            key = normalize_url(item["url"])
            if key in seen_in_batch:
                continue
            if is_economy_news_blacklisted(item["title"]):
                continue
            if not is_finance_relevant(item["title"], query):
                continue
            seen_in_batch.add(key)
            candidates.append(item)
        if stale_count:
            print(f"[INFO] 経済ニュース: {ECONOMY_NEWS_MAX_AGE_HOURS}時間より古い記事を{stale_count}件除外({query})")

    for item in fetch_direct_rss_items(TOYOKEIZAI_RSS):
        key = normalize_url(item["url"])
        if key in seen_in_batch:
            continue
        if is_economy_news_blacklisted(item["title"]):
            continue
        if not is_finance_relevant(item["title"], "direct-rss"):
            continue
        seen_in_batch.add(key)
        candidates.append(item)
    return candidates


# ============================================================
# 株価(日経平均・ドル円) — 重複排除の対象外(常に最新値を送る)
# ============================================================

KABUTAN_JGB_URL = "https://s.kabutan.jp/futures/%E9%95%B7%E6%9C%9F%E5%9B%BD%E5%82%B5%E5%85%88%E7%89%A9/"


def fetch_jgb_futures():
    """長期国債先物(10年国債先物)を株探から取得する。2026-08-28、細川さんの
    指定によりfetch_culture_news.py(#webhook_news)からこちら(#webhook_market)
    へ移管した(市況データは#webhook_marketに一元化する方針)。
    """
    try:
        resp = requests.get(KABUTAN_JGB_URL, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] 長期国債先物の取得に失敗しました: {err}")
        return None

    soup = BeautifulSoup(resp.text, "html.parser")
    text = soup.get_text(" ", strip=True)

    price_match = re.search(r"(\d{2,3}\.\d{2})\s*円", text)
    if not price_match:
        print("[WARN] 長期国債先物の現在値を抽出できませんでした。")
        return None

    rest = text[price_match.end():]
    change_match = re.search(r"([+-]?\d+\.\d{2})\s*円", rest)
    rate_match = re.search(r"([+-]?\d+\.\d{2})\s*%", rest[change_match.end():] if change_match else rest)

    return {
        "price": price_match.group(1),
        "change": change_match.group(1) if change_match else None,
        "change_rate": rate_match.group(1) if rate_match else None,
    }


def fetch_nikkei225():
    try:
        resp = requests.get(
            YAHOO_FINANCE_NIKKEI225_URL, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT
        )
        resp.raise_for_status()
        html = resp.text
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] 日経平均の取得に失敗しました: {err}")
        return None

    m = re.search(
        r'"name":"日経平均株価".*?"price":"([0-9,.]+)".*?"changePrice":"(-?[0-9,.]+)".*?"changePriceRate":"(-?[0-9,.]+)"',
        html,
    )
    if not m:
        print("[WARN] 日経平均の値を抽出できませんでした(ページ構造が変わった可能性があります)。")
        return None

    return {
        "price": m.group(1),
        "change": m.group(2),
        "change_rate": m.group(3),
    }


def fetch_usdjpy():
    try:
        resp = requests.get(EXCHANGE_RATE_API_URL, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        data = resp.json()
        rate = data.get("rates", {}).get("JPY")
        if rate is None:
            raise ValueError("レスポンスにJPYレートが含まれていません")
        return round(rate, 2)
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] ドル円レートの取得に失敗しました: {err}")
        return None


def fetch_kabutan_us_index(url, label):
    """株探・米国株版(us.kabutan.jp)から米国株価指数を取得する。
    ページ内のdata属性・クラス名からのパースであり、サイト側のマークアップ
    変更で失敗する可能性があるため、抽出できなければNoneを返し推測で埋めない。
    """
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        html = resp.text
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] {label}の取得に失敗しました: {err}")
        return None

    price_m = re.search(r'text-3xl mr-1">([\d,]+\.\d+)</div>', html)
    change_block_m = re.search(
        r'前日比.*?</div>\s*<div class="flex justify-center">(.*?)</div>\s*</div>',
        html, re.DOTALL,
    )
    if not price_m or not change_block_m:
        print(f"[WARN] {label}の値を抽出できませんでした(ページ構造が変わった可能性があります)。")
        return None

    change_nums = re.findall(r"[+-]?[\d,]+\.\d+", change_block_m.group(1))
    if len(change_nums) < 2:
        print(f"[WARN] {label}の前日比を抽出できませんでした。")
        return None

    # 2026-09-14修正: ここまでパースが成功しても結果を一切返していなかった
    # バグにより、{label}は常に「取得できませんでした」になっていた。
    return {
        "price": price_m.group(1),
        "change": change_nums[0],
        "change_rate": change_nums[1],
    }


# ============================================================
def fetch_anzn_new_items(state, now):
    """あんぜんねっと(北本市安全安心情報)の新着だけを切り出す。
    最上部に赤枠強調(Discord Embed)で単独送信するため、他セクションとは分離している。
    """
    anzn_all = fetch_anzn_new_arrivals()
    # 2026-09-26: あんぜんねっとの記事URLはクエリ(?11217F&i=195&gist=北)だけが異なるため、
    # 共通のnormalize_url()(クエリ除去)を通すと全記事が同じキー"https://anzn.net/sp/"に
    # なり、2件目以降が永久に新着判定されない不具合があった(2026-09-13〜)。
    # あんぜんねっとに限り、クエリを含む元URLを識別キーにする(normalize_urlは共通処理のため変更しない)。
    for item in anzn_all:
        item["dedupe_key"] = item["url"]
    return dedupe_new_items(anzn_all, "dedupe_key", state, now)


ANZN_DATETIME_RE = re.compile(r"(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{2})")
BOUSAI_SUMMARY_HOURS = 24  # 「直近」として拾う時間幅


def parse_anzn_datetime(text, now):
    """あんぜんねっとの日時表記("08-26 09:01頃")をdatetimeにパースする。
    年の表記が無いため現在時刻を基準に補完し、年またぎ(1月の投稿を年末に
    実行して未来日付になってしまう場合)は前年として扱う。パース不能ならNone。
    """
    m = ANZN_DATETIME_RE.match(text)
    if not m:
        return None
    month, day, hour, minute = (int(x) for x in m.groups())
    try:
        dt = datetime.datetime(now.year, month, day, hour, minute, tzinfo=now.tzinfo)
    except ValueError:
        return None
    if dt > now + datetime.timedelta(hours=1):
        dt = dt.replace(year=now.year - 1)
    return dt


def fetch_bousai_summary_items(now, hours=BOUSAI_SUMMARY_HOURS):
    """あんぜんねっとの直近hours時間以内の火災・出動情報を返す。
    「新着だけ」を都度送るbuild_anzn_alert_embed()とは異なり、こちらは
    dedup状態に関わらず「今この瞬間の状況」を毎回集計し直す(ローカル
    ニュースメッセージ最上部の固定セクション用)。
    """
    all_items = fetch_anzn_new_arrivals(limit=20)
    cutoff = now - datetime.timedelta(hours=hours)
    recent = []
    for item in all_items:
        dt = parse_anzn_datetime(item["datetime"], now)
        if dt and dt >= cutoff:
            recent.append(item)
    return recent


BOUSAI_SUMMARY_MAX_ITEMS = 10  # まとめ欄に並べる上限(超えた分は「ほかN件」。同じ記事は取得時に1件へまとめ済み)


def fetch_bousai_summary_items_mastodon(now, hours=BOUSAI_SUMMARY_HOURS):
    """ANZN_SOURCE=mac のとき(あんぜんねっと本体はActionsから403で読めない)の定期まとめ用。
    公式Mastodon経由で、直近hours時間の県央3市の災害発生情報を読み取り専用で集める
    (カーソル・既送信キーには触れない。即時通知側とは独立)。戻り値は (items, status)。
    status は "mastodon"(取得成功。該当なしも含む) / "mastodon_failed"(取得失敗)。2026-10-02。"""
    try:
        return mastodon_anzn.fetch_recent_items(now, hours), "mastodon"
    except Exception as err:  # noqa: BLE001
        print(f"[WARN] 定期まとめ用の公式Mastodon取得に失敗しました: {news_alerts.short_error(err)}")
        return [], "mastodon_failed"


def _bousai_line(item):
    when = f"{item['datetime']} " if item.get("datetime") else ""
    end = {"終了": "（活動終了）", "鎮火": "（鎮火）"}.get(item.get("status"), "")
    if item.get("ended_at"):
        end = f"（{item['ended_at']} 活動終了）"
    return f"- {when}［{item['city']}］{item['summary']}{end}"


# 出動の種類の説明(一般的な意味。県央広域消防本部の公式な定義は未確認)
BOUSAI_KIND_NOTES = {
    "救急支援": "救急車の応援に消防車なども出る出動（重症の疑い・運び出しが難しい・救急車の到着が遅れる時など）",
    "警戒": "火災とは限らず、こげ臭い・非常ベル・油漏れなどの確認や備えの出動",
}


def merge_bousai_reports(items):
    """同じ市・種類・場所の「発生」と「終了」を1行にまとめる(表示用・新しい順のまま)。元の項目は変更しない。"""
    out, ends = [], {}
    for item in items:
        k = (item["city"], item["summary"])
        if item.get("status") == "終了":
            ends[k] = len(out)
            out.append(item)
        elif item.get("status") == "発生" and k in ends:
            i = ends.pop(k)
            out[i] = dict(item, ended_at=(out[i].get("datetime") or "").removesuffix("頃"))
        else:
            out.append(item)
    return out


def bousai_kind_notes(items):
    kinds = {i["summary"].split(" ")[0] for i in items}
    return [f"※{k}＝{v}" for k, v in BOUSAI_KIND_NOTES.items() if k in kinds]


# 防災まとめ(直近24時間)の既掲載記録。キーは「bousai-shown:<記事キー>」、値は初めて掲載した日時。
# 管理キー("_"始まり)にしない: Discord送信失敗時の _rollback_new_keys で取り消せるようにするため。
# 即時通知(anzn_local)の既送信キー("anzn:…")とは別の名前空間で、即時通知の重複排除には触れない。
BOUSAI_SHOWN_PREFIX = "bousai-shown:"


BOUSAI_WINDOW_HOURS = 24                       # 送信済みとみなす期間(直近N時間)
BOUSAI_BODY_PREFIX = "bousai-body:"            # 本文が一致する事案の記録
BOUSAI_EVENT_PREFIX = "bousai-event:"          # 発生日時・場所が一致する事案の記録


def _bousai_item_id(item):
    """同一レコードを表すID。記事キー → URL → 投稿ID → (日時・市・要約・種別)の順。
    2026-10-12: 投稿IDが無い場合も種別を含め、鎮火報と発生報を同じIDにしない。"""
    if item.get("key"):
        return item["key"]
    if item.get("url"):
        return item["url"]
    if item.get("status_id"):
        return f"status:{item['status_id']}"
    return f"{item.get('datetime', '')}|{item.get('city', '')}|{item.get('summary', '')}|{item.get('status', '')}"


def _norm_text(text):
    return re.sub(r"\s+", "", unicodedata.normalize("NFKC", text or "")).lower()


def _bousai_status(item):
    """報告の種別(発生・鎮火・更新など)。項目に無ければ要約・ID以外の本文から推定する。"""
    status = item.get("status")
    if status is None:
        from mastodon_anzn import detect_report_status
        status = detect_report_status(item.get("summary", ""))
    return status or ""


def _bousai_fingerprints(item):
    """同一事案の判定キー: 記事ID(同一レコード)と、『報告種別＋正規化本文』の SHA256(完全一致のみ)。
    2026-10-12: 発生日時・場所だけの一致では除外しない。鎮火・更新は種別が違うので、同じ場所の発生報とは別情報として配信する。"""
    keys = [BOUSAI_SHOWN_PREFIX + _bousai_item_id(item)]
    body = _norm_text(item.get("summary"))
    if body:
        # 発生時刻も含める: 同じ種類・同じ場所でも、時刻が違えば別の出動として載せる
        identity = f"{_bousai_status(item)}|{item.get('datetime', '')}|{body}"
        keys.append(BOUSAI_BODY_PREFIX + hashlib.sha256(identity.encode("utf-8")).hexdigest())
    return keys


def filter_bousai_already_shown(items, state, now=None, window_hours=None):
    """直近window_hours時間以内に送信済みの同一事案を除く。戻り値: (今回新たに掲載する項目, 除いた件数)。state は変更しない。
    同一事案 = 記事IDが一致 / 本文(空白・全半角を除く)が一致 / 発生日時と場所が一致 のいずれか。"""
    window_hours = BOUSAI_WINDOW_HOURS if window_hours is None else window_hours
    cutoff = (now - datetime.timedelta(hours=window_hours)).isoformat() if now else ""
    new_items, hidden = [], 0
    for item in items:
        sent = [state.get(k) for k in _bousai_fingerprints(item) if state.get(k)]
        if any((not cutoff) or v >= cutoff for v in sent):
            hidden += 1
        else:
            new_items.append(item)
    return new_items, hidden


def mark_bousai_shown(items, state, now):
    """実際に掲載した防災項目を、本文・発生日時場所の判定キー付きで記録する(メッセージを組み立てた後に呼ぶ)。
    値は送信日時(ISO)。記録は既存の14日掃除で消える。"""
    for item in items:
        for key in _bousai_fingerprints(item):
            state[key] = now.isoformat()


# 2026-10-27: 防災・緊急情報のまとめは「一晩に1回」(細川さんの指定)。
# 区切りは JST 18:00。同じ晩の2回目以降の実行では防災セクションを載せない(速報の赤枠通知は別送のまま)。
BOUSAI_NIGHT_START_HOUR = 18
BOUSAI_NIGHT_KEY_PREFIX = "bousai-night:"


def bousai_night_start(now):
    """now が属する「晩」の開始時刻(JST 18:00。18時より前は前日の晩)。"""
    jst = now.astimezone(datetime.timezone(datetime.timedelta(hours=9)))
    start = jst.replace(hour=BOUSAI_NIGHT_START_HOUR, minute=0, second=0, microsecond=0)
    return start if jst >= start else start - datetime.timedelta(days=1)


def bousai_section_due(state, now):
    """今の晩にまだ防災セクションを載せていなければ True。"""
    return (BOUSAI_NIGHT_KEY_PREFIX + bousai_night_start(now).isoformat()) not in state


def mark_bousai_section_shown(state, now):
    state[BOUSAI_NIGHT_KEY_PREFIX + bousai_night_start(now).isoformat()] = now.isoformat()


def build_bousai_section(bousai_items, status="ok", hidden=0):
    """ローカルニュースメッセージの最上部に必ず入れる「防災・緊急情報」
    セクション。該当情報が無くても省略せず、その旨を明記する
    (2026-08-28、細川さんの指定によるフォーマット)。
    status: "ok"/"failed" = あんぜんねっと本体を直接取得した場合 /
            "mastodon"/"mastodon_failed" = 公式Mastodon経由(ANZN_SOURCE=mac。2026-10-02)。
    """
    lines = ["## 🚨 防災・緊急情報"]
    # 2026-09-26: 取得していない/できなかった場合に「情報はありません」と誤表示しない。
    if status == "failed":
        lines.append("- あんぜんねっとを取得できませんでした（防災・緊急情報の有無は確認できていません）")
    elif status == "mastodon_failed":
        lines.append("- 公式Mastodon(あんぜんねっと)を取得できませんでした（災害発生情報の有無は確認できていません）")
    elif not bousai_items and hidden:
        # 直近24時間の情報はあるが、前回までのまとめに掲載済み(重複させない)
        lines.append("- 新しく確認された防災・緊急情報はありません（直近24時間の掲載済み分は省略）")
    elif not bousai_items:
        if status == "mastodon":
            lines.append("- 直近24時間に確認された北本市・鴻巣市・桶川市の災害発生情報はありません（公式Mastodon経由）")
        else:
            lines.append("- 現在、北本市・県央エリアに発表されている警報・火災等の情報はありません")
    else:
        for item in merge_bousai_reports(bousai_items[:BOUSAI_SUMMARY_MAX_ITEMS]):
            lines.append(_bousai_line(item))
        extra = len(bousai_items) - BOUSAI_SUMMARY_MAX_ITEMS
        if extra > 0:
            lines.append(f"- ほか{extra}件（速報は同チャンネルの赤枠通知を参照）")
        if status == "mastodon":
            notes = bousai_kind_notes(bousai_items[:BOUSAI_SUMMARY_MAX_ITEMS])
            if notes:
                lines.append("\n".join(notes) + "\n※病名や事故の内容など、個別の理由は公式発表に載っていません")
            lines.append("（直近24時間・公式Mastodon経由）")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# 埼玉・県央ローカルニュースの重複抑止(2026-10-12)
#  - 直近 LOCAL_RECENT_DAYS 日に配信した見出しを state に記録し、同じ出来事の再配信を防ぐ
#    (同じ記事でも媒体やGoogle NewsのURLが違うと、URL単位の重複判定をすり抜けるため)
#  - 同一配信内の類似見出し(SequenceMatcher の類似度 LOCAL_TITLE_SIMILARITY 以上)は1件にまとめる
#  - 市区町村名が異なる見出し、数字(日付・震度など)が異なる見出しは別の出来事として残す
#    (例: 「上尾市・桶川市の大雨」と「鴻巣市・北本市の大雨」、「震度2 10/2」と「震度4 9/29」)
# キーは "local-title:<正規化見出し>"。管理キー("_")ではないため、Discord送信失敗時は既存の rollback で取り消される。
# ---------------------------------------------------------------------------
LOCAL_TITLE_SIMILARITY = 0.85          # 2026-10-12: 0.6→0.85(別の事故を同一扱いしないため。実質的な同報判定)
# 続報・結末など、同じ出来事でも情報が更新されている見出しは重複排除をバイパスして配信する
LOCAL_UPDATE_KEYWORDS = ("続報", "鎮火", "容疑者", "死亡", "負傷")
LOCAL_RECENT_DAYS = 3
LOCAL_TITLE_KEY_PREFIX = "local-title:"
LOCAL_TITLE_MIN_LEN = 8
_LOCAL_TITLE_STRIP_RE = re.compile(r"[\s【】\[\]「」『』（）()・、。,.!！?？:：;；\"'“”‘’\-‐―－〜~…]+")


_LOCAL_TITLE_LEAD_TAG_RE = re.compile(r"^\s*【(画像|動画|写真|事故|速報|独自)】\s*")
_LOCAL_TITLE_DATE_RE = re.compile(r"\d{4}年\d{1,2}月\d{1,2}日掲載")
_LOCAL_TITLE_CAPTION_RE = re.compile(r"(?:写真|画像|動画)+[0-9]*(?:/[0-9]+)?$")  # 末尾の写真・画像キャプション


_KNOWN_MEDIA_NAMES = {"infoseekニュース", "infoseek"}  # 10文字を超えても媒体名として除く（NFKC後の小文字比較）


def _strip_trailing_site_name(body):
    """末尾の「|媒体名」だけを外す。途中の「|」は別の出来事の区切りなので残す（誤抑制を防ぐ）。
    末尾の区切り以降が10文字を超える場合は、既知の媒体名（_KNOWN_MEDIA_NAMES）のときだけ外す。"""
    head, sep, tail = body.rpartition("|")
    if sep and (tail.strip().lower() in _KNOWN_MEDIA_NAMES or 0 < len(tail.strip()) <= 10):
        return head
    return body


def local_title_key(title):
    """比較用の正規化見出し(媒体名・記号・空白を除き、全角半角と大小文字をそろえる)。
    2026-10-13: 先頭の【画像】【事故】等の種別タグと「○年○月○日掲載」は表記違いなので除く。
    末尾の「|媒体名」（Google News 以外の表記）と、末尾の写真・画像のキャプション（「写真画像1/1」等）も表記違いとして除く。"""
    body = local_news_filter.split_source(title)[0]
    body = _strip_trailing_site_name(unicodedata.normalize("NFKC", body))
    body = _LOCAL_TITLE_LEAD_TAG_RE.sub("", body)
    body = _LOCAL_TITLE_DATE_RE.sub("", body)
    body = _LOCAL_TITLE_CAPTION_RE.sub("", body)
    return _LOCAL_TITLE_STRIP_RE.sub("", body.lower())


def is_same_local_story(a, b):
    """2つの正規化見出しが同じ出来事か。市区町村・数字が食い違えば別の出来事とみなす。"""
    if min(len(a), len(b)) < LOCAL_TITLE_MIN_LEN:
        return False
    ma = {m for m in local_news_filter.CORE + local_news_filter.NEARBY + local_news_filter.OTHER_MUNICIPALITIES if m in a}
    mb = {m for m in local_news_filter.CORE + local_news_filter.NEARBY + local_news_filter.OTHER_MUNICIPALITIES if m in b}
    if ma and mb and ma != mb:
        return False
    na, nb = set(re.findall(r"\d+", a)), set(re.findall(r"\d+", b))
    if na and nb and na != nb:
        return False
    return difflib.SequenceMatcher(None, a, b).ratio() >= LOCAL_TITLE_SIMILARITY


def has_local_update_keyword(title):
    body = local_news_filter.split_source(title)[0]
    return any(w in body for w in LOCAL_UPDATE_KEYWORDS)


LOCAL_NEW_INFO_CHARS = 4   # 既出見出しより増えた文字数の下限(重複は0〜2、追加情報は6以上)


def _added_chars(new_key, old_key):
    """new_key が old_key より増やした文字数(difflib の挿入・置換の合計)。"""
    sm = difflib.SequenceMatcher(None, old_key, new_key, autojunk=False)
    return sum(j2 - j1 for tag, _i1, _i2, j1, j2 in sm.get_opcodes() if tag in ("insert", "replace"))


def dedupe_local_items(items, state, now):
    """直近の配信済み見出しと、今回の一覧内の類似見出しを除く。戻り値: (残す項目, 除いた件数)。state は変更しない。
    2026-10-13: 「死亡」「負傷」などを含むだけで通していたため、同じ事故の表記違いが繰り返し配信されていた。
    続報(「続報」)は常に通す。それ以外は、同じ出来事の既出見出しに無い新しい情報語(容疑者・鎮火など)が増えた場合だけ通す。"""
    cutoff = (now - datetime.timedelta(days=LOCAL_RECENT_DAYS)).isoformat()
    recent = [k[len(LOCAL_TITLE_KEY_PREFIX):] for k, v in state.items()
              if k.startswith(LOCAL_TITLE_KEY_PREFIX) and v >= cutoff]
    kept, kept_keys, dropped = [], [], 0
    for item in items:
        key = local_title_key(item["title"])
        body = local_news_filter.split_source(item["title"])[0]
        if "続報" in body:
            kept.append(item)                      # 続報は重複排除しない(誤って落とさない)。既存の要件として維持
            kept_keys.append(key)
            continue
        matches = [r for r in recent + kept_keys if is_same_local_story(key, r)]
        if not matches:
            kept.append(item)
            kept_keys.append(key)
            continue
        new_info = any(w in key and not any(w in m for m in matches) for w in LOCAL_UPDATE_KEYWORDS)
        # 語彙に無い追加情報(「原因は○○」など)も、既出の全候補より4文字以上増えていれば新情報として通す。
        # 実データの重複は追加 0〜2 文字、追加情報は 6 文字以上で分かれた(2026-10-13 測定)。
        new_info = new_info or all(_added_chars(key, m) >= LOCAL_NEW_INFO_CHARS for m in matches)
        if new_info:
            kept.append(item)                      # 既出の出来事に、新しい情報(容疑者・鎮火など)が加わった
            kept_keys.append(key)
            continue
        dropped += 1
    return kept, dropped


def mark_local_titles_sent(items, state, now):
    for item in items:
        key = local_title_key(item["title"])[:120]
        if key:
            state.setdefault(LOCAL_TITLE_KEY_PREFIX + key, now.isoformat())


def build_local_news_message(state, now):
    """あんぜんねっとの新着自体はここには含めない(build_anzn_alert_embed()で
    速報として別送するため)。その代わり、直近BOUSAI_SUMMARY_HOURS時間分の
    「防災・緊急情報」サマリーを最上部に必ず配置する(該当なしでも明記)。
    新着ローカルニュースも防災アクティブ情報も無ければ(None, [])を返す
    (Discordへ空更新を送らないため)。
    戻り値は (message_or_None, sports_items) のタプル。
    sports_itemsは、埼玉ローカルニュースに混入していたスポーツ記事(#webhook_local
    ではなく#webhook_sports_cultureへ回すため、ここでは除外して別途返す)。
    全国ニュース(build_national_news_message)とは完全に別メッセージ・別Webhookで
    送信するため、ここでは混在させない。
    """
    sports_items = []

    # 2026-09-13: Google News検索と直接RSS(号外NET等)の両方に同一記事が
    # 混ざるケースがあるため、生URLではなくnormalize_url()した値でバッチ内
    # 重複判定する(パラメータ違いのURLでも同一記事として1回にまとめる)。
    saitama_all, seen_in_batch = [], set()
    origin_feed = fetch_rss_items(GOOGLE_NEWS_ORIGIN_RSS, LOCAL_RSS_ITEM_LIMIT) if GOOGLE_NEWS_ORIGIN_RSS else []
    # 行政問題の検索結果は先頭に置く(同じ記事が他の検索にも出た場合に、この由来の印を残すため)
    admin_feed = [{**it, "admin_query": True} for it in fetch_rss_items(GOOGLE_NEWS_ADMIN_RSS, LOCAL_RSS_ITEM_LIMIT)]
    for item in (admin_feed + fetch_rss_items(GOOGLE_NEWS_SAITAMA_RSS, LOCAL_RSS_ITEM_LIMIT)
                 + fetch_rss_items(GOOGLE_NEWS_NEARBY_RSS, LOCAL_RSS_ITEM_LIMIT) + origin_feed):
        key = normalize_url(item["url"])
        if key not in seen_in_batch:
            seen_in_batch.add(key)
            saitama_all.append(item)
    for feed_url in LOCAL_DIRECT_RSS_FEEDS:
        for item in fetch_direct_rss_items(feed_url):
            key = normalize_url(item["url"])
            if key in seen_in_batch:
                continue
            seen_in_batch.add(key)
            saitama_all.append(item)

    saitama_new = dedupe_new_items(saitama_all, "url", state, now)
    saitama_general, curation_dropped, ranked = [], [], []
    origin_items, origin_counts, origin_headlines, origin_dups = [], {}, set(), 0
    admin_headlines = set()
    for item in saitama_new:
        # 2026-10-06: 北本ゆかり型(台帳の人物の重要な記事)は、スポーツ記事でも地域ニュースを優先する。
        # 地域ニュースへ入れた記事はスポーツ側へ送らない(二重配信防止)。人物ごとの件数上限を超えた分は送らない。
        person = kitamoto_origin.match(item["title"])
        if person:
            # 同一見出しの媒体違い(転載)は1件にまとめ、人物別の件数上限を消費させない
            hkey = (person["name"], kitamoto_origin.headline_key(item["title"]))
            if hkey in origin_headlines:
                origin_dups += 1
                continue
            origin_headlines.add(hkey)
            n = origin_counts.get(person["name"], 0)
            if n < kitamoto_origin.MAX_PER_PERSON:
                origin_counts[person["name"]] = n + 1
                # 読者向けに、氏名の直後へ台帳の「北本との関係」を付ける(例: 樋口正修（北本・東小／東中）)
                item = {**item, "title": kitamoto_origin.label_title(item["title"], person)}
                origin_items.append(item)
                print(f"[INFO] 北本ゆかり型として採用({person['name']}): {item['title'][:80]}")
            continue
        # 2026-10-07: 北本市行政の問題は最優先。ノイズ語・スポーツ振り分けより前に判定し、他の経路へ流さない
        keep, reason, region = local_news_filter.classify(item["title"], item["url"],
                                                          via_admin_query=item.get("admin_query", False))
        if keep and reason.startswith("keep:kitamoto_admin_issue"):
            hkey = kitamoto_origin.headline_key(item["title"])     # 同一見出しの媒体違い・URL違いは1件にまとめる
            if hkey in admin_headlines:
                continue
            admin_headlines.add(hkey)
            ranked.append((local_news_filter.LEVEL_ADMIN_ISSUE, item))
            print(f"[INFO] 北本市行政の問題として最優先で採用({reason}): {item['title'][:80]}")
            continue
        if is_saitama_local_noise(item["title"]):
            continue
        if is_mlb_related(item["title"]):
            print(f"[INFO] MLB・メジャー関連のため除外(配信しない): {item['title']}")
            continue
        if is_sports_related(item["title"]):
            sports_items.append(item)
            continue
        # 2026-10-06: 北本周辺の会話材料になるものだけ残す(さいたま市・全国向けPR・中古車・全国チェーン等は除外)
        if keep:
            ranked.append((local_news_filter.priority_level(item["title"], reason, region), item))
        else:
            curation_dropped.append((reason, item["title"]))
    # 表示順: 北本市行政の問題 → 北本ゆかり型 → 北本の重要 → 北本の通常 → 鴻巣・桶川・上尾 → 周辺の重大(救済)。同順位は取得順
    ranked.sort(key=lambda r: r[0])
    admin_items = [it for lv, it in ranked if lv == local_news_filter.LEVEL_ADMIN_ISSUE]
    # 2026-10-12: 直近3日に配信した出来事と、今回の一覧内の類似見出しを除く(同じ出来事の再配信を防ぐ)。
    # 北本ゆかり型(origin)は人物別の件数上限と見出し重複で別に管理しているため対象外。
    general_items = [it for lv, it in ranked if lv != local_news_filter.LEVEL_ADMIN_ISSUE]
    kept, local_title_dups = dedupe_local_items(admin_items + general_items, state, now)
    kept_ids = {id(it) for it in kept}
    saitama_general = [it for it in admin_items if id(it) in kept_ids] + origin_items + [it for it in general_items if id(it) in kept_ids]
    if local_title_dups:
        print(f"[INFO] 同じ出来事の見出しを除外(直近配信済み・類似): {local_title_dups}件")
    if origin_dups:
        print(f"[INFO] 北本ゆかり型: 同一見出し(媒体違い)を1件にまとめました: {origin_dups}件")
    if curation_dropped:
        print(f"[INFO] ローカルニュース選別: 北本周辺の話題でないため除外 {len(curation_dropped)}件(採用{len(saitama_general)}件)")
        for reason, title in curation_dropped[:20]:
            print(f"  - {reason}: {title[:80]}")

    if anzn_via_mac():
        # 2026-10-02: あんぜんねっと本体はActionsから読めないため、公式Mastodon経由の災害発生情報を
        # 防災欄に載せる(旧・取得していない旨の固定文言は廃止)。防災情報だけでは定期まとめを出さない
        # (cronは30分おきで、同じ記事を毎回繰り返さないため。速報は即時の赤枠通知で届いている)。
        # 新着ローカルニュースがあってまとめを出す回に、直近24時間分を併記する。
        if not saitama_general:
            return None, sports_items
        bousai_items, bousai_status = fetch_bousai_summary_items_mastodon(now)
    else:
        bousai_items = fetch_bousai_summary_items(now)
        bousai_status = "ok" if ANZN_LAST_FETCH_OK else "failed"
    # 2026-10-11: 直近24時間の防災情報は、既に掲載したものを除いて載せる(同一内容の多重配信を防ぐ)
    bousai_total = len(bousai_items)
    bousai_items, bousai_hidden = filter_bousai_already_shown(bousai_items, state, now)
    # 2026-10-27: 防災セクションの見出しは今の晩に1回。同じ晩でも未掲載の新着は載せる(細川さんの指定)。
    section_due = bousai_section_due(state, now)
    has_new_bousai = bool(bousai_items)
    if not anzn_via_mac():
        # 新着ローカルニュースも、新しい防災情報も、今晩まだ載せていない見出しも無ければ送信しない。
        if not saitama_general and not section_due and not has_new_bousai:
            return None, sports_items

    now_jst = now.strftime("%Y-%m-%d %H:%M")
    lines = [f"# 🗾 埼玉・県央ローカルニュース ({now_jst} JST時点)", ""]
    if section_due or has_new_bousai:
        lines.append(build_bousai_section(bousai_items, bousai_status, hidden=bousai_hidden))
        mark_bousai_shown(bousai_items[:BOUSAI_SUMMARY_MAX_ITEMS], state, now)
    elif anzn_via_mac():
        # 公式Mastodon経路は従来どおり毎回送る。今晩は掲載済みである旨だけ1行残す(空投稿を避ける)。
        lines.append("（防災・緊急情報: 今晩のまとめは掲載済み。新着はありません）")
        lines.append("")
    if section_due:
        mark_bousai_section_shown(state, now)

    if saitama_general:
        lines.append("")
        lines.append("## 📰 地域ニュース")
        for item in saitama_general:
            lines.append(f"- [{item['title']}](<{item['url']}>) `[{item['published']}]`")
        mark_local_titles_sent(saitama_general, state, now)

    return "\n".join(lines), sports_items


def fetch_yahoo_pickup_body(url):
    """Yahoo!ニュース pickupページから、ペイウォールの無いリード文を抽出する。
    id="uamods-pickup" のarticle要素に本文・出典メディア名・AI要約Q&A等が
    含まれることを実データで確認済み。読売・朝日・毎日・日経等の元記事本体
    (有料)には一切アクセスしない。取得できなければNone。
    """
    try:
        resp = requests.get(url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
    except Exception as err:  # noqa: BLE001
        print(f"[WARN] Yahoo記事本文の取得に失敗しました({url}): {err}")
        return None
    soup = BeautifulSoup(resp.text, "html.parser")
    article = soup.find("article", id="uamods-pickup")
    if not article:
        return None
    text = article.get_text(" ", strip=True)
    return text[:NATIONAL_NEWS_BODY_MAX_CHARS] if text else None


JST_TZ = datetime.timezone(datetime.timedelta(hours=9))


def _next_retry_text(until, basis):
    """次回の再試行の見込み(通知用)。日次境界は推定であり回復を保証しないことを必ず添える。"""
    t = f"{until.astimezone(JST_TZ):%H:%M} JST以降の実行で再試行"
    if "日次境界" in basis:
        return t + "（太平洋時間0時の推定。回復は保証されません）"
    if basis:
        return t + f"（{basis}）"
    return t


def record_gemini_failure(base_kind, channel, target, err, delivery, held=None):
    """Gemini失敗を通知用に整理して記録する(2026-10-09)。
    通知に出す: HTTPステータス・失敗した処理の回数・保留した記事数・再試行方針・次回再試行の見込み。
    時刻は『待機時刻が分かっている場合(Googleの待ち時間に基づく)』だけ表示し、分からないときは出さない。
    原因別にkindを分け(例: gemini_national:quota)、エラー内容が変わったときは12時間抑止の対象外にする。
    生のエラー全文・記事本文・APIキーは出さない。"""
    lines = []
    code = status = None
    if isinstance(err, gemini_guard.GeminiBlocked):
        code, status = 429, "RESOURCE_EXHAUSTED"
        lines.append("失敗: API呼び出しなし（利用上限の待機中のため送信していません）")
        policy = "利用上限の待ち時間が終わるまでAPIを呼びません（無駄な再試行をしない）"
        nxt = _next_retry_text(err.until, getattr(err, "basis", ""))
    elif isinstance(err, gemini_guard.GeminiCallError):
        info = err.info
        code, status = info.code, info.status
        waited = f"、待機{int(err.waited)}秒" if err.waited else ""
        lines.append(f"失敗: 要約処理1回（API呼び出し{err.attempts}回{waited}）")
        if info.kind == "quota":
            wait_text = f"（{gemini_guard.format_duration(info.retry_after)}）" if info.retry_after is not None else ""
            policy = f"利用上限のため再試行せず、待ち時間{wait_text}が終わるまでAPIを呼びません"
            nxt = _next_retry_text(err.backoff_until, getattr(err, "basis", "")) if err.backoff_until else None
        elif info.kind in ("rate", "transient"):
            retry_limit = gemini_guard.TRANSIENT_MAX_RETRIES if info.kind == "transient" else gemini_guard.MAX_RETRIES
            policy = f"待ち時間を置いて最大{retry_limit}回まで再試行しましたが回復しませんでした"
            nxt = "次回の定期実行（通常4時間ごと）。時刻は確定できません"
        else:
            policy = "再試行しても直らないエラーのため再試行していません"
            nxt = "次回の定期実行（通常4時間ごと）。同じ原因なら再度失敗します"
    else:
        lines.append("失敗: 要約処理1回（応答を処理できませんでした）")
        policy = "再試行は次回の定期実行で行います"
        nxt = "次回の定期実行（通常4時間ごと）。時刻は確定できません"
    if code:
        lines.append(f"HTTP {code}" + (f" {status}" if status else ""))
    if held is not None:
        lines.append(f"保留: 記事{held}件（既読にせず、次回以降の実行で再処理します）")
    lines.append(f"再試行方針: {policy}")
    if nxt:
        lines.append(f"次回の再試行: {nxt}")
    suffix = "quota" if code == 429 else (f"http{code}" if code else "other")
    detail = f"Gemini APIエラー HTTP {code}: {status}" if code else "Gemini応答の処理に失敗"
    news_alerts.record(f"{base_kind}:{suffix}", channel, target, detail, delivery, extra=lines)


def summarize_national_news(client, items, guard=None):
    """タイトル+Yahoo pickup本文リード文を渡し、Geminiに重要トピック4〜6件の
    選定・カテゴリ分け・3行の事実要約を依頼する。本文が取得できなかった記事は
    候補から除外し、本文に無い情報は推測で補わない指示を明示している。
    API呼び出し自体が失敗した場合は安全側(0件)に倒す。
    """
    candidates = [item for item in items if item.get("body")]
    if not candidates:
        return []

    articles_text = "\n\n".join(
        f"{i}. タイトル: {c['title']}\n本文リード文: {c['body']}"
        for i, c in enumerate(candidates)
    )
    prompt = f"""以下は本日の主要ニュース候補です。各記事について、タイトルと
Yahoo!ニュースが無料公開しているリード文(本文の一部)が付いています。

{articles_text}

この中から、国内外で重要度が高く多くの人に関心があると判断できるトピックを
4〜6件選んでください。各トピックについて:
- category: 「政治」「国際」「経済」「社会」「科学・技術」等、内容に応じた
  カテゴリ名を1つ付ける(スポーツニュースは対象外、他で配信済みのため除外)。
- headline: 簡潔な見出し(タイトルを整えてよい)。
- summary_lines: リード文に書かれている事実関係のみに基づいた3行の要約
  (決定事項・背景や反応・今後の見通しなど、リード文から読み取れる範囲で)。
  リード文に無い情報を推測で補わないでください。

該当するものだけ、以下のJSON配列で出力してください(説明文・コードフェンス不要):
[{{"index": 0, "category": "政治", "headline": "見出し",
   "summary_lines": ["1行目", "2行目", "3行目"]}}]"""

    guard = guard or gemini_guard.Guard({})
    guard.last_error = None
    try:
        # 2026-10-09: 再試行・待機は gemini_guard に任せる(429の待ち時間を尊重し、日次上限では呼び出しを控える)
        resp = guard.call(lambda: client.models.generate_content(model=GEMINI_MODEL_NAME, contents=prompt),
                          priority=gemini_budget.PRIORITY_HIGH)
    except (gemini_guard.GeminiBlocked, gemini_guard.GeminiCallError) as err:
        print(f"[WARN] Gemini主要ニュース要約を実行できませんでした: {news_alerts.short_error(err)}")
        guard.last_error = err
        return None
    try:
        text = resp.text.strip()
        text = re.sub(r"^```(json)?|```$", "", text.strip(), flags=re.MULTILINE).strip()
        parsed = json.loads(text)
        if not isinstance(parsed, list):
            raise ValueError("Geminiの出力がJSON配列ではありません")
    except Exception as err:  # noqa: BLE001
        # 2026-09-26: Gemini処理そのものの失敗は None を返し、「正常に処理して0件」([])と区別する
        # (呼び出し側で既送信記録を取り消し、記事を次回以降に再試行させるため)。
        print(f"[WARN] Gemini主要ニュース要約の応答を解析できませんでした: {news_alerts.short_error(err)}")
        guard.last_error = err
        return None

    results = []
    for entry in parsed:
        idx = entry.get("index")
        if not isinstance(idx, int) or not (0 <= idx < len(candidates)):
            continue
        summary_lines = entry.get("summary_lines") or []
        if not summary_lines:
            continue
        results.append({
            "category": entry.get("category") or "総合",
            "headline": entry.get("headline") or candidates[idx]["title"],
            "summary_lines": summary_lines,
            "url": candidates[idx]["url"],
        })
    return results


def build_national_news_fallback(items, now, reason):
    """Gemini要約ができなかったときの全国ニュース配信(2026-10-11)。要約は付けず、見出しとリンクだけを送る。
    配信を止めないための分岐。reason は通知用の短い説明(例: 利用上限の待機中・要約処理の失敗)。"""
    now_jst = now.strftime("%Y-%m-%d %H:%M")
    lines = [f"# 🌐 国内外の主要トップニュース ({now_jst} JST時点)",
             f"-# 要約なし(AI要約を行えなかったため、見出しとリンクのみ。{reason})", ""]
    for item in items:
        lines.append(discord_style.bullet_link(item["title"], item["url"]))
    return "\n".join(lines).rstrip()


def build_national_news_message(client, state, now, guard=None):
    """新着が1件も無ければ(None, [])を返す(Discordへ空更新を送らないため)。
    戻り値は (message_or_None, sports_items) のタプル。
    sports_itemsは、一般ニュースフィードに混入していたスポーツ記事(#webhook_news
    ではなく#webhook_sports_cultureへ回すため、ここでは除外して別途返す)。
    ローカルニュース(build_local_news_message)とは完全に別メッセージ・別Webhookで
    送信するため、ここでは混在させない。

    2026-08-28改修: 見出しの羅列ではなく、Yahoo!ニュース pickupページの
    ペイウォール外リード文をGeminiで要約し、【カテゴリ】見出し + 3行要約 +
    出典URLの形式で配信する(読売・朝日・毎日・日経等の有料記事直リンクの壁を
    回避するため)。
    """
    sports_items = []

    top_all = fetch_rss_items(YAHOO_TOP_PICKS_RSS)
    seen_in_batch = {normalize_url(item["url"]) for item in top_all}
    for feed_url in YAHOO_CATEGORY_RSS:
        for item in fetch_rss_items(feed_url):
            key = normalize_url(item["url"])
            if key not in seen_in_batch:
                seen_in_batch.add(key)
                top_all.append(item)
    top_new = dedupe_new_items(top_all, "url", state, now)
    top_general = []
    for item in top_new:
        if is_mlb_related(item["title"]):
            print(f"[INFO] MLB・メジャー関連のため除外(配信しない): {item['title']}")
            continue
        if is_sports_related(item["title"]):
            sports_items.append(item)
        else:
            top_general.append(item)

    if not top_general:
        return None, sports_items

    guard = guard or gemini_guard.Guard(state)
    candidates = top_general[:NATIONAL_NEWS_CANDIDATE_LIMIT]
    # 2026-09-26(N4): 上限を超えた記事は既送信にせず、次回の候補に回す
    for item in top_general[NATIONAL_NEWS_CANDIDATE_LIMIT:]:
        state.pop(normalize_url(item["url"]), None)
    blocked = guard.blocked()
    if blocked:
        # 2026-10-11: Geminiが利用上限で待機中。APIも本文取得も行わず、見出しとリンクだけで配信を継続する
        # (配信を止めない。要約は付かない)。候補は配信済みとして記録する。
        print(f"[WARN] Geminiが待機中のため、全国主要ニュースを要約なし(見出しとリンク)で配信します({blocked[0].astimezone(JST_TZ):%H:%M} JST以降に要約を再開)。")
        record_gemini_failure("gemini_national", "news", "全国主要ニュース(Gemini要約)",
                              gemini_guard.GeminiBlocked(*blocked), "継続(要約なしのタイトルとリンクで配信)")
        return build_national_news_fallback(candidates, now, "利用上限の待機中のため"), sports_items

    # 本文取得はネットワークコストがかかるため、候補数を上限で絞る
    # (新しい記事を優先。RSSは新着順で返ってくる)。
    for item in candidates:
        item["body"] = fetch_yahoo_pickup_body(item["url"])

    try:
        summarized = summarize_national_news(client, candidates, guard)
    except Exception as err:  # noqa: BLE001  想定外の例外でも配信を止めない(2026-10-11)
        guard.last_error = err
        summarized = None
    if summarized is None:
        # 2026-10-11: Gemini失敗(402/429/5xx・応答の解析失敗など)でも配信を止めず、
        # 見出しとリンクだけの配信に切り替える。候補は配信済みとして記録する(次回の再試行はしない)。
        record_gemini_failure("gemini_national", "news", "全国主要ニュース(Gemini要約)", getattr(guard, "last_error", None),
                              "継続(要約なしのタイトルとリンクで配信)")
        print(f"[WARN] Gemini要約に失敗したため、全国主要ニュースを要約なし(見出しとリンク)で配信します({len(candidates)}件)。")
        return build_national_news_fallback(candidates, now, "AI要約の処理に失敗したため"), sports_items
    news_alerts.clear(state, "gemini_national")       # 呼び出しに成功=復旧。再発したらすぐ通知できるよう抑止を解除する
    if not summarized:
        print("[WARN] 主要ニュースの要約が0件だったため、この回の配信をスキップします。")
        news_alerts.record("gemini_national:empty", "news", "全国主要ニュース(Gemini要約)",
                           "要約が0件", "スキップ(この回の全国ニュースは配信されません)")
        return None, sports_items

    now_jst = now.strftime("%Y-%m-%d %H:%M")
    lines = [f"# 🌐 国内外の主要トップニュース ({now_jst} JST時点)", ""]
    for entry in summarized:
        lines.append(f"📌 【{entry['category']}】{entry['headline']}")
        for s in entry["summary_lines"]:
            lines.append(f"・{s}")
        lines.append(f"（出典: Yahoo!ニュース / <{entry['url']}>）")
        lines.append("")
    return "\n".join(lines).rstrip(), sports_items


MARKET_SIGNATURE_KEY = "_weekend_market_signature"


def _market_signature(nikkei, usdjpy, jgb):
    """「前回送信時と価格系の中身が同じか」を比較するための軽量な指紋を作る。
    土日の重複配信抑制にのみ使う(平日は常に送信するため参照しない)。
    経済ニュース(biz_new)はここに含めない: dedupe_new_items()が状態に
    書き込んだ時点で「新着」リストは実行のたびに空になっていく性質があり、
    含めてしまうと2回目以降のシグネチャが必ず変わって重複判定できなくなる
    (実データで確認済みの不具合)。新着ニュースの有無は呼び出し側で
    別途チェックし、新着があれば土日でも必ず送信する。
    """
    parts = {
        "nikkei": nikkei.get("price") if nikkei else None,
        "usdjpy": usdjpy,
        "jgb": jgb.get("price") if jgb else None,
    }
    return json.dumps(parts, ensure_ascii=False, sort_keys=True)


def _build_market_critical_only(state, now, gemini_client, guard):
    """便の合間の実行。未送信の経済ニュースのうち、まだ急変判定をしていない記事だけをGeminiに渡し、
    critical_alert のグループがあればそれだけを臨時配信する。無ければ何も送らない(記事は既送信にしないので、
    次の便でまとめて配信される)。戻り値は build_market_message と同じ (本文, 送信しないか)。"""
    prefix = market_news_curation.SCREENED_KEY_PREFIX
    unsent = [it for it in fetch_economy_news_candidates() if normalize_url(it["url"]) not in state]
    fresh = [it for it in unsent if prefix + normalize_url(it["url"]) not in state]
    if not fresh:
        return "[INFO] マーケット: 便の合間で、急変判定が未実施の新着はありません(次の便で配信)。", True
    guard = guard or gemini_guard.Guard(state)
    curated = market_news_curation.curate(fresh, gemini_client, GEMINI_MODEL_NAME,
                                          caller=lambda fn: guard.call(fn, priority=gemini_budget.PRIORITY_CRITICAL),
                                          rule_fallback=True)  # 急変判定はGemini失敗時にPython規則判定へ回す
    if curated is None:
        if market_news_curation.LAST_ERROR:
            record_gemini_failure("gemini_market", "market", "経済ニュースの急変判定(Gemini)", market_news_curation.LAST_ERROR,
                                  "継続(判定できなかった記事を未判定のまま即時配信)")
        # 2026-11-20(細川さん承認): 急変判定できなかった記事を次の便まで待たせない。
        # AIの判定なしで即時配信し、既送信にする(次の便で二重配信しない)。送信失敗時は呼び出し側がキーを戻す。
        dedupe_new_items(fresh, "url", state, now)
        for it in fresh:
            state[prefix + normalize_url(it["url"])] = now.isoformat()
        lines = [f"# ⚠️ 市場ニュース（急変判定できず・未判定で配信） ({now.strftime('%Y-%m-%d %H:%M')} JST時点)"]
        lines.extend(market_news_curation.render_groups({"groups": [], "ungrouped": fresh}))
        lines.append("-# AIによる急変判定はできていません。内容は各記事で確認してください")
        return "\n".join(lines), False
    news_alerts.clear(state, "gemini_market")
    for it in fresh:  # 判定済みの印。同じ記事でGeminiを繰り返し呼ばない
        state[prefix + normalize_url(it["url"])] = now.isoformat()
    critical = [g for g in curated["groups"] if g["critical_alert"]]
    if not critical:
        return f"[INFO] マーケット: 便の合間。急変なし(新着{len(fresh)}件は次の便で配信)。", True
    for g in critical:  # 臨時配信した記事だけ既送信にする
        dedupe_new_items(g["items"], "url", state, now)
    lines = [f"# 🚨 市場急変アラート ({now.strftime('%Y-%m-%d %H:%M')} JST時点・臨時配信)"]
    lines.extend(market_news_curation.render_groups({"groups": critical, "ungrouped": []}))
    lines.append("-# 株価・その他のニュースは次の定時便（朝・昼・夜）でまとめて配信します")
    return "\n".join(lines), False


def build_market_message(state, now, gemini_client=None, guard=None):
    """朝・昼・夜の便で、株価と新着の経済ニュースを送る(便の合間は市場急変だけ臨時配信。2026-10-12 B案)。
    便の中では株価は常に送り、経済ニュースは新着があるときだけ追記する。
    2026-08-28、細川さんの指定により、日経の取引時間中か否かで表示する
    指数・先物のセットを切り替える。
    """
    # 2026-10-12(B案): 配信は朝・昼・夜の1日3回。便の合間は市場急変(critical_alert)の記事だけを臨時で送る。
    slot = market_news_curation.due_slot(now, state)
    if slot is None:
        return _build_market_critical_only(state, now, gemini_client, guard)
    state[market_news_curation.slot_key(now, slot)] = now.isoformat()

    lines = []
    now_jst = now.strftime("%Y-%m-%d %H:%M")
    nikkei_hours = is_nikkei_trading_hours(now)
    session_label = "日経取引中" if nikkei_hours else "日経取引終了後"
    lines.append(f"# 💹 マーケット情報 ({now_jst} JST時点・{session_label}・{slot}の便)")

    lines.append("\n## 📈 株価")
    nikkei, nikkei_is_fallback = fetch_index_with_fallback("日経平均株価", fetch_nikkei225)
    if nikkei:
        arrow = "🔺" if not nikkei["change"].startswith("-") else "🔻"
        # 日経の取引時間外は、スクレイピング成功時でも表示値は前営業日終値
        # そのものになるため、フォールバック使用時と合わせて明記する
        # (2026-09-14、朝7時台等に「取得できませんでした」となる不具合の修正)。
        suffix = "（前営業日終値）" if (nikkei_is_fallback or not nikkei_hours) else ""
        lines.append(f"- 日経平均株価: **{nikkei['price']}円** {arrow} {nikkei['change']} ({nikkei['change_rate']}%){suffix}")
    else:
        lines.append("- 日経平均株価: 取得できませんでした")

    if nikkei_hours:
        # 日経取引中: 米国主要指数先物(前場・後場のうちに動くため先物を見る)
        for label in ("ダウ先物", "S&P500先物", "ナスダック先物"):
            lines.append(format_yf_line(label, FUTURES_TICKERS[label]))
        # SOX半導体指数は先物ティッカーを採用していないため、日経取引中も
        # 現物(株探、失敗時はyfinance確定終値)を表示する。この時間帯は米国市場が
        # 閉まっているため値は常に前営業日終値になる(2026-09-14、5指数を
        # 必ず表示する要件の対応で追加)。
        sox_conf = next(c for c in KABUTAN_US_INDICES if c["label"] == "SOX半導体指数")
        sox_data, _sox_is_fallback = fetch_index_with_fallback(
            sox_conf["label"], lambda c=sox_conf: fetch_kabutan_us_index(c["url"], c["label"])
        )
        if sox_data:
            arrow = "🔺" if not sox_data["change"].startswith("-") else "🔻"
            lines.append(
                f"- {sox_conf['label']}: **{sox_data['price']}** "
                f"{arrow} {sox_data['change']} ({sox_data['change_rate']}%)（前営業日終値）"
            )
        else:
            lines.append(f"- {sox_conf['label']}: 取得できませんでした")
    else:
        # 日経取引終了後: 米国主要指数(現物、株探)+ 日経平均先物(夜間の目安)
        us_hours = is_us_trading_hours(now)
        for idx_conf in KABUTAN_US_INDICES:
            idx_data, idx_is_fallback = fetch_index_with_fallback(
                idx_conf["label"], lambda c=idx_conf: fetch_kabutan_us_index(c["url"], c["label"])
            )
            if idx_data:
                arrow = "🔺" if not idx_data["change"].startswith("-") else "🔻"
                suffix = "（前営業日終値）" if (idx_is_fallback or not us_hours) else ""
                lines.append(
                    f"- {idx_conf['label']}: **{idx_data['price']}** "
                    f"{arrow} {idx_data['change']} ({idx_data['change_rate']}%){suffix}"
                )
            else:
                lines.append(f"- {idx_conf['label']}: 取得できませんでした")
        lines.append(format_yf_line("日経平均先物", FUTURES_TICKERS["日経平均先物"]))

    usdjpy = fetch_usdjpy()
    if usdjpy is not None:
        lines.append(f"- ドル円: **{usdjpy}円**")
    else:
        lines.append("- ドル円: 取得できませんでした")

    # コモディティ先物(WTI原油・金・コーヒー)は時間帯によらず常に表示。
    lines.append("\n## 🛢️ コモディティ先物")
    lines.append(format_yf_line("WTI原油先物", FUTURES_TICKERS["WTI原油先物"]))
    lines.append(format_yf_line("金先物", FUTURES_TICKERS["金先物"]))
    lines.append(format_yf_line("コーヒー先物", FUTURES_TICKERS["コーヒー先物"]))

    # 長期国債先物(2026-08-28、fetch_culture_news.pyから移管)。
    lines.append("\n## 📊 債券")
    jgb = fetch_jgb_futures()
    if jgb:
        arrow = "🔺" if jgb["change"] and not jgb["change"].startswith("-") else "🔻"
        change_text = f"{arrow} {jgb['change']}円" if jgb["change"] else "前日比不明"
        rate_text = f"({jgb['change_rate']}%)" if jgb["change_rate"] is not None else ""
        lines.append(f"- 長期国債先物(10年国債先物): **{jgb['price']}円** {change_text} {rate_text}")
    else:
        lines.append("- 長期国債先物(10年国債先物): 取得できませんでした")

    # 2026-09-13、細川さんの指定によりレイアウトを固定化。
    # 「📰 主要経済ニュース」枠は、取得失敗時も見出しごと消えることなく必ず出力する
    # (取得失敗時はその旨を明記)。「📺 日経CNBC 要約」枠は2026-09-22、
    # scripts/fetch_nikkei_cnbc_digest.py に分離統合したため削除。
    biz_all = fetch_economy_news_candidates()
    biz_new = dedupe_new_items(biz_all, "url", state, now)
    lines.append("\n## 📰 主要経済ニュース(日経・東洋経済)")
    if biz_new:
        # 2026-09-25追加: 同じ材料の記事をグループ化し、カテゴリ・重要度順に整理する
        # (market_news_curation.py)。失敗時は None が返り、従来の箇条書きに戻す。
        guard = guard or gemini_guard.Guard(state)
        curated = market_news_curation.curate(biz_new, gemini_client, GEMINI_MODEL_NAME,
                                              caller=lambda fn: guard.call(fn, priority=gemini_budget.PRIORITY_HIGH))
        if curated is None and market_news_curation.LAST_ERROR:
            record_gemini_failure("gemini_market", "market", "経済ニュースの材料整理(Gemini)", market_news_curation.LAST_ERROR,
                                  "継続(従来の箇条書き表示で配信)")
        elif curated is not None:
            news_alerts.clear(state, "gemini_market")
        if curated:
            lines.extend(market_news_curation.render_groups(curated, low_one_line=True))
        else:
            lines.extend(market_news_curation.render_flat(biz_new))
    else:
        lines.append("- 新着なし")

    message = "\n".join(lines)

    # 2026-09-13追加: 土日は株価・先物・コモディティが動かず、同じ静止データが
    # 数時間おきに連投される問題があったため、平日休場中(土日)に限り
    # 「前回送信時から価格系の中身が変わっておらず、かつ新着経済ニュースも
    # 無ければ送らない」判定を追加する。新着ニュースが1件でもあれば土日でも
    # 必ず送信する(ニュースを握りつぶさないため)。平日は取引時間中の値動きで
    # 通常は毎回変化するため対象外(抑制は土日限定に絞っている)。
    signature = _market_signature(nikkei, usdjpy, jgb)
    skip_as_duplicate = False
    if now.weekday() >= 5 and not biz_new and state.get(MARKET_SIGNATURE_KEY) == signature:
        skip_as_duplicate = True
        print("[INFO] 休場中(土日)で前回配信からマーケット情報に変化が無いため、配信をスキップします。")
    state[MARKET_SIGNATURE_KEY] = signature

    return message, skip_as_duplicate


SPORTS_LEAK_COLOR = 0x2C7A7B


def build_sports_leak_message(sports_items, now):
    """一般ニュースフィードに混入していたスポーツ記事を、#webhook_news ではなく
    #webhook_sports_culture 側へ回すためのメッセージを組み立てる。
    """
    if not sports_items:
        return None
    # 2026-10-27: 同じ見出しが媒体違い・URL違いで複数入るため、見出しで1件にまとめる(重複通知の防止)。
    seen, unique = set(), []
    for item in sports_items:
        key = _sports_title_key(item["title"])
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    # 2026-10-06: 巨大な「#」見出し+絵文字をやめ、太字1行+小さな補足に整理(共通原則は discord_style.py)。
    lines = [discord_style.heading("スポーツ記事"),
             discord_style.subtext(f"一般ニュースフィードで検知 ・ {now.strftime('%m/%d %H:%M')} JST")]
    for item in unique:
        lines.append(discord_style.bullet_link(item["title"], item["url"]))
    return "\n".join(lines)


def _sports_title_key(title):
    """媒体名(末尾の「 - 媒体」)と記号・空白・全半角の違いを除いた見出しの比較キー。"""
    body = local_news_filter.split_source(title)[0]
    return re.sub(r"[\s　]+", "", unicodedata.normalize("NFKC", body)).lower()


ANZN_EMBED_COLOR = 0xE53E3E  # 赤枠(Discord Embedの左側カラーバー)
ANZN_EMBED_FIELD_LIMIT = 25  # Discord Embedのfields上限


MAC_SENT_PATH = "state/anzn_mac_sent.json"  # 自宅Mac(anzn_local.py)が送った記事キー。Macが GitHub API で更新する


def load_mac_sent_keys(path=None):
    path = path or MAC_SENT_PATH
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        return set(data) if isinstance(data, dict) else set()
    except (OSError, ValueError):
        return set()


def run_mastodon_anzn(state, now, webhook):
    """2026-10-02: Macが止まっていても県央の災害発生情報を届けるクラウド側の主経路(mastodon_anzn.py)。
    取得失敗は異常通知だけで、他の配信は止めない。送信に失敗した回は記事キー・カーソルとも確定しない。
    戻り値は had_error(Discord送信失敗のみ True)。"""
    cursor = mastodon_anzn.get_cursor(state)
    try:
        posts, truncated = mastodon_anzn.fetch_since(cursor)
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] あんぜんねっとMastodonの取得に失敗しました: {news_alerts.short_error(err)}")
        news_alerts.record("mastodon_anzn_fetch", "local", "あんぜんねっと(公式Mastodon経由)",
                           f"取得失敗 {news_alerts.short_error(err)}", "継続(自宅Mac経路のみで配信)")
        return False
    if cursor is None:
        # 初回: 過去分を大量に送らないよう、カーソルを最新に合わせるだけにする
        if posts:
            mastodon_anzn.set_cursor(state, posts[0]["id"], now)
        print(f"[INFO] あんぜんねっとMastodon: 初回のためカーソルを最新に設定しました({len(posts)}件は送信しません)。")
        return False
    if truncated:
        news_alerts.record("mastodon_anzn_truncated", "local", "あんぜんねっと(公式Mastodon経由)",
                           f"ページ送りの上限({mastodon_anzn.MAX_PAGES}ページ)に達しました",
                           "継続(それより古い分は自宅Mac経路の履歴で補完)")
    send, cursor_to, waiting = mastodon_anzn.select_to_send(posts, state, load_mac_sent_keys(), now)
    print(f"[INFO] あんぜんねっとMastodon: 新着投稿{len(posts)}件 / 県央の災害発生情報で未配信{len(send)}件 / 猶予中{waiting}件")
    if send:
        embed = build_anzn_alert_embed(send, now)
        embed["embeds"][0]["footer"]["text"] = embed["embeds"][0]["footer"]["text"].replace(
            "あんぜんねっと(埼玉県央)", "あんぜんねっと(埼玉県央)・公式Mastodon経由")
        if not send_embed_to_discord(webhook, embed):
            news_alerts.record("discord_send_mastodon_anzn", "local", "Discord送信(あんぜんねっと・Mastodon経由)",
                               "送信失敗(ログにHTTPステータスあり)", "スキップ(既送信にせず次回再送)")
            return True
        for item in send:
            state[item["key"]] = now.isoformat()
    if cursor_to:
        mastodon_anzn.set_cursor(state, cursor_to, now)
    return False


def build_anzn_alert_embed(anzn_new, now):
    """あんぜんねっとの新着を、最上部に表示される赤色のDiscord Embedとして組み立てる。
    火災・消防出動情報という速報性・緊急性の高い情報のため、他の一般ニュースとは
    視覚的に分離し、常に最優先(最上部)で配信する。
    """
    if not anzn_new:
        return None

    fields = []
    for item in anzn_new[:ANZN_EMBED_FIELD_LIMIT]:
        value = item["summary"]
        if item["url"]:
            value += f"\n[詳細を見る]({item['url']})"
        fields.append({
            "name": f"🚒 {item['datetime']}［{item['city']}］",
            "value": value[:1024],
            "inline": False,
        })

    now_jst = now.strftime("%Y-%m-%d %H:%M")
    return {
        "embeds": [{
            "title": "🚨 北本市安全安心情報(新着) — 火災・消防出動速報",
            "color": ANZN_EMBED_COLOR,
            "fields": fields,
            "footer": {"text": f"あんぜんねっと(埼玉県央) / {now_jst} JST時点"},
        }]
    }


def send_embed_to_discord(webhook_url, embed_payload):
    if not webhook_url:
        print("[ERROR] Webhook URLが設定されていないため送信をスキップします。")
        return False
    try:
        resp = requests.post(webhook_url, json=embed_payload, timeout=REQUEST_TIMEOUT)
        if resp.status_code >= 300:
            print(f"[ERROR] Discord Embed送信に失敗しました(HTTP {resp.status_code}): {resp.text[:300]}")
            return False
        return True
    except Exception as err:  # noqa: BLE001
        print(f"[ERROR] Discord Embed送信中に例外が発生しました: {news_alerts.redact(err)}")
        return False


def chunk_message(text, limit=DISCORD_CHUNK_LIMIT):
    """Discordの1メッセージ2000文字制限に収まるよう、改行単位で分割する。
    2026-09-25追加: 経済ニュースの媒体リンク行(先頭が「　└ 」)は直前の見出し行と
    別メッセージに泣き別れないよう、見出し行ごと次のメッセージへ送る
    (この接頭辞を使うのはmarket_news_curationの出力だけで、他チャンネルの分割結果は不変)。
    """
    lines = text.split("\n")
    chunks = []
    current = ""
    for line in lines:
        candidate = (current + "\n" + line) if current else line
        if len(candidate) > limit:
            carry = ""
            if line.startswith(market_news_curation.CONTINUATION_PREFIX) and "\n" in current:
                current, carry = current.rsplit("\n", 1)
            if current:
                chunks.append(current)
            current = (carry + "\n" + line) if carry else line
        else:
            current = candidate
    if current:
        chunks.append(current)
    return chunks


def send_to_discord(webhook_url, message):
    if not webhook_url:
        print("[ERROR] Webhook URLが設定されていないため送信をスキップします。")
        return False

    ok = True
    for chunk in chunk_message(message):
        try:
            resp = requests.post(webhook_url, json={"content": chunk}, timeout=REQUEST_TIMEOUT)
            if resp.status_code >= 300:
                print(f"[ERROR] Discord送信に失敗しました(HTTP {resp.status_code}): {resp.text[:300]}")
                ok = False
        except Exception as err:  # noqa: BLE001
            print(f"[ERROR] Discord送信中に例外が発生しました: {news_alerts.redact(err)}")
            ok = False
    return ok


# 2026-09-26(N3): 自宅Macの起動係(scripts/dispatch_workflows.py)が動いていれば、この処理は
# 30分程度ごとに実行される。MAC_DISPATCHER=on のときだけ前回実行時刻を記録し、間隔が
# 大きく空いた場合(Macの停止・スリープ・gh認証切れ)を異常通知する。未設定なら何もしない。
LAST_RUN_KEY = "_last_run_at"
DISPATCHER_GAP_ALERT_MINUTES = 270   # 2026-10-27: news.yml の起動間隔が4時間になったため 150→270分(4時間+余裕)。これ以下だと毎回誤検知する


def check_dispatcher_gap(state, now):
    if os.environ.get("MAC_DISPATCHER", "").strip().lower() != "on":
        return
    last = state.get(LAST_RUN_KEY)
    if last:
        try:
            gap = (now - datetime.datetime.fromisoformat(last)).total_seconds() / 60
        except (TypeError, ValueError):
            gap = 0
        if gap > DISPATCHER_GAP_ALERT_MINUTES:
            news_alerts.record("dispatcher_gap", "news", "定期実行の間隔(自宅Macの起動係)",
                               f"前回実行から{gap:.0f}分空きました(Macの停止・スリープ・gh認証切れの可能性)",
                               "継続(cronの頻度に戻っています)")
    state[LAST_RUN_KEY] = now.isoformat()


def _rollback_new_keys(state, keys_before, keep_items=()):
    """2026-09-26(N5): Discord送信に失敗した区画で新たに既送信記録したキーを取り消す
    (次回実行で再送させるため)。"_"で始まる管理キー(異常通知・土日シグネチャ)と、
    別チャンネルへ送信済みのkeep_items(スポーツ振り分け分)は残す。戻り値は取り消した件数。
    """
    keep = {normalize_url(it["url"]) for it in keep_items if it.get("url")}
    removed = 0
    for key in set(state) - keys_before:
        if key.startswith("_") or key in keep:
            continue
        state.pop(key, None)
        removed += 1
    return removed


def _handle_sports_leak(sports_items, sports_webhook, now, source_label):
    """ローカル/全国いずれかのフィードに混入していたスポーツ記事を扱う共通処理。戻り値はhad_errorか否か。

    2026-10-29: スポーツ記事は配信対象外(細川さんの指示)。#webhook_sports_culture へも送らず、ここで除外する。
    記事は既送信として記録されたままなので、次回以降に再び拾われることはない。
    (build_sports_leak_message と sports_webhook は後方互換のため残しているが、ここからは使わない。)
    """
    if not sports_items:
        return False
    print(f"[INFO] スポーツ記事は配信対象外のため送信しません({source_label}): {len(sports_items)}件")
    for item in sports_items:
        print(f"  除外: {item['title']}")
    return False


def main():
    local_webhook = os.environ.get("DISCORD_WEBHOOK_LOCAL")
    news_webhook = os.environ.get("DISCORD_WEBHOOK_NEWS")
    market_webhook = os.environ.get("DISCORD_WEBHOOK_MARKET")
    sports_webhook = os.environ.get("DISCORD_WEBHOOK_SPORTS_CULTURE")
    gemini_api_key = os.environ.get("GEMINI_API_KEY")

    if not local_webhook and not news_webhook and not market_webhook:
        print("[ERROR] DISCORD_WEBHOOK_LOCAL / DISCORD_WEBHOOK_NEWS / DISCORD_WEBHOOK_MARKET "
              "のいずれも設定されていません。")
        sys.exit(1)
    if news_webhook and not gemini_api_key:
        # 主要ニュースの要約生成にGeminiを使うため、#webhook_news配信には必須。
        print("[ERROR] 環境変数 GEMINI_API_KEY が設定されていません"
              "(主要ニュースの要約生成に必要です)。")
        sys.exit(1)

    gemini_client = None
    if gemini_api_key:
        from google import genai
        gemini_client = genai.Client(api_key=gemini_api_key)

    now = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=9)))
    try:
        state = load_seen_state()
    except StateCorruptError as err:
        # 2026-10-13: 壊れた状態を空として扱うと既送信記録が消え、全件を再送する。送信せず停止し、ファイルはそのまま残す。
        print(f"[ERROR] {err}。配信を中止します(既送信記録は変更していません)。")
        sys.exit(1)
    state = prune_old_entries(state, now)
    check_dispatcher_gap(state, now)
    gemini_guard_obj = gemini_guard.Guard(state)     # 2026-10-09: 全国ニュース要約・経済ニュース整理で共有(待機状態はstateに保存)

    had_error = False

    # ローカル系(#webhook_local): あんぜんねっと(北本市安全安心情報) + 埼玉・県央ローカルニュース。
    # 全国ニュースとは完全に別メッセージ・別Webhookで送信し、混在させない。
    if local_webhook:
        if anzn_via_mac():
            print("[INFO] ANZN_SOURCE=mac のため、あんぜんねっと本体は自宅Macから配信します(ここでは公式Mastodon経由の分だけ扱う)。")
            if run_mastodon_anzn(state, now, local_webhook):
                had_error = True
        else:
            keys_before_anzn = set(state)
            anzn_new = fetch_anzn_new_items(state, now)
            anzn_embed = build_anzn_alert_embed(anzn_new, now)
            if anzn_embed:
                print("=== あんぜんねっと新着(赤枠強調・最優先送信) ===")
                print(anzn_new)
                if not send_embed_to_discord(local_webhook, anzn_embed):
                    _rollback_new_keys(state, keys_before_anzn)
                    news_alerts.record("discord_send_anzn_embed", "local", "Discord送信(あんぜんねっと新着)", "送信失敗(ログにHTTPステータスあり)", "スキップ(既送信にせず次回再送)")
                    had_error = True
            else:
                print("[INFO] あんぜんねっとの新着はありませんでした。")

        keys_before_local = set(state)
        local_message, local_sports_items = build_local_news_message(state, now)
        if local_message:
            print("=== ローカルニュースメッセージ(新着あり) ===")
            print(local_message)
            if not send_to_discord(local_webhook, local_message):
                _rollback_new_keys(state, keys_before_local, keep_items=local_sports_items)
                news_alerts.record("discord_send_local_message", "local", "Discord送信(埼玉・県央ローカルニュース)", "送信失敗(ログにHTTPステータスあり)", "スキップ(既送信にせず次回再送)")
                had_error = True
        else:
            print("[INFO] 新着のローカルニュースはありませんでした。送信をスキップします。")

        if _handle_sports_leak(local_sports_items, sports_webhook, now, "埼玉ローカルニュース"):
            had_error = True
    else:
        print("[WARN] DISCORD_WEBHOOK_LOCAL が未設定のため、ローカルニュース配信をスキップします。")

    # 全国系(#webhook_news): 主要ニュース(Yahoo!トップピックス)のみ。
    if news_webhook:
        keys_before_national = set(state)
        national_message, national_sports_items = build_national_news_message(gemini_client, state, now, gemini_guard_obj)
        if national_message:
            print("=== 全国ニュースメッセージ(新着あり) ===")
            print(national_message)
            if not send_to_discord(news_webhook, national_message):
                _rollback_new_keys(state, keys_before_national, keep_items=national_sports_items)
                news_alerts.record("discord_send_national_message", "news", "Discord送信(全国主要ニュース)", "送信失敗(ログにHTTPステータスあり)", "スキップ(既送信にせず次回再送)")
                had_error = True
        else:
            print("[INFO] 新着の全国ニュースはありませんでした。送信をスキップします。")

        if _handle_sports_leak(national_sports_items, sports_webhook, now, "一般ニュースフィード"):
            had_error = True
    else:
        print("[WARN] DISCORD_WEBHOOK_NEWS が未設定のため、全国ニュース配信をスキップします。")

    if market_webhook:
        keys_before_market = set(state)
        market_message, skip_as_duplicate = build_market_message(state, now, gemini_client, gemini_guard_obj)
        print("=== マーケットメッセージ ===")
        print(market_message)
        if skip_as_duplicate:
            print("[INFO] 便の合間(急変なし)または土日の重複配信のため、Discordへの送信はスキップしました(ログには残しています)。")
        elif not send_to_discord(market_webhook, market_message):
            _rollback_new_keys(state, keys_before_market)
            news_alerts.record("discord_send_market_message", "market", "Discord送信(マーケット情報)", "送信失敗(ログにHTTPステータスあり)", "スキップ(既送信にせず次回再送)")
            had_error = True
    else:
        print("[WARN] DISCORD_WEBHOOK_MARKET が未設定のため、マーケット配信をスキップします。")

    # 2026-09-26追加: 実行中に記録した重要な異常を、最後にまとめてDiscordへ通知する
    # (news_alerts.py。通知の成否は終了コードに影響させない)。
    news_alerts.flush({"local": local_webhook, "news": news_webhook, "market": market_webhook},
                      send_to_discord, state, now, embed_fn=send_embed_to_discord)

    save_seen_state(state)

    if had_error:
        sys.exit(1)


if __name__ == "__main__":
    main()
