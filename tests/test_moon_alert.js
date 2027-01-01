'use strict';
const assert = require('assert'), A = require('../scripts/moon_alert.js');
// 日ごとの雲（15時〜翌9時を同じ夜とみなす）
function wx(c, rain) { const o = {}; Object.entries(c).forEach(([d, v]) => { const s = Date.parse(d + 'T00:00:00Z'); for (let h = 15; h < 33; h++) o[new Date(s + h * 3600000).toISOString().slice(0, 13)] = [v, rain === d ? 1 : 0]; }); return o; }
const W = (a, b, c, r) => wx({ '2027-01-21': a, '2027-01-22': b, '2027-01-23': c }, r), m = A.message;
assert.equal(A.phase('2027-01-20'), null); assert.equal(A.phase('2027-01-24'), null);
assert.deepEqual(['2027-01-21', '2027-01-22', '2027-01-23'].map(d => A.phase(d).k), [-1, 0, 1]);
assert.match(m('2027-01-21', W(10, 30, 10)), /明日 1\/22（金）、満月が撮れそう[\s\S]*17:37〜19:49　東の空[\s\S]*30%[\s\S]*当日の朝/); // 満月の夜が晴れなら満月を優先
assert.match(m('2027-01-21', W(90, 90, 20)), /あさって 1\/23（土）、ほぼ満月/);
assert.match(m('2027-01-21', W(20, 90, 90)), /今夜 1\/21（木）、ほぼ満月/);
assert.equal(m('2027-01-21', W(90, 90, 90)), null);
assert.match(m('2027-01-22', W(90, 50, 0)), /今夜 1\/22（金）、満月/);
assert.equal(m('2027-01-22', W(0, 51, 0)), null);
assert.equal(m('2027-01-22', W(0, 10, 0, '2027-01-22')), null); // 雨
assert.match(m('2027-01-23', W(0, 90, 10)), /今夜 1\/23（土）、ほぼ満月/);
assert.equal(m('2027-01-23', W(0, 10, 10)), null); // 満月の夜に撮れたはずなら重ねて送らない
assert.throws(() => m('2027-01-21', {}), /予報がありません/);
// 1年分: 満月1回につき、ちょうど3日だけ対象になる
let n = 0; for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2028, 0, 1); t += 86400000) if (A.phase(new Date(t).toISOString().slice(0, 10))) n++;
assert.equal(n, 36);
console.log('すべて合格');
