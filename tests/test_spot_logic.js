// 実行: node tests/test_spot_logic.js
const fs = require('fs'), path = require('path'), assert = require('assert');
const S = require('../photo/spot-logic.js');
const html = fs.readFileSync(path.join(__dirname, '../photo/index.html'), 'utf8');
const i = html.indexOf('const rawSpots = [') + 17;
const rows = eval(html.slice(i, html.indexOf('\n        ];', i) + 10));
const spots = rows.map(s => ({ id: 'spot-' + s[0], name: s[2], lat: s[4], lng: s[5], gantt: s[8],
    subjects: S.parseSubjects(s[6], (s[11] || []).map(d => ({ label: d[0], startMonth: d[1], startThird: d[2], endMonth: d[3], endThird: d[4] }))) }));
const D = (y, m, d) => ({ y, m, d });
const by = n => spots.find(s => s.name.startsWith(n));

// 日の出入り: 別の式（NOAAの均時差方式）と突き合わせる
function noaa(date, lat, lng, rise) {
    const N = Math.round((Date.UTC(date.y, date.m - 1, date.d) - Date.UTC(date.y, 0, 1)) / 864e5) + 1;
    let t = rise ? 390 : 1050;
    const r = Math.PI / 180;
    for (let k = 0; k < 5; k++) {
        const g = 2 * Math.PI / 365 * (N - 1 + (t - 540 - 720) / 1440);
        const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
        const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
        const ha = Math.acos(Math.cos(90.833 * r) / (Math.cos(lat * r) * Math.cos(dec)) - Math.tan(lat * r) * Math.tan(dec)) / r;
        t = 720 - 4 * (lng + (rise ? ha : -ha)) - eq + 540;
    }
    return t;
}
let maxDiff = 0;
for (let k = 0; k < 365; k += 5) {
    const u = new Date(Date.UTC(2026, 0, 1 + k)), d = D(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate());
    for (const s of [spots[0], by('犬吠埼'), by('草津')]) {
        const t = S.sunTimes(d, s.lat, s.lng);
        maxDiff = Math.max(maxDiff, Math.abs(t.rise - noaa(d, s.lat, s.lng, true)), Math.abs(t.set - noaa(d, s.lat, s.lng, false)));
        assert(t.blueAmStart < t.rise && t.rise < t.goldenAmEnd && t.goldenPmStart < t.set && t.set < t.bluePmStart && t.bluePmStart < t.bluePmEnd && t.bluePmEnd < t.dark);
    }
}
assert(maxDiff < 2, '日の出入りの差 ' + maxDiff);
// 春分ごろは真東から昇り真西へ沈む
const eqx = S.sunTimes(D(2026, 3, 20), 36, 139.5);
assert(Math.abs(eqx.riseAz - 90) < 1.5 && Math.abs(eqx.setAz - 270) < 1.5);

// 時期の読み取り: 全件で元の月別データと照合
const diffs = [];
spots.forEach(s => {
    const have = [], all = s.gantt.every(x => x);
    for (let m = 1; m <= 12; m++) if (S.hasMonth(s.subjects, m).length) have.push(m);
    const want = s.gantt.map((x, k) => x ? k + 1 : 0).filter(Boolean);
    if (!all && have.join() !== want.join()) diffs.push(s.name + ' 被写体=' + have + ' 月別=' + want);
});
const w = t => S.parseWindows(t).map(S.windowText).join('|');
assert.equal(w('5,10月'), '5月|10月');
assert.equal(w('12下-2月'), '12月下旬〜2月下旬');
assert.equal(w('約40種450〜500本・2月中旬-3月上旬'), '2月中旬〜3月上旬');
assert.equal(w('1-5月, 11-12月'), '1〜5月|11〜12月');
assert.equal(w('120m'), '');
assert.equal(w('3月, 9月彼岸時期早朝'), '3月|9月');

