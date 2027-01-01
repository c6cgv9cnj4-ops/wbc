// 撮影スポットの計算ロジック（画面に依存しない純粋関数）。
// ブラウザでは window.SpotLogic、Node では module.exports として使う。
// 日時はすべて日本時間。時刻は「その日の0時からの分」で扱う。
(function (root) {
    'use strict';
    const FUJI = { lat: 35.3606, lng: 138.7274 };
    const RAD = Math.PI / 180;
    const mod = (a, n) => ((a % n) + n) % n;

    // ---- 太陽の位置 ----
    // 米国海軍天文台の低精度式（誤差およそ0.01度）
    function sunPosition(ms, lat, lng) {
        const d = ms / 86400000 + 2440587.5 - 2451545;
        const g = (357.529 + 0.98560028 * d) * RAD;
        const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD;
        const e = (23.439 - 0.00000036 * d) * RAD;
        const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
        const dec = Math.asin(Math.sin(e) * Math.sin(L));
        const ha = (mod(18.697374558 + 24.06570982441908 * d, 24) * 15 + lng) * RAD - ra;
        const p = lat * RAD;
        const alt = Math.asin(Math.sin(p) * Math.sin(dec) + Math.cos(p) * Math.cos(dec) * Math.cos(ha));
        const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(p) - Math.sin(p) * Math.cos(ha));
        return { alt: alt / RAD, az: mod(az / RAD, 360) };
    }
    function msAt(date, min) { return Date.UTC(date.y, date.m - 1, date.d) + (min - 540) * 60000; }
    // 太陽が高度h度を横切る時刻（分）。from〜toで単調な区間を二分探索する
    function crossing(date, lat, lng, h, from, to) {
        const f = t => sunPosition(msAt(date, t), lat, lng).alt - h;
        let a = from, b = to, fa = f(a);
        if (fa * f(b) > 0) return null;
        for (let i = 0; i < 20; i++) {
            const c = (a + b) / 2, fc = f(c);
            if (fa * fc <= 0) b = c; else { a = c; fa = fc; }
        }
        return (a + b) / 2;
    }
    function sunTimes(date, lat, lng) {
        const noon = 720 - (lng - 135) * 4;
        const am = h => crossing(date, lat, lng, h, noon - 720, noon);
        const pm = h => crossing(date, lat, lng, h, noon, noon + 720);
        const rise = am(-0.833), set = pm(-0.833);
        return {
            rise: rise, set: set, goldenAmEnd: am(6), goldenPmStart: pm(6),
            blueAmStart: am(-6), bluePmStart: pm(-4), bluePmEnd: pm(-6), dark: pm(-18),
            riseAz: sunPosition(msAt(date, rise), lat, lng).az,
            setAz: sunPosition(msAt(date, set), lat, lng).az
        };
    }
    function bearing(lat1, lng1, lat2, lng2) {
        const a = lat1 * RAD, b = lat2 * RAD, dl = (lng2 - lng1) * RAD;
        return mod(Math.atan2(Math.sin(dl) * Math.cos(b),
            Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)) / RAD, 360);
    }
    const DIRS = ['北', '北北東', '北東', '東北東', '東', '東南東', '南東', '南南東', '南', '南南西', '南西', '西南西', '西', '西北西', '北西', '北北西'];
    function dirName(az) { return DIRS[Math.round(az / 22.5) % 16]; }
    // 平均朔望月による月齢（最大で半日強ずれる）
    function moonAge(date) {
        return mod((msAt(date, 1260) - Date.UTC(2000, 0, 6, 18, 14)) / 86400000, 29.530588853);
    }

    // ---- 被写体と時期 ----
    const RE_PLANT = /盆栽|桜|ソメイヨシノ|ザクラ|サクラ|さくら|梅|ウメ|ロウバイ|紅葉|黄葉|もみじ|モミジ|イチョウ|カエデ|メタセコイア|新緑|若葉|バラ|ばら|ローズ|ポピー|ネモフィラ|ユリ|ダリア|コスモス|菜の花|アジサイ|あじさい|水中華|ヒマワリ|曼珠沙華|ヒガンバナ|ハス|蓮|ボタン|牡丹|シャクヤク|つつじ|ツツジ|チューリップ|ショウブ|水仙|スイセン|コキア|萩|藤|クレマチス|ペチュニア|ススキ|ワタスゲ|ミズバショウ|キスゲ|ズミ/;
    const RE_EVENT = /祭|まつり|十日市|初詣|初日の出$|クリスマス|ヨシ焼き|ダイヤモンド富士/;
    function kindOf(label) {
        if (/星空|天の川/.test(label)) return 'star';
        if (/夜景|イルミ|ライトアップ|ぼんぼり/.test(label)) return 'night';
        if (/日の出|朝日|朝焼け|雲海|早朝|光線/.test(label)) return 'sunrise';
        if (/富士山|夕景|夕日|シルエット/.test(label)) return 'sunset';
        if (/野鳥|渡り鳥|ウミウ/.test(label)) return 'bird';
        if (RE_PLANT.test(label)) return 'plant';
        if (/駅舎/.test(label)) return 'arch';
        if (/鉄道|列車|気動車|電車|駅|航空機/.test(label)) return 'rail';
        if (/建築|駅舎|塔|タワー|洋館|洋風|蔵|寺|神社|楼門|本堂|橋|街|城|灯台|倉庫|スタジアム|配管|工場|製糸|採掘|ファサード|鳥居|大仏|構造/.test(label)) return 'arch';
        return 'nature';
    }
    const THIRD = { '上': 0, '中': 1, '下': 2 };
    // 「11-2月」「2月中旬-3月上旬」「5,10月」などを旬単位（0=1月上旬〜35=12月下旬）の期間へ変換
    function parseWindows(text) {
        const out = [];
        const re = /(?:(\d{1,2})月?([上中下])?旬?\s*[-〜]\s*(\d{1,2})月([上中下])?|(\d{1,2})(?=,\d{1,2}月)|(\d{1,2})月([上中下])?)/g;
        let m;
        while ((m = re.exec(text))) {
            // 数字の途中からの一致は捨てる（後読みの正規表現は古いiPhoneで動かないため使わない）
            if (/\d/.test(text.charAt(m.index - 1))) { re.lastIndex = m.index + 1; continue; }
            const a = +(m[1] || m[5] || m[6]), b = +(m[3] || a);
            const ta = m[1] ? m[2] : m[7], tb = m[1] ? m[4] : m[7];
            if (a < 1 || a > 12 || b < 1 || b > 12) continue;
            out.push({ s: (a - 1) * 3 + (ta ? THIRD[ta] : 0), e: (b - 1) * 3 + (tb ? THIRD[tb] : 2), precise: !!(ta || tb) });
        }
        return out;
    }
    function parseSubjects(text, detail) {
        const list = [];
        const add = (label, wins, raw) => {
            label = label.replace(/^[・\s]+/, '').trim();
            if (!label) return;
            const plant = RE_PLANT.test(label);
            list.push({ label: label, raw: raw || label, windows: wins, kind: kindOf(label), plant: plant, event: !plant && RE_EVENT.test(label) });
        };
        text.split(/、(?![^（]*）)/).forEach(seg => {
            const re = /([^（）]*)（([^）]*)）/g;
            let m, last = 0;
            while ((m = re.exec(seg))) {
                last = re.lastIndex;
                const named = {}, order = [];
                m[2].split(/,\s+/).forEach(part => {
                    const c = /^([^\d:]+):/.exec(part), key = c ? c[1] : '';
                    if (!(key in named)) { named[key] = []; order.push(key); }
                    named[key].push(...parseWindows(part));
                });
                order.forEach(k => add(m[1] + (k ? '（' + k + '）' : ''), named[k], m[1] + k + m[2]));
            }
            if (last < seg.length) add(seg.slice(last), []);
        });
        // 旬単位で調べてある期間（seasonDetail）は、月単位の表記より優先する
        (detail || []).forEach(d => {
            const w = { s: (d.startMonth - 1) * 3 + d.startThird - 1, e: (d.endMonth - 1) * 3 + d.endThird - 1, precise: true };
            const key = d.label.replace(/（.*/, '');
            const hit = list.find(x => x.windows.length && (x.raw.includes(key) || key.includes(x.label)));
            if (hit) hit.windows = [w]; else add(d.label, [w]);
        });
        return list;
    }
    function posOf(date) { return (date.m - 1) * 3 + Math.min(2.99, (date.d - 1) / 10); }
    // 被写体1件の状態: peak / early / late（植物の始まり・終わり） / event / soon / off / any（通年）
    function subjectStatus(sub, date) {
        if (!sub.windows.length) return { state: 'any', precise: false };
        const pos = posOf(date);
        let soon = null;
        for (const w of sub.windows) {
            const len = mod(w.e - w.s, 36) + 1, off = mod(pos - w.s, 36);
            if (off < len) {
                if (sub.event) return { state: 'event', precise: w.precise, win: w };
                const p = off / len;
                const state = sub.plant ? (p < 0.15 ? 'early' : p >= 0.8 ? 'late' : 'peak') : 'peak';
                return { state: state, precise: w.precise, win: w };
            }
            const until = mod(w.s - pos, 36);
            if (until <= 1.4) soon = { state: 'soon', precise: w.precise, win: w };
        }
        return soon || { state: 'off', precise: false };
    }
    function windowText(w) {
        const T = ['上旬', '中旬', '下旬'], ms = Math.floor(w.s / 3) + 1, me = Math.floor(w.e / 3) + 1;
        if (!w.precise) return ms === me ? ms + '月' : ms + '〜' + me + '月';
        return ms + '月' + T[w.s % 3] + (w.s === w.e ? '' : '〜' + me + '月' + T[w.e % 3]);
    }
    const STATE_RANK = { peak: 0, early: 1, soon: 2, event: 3, late: 4, any: 5, off: 6 };
    function spotSeason(subjects, date) {
        const all = subjects.map(s => ({ sub: s, st: subjectStatus(s, date) }))
            .sort((a, b) => STATE_RANK[a.st.state] - STATE_RANK[b.st.state]);
        return { best: all[0], active: all.filter(x => STATE_RANK[x.st.state] <= 4), all: all };
    }
    function hasMonth(subjects, month) {
        return subjects.filter(s => s.windows.some(w => {
            const len = mod(w.e - w.s, 36) + 1;
            return [0, 1, 2].some(t => mod((month - 1) * 3 + t - w.s, 36) < len);
        }));
    }

    // ---- 狙う時間帯 ----
    function shootWindow(kind, sun) {
        switch (kind) {
            case 'sunrise': return { s: sun.blueAmStart, e: sun.goldenAmEnd, why: '薄明〜朝の斜光' };
            case 'sunset': return { s: sun.goldenPmStart, e: sun.bluePmEnd, why: '夕方の斜光〜残照' };
            case 'night': return { s: sun.set, e: sun.bluePmEnd + 30, why: '空に青みが残る時間〜夜' };
            case 'star': return { s: sun.dark, e: sun.dark + 120, why: '空が完全に暗くなった後' };
            case 'bird': return { s: sun.rise, e: sun.rise + 150, why: '鳥がよく動く朝' };
            case 'plant': return { s: 570, e: Math.min(900, sun.goldenPmStart), why: '花や葉に光が回る日中' };
            default: return { s: sun.goldenPmStart - 60, e: sun.set, why: '立体感が出る午後の斜光' };
        }
    }
    const LENS = {
        sunrise: '広角16〜35mm＋三脚', sunset: '標準〜望遠70〜200mm', night: '広角〜標準24〜70mm＋三脚',
        star: '明るい広角14〜24mm＋三脚', bird: '超望遠400mm以上', plant: 'マクロ／中望遠85〜135mm',
        rail: '標準〜望遠70〜200mm', arch: '広角16〜35mm', nature: '広角〜標準24〜70mm'
    };
    // 日没の太陽が富士山の左右どちら側へ何度ずれるか（正=右=北寄り）
    function fujiAlign(lat, lng, sun) {
        const az = bearing(lat, lng, FUJI.lat, FUJI.lng);
        return { az: az, diff: mod(sun.setAz - az + 180, 360) - 180 };
    }
    // 撮る時間帯（s〜e分）の予報をまとめる。雨と風は最も悪い値、気温は最も低い値、雲は平均
    function weatherSpan(weatherAt, s, e) {
        const list = [];
        for (let h = Math.floor(s / 60); h <= Math.min(23, Math.ceil(e / 60)); h++) { const w = weatherAt(h * 60); if (w) list.push(w); }
        if (!list.length) return null;
        const pick = (k, f) => f(...list.map(w => w[k] == null ? 0 : w[k]));
        const mean = k => list.some(w => w[k] == null) ? null : list.reduce((a, w) => a + w[k], 0) / list.length;
        return { cloud: mean('cloud'), low: mean('low'), mid: mean('mid'), high: mean('high'), hum: mean('hum'), vis: mean('vis'), gust: mean('gust') == null ? null : pick('gust', Math.max), tempMax: pick('temp', Math.max), pop: pick('pop', Math.max), rain: pick('rain', Math.max), snow: pick('snow', Math.max), wind: pick('wind', Math.max), temp: pick('temp', Math.min) };
    }
    const needsClear = kind => kind === 'sunset' || kind === 'sunrise' || kind === 'star';
    const isWet = w => w.rain >= 0.3 || w.pop >= 60;
    // 出かける判断。bad=見送り / mid=微妙 / good=よい / in=屋内なので撮れる。why は理由
    function weatherLevel(kind, w, indoor) {
        if (!w) return null;
        const bad = [], mid = [];
        if (isWet(w)) bad.push(w.snow > 0 ? '雪' : '雨'); else if (w.pop >= 40) mid.push('雨の可能性');
        if (w.wind >= 10) bad.push('強風'); else if (w.wind >= 7) mid.push('風が強め');
        if (indoor) return { level: 'in', why: bad };
        // 高い雲だけなら空は染まる。光を遮るのは低い雲
        if (needsClear(kind) && (kind === 'star' || w.low == null ? w.cloud >= 75 : w.low >= 60 || w.cloud >= 95)) mid.push(kind === 'star' ? '雲が多く星は期待しにくい' : '雲が厚く空の色は期待しにくい');
        return bad.length ? { level: 'bad', why: bad } : { level: mid.length ? 'mid' : 'good', why: mid };
    }
    // 富士山そのものの上の雲から見え方を読む。f = 富士山の地点の予報、w = 撮影地の予報
    function fujiView(f, w) {
        if (!f || f.low == null) return null;
        if (f.low >= 60 || f.mid >= 70 || w.low >= 70) return { level: 'hidden', text: '富士山は雲に隠れそう' };
        if (w.hum >= 80 || (w.vis != null && w.vis < 10000)) return { level: 'part', text: '湿気で富士山がかすみそう' };
        if (f.low >= 25 || f.mid >= 35) return { level: 'part', text: '富士山に雲がかかりそう' };
        return { level: 'clear', text: '富士山は見えそう' };
    }
    // 露点（Magnusの式）。気温との差が小さいほど霧・もやが出やすい
    function dewPoint(t, rh) {
        const g = Math.log(Math.max(1, rh) / 100) + 17.62 * t / (243.12 + t);
        return 243.12 * g / (17.62 - g);
    }
    // その日の空と空気なら、どんな写真になるか。晴れでも雲の高さ・湿度・風で写りは変わる
    // x = { label, indoor, fuji（富士山の地点の予報）, sunSide（太陽が沈む/昇る側の予報）, wetBefore, moon（月齢）, morning }
    // 返り値: title=ひとことの写り / notes=理由と撮り方 / score=点
    function photoOutlook(kind, w, x) {
        if (!w || w.low == null || x.indoor) return null;
        const label = x.label || '', notes = [], upper = Math.max(w.mid, w.high);
        let title, score = 0;
        if (isWet(w)) return { title: w.snow > 0 ? '雪が降る中の写真' : '雨の中の写真', notes: ['晴れの作例のようには写らない'], score: 0 };
        const fuji = /富士/.test(label) ? fujiView(x.fuji, w) : null;
        if (kind === 'sunset' || kind === 'sunrise') {
            const n = kind === 'sunset' ? '夕' : '朝', side = kind === 'sunset' ? '日が沈む側' : '日が昇る側';
            const wall = x.sunSide && x.sunSide.low >= 60;
            if (w.low >= 60 || w.cloud >= 95) { title = n + '日も色も出にくい'; score = -20; notes.push('厚い雲が光を遮る。空を入れず、近くの形や手前の景色を'); }
            else if (wall) { title = '地平線の近くで光が切れそう'; score = -10; notes.push(side + 'に低い雲。太陽が低くなる前の光で先に撮る'); }
            else if (upper > 75) { title = '光が薄く、色は淡め'; score = -6; notes.push('高い雲が空を広く覆う。切れ間が出れば染まる'); }
            else if (upper >= 25) { title = '雲が染まる' + n + '焼けを狙える'; score = 18; notes.push(kind === 'sunset' ? '高めの雲があり、低い雲は少ない。日没後10〜20分も残る' : '高めの雲があり、低い雲は少ない。日の出の20分前には構える'); }
            else { title = '雲の少ない、澄んだグラデーション'; score = 10; notes.push('赤い雲は出にくい。空は広く取りすぎず、シルエットを主役に'); }
            if (fuji && kind === 'sunrise' && w.low < 60 && w.cloud < 95 && !wall && upper < 25) { title = '雪の山肌が赤く染まりそう'; notes.length = 0; notes.push('朝日は背中側の東から当たる。赤いのは日の出前後の数分だけ'); }
            if (fuji) {
                if (fuji.level === 'hidden') { title = fuji.text; score = -30; } else { title = fuji.text + '。' + title; score += fuji.level === 'clear' ? 8 : -8; }
            }
        } else if (kind === 'star') {
            const moonlit = x.moon >= 7 && x.moon <= 22;
            title = w.cloud >= 60 ? '雲で星が隠れそう' : w.cloud > 25 ? '雲の切れ間の星' : moonlit ? '月明かりのある星空' : '暗く澄んだ星空';
            score = w.cloud >= 60 ? -25 : w.cloud > 25 ? -5 : moonlit ? 4 : 16;
            if (moonlit) notes.push('月が明るい時期。月が出ている間は天の川は写りにくく、地上の景色は明るく写る');
            if (w.hum >= 85) notes.push('湿気が多い。レンズの夜露に注意');
        } else if (kind === 'night') {
            title = w.low >= 60 ? '低い雲が街明かりを映す夜空' : w.cloud <= 40 ? '青から黒へ変わる澄んだ空' : '雲の表情が残る夜空';
            score = w.low >= 60 ? -4 : 6;
            if (w.hum >= 80) notes.push('湿気で光がにじむ。遠景より近くの明かりを');
        } else if (kind === 'bird') {
            title = w.cloud <= 40 ? '朝日が横から当たる羽の色' : '影の弱い、やわらかい光';
            score = w.cloud <= 40 ? 6 : 1;
            notes.push(w.cloud <= 40 ? '太陽を背にすると目に光が入る' : '暗めなのでISO感度を上げてシャッター速度を守る');
        } else if (RE_FIREFLY.test(label)) {
            title = w.wind <= 3 ? '風が弱く、光の筋が出やすい夜' : '風があり、飛ぶ数は少なめ';
            score = w.wind <= 3 ? 8 : -6;
            notes.push('蒸し暑く、曇って月のない夜ほどよく飛ぶ');
        } else if (kind === 'plant') {
            title = w.cloud >= 60 ? '影がやわらかく、花の色が素直に出る' : '光に透ける花びらや葉';
            score = 5;
            notes.push(w.cloud >= 60 ? '白い空は画面に入れない' : '太陽に向かって撮ると透けて見える');
        } else {
            title = w.cloud >= 75 ? '影の少ない、落ち着いた質感' : w.cloud <= 25 ? '影がくっきりした青空' : '青空と雲、光が変わる';
            score = w.cloud >= 75 ? 0 : 5;
            notes.push(w.cloud >= 75 ? '空は白く写る。空を減らして細部を' : w.cloud <= 25 ? '低い光の影を形として使う' : '雲で日なたと日陰が入れ替わる。光が当たる瞬間を待つ');
        }
        if (/氷/.test(label)) { if (w.tempMax >= 5) { notes.push('撮る時間は' + Math.round(w.tempMax) + '℃まで上がり、氷が溶けやすい'); score -= 10; } else notes.push('気温が低く、氷は残りやすい'); }
        if (x.wetBefore && kind !== 'star') notes.push(kind === 'plant' ? '直前まで雨。しずくを撮れる' : '直前まで雨。濡れた地面の反射を使える');
        const gust = w.gust == null ? w.wind : w.gust;
        if (kind === 'plant' && gust >= 6) { notes.push('風で花が揺れる。1/500秒より速く'); score -= 5; }
        if (/水鏡|リフレクション|湖|沼|池|川|水辺|水郷/.test(label) && w.wind <= 2) notes.push('風が弱く、水面に映り込みが出やすい');
        if (x.morning && w.hum != null && w.wind <= 2.5 && w.temp - dewPoint(w.temp, w.hum) <= 2) notes.push('冷えて湿った朝。もやが出る可能性');
        return { title: title, notes: notes, score: score, fuji: fuji };
    }
    // 撮る時間に向けた雲の増減。前半と後半で20ポイント以上の差があれば動きとして言う
    function cloudTrend(weatherAt, s, e) {
        const a = weatherAt(Math.max(0, Math.floor(s / 60) - 2) * 60), b = weatherAt(Math.min(23, Math.round((s + e) / 120)) * 60);
        if (!a || !b || a.cloud == null || b.cloud == null) return null;
        const d = b.cloud - a.cloud;
        return { diff: d, from: a.cloud, to: b.cloud, dir: d >= 20 ? 'up' : d <= -20 ? 'down' : 'flat' };
    }
    // 1週間前の同じ場所と比べた、日の入り（日の出）の時刻と方角のずれ
    function weekShift(date, lat, lng, morning) {
        const t = new Date(msAt(date, 720) - 7 * 86400000 + 9 * 3600000);
        const a = sunTimes({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }, lat, lng), b = sunTimes(date, lat, lng);
        return morning ? { min: b.rise - a.rise, az: b.riseAz - a.riseAz } : { min: b.set - a.set, az: b.setAz - a.setAz };
    }
    // 起点から方位az・距離kmの地点。太陽の沈む側の雲を見るために使う
    function pointToward(lat, lng, az, km) {
        return { lat: lat + km * Math.cos(az * RAD) / 111.2, lng: lng + km * Math.sin(az * RAD) / (111.2 * Math.cos(lat * RAD)) };
    }
    // 天気の向き不向き。o は写りの見込み（無ければ雲の総量だけで見る）
    function weatherScore(kind, w, indoor, o) {
        const v = weatherLevel(kind, w, indoor);
        if (!v || v.level === 'in') return 0;
        if (v.level === 'bad') return -90; // 旬の屋外でも、屋内の通年より下にする
        const sky = o ? o.score : needsClear(kind) ? (w.cloud <= 30 ? 15 : w.cloud >= 75 ? -20 : 0) : w.cloud <= 60 ? 5 : 0;
        return sky - (w.pop >= 40 ? 12 : 0) - (w.wind >= 7 ? 8 : 0);
    }
    // 道や階段の向き（度・両方向）に低い太陽が来る時間。高さ1〜12度で、向きとのずれが5度以内。夕方を先に探す
    function axisLight(date, lat, lng, axis) {
        const scan = (from, to, az0) => {
            let s = null, e = null, best = null;
            for (let m = from; m <= to; m += 2) {
                const q = sunPosition(msAt(date, m), lat, lng), off = Math.abs(mod(q.az - az0 + 180, 360) - 180);
                if (q.alt < 1 || q.alt > 12 || off > 5) continue;
                if (s == null) s = m;
                e = m;
                if (!best || off < best.off) best = { off: off, min: m, alt: q.alt };
            }
            return s == null ? null : { s: s, e: e, at: best.min, alt: best.alt, off: best.off, az: az0 };
        };
        const west = mod(axis, 360) >= 180 ? axis : axis + 180, east = mod(west + 180, 360), noon = Math.round(720 - (lng - 135) * 4);
        return { pm: scan(noon, noon + 480, west), am: scan(noon - 480, noon, east) };
    }
    const FUJI_TOP = { lat: 35.3628, lng: 138.7307, h: 3776 };
    function distKm(lat1, lng1, lat2, lng2) {
        const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lng2 - lng1) * RAD / 2) ** 2;
        return 12742 * Math.asin(Math.sqrt(a));
    }
    // 富士山頂の見かけの高さ（地球の丸みと大気差を含む、h = 撮影地の標高m、省略時0）と、そこへ日が沈む時のずれ
    function fujiSun(date, lat, lng, h) {
        const km = distKm(lat, lng, FUJI_TOP.lat, FUJI_TOP.lng), alt = Math.atan((FUJI_TOP.h - (h || 0)) / 1000 / km - km / 14650) / RAD, az = bearing(lat, lng, FUJI_TOP.lat, FUJI_TOP.lng);
        const refr = 1.02 / Math.tan((alt + 10.3 / (alt + 5.11)) * RAD) / 60, noon = 720 - (lng - 135) * 4;
        const min = crossing(date, lat, lng, alt - refr, noon, noon + 480);
        return min == null ? null : { km: km, alt: alt, az: az, min: min, diff: sunPosition(msAt(date, min), lat, lng).az - az };
    }
    // 撮る時間の中で、いちばん良い時刻（分）と理由
    function keyMoment(p) {
        const s = p.sun, c = (a, b, why) => { const x = Math.max(a, p.win.s), y = Math.min(b, p.win.e); return y - x >= 5 ? { s: x, e: y, why: why } : { s: p.win.s, e: p.win.e, why: '着いてすぐから撮る' }; };
        if (p.rare) return c(p.rare.min - 5, p.rare.min + 5, '富士山頂に日が沈む');
        if (p.line) return c(p.line.at - 10, p.line.at + 10, '低い太陽が道の正面に来る');
        if (p.indoor) return c(p.win.s, p.win.e, '屋内なので時刻を選ばない');
        if (RE_FIREFLY.test(p.sub.label)) return c(p.win.s, p.win.s + 60, '暗くなってすぐ、よく光って飛ぶ');
        if (p.dawn && !RE_LOTUS.test(p.sub.label)) return c(p.win.s, p.win.s + 60, '着いてすぐ。光が低く、人が少ない');
        if (p.hot && p.win.s >= 840 && ['plant', 'nature', 'arch', 'rail'].includes(p.kind)) return c(p.win.e - 60, p.win.e, '暑さがゆるみ、低い光が横から差す');
        if (p.hot && p.win.e <= 660 && p.kind !== 'sunrise') return c(p.win.s, p.win.s + 90, '暑くなる前');
        if (['arch', 'nature', 'rail'].includes(p.kind) && isCloudy(p.kind, p.weather)) return c(p.win.s, p.win.s + 90, '曇りは光がほぼ変わらない。暗くなる前の明るいうちに');
        switch (p.kind) {
            case 'sunset': return c(s.set - 10, s.set + 20, '日没の10分前から20分後');
            // 標高の高い山頂には、麓より先に光が届く
            case 'sunrise': return /富士/.test(p.sub.label) ? c(s.rise - 10, s.rise + 15, '山頂の雪から順に赤くなる') : c(s.rise - 25, s.rise + 15, '日の出の25分前から15分後');
            case 'night': return c(s.bluePmStart, s.bluePmEnd, '明かりと青い空がそろう');
            case 'star': return c(s.dark, s.dark + 60, '空が完全に暗い');
            case 'bird': return c(s.rise + 15, s.rise + 75, '朝の光が低く、鳥がよく動く');
            case 'plant':
                if (RE_LOTUS.test(p.sub.label)) return c(p.win.s, 570, '花が開いている朝のうち');
                if (p.best) return p.best;
                return RE_LEAF.test(p.sub.label) ? c(p.win.e - 90, p.win.e, '斜めの光で葉が透ける') : c(p.win.s, Math.max(690, p.win.s + 120), '花が開き、風が強まる前');
            default: return p.am ? c(p.win.s, p.win.s + 60, '朝の低い光で影が長い') : c(s.set - 75, s.set - 15, '日が低く、影が長く伸びる');
        }
    }
    const RE_FIREFLY = /[ホボ]タル(?!イカ|ブクロ)/;
    // 花の時間帯（数時間）から、予報の風と雨で最も撮りやすい2時間を選ぶ
    const RE_LOTUS = /ハス|古代蓮|蓮の花/, RE_LEAF = /紅葉|黄葉|もみじ|モミジ|カエデ|イチョウ|新緑/;
    function calmHours(weatherAt, s, e) {
        let best = null;
        for (let m = Math.ceil(s / 60) * 60; m + 120 <= e; m += 60) {
            const w = weatherSpan(weatherAt, m, m + 60);
            if (!w) return null;
            const v = (w.gust == null ? w.wind : w.gust) + (isWet(w) ? 50 : w.pop / 20);
            if (!best || v < best.v - 0.5) best = { v: v, s: m, e: m + 120, why: '予報では風と雨がいちばん少ない2時間' };
        }
        return best;
    }
    // 曇りとして撮り方を変える日か。雨の日と、空の色が出る薄曇りの夕景は含めない
    function isCloudy(kind, w) {
        if (!w || isWet(w) || w.cloud < 75) return false;
        return !(kind === 'sunset' || kind === 'sunrise') || w.low == null || w.low >= 60 || w.cloud >= 95;
    }
    // 今の予報が、その被写体に合う天気かどうか
    function weatherFit(p) {
        const v = weatherLevel(p.kind, p.weather, p.indoor);
        if (!v) return null;
        if (v.level === 'in') return '屋内なので影響は小さい';
        if (v.level === 'bad') return '合わない。別の日に';
        const s = p.look ? p.look.score : 0;
        return v.level === 'mid' || s < 0 ? 'いまひとつ' : s >= 10 ? 'よく合う' : s >= 4 ? '合う' : 'まずまず';
    }
    const STATE_SCORE = { peak: 40, early: 24, soon: 8, event: 12, late: 8, any: 15 };
    // 2か月以内に終わる期間限定のもの（氷柱・ロウバイ・梅など）は優先する
    const limited = w => !!w && w.precise && mod(w.e - w.s, 36) + 1 <= 7;
    // 1スポットの最良の撮り方を返す。行けない場合は null
    // o = { date, tastes:[], budget:分, travel:分, nowMin:分|null, visited, want, weatherAt(min)|null, fujiAt(min)|null, sunSideAt(min)|null, indoor(sub) }
    // 撮るには暑すぎる時刻か。予報があれば体感温度（日が高い間は30℃、8時前と17時以降は33℃から）、なければ夏の9〜17時。高原は予報だけで決める
    const isSummer = d => d.m === 7 || d.m === 8 || (d.m === 6 && d.d >= 15) || (d.m === 9 && d.d <= 20);
    function isHot(o, min) {
        const w = o.weatherAt && o.weatherAt(min);
        if (w && w.temp != null) return (w.feel == null ? w.temp : w.feel) >= (min < 480 || min >= 1020 ? 33 : 30);
        return isSummer(o.date) && !o.high && min >= 540 && min < 1020;
    }
    // s〜e のうち、暑くない時間がつながっている所
    function coolParts(o, s, e) {
        const out = [];
        for (let m = s; m < e; m = Math.min(e, (Math.floor(m / 30) + 1) * 30)) { if (isHot(o, m)) continue; const l = out[out.length - 1], q = Math.min(e, (Math.floor(m / 30) + 1) * 30); if (l && l.e === m) l.e = q; else out.push({ s: m, e: q }); }
        return out.filter(x => x.e - x.s >= 30);
    }
    function planSpot(spot, o) {
        if (o.travel > o.budget) return null;
        const sun = sunTimes(o.date, spot.lat, spot.lng);
        let best = null;
        spotSeason(spot.subjects, o.date).all.forEach(x => {
            if (x.st.state === 'off') return;
            const kind = x.sub.kind, indoor = !!(o.indoor && o.indoor(x.sub)), lotus = RE_LOTUS.test(x.sub.label), firefly = RE_FIREFLY.test(x.sub.label);
            const daytime = ['plant', 'arch', 'nature', 'rail'].includes(kind) && !lotus && !firefly, hotDay = coolParts(o, 660, 840).reduce((a, q) => a + q.e - q.s, 0) < 180, hot = !indoor && hotDay;
            // 夏は、始発で早朝に着ける場所なら朝のうちに撮る
            const dn = isSummer(o.date) && !indoor && (daytime || lotus) && o.dawn ? o.dawn(x.sub) : null, dawn = dn && (o.nowMin == null || o.nowMin <= dn.out) ? dn : null;
            [false, true].forEach(am => {
            // 建物・自然・鉄道は、午後の天気が悪い時だけ朝の低い光も候補にする
            const early = dawn && (am || lotus);
            if (am && !(hot && daytime && o.axis == null) && !(dawn && daytime) && (indoor || o.verified || o.axis != null || !o.weatherAt || !['arch', 'nature', 'rail'].includes(kind))) return;
            const win = am ? { s: sun.goldenAmEnd - 20, e: sun.goldenAmEnd + 100, why: '朝の斜光。午後より天気が良い' } : indoor ? { s: 600, e: 1080, why: '屋根の下で撮るので、天気と日の向きに左右されにくい' } : shootWindow(kind, sun);
            if (firefly) Object.assign(win, { s: sun.set + 30, e: sun.set + 120, why: 'ホタルは日没の30分後から2時間ほどよく光る' });
            // 道の向きと低い太陽がそろう日は、その時間を中心に1時間とる
            let line = null;
            if (o.axis != null && !indoor && !early && (kind === 'arch' || kind === 'sunset')) {
                const g = axisLight(o.date, spot.lat, spot.lng, o.axis), ok = v => v && v.e > (o.earliest != null ? o.earliest + o.travel : 0) + 10 && (!o.open || (v.at >= o.open[0] && v.at <= o.open[1])) && (o.nowMin == null || v.e > o.nowMin + o.travel);
                line = ok(g.pm) ? g.pm : kind === 'arch' && ok(g.am) ? g.am : null;
                if (line && kind === 'arch') { win.s = Math.min(line.s, line.at - 30); win.e = Math.max(line.e, line.at + 30); win.why = '道の奥から低い光が差す時間'; }
            }
            if (!indoor && RE_LOTUS.test(x.sub.label)) Object.assign(win, { s: 360, e: 600, why: 'ハスは朝に開き、昼前に閉じる' });
            if (early && daytime) Object.assign(win, { s: dawn.at, e: dawn.at + 150, why: '始発で着き、人が少なく光の低い朝に撮る' });
            // 運航や展望室のように、時刻が決まっているもの
            if (indoor && hotDay && /温室/.test(x.sub.label)) return; // 夏の温室は外より蒸し暑い
            const fixed = o.hours && o.hours(x.sub);
            if (fixed) { if (am) return; win.s = indoor ? fixed[0] : Math.max(fixed[0], Math.min(win.s, fixed[1] - 60)); win.e = fixed[1]; win.why = '動いている時間・開いている時間に合わせる'; }
            // 暑い日は、日の出からの朝か、日が傾いた夕方だけにする。開く時刻を確かめていない施設は9:00〜16:30とみなす
            const gate = o.gate && !o.open && (kind === 'plant' || (hot && daytime));
            if (gate) { win.s = Math.max(win.s, 540); win.e = Math.min(win.e, 990); }
            if (hot) {
                let c;
                if (daytime && !line && !fixed) {
                    const a = gate ? 540 : Math.ceil(sun.rise), b = gate ? 990 : Math.floor(sun.set);
                    c = coolParts(o, am ? a : 840, am ? 660 : b)[am ? 'shift' : 'pop']();
                    if (c) { if (!am) c.s = Math.max(c.s, b - 120); win.why = early ? '始発で着き、暑くなる前に撮る' : am ? '暑くなる前の朝だけで撮る' : '暑さがゆるむ夕方に撮る'; }
                } else c = coolParts(o, win.s, win.e).sort((p, q) => (q.e - q.s) - (p.e - p.s))[0];
                if (!c) return;
                win.s = c.s; win.e = c.e;
            }
            // 開園時間に合わせて切り詰め、30分も残らないなら候補から外す
            if (o.open && !(early && o.openFree)) { win.s = Math.max(win.s, o.open[0]); win.e = Math.min(win.e, o.open[1]); if (win.e - win.s < 30) return; }
            // 始発や現在時刻より前には出られない。着ける時刻から撮り始め、30分も残らないなら外す
            if (early) { win.s = Math.max(win.s, dawn.at); win.e = Math.min(win.e, win.s + 180); if (win.e - win.s < 60) return; } // 早起きに見合うよう、1時間は撮れる所だけ
            else if (o.earliest != null) { win.s = Math.max(win.s, o.earliest + o.travel); if (win.e - win.s < 30) return; }
            if (indoor) win.e = Math.min(win.e, win.s + 150); // 屋内は2時間半を目安にする
            // 富士山頂に日が沈む日は年に数日しかない
            const top = kind === 'sunset' && /富士/.test(x.sub.label) ? fujiSun(o.date, spot.lat, spot.lng) : null, rare = top && Math.abs(top.diff) <= 0.3 && top.min >= win.s && top.min <= win.e ? top : null;
            const depart = early ? dawn.out : win.s - o.travel - 15;
            // 出発が過ぎていても、着いてから30分以上撮れるなら候補に残す
            if (!early && o.nowMin != null && o.nowMin + o.travel + 30 > win.e) return;
            if (depart < 0 && win.e - o.travel < 300) return; // 始発前に出ないと間に合わない
            const taste = o.tastes.length ? (o.tastes.includes(kind) || (o.walk && o.tastes.includes('walk')) || (x.sub.plant && o.tastes.includes('plant')) ? 25 : -25) : 0;
            const w = o.weatherAt ? weatherSpan(o.weatherAt, win.s, win.e) : null;
            // 厚い雲の日は、道の正面の光も富士山頂の日没も見えない
            if (line && w && (isWet(w) || w.low >= 60 || w.cloud >= 95)) { line = null; if (kind === 'arch') win.why = '太陽は雲に隠れる予報。道の奥行きと人の動きを撮る'; }
            const span = f => f ? weatherSpan(f, win.s, win.e) : null, prior = o.weatherAt ? weatherSpan(o.weatherAt, Math.max(0, win.s - 240), win.s - 61) : null;
            const look = photoOutlook(kind, w, { label: x.sub.label, indoor: indoor, fuji: span(o.fujiAt), sunSide: span(o.sunSideAt), wetBefore: !!prior && prior.rain >= 0.3, moon: moonAge(o.date), morning: win.s < 540 });
            const score = STATE_SCORE[x.st.state] + (x.st.precise ? 8 : 0) + taste + weatherScore(kind, w, indoor, look) -
                20 * o.travel / o.budget + (o.verified ? 10 : 0) + (o.want ? 12 : 0) + (limited(x.st.win) ? 12 : 0) + (line ? 14 : 0) + (o.special ? 18 : 0) + (o.cloudFit && !indoor && isCloudy(kind, w) && o.cloudFit(kind, x.sub.label) ? 14 : 0) - (kind === 'bird' ? 18 : 0) + (rare ? 34 : 0) - (am && !hot && !early ? 12 : 0) + (early ? 22 : 0) - (hot && daytime && !am ? 10 : 0) - (/天の川/.test(x.sub.label) && (o.date.m < 7 || o.date.m > 10) ? 30 : 0) - (rare ? 0 : 28 * (o.repeat || 0)) - (o.visited ? 15 : 0) + (o.learn ? o.learn(kind) : 0);
            if (!best || score > best.score) best = { score: score, sub: x.sub, st: x.st, kind: kind, win: win, sun: sun, depart: depart, weather: w, look: look, line: line, rare: rare, indoor: indoor, taste: taste > 0, am: am, hot: hot, dawn: early ? dawn : null, best: kind === 'plant' && !early && !RE_LOTUS.test(x.sub.label) && o.weatherAt && !indoor ? calmHours(o.weatherAt, win.s, win.e) : null };
            });
        });
        return best;
    }
    // 同じ種類の候補ばかりにならないよう、重複は減点しながら上位n件を選ぶ
    function diversify(cands, n) {
        const rest = cands.slice(), out = [], used = {};
        while (rest.length && out.length < n) {
            rest.sort((a, b) => (b.plan.score - 12 * (used[b.plan.kind] || 0)) - (a.plan.score - 12 * (used[a.plan.kind] || 0)));
            const c = rest.shift();
            used[c.plan.kind] = (used[c.plan.kind] || 0) + 1;
            out.push(c);
        }
        return out;
    }
    // 土曜と日曜に別々の場所を割り当て、合計点が最大になる組を選ぶ
    function pickPair(sat, sun) {
        const p = pickDays([sat, sun]);
        return p[0] && p[1] ? { v: p[0].plan.score + p[1].plan.score, sat: p[0], sun: p[1] } : null;
    }
    // 休みの日数分をまとめて選ぶ。同じ場所は2度使わず、同じ種類が続くと減点する。候補のない日は null
    function pickDays(lists) {
        let sets = [{ v: 0, p: [] }];
        lists.forEach(l => {
            const next = [];
            sets.forEach(b => {
                const c = l.slice(0, 10).filter(x => !b.p.some(y => y && y.spot.id === x.spot.id));
                if (!c.length) next.push({ v: b.v, p: b.p.concat([null]) });
                c.forEach(x => next.push({ v: b.v + x.plan.score - 12 * b.p.filter(y => y && y.plan.kind === x.plan.kind).length, p: b.p.concat([x]) }));
            });
            sets = next.sort((a, b) => b.v - a.v).slice(0, 200);
        });
        return sets[0].p;
    }
    function hhmm(min) {
        const t = mod(Math.round(min), 1440);
        return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    }
    const api = { isHot, isSummer, coolParts, sunPosition, sunTimes, bearing, dirName, moonAge, parseWindows, parseSubjects, subjectStatus, windowText, spotSeason, hasMonth, shootWindow, fujiAlign, weatherScore, photoOutlook, fujiView, dewPoint, cloudTrend, weekShift, keyMoment, calmHours, weatherFit, isCloudy, axisLight, fujiSun, distKm, pointToward, FUJI, weatherSpan, weatherLevel, planSpot, diversify, pickPair, pickDays, hhmm, msAt, LENS, STATE_RANK };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SpotLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
