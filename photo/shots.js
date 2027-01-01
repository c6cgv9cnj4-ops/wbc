// 持っている機材と、場所ごとの撮り方。
// 機材は細川さん本人の一覧（2026-08-01）と、手元の写真に残る撮影データで確認したもの。
// axis = 道・階段・橋の向き（度。OpenStreetMapの形状から計算、2026-12-30）。低い太陽がこの向きに来る時間を狙う
(function (root) {
    'use strict';
    const BODY = { name: 'EOS R6＋アダプター', g: 790 };
    const LENS = {
        zoom: { name: 'EF24-105mm F4L', min: 24, max: 105, g: 670 },
        tele: { name: 'EF70-200mm F4L', min: 70, max: 200, g: 705 },
        wide: { name: 'SIGMA 35mm F1.4', min: 35, max: 35, g: 665 },
        mid: { name: 'EF85mm F1.8', min: 85, max: 85, g: 425 },
        macro: { name: 'SIGMA マクロ50mm F2.8', min: 50, max: 50, g: 320 }
    };
    // use = 主役のレンズ, mm = 使う焦点距離, plus = もう1本, set = 最初に合わせる設定
    const BASE = {
        sunset: { use: 'zoom', mm: '24〜70mm', plus: 'tele', set: 'F8・ISO100〜400・露出補正−1から' },
        sunrise: { use: 'zoom', mm: '24〜50mm', plus: 'tele', set: 'F8・ISO100〜400・露出補正−1から' },
        night: { use: 'wide', mm: '35mm', plus: 'zoom', set: '手持ちはF2・1/60秒・ISO800〜1600。三脚が使える場所はF8・ISO100・数秒' },
        star: { use: 'wide', mm: '35mm', plus: '', set: 'F2・8秒・ISO3200。三脚。35mmは10秒を超えると星が流れる' },
        bird: { use: 'tele', mm: '200mm', plus: '', set: 'F5.6・1/1000秒以上・ISOオート' },
        plant: { use: 'macro', mm: '50mm', plus: 'mid', set: '寄る時はF4〜5.6・1/250秒以上' },
        trees: { use: 'tele', mm: '100〜200mm', plus: 'wide', set: 'F5.6・1/250秒以上' },
        rail: { use: 'tele', mm: '70〜200mm', plus: 'wide', set: 'F5.6・1/500秒以上・ISOオート' },
        arch: { use: 'wide', mm: '35mm', plus: 'mid', set: 'F5.6〜8・1/250秒・ISO100から' },
        nature: { use: 'zoom', mm: '24〜70mm', plus: 'tele', set: 'F8・1/125秒・ISO100から' },
        indoor: { use: 'zoom', mm: '24〜35mm', plus: 'wide', set: 'F4・1/60秒・ISOオート。手持ち' }
    };
    const SHOTS = {
        'spot-132': { walk: true, axis: 272, use: 'mid', mm: '85mm', plus: 'wide', how: ['階段の上に立ち、西の谷中銀座を見下ろす', '85mmで商店街を詰め、階段を下りる人のシルエットを待つ', '日が沈んだ後は35mmに替え、店の明かりが灯るところを撮る'] },
        'spot-133': { walk: true, axis: 120, use: 'tele', mm: '135〜200mm', plus: 'wide', how: ['歩道橋などの高い場所から、並木の列を望遠で重ねる', '信号が変わって人が動き出す瞬間を待つ'] },
        'spot-134': { walk: true, axis: 236, use: 'wide', mm: '35mm', plus: 'mid', how: ['帝釈天側から駅の方（南西）を向くと、低い光を背にした人の影を撮れる', '振り返ると、同じ光が正面から門に当たる', '85mmで団子屋の湯気と店先の手元を抜く'] },
        'spot-135': { walk: true, use: 'wide', mm: '35mm', plus: 'mid', how: ['かくれんぼ横丁・本多横丁・兵庫横丁の順に歩く', '石畳を低い位置から入れ、奥の人影を小さく置く', '店の入口や客は撮らず、道の形と光を主役に'] },
        'spot-136': { walk: true, use: 'wide', mm: '35mm', plus: 'zoom', how: ['赤い佃小橋を手前に、奥の高層マンションを重ねる', '漁船と水面の映り込みを下半分に入れる', '日没後20分、窓の明かりと空の青がそろう'] },
        'spot-137': { walk: true, use: 'wide', mm: '35mm', plus: 'macro', how: ['千本鳥居は人が切れた一瞬に、奥まで続く線で撮る', 'つつじの時期は少し高い所から、社殿を奥に入れる'] },
        'spot-138': { walk: true, use: 'zoom', mm: '24mm', plus: 'wide', how: ['1階から波打つガラスと円錐の柱を見上げる', '曲線に人を1人だけ置き、大きさを出す', '晴れた午後は、床に落ちるガラスの影を撮る'] },
        'spot-139': { walk: true, use: 'zoom', mm: '50〜105mm', plus: 'wide', how: ['聖橋の東側から秋葉原の方を見下ろす', '川を渡る丸ノ内線を待ち、中央線・総武線と重なる瞬間を連写する', '午後は太陽が背中側に回り、電車の正面に光が当たる'] },
        'spot-140': { walk: true, use: 'tele', mm: '100〜200mm', plus: 'wide', how: ['都電が坂を曲がる所を、公園側から望遠で詰める', '1/30秒で車体を追い、背景を流す1枚も試す'] },
        'spot-141': { walk: true, use: 'wide', mm: '35mm', plus: 'mid', how: ['大門のケヤキ並木は、低い位置から道の奥へ', '都電の踏切まで歩き、85mmで商店と電車を重ねる'] },
        'spot-142': { walk: true, use: 'mid', mm: '85mm', plus: 'zoom', how: ['太鼓橋の上から藤棚と水面を見下ろす', '藤の房を手前に大きくぼかし、奥にスカイツリーを入れる'] },
        'spot-143': { walk: true, use: 'zoom', mm: '35〜105mm', plus: 'tele', how: ['先端部から西を向き、橋の線を画面の3分の1に置く', '日没後20分、橋の明かりが灯ってからが本番'] },
        'spot-144': { walk: true, use: 'zoom', mm: '24〜70mm', plus: 'tele', how: ['堤防側から、恐竜の形の橋を左右いっぱいに入れる', '富士山は橋よりも右、西南西の方角。見える日は200mmで単独に撮る'] },
        'spot-145': { walk: true, use: 'wide', mm: '35mm', plus: 'mid', how: ['東ゾーンの下町の通りを、奥の銭湯に向けてまっすぐ撮る', '家の中から窓越しの光を撮る。外より暗いのでF2まで開ける', '看板や道具は85mmで一部だけ切り取る'] },
        'spot-146': { walk: true, use: 'wide', mm: '35mm', plus: 'zoom', how: ['都庁前の通路から、柱の列を奥へ重ねる', '見上げる時は建物の線を画面の角へ向ける', '日没後20分、窓の明かりと青い空を合わせる'] },
        'spot-147': { walk: true, axis: 232, use: 'wide', mm: '35mm', plus: 'mid', how: ['稲荷参道の階段の下から、鳥居の列を見上げる', '人が1人だけ入る瞬間を待つ', '85mmで鳥居の重なりだけを切り取る'] },
        'spot-22': { walk: true, axis: 285, use: 'zoom', mm: '35〜70mm', plus: 'tele', how: ['行幸通りの中央から、駅舎を左右対称に', '夕方の光は駅舎の正面に当たる', '日没後20分、窓の明かりと青い空を合わせる'] },
        'spot-16': { walk: true, use: 'zoom', mm: '24〜50mm', plus: 'mid', how: ['十間橋の上から、水面のスカイツリーを縦位置で', '風が弱い時間ほど、塔が途切れずに映る'] },
        'spot-18': { walk: true, use: 'zoom', mm: '35〜85mm', plus: 'tele', how: ['増上寺の本堂を手前に、塔を後ろに重ねる', '200mmで鉄骨の模様だけを切り取る'] },
        'spot-33': { walk: true, use: 'zoom', mm: '24〜70mm', plus: 'tele', how: ['永代橋のアーチの奥に、高層マンションの明かりを入れる', '欄干や柵にカメラを当てて、ゆっくりシャッターを切る'] }
    };
    const TREES = /桜|サクラ|さくら|並木|紅葉|黄葉|イチョウ|メタセコイア|新緑|コスモス|菜の花|ネモフィラ|ポピー|ヒマワリ|曼珠沙華|ヒガンバナ|つつじ|ツツジ|ススキ|芝桜/;
    // その被写体が最も良く写る天気
    const SKY = {
        sunset: '高い雲が3〜6割あり、低い雲が少ない日', sunrise: '高い雲が3〜6割あり、低い雲が少ない朝', night: '湿気の少ない晴れ。雨上がりなら地面の反射も使える', star: '新月の前後で、雲のない乾いた夜',
        bird: '風の弱い、晴れた朝', plant: '薄曇りで風の弱い日。雨上がりはしずくも撮れる', trees: '晴れて風の弱い日', rail: '晴れ。電車の正面に光が当たる時間', arch: '晴れて影がはっきり出る日', nature: '青空に雲が少しある日', indoor: '天気を選ばない'
    };
    function idealSky(id, kind, label, indoor) {
        if (indoor) return id === 'spot-138' ? '晴れた午後。床にガラスの影が落ちる' : SKY.indoor;
        if (FIREFLY.test(label)) return '蒸し暑く風のない、月明かりの弱い夜';
        if (/富士/.test(label)) return '風が吹いて空気が乾いた、よく晴れた日';
        if (/天の川/.test(label)) return '新月の前後で、雲のない乾いた夜。天の川の濃い所が宵に見えるのは7〜9月で、ほかの月は星空として撮る';
        if (/氷/.test(label)) return '冷え込みが続いた後の、風の弱い日';
        if (/石畳|路地/.test(label)) return '雨上がりの夕方。石畳が光る';
        if (id === 'spot-16') return '風2m以下の晴れ。水面に塔が映る';
        if (kind === 'plant' && TREES.test(label)) return SKY.trees;
        return SKY[kind];
    }
    // その場所・被写体で持って行くレンズと設定。fuji = { alt: 富士山頂の見かけの高さ（度）, diff: 日没位置との差（度） }
    const FIREFLY = /[ホボ]タル(?!イカ|ブクロ)/;
    function gearFor(id, kind, label, indoor, fuji) { // fuji は富士山を撮る時だけ渡す
        const s = SHOTS[id], tips = [];
        const own = s && s.use && !indoor && kind !== 'plant' ? s : null;
        const b = Object.assign({}, BASE[indoor ? 'indoor' : kind === 'plant' && TREES.test(label) ? 'trees' : kind], own ? { use: s.use, mm: s.mm, plus: s.plus } : {});
        if (id === 'spot-142' && /藤/.test(label)) Object.assign(b, { use: 'mid', mm: '85mm', plus: 'zoom' });
        if (!indoor && FIREFLY.test(label)) Object.assign(b, { use: 'wide', mm: '35mm', plus: '', set: 'F2・10秒・ISO1600。三脚。ピントは明るいうちに手動で固定' });
        if (kind === 'bird') tips.push('手持ちの一番長い200mmでは鳥は小さく写る。1.6倍クロップで320mm相当にするか、水辺や枝ごと景色として撮る');
        if (fuji) {
            Object.assign(b, { use: 'tele', mm: '200mm', plus: 'zoom' });
            if (kind === 'sunrise') b.set = 'F8・1/250秒・ISOオート・露出補正−0.7から（雪を白く飛ばさない）';
            tips.push('200mmの横位置で、富士山の高さは画面の約' + Math.round(fuji.alt / 6.87 * 100) + '%');
            // 横位置の画角に、富士山と沈む太陽が余白つきで収まる焦点距離
            const f = kind === 'sunrise' ? Infinity : 18 / Math.tan(Math.max(4, Math.abs(fuji.diff) * 1.3) / 2 * Math.PI / 180);
            if (f < 200) tips.push(f >= 24 ? '沈む太陽も一緒に入れるなら約' + Math.round(f / 5) * 5 + 'mm' : '沈む太陽とは離れていて、1枚には入らない');
        }
        const bag = [b.use, b.plus].filter(Boolean).map(k => LENS[k]);
        return { main: LENS[b.use].name, mm: b.mm, zoom: LENS[b.use].min !== LENS[b.use].max, plus: b.plus ? LENS[b.plus].name : '', set: b.set, tips: tips, how: s && !(kind === 'plant' && !/藤|つつじ|桜/.test(label)) ? s.how : [], kg: (BODY.g + bag.reduce((a, l) => a + l.g, 0)) / 1000 };
    }
    // 撮る人が立つ場所（OpenStreetMapの登録位置、2026-12-30確認）。to = カメラを向ける相手の位置、az = 向ける方角。match = その被写体だけに使う。
    // view = ストリートビューで、その向きに被写体や空が開けていると目で確かめた所だけ付ける（数値の組は、確かめた映像の位置）。q = Googleマップで開く時の名前
    const TOWER = [35.71005, 139.81071];
    const STANDS = {
        'spot-5': [{ at: [35.92343, 139.48291], name: '「時の鐘入口」の交差点', to: [35.92348, 139.48334] }],
        'spot-7': [{ match: /富士/, at: [36.08855, 139.444], name: '荒川の土手の上・水管橋のすぐ西', fuji: true, view: [36.08835, 139.44375] }, { q: 'コスモスアリーナふきあげ' }],
        'spot-11': [{ match: /ロウバイ|梅/, q: '宝登山ロウバイ園' }, { at: [36.09452, 139.1159], name: '長瀞岩畳' }],
        'spot-16': [{ match: /桜/, q: '隅田公園 台東区' }, { at: [35.70831, 139.81807], name: '十間橋の上', to: TOWER, view: true }],
        'spot-18': [{ at: [35.6573, 139.7492], name: '増上寺 大殿前の石段の下', to: [35.6586, 139.7454], view: true }],
        'spot-22': [{ at: [35.68177, 139.76334], name: '行幸通りの中央', to: [35.68118, 139.76598], view: true }],
        'spot-29': [{ match: /富士|ガラス/, at: [35.6406, 139.85959], name: 'クリスタルビュー', fuji: true }],
        'spot-33': [{ q: '永代橋' }],
        'spot-36': [{ at: [35.54528, 139.76953], name: '第3ターミナル展望デッキ', fuji: true }],
        'spot-42': [{ q: '目黒天空庭園', fuji: true, note: '園内で一番高い、クロスエアタワー9階とつながるデッキ。低い所からは建物で隠れる' }],
        'spot-44': [{ match: /夜景/, q: '万国橋 横浜市中区' }, { q: '横浜赤レンガ倉庫' }],
        'spot-45': [{ match: /富士/, at: [35.30412, 139.48204], name: '江ノ島弁天橋', fuji: true, view: true }],
        'spot-47': [{ at: [35.20275, 139.02577], name: '平和の鳥居' }],
        'spot-53': [{ at: [35.13123, 139.61833], name: '馬の背洞門' }],
        'spot-70': [{ at: [35.15937, 139.83329], name: '地獄のぞき', fuji: true }],
        'spot-72': [{ at: [35.70722, 140.86775], name: '犬吠埼遊歩道', to: [35.70791, 140.86853] }],
        'spot-78': [{ at: [35.04424, 139.83117], name: '原岡桟橋', fuji: true }],
        'spot-89': [{ at: [36.31531, 140.58828], name: '鳥居を見下ろす海岸', to: [36.31496, 140.58952] }],
        'spot-124': [{ at: [35.97552, 139.13211], name: 'あしがくぼの氷柱' }],
        'spot-125': [{ at: [36.12934, 139.47841], name: '丸墓山古墳の上' }],
        'spot-131': [{ at: [35.67662, 139.76431], name: 'ガラス棟' }],
        'spot-132': [{ at: [35.72765, 139.76717], name: '夕やけだんだんの階段の上', az: 272, view: true }],
        'spot-133': [{ at: [35.66618, 139.71036], name: '神宮前第2歩道橋', az: 300 }],
        'spot-134': [{ at: [35.75796, 139.87707], name: '帝釈天参道', az: 236, view: true }],
        'spot-137': [{ match: /鳥居/, at: [35.72008, 139.76027], name: '乙女稲荷の千本鳥居' }],
        'spot-139': [{ at: [35.6998, 139.7655], name: '聖橋の上', to: [35.6994, 139.76645] }],
        'spot-140': [{ at: [35.75108, 139.73728], name: '飛鳥山公園歩道橋' }],
        'spot-148': [{ match: /富士/, at: [36.0491, 139.4975], name: '御成橋の南側の歩道', fuji: true, view: true }, { q: 'ポピーハッピースクエア 鴻巣市' }],
        'spot-4': [{ q: '羊山公園 芝桜の丘' }],
        'spot-21': [{ q: '神宮外苑いちょう並木' }],
        'spot-41': [{ q: '麦山浮橋 奥多摩町' }],
        'spot-54': [{ q: '仙石原すすき草原' }],
        'spot-55': [{ q: '日本触媒前 川崎市川崎区' }],
        'spot-59': [{ q: '大山阿夫利神社 下社' }],
        'spot-62': [{ q: '川崎市立日本民家園' }],
        'spot-73': [{ q: '飯給駅' }],
        'spot-74': [{ q: '国吉駅 いすみ鉄道' }],
        'spot-82': [{ q: '一宮海岸 千葉県一宮町' }],
        'spot-86': [{ q: '筑波山神社' }],
        'spot-93': [{ q: 'かすみがうら市水族館' }],
        'spot-95': [{ q: '汐見滝吊り橋' }],
        'spot-96': [{ q: '浮島湿原 稲敷市' }],
        'spot-100': [{ q: '華厳の滝' }],
        'spot-102': [{ q: '殺生石 那須町' }],
        'spot-103': [{ q: '鬼怒楯岩大吊橋' }],
        'spot-105': [{ q: '塚田歴史伝説館' }],
        'spot-108': [{ q: 'もみじ谷大吊橋' }],
        'spot-111': [{ q: '榛名湖' }],
        'spot-112': [{ q: '湯畑 草津町' }],
        'spot-115': [{ q: '伊香保石段街' }],
        'spot-118': [{ q: '妙義山 さくらの里' }],
        'spot-119': [{ q: '赤城神社 大洞 前橋市' }],
        'spot-120': [{ q: '高津戸峡' }],
        'spot-122': [{ q: '土合駅' }],
        'spot-126': [{ q: '川島町 白鳥飛来地' }],
        'spot-129': [{ q: 'エルミこうのすショッピングモール' }],
        'spot-135': [{ q: '兵庫横丁 神楽坂' }],
        'spot-138': [{ q: '国立新美術館' }],
        'spot-146': [{ q: '東京都庁第一本庁舎' }],
        'spot-147': [{ q: '山王日枝神社 稲荷参道' }],
        'spot-23': [{ match: /ハス/, q: '不忍池' }],
        'spot-142': [{ at: [35.7022, 139.82075], name: '男橋（太鼓橋）の上', to: TOWER, view: true }],
        'spot-143': [{ at: [35.64028, 139.77821], name: '豊洲ぐるり公園の先端側', az: 252, view: true }],
        'spot-144': [{ at: [35.61412, 139.83026], name: '若洲の東防波堤' }],
        'spot-145': [{ at: [35.71607, 139.51519], name: '下町中通り・丸二商店の前' }]
    };
    const standFor = (id, label) => (STANDS[id] || []).find(s => !s.match || s.match.test(label || '')) || null;

    // 曇りの日のお題。影が出ない柔らかい光と、白い空をどう使うかで分ける。ids = 登録済みの場所のうち、お題に合う所
    const CLOUDY = [
        { key: 'color', title: '色を1つだけ主役にする', ids: ['spot-147', 'spot-137', 'spot-134', 'spot-47', 'spot-94'], why: '曇りは照り返しが減り、赤や朱色が濃く出る', use: 'mid', mm: '85mm', set: 'F2.8・1/250秒・ISO200〜800・露出補正−0.3', how: ['朱色の鳥居や看板など、画面の色を1つに絞る', '灰色の空は入れず、同じ色の重なりで埋める', '人が1人だけ入る瞬間を待つ'] },
        { key: 'texture', title: '路地の質感と人の気配', ids: ['spot-135', 'spot-132', 'spot-5', 'spot-105', 'spot-141', 'spot-115'], why: '影が弱く、暗い路地の奥まで見える', use: 'wide', mm: '35mm', set: 'F4・1/250秒・ISO400〜1600・露出補正−0.3', how: ['石畳や黒塀を低い位置から、奥へ続く線で撮る', '空は軒先で隠し、白く抜ける面積を減らす', '通る人を後ろ姿で小さく入れる'] },
        { key: 'flower', title: '花と葉に寄る', plant: true, ids: [], why: '影が花びらに落ちず、色と質感が素直に出る', use: 'macro', mm: '50mm', set: 'F4・1/250秒以上・ISOオート・露出補正+0.3', how: ['背景は暗い葉や幹にして、白い空を外す', '1輪だけ選び、横から花の高さで寄る', '雨上がりは、しずくにピントを合わせる'] },
        { key: 'space', title: '白い空を余白にする', ids: ['spot-143', 'spot-144', 'spot-136', 'spot-32', 'spot-109', 'spot-78', 'spot-89', 'spot-96'], why: '一面の白い空が、紙のような背景になる', use: 'zoom', mm: '70〜105mm', set: 'F8・1/250秒・ISO100〜400・露出補正+0.7〜+1', how: ['橋・船・人など、形のはっきりした物を1つだけ選ぶ', '画面の7割を空と水面にし、主役は端に小さく置く', '地平線は水平に。余計な物が入ったら一歩動く'] },
        { key: 'mono', title: '白黒で形を撮る', ids: ['spot-146', 'spot-138', 'spot-131', 'spot-139', 'spot-10', 'spot-33'], why: '色が少ない日は、線と明るさの差だけで絵になる', use: 'wide', mm: '35mm', set: 'F8・1/125秒・ISO200〜800。ピクチャースタイルを「モノクロ」、RAWも残す', how: ['柱や窓のくり返しを、画面いっぱいに入れる', '一番暗い物と一番明るい物を隣に置く', 'コントラストを+2にして、灰色ばかりになるのを防ぐ'] },
        { key: 'motion', title: '電車や人の流れをぶらす', ids: ['spot-140', 'spot-139', 'spot-141', 'spot-22', 'spot-122'], why: '暗めの日は、フィルターなしでも遅いシャッターにできる', use: 'tele', mm: '70〜135mm', set: 'シャッター優先1/30秒・ISO100・連写', how: ['電車と同じ速さでカメラを横に振り、背景だけ流す', '10枚撮って1枚残れば成功', '人の流れは、暗くなってから柵にカメラを押し当てて1/4秒'] },
        { key: 'garden', title: '庭と森の緑・苔・水', ids: ['spot-8', 'spot-24', 'spot-28', 'spot-39', 'spot-35', 'spot-17', 'spot-113', 'spot-87', 'spot-13'], why: '木漏れ日のまだらが消え、緑や苔の色がそろう', use: 'zoom', mm: '50〜105mm', set: 'F5.6・1/125秒・ISO400〜1600・露出補正−0.3', how: ['空を切り、池や木の幹で画面を埋める', '水面は、白い空の反射が少ない角度を探す', '石や苔はマクロ50mmで寄る'] },
        { key: 'lamp', title: '明かりが灯る夕方を待つ', ids: ['spot-22', 'spot-16', 'spot-18', 'spot-44', 'spot-33', 'spot-146', 'spot-98', 'spot-5', 'spot-20'], why: '日没のころ、灰色の空が暗くなり、明かりが主役になる', use: 'wide', mm: '35mm', set: 'F2・1/60秒・ISO800〜1600', dusk: true, how: ['灰色の空が青黒く沈み、明かりが目立ち始めたら撮る', '空より明かりと、その下の人を大きく入れる', '濡れた地面があれば、低く構えて反射を入れる'] }
    ];
    const themesFor = (id, kind, label) => CLOUDY.filter(t => t.plant ? kind === 'plant' && !/紅葉|黄葉|新緑/.test(label || '') : t.dusk ? kind === 'night' && t.ids.includes(id) : kind !== 'plant' && kind !== 'night' && (!/^sun/.test(kind) || t.key === 'space') && t.ids.includes(id));
    // その日に撮って帰る3枚。{s} = その場所の構図の軸
    const THREE = {
        fujiEve: ['200mmで富士山だけを大きく。日没の10分前から', '24〜70mmに替え、手前の橋や木を黒く入れる', '日没の20分後、青と橙の残る空で同じ構図をもう1枚'],
        fujiMorn: ['200mmで山頂の赤みだけを切り取る。日の出の10分前から連続で', '24〜70mmに替え、川と河原を手前に広く入れる', '左後ろを向いて、昇る太陽と橋の欄干のシルエット'],
        sunset: ['日没の10分前、{s}を黒い形にして空を広く', '太陽が触れる瞬間、70〜200mmで光の近くだけを切り取る', '日没の20分後、青と橙の残る空。露出補正は0に戻す'],
        sunrise: ['日の出の25分前、青い空と{s}の輪郭', '太陽が出た瞬間、F16に絞って光の筋を出す', '太陽を背にして、朝の光が当たった側を撮る'],
        night: ['空に青みが残るうちに、{s}を広く', '明かりの前を通る人を、黒い影で1人だけ', '水たまりやガラスの映り込みを、低い位置から'],
        star: ['{s}を画面の下3分の1に黒く入れ、空を広く', '一番明るい星に、手動で拡大してピントを合わせ直す', '同じ構図で10枚続けて撮る（後で重ねてざらつきを減らせる）'],
        bird: ['水辺や枝ごと、景色の中に小さく', '目にピントを合わせ、1/1000秒以上で連写', '飛び立つ前の姿勢を待つ。飛ぶ方向の空間を空ける'],
        plant: ['1輪だけ選び、花の高さで横から寄る', '手前の花を大きくぼかし、奥の1輪に合わせる', '周りの景色も入れて、場所が分かる1枚'],
        field: ['低く構え、手前の花を大きくぼかして奥まで続く色を', '100〜200mmで花の列を詰め、色だけで画面を埋める', '花畑の中を歩く人を1人だけ小さく入れる'],
        fuji_wisteria: ['房を下から見上げ、奥へ重ねる', '1房だけを選び、背景を暗い所に置く', '花の下を歩く人を小さく入れる'],
        bonsai: ['1鉢を正面から。背景を無地にして枝の線を見せる', '幹の肌と根元に寄り、樹齢を感じる質感を', '低い位置から見上げ、大木のように撮る'],
        ice: ['24mmで氷の壁の全体と、下を歩く人を1人', '70〜200mmで、光が透ける氷柱だけを切り取る', 'つらら1本に寄り、中の気泡にピントを合わせる'],
        trees: ['100〜200mmで木の重なりを詰め、色で画面を埋める', '35mmで幹の足元から見上げる', '下を歩く人を小さく入れ、大きさを出す'],
        rail: ['来る前に構図を決め、先頭にピントを置いて待つ', '1/30秒で車体を追い、背景を流す', '{s}を主役に、電車は端に小さく'],
        arch: ['35mmで{s}を正面から、左右をそろえて', '一歩寄り、影か素材の質感だけで画面を埋める', '人が1人入るまで待ち、大きさを見せる'],
        nature: ['{s}を手前に置き、奥まで見通せる1枚', '70〜200mmで、光が当たっている所だけを切り取る', '低く構え、手前の草や水を大きく入れる'],
        indoor: ['24mmで{s}の全体。柱や床の線をまっすぐに', '窓からの光が当たる所だけを切り取る', '人を1人だけ入れ、大きさを見せる']
    };
    function threeShots(kind, label, indoor, structure, how) {
        if (!indoor && FIREFLY.test(label)) return ['明るいうちに着き、水辺の暗い背景を選んで構図を決める', '10秒の露出を同じ構図で20枚続ける（後で重ねる）', '草に止まった1匹の光を、35mmで近くから'];
        const k = indoor ? 'indoor' : /盆栽/.test(label) ? 'bonsai' : /氷/.test(label) ? 'ice' : /藤/.test(label) ? 'fuji_wisteria' : /ポピー|ネモフィラ|コスモス|菜の花|ヒマワリ|曼珠沙華|ヒガンバナ|芝桜|ススキ|チューリップ|コキア/.test(label) ? 'field' : /富士/.test(label) && kind === 'sunset' ? 'fujiEve' : /富士/.test(label) && kind === 'sunrise' ? 'fujiMorn' : kind === 'plant' && TREES.test(label) ? 'trees' : kind;
        const s = (indoor ? label : structure || '').replace(/（.*?）/g, '').split('・')[0] || 'その場所の形';
        return (how || []).concat(THREE[k].map(x => x.replace('{s}', s))).slice(0, 3);
    }
    const api = { threeShots, BODY, LENS, BASE, SHOTS, gearFor, idealSky, STANDS, standFor, CLOUDY, themesFor };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PhotoShots = api;
})(typeof window !== 'undefined' ? window : globalThis);
