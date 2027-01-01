'use strict';
const assert = require('assert'), A = require('../scripts/moon_alert.js');
// 日ごとの雲（15時〜翌9時を同じ夜とみなす）
function wx(c, rain) { const o = {}; Object.entries(c).forEach(([d, v]) => { const s = Date.parse(d + 'T00:00:00Z'); for (let h = 15; h < 33; h++) o[new Date(s + h * 3600000).toISOString().slice(0, 13)] = [v, rain === d ? 1 : 0]; }); return o; }
const W = (a, b, c, r) => wx({ '2027-01-21': a, '2027-01-22': b, '2027-01-23': c }, r), D = A.decide, S = x => ({ full: '2027-01-22', promised: x });
const [d1, d2, d3] = ['2027-01-21', '2027-01-22', '2027-01-23'];
assert.equal(A.phase('2027-01-20'), null); assert.equal(A.phase('2027-01-24'), null); assert.equal(D('2027-01-20', {}, null), null);
assert.deepEqual([d1, d2, d3].map(d => A.phase(d).k), [-1, 0, 1]);
// 前日: 満月の夜が晴れなら満月を優先。だめなら晴れそうな夜
let o = D(d1, W(10, 30, 10), null);
assert.match(o.text, /明日 1\/22（金）、満月が撮れそう[\s\S]*17:37〜19:49　東の空[\s\S]*30%[\s\S]*晴れでも曇りでも/); assert.equal(o.state.promised, d2);
o = D(d1, W(90, 90, 20), null); assert.match(o.text, /あさって 1\/23（土）、ほぼ満月/); assert.equal(o.state.promised, d3);
o = D(d1, W(20, 90, 90), null); assert.match(o.text, /今夜 1\/21（木）、ほぼ満月/); assert(!/当日、/.test(o.text));
o = D(d1, W(90, 90, 90), null); assert.deepEqual([o.text, o.state.promised], [null, null]);
// 当日: 予告した夜は晴れでも曇りでも送る
assert.match(D(d2, W(0, 50, 90), S(d2)).text, /今夜 1\/22（金）、満月が撮れそう/);
o = D(d2, W(0, 80, 90), S(d2)); assert.match(o.text, /今夜 1\/22（金）は、月が見えにくそう[\s\S]*80%/); assert(!/明日/.test(o.text)); assert.equal(o.state.promised, null);
assert.match(D(d2, W(0, 10, 90, d2), S(d2)).text, /雨の予報/);
o = D(d2, W(0, 80, 10), S(d2)); assert.match(o.text, /明日 1\/23（土）の夜がよさそう/); assert.equal(o.state.promised, d3);
// 予告していない夜は撮れそうな時だけ
assert.equal(D(d2, W(90, 90, 90), S(null)).text, null); assert.match(D(d2, W(90, 10, 90), S(null)).text, /撮れそう/);
// 翌日を予告した後に満月の夜が晴れても、翌日の結果は必ず届く（以前の抜け）
o = D(d2, W(0, 10, 10), S(d3)); assert.match(o.text, /今夜 1\/22/); assert.equal(o.state.promised, d3);
assert.match(D(d3, W(0, 10, 10), o.state).text, /今夜 1\/23（土）、ほぼ満月が撮れそう/); assert.match(D(d3, W(0, 10, 90), o.state).text, /見えにくそう/);
assert.equal(D(d3, W(0, 10, 10), S(d2)).text, null); assert.match(D(d3, W(0, 90, 10), S(d2)).text, /撮れそう/); assert.equal(D(d3, W(0, 90, 90), S(d2)).text, null);
// 記録がない・前の満月の記録しかない時は、満月の当日は必ず送る
assert.match(D(d2, W(0, 90, 90), null).text, /見えにくそう/); assert.match(D(d2, W(0, 90, 90), { full: '2026-12-24', promised: null }).text, /見えにくそう/);
assert.throws(() => D(d1, {}, null), /予報がありません/); assert.throws(() => D(d2, {}, null), /予報がありません/);
// 総当たり: 予告した夜の当日は、天気がどう変わっても必ず何か届く
for (const a of [10, 90]) for (const b of [10, 90]) for (const c of [10, 90]) for (const b2 of [10, 90]) for (const c2 of [10, 90]) for (const c3 of [10, 90]) {
    const x = D(d1, W(a, b, c), null), y = D(d2, W(a, b2, c2), x.state), z = D(d3, W(a, b2, c3), y.state);
    if (x.state.promised === d2) assert(y.text); if (y.state.promised === d3) assert(z.text);
}
// 1年分: 満月1回につき、ちょうど3日だけ対象になる
let n = 0; for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) if (A.phase(new Date(t).toISOString().slice(0, 10))) n++;
assert.equal(n, 36);
console.log('すべて合格');
