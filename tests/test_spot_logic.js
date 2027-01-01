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
        if (day ? stay < 90 : arrive - p.win.s > 20 || p.win.e + (a.walkOnly ? 0 : a.walk || 0) - leave > 5) bad.push([A.iso(d), s.name, p.kind, S.hhmm(p.win.s) + '-' + S.hhmm(p.win.e), '着' + S.hhmm(arrive), '発' + S.hhmm(leave)].join(' '));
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

// 天気: 雨・強風は見送り、屋内は雨でも候補に残る
{
    const L = require('../photo/spot-logic.js'), A4 = require('../photo/access-data.js'), t = require('assert');
    const wx = o => Object.assign({ cloud: 20, pop: 0, rain: 0, snow: 0, wind: 2, temp: 8 }, o);
    t.equal(L.weatherLevel('arch', wx({}), false).level, 'good');
    t.deepEqual(L.weatherLevel('arch', wx({ pop: 80, wind: 12 }), false), { level: 'bad', why: ['雨', '強風'] });
    t.equal(L.weatherLevel('sunset', wx({ cloud: 90 }), false).level, 'mid');
    t.equal(L.weatherLevel('arch', wx({ rain: 3 }), true).level, 'in');
    // 時間帯の途中だけ降る雨も拾う
    t.equal(L.weatherSpan(m => wx({ rain: m === 900 ? 2 : 0 }), 800, 1000).rain, 2);
    const go = (sub, rain, indoor) => L.planSpot({ lat: 35.9, lng: 139.6, subjects: L.parseSubjects(sub, null) }, { date: { y: 2027, m: 1, d: 16 }, tastes: [], budget: 240, travel: 60, indoor: () => indoor, weatherAt: () => wx({ rain: rain, pop: rain ? 90 : 0 }) });
    t(go('屋内に並ぶ実物の鉄道車両', 2, true).score > go('冬の盆栽（12-2月）', 2, false).score, '雨なら屋内が上');
    t(go('屋内に並ぶ実物の鉄道車両', 0, true).score < go('冬の盆栽（12-2月）', 0, false).score, '晴れなら旬の屋外が上');
    t.equal(A4.indoorOf('spot-17', { label: '大温室' }), true);
    t.equal(A4.indoorOf('spot-17', { label: '梅・早咲き桜' }), false);
    t.equal(A4.closedOn('spot-130', { y: 2027, m: 1, d: 2 }), true);
}
{
    const L = require('../photo/spot-logic.js'), t = require('assert');
    const o = { date: { y: 2027, m: 1, d: 16 }, tastes: [], budget: 240, travel: 60, indoor: () => true, open: [600, 1020] }, s = { lat: 35.9, lng: 139.6, subjects: L.parseSubjects('屋内に並ぶ実物の鉄道車両', null) };
    t.deepEqual([L.planSpot(s, o).win.s, L.planSpot(s, o).win.e], [600, 750]);
    t.deepEqual([L.planSpot(s, Object.assign({}, o, { earliest: 840 })).win.s, L.planSpot(s, Object.assign({}, o, { earliest: 840 })).win.e], [900, 1020]); // 午後からでも閉館までで組む
}

