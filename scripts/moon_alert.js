// 満月の前日・当日・翌日に雲の予報を見て、撮れそうな夜だけDiscordへ知らせる（GitHub Actionsから毎朝実行）
// 使い方: node scripts/moon_alert.js [--date YYYY-MM-DD] [--no-send]   環境変数: DISCORD_WEBHOOK_LOCAL
// 前日 = 前日・当日・翌日の3夜からいちばん良い夜を予告。当日 = 今夜が撮れそうならもう一度。翌日 = 満月の夜が曇りで、今夜が撮れそうなら
'use strict';
const path = require('path'), M = require(path.join(__dirname, '..', 'photo', 'moon.js'));
const DAY = 86400000, JST = 32400000, PAGE = 'https://c6cgv9cnj4-ops.github.io/wbc/photo/index.html';
const WEATHER = 'https://api.open-meteo.com/v1/forecast?latitude=36.03&longitude=139.53&hourly=cloud_cover,precipitation&timezone=Asia%2FTokyo&past_days=2&forecast_days=5';
const pad = n => String(n).padStart(2, '0'), iso = ms => new Date(ms).toISOString().slice(0, 10);
const clock = ms => { const t = new Date(ms + JST); return pad(t.getUTCHours()) + ':' + pad(t.getUTCMinutes()); };
const dir = a => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(a / 45) % 8];

// 今日（'YYYY-MM-DD'）が満月の夜の何日後か（-1, 0, 1）。それ以外は null
function phase(today) {
    const t = Date.parse(today + 'T00:00:00Z');
    for (const f of M.fullMoons(t - 4 * DAY, 2)) { const n = M.fullNight(f), full = Date.UTC(n.y, n.m - 1, n.d), k = Math.round((t - full) / DAY); if (Math.abs(k) <= 1) return { k, full }; }
    return null;
}
// その夜の月が高さ10〜35度（届かない季節は真南まで）にある間の雲。good: 平均50%以下で雨なし（ページと同じ基準）
function night(ms, wx) {
    const d = new Date(ms), o = M.night(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()), end = o.high || o.top, v = [];
    for (let t = o.low.ms; t <= end.ms; t += 3600000) { const x = wx[new Date(t + JST).toISOString().slice(0, 13)]; if (x && x[0] != null) v.push(x); }
    const cloud = v.length ? Math.round(v.reduce((s, x) => s + x[0], 0) / v.length) : null, rain = v.some(x => x[1] >= 0.2);
    return { ms, from: o.low, end, cloud, rain, good: cloud != null && !rain && cloud <= 50 };
}
// 送る文。撮れそうな夜がなければ null
function message(today, wx) {
    const p = phase(today); if (!p) return null;
    const t = Date.parse(today + 'T00:00:00Z'), n = [-1, 0, 1].map(k => night(p.full + k * DAY, wx)), full = n[1];
    if (n.every(x => x.cloud == null)) throw new Error('満月の夜の予報がありません');
    const pick = p.k === -1 ? (full.good ? full : n.filter(x => x.good).sort((a, b) => a.cloud - b.cloud)[0]) : p.k === 0 ? (full.good ? full : null) : (!full.good && n[2].good ? n[2] : null);
    if (!pick) return null;
    const d = new Date(pick.ms), when = pick.ms === t ? '今夜' : pick.ms === t + DAY ? '明日' : 'あさって', a = dir(pick.from.az), b = dir(pick.end.az);
    return ['🌕 **' + when + ' ' + (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + '日月火水木金土'[d.getUTCDay()] + '）、' + (pick === full ? '満月' : 'ほぼ満月') + 'が撮れそう**',
        '🕒 ' + clock(pick.from.ms) + '〜' + clock(pick.end.ms) + '　' + (a === b ? a : a + '〜' + b) + 'の空、高さ10〜' + Math.round(pick.end.alt) + '度',
        '☁️ 雲の予報 ' + pick.cloud + '%・雨なし',
        '📷 200mm・F8・1/250秒・ISO200から',
        when === '今夜' ? '' : '当日の朝にもう一度予報を見ます。撮れそうなら、また知らせます。知らせが来なければ雲が増えています。', '<' + PAGE + '>'].filter(Boolean).join('\n');
}
async function weather() {
    let err;
    for (let i = 0; i < 3; i++) {
        try {
            const r = await fetch(WEATHER, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status);
            const h = (await r.json()).hourly, wx = {}; h.time.forEach((t, j) => { wx[t.slice(0, 13)] = [h.cloud_cover[j], h.precipitation[j]]; }); return wx;
        } catch (e) { err = e; await new Promise(f => setTimeout(f, 3000 * (i + 1))); }
    }
    throw err;
}
async function main() {
    const a = process.argv, i = a.indexOf('--date'), today = i > 0 ? a[i + 1] : iso(Date.now() + JST), dry = a.includes('--no-send');
    if (!phase(today)) { console.log(today + ' は満月の前後ではないため、何もしません。'); return; }
    let text, failed = null;
    try { text = message(today, await weather()); } catch (e) { failed = e; text = '🌕 満月の前後ですが、雲の予報を取得できませんでした。空を見て決めてください。\n<' + PAGE + '>'; }
    if (!text) { console.log(today + ' 撮れそうな夜がないため、送りません。'); return; }
    console.log(text);
    if (!dry) {
        const url = process.env.DISCORD_WEBHOOK_LOCAL; if (!url) throw new Error('DISCORD_WEBHOOK_LOCAL がありません');
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error('Discord HTTP ' + r.status);
        console.log('送信しました。');
    }
    if (failed) throw new Error('予報の取得に失敗: ' + failed.message);
}
module.exports = { phase, night, message };
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
