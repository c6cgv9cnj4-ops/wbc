// 満月の日時と、北本から見た月の方角・高さ（Meeus『天文計算入門』の主要項だけを使う近似。誤差は0.1度前後）
(function (root) {
    'use strict';
    const R = Math.PI / 180, sin = d => Math.sin(d * R), cos = d => Math.cos(d * R), mod = (a, n) => ((a % n) + n) % n;
    // [D, M, M', F, 経度の係数, 距離の係数]
    const LR = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831]];
    const B = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200]];
    function ecl(ms) { // 世界時のミリ秒 → 月と太陽の黄経・黄緯・距離
        const T = (ms / 86400000 + 2440587.5 + 70 / 86400 - 2451545) / 36525;
        const Lp = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T, Mp = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T, E = 1 - 0.002516 * T;
        let l = 0, r = 0, b = 0;
        LR.forEach(a => { const x = a[0] * D + a[1] * M + a[2] * Mp + a[3] * F, e = a[1] ? E : 1; l += a[4] * e * sin(x); r += a[5] * e * cos(x); });
        B.forEach(a => { b += a[4] * (a[1] ? E : 1) * sin(a[0] * D + a[1] * M + a[2] * Mp + a[3] * F); });
        const sun = 280.46646 + 36000.76983 * T + (1.914602 - 0.004817 * T) * sin(M) + 0.019993 * sin(2 * M) + 0.000289 * sin(3 * M) - 0.00569;
        return { T: T, lon: Lp + l / 1e6, lat: b / 1e6, km: 385000.56 + r / 1000, sun: sun };
    }
    // 方角（北0・東90）と高さ。見かけの位置（近さによるずれと大気の浮き上がりを含む）
    function position(ms, lat, lng) {
        const m = ecl(ms), e = 23.4393 - 0.013 * m.T, l = m.lon, b = m.lat;
        const ra = Math.atan2(sin(l) * cos(e) - Math.tan(b * R) * sin(e), cos(l)) / R, dec = Math.asin(sin(b) * cos(e) + cos(b) * sin(e) * sin(l)) / R;
        const H = 280.46061837 + 360.98564736629 * (ms / 86400000 + 2440587.5 - 2451545) + lng - ra;
        const g = Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)) / R, az = mod(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec * R) * cos(lat)) / R + 180, 360);
        const t = g - Math.asin(6378.14 / m.km * cos(g)) / R, ref = t > -1 ? 1.02 / Math.tan((t + 10.3 / (t + 5.11)) * R) / 60 : 0;
        return { az: az, alt: t + ref, km: m.km };
    }
    // from 以降の満月の瞬間を n 回分（ミリ秒）
    function fullMoons(from, n) {
        const f = ms => { const m = ecl(ms); return mod(m.lon - m.sun, 360) - 180; }, out = [];
        for (let a = from, H = 21600000; out.length < n; a += H) {
            if (f(a) < 0 && f(a + H) >= 0 && f(a + H) < 90) { let x = a, y = a + H; for (let i = 0; i < 30; i++) { const c = (x + y) / 2; if (f(c) < 0) x = c; else y = c; } out.push(Math.round(y)); }
        }
        return out;
    }
    const JST = 32400000, LAT = 36.0266, LNG = 139.5305; // 北本駅付近
    // その夜（日本時間の15時から翌朝9時）の月の出・南中・月の入りと、撮りやすい高さ10〜35度の時間
    function night(y, m, d) {
        const s = Date.UTC(y, m - 1, d, 15) - JST, p = i => position(s + i * 60000, LAT, LNG), o = { start: s, rise: null, top: null, set: null, low: null, high: null };
        let prev = p(0), best = -99;
        for (let i = 1; i <= 1080; i++) {
            const q = p(i), at = { ms: s + i * 60000, az: q.az, alt: q.alt };
            if (!o.rise && prev.alt < -0.27 && q.alt >= -0.27) o.rise = at;
            if (!o.low && prev.alt < 10 && q.alt >= 10) o.low = at;
            if (!o.high && prev.alt < 35 && q.alt >= 35) o.high = at;
            if (!o.set && prev.alt >= -0.27 && q.alt < -0.27) o.set = at;
            if (q.alt > best) { best = q.alt; o.top = at; }
            prev = q;
        }
        return o;
    }
    // 満月の瞬間にいちばん近い夜
    function fullNight(ms) { const t = new Date(ms + JST - 43200000); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; }
    const api = { position, fullMoons, night, fullNight, LAT, LNG };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Moon = api;
})(typeof window !== 'undefined' ? window : globalThis);