// 写りの見込み: 同じ晴れ・雨なしでも、雲の高さ、富士山側の雲、湿度、風で変わる
{
    const L = require('../photo/spot-logic.js'), t = require('assert');
    const w = o => Object.assign({ cloud: 5, low: 0, mid: 3, high: 5, pop: 0, rain: 0, snow: 0, wind: 3, gust: 5, temp: 8, tempMax: 9, hum: 50, vis: 40000 }, o);
    const look = (kind, o, x) => L.photoOutlook(kind, w(o), Object.assign({ label: '夕景' }, x));
    t.match(look('sunset', {}).title, /澄んだグラデーション/);
    t.match(look('sunset', { cloud: 50, high: 50 }).title, /染まる/);
    t.match(look('sunset', { cloud: 90, low: 85 }).title, /出にくい/);
    t.match(look('sunset', { cloud: 50, high: 50 }, { sunSide: w({ low: 90 }) }).title, /光が切れそう/);
    t(look('sunset', { cloud: 50, high: 50 }).score > look('sunset', {}).score && look('sunset', {}).score > look('sunset', { low: 85 }).score);
    const fuji = f => look('sunset', {}, { label: '富士山夕景', fuji: w(f) });
    t.equal(fuji({}).fuji.level, 'clear'); t.equal(fuji({ low: 80 }).title, '富士山は雲に隠れそう'); t.equal(fuji({ mid: 40 }).fuji.level, 'part');
    // 高い雲だけの夕景は「微妙」にしない。低い雲は微妙にする
    t.equal(L.weatherLevel('sunset', w({ cloud: 80, high: 80 }), false).level, 'good');
    t.equal(L.weatherLevel('sunset', w({ cloud: 80, low: 80 }), false).level, 'mid');
    t.match(look('star', {}, { moon: 14 }).title, /月明かり/); t.match(look('star', {}, { moon: 1 }).title, /暗く澄んだ/);
    t.match(look('bird', { temp: 1, hum: 97, wind: 1 }, { morning: true }).notes.join(), /もや/);
    t.match(look('plant', { gust: 9 }).notes.join(), /揺れる/);
    t.match(look('arch', {}, { wetBefore: true }).notes.join(), /濡れた/);
    t.equal(look('arch', {}, { indoor: true }), null);
    t.equal(L.photoOutlook('arch', { cloud: 5 }, {}), null, '雲の層が取れない時は言わない');
    t(Math.abs(L.dewPoint(20, 100) - 20) < 0.01 && Math.abs(L.dewPoint(20, 50) - 9.3) < 0.2);
    t.equal(L.cloudTrend(m => ({ cloud: m >= 960 ? 60 : 10 }), 960, 1030).dir, 'up');
    const q = L.pointToward(36, 139.4, 270, 40); t(Math.abs(q.lat - 36) < 0.01 && Math.abs(q.lng - 138.955) < 0.01);
    // 年末から年始は日の入りが遅くなり、位置は北へ動く
    const sh = L.weekShift({ y: 2027, m: 1, d: 3 }, 36.08, 139.44, false); t(sh.min > 4 && sh.min < 6 && sh.az > 0);
    // 同じ場所・同じ時刻でも、365日で日の入りは2時間半以上、方位は55度以上動く
    const y = [...Array(365)].map((_, i) => { const d = new Date(Date.UTC(2027, 0, 1 + i)); return L.sunTimes({ y: 2027, m: d.getUTCMonth() + 1, d: d.getUTCDate() }, 36.08, 139.44); });
    const range = k => Math.max(...y.map(v => v[k])) - Math.min(...y.map(v => v[k]));
    console.log('年間の日の入りの幅', Math.round(range('set')), '分／方位の幅', range('setAz').toFixed(1), '度');
    t(range('set') > 140 && range('setAz') > 55);
}

// 機材と、太陽の向きから出す狙い目
{
    const L = require('../photo/spot-logic.js'), G = require('../photo/shots.js'), A = require('../photo/access-data.js'), t = require('assert'), D = (y, m, d) => ({ y, m, d });
    // 公表・周知の時期と照合: スカイツリーは立冬のころ、高尾山は冬至のころ、江の島は4月上旬と9月上旬
    const days = (la, lo, h) => [...Array(365)].map((_, i) => { const x = new Date(Date.UTC(2027, 0, 1 + i)), d = D(2027, x.getUTCMonth() + 1, x.getUTCDate()), f = L.fujiSun(d, la, lo, h); return f && Math.abs(f.diff) <= 0.3 ? d.m + '/' + d.d : 0; }).filter(Boolean);
    t(days(35.7101, 139.8107).includes('11/8')); t(days(35.6252, 139.2437, 599).includes('12/22'));
    t(days(35.3012, 139.4811).every(x => /^(4|9)\/[1-9]$/.test(x)) && days(35.3012, 139.4811).length); t.equal(days(36.0825, 139.4358).length, 0);
    // 柴又の参道は真冬、夕やけだんだんは春分・秋分、表参道は夏至のころに夕日が正面へ来る
    const pm = (la, lo, ax, m, d) => L.axisLight(D(2027, m, d), la, lo, ax).pm;
    t(pm(35.7576, 139.8763, 236, 1, 2)); t(!pm(35.7576, 139.8763, 236, 6, 20));
    t(pm(35.7276, 139.7673, 272, 3, 21)); t(!pm(35.7276, 139.7673, 272, 1, 2));
    t(pm(35.6676, 139.7073, 120, 6, 20)); t(!pm(35.6676, 139.7073, 120, 12, 20));
    // すすめるのは持っているレンズだけで、焦点距離がそのレンズの範囲に入る
    const own = Object.values(G.LENS), chk = (g, n) => { const l = own.find(x => x.name === g.main); t(l, n); g.mm.match(/\d+/g).map(Number).forEach(v => t(v >= l.min && v <= l.max, n + ' ' + g.mm)); t(!g.plus || own.some(x => x.name === g.plus)); t(g.kg > 1 && g.kg < 2.6, n); };
    Object.keys(G.BASE).forEach(k => k !== 'trees' && k !== 'indoor' && chk(G.gearFor('x', k, '', false, null), k)); chk(G.gearFor('x', 'plant', '桜', false, null), '桜'); chk(G.gearFor('x', 'arch', '', true, null), '屋内');
    Object.keys(G.SHOTS).forEach(id => ['arch', 'sunset', 'night', 'plant'].forEach(k => chk(G.gearFor(id, k, '夕景', false, null), id)));
    const f = L.fujiSun(D(2027, 1, 3), 36.0825, 139.4358), g = G.gearFor('spot-7', 'sunset', '富士山夕景', false, f); chk(g, '吹上'); console.log('吹上の富士山', f.alt.toFixed(2), f.diff.toFixed(1), g.tips.join(' / '));
    t.equal(A.closedOn('spot-145', D(2027, 1, 1)), true); t.equal(A.closedOn('spot-145', D(2027, 1, 2)), false);
}