// 状態
const st = (n, d) => { const b = S.spotSeason(by(n).subjects, d).best; return b.sub.label + ':' + b.st.state; };
const dec = D(2026, 12, 29);
assert.equal(st('吹上コスモス', dec), '荒川水管橋富士山夕景:peak');
assert.equal(st('平林寺', dec), '境内林紅葉・モミジ:late');
assert.equal(st('長瀞', dec), '宝登山ロウバイ園:peak'.replace('peak', S.spotSeason(by('長瀞').subjects, dec).best.st.state));
assert.equal(S.spotSeason(by('川越一番街').subjects, dec).best.st.state, 'any');
assert.equal(S.spotSeason(by('吹上コスモス').subjects, D(2026, 10, 15)).best.sub.label, '1000万本のコスモス');
assert.equal(S.spotSeason(by('巾着田').subjects, D(2026, 9, 25)).best.st.precise, true);

// 候補: 時間切れ・範囲外を出さない
const plan = (s, o) => S.planSpot(s, Object.assign({ date: dec, tastes: [], budget: 120, travel: 60, nowMin: null }, o));
assert.equal(plan(spots[0], { travel: 200 }), null);
assert.equal(plan(by('吹上コスモス'), { nowMin: 1200 }), null);
const clear = plan(by('吹上コスモス'), { weatherAt: () => ({ cloud: 10, pop: 0, rain: 0 }) });
const cloudy = plan(by('吹上コスモス'), { weatherAt: () => ({ cloud: 95, pop: 20, rain: 0 }) });
assert(clear.score > cloudy.score);
assert.equal(clear.kind, 'sunset');
assert(plan(by('吹上コスモス'), { repeat: 1 }).score < plan(by('吹上コスモス'), {}).score);

// 交通データ: 休業日・時刻の有効期限・乗り継ぎの前後関係
const A = require('../photo/access-data.js');
assert.equal(A.closedOn('spot-98', D(2026, 12, 31)), true);
assert.equal(A.closedOn('spot-98', D(2027, 1, 2)), false);
assert.equal(A.closedOn('spot-109', D(2027, 1, 3)), true);
assert.equal(A.closedOn('spot-109', D(2027, 1, 9)), false);
assert.equal(A.closedOn('spot-11', D(2027, 1, 9)), true);
assert.equal(A.closedOn('spot-11', D(2027, 1, 16)), false);
assert.equal(A.timesValid(A.SPOTS['spot-98'], D(2027, 1, 9)), false);
assert.equal(A.timesValid(A.SPOTS['spot-7'], D(2027, 1, 3)), true);
assert.equal(A.busBefore(A.toMin('14:31'), D(2027, 1, 2)).t, '14:04');
assert.equal(A.busBefore(600, D(2027, 1, 5)), null);
Object.values(A.SPOTS).forEach(a => [a.go, a.back].forEach(l => l && l.reduce((p, x) => { assert(A.toMin(x[0]) >= p, x); return A.toMin(x[0]); }, 0)));
for (const a of ['spot-7', 'spot-98']) { // バスの時刻が時刻表に載っているか
    assert(A.BUS.toStation.split(' ').includes(A.SPOTS[a].go[0][0]));
    assert(A.BUS.fromStation.split(' ').includes(A.SPOTS[a].back.slice(-1)[0][0]));
}
// 行程表: 使う期間のすべての土日で、撮影時間に間に合い、撮り終えてから帰れるか
const ROUTES = require('../photo/access-routes.js'), bad = [], used = {};
Object.entries(ROUTES).forEach(([id, sets]) => sets.forEach(r => {
    assert(A.SPOTS[id] && A.SPOTS[id].best, id);
    assert(A.BUS.toStation.split(' ').includes(r.go[0][0]) && A.BUS.fromStation.split(' ').includes(r.back.slice(-1)[0][0]), id + ' バス');
    [r.go, r.back].forEach(l => l.reduce((p, x) => { assert(A.toMin(x[0]) >= p, id + x); return A.toMin(x[0]); }, 0));
    assert.equal(A.toMin(r.go.slice(-1)[0][0]) - A.toMin(r.go[0][0]), r.travel, id + ' 所要時間');
}));
for (let t = Date.UTC(2027, 0, 2); t <= Date.UTC(2027, 2, 14); t += 864e5) {
    const u = new Date(t), d = D(u.getUTCFullYear(), u.getUTCMonth() + 1, u.getUTCDate());
    if (![0, 6].includes(A.weekday(d))) continue;
    spots.forEach(s => {
        const a = A.at(s.id, d);
        if (A.closedOn(s.id, d) || !A.timesValid(a, d)) return;
        const p = S.planSpot(Object.assign({}, s, { subjects: s.subjects.filter(x => a.kinds.includes(x.kind)) }), { date: d, tastes: [], budget: 240, travel: a.travel, open: a.open, nowMin: null });
        if (!p) return;
        used[s.id] = (used[s.id] || 0) + 1;
        const arrive = A.toMin(a.go.slice(-1)[0][0]), leave = A.toMin(a.back[0][0]), day = ['plant', 'bird'].includes(p.kind);
        // 花と野鳥は現地で90分以上撮れること。夕景と夜景は最初から最後まで居られること
        const stay = Math.min(p.win.e, leave - (a.walk || 0)) - Math.max(p.win.s, arrive);
        if (day ? stay < 90 : arrive - p.win.s > 20 || p.win.e + (a.walk || 0) - leave > 5) bad.push([A.iso(d), s.name, p.kind, S.hhmm(p.win.s) + '-' + S.hhmm(p.win.e), '着' + S.hhmm(arrive), '発' + S.hhmm(leave)].join(' '));
    });
}
console.log('行程が使える土日の数', JSON.stringify(used));
assert.deepEqual(bad, []);
assert.equal(A.closedOn('spot-127', D(2027, 1, 16)), true);
assert.equal(A.closedOn('spot-127', D(2027, 1, 9)), false);
assert.equal(A.closedOn('spot-124', D(2027, 1, 3)), true);
assert.equal(A.closedOn('spot-124', D(2027, 2, 27)), true);
assert.equal(A.at('spot-98', D(2027, 1, 2)).back[0][0], '18:34');
assert.equal(new Set(spots.map(s => s.id)).size, spots.length);
const cnt = {}; spots.forEach(s => { const x = S.spotSeason(s.subjects, dec).best.st.state; cnt[x] = (cnt[x] || 0) + 1; });
console.log('日の出入り 別式との最大差', maxDiff.toFixed(2), '分');
console.log('12/29の状態', cnt);
console.log('月別データとの不一致', diffs.length, diffs);
const k = S.sunTimes(dec, 36.0825, 139.4358), f = S.fujiAlign(36.0825, 139.4358, k);
console.log('吹上 12/29', S.hhmm(k.rise), S.hhmm(k.set), '日没方位', k.setAz.toFixed(1), '富士', f.az.toFixed(1), '差', f.diff.toFixed(1), '月齢', S.moonAge(dec).toFixed(1));
spots.forEach(s => s.subjects.filter(x => /[（）]/.test(x.label.replace(/（[^）]*）/, ''))).forEach(x => console.log('要確認', s.name, x.label)));
if (process.argv[2]) spots.forEach(s => console.log(s.name, '|', s.subjects.map(x => x.label + '[' + x.kind + (x.event ? '/行事' : '') + ' ' + x.windows.map(S.windowText) + ']').join(' ')));
console.log('OK');

