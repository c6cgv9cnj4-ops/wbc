// 「美術館の帰り道」の画面。館を選ぶと、出る時刻と、着く時刻の光と天気に合わせた撮り方を出す
(function () {
    'use strict';
    const M = window.MuseumWalk, S = window.SpotLogic, A = window.AccessData, box = document.getElementById('museumWalk');
    if (!box || !M || !S || !A) return;
    const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), WD = '日月火水木金土';
    const SKY = { s: '☀️ 晴れ', c: '☁️ 曇り', r: '☔ 雨' }, SLOT = { s: '昼の光', c: '曇りの光', r: '雨', e: '夕日〜青い時間', n: '夜' }, KEY = 'museumWalk1';
    const st = Object.assign({ m: 'tnm', w: null }, (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } })(), { day: null, sky: null, start: null });
    if (!M.MUSEUMS[st.m]) st.m = 'tnm';
    const now = () => { const t = new Date(Date.now() + 9 * 3600000); return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), min: t.getUTCHours() * 60 + t.getUTCMinutes() }; };
    // 今日と、この先の休みの日
    function days() {
        const n = now(), out = [];
        for (let i = 0; i < 12 && out.length < 4; i++) { const t = new Date(Date.UTC(n.y, n.m - 1, n.d + i)), d = { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() }; if (!i || A.holiday(d) || [0, 6].includes(A.weekday(d))) out.push(d); }
        return out;
    }
    let wx = null, wxFail = false;
    async function loadWx() {
        try {
            const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=35.69&longitude=139.75&hourly=cloud_cover,precipitation,precipitation_probability&timezone=Asia%2FTokyo&forecast_days=14');
            if (!r.ok) throw new Error(r.status);
            const j = await r.json(), h = j.hourly; wx = {};
            h.time.forEach((t, i) => { wx[t.slice(0, 13)] = [h.cloud_cover[i], h.precipitation[i], h.precipitation_probability[i]]; });
        } catch (e) { wxFail = true; }
        render();
    }
    // 歩く間の予報から、晴れ・曇り・雨を決める
    function forecast(d, a, b) {
        if (!wx) return null;
        const v = [];
        for (let h = Math.floor(a / 60); h <= Math.min(23, Math.floor(b / 60)); h++) { const x = wx[A.iso(d) + 'T' + String(h).padStart(2, '0')]; if (x && x[0] != null) v.push(x); }
        if (!v.length) return null;
        return v.some(x => x[1] >= 0.3 || x[2] >= 60) ? 'r' : v.reduce((s, x) => s + x[0], 0) / v.length > 70 ? 'c' : 's';
    }
    const chip = (on, attr, text) => '<button type="button" ' + attr + ' aria-pressed="' + on + '" class="min-h-[44px] px-3 rounded-lg text-sm border whitespace-nowrap ' + (on ? 'bg-emerald-700 border-emerald-400 text-white font-bold' : 'border-slate-600 text-slate-200') + '">' + text + '</button>';
    const GM = 'https://www.google.com/maps/dir/?api=1&travelmode=walking&origin=';
    function navUrl(from, list, to) {
        return GM + encodeURIComponent(from) + '&destination=' + encodeURIComponent(to) + (list.length ? '&waypoints=' + encodeURIComponent(list.map(k => M.PLACES[k][1] + ',' + M.PLACES[k][2]).join('|')) : '');
    }
    function render() {
        const ds = days(), n = now(), d = ds.find(x => A.iso(x) === st.day) || ds.find(x => A.iso(x) !== A.iso(n) || n.min < 1080) || ds[0], dow = A.weekday(d), today = A.iso(d) === A.iso(n);
        const mu = M.MUSEUMS[st.m], walks = M.byMuseum(st.m), w = walks.find(x => x.id === st.w) || walks[0], sun = S.sunTimes(d, 35.69, 139.75), off = M.offsets(w, st.m);
        const guess = forecast(d, sun.set - 120, sun.set + 60), sky = st.sky || guess || 's';
        let start = st.start != null ? st.start : M.bestStart(w, st.m, sun.set, sky, dow);
        const passed = today && st.start == null && start < n.min; if (passed) start = Math.ceil(n.min / 5) * 5;
        const close = M.closeAt(st.m, dow), end = start + off.end, home = end + 10 + M.HOME[w.station], star = off.stops.find(x => x.star), starAt = start + star.at, km = M.total(w, st.m) / 1000;
        const lens = {}, shut = M.shutOn(st.m, A.iso(d), dow, !!A.holiday(d)), last = A.toMin(A.BUS.fromStation.slice(-5));
        const rows = off.stops.map(x => {
            if (x.train) return '<li class="py-2 text-sm text-sky-200">🚃 日暮里駅から京浜東北線で赤羽駅へ（待ち時間込みで約18分）</li>';
            const p = M.PLACES[x.key], at = start + x.at, k = M.light(at, sun.set, sky), tip = p[3][k]; lens[tip[0]] = 1;
            return '<li class="py-3 flex gap-3"><span class="shrink-0 w-12 text-base font-extrabold tabular-nums ' + (x.star ? 'text-amber-300' : 'text-white') + '">' + S.hhmm(at) + '</span><span class="min-w-0 flex-1"><strong class="block text-white">' + (x.star ? '⭐ ' : '') + esc(p[0]) + '</strong><span class="block text-sm text-slate-100">' + esc(tip[1]) + '</span><span class="block text-xs text-slate-400">' + (k === 's' && at >= sun.set - 75 ? '夕方前の低い光' : SLOT[k]) + '・' + tip[0] + '</span></span><a href="https://www.google.com/maps/search/?api=1&query=' + p[1] + ',' + p[2] + '" target="_blank" rel="noopener noreferrer" class="shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center text-sm text-sky-300 underline">地図</a></li>';
        }).join('');
        const cut = w.stops.findIndex(k => k[0] === '#'), a = cut < 0 ? w.stops : w.stops.slice(0, cut), b = cut < 0 ? [] : w.stops.slice(cut + 1);
        const nav = (u, t) => '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" class="min-h-[48px] px-3 rounded-lg bg-emerald-600 text-white text-sm font-bold flex items-center justify-center text-center">' + t + '</a>';
        const why = st.start != null ? '' : passed ? 'いちばん良い出発時刻は過ぎたので、今から出る場合です。' : sky === 's' ? '⭐の場所に日没（' + S.hhmm(sun.set) + '）の少し前に着きます。' : sky === 'c' ? '夕日は期待しにくいので、⭐の場所に、街の明かりが目立ち始める日没（' + S.hhmm(sun.set) + '）の後に着きます。' : '濡れた道に明かりが映る、日没（' + S.hhmm(sun.set) + '）の後に⭐の場所へ着きます。';
        const early = st.start == null && !passed && close != null && start === close && starAt < sun.set - 25 ? '閉館に合わせると、⭐の場所に着くのは日没の' + Math.round(sun.set - starAt) + '分前です。途中で休んで時間を合わせてください。' : '';
        const big = Object.keys(lens), mid = M.PLACES[w.stops.filter(k => k[0] !== '#')[Math.floor(a.length / 2)]];
        box.innerHTML = '<h2 class="text-xl font-bold text-white">🖼 美術館の帰りに撮る</h2><p class="text-sm text-slate-300">高崎線に乗れる駅まで歩きます。</p>' +
            '<label class="block text-sm text-slate-300">どの美術館から？<select id="mwMuseum" class="mt-1 w-full min-h-[48px] bg-slate-700 border border-slate-600 rounded-lg px-3 text-base text-white">' + Object.keys(M.MUSEUMS).map(k => '<option value="' + k + '"' + (k === st.m ? ' selected' : '') + '>' + M.MUSEUMS[k][0] + (M.shutOn(k, A.iso(d), dow, !!A.holiday(d)) === 'shut' ? '（この日は休館）' : '') + '</option>').join('') + '</select></label>' +
            (walks.length > 1 ? '<div class="flex flex-wrap gap-2">' + walks.map(x => chip(x === w, 'data-mw-walk="' + x.id + '"', x.title.replace(/^上野公園 → |^上野 → /, '') + '・' + (M.total(x, st.m) / 1000).toFixed(1) + 'km')).join('') + '</div>' : '') +
            '<div class="flex gap-2 overflow-x-auto">' + ds.map(x => chip(x === d, 'data-mw-day="' + A.iso(x) + '"', (A.iso(x) === A.iso(n) ? '今日' : x.m + '/' + x.d) + '（' + (A.holiday(x) ? '祝' : WD[A.weekday(x)]) + '）')).join('') + '</div>' +
            '<div class="grid grid-cols-3 gap-2">' + ['s', 'c', 'r'].map(k => chip(k === sky, 'data-mw-sky="' + k + '"', SKY[k])).join('') + '</div>' +
            '<p class="text-xs text-slate-400">' + (st.sky ? '天気は自分で選んだものです。' : guess ? '天気は都心の予報から選んでいます。変えると撮り方も変わります。' : wxFail ? '予報を取得できないため、晴れで出しています。天気を選んでください。' : wx ? 'この日の予報はまだないため、晴れで出しています。' : '予報を取得中です。') + '</p>' +
            '<div class="bg-slate-900/70 rounded-xl p-3 space-y-2"><div class="flex items-end justify-between gap-2"><label class="text-sm text-slate-300">美術館を出る<input id="mwStart" type="time" step="300" value="' + S.hhmm(Math.min(start, 1439)) + '" class="block mt-1 min-h-[44px] bg-slate-700 border border-slate-600 rounded-lg px-2 text-xl font-extrabold text-amber-300"></label><span class="text-right text-sm text-slate-200">' + w.station + '駅 <strong class="text-white tabular-nums">' + S.hhmm(end % 1440) + 'ごろ</strong><span class="block">北本駅 <strong class="text-white tabular-nums">' + S.hhmm(home % 1440) + 'ごろ</strong></span></span></div>' +
                '<p class="text-sm text-slate-200">' + why + early + '</p>' + (st.start != null ? '<button type="button" data-mw-auto="1" class="min-h-[44px] text-sm text-sky-300 underline">おすすめの時刻に戻す</button>' : '') +
                '<p class="text-sm text-slate-200">歩く距離 <strong class="text-white">約' + km.toFixed(1) + 'km</strong>・約' + (Math.round(km * 1000 / 0.7 / 100) * 100).toLocaleString() + '歩・撮る時間込みで約' + (off.end < 60 ? off.end + '分' : Math.floor(off.end / 60) + '時間' + (off.end % 60 ? off.end % 60 + '分' : '')) + '</p></div>' +
            (shut === 'shut' ? '<p data-mw-shut="1" class="text-base font-bold text-rose-200">この日は休館です。別の日か別の館を選んでください。</p>' : close != null && start > close ? '<p class="text-sm text-amber-200">閉館は' + S.hhmm(close) + 'です。その後は近くで過ごしてから歩き始める時刻です。</p>' : '') +
            (shut === 'ask' && /-(12-(2[6-9]|3[01])|01-0[1-4])$/.test(A.iso(d)) ? '<p class="text-sm font-bold text-amber-200">⚠️ 年末年始は休みの美術館が多い時期です。公式サイトで開館を確かめてください。</p>' : '') +
            '<ol class="divide-y divide-slate-700">' + rows + '</ol>' +
            '<div class="grid gap-2' + (b.length ? ' grid-cols-2' : '') + '">' + (b.length ? nav(navUrl(mu[1] + ',' + mu[2], a, '日暮里駅'), '道案内① 日暮里駅まで') + nav(navUrl('赤羽駅', b, '赤羽駅'), '道案内② 赤羽を歩く') : nav(navUrl(mu[1] + ',' + mu[2], a, w.station + '駅'), '道案内を開く（' + w.station + '駅まで）')) + '</div>' +
            '<div class="text-sm text-slate-200 space-y-1.5"><p>🎒 レンズ: <strong class="text-white">' + big.join('、') + '</strong>' + (big.length > 2 ? '。荷物を減らすなら35mmと24-105mmの2本' : '') + '</p><p>🪑 ' + w.tired + '。</p><p>🚃 ' + w.station + '駅から北本駅まで約' + M.HOME[w.station] + '分。' + (/上野|赤羽/.test(w.station) ? '高崎線方面に乗り換えなしで帰れる' : '時間によっては大宮か赤羽などで1回乗り換え') + '。</p>' +
                (home + 10 > last ? '<p class="text-amber-200">⚠️ 団地行きの最終バス（土日祝は北本駅西口 ' + S.hhmm(last) + '）に間に合わない見込みです。</p>' : '') +
                '<p>🏛 ' + esc(mu[0]) + ': ' + (close == null ? '閉館時刻は未確認。' : 'この曜日の閉館は' + S.hhmm(close) + '。') + (mu[6] ? esc(mu[6]) + '。' : '') + '<a class="text-sky-300 underline" target="_blank" rel="noopener noreferrer" href="' + mu[7] + '">公式サイトで開館日を確認</a></p></div>' +
            (window.photoNearby ? window.photoNearby({ lat: mid[1], lng: mid[2] }, d).replace('🍜 近くの店', '☕ 道の途中で休むなら') : '');
    }
    window.openMuseum = (m, day) => { st.m = m; st.w = null; st.day = day; st.start = null; keep(); render(); };
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ m: st.m, w: st.w })); } catch (e) { /* 保存できなくても動く */ } };
    box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const v = b.dataset;
        if (v.mwWalk) { st.w = v.mwWalk; st.start = null; } else if (v.mwDay) { st.day = v.mwDay; st.start = null; } else if (v.mwSky) st.sky = st.sky === v.mwSky ? null : v.mwSky; else if (v.mwAuto) st.start = null; else return;
        keep(); render();
    });
    box.addEventListener('change', e => {
        if (e.target.id === 'mwMuseum') { st.m = e.target.value; st.w = null; st.start = null; keep(); render(); }
        if (e.target.id === 'mwStart' && e.target.value) { st.start = A.toMin(e.target.value); render(); }
    });
    render();
    // 予報は、この画面を初めて開いた時だけ取る
    const see = new IntersectionObserver(x => { if (x.some(v => v.isIntersecting)) { see.disconnect(); loadWx(); } });
    see.observe(box);
})();