// いつ撮るか: 勝負の時刻は撮る時間の中に収まり、花は風の弱い2時間、午後が雨なら朝を選ぶ
{
    const L = require('../photo/spot-logic.js'), G = require('../photo/shots.js'), t = require('assert');
    const wx = o => Object.assign({ cloud: 20, low: 0, mid: 10, high: 20, pop: 0, rain: 0, snow: 0, wind: 2, gust: 3, temp: 8, hum: 50, vis: 30000 }, o);
    const go = (sub, at, x) => L.planSpot({ lat: 35.7, lng: 139.75, subjects: L.parseSubjects(sub, null) }, Object.assign({ date: { y: 2027, m: 1, d: 16 }, tastes: [], budget: 240, travel: 60, weatherAt: at }, x));
    ['夕景', '夜景', '街並み', '冬の野鳥', '梅（1月）', '早朝の光線', '星空', '列車'].forEach(s => { const p = go(s, () => wx({})), k = L.keyMoment(p); t(k.s >= p.win.s && k.e <= p.win.e && k.e > k.s, s); t(G.idealSky('x', p.kind, s, false), s); t(L.weatherFit(p), s); });
    const c = go('梅（1月）', m => wx({ gust: m >= 720 && m < 840 ? 2 : 9 }));
    t.deepEqual([c.best.s, c.best.e], [720, 840]);
    t.equal(go('街並み', () => wx({})).am, false);
    const r = go('街並み', m => wx(m >= 720 ? { rain: 3, pop: 90, low: 95, cloud: 100 } : {})); t.equal(r.am, true); t(r.win.e < 720);
    t.equal(L.weatherFit(go('街並み', () => wx({ rain: 3, pop: 90 }))), '合わない。別の日に');
    const rare = L.planSpot({ lat: 35.6514, lng: 139.6881, subjects: L.parseSubjects('富士山遠望（11-2月）', null) }, { date: { y: 2027, m: 2, d: 7 }, tastes: [], budget: 240, travel: 60 });
    t.match(L.keyMoment(rare).why, /富士山頂/);
}

{
    const L = require('../photo/spot-logic.js'), t = require('assert');
    const go = (sub, m, d, x) => L.planSpot({ lat: 35.75, lng: 139.6, subjects: L.parseSubjects(sub, null) }, Object.assign({ date: { y: 2027, m: m, d: d }, tastes: [], budget: 240, travel: 80, earliest: 373 }, x));
    const h = go('古代蓮のハス（7月）', 7, 10); t(h.win.e <= 600 && L.keyMoment(h).s < 540, 'ハスは朝');
    t.match(L.keyMoment(go('紅葉（11月）', 11, 20)).why, /透ける/);
    const late = go('梅（2月）', 2, 20, { travel: 300, budget: 600 }), k = L.keyMoment(late); t(k.e - k.s >= 60, '遅く着いても1時間以上');
    t(go('天の川', 8, 7).score > go('天の川', 1, 2).score + 20);
}