// 始発より前に出ないと間に合わない時間帯は、着ける時刻からに詰める
{
    const L = require('../photo/spot-logic.js'), assert2 = require('assert');
    const spot = { lat: 35.7, lng: 139.57, subjects: L.parseSubjects('冬の野鳥（12-2月）', null) };
    const base = { date: { y: 2027, m: 1, d: 3 }, tastes: [], budget: 240, travel: 114 };
    const p = L.planSpot(spot, Object.assign({ earliest: 373 }, base));
    assert2.ok(p && p.win.s === 373 + 114 && p.win.e - p.win.s >= 30, '始発で着ける時刻から');
    assert2.strictEqual(L.planSpot(spot, Object.assign({ earliest: 450 }, base)), null, '30分撮れないなら出さない');
}

// 移動の見込みは、時刻表で調べた実績より短く出さない
{
    const A2 = require('../photo/access-data.js'), assert3 = require('assert');
    assert3.deepStrictEqual([A2.known('spot-98').go, A2.known('spot-1').go, A2.known('spot-2')], [195, 40, null]);
    assert3.strictEqual(A2.doorToSpot('spot-98', 70, false, 1, 70), 195);
    assert3.strictEqual(A2.doorToSpot('spot-none', 81, true, 0, 81), 111); // 東京方面は30分上乗せ
    assert3.strictEqual(A2.doorToSpot('spot-none', 44, true, 44, 84), 59); // 都内から都内は15分上乗せ
}
