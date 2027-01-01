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
    const FAR = typeof module !== 'undefined' && module.exports ? require('./access-far.js') : root.AccessFar || {};
    const E = typeof module !== 'undefined' && module.exports ? require('./access-early.js') : root.AccessEarly;
    // 始発で行く早朝の行程。out = 団地を出る時刻, at = 現地に着いて撮り始める時刻（分）
    function dawnOf(id, sub) {
        const v = E.EARLY[id];
        return v && new RegExp(v[5]).test(sub.label) ? { out: v[0] - E.TO_STATION, train: v[0], arrive: v[1], at: v[1] + v[2], walk: v[2], station: v[3], via: v[4] } : null;
    }
    // 片道がこれより長い日帰りは、撮る時間が残らないので自動では勧めない
    const FAR_MAX = 210;
    function tooFar(id) {
        const f = FAR[id];
        if ((SPOTS[id] || {}).far) return SPOTS[id].far;
        return f && f[0] > FAR_MAX ? '団地から片道 約' + Math.floor(f[0] / 60) + '時間' + (f[0] % 60 ? String(f[0] % 60) + '分' : '') + '。日帰りでは撮る時間が足りない' : '';
    }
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
        'spot-148': {
            checked: '2026-12-31', walkOnly: true, seasonOk: true, kinds: ['sunrise'], timesUntil: '2027-02-14', travel: 56, walk: 56,
            pitch: '団地から歩いて行ける富士見の橋。日の出の前後、雪の富士山が赤く染まる',
            go: [['05:24', '北本団地', '徒歩 約56分（Googleマップの徒歩ルート）'], ['06:20', '御成橋の歩道', '']],
            back: [['07:35', '御成橋', '徒歩 約56分'], ['08:31', '北本団地', '']],
            fare: '無料', best: '始発のバスを待たず、歩いて行ける',
            parking: '橋の近くの駐車場は確認できていない。自転車なら約20分。',
            caution: '暗い道を歩くので、ライトと反射材を持つ。橋は車が多く風も強い。三脚で歩道をふさがない。日の出の頃は氷点下になりやすい。',
            sources: [['国土交通省 関東の富士見百景・御成橋', 'https://www.ktr.mlit.go.jp/chiiki/fujimi0028.html'], ['川越観光自動車 年末年始の運行', 'https://www.kawagoebus.jp/topics/304/']]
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
            checked: '2026-12-29', indoor: true, open: [600, 1020], station: '鴻巣', fare: '', best: '北本から1駅の鴻巣駅東口直結',
            pitch: '日本一高いピラミッドひな壇。天気が悪い日でも撮れる',
            parking: 'エルミこうのす700台、1時間無料（高さ制限2.1m）。',
            caution: '2027年の日程は未発表。2026年は2/20〜3/7だった。',
            sources: [['鴻巣びっくりひな祭り 公式', 'https://kounosubina.jp/']]
        },
        'spot-130': {
            checked: '2026-12-30', indoor: true, station: '鉄道博物館(埼玉県)', open: [600, 1020], closedWeekday: 2, closedRange: [['12-29', '01-03']],
            pitch: '屋内に並ぶ実物の鉄道車両。雨の日でも撮れる',
            fare: '入館 一般 前売1,500円・当日1,600円', best: '大宮からニューシャトルで鉄道博物館駅へ',
            parking: '1日1回1,000円。', caution: '通常の開館時間は三脚・一脚が使えない。火曜と年末年始は休館。年明けの開館日は公式で確認。',
            wait: '年末年始は休館。年明けの開館日は公式で確認',
            sources: [['鉄道博物館 公式', 'https://www.railway-museum.jp/information/'], ['デジカメWatch（三脚の扱い）', 'https://dc.watch.impress.co.jp/docs/news/event/2165700.html']]
        },
        'spot-132': { checked: '2026-12-30', station: '日暮里', best: '日暮里駅から徒歩約5分', caution: '人通りの多い生活の場。階段の中央をふさがず、三脚は使わない。', sources: [['GO TOKYO 谷中', 'https://www.gotokyo.org/jp/tourists/areas/areamap/yanaka.html']] },
        'spot-133': { checked: '2026-12-30', station: '表参道', best: '原宿駅・表参道駅からすぐ', caution: '道路の中央には出ず、歩道と歩道橋から。', sources: [['表参道 欅会', 'https://omotesando.or.jp/']] },
        'spot-134': { checked: '2026-12-30', station: '柴又', open: [300, 1200], best: '柴又駅から徒歩3分', caution: '境内は5:00〜20:00（2026年2月時点の案内）。正月は初詣で混み、駐車場は12/31〜1/3が使えない。帝釈堂の中は現地の案内に従う。', sources: [['GO TOKYO 柴又帝釈天', 'https://www.gotokyo.org/jp/spot/33/index.html']] },
        'spot-135': { checked: '2026-12-30', station: '飯田橋', best: '飯田橋駅から徒歩約5分', caution: '料亭と住宅の細い路地。客や入口は撮らず、立ち止まりすぎない。', sources: [['GO TOKYO 神楽坂', 'https://www.gotokyo.org/jp/destinations/central-tokyo/kagurazaka/']] },
        'spot-136': { checked: '2026-12-30', station: '月島', best: '月島駅から歩いてすぐ', caution: '住宅地なので夜は静かに。', sources: [['住吉神社', 'https://www.sumiyoshijinja.or.jp/']] },
        'spot-137': { checked: '2026-12-30', station: '根津', open: [360, 1020], best: '根津駅・千駄木駅から徒歩5分', caution: '唐門は6:00〜17:00。撮影の決まりは公式の「ご参拝・撮影時」の案内で確認。つつじの時期は土日が混むので朝に。', sources: [['根津神社 公式', 'https://nedujinja.or.jp/access/']] },
        'spot-138': { checked: '2026-12-30', indoor: true, station: '乃木坂', open: [600, 1080], closedWeekday: 2, closedRange: [['12-22', '01-05']], best: '乃木坂駅に直結', caution: '共用部は私的な撮影ができる。一脚・三脚は使えない。火曜と年末年始は休館（年始の開館日は公式で確認）。', sources: [['国立新美術館 Q&A', 'https://www.nact.jp/information/qa/index.html']] },
        'spot-139': { checked: '2026-12-30', station: '御茶ノ水', best: '御茶ノ水駅 聖橋口からすぐ', caution: '川の上の工事足場は2026年11月までに撤去されたと複数の撮影記録にある。斜面の工事は残っている可能性。歩道は狭いので三脚は使わない。', sources: [['大人のインフラ紀行（路線の位置関係）', 'https://news.mynavi.jp/premium/article/infrastructure-28/']] },
        'spot-140': { checked: '2026-12-30', station: '王子', best: '王子駅からすぐ', caution: '車道に出ない。桜の時期は混む。', sources: [['飛鳥山公園', 'https://asukayama.jp/']] },
        'spot-141': { checked: '2026-12-30', station: '雑司が谷', best: '雑司が谷駅・鬼子母神前から歩いてすぐ', caution: '堂内の撮影や仕事の撮影は申し込みが必要。', sources: [['鬼子母神堂 公式', 'https://www.kishimojin.jp/']] },
        'spot-142': { checked: '2026-12-30', station: '亀戸', best: '亀戸駅北口から徒歩約15分', fare: '入場無料', caution: '2026年の藤まつりは4/4〜4/30で、日没から21時までライトアップがあった。2027年の日程は公式で確認。', sources: [['江東区 発表', 'https://www.city.koto.lg.jp/kuse/koho/houdou/r08/r0804/r080415fuji.html']] },
        'spot-143': { checked: '2026-12-30', station: '市場前', best: '市場前駅から徒歩約12分', caution: '風が強い日は体が冷える。三脚を使う場合の決まりは管理事務所（03-3520-8819）で確認。', sources: [['江東区 豊洲ぐるり公園', 'https://www.city.koto.lg.jp/470705/kasenkouen/toyosugururipark.html']] },
        'spot-144': { checked: '2026-12-30', station: '新木場', best: '新木場駅からバス', caution: '隣の若洲公園は改修工事中で、一部に仮囲いがある。橋の歩道は第3火曜などが休み、年末年始の案内では三脚禁止。帰りのバスの時刻を先に確認。', sources: [['海上公園なび', 'https://www.tptc.co.jp/park/03_07'], ['東京都港湾局 ゲートブリッジ', 'https://www.kouwan.metro.tokyo.lg.jp/topics/TGB.pdf']] },
        'spot-145': { checked: '2026-12-30', station: '武蔵小金井', open: [570, 990], closedMonday: true, closedRange: [['12-25', '01-01']], special: { '2027-01-02': '正月特別開園で観覧無料', '2027-01-03': '正月特別開園で観覧無料' }, fare: '通常は入園400円', best: '武蔵小金井駅からバス', caution: '10〜3月は16:30まで（入園は16:00まで）。混雑時や長い場所取りの撮影は止められることがある。', sources: [['年末年始の開園', 'https://www.tatemonoen.jp/news/special-news/?id=335'], ['撮影の案内', 'https://www.tatemonoen.jp/news/special-news/?id=105']] },
        'spot-146': { checked: '2026-12-30', station: '都庁前', best: '都庁前駅からすぐ', caution: '敷地内や展望室の三脚は現地の案内に従う。', sources: [['都庁展望室', 'https://www.yokoso.metro.tokyo.lg.jp/tenbou/']] },
        'spot-147': { checked: '2026-12-30', station: '赤坂(東京都)', open: [360, 1020], best: '赤坂駅出口2から徒歩3分、溜池山王駅出口7から徒歩3分', caution: '境内は6:00〜17:00。参拝の人の通り道なので、階段で立ち止まりすぎない。', sources: [['日枝神社 公式', 'https://www.hiejinja.net/access/']] },
        'spot-122': { checked: '2027-01-01', kinds: ['nature', 'rail'], indoor: ['地下'], station: '土合', fare: '電車 片道2,420円', best: '高崎と水上で乗り換え', caution: '列車は1日に数本。帰りの15:33に必ず乗る。雪で遅れや運休があるので、朝に運行情報を見る。地下の階段は462段。', sources: [YT] },
        'spot-45': { checked: '2027-01-01', kinds: ['sunset'], station: '片瀬江ノ島', fare: '運賃は「電車を調べる」で確認', best: '藤沢で乗り換え1回。駅から海まで徒歩約10分', caution: '海風が冷たい。波打ち際はレンズに潮がつくので、フィルターか拭く布を持つ。', sources: [YT] },
        'spot-64': { checked: '2027-01-01', kinds: ['plant'], station: '小田原', fare: '運賃は「電車を調べる」で確認', best: '帰りは小田原から乗り換えなし', caution: '梅が咲くのは2月初旬から。出る前に開花の状況を見る。', sources: [YT, ['小田原市 梅の資料', 'https://www.city.odawara.kanagawa.jp/global-image/units/619632/1-20240221154443_b65d59bdb6d743.pdf']] },
        'spot-85': { checked: '2027-01-01', kinds: ['plant'], station: '偕楽園', fare: '電車 片道2,420円', best: '大宮と小山で乗り換え。偕楽園駅で降りてすぐ', caution: '水戸の梅まつりは2027年2/11〜3/22。偕楽園駅は梅の時期の土休日などだけ開き、水戸方面行きしか止まらない。帰りは水戸で乗り換える。券売機がないので往復ともICカードで。', sources: [['JR東日本 2027年の臨時駅', 'https://www.jreast.co.jp/press/2026/mito_j/20261118_m01.pdf'], YT] },
        'spot-15': { indoor: ['田んぼアート'], station: '行田(埼玉県)' },
        'spot-68': { far: '電車とバスでは行きにくい' },
        'spot-131': {
            checked: '2026-12-30', indoor: true, station: '有楽町', open: [420, 1410],
            pitch: '船底のような鉄骨の天井とガラスの吹き抜け。屋内なので雨の日でも撮れる',
            fare: '入場無料', best: '有楽町駅から徒歩1分、東京駅から徒歩5分',
            caution: '個人撮影と三脚の決まりは公式ページで確認できていない。現地の案内に従い、手持ちで。',
            sources: [['東京国際フォーラム 公式', 'https://www.t-i-forum.co.jp/access/access/']]
        },
        'spot-106': {
            checked: '2026-12-30', indoor: true, station: '宇都宮', open: [570, 990], closedWeekday: 2, closedRange: [['12-26', '01-03']],
            pitch: '地下に広がる石の採掘場跡。天気に関係なく撮れる',
            fare: '入館 大人1,000円（現金のみ）', best: '宇都宮駅西口6番からバス約30分「資料館入口」、徒歩約5分',
            parking: '普通車は無料。', caution: '三脚・一脚は許可なく使えない。中は寒いので上着を。最終入館16:00。',
            wait: '1/3まで休館', sources: [['大谷資料館 公式', 'http://www.oya909.co.jp/access/']]
        },
        'spot-30': {
            checked: '2026-12-30', indoor: ['大温室'], station: '調布', open: [570, 990], closedMonday: true, closedRange: [['12-29', '01-01']],
            fare: '入園500円', best: '調布駅からバス', caution: '入園は16:00まで、大温室は16:30まで。撮影の条件は事前に電話で確認（042-483-2300）。',
            sources: [['神代植物公園 公式', 'https://www.tokyo-park.or.jp/park/jindai/']]
        },
        'spot-29': { checked: '2026-12-29', kinds: ['sunset'], station: '葛西臨海公園', fare: '電車 片道1,034円（IC）', best: '東京駅で京葉線に乗り換え', parking: '有料。休日は長時間待ちになることがある。', caution: '園内は常時開園。クリスタルビューは17時まで（入館16:30まで）。', sources: [['都立公園 葛西臨海公園', 'https://www.tokyo-park.or.jp/park/kasairinkai/'], YT] },
        'spot-20': { checked: '2026-12-29', kinds: ['sunset', 'night'], station: 'お台場海浜公園', fare: '電車 片道1,227円（IC）', best: '新橋からゆりかもめ', sources: [YT] },
        'spot-36': { checked: '2026-12-29', kinds: ['sunset', 'night'], station: '羽田空港第３ターミナル(京急)', fare: '電車 片道1,361円（IC）', best: '品川から京急', caution: '展望デッキの利用時間は空港公式で確認。', sources: [YT] },
        'spot-42': { checked: '2026-12-29', kinds: ['sunset'], station: '池尻大橋', open: [420, 1260], fare: '電車 片道1,042円（IC）', best: '渋谷から1駅、池尻大橋駅から徒歩3分', caution: '7:00〜21:00。荒天時は閉園することがある。', sources: [['目黒区 目黒天空庭園', 'https://www.city.meguro.tokyo.jp/douro/shisetsu/sports/tenku.html'], YT] },
        'spot-43': { checked: '2026-12-29', kinds: ['sunset'], station: '多摩川', fare: '電車 片道1,129円（IC）', best: '渋谷から東横線', sources: [YT] },
        'spot-28': { checked: '2026-12-29', kinds: ['plant'], station: '後楽園', open: [540, 1020], closedRange: [['12-29', '01-01']], fare: '電車 片道893円（IC）／入園300円', best: '池袋から丸ノ内線、後楽園駅から徒歩6分', parking: '駐車場なし。', caution: '9:00〜17:00、入園は16:30まで。', sources: [['都立庭園 小石川後楽園', 'https://www.tokyo-park.or.jp/park/koishikawakorakuen/'], YT] },
        'spot-17': { checked: '2026-12-29', indoor: ['大温室'], open: [570, 960], kinds: ['plant'], station: '新宿御苑前', closedMonday: true, closedRange: [['12-29', '01-03']], fare: '電車 片道981円（IC）', best: '新宿で丸ノ内線に乗り換え', caution: '開園時間・入園料・三脚の可否は公式で確認。', sources: [YT] },
        'spot-46': { checked: '2026-12-29', kinds: ['plant'], station: '鎌倉', fare: '電車 片道1,782円（IC）', best: '戸塚で乗り換え1回', caution: '2026年の正月ぼたん庭園は9:00〜16:30、500円、2月中旬まで。2027年の日程は公式で確認。戸塚の乗り換えは1分なので、間に合わなければ次の横須賀線へ。', sources: [YT] },
        'spot-5': { checked: '2026-12-29', kinds: ['arch'], station: '川越', fare: '電車 片道616円（IC）', best: '大宮で埼京線・川越線に乗り換え', sources: [YT] },
        'spot-123': { checked: '2026-12-29', kinds: ['plant'], station: '大宮公園', fare: '電車 片道498円（IC）', best: '大宮公園駅から徒歩約20分', parking: '無料。梅まつり中は梅林横の駐車場が陶器市の会場になる可能性あり。', caution: '陶器市は2/5〜2/19の予定。梅まつり本体の日程は未確認。', sources: [['全国大陶器市', 'https://dai-toukiichi.com/event/2027omiya'], YT] }
    };

    const iso = d => d.y + '-' + String(d.m).padStart(2, '0') + '-' + String(d.d).padStart(2, '0');
    const weekday = d => new Date(Date.UTC(d.y, d.m - 1, d.d)).getUTCDay();
    // 2027年の祝日・休日（内閣府「国民の祝日について」、2026-12-31確認）。翌年分は公表後に足す
    const HOLIDAYS = {
        '2027-01-01': '元日', '2027-01-11': '成人の日', '2027-02-11': '建国記念の日', '2027-02-23': '天皇誕生日', '2027-03-21': '春分の日', '2027-03-22': '休日', '2027-04-29': '昭和の日',
        '2027-05-03': '憲法記念日', '2027-05-04': 'みどりの日', '2027-05-05': 'こどもの日', '2027-07-19': '海の日', '2027-08-11': '山の日', '2027-09-20': '敬老の日', '2027-09-23': '秋分の日',
        '2027-10-11': 'スポーツの日', '2027-11-03': '文化の日', '2027-11-23': '勤労感謝の日'
    };
    const holiday = d => HOLIDAYS[iso(d)] || '';
    const isOff = d => [0, 6].includes(weekday(d)) || !!holiday(d); // 電車・バスとも土日祝は同じ時刻表
    function closedOn(id, d) {
        const a = SPOTS[id], k = iso(d), md = k.slice(5);
        if (!a) return false;
        if ((a.closed || []).includes(k) || (a.closedMonday && weekday(d) === 1)) return true;
        if (a.notBefore && k < a.notBefore && k >= '2026-12-01') return true;
        if (a.closedWeekday != null && weekday(d) === a.closedWeekday) return true;
        if ((a.closedSpan || []).some(r => k >= r[0] && k <= r[1])) return true;
        return (a.closedRange || []).some(r => r[0] <= r[1] ? md >= r[0] && md <= r[1] : md >= r[0] || md <= r[1]);
    }
    function timesValid(a, d) { return !!(a && a.go && a.timesUntil && iso(d) >= a.checked && iso(d) <= a.timesUntil && isOff(d)); }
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
        if (!list.length) return FAR[id] ? { go: FAR[id][0], back: FAR[id][1] } : null;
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
    // 門のある施設のうち、開く時刻を確かめていない所（9:00〜16:30とみなす）と、夏も涼しい高原
    const GATED = '3 13 19 25 34 39 40 48 51 52 57 62 66 71 76 80 84 90 92 121'.split(' '), HIGH = '100 101 102 111 112 114 119'.split(' ');
    // 時刻が決まっている被写体。帆引き船の出航は7〜10月が13:00と14:15（2025年の実績）、田んぼアートは展望室から見る
    const HOURS = { 'spot-93': { '帆引き船': [780, 915] }, 'spot-15': { '田んぼアート': [540, 960] }, 'spot-105': { '遊覧船': [600, 930] } };
    const hoursOf = (id, sub) => { const h = HOURS[id] || {}, k = Object.keys(h).find(x => sub.label.includes(x)); return k ? h[k] : null; };
    const gated = id => GATED.includes(id.slice(5)), high = id => HIGH.includes(id.slice(5));
    // その被写体が屋内（屋根の下）で撮れるか
    function indoorOf(id, sub) { const v = (SPOTS[id] || {}).indoor; return v === true || (Array.isArray(v) && v.some(k => sub.label.includes(k))); }
    const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3);
    // 駅に by 分までに着ける最後のバス（乗り換え6分込み）。土日祝のみ
    function busBefore(by, d) {
        if (!isOff(d) || iso(d) > BUS.timesUntil) return null;
        const pick = (list, stop, ride) => list.split(' ').filter(t => toMin(t) + ride + 6 <= by).slice(-1).map(t => ({ t: t, stop: stop, arrive: toMin(t) + ride }))[0];
        return pick(BUS.toStationLate, '北本団地', 12) || pick(BUS.toStation, BUS.stop, BUS.rideMin) || null;
    }
    const api = { BUS, SPOTS, HOLIDAYS, holiday, isOff, at, iso, weekday, closedOn, timesValid, busBefore, toMin, known, doorToSpot, indoorOf, FAR, tooFar, dawnOf, gated, high, hoursOf };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.AccessData = api;
})(typeof window !== 'undefined' ? window : globalThis);
