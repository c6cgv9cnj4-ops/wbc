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
        const re = /(?<!\d)(?:(\d{1,2})月?([上中下])?旬?\s*[-〜]\s*(\d{1,2})月([上中下])?|(\d{1,2})(?=,\d{1,2}月)|(\d{1,2})月([上中下])?)/g;
        let m;
        while ((m = re.exec(text))) {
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
    // 天気の向き不向き。w = { cloud, pop, rain }
    function weatherScore(kind, w) {
        if (!w) return 0;
        if (w.rain >= 0.3 || w.pop >= 60) return -30;
        const needsClear = kind === 'sunset' || kind === 'sunrise' || kind === 'star';
        if (needsClear) return w.cloud <= 30 ? 15 : w.cloud >= 75 ? -20 : 0;
        return w.cloud <= 60 ? 5 : 0;
    }
    const STATE_SCORE = { peak: 40, early: 24, soon: 8, event: 12, late: 8, any: 15 };
    // 2か月以内に終わる期間限定のもの（氷柱・ロウバイ・梅など）は優先する
    const limited = w => !!w && w.precise && mod(w.e - w.s, 36) + 1 <= 7;
    // 1スポットの最良の撮り方を返す。行けない場合は null
    // o = { date, tastes:[], budget:分, travel:分, nowMin:分|null, visited, want, weatherAt(min)|null }
    function planSpot(spot, o) {
        if (o.travel > o.budget) return null;
        const sun = sunTimes(o.date, spot.lat, spot.lng);
        let best = null;
        spotSeason(spot.subjects, o.date).all.forEach(x => {
            if (x.st.state === 'off') return;
            const kind = x.sub.kind, win = shootWindow(kind, sun);
            // 開園時間に合わせて切り詰め、30分も残らないなら候補から外す
            if (o.open) { win.s = Math.max(win.s, o.open[0]); win.e = Math.min(win.e, o.open[1]); if (win.e - win.s < 30) return; }
            // 始発や現在時刻より前には出られない。着ける時刻から撮り始め、30分も残らないなら外す
            if (o.earliest != null) { win.s = Math.max(win.s, o.earliest + o.travel); if (win.e - win.s < 30) return; }
            const depart = win.s - o.travel - 15;
            // 出発が過ぎていても、着いてから30分以上撮れるなら候補に残す
            if (o.nowMin != null && o.nowMin + o.travel + 30 > win.e) return;
            if (depart < 0 && win.e - o.travel < 300) return; // 始発前に出ないと間に合わない
            const taste = o.tastes.length ? (o.tastes.includes(kind) || (x.sub.plant && o.tastes.includes('plant')) ? 25 : -25) : 0;
            const w = o.weatherAt ? o.weatherAt((win.s + win.e) / 2) : null;
            const score = STATE_SCORE[x.st.state] + (x.st.precise ? 8 : 0) + taste + weatherScore(kind, w) -
                20 * o.travel / o.budget + (o.verified ? 10 : 0) + (o.want ? 12 : 0) + (limited(x.st.win) ? 12 : 0) - 14 * (o.repeat || 0) - (o.visited ? 15 : 0);
            if (!best || score > best.score) best = { score: score, sub: x.sub, st: x.st, kind: kind, win: win, sun: sun, depart: depart, weather: w, taste: taste > 0 };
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
        let best = null;
        sat.slice(0, 10).forEach(a => sun.slice(0, 10).forEach(b => {
            if (a.spot.id === b.spot.id) return;
            const v = a.plan.score + b.plan.score - (a.plan.kind === b.plan.kind ? 12 : 0);
            if (!best || v > best.v) best = { v: v, sat: a, sun: b };
        }));
        return best;
    }
    function hhmm(min) {
        const t = mod(Math.round(min), 1440);
        return String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    }
    const api = { sunPosition, sunTimes, bearing, dirName, moonAge, parseWindows, parseSubjects, subjectStatus, windowText, spotSeason, hasMonth, shootWindow, fujiAlign, weatherScore, planSpot, diversify, pickPair, hhmm, msAt, LENS, STATE_RANK };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SpotLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
