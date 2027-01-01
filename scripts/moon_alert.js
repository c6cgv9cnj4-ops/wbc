// 満月の前日・当日・翌日に雲の予報を見て、撮れそうな夜をDiscordへ知らせる（GitHub Actionsから毎朝実行）
// 使い方: node scripts/moon_alert.js [--date YYYY-MM-DD] [--no-send] [--test]   環境変数: DISCORD_WEBHOOK_LOCAL, MOON_STATE（予告の記録）
// 前日 = 3夜からいちばん良い夜を予告。予告した夜の当日 = 晴れでも曇りでも必ず結果を送る。予告していない夜 = 撮れそうな時だけ送る
'use strict';
const path = require('path'), fs = require('fs'), M = require(path.join(__dirname, '..', 'photo', 'moon.js'));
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
const WD = '日月火水木金土', name = ms => { const d = new Date(ms); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '（' + WD[d.getUTCDay()] + '）'; };
// 今日送る文と、覚えておく予告。state = { full, promised }（前日の記録。なければ null）
// 返り値 { text: 送る文 または null, state: 次に渡す記録 }。満月の前後でなければ null
function decide(today, wx, state) {
    const p = phase(today); if (!p) return null;
    const t = Date.parse(today + 'T00:00:00Z'), n = [-1, 0, 1].map(k => night(p.full + k * DAY, wx)), tonight = n[p.k + 1], full = n[1];
    if (tonight.cloud == null && (p.k !== -1 || n.every(x => x.cloud == null))) throw new Error('満月の夜の予報がありません');
    const known = state && state.full === iso(p.full), promised = known ? state.promised : undefined;
    const keep = x => ({ full: iso(p.full), promised: x });
    const good = (x, more) => { // 撮れそうな夜の案内
        const a = dir(x.from.az), b = dir(x.end.az), when = x.ms === t ? '今夜' : x.ms === t + DAY ? '明日' : 'あさって';
        return ['🌕 **' + when + ' ' + name(x.ms) + '、' + (x === full ? '満月' : 'ほぼ満月') + 'が撮れそう**', '🕒 ' + clock(x.from.ms) + '〜' + clock(x.end.ms) + '　' + (a === b ? a : a + '〜' + b) + 'の空、高さ10〜' + Math.round(x.end.alt) + '度',
            '☁️ 雲の予報 ' + x.cloud + '%・雨なし', '📷 200mm・F8・1/250秒・ISO200から', more, '<' + PAGE + '>'].filter(Boolean).join('\n');
    };
    const LATER = '当日、晴れでも曇りでも結果を知らせます。夕方までに届かなければ、ページで雲を確かめてください。';
    if (p.k === -1) {
        const pick = full.good ? full : n.filter(x => x.good).sort((a, b) => a.cloud - b.cloud)[0];
        return pick ? { text: good(pick, pick.ms === t ? '' : LATER), state: keep(iso(pick.ms)) } : { text: null, state: keep(null) };
    }
    const next = p.k === 0 && n[2].good ? n[2] : null;
    // 予告した夜、または満月当日で予告の記録が見つからない時は、必ず結果を送る
    const must = promised === today || (promised === undefined && p.k === 0);
    if (tonight.good) return must || p.k === 0 || !full.good ? { text: good(tonight), state: keep(promised === undefined ? null : promised) } : { text: null, state: keep(promised === undefined ? null : promised) };
    if (!must) return { text: null, state: keep(promised === undefined ? null : promised) };
    return { text: ['🌕 **今夜 ' + name(t) + 'は、月が見えにくそう**', tonight.rain ? '☔ 雨の予報' : '☁️ 雲の予報 ' + tonight.cloud + '%', next ? '明日 ' + name(next.ms) + 'の夜がよさそうです（雲' + next.cloud + '%、' + clock(next.from.ms) + 'ごろから）。明日も結果を知らせます。' : '', '<' + PAGE + '>'].filter(Boolean).join('\n'), state: keep(next ? iso(next.ms) : null) };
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
async function post(text) {
    const url = process.env.DISCORD_WEBHOOK_LOCAL; if (!url) throw new Error('DISCORD_WEBHOOK_LOCAL がありません');
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('Discord HTTP ' + r.status);
    console.log('送信しました。');
}
async function main() {
    const a = process.argv, i = a.indexOf('--date'), today = i > 0 ? a[i + 1] : iso(Date.now() + JST), dry = a.includes('--no-send'), file = process.env.MOON_STATE;
    if (a.includes('--test')) { const text = '🔧 試し送信です。満月の撮影通知は、このチャンネルに届きます。\n<' + PAGE + '>'; console.log(text); if (!dry) await post(text); return; }
    if (!phase(today)) { console.log(today + ' は満月の前後ではないため、何もしません。'); return; }
    let state = null; try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log('予告の記録はありません。'); }
    let out;
    try { out = decide(today, await weather(), state); } catch (e) {
        const text = '🌕 満月の前後ですが、雲の予報を取得できませんでした。空を見て決めてください。\n<' + PAGE + '>'; console.log(text); if (!dry) await post(text);
        throw new Error('予報の取得に失敗: ' + e.message);
    }
    console.log(out.text || today + ' 撮れそうな夜がないため、送りません。');
    if (dry) return;
    if (out.text) await post(out.text);
    if (file) fs.writeFileSync(file, JSON.stringify(out.state)); // 送れた後だけ記録する
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'saved=true\n');
}
module.exports = { phase, night, decide };
if (require.main === module) main().catch(e => { console.error(e.message); process.exit(1); });