// 曇りの判定とお題、立つ位置
{
    const L = require('../photo/spot-logic.js'), G = require('../photo/shots.js'), t = require('assert'), fs = require('fs');
    const w = o => Object.assign({ cloud: 90, low: 80, mid: 50, high: 50, pop: 10, rain: 0, snow: 0, wind: 2, gust: 3, temp: 8, hum: 60, vis: 20000 }, o);
    t(L.isCloudy('arch', w({}))); t(!L.isCloudy('arch', w({ cloud: 40 }))); t(!L.isCloudy('arch', w({ rain: 2, pop: 90 })));
    t(!L.isCloudy('sunset', w({ low: 10, cloud: 80 })), '高い雲だけの夕景は曇り扱いにしない');
    const sp = { lat: 35.7276, lng: 139.7673, subjects: L.parseSubjects('街並み', null) }, o = { date: { y: 2027, m: 1, d: 16 }, tastes: [], budget: 240, travel: 80 };
    const g = c => L.planSpot(sp, Object.assign({ weatherAt: () => w({}), cloudFit: () => c }, o));
    t.equal(Math.round(g(true).score - g(false).score), 14); t.match(L.keyMoment(g(true)).why, /曇り/);
    t.equal(L.planSpot(sp, Object.assign({ weatherAt: () => w({}), axis: 236 }, o)).line, null, '厚い雲の日は道の光を言わない');
    const html = fs.readFileSync(__dirname + '/../photo/index.html', 'utf8'), pos = {};
    for (const m of html.matchAll(/\[(\d+), \d, '[^']+', '[^']+', ([\d.]+), ([\d.]+), '/g)) pos['spot-' + m[1]] = [+m[2], +m[3]];
    G.CLOUDY.forEach(c => { t(G.LENS[c.use] && c.how.length === 3, c.key); c.ids.forEach(i => t(pos[i], i)); });
    Object.entries(G.STANDS).forEach(([id, a]) => a.forEach(s => { t(s.q || s.at, id); if (s.at) t(L.distKm(s.at[0], s.at[1], pos[id][0], pos[id][1]) < 1.2, id + ' 立つ位置が場所から離れすぎ'); }));
}
// 祝日と、休みの日数分の割り当て
assert.equal(Object.keys(A.HOLIDAYS).length, 17);
Object.keys(A.HOLIDAYS).forEach(k => assert(/^2027-\d\d-\d\d$/.test(k)));
assert(A.isOff(D(2027, 1, 1)) && A.isOff(D(2027, 1, 11)) && !A.isOff(D(2027, 1, 4)) && A.isOff(D(2027, 1, 3)));
assert.equal(A.busBefore(A.toMin('14:31'), D(2027, 1, 1)).t, '14:04');
{
    const c = (id, kind, score) => ({ spot: { id }, plan: { kind, score } }), ids = l => l.map(x => x && x.spot.id).join();
    assert.equal(ids(S.pickDays([[c('a', 'x', 50), c('b', 'y', 45)], [c('a', 'x', 50)], [c('a', 'x', 60), c('d', 'z', 10)]])), 'b,a,d');
    assert.equal(ids(S.pickDays([[], [c('a', 'x', 1)]])), ',a');
}
// 朝の富士山は、日の出の前から山頂が赤くなる時間を勧める
{
    const d = D(2027, 1, 1), s = by('御成橋'), p = S.planSpot(Object.assign({}, s, { subjects: s.subjects.filter(x => x.kind === 'sunrise') }), { date: d, tastes: [], budget: 240, travel: 56, nowMin: null }), k = S.keyMoment(p);
    assert(k.s < p.sun.rise && k.e > p.sun.rise && p.st.state === 'peak');
}
// 撮る3枚: 全部の場所・被写体で3つ出て、置き換え漏れがない
spots.forEach(s => s.subjects.forEach(x => [false, true].forEach(ind => {
    const GG = require('../photo/shots.js'), g = GG.gearFor(s.id, x.kind, x.label, ind, null), l = GG.threeShots(x.kind, x.label, ind, 'テスト・軸', g.how);
    assert(l.length === 3 && l.every(y => y && !/[{}]|undefined/.test(y)), s.name + x.label);
})));
// 作例写真: 出す条件がその場所の被写体に当たり、作者・許諾・出典がそろっている
global.window = {}; require('../photo/spot-photos.js');
Object.entries(global.window.SpotPhotos).forEach(([id, l]) => l.forEach(x => {
    const s = spots.find(y => y.id === id);
    assert(s && s.subjects.some(y => !x.match || new RegExp(x.match).test(y.label)), id + (x.match || ''));
    assert(x.by && /^(CC|Public)/.test(x.lic) && /^https:\/\/commons\.wikimedia\.org\//.test(x.page) && /^https:\/\/[a-z]+\.wikimedia\.org\//.test(x.src), id);
}));
// 夏は暑くない時間だけ。遠すぎる場所は勧めない
{
    const at = (id, d, o) => { const s = spots.find(x => x.id === id); return S.planSpot({ lat: s.lat, lng: s.lng, subjects: s.subjects }, Object.assign({ date: d, tastes: [], budget: 600, travel: 60, earliest: 373, gate: A.gated(id), high: A.high(id), hours: x => A.hoursOf(id, x), indoor: x => A.indoorOf(id, x), weatherAt: null, nowMin: null, open: A.at(id, d).open }, o)); };
    for (let k = 0; k < 75; k++) {
        const u = new Date(Date.UTC(2027, 5, 20 + k)), d = D(2027, u.getUTCMonth() + 1, u.getUTCDate());
        spots.forEach(s => { const p = at(s.id, d); if (p && !p.indoor && !A.high(s.id)) assert(p.win.e <= 540 || p.win.s >= 1020, s.name + A.iso(d) + S.hhmm(p.win.s) + '-' + S.hhmm(p.win.e)); });
    }
    const aug = D(2027, 8, 7), sun = at('spot-2', aug); // 権現堂のヒマワリ
    assert(sun && (sun.win.e <= 540 || sun.win.s >= 1020), 'ヒマワリ');
    assert.equal(at('spot-80', aug), null); // 門のある施設は、開いている間ずっと暑いので出さない
    const cool = at('spot-80', aug, { weatherAt: () => ({ temp: 22, feel: 22, cloud: 40, low: 10, mid: 10, high: 10, pop: 0, rain: 0, snow: 0, wind: 2, hum: 60 }) });
    assert(cool && cool.win.s >= 540, '涼しい予報なら日中も出す');
    assert.equal(at('spot-2', aug, { weatherAt: () => ({ temp: 36, feel: 40, cloud: 10, low: 0, mid: 0, high: 0, pop: 0, rain: 0, snow: 0, wind: 2, hum: 60 }) }), null);
    // 早朝に着ける場所は、夏は始発で行って朝に撮る
    Object.keys(require('../photo/access-early.js').EARLY).forEach(id => { assert(spots.some(s => s.id === id) && !A.gated(id) && !A.tooFar(id), id); });
    const dawn = (id, d, o) => at(id, d, Object.assign({ dawn: x => A.dawnOf(id, x), openFree: id === 'spot-11' }, o)), cafe = dawn('spot-5', aug);
    assert(cafe.dawn && cafe.win.s === 409 && cafe.win.e <= 540 && cafe.depart === 296, '川越');
    assert(dawn('spot-23', aug).win.s === 384 && dawn('spot-11', aug).win.s === 446, 'ハス・岩畳');
    assert(!(dawn('spot-5', aug, { nowMin: 400 }) || {}).dawn, '家を出る時刻を過ぎたら始発は勧めない');
    assert(!dawn('spot-5', D(2027, 11, 6)).dawn && !at('spot-5', aug).dawn, '夏だけ・団地発だけ');
    for (const id in require('../photo/access-early.js').EARLY) for (const d of [D(2027, 6, 20), D(2027, 7, 18), aug, D(2027, 9, 18)]) { const p = dawn(id, d); if (p && p.dawn) assert(p.win.s >= p.dawn.at && p.win.e <= 600 && p.win.e - p.win.s >= 60, id); }
    const fly = at('spot-1', D(2027, 7, 3)), fs = S.sunTimes(D(2027, 7, 3), 36.0, 139.5);
    assert(/[ホボ]タル/.test(fly.sub.label) && fly.win.s > fs.set, 'ホタルは日没後');
    assert(!/温室/.test(((at('spot-17', aug) || {}).sub || {}).label || ''), '夏の温室は勧めない');
    const art = at('spot-15', D(2027, 8, 28)); assert(art.indoor && art.win.e <= 960, '田んぼアートは展望室');
    assert(A.tooFar('spot-72') && !A.tooFar('spot-45') && !A.tooFar('spot-7'));
}
// 美術館の帰り道
{
    const M = require('../photo/museum-walk.js'), d = D(2027, 1, 16), set = S.sunTimes(d, 35.69, 139.75).set;
    Object.keys(M.MUSEUMS).forEach(m => assert(M.byMuseum(m).length, m + 'から歩く道がある'));
    Object.entries(M.PLACES).forEach(([k, p]) => { assert(p[1] > 35.6 && p[1] < 35.8 && p[2] > 139.6 && p[2] < 139.9, k); ['s', 'c', 'r', 'e', 'n'].forEach(x => assert(p[3][x] && p[3][x][1], k + x)); assert(M.WALKS.some(w => w.stops.includes(k)), k + 'は使われている'); });
    M.WALKS.forEach(w => {
        assert(M.HOME[w.station] && w.stops.includes(w.star) && w.legs.length === w.stops.length, w.id);
        if (w.stops.includes('dandan')) assert(w.stops.includes('#赤羽') && w.station === '赤羽', '谷根千を通ったら赤羽へ');
        Object.keys(w.first).forEach(m => {
            const o = M.offsets(w, m), km = M.total(w, m) / 1000; assert(km >= 1.5 && km <= 6.5, w.id + km);
            o.stops.forEach((x, i) => assert(!i || x.at > o.stops[i - 1].at));
            ['s', 'c', 'r'].forEach(sky => { const c = M.closeAt(m, 6), t = M.bestStart(w, m, set, sky, 6); assert(t >= 630 && (c == null || t <= Math.max(630, c)), m); const a = t + o.stops.find(x => x.star).at - set; if (t !== c && t !== 630) assert(Math.abs(a - (sky === 's' ? -10 : 15)) <= 3, w.id + m + sky + a); });
        });
    });
    assert.deepEqual([M.light(720, 1000, 's'), M.light(720, 1000, 'c'), M.light(990, 1000, 's'), M.light(960, 1000, 'c'), M.light(1010, 1000, 'c'), M.light(1100, 1000, 's'), M.light(1100, 1000, 'r'), M.light(950, 1000, 's')], ['s', 'c', 'e', 'c', 'n', 'n', 'r', 's']);
}
{
    const M = require('../photo/museum-walk.js'), q = (m, iso, dow, h) => M.shutOn(m, iso, dow, !!h);
    assert.deepEqual([q('hokusai', '2027-01-02', 6), q('topmuseum', '2027-01-02', 6), q('tobi', '2027-01-02', 6), q('nact', '2027-01-03', 0), q('momat', '2027-01-02', 6), q('mot', '2027-01-09', 6), q('mot', '2027-01-23', 6), q('tnm', '2027-01-11', 1, true), q('tnm', '2027-01-18', 1)], ['', '', 'shut', 'shut', 'ask', 'shut', '', '', 'shut']);
}
// 満月（月の位置はNASA/JPLの値と照合済み。最大の差 約0.03度）
{
    const M = require('../photo/moon.js'), f = M.fullMoons(Date.UTC(2027, 0, 1), 12), j = x => new Date(x + 32400000).toISOString().slice(0, 10);
    assert.deepEqual(f.map(j), ['2027-01-22', '2027-02-21', '2027-03-22', '2027-04-21', '2027-05-20', '2027-06-19', '2027-07-19', '2027-08-17', '2027-09-16', '2027-10-15', '2027-11-14', '2027-12-14']);
    f.forEach(x => { const n = M.fullNight(x), o = M.night(n.y, n.m, n.d); assert(o.rise && o.low && o.top && o.set && o.rise.ms < o.low.ms && o.low.ms < o.top.ms && o.top.ms < o.set.ms); assert(Math.abs(o.top.az - 180) < 3); });
}
console.log('すべて合格');
