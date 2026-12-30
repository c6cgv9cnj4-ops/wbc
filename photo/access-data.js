// 交通・駐車場・休業日の確認済みデータ。推測は書かず、公式ページで確かめた内容だけを載せる。
// checked = 確認日。timesUntil を過ぎたら、画面は具体的な時刻を出さず「要再確認」と表示する。
(function (root) {
    'use strict';
    const BUS = {
        checked: '2026-12-29', timesUntil: '2027-03-12', // 春のダイヤ改正期より前まで
        stop: '団地東', station: '北本駅西口', rideMin: 8,
        url: 'https://transfer-internal.navitime.biz/kawagoebus/pc/diagram/BusDiagram?linkId=00064329&nodeId=00382569&updown=0',
        // 土曜・日曜祝日（同一ダイヤ）。17:19より後は団地東を通らず、停留所「北本団地」から出る
        toStation: '06:13 06:33 06:54 07:19 07:42 07:54 08:08 08:24 08:53 09:21 09:47 10:19 10:49 11:04 11:19 11:34 11:49 12:04 12:19 12:34 13:04 13:34 14:04 14:34 15:04 15:34 16:04 16:34 16:49 17:07 17:19',
        toStationLate: '17:32 17:45 17:58 18:24 19:17 19:39 20:02 20:23 20:45 21:30 21:50',
        fromStation: '07:03 07:52 08:05 08:20 08:35 09:03 09:31 10:00 10:30 11:00 11:15 11:30 11:45 12:00 12:15 12:30 12:45 13:15 13:45 14:15 14:45 15:15 15:45 16:15 16:45 17:00 17:22 17:35 17:48 18:05 18:16 18:39 19:09 19:31 19:54 20:15 20:37 20:59 21:22 21:42 22:02'
    };
    const ROUTES = typeof module !== 'undefined' && module.exports ? require('./access-routes.js') : root.AccessRoutes || {};
    const YT = ['Yahoo!路線情報', 'https://transit.yahoo.co.jp/'];
    // kinds = 行程表が合っている被写体の種類（夕景の行程を日中の花に使わないため）
    // travel = 団地東のバス停から現地までの合計分（バス・乗換待ち・徒歩を含む）
    const SPOTS = {
        'spot-7': {
            checked: '2026-12-29', kinds: ['sunset'], walk: 30, timesUntil: '2027-01-11', travel: 100, station: '吹上(埼玉県)',
            pitch: '夕日を背にした日本一長い水管橋（全長1,101m）と、富士山のシルエット',
            go: [['14:04', '団地東', 'バス'], ['14:12', '北本駅西口', ''], ['14:31', '北本駅', '高崎線・下り普通'], ['14:43', '吹上駅', '南口から徒歩 約30分（約2km）'], ['15:15', '荒川の土手に到着', '']],
            back: [['17:50', '吹上駅', '高崎線・上り普通'], ['18:01', '北本駅', ''], ['18:16', '北本駅西口', 'バス'], ],
            fare: '電車 片道253円（IC）＋バス代',
            best: '電車が確実',
            parking: '隣のコスモスアリーナふきあげは12/28〜1/4が休館。駐車場が使えるか確認できていないため、この期間は電車を推奨。',
            caution: '富士山が見えるかは空気の澄み具合しだい。帰りは暗い土手道なのでライトを持参。',
            sources: [['JR東日本 北本駅時刻表', 'https://timetables.jreast.co.jp/timetable/list0590.html'], ['コスモスアリーナふきあげ', 'https://cosmos-arena.com/cosmosarena/'], ['埼玉県 水管橋資料', 'https://www.pref.saitama.lg.jp/documents/242580/news2023092901.pdf']]
        },
        'spot-98': {
            checked: '2026-12-29', seasonOk: true, kinds: ['night'], walk: 3, timesUntil: '2027-01-03', travel: 195, station: 'あしかがフラワーパーク',
            closed: ['2026-12-31'], open: [930, 1290],
            pitch: '500万球のイルミネーション。空に青みが残る点灯直後がいちばん色が出る',
            go: [['12:34', '団地東', 'バス'], ['12:42', '北本駅西口', ''], ['13:16', '北本駅', '高崎線・下り'], ['14:18', '高崎駅', '乗り換え'], ['14:37', '高崎駅', '両毛線'], ['15:49', 'あしかがフラワーパーク駅', '徒歩3分']],
            back: [['18:34', 'あしかがフラワーパーク駅', '両毛線'], ['19:52', '高崎駅', '乗り換え'], ['20:07', '高崎駅', '高崎線・上り'], ['21:08', '北本駅', ''], ['21:22', '北本駅西口', 'バス（最終は22:02）']],
            fare: '電車 片道1,782円（IC）＋バス代／入園 夜の部1,500円',
            best: '乗り換え1回の高崎回りが楽',
            parking: '普通車300台＋無料臨時駐車場。12/29は一部閉鎖の案内あり。混雑時は足利駅側に停めて1駅6分のパーク＆トレインライド（1/11まで。中橋緑地北は300台・1回200円・5〜23時）。',
            caution: '1/3までは15:30開園・21:30閉園、点灯は16:30ごろ。帰りの駅は混むので先にICカードへ入金。',
            sources: [['公式 入園料・開園時間', 'https://www.ashikaga.co.jp/fee.html'], ['公式 アクセス', 'https://www.ashikaga.co.jp/access.html'], ['Yahoo!路線情報', 'https://transit.yahoo.co.jp/']]
        },
        'spot-11': {
            checked: '2026-12-29', notBefore: '2027-01-16', station: '長瀞', open: [580, 1020],
            pitch: '宝登山のロウバイ。山頂から武甲山と秩父の街を背景に撮れる',
            kinds: ['plant'], fare: '電車 片道1,191円／ロープウェイ 往復1,200円（片道700円）', best: '長瀞駅から山麓駅へ。1/16〜1/31は無料シャトルバス（土休日は9:40から約15分間隔）',
            parking: '宝登山麓駐車場 約150台、土休日700円。山麓駅まで徒歩3分。',
            caution: '観光協会の記録では、前季の見頃は2月下旬。訪問前に開花状況を確認。',
            wait: 'ロウバイは1/16以降が狙い目（無料シャトルもこの日から）',
            sources: [['宝登山ロープウェイ', 'https://hodosan-ropeway.co.jp/access/'], ['長瀞町観光協会 開花状況', 'https://www.nagatoro.gr.jp/category/flower_topics/flower_robai/'], YT]
        },
        'spot-109': {
            checked: '2026-12-29', closedRange: [['12-29', '01-03']], closedMonday: true, open: [570, 960],
            caution: '谷中湖周辺の利用は12〜2月が9:30〜16:00。12/29〜1/3と月曜は利用不可。',
            wait: '谷中湖周辺は1/3まで利用不可',
            sources: [['国土交通省 利根川上流河川事務所', 'https://www.ktr.mlit.go.jp/tonejo/tonejo_index029.html']]
        },
        'spot-1': {
            checked: '2026-12-29', walkOnly: true, kinds: ['bird'], timesUntil: '2027-02-28', travel: 40, walk: 40,
            pitch: '団地から歩いて行ける野鳥の森。湿地にジョウビタキやタシギ、運がよければルリビタキとカワセミ',
            go: [['06:20', '北本団地', '徒歩 約40分（距離からの概算・約3km）'], ['07:00', '北本自然観察公園', '']],
            back: [['09:30', '北本自然観察公園', '徒歩 約40分'], ['10:10', '北本団地', '']],
            fare: '無料。バスなら北本駅西口から約15分・片道280円（自然観察公園前）', best: '歩きが早い',
            parking: '無料。晴れて風のない日は混雑。満車時は北里大学メディカルセンターの有料駐車場。',
            caution: '三脚は人が通れる位置に。鳥を音声や餌で呼ばない。自然学習センターは9時から（1/2・1/3は16時まで、12/31と1/1は休館）。',
            sources: [['北本自然観察公園 公式', 'https://www.saitama-shizen.info/']]
        },
        'spot-124': {
            checked: '2026-12-29', seasonOk: true, waitUntil: '2027-01-07', kinds: ['night'], station: '芦ヶ久保', notBefore: '2027-01-08', closedSpan: [['2027-02-24', '2027-12-31']], open: [540, 1200],
            pitch: '高さ30m・幅200mの氷の斜面を色で照らすライトアップ',
            fare: '電車 片道1,498円（IC）／入場 1,000円、電車利用の割引券で700円', best: '芦ヶ久保駅の改札内で割引券を取る',
            parking: '第二駐車場100台、旧芦ヶ久保小学校60台。土日祝のライトアップに車で行く場合は事前予約が必須。',
            caution: '開催は1/8〜2/23の予定。氷の状態で変わるため、出発前に公式で確認。土日祝は昼夜入替制で、夜は1月17:00から、2月17:45から20:00まで。防寒と滑りにくい靴を。',
            wait: '1/8から開催予定',
            sources: [['横瀬町観光協会', 'https://www.yokoze.org/hyouchuu/'], ['西武鉄道 発表資料', 'https://www.seiburailway.jp/newsroom/news/file/20261126_ashigakubo.pdf'], YT]
        },
        'spot-125': {
            checked: '2026-12-29', kinds: ['sunset'], station: '吹上(埼玉県)',
            pitch: '高さ約19mの円墳の頂上から、開けた空と夕焼けを撮る',
            fare: '電車 片道253円（IC）＋朝日バス250円', best: '吹上駅から朝日バス',
            parking: '無料。乗用車295台。',
            caution: '帰りは暗いのでライトを持参。富士山が見えるかは確認できていない。',
            sources: [['さきたま史跡の博物館', 'https://sakitama-muse.spec.ed.jp/%E3%82%A2%E3%82%AF%E3%82%BB%E3%82%B9'], ['朝日バス 産業道路', 'https://transfer-internal.navitime.biz/asahibus/pc/diagram/BusDiagram?linkId=00072794&nodeId=00450441&updown=1'], YT]
        },
        'spot-126': {
            checked: '2026-12-29', station: '川越', closedSpan: [['2026-12-01', '2027-03-31']],
            wait: '町の発表では12/7時点で3羽だけ。増えたら提案に戻す', best: '車が現実的', fare: '',
            parking: '専用駐車場30台・無料（八幡団地越辺川駐車場）。',
            caution: '見られるのは早朝7時ごろまでと夕方16時ごろ。日中はほとんどいない。',
            sources: [['川島町 白鳥', 'https://www.town.kawajima.saitama.jp/1821.htm']]
        },
        'spot-127': {
            checked: '2026-12-29', kinds: ['plant'], station: '土呂', open: [540, 960], closedRange: [['12-29', '01-03']], closedSpan: [['2027-01-14', '2027-02-07']], closedWeekday: 4,
            pitch: '冬の盆栽。葉を落とした枝ぶりを日中の光で撮る',
            fare: '電車 片道341円（IC）／観覧料310円', best: '土呂駅から徒歩5分',
            parking: '39台、2時間まで無料。', wait: '1/3まで年末年始休館、1/14〜2/7は照明工事で休館',
            caution: '館内は撮影できない場所があるので、受付で確認。木曜休館、入館は15:30まで。',
            sources: [['大宮盆栽美術館', 'https://www.bonsai-art-museum.jp/ja/access/'], YT]
        },
        'spot-128': {
            checked: '2026-12-29', kinds: ['plant'], station: '越生',
            pitch: '山あいの梅林。例年の見頃は2月下旬から3月上旬',
            fare: '電車 片道993円（IC）＋路線バス／入園500円', best: '越生駅からバス約12分',
            parking: '約500台、梅まつり中は普通車500円。見頃の土日は午前中に満車になりやすい。',
            caution: '2027年の梅まつりは2/13〜3/17とする情報サイトがあるが、町の発表は未確認。開花と日程を公式で確認。',
            sources: [['レッツエンジョイ東京', 'https://www.enjoytokyo.jp/event/2096830/'], YT]
        },
        'spot-129': {
            checked: '2026-12-29', station: '鴻巣', fare: '', best: '北本から1駅の鴻巣駅東口直結',
            pitch: '日本一高いピラミッドひな壇。天気が悪い日でも撮れる',
            parking: 'エルミこうのす700台、1時間無料（高さ制限2.1m）。',
            caution: '2027年の日程は未発表。2026年は2/20〜3/7だった。',
            sources: [['鴻巣びっくりひな祭り 公式', 'https://kounosubina.jp/']]
        },
        'spot-29': { checked: '2026-12-29', kinds: ['sunset'], station: '葛西臨海公園', fare: '電車 片道1,034円（IC）', best: '東京駅で京葉線に乗り換え', parking: '有料。休日は長時間待ちになることがある。', caution: '園内は常時開園。クリスタルビューは17時まで（入館16:30まで）。', sources: [['都立公園 葛西臨海公園', 'https://www.tokyo-park.or.jp/park/kasairinkai/'], YT] },
        'spot-20': { checked: '2026-12-29', kinds: ['sunset', 'night'], station: 'お台場海浜公園', fare: '電車 片道1,227円（IC）', best: '新橋からゆりかもめ', sources: [YT] },
        'spot-36': { checked: '2026-12-29', kinds: ['sunset', 'night'], station: '羽田空港第３ターミナル(京急)', fare: '電車 片道1,361円（IC）', best: '品川から京急', caution: '展望デッキの利用時間は空港公式で確認。', sources: [YT] },
        'spot-42': { checked: '2026-12-29', kinds: ['sunset'], station: '池尻大橋', open: [420, 1260], fare: '電車 片道1,042円（IC）', best: '渋谷から1駅、池尻大橋駅から徒歩3分', caution: '7:00〜21:00。荒天時は閉園することがある。', sources: [['目黒区 目黒天空庭園', 'https://www.city.meguro.tokyo.jp/douro/shisetsu/sports/tenku.html'], YT] },
        'spot-43': { checked: '2026-12-29', kinds: ['sunset'], station: '多摩川', fare: '電車 片道1,129円（IC）', best: '渋谷から東横線', sources: [YT] },
        'spot-28': { checked: '2026-12-29', kinds: ['plant'], station: '後楽園', open: [540, 1020], closedRange: [['12-29', '01-01']], fare: '電車 片道893円（IC）／入園300円', best: '池袋から丸ノ内線、後楽園駅から徒歩6分', parking: '駐車場なし。', caution: '9:00〜17:00、入園は16:30まで。', sources: [['都立庭園 小石川後楽園', 'https://www.tokyo-park.or.jp/park/koishikawakorakuen/'], YT] },
        'spot-17': { checked: '2026-12-29', kinds: ['plant'], station: '新宿御苑前', closedMonday: true, closedRange: [['12-29', '01-03']], fare: '電車 片道981円（IC）', best: '新宿で丸ノ内線に乗り換え', caution: '開園時間・入園料・三脚の可否は公式で確認。', sources: [YT] },
        'spot-46': { checked: '2026-12-29', kinds: ['plant'], station: '鎌倉', fare: '電車 片道1,782円（IC）', best: '戸塚で乗り換え1回', caution: '2026年の正月ぼたん庭園は9:00〜16:30、500円、2月中旬まで。2027年の日程は公式で確認。戸塚の乗り換えは1分なので、間に合わなければ次の横須賀線へ。', sources: [YT] },
        'spot-5': { checked: '2026-12-29', kinds: ['arch'], station: '川越', fare: '電車 片道616円（IC）', best: '大宮で埼京線・川越線に乗り換え', sources: [YT] },
        'spot-123': { checked: '2026-12-29', kinds: ['plant'], station: '大宮公園', fare: '電車 片道498円（IC）', best: '大宮公園駅から徒歩約20分', parking: '無料。梅まつり中は梅林横の駐車場が陶器市の会場になる可能性あり。', caution: '陶器市は2/5〜2/19の予定。梅まつり本体の日程は未確認。', sources: [['全国大陶器市', 'https://dai-toukiichi.com/event/2027omiya'], YT] }
    };

    const iso = d => d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0');
    const weekday = d => new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay();
    function closedOn(id, d) {
        const a = SPOTS[id], k = iso(d), md = k.slice(5);
        if (!a) return false;
        if ((a.closed || []).includes(k) || (a.closedMonday && weekday(d) === 1)) return true;
        if (a.notBefore && k < a.notBefore && k >= '2026-12-01') return true;
        if (a.closedWeekday != null && weekday(d) === a.closedWeekday) return true;
        if ((a.closedSpan || []).some(r => k >= r[0] && k <= r[1])) return true;
        return (a.closedRange || []).some(r => r[0] <= r[1] ? md >= r[0] && md <= r[1] : md >= r[0] || md <= r[1]);
    }
    function timesValid(a, d) { return !!(a && a.go && a.timesUntil && iso(d) >= a.checked && iso(d) <= a.timesUntil && [0, 6].includes(weekday(d))); }
    // その日に使える行程を重ねた交通データ。手入力の行程が有効ならそれを優先する
    function at(id, d) {
        const base = SPOTS[id] || {};
        if (timesValid(base, d)) return base;
        const k = iso(d), r = (ROUTES[id] || []).find(x => k >= x.from && k <= x.until);
        return r ? Object.assign({}, base, r, { timesUntil: r.until }) : base;
    }
    // 団地の停留所から現地まで・現地から団地までの実績（時刻表で調べた行程のうち長いほう）。無ければ null
    function known(id) {
        const base = SPOTS[id] || {}, list = (ROUTES[id] || []).concat(base.go ? [base] : []).filter(r => r.go && r.back);
        if (!list.length) return null;
        const back = r => toMin(r.back[r.back.length - 1][0]) - toMin(r.back[0][0]) + (base.walkOnly ? 0 : 12 + (r.walk != null ? r.walk : base.walk || 0));
        return { go: Math.max(...list.map(r => r.travel)), back: Math.max(...list.map(back)) };
    }
    // 距離だけの計算は、乗り換え待ち・駅からの徒歩・団地のバスを含まず短く出る。調べた行程との差をもとに上乗せする
    // raw = 距離からの分, urban = 東京・神奈川・千葉, km = 出発地と団地の距離, homeRaw = 団地からの raw
    function doorToSpot(id, raw, urban, km, homeRaw) {
        const k = known(id), near = Math.max(0, 1 - km / 40);
        if (k && km < 5) return k.go;
        const margin = urban ? 15 + 15 * near : 35 + (Math.min(raw, 70) - 35) * near;
        return Math.round(raw + Math.max(margin, k ? (k.go - homeRaw) * near : 0));
    }
    const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
    // 駅に by 分までに着ける最後のバス（乗り換え6分込み）。土日のみ
    function busBefore(by, d) {
        if (![0, 6].includes(weekday(d)) || iso(d) > BUS.timesUntil) return null;
        const pick = (list, stop, ride) => list.split(' ').filter(t => toMin(t) + ride + 6 <= by).slice(-1).map(t => ({ t: t, stop: stop, arrive: toMin(t) + ride }))[0];
        return pick(BUS.toStationLate, '北本団地', 12) || pick(BUS.toStation, BUS.stop, BUS.rideMin) || null;
    }
    const api = { BUS, SPOTS, at, iso, weekday, closedOn, timesValid, busBefore, toMin, known, doorToSpot };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.AccessData = api;
})(typeof window !== 'undefined' ? window : globalThis);
