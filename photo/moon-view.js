// 次の満月。満月の夜と前後の夜の、月の時刻・方角・雲の予報を出す
(function () {
    'use strict';
    const M = window.Moon, S = window.SpotLogic, A = window.AccessData, box = document.getElementById('moonBox');
    if (!box || !M || !S || !A) return;
    const WD = '日月火水木金土', HM = ms => { const t = new Date(ms + 32400000); return S.hhmm(t.getUTCHours() * 60 + t.getUTCMinutes()); };
    const DIR = a => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(a / 45) % 8];
    let cloud = null, failed = false;
    const hourKey = ms => new Date(ms + 32400000).toISOString().slice(0, 13);
    // その夜の見やすい時間の雲（平均％と、雨の有無）
    function sky(from, to) {
        if (!cloud) return null;
        const v = []; for (let t = from; t <= to; t += 3600000) { const x = cloud[hourKey(t)]; if (x && x[0] != null) v.push(x); }
        return v.length ? { c: Math.round(v.reduce((s, x) => s + x[0], 0) / v.length), rain: v.some(x => x[1] >= 0.2) } : null;
    }
    function render() {
        const now = Date.now(), full = M.fullMoons(now - 2.5 * 86400000, 3).find(f => { const n = M.fullNight(f); return Date.UTC(n.y, n.m - 1, n.d + 2, 0) - 32400000 > now; }), n = M.fullNight(full);
        const list = [-1, 0, 1].map(k => { const t = new Date(Date.UTC(n.y, n.m - 1, n.d + k)), d = { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }, o = M.night(d.y, d.m, d.d), end = o.high || o.top; return { k: k, d: d, o: o, end: end, sky: sky(o.low.ms, end.ms) }; }).filter(x => x.end.ms > now);
        const good = x => x.sky && !x.sky.rain && x.sky.c <= 50, main = list.find(x => x.k === 0) || list[0], pick = good(main) ? main : list.filter(good).sort((a, b) => a.sky.c - b.sky.c)[0];
        const day = x => x.d.m + '/' + x.d.d + '（' + WD[A.weekday(x.d)] + '）', word = s => !s ? '予報はまだ' : s.rain ? '☔ 雨' : s.c <= 20 ? '☀️ 雲' + s.c + '%・よく見えそう' : s.c <= 50 ? '🌤 雲' + s.c + '%・見えそう' : s.c <= 80 ? '☁️ 雲' + s.c + '%・切れ間しだい' : '☁️ 雲' + s.c + '%・難しそう';
        const line = failed ? '雲の予報を取得できませんでした' : !cloud ? '雲の予報を取得中' : !list.some(x => x.sky) ? '雲の予報は2週間前ごろから出ます' : pick ? (pick === main ? word(main.sky) : '満月の夜は' + (main.sky ? '雲が多め' : '予報がまだ') + '。' + day(pick) + 'の夜がよさそう') : '雲が多く、今の予報では難しそう';
        const was = box.querySelector('details'), open = was && was.open;
        box.innerHTML = '<details' + (open ? ' open' : '') + ' class="border border-slate-700 rounded-xl"><summary class="cursor-pointer min-h-[52px] px-4 py-2 flex items-center"><span><strong class="block text-white">🌕 ' + (main.k ? 'ほぼ満月 ' : '次の満月 ') + day(main) + '・' + HM(main.o.low.ms) + 'ごろから</strong><span class="text-sm text-slate-300">' + line + '</span></span></summary><div class="px-4 pb-4 space-y-3">' +
            '<ul class="divide-y divide-slate-700">' + list.map(x => '<li class="py-2 text-sm text-slate-200"><strong class="text-white">' + day(x) + (x.k ? '（ほぼ満月）' : '（満月）') + '</strong> ' + word(x.sky) + '<span class="block tabular-nums">' + HM(x.o.low.ms) + '〜' + HM(x.end.ms) + '　' + (DIR(x.o.low.az) === DIR(x.end.az) ? DIR(x.end.az) : DIR(x.o.low.az) + '〜' + DIR(x.end.az)) + 'の空、高さ10〜' + Math.round(x.end.alt) + '度</span><span class="block text-slate-400 tabular-nums">月の出 ' + HM(x.o.rise.ms) + '／真南 ' + HM(x.o.top.ms) + '（高さ' + Math.round(x.o.top.alt) + '度）</span></li>').join('') + '</ul>' +
            '<div class="text-sm text-slate-200 space-y-1"><p>📷 <strong class="text-white">70-200mmを200mmで</strong>。F8・1/250秒・ISO200から。月が白く飛んだら、もっと速く。ピントは画面を拡大して手動で。</p><p>200mmでは月は小さめ（画面の高さの約8%）。後で切り抜くか、低いうちに屋根や木と一緒に撮る。</p><p>⚠️ ベランダでは、カメラのひもを首にかけたまま。</p></div></div></details>';
    }
    async function load() {
        try {
            const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=36.03&longitude=139.53&hourly=cloud_cover,precipitation&timezone=Asia%2FTokyo&forecast_days=16');
            if (!r.ok) throw new Error(r.status);
            const h = (await r.json()).hourly; cloud = {}; h.time.forEach((t, i) => { cloud[t.slice(0, 13)] = [h.cloud_cover[i], h.precipitation[i]]; });
        } catch (e) { failed = true; }
        render();
    }
    render();
    const see = new IntersectionObserver(x => { if (x.some(v => v.isIntersecting)) { see.disconnect(); load(); } }); see.observe(box);
})();
