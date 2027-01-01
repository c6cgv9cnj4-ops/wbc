// 「次の土日はここ」の提案と、撮影スポット一覧の表示。
// 計算は spot-logic.js、交通・休業の確認済みデータは access-data.js、スポット本体は index.html の spotsData を使う。
(function () {
    'use strict';
    const S = window.SpotLogic, A = window.AccessData, G = window.PhotoShots, B = window.PhotoBook;
    const PREF_KEY = 'photoPrefs', PAGE = 20, WD = '日月火水木金土';
    const TASTES = [['walk', '👟 都内の散歩'], ['sunset', '🗻 富士山・夕景'], ['night', '✨ 夜景・イルミ'], ['plant', '🌸 花・紅葉'], ['arch', '🏛 建築・街並み'], ['sunrise', '🌅 朝日'], ['bird', '🦆 野鳥'], ['star', '⭐ 星空'], ['rail', '🚃 鉄道・飛行機'], ['nature', '🏞 自然・水辺']];
    const STATE = {
        peak: ['見頃', 'bg-pink-950 text-pink-300 border-pink-700'], early: ['始まり', 'bg-lime-950 text-lime-300 border-lime-700'],
        soon: ['もうすぐ', 'bg-lime-950 text-lime-300 border-lime-700'], event: ['行事', 'bg-violet-950 text-violet-300 border-violet-700'],
        late: ['終わりごろ', 'bg-amber-950 text-amber-300 border-amber-700'], any: ['通年', 'bg-slate-700 text-slate-300 border-slate-600'],
        off: ['時期外れ', 'bg-slate-800 text-slate-400 border-slate-600'], wait: ['いまは待ち', 'bg-slate-800 text-amber-300 border-amber-700']
    };
    const esc = escapeHtml;
    const prefs = Object.assign({ tastes: [], budget: 240, want: [], visited: [], chosen: {}, kinds: {}, log: {}, no: [] }, load());
    prefs.open = false; // 絞り込みは毎回たたんで始める
    let limit = PAGE, weather = {}, weatherState = '', openCards = new Set(), saitamaSoba = [];
    const openPlans = new Set(); // 開いている詳細

    function load() { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; } }
    function save() { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (e) { /* 保存不可でも表示は続ける */ } }

    // ---- 日付（端末の時差設定によらず日本時間） ----
    function nowJst() {
        const t = new Date(Date.now() + 9 * 3600000);
        return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
    }
    function addDays(d, n) {
        const t = new Date(Date.UTC(d.y, d.m - 1, d.d + n));
        return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
    }
    // これから次の土日までの休み（祝日を含む）。続く休みがあればそこまで、最大5日。
    // 今日が休みなら18時まで残す。「ここにする」で選んだ日は、現地で見られるよう一日中残す
    function restDays(now) {
        const w = A.weekday(now), out = [], end = w === 0 ? 7 : 7 - w;
        for (let i = 0; i <= end || (i < 12 && A.isOff(addDays(now, i))); i++) {
            const d = addDays(now, i);
            if (A.isOff(d) && (i || now.min < 1080 || prefs.chosen[A.iso(d)])) out.push(i ? d : now);
        }
        return out.slice(0, 5);
    }
    // 団地発は次の休み、現在地発は「いま外にいる」前提で今日と明日
    const planDays = now => window.currentOrigin.isGPS ? [now, addDays(now, 1)] : restDays(now);
    const FIRST_BUS = A.toMin(A.BUS.toStation.slice(0, 5)), FIRST_TRAIN = 300; // 始発電車は5時台とみなす
    const LAST_BUS = A.toMin(A.BUS.fromStation.slice(-5)); // 北本駅西口から団地へ戻る最終（土日）
    const label = d => (A.iso(d) === A.iso(nowJst()) ? '今日 ' : '') + d.m + '/' + d.d + '（' + WD[A.weekday(d)] + (A.holiday(d) ? '・祝' : '') + '）';

    function subjectsOf(sp) {
        if (!sp.subjects) sp.subjects = S.parseSubjects(sp.mainSubject, sp.seasonDetail);
        return sp.subjects;
    }
    function refreshDistance(sp) {
        const p = P.indexOf(sp.pref);
        sp.distanceLinear = calcDist(originLat(), originLng(), sp.lat, sp.lng);
        sp.distanceRoad = sp.distanceLinear * 1.3;
        const homeKm = calcDist(KITAMOTO_LAT, KITAMOTO_LNG, sp.lat, sp.lng), homeRaw = calcTrainMinutes(homeKm, p), urban = p >= 1 && p <= 3;
        const fromKm = calcDist(KITAMOTO_LAT, KITAMOTO_LNG, originLat(), originLng()), k = A.known(sp.id);
        sp.trainMinutes = A.doorToSpot(sp.id, calcTrainMinutes(sp.distanceLinear, p), urban, fromKm, homeRaw);
        sp.homeMinutes = k ? k.back : A.doorToSpot(sp.id, homeRaw, urban, 0, homeRaw); // 現地から団地まで
        sp.travelKnown = !!k && fromKm < 5;
        sp.carAcc = calcCarAccess(sp.distanceLinear, sp.distanceRoad, p);
    }
    const acc = (sp, d) => d ? A.at(sp.id, d) : A.SPOTS[sp.id] || {};
    const fromHome = () => !window.currentOrigin.isGPS;
    function transitUrl(sp, d, min, to) {
        if (!fromHome()) return mapUrl(sp, 'transit');
        return 'https://transit.yahoo.co.jp/search/result?from=' + encodeURIComponent('北本') + '&to=' + encodeURIComponent(to || acc(sp).station || sp.name.replace(/（.*/, '').split('・')[0]) +
            '&y=' + d.y + '&m=' + String(d.m).padStart(2, '0') + '&d=' + String(d.d).padStart(2, '0') +
            '&hh=' + String(Math.floor(min / 60)).padStart(2, '0') + '&m1=' + Math.floor(min % 60 / 10) + '&m2=' + Math.floor(min % 10) + '&type=4&ticket=ic';
    }
    const GM = 'https://www.google.com/maps/';
    const mapUrl = (sp, mode) => GM + 'dir/?api=1&origin=' + originLat() + ',' + originLng() + '&destination=' + sp.lat + ',' + sp.lng + '&travelmode=' + mode;
    // 撮る場所をGoogleマップで開く。立つ位置が分かる所はその座標と向き、分からない所は場所の名前で開く
    function mapBox(sp, p) {
        const s = stand(sp, p), st = s.st, eye = s.az != null && st.view && !p.indoor ? (st.view === true ? st.at : st.view) : null;
        return '<div data-map="1" class="bg-slate-900/70 rounded-lg p-3 space-y-2"><p class="text-sm text-slate-200"><strong class="text-emerald-300">📍 ' + (s.at ? '立つ位置' : '撮る場所') + '</strong> ' + esc(s.text) + '</p>' + (s.note ? '<p class="text-sm text-amber-200">' + esc(s.note) + '。</p>' : '') +
            '<div class="grid grid-cols-2 gap-2">' + link(s.url, 'Googleマップで開く', 'bg-emerald-600 hover:bg-emerald-500 text-white') + link(GM + 'dir/?api=1&destination=' + encodeURIComponent(s.target) + '&travelmode=walking', '現地での道案内') + '</div>' +
            (eye ? '<div class="grid">' + link(GM + '@?api=1&map_action=pano&viewpoint=' + eye.join('%2C') + '&heading=' + Math.round(s.az) + '&pitch=5&fov=80', '👀 行く前に見え方を確かめる') + '</div>' : '') + '</div>';
    }

    // ---- 候補選び ----
    // 直前3週間の週末に出した場所は点を下げ、同じ提案の繰り返しを避ける
    const dayNo = k => Date.parse(k) / 86400000;
    function shownBefore(id, d) {
        const t = dayNo(A.iso(d));
        return Object.keys(prefs.shown || {}).filter(k => prefs.shown[k] === id && t - dayNo(k) >= 5 && t - dayNo(k) <= 22).length;
    }
    function rememberPicks(picks) {
        const s = Object.assign({}, prefs.shown), before = JSON.stringify(prefs.shown || {});
        picks.forEach(x => { s[A.iso(x[1])] = x[0].spot.id; });
        Object.keys(s).sort().slice(0, -12).forEach(k => delete s[k]);
        if (JSON.stringify(s) !== before) { prefs.shown = s; save(); }
    }
    // 行った後の感想から、好きな種類を少し上げ下げする（良かった+6、合わない−3、上下12点まで）
    function learn(kind) {
        const n = Object.keys(prefs.log).reduce((a, k) => a + (prefs.kinds[k] !== kind ? 0 : prefs.log[k] === 'good' ? 6 : prefs.log[k] === 'no' ? -3 : 0), 0);
        return Math.max(-12, Math.min(12, n));
    }
    const candidates = (d, now) => spotsData.filter(sp => !prefs.no.includes(sp.id)).map(sp => candidate(sp, d, now)).filter(Boolean).sort((x, y) => y.plan.score - x.plan.score);
    // free = 出発時刻を過ぎていても出す（選んだ場所を当日に現地で見るため）
    function candidate(sp, d, now, free) {
            const today = !free && A.iso(d) === A.iso(now);
            refreshDistance(sp);
            if (A.closedOn(sp.id, d) || (!free && fromHome() && A.tooFar(sp.id))) return null;
            const a = acc(sp, d), timed = fromHome() && A.timesValid(a, d) && !(today && A.toMin(a.go[0][0]) < now.min);
            const first = sp.distanceLinear < 4 ? 0 : fromHome() ? FIRST_BUS : FIRST_TRAIN; // 4km未満は歩いて行ける
            const w = weather[sp.id + A.iso(d)], hourly = k => weather[k + A.iso(d)] ? min => weather[k + A.iso(d)][Math.min(23, Math.round(min / 60))] : null;
            const make = ok => S.planSpot({ lat: sp.lat, lng: sp.lng, subjects: subjectsOf(sp).filter(x => !ok || !a.kinds || a.kinds.includes(x.kind)) }, {
                date: d, tastes: prefs.tastes, budget: prefs.budget, travel: ok ? a.travel : sp.trainMinutes, open: a.open, gate: A.gated(sp.id), high: A.high(sp.id), hours: x => A.hoursOf(sp.id, x), dawn: fromHome() ? x => A.dawnOf(sp.id, x) : null, openFree: sp.id === 'spot-11', verified: ok,
                nowMin: today ? now.min : null, earliest: ok ? null : Math.max(first, today ? now.min : 0), want: prefs.want.includes(sp.id), cloudFit: (k, l) => G.themesFor(sp.id, k, l).length > 0, axis: (G.SHOTS[sp.id] || {}).axis, walk: !!(G.SHOTS[sp.id] || {}).walk, special: !!(a.special || {})[A.iso(d)], repeat: shownBefore(sp.id, d), visited: prefs.visited.includes(sp.id), learn: learn,
                indoor: x => A.indoorOf(sp.id, x), weatherAt: w ? hourly(sp.id) : null, fujiAt: hourly('fuji'),
                sunSideAt: min => { const f = hourly(sp.id + (min < 720 ? 'E' : 'W')); return f && f(min); }
            });
            // 行程が合う被写体と、それ以外（移動は概算）を比べて良いほうを採る
            const best = [timed && make(true), make(false)].map((p, i) => p && { spot: sp, plan: p, travel: i ? (p.dawn ? p.dawn.at - p.dawn.out : sp.trainMinutes) : a.travel, verified: !i }).filter(Boolean)
                .filter(c => c.verified || !timed || !a.kinds || !a.kinds.includes(c.plan.kind));
            return best.sort((x, y) => y.plan.score - x.plan.score)[0] || null;
    }

    // ---- 天気（Open-Meteo。行ける場所すべての、撮る時間帯の予報） ----
    // 一部だけ予報を取ると、雨の日に「予報を取っていない場所」が上位へ来てしまうため、候補は全部取る
    const wxTime = {}, WX_OLD = 36 * 3600000, wxDay = t => Math.floor((t + 9 * 3600000) / 86400000), WX_STORE = 'photoWx2';
    const HOURLY = { cloud: 'cloud_cover', low: 'cloud_cover_low', mid: 'cloud_cover_mid', high: 'cloud_cover_high', pop: 'precipitation_probability', rain: 'precipitation', snow: 'snowfall', temp: 'temperature_2m', feel: 'apparent_temperature', hum: 'relative_humidity_2m', vis: 'visibility', wind: 'wind_speed_10m', gust: 'wind_gusts_10m', upWind: 'wind_speed_700hPa', upDir: 'wind_direction_700hPa' };
    // 自動更新は1日1回（その日に最初に開いた時）。それ以外は「今すぐ更新」を押した時だけ取り直す。取れない間は前の予報を取得日時つきで出す
    try {
        const old = JSON.parse(localStorage.getItem(WX_STORE)) || {};
        Object.keys(old).forEach(k => { const age = Date.now() - old[k].t; if (age >= 0 && age < WX_OLD) { weather[k] = old[k].h; wxTime[k] = old[k].t; weatherState = 'ok'; } });
    } catch (e) { /* 読めなければ取り直す */ }
    function storeWeather() {
        const o = {};
        Object.keys(weather).forEach(k => { if (Date.now() - wxTime[k] < WX_OLD) o[k] = { t: wxTime[k], h: weather[k] }; });
        try { localStorage.setItem(WX_STORE, JSON.stringify(o)); } catch (e) { /* 保存できなくても表示は続ける */ }
    }
    const homeKey = () => 'from' + originLat().toFixed(2) + ',' + originLng().toFixed(2);
    let wxTries = 0, wxBusy = false, cloudFlip = false;
    async function loadWeather(days, now, force) {
        if (wxBusy) return;
        const near = days.filter(d => (S.msAt(d, 720) - Date.now()) / 86400000 < 14);
        if (!near.length) { weatherState = '予報が出る前の日付です'; return; }
        const spots = new Map([[homeKey(), { id: homeKey(), lat: originLat(), lng: originLng() }]]);
        spots.set('fuji', { id: 'fuji', lat: S.FUJI.lat, lng: S.FUJI.lng });
        near.forEach(d => candidates(d, now).forEach(c => {
            const sp = c.spot, sun = S.sunTimes(d, sp.lat, sp.lng), kinds = subjectsOf(sp).filter(x => S.subjectStatus(x, d).state !== 'off').map(x => x.kind);
            spots.set(sp.id, sp);
            // 夕景と朝日は、太陽がある側40km先の低い雲で決まるので、そこの予報も取る
            if (kinds.includes('sunset')) spots.set(sp.id + 'W', Object.assign({ id: sp.id + 'W' }, S.pointToward(sp.lat, sp.lng, sun.setAz, 40)));
            if (kinds.includes('sunrise')) spots.set(sp.id + 'E', Object.assign({ id: sp.id + 'E' }, S.pointToward(sp.lat, sp.lng, sun.riseAz, 40)));
        }));
        const list = [...spots.values()].filter(s => near.some(d => force || !(wxDay(wxTime[s.id + A.iso(d)]) === wxDay(Date.now()))));
        if (!list.length) return;
        wxBusy = true;
        wxBar();
        try {
            const ds = near.map(A.iso).sort();
            const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + list.map(s => s.lat.toFixed(3)).join(',') + '&longitude=' + list.map(s => s.lng.toFixed(3)).join(',') +
                '&hourly=' + Object.values(HOURLY).join(',') + '&wind_speed_unit=ms&timezone=Asia%2FTokyo&start_date=' + ds[0] + '&end_date=' + ds[ds.length - 1]);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const json = await res.json();
            (Array.isArray(json) ? json : [json]).forEach((r, i) => {
                const h = r.hourly;
                near.forEach(d => {
                    const at = h.time.indexOf(A.iso(d) + 'T00:00'), key = list[i].id + A.iso(d);
                    if (at < 0) return;
                    wxTime[key] = Date.now();
                    weather[key] = Array.from({ length: 24 }, (_, k) => {
                        const o = {};
                        Object.keys(HOURLY).forEach(n => { const v = (h[HOURLY[n]] || [])[at + k]; o[n] = v == null ? (/^(pop|rain|snow)$/.test(n) ? 0 : null) : v; });
                        return o;
                    });
                });
            });
            weatherState = 'ok';
            storeWeather();
            wxTries = 0;
        } catch (e) {
            // 混雑や電波の弱さで失敗したら、15秒後と60秒後に自動で取り直す
            const wait = [15000, 60000][wxTries++];
            if (wait) setTimeout(() => refreshWeather(force), wait);
            weatherState = '天気を取得できませんでした。' + (wait ? 'まもなく自動で取り直します' : '出かける前に天気予報を確認してください');
        }
        wxBusy = false;
        renderWeekend();
    }
    // いつの予報かと、手動更新のボタン
    function wxBarHtml() {
        const now = nowJst(), t = planDays(now).map(d => wxTime[homeKey() + A.iso(d)]).filter(Boolean).sort()[0];
        const at = t ? (wxDay(t) === wxDay(Date.now()) ? '今日 ' : '前回 ' + new Date(t + 9 * 3600000).toISOString().slice(5, 10).replace(/0(\d)/g, '$1').replace('-', '/') + ' ') + S.hhmm((t / 60000 + 540) % 1440) + ' の予報' : '予報はまだありません';
        const fail = !wxBusy && weatherState && weatherState !== 'ok' ? '<span class="block text-amber-200">' + esc(weatherState) + '</span>' : '';
        return '<span class="text-sm text-slate-200 flex-1 min-w-0"><strong class="block text-white">🌤 ' + at + '</strong>' + fail + '</span><button type="button" data-wxnow="1"' + (wxBusy ? ' disabled' : '') + ' class="min-h-[44px] px-4 rounded-lg text-sm font-bold ' + (wxBusy ? 'bg-slate-700 text-slate-300' : 'border border-slate-600 text-slate-200') + '">' + (wxBusy ? '更新中…' : '今すぐ更新') + '</button>';
    }
    function wxBar() { const e = document.getElementById('wxBar'); if (e) e.innerHTML = wxBarHtml(); }
    const skyIcon = w => w.rain >= 0.3 || w.pop >= 60 ? (w.snow > 0 ? '⛄' : '☔') : w.cloud <= 30 ? '☀️' : w.cloud <= 70 ? '🌤' : '☁️';
    // 見出しに付ける印。強風だけで見送る日に晴れの印を出さない
    const wxIcon = (v, w) => v.level === 'in' ? '🏠' : v.why.includes('強風') && !/[☔⛄]/.test(skyIcon(w)) ? '💨' : skyIcon(w);
    const wxNumbers = w => '降水' + Math.round(w.pop) + '%・' + Math.round(w.temp) + '℃・風' + Math.round(w.wind) + 'm・雲' + Math.round(w.cloud) + '%';
    const goodWord = w => w.cloud > 70 ? 'くもり。雨の心配は少ない' : '天気よし';
    // 行くか見送るかを先に言い、数字は後ろに添える
    function weatherLine(p) {
        const w = p.weather;
        if (!w) return '<p class="text-sm text-slate-200">☁️ ' + (weatherState && weatherState !== 'ok' ? weatherState : '天気を確認中…') + '</p>';
        const v = S.weatherLevel(p.kind, w, p.indoor), why = v.why.join('・');
        const say = { bad: ['bg-rose-950 border-rose-700 text-rose-100', why + 'の予報。この日は見送りがおすすめ'], mid: ['bg-amber-950 border-amber-700 text-amber-100', '微妙。' + why],
            good: ['bg-emerald-950 border-emerald-700 text-emerald-100', goodWord(w)], in: ['bg-sky-950 border-sky-700 text-sky-100', '屋内で撮れる' + (why ? '。行き帰りは' + why + 'に注意' : '')] }[v.level];
        return '<p data-wx="' + v.level + '" class="' + say[0] + ' border rounded-lg px-3 py-2 text-sm"><strong class="block text-base">' + wxIcon(v, w) + ' ' + say[1] + '</strong>' + wxNumbers(w) + (w.temp <= 3 && !p.indoor ? '。冷えるので防寒を' : '') + '</p>';
    }
    // 1時間ごとの空。上の雲（中・高層）は染まる雲、低い雲は光を遮る雲
    function skyBox(sp, p, d) {
        const w = weather[sp.id + A.iso(d)];
        if (!w || w[12].low == null) return '';
        const o = p.look, morning = p.win.s < 540, from = Math.max(0, Math.floor(p.win.s / 60) - (p.win.e - p.win.s > 120 ? 1 : 2)), to = Math.min(23, Math.ceil(p.win.e / 60)), step = Math.ceil((to - from + 1) / 6), hs = [];
        for (let h = from; h <= to; h += step) hs.push(h);
        const icon = h => { const i = skyIcon(w[h]), dark = h * 60 < p.sun.rise || h * 60 > p.sun.set; return dark && (i === '☀️' || i === '🌤') ? '🌙' : i; };
        const tone = v => v >= 70 ? 'bg-slate-300 text-slate-900' : v >= 30 ? 'bg-slate-500 text-white' : 'text-slate-200';
        const row = (name, f, cls) => '<tr><th scope="row" class="text-left font-normal text-slate-300 whitespace-nowrap pr-1 py-0.5">' + name + '</th>' + hs.map(h => { const v = f(w[h], h); return '<td class="tabular-nums py-0.5 ' + (cls ? cls(v) : 'text-white') + '">' + (cls ? Math.round(v) : v) + '</td>'; }).join('') + '</tr>';
        const tr = p.indoor ? null : S.cloudTrend(m => w[m / 60], p.win.s, p.win.e), mid = w[Math.min(23, Math.round((p.win.s + p.win.e) / 120))];
        const move = [];
        if (tr) move.push(tr.dir === 'up' ? '撮る時間に向けて雲が増える（' + Math.round(tr.from) + '→' + Math.round(tr.to) + '%）' : tr.dir === 'down' ? '撮る時間に向けて雲が減る（' + Math.round(tr.from) + '→' + Math.round(tr.to) + '%）' : '雲の量は撮る時間まで大きく変わらない');
        if (!p.indoor && Math.max(mid.mid, mid.high) >= 15 && mid.upWind != null) move.push('上空の雲は' + S.dirName((mid.upDir + 180) % 360) + 'へ時速約' + Math.round(mid.upWind * 3.6) + 'kmで流れる');
        const feel = w[12].feel == null ? NaN : Math.min(...w.slice(Math.round(p.win.s / 60), to + 1).map(x => x.feel));
        if (!p.indoor && isFinite(feel)) move.push('体感は最低' + Math.round(feel) + '℃');
        const sat = 'https://www.jma.go.jp/bosai/map.html#7/' + sp.lat.toFixed(3) + '/' + sp.lng.toFixed(3) + '/&contents=himawari', rainMap = 'https://www.jma.go.jp/bosai/nowc/#zoom:9/lat:' + sp.lat.toFixed(3) + '/lon:' + sp.lng.toFixed(3) + '/colordepth:normal/elements:hrpns&slmcs';
        return '<div data-sky="1" class="bg-slate-900/70 rounded-lg p-3 space-y-2">' +
            (o ? '<div data-look="1"><div class="text-xs text-slate-400">この日の写り（予報からの見込み）</div><strong class="block text-base text-amber-200">📷 ' + esc(o.title) + '</strong>' + o.notes.map(x => '<p class="text-sm text-slate-200">' + esc(x) + '。</p>').join('') + '</div>' : '') +
            '<table class="w-full text-center text-sm"><thead><tr><th class="text-left font-normal text-xs text-slate-400">時</th>' + hs.map(h => '<th class="font-bold tabular-nums ' + (h * 60 >= p.win.s - 30 && h * 60 <= p.win.e + 30 ? 'text-amber-300' : 'text-slate-400') + '">' + h + '</th>').join('') + '</tr></thead><tbody>' +
            row('天気', (x, h) => icon(h)) + row('気温℃', x => Math.round(x.temp)) + row('上の雲%', x => Math.max(x.mid, x.high), tone) + row('低い雲%', x => x.low, tone) + row('風m', x => Math.round(x.wind)) + '</tbody></table>' +
            (move.length ? '<p class="text-sm text-slate-200">☁️ ' + move.join('。') + '。</p>' : '') +
            '<div class="grid grid-cols-2 gap-2">' + link(sat, '今の雲の動き') + link(rainMap, '今の雨雲') + '</div>' +
            '<p class="text-xs text-slate-400">黄色が撮る時間。予報はOpen-Meteo</p></div>';
    }
    // 持っているレンズで、何mm・どの設定・どう撮るか
    function gearOf(sp, p, d) {
        const f = /富士/.test(p.sub.label) ? S.fujiSun(d, sp.lat, sp.lng) : null;
        return G.gearFor(sp.id, p.kind, p.sub.label, p.indoor, f && { alt: f.alt, diff: f.diff });
    }
    function gearBox(sp, p, d) {
        const g = gearOf(sp, p, d);
        return '<div data-gear="1" class="bg-slate-900/70 rounded-lg p-3 space-y-1.5"><p class="text-sm text-slate-200">🎒 荷物は本体込みで約' + g.kg.toFixed(1) + 'kg</p>' +
            (p.line ? '<p class="text-sm text-amber-200 font-bold">' + S.hhmm(p.line.at) + 'ごろ、太陽が道の' + S.dirName(p.line.az) + '側の延長線上に来る（高さ約' + Math.round(p.line.alt) + '°）</p>' : '') +
            (p.rare ? '<p class="text-sm text-amber-200 font-bold">' + S.hhmm(p.rare.min) + '、富士山頂に日が沈む年に数日の日。15分前には構える</p>' : '') + g.tips.map(x => '<p class="text-sm text-slate-300">' + esc(x) + '。</p>').join('') + '</div>';
    }
    // 曇りの予報の日に、その場所での撮り方を出す
    const GEAR = t => G.LENS[t.use].name + (/zoom|tele/.test(t.use) ? ' ' + t.mm : '');
    const steps = t => '<ol class="list-decimal pl-5 text-sm text-white space-y-1">' + t.how.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>';
    function cloudTheme(sp, p) {
        if (p.indoor || p.kind === 'star' || /[ホボ]タル/.test(p.sub.label) || !S.isCloudy(p.kind, p.weather)) return null;
        return G.themesFor(sp.id, p.kind, p.sub.label)[0] || G.CLOUDY.find(x => x.key === (p.kind === 'plant' ? 'garden' : p.kind === 'rail' ? 'motion' : p.kind === 'night' ? 'lamp' : p.kind === 'nature' ? 'garden' : /sunset|sunrise/.test(p.kind) ? 'space' : 'mono'));
    }
    // 曇りの日のお題。場所と時間が合うものを、行ける候補の中から選ぶ
    function cloudBox(groups) {
        const grey = groups.filter(g => { const w = weather[homeKey() + A.iso(g[1])], s = w && S.weatherSpan(m => w[m / 60], 540, 1020); return s && S.weatherLevel('arch', s, false).level !== 'bad' && s.cloud >= 75; });
        const on = grey.length > 0, use = on ? grey : groups.slice(0, 1), taken = new Set();
        const ideas = d => G.CLOUDY.map(t => {
            const c = d[0].find(x => !taken.has(x.spot.id) && G.themesFor(x.spot.id, x.plan.kind, x.plan.sub.label).includes(t) && (S.weatherLevel(x.plan.kind, x.plan.weather, x.plan.indoor) || {}).level !== 'bad');
            if (c) taken.add(c.spot.id);
            return c && { t: t, c: c, d: d[1] };
        }).filter(Boolean).sort((a, b) => b.c.plan.score - a.c.plan.score);
        const item = x => { const k = keyIn(x.c.plan, dayTimes(x.c, x.d));
            return '<li class="py-3 space-y-1.5"><strong class="block text-base text-white">' + x.t.title + '</strong><p class="text-sm text-slate-300">' + x.t.why + '。</p><p class="text-sm text-amber-300 font-bold">📍 ' + esc(x.c.spot.name) + '<span class="block tabular-nums">⏰ ' + label(x.d) + ' ' + S.hhmm(k.s) + '〜' + S.hhmm(k.e) + '</span></p><p class="text-sm text-sky-200">🎒 ' + GEAR(x.t) + '。' + x.t.set + '</p>' + steps(x.t) +
                '<button type="button" data-swap="' + x.c.spot.id + '" data-date="' + A.iso(x.d) + '" class="min-h-[44px] w-full rounded-lg bg-slate-700 hover:bg-slate-600 text-emerald-300 text-sm font-bold">ここに行く（行き方と地図を出す）</button></li>'; };
        // 最初の3件は、違うお題を1つずつ
        const all = use.map(ideas).reduce((a, b) => a.concat(b), []).sort((a, b) => b.c.plan.score - a.c.plan.score), keys = new Set(), top = all.filter(x => keys.size < 3 && !keys.has(x.t.key) && keys.add(x.t.key));
        const body = [top.concat(all.filter(x => !top.includes(x)))].map(l => { return l.length ? '<ul class="divide-y divide-slate-700/70">' + l.slice(0, 3).map(item).join('') + '</ul>' + (l.length > 3 ? '<details><summary class="cursor-pointer min-h-[44px] flex items-center text-sm font-bold text-emerald-300">▼ ほかのお題 ' + (l.length - 3) + '件</summary><ul class="divide-y divide-slate-700/70">' + l.slice(3).map(item).join('') + '</ul></details>' : '') : ''; }).join('');
        if (!body) return '';
        return '<details id="cloudBox"' + (on !== cloudFlip ? ' open' : '') + ' data-on="' + on + '" class="bg-slate-800/60 border border-slate-500 rounded-xl px-4 py-2"><summary class="cursor-pointer min-h-[44px] flex items-center text-base font-bold text-white">☁️ ' + (on ? use.map(g => label(g[1])).join('・') + 'は曇り。何を撮るか' : '曇ったら何を撮るか') + '</summary>' + body +
            '<p class="text-xs text-slate-400 pt-1">光の性質は<a class="text-sky-300 underline" target="_blank" rel="noopener noreferrer" href="https://www.asahi-net.or.jp/~SL7K-KWMR/c_viewpoint/vp1_basic/vpb41_weather.html">写真道</a>と<a class="text-sky-300 underline" target="_blank" rel="noopener noreferrer" href="https://www.expertphotography.com/cloudy-day-photography">ExpertPhotography</a>（英語）を参考。場所との組み合わせと設定値は、手持ちのレンズに合わせた提案。</p></details>';
    }
    // この場所をこれから1年の土日で見て、いちばん良い日を選ぶ（天気は含めない）
    const bestCache = {};
    function yearly(sp, d, only) {
        if (A.closedOn(sp.id, d)) return null;
        const a = acc(sp, d), G0 = G.SHOTS[sp.id] || {}, first = sp.distanceLinear < 4 ? 0 : FIRST_BUS;
        const p = S.planSpot({ lat: sp.lat, lng: sp.lng, subjects: subjectsOf(sp).filter(x => !only || x === only) }, { date: d, tastes: [], budget: 600, travel: sp.trainMinutes, open: a.open, gate: A.gated(sp.id), high: A.high(sp.id), hours: x => A.hoursOf(sp.id, x), dawn: fromHome() ? x => A.dawnOf(sp.id, x) : null, openFree: sp.id === 'spot-11', nowMin: null, earliest: first, axis: G0.axis, special: !!(a.special || {})[A.iso(d)], indoor: x => A.indoorOf(sp.id, x), weatherAt: null });
        if (!p) return null;
        // 花と紅葉は期間の真ん中ほど良い
        let v = p.score;
        if (p.sub.plant && p.st.win && p.st.state !== 'soon') { const w = p.st.win, len = (w.e - w.s + 36) % 36 + 1, off = (((d.m - 1) * 3 + Math.min(2.99, (d.d - 1) / 10)) - w.s + 36) % 36; v += 12 - 24 * Math.abs(off / len - 0.45); }
        if (p.sub === subjectsOf(sp)[0]) v += 14; // 最初に載せてある被写体がその場所の主役
        if (p.line) v += 6 - p.line.alt;
        // 星は月明かりの少ない日。天の川の濃い所が宵に高いのは7〜9月
        if (p.kind === 'star') { const age = S.moonAge(d); v += 10 - 1.5 * Math.min(age, 29.53 - age) + (/天の川/.test(p.sub.label) && d.m >= 7 && d.m <= 9 ? 15 : 0); }
        p.date = d;
        return { d: d, v: v, p: p };
    }
    function bestDay(sp, now, only) {
        const key = sp.id + A.iso(now) + (only ? only.label : '');
        if (key in bestCache) return bestCache[key];
        let best = null;
        for (let i = 1; i <= 366; i++) {
            const d = addDays(now, i);
            if (![0, 6].includes(A.weekday(d))) continue;
            const y = yearly(sp, d, only);
            if (y && (!best || y.v > best.v + 0.5)) best = y;
        }
        return (bestCache[key] = best);
    }
    const anytime = p => p.st.state === 'any' && !p.line && !p.rare && p.kind !== 'star';
    // t = 実際に着いて帰るまでの時刻。勝負の時刻が到着前なら、着いてからの時間に寄せる
    function keyIn(p, t) {
        const k = S.keyMoment(p);
        if (!t) return k;
        const s = Math.max(k.s, t.s), e = Math.min(t.e, Math.max(k.e, s + Math.min(60, k.e - k.s)));
        return e - s >= 5 ? { s: s, e: e, why: k.why } : { s: t.s, e: t.e, why: '着いてすぐから撮る' };
    }
    const moment = (p, t) => { const k = keyIn(p, t); return S.hhmm(k.s) + '〜' + S.hhmm(k.e) + '（' + k.why + '）'; };
    // いつ撮るか: 勝負の時刻・合う天気と今の予報・もっと良い日
    function whenBox(sp, p, d) {
        const fit = p.weather && S.weatherFit(p), now = nowJst(), b = fromHome() ? bestDay(sp, now, p.sub) : null, here = b && yearly(sp, d, p.sub);
        const better = b && here && A.iso(b.d) !== A.iso(d) && b.v >= here.v + 8;
        const line = (n, t) => '<p class="text-sm text-slate-200"><strong class="text-amber-300">' + n + '</strong> ' + t + '</p>';
        return '<div data-when="1" class="bg-slate-900/70 rounded-lg p-3 space-y-1.5">' + line('🌤 合う天気', G.idealSky(sp.id, p.kind, p.sub.label, p.indoor) + (fit ? '。今の予報は<strong class="text-white">' + fit + '</strong>' : '')) +
            (better ? line('📅 もっと良い日', b.d.y + '年' + label(b.d) + ' ' + moment(b.p)) : b && here ? line('📅 日付', anytime(p) ? '季節を選ばない。時刻と天気で決める' : 'この先1年の土日で見ても、今回は良い時期') : '') + '</div>';
    }
    // 年に数日だけの光: 富士山頂に沈む夕日と、道の正面に沈む夕日。これから1年の土日から探す
    let rareCache = null;
    function rareDays(now) {
        const key = A.iso(now);
        if (rareCache && rareCache.key === key) return rareCache.list;
        const list = [];
        spotsData.forEach(sp => {
            const fuji = subjectsOf(sp).some(x => /富士山|ダイヤモンド富士/.test(x.label) && !/雪/.test(x.label)), axis = (G.SHOTS[sp.id] || {}).axis;
            if ((!fuji && axis == null) || A.tooFar(sp.id)) return;
            const hit = [];
            for (let i = 0; i < 366; i++) {
                const d = addDays(now, i);
                if (![0, 6].includes(A.weekday(d))) continue;
                if (fuji) { const f = S.fujiSun(d, sp.lat, sp.lng); if (f && Math.abs(f.diff) <= 0.3) list.push({ sp: sp, d: d, min: f.min, fuji: f }); }
                if (axis != null) {
                    const g = S.axisLight(d, sp.lat, sp.lng, axis).pm;
                    if (g && g.off < 1.2 && g.alt <= 6) hit.push({ sp: sp, d: d, min: g.at, line: g, no: i });
                }
            }
            // 連続する週末は1つにまとめ、太陽が最も低い日を代表にする
            let run = [];
            const flush = () => { if (run.length) { const b = run.slice().sort((a, c) => a.line.alt - c.line.alt)[0]; list.push(Object.assign({}, b, { from: run[0].d, to: run[run.length - 1].d })); } run = []; };
            hit.forEach(h => { if (run.length && h.no - run[run.length - 1].no > 8) flush(); run.push(h); });
            flush();
        });
        list.sort((a, b) => S.msAt(a.from || a.d, 0) - S.msAt(b.from || b.d, 0));
        rareCache = { key: key, list: list };
        return list;
    }
    function rareBox(now) {
        const all = rareDays(now);
        if (!all.length || !fromHome()) return '';
        const row = r => {
            const far = r.fuji ? Math.round(r.fuji.km * 1000 * Math.tan(Math.abs(r.fuji.diff) * Math.PI / 180) / 10) * 10 : 0;
            const what = r.fuji ? '富士山頂に日が沈む' + (far >= 30 ? '（約' + far + 'm' + (r.fuji.diff < 0 ? '北' : '南') + '寄りに立つと真上）' : '') : '夕日が道の正面に来る';
            const lens = r.fuji ? 'EF70-200mm F4L 200mm' : (x => G.LENS[x.use].name + (/zoom|tele/.test(x.use) ? ' ' + x.mm : ''))(G.SHOTS[r.sp.id]);
            const span = r.from && A.iso(r.from) !== A.iso(r.to) ? '<span class="text-slate-300 text-xs">（' + r.from.m + '/' + r.from.d + '〜' + r.to.m + '/' + r.to.d + 'の土日。最も低いのがこの日）</span>' : '';
            return '<li class="py-2.5 text-sm"><strong class="block text-amber-300 tabular-nums">' + label(r.d) + ' ' + S.hhmm(r.min) + '</strong><strong class="block text-white text-base">' + esc(r.sp.name) + '</strong><span class="block text-slate-200">' + what + span + '</span><span class="block text-slate-300">🎒 ' + lens + '</span></li>';
        };
        return '<div id="rareBox" class="bg-slate-800/60 border border-amber-700/60 rounded-xl px-4 py-3"><h3 class="text-base font-bold text-amber-300">年に数日だけの光（土日のみ）</h3><ul class="divide-y divide-slate-700/70">' + all.slice(0, 3).map(row).join('') + '</ul>' +
            (all.length > 3 ? '<details><summary class="cursor-pointer min-h-[44px] flex items-center text-sm font-bold text-emerald-300">▼ この先1年の残り' + (all.length - 3) + '件</summary><ul class="divide-y divide-slate-700/70">' + all.slice(3).map(row).join('') + '</ul></details>' : '') +
            '<p class="text-xs text-slate-400 pt-1">太陽の位置からの計算。建物や木で隠れないかは現地で確認。晴れた日だけ見える。</p></div>';
    }
    // 同じ場所でも太陽の時刻と位置は毎週変わる
    function shiftLine(sp, p, d) {
        if (p.indoor || p.kind === 'star') return '';
        const morning = p.win.s < 540;
        const sh = S.weekShift(d, sp.lat, sp.lng, morning), n = Math.round(Math.abs(sh.min)), az = Math.abs(sh.az), what = morning ? '日の出' : '日の入り';
        return '<p>🌞 1週間前と比べて、' + what + (n ? 'は' + n + '分' + (sh.min > 0 ? '遅く' : '早く') : 'の時刻はほぼ同じ') + '、太陽の位置は約' + az.toFixed(1) + '°' + (sh.az > 0 === morning ? '南' : '北') + '寄り。</p>';
    }
    // 出発地の日中（9〜18時）の天気から、どちらの日に出かけるかを1行で言う
    function weekendWeather(picks, now) {
        const rows = picks.slice().sort((a, b) => S.msAt(a[1], 0) - S.msAt(b[1], 0)).map(x => {
            const d = x[1], p = x[0].plan;
            const w = weather[homeKey() + A.iso(d)], span = w && S.weatherSpan(m => w[m / 60], A.iso(d) === A.iso(now) ? Math.min(1020, Math.max(540, now.min)) : 540, 1080);
            if (!span) return null;
            const v = S.weatherLevel('arch', span, false), own = S.weatherLevel(p.kind, p.weather, p.indoor);
            // 出発地で雨や強風の時間があっても、提案の場所と時間が外れているなら見送りとは言わない
            const dodge = v.level === 'bad' && own && (own.level === 'good' || own.level === 'mid');
            return { d: d, cloud: span.cloud, v: dodge ? { level: 'mid', why: [v.why.join('・') + 'の時間があるが、提案の撮る時間は外れる予報'] } : v };
        });
        if (!rows.length || rows.some(r => !r)) return '';
        const bad = rows.filter(r => r.v.level === 'bad'), ok = rows.filter(r => r.v.level !== 'bad'), place = fromHome() ? '北本' : 'いまいる場所';
        const far = (S.msAt(rows[rows.length - 1].d, 720) - Date.now()) / 86400000 > 4 ? '（日があるので予報は変わりやすい。前日にもう一度確認を）' : '';
        const say = rows.map(r => r.v.why.join('・') || (r.cloud > 70 ? 'くもり' : '天気よし')), all = rows.length === 2 ? '両日とも' : 'どの日も', each = say.every(x => x === say[0]) ? all + say[0] : rows.map((r, i) => label(r.d) + 'が' + say[i]).join('、');
        if (!bad.length) return ''; // 晴れの日は上の切り替えの印で足りる
        // 片方の日しか候補がない時は、その日のことだけを言う
        const text = rows.length === 1 ? (bad.length ? '☔ ' : rows[0].cloud > 70 ? '☁️ ' : '🌤 ') + label(rows[0].d) + 'の' + place + 'は' + say[0] + (bad.length ? 'の予報。無理に出かけなくて大丈夫。' : '。')
            : bad.length === rows.length ? '☔ ' + place + 'は' + each + 'の予報。無理に出かけなくて大丈夫。行くなら屋内の場所を。'
            : bad.length ? '👉 出かけるなら' + ok.map(r => label(r.d)).join('か') + '。' + bad.map(r => label(r.d) + 'の' + place + 'は' + r.v.why.join('・')).join('、') + 'の予報。'
                : rows.every(r => r.v.level === 'good' && r.cloud <= 70) ? '☀️ ' + place + 'は' + all + '出かけやすい天気。' : '🌥 ' + place + 'は' + each + '。';
        return '<p id="wxSummary" class="text-base font-bold text-white">' + text + '<span class="font-normal text-sm text-slate-300">' + far + '</span></p>';
    }

    // ---- 表示部品 ----
    const badge = (key, text) => '<span class="' + STATE[key][1] + ' border text-[11px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap">' + esc(text || STATE[key][0]) + '</span>';
    function stateBadge(x, verified) {
        const st = x.st.state;
        // 旬単位で調べた期間か、現地情報を確認済みの場合だけ言い切る。月単位の目安しかないものは「時期内」
        const sure = x.st.precise || verified;
        return badge(st, st !== 'peak' ? STATE[st][0] : !sure ? '撮れる時期（目安）' : x.sub.plant ? '見頃' : '今が狙い目');
    }
    const period = x => x.st.win ? S.windowText(x.st.win) + (x.st.precise ? '' : '・月単位の目安') : '通年';
    function lightLine(sp, plan) {
        const s = plan.sun, parts = [];
        if (plan.kind === 'sunrise' || plan.kind === 'bird') parts.push('日の出 ' + S.hhmm(s.rise) + '（' + S.dirName(s.riseAz) + ' ' + Math.round(s.riseAz) + '°）');
        else parts.push('日の入り ' + S.hhmm(s.set) + '（' + S.dirName(s.setAz) + ' ' + Math.round(s.setAz) + '°）');
        if (plan.kind === 'night' || plan.kind === 'sunset') parts.push('青い空が残るのは ' + S.hhmm(s.bluePmStart) + '〜' + S.hhmm(s.bluePmEnd));
        if (/富士/.test(plan.sub.label)) {
            const f = S.fujiAlign(sp.lat, sp.lng, s), n = Math.abs(f.diff);
            parts.push('富士山は' + S.dirName(f.az) + ' ' + Math.round(f.az) + '°' + (plan.kind === 'sunrise' ? '' : n < 1 ? '、ほぼ真上に日が沈む' : '、日はその' + (f.diff > 0 ? '右' : '左') + '約' + Math.round(n) + '°に沈む'));
        }
        if (plan.kind === 'star') parts.push('月齢 約' + Math.round(S.moonAge(plan.date)));
        return parts.join('／');
    }
    function legs(title, list) {
        return '<div><div class="text-xs font-bold text-slate-300 mb-1">' + title + '</div><ol class="space-y-1">' + list.map(l =>
            '<li class="flex gap-3 text-sm"><span class="font-bold text-emerald-300 tabular-nums w-11 shrink-0">' + l[0] + '</span><span class="text-white">' + esc(l[1]) +
            (l[2] ? '<span class="text-slate-400 text-xs ml-2">' + esc(l[2]) + '</span>' : '') + '</span></li>').join('') + '</ol></div>';
    }
    const link = (url, text, cls) => '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" class="' + (cls || 'bg-slate-700 hover:bg-slate-600 text-white') + ' min-h-[44px] px-3 rounded-lg text-sm font-bold flex items-center justify-center text-center">' + text + '</a>';
    function sources(a) {
        if (!a.sources) return '';
        return '<p class="text-xs text-slate-400">出典（' + a.checked + ' 確認）：' + (a.go && !a.walkOnly ? [['川越観光自動車 団地東', A.BUS.url]] : []).concat(a.sources).map(s => '<a class="text-sky-300 underline" target="_blank" rel="noopener noreferrer" href="' + esc(s[1]) + '">' + esc(s[0]) + '</a>').join('、') + '</p>';
    }
    // 1分=約100歩で換算した、移動だけの往復歩数
    function stepsLine(a) {
        return a.walk ? '<p class="text-sm text-slate-200"><strong class="text-emerald-300">👟 移動だけで約' + (a.walk * 200).toLocaleString() + '歩</strong><span class="text-slate-400 text-xs ml-1">（往復の徒歩' + a.walk * 2 + '分、1分100歩で計算。撮影中の歩きは別）</span></p>' : '';
    }
    // 登録済みの蕎麦・珈琲から、その日が定休日でない近い店を出す。営業時間が分からない店は出さない
    function nearbyShops(sp, d) {
        const wd = WD[A.weekday(d)], groups = [['蕎麦', [].concat(tokyoSobaSpots, tokyoSobaSeatedSpots, saitamaSoba), 2.5], ['珈琲', tokyoCoffeeSpots, 2.5]];
        const shut = s => { const c = s.closed || ''; return /不定|要確認/.test(c) ? false : new RegExp(wd + '曜|(^|[・、,／/ ])' + wd + '([・、,／/ ]|$)' + (wd === '日' ? '|日祝' : wd === '土' ? '|土日' : '') + (A.holiday(d) ? '|祝' : '')).test(c.replace(/（祝日は営業）/, '')); };
        const rows = [], seen = new Set();
        groups.forEach(g => g[1].filter(s => s.hours && !shut(s)).map(s => ({ s: s, km: calcDist(sp.lat, sp.lng, s.lat, s.lng) }))
            .filter(x => x.km <= g[2]).sort((a, b) => a.km - b.km).filter(x => !seen.has(x.s.name) && seen.add(x.s.name)).slice(0, g[0] === '蕎麦' ? 2 : 1)
            .forEach(x => rows.push('<li><a class="text-sky-300 underline" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(x.s.name + ' ' + (x.s.addr || '')) + '">' + esc(x.s.name) + '</a><span class="text-slate-300 text-xs">（' + g[0] + '・直線' + x.km.toFixed(1) + 'km）' + esc(x.s.hours) + (x.s.closed ? '／休: ' + esc(x.s.closed) : '') + '</span></li>')));
        const holiday = /-(12-(29|3[01])|01-0[1-4])$/.test(A.iso(d));
        return rows.length ? '<div class="text-sm"><strong class="text-amber-300">🍜 近くの店</strong><ul class="mt-1 space-y-1">' + rows.join('') + '</ul>' + (holiday ? '<p class="text-xs text-amber-200 mt-1">年末年始の営業は未確認。行く前に店へ確認を。</p>' : '') + '</div>' : '';
    }
    function parkingRow(a) {
        return '<p class="text-sm text-slate-200"><strong class="text-amber-300">🅿️ 駐車場</strong> ' + (a.parking ? esc(a.parking) : '<span class="text-slate-400">未調査。車で行く場合は公式サイトで確認を。</span>') + '</p>';
    }
    function markButtons(sp) {
        const b = (key, on, off) => {
            const has = prefs[key].includes(sp.id);
            return '<button type="button" data-mark="' + key + '" data-id="' + sp.id + '" aria-pressed="' + has + '" class="min-h-[44px] px-3 rounded-lg text-sm font-bold border ' + (has ? 'bg-amber-400 text-slate-900 border-amber-300' : 'border-slate-600 text-slate-200 hover:bg-slate-700') + '">' + (has ? on : off) + '</button>';
        };
        return b('want', '★ 行きたい', '☆ 行きたい') + b('visited', '✓ 行った', '行った');
    }
    function genericAccess(c, d) {
        const w = c.plan.dawn;
        if (w) return '<p class="text-sm text-slate-200">🚶 ' + S.hhmm(w.out) + 'に団地を出て、北本駅まで歩く（約30分。バスはまだ動いていない）</p><p class="text-sm text-slate-200">🚃 ' + S.hhmm(w.train) + ' 北本駅発' + (w.via ? ' → ' + esc(w.via) + 'で乗り換え' : '') + ' → ' + S.hhmm(w.arrive) + ' ' + esc(w.station) + '駅着、徒歩約' + w.walk + '分（徒歩は目安）</p><p class="text-sm text-slate-200">冬に調べた土曜の時刻。3月のダイヤ改正で変わるので、前の日に「電車を調べる」で確かめる。</p>';
        const start = c.plan.win.s, bus = fromHome() ? A.busBefore(start - c.travel + 14, d) : null;
        return (bus ? '<p class="text-sm text-slate-200"><strong class="text-emerald-300">🚌 ' + bus.t + '</strong> ' + bus.stop + '発 → 北本駅西口 ' + S.hhmm(bus.arrive) + '着のバスが目安</p>' : '') +
            '<p class="text-sm text-slate-200"><strong class="text-emerald-300">🚃 電車</strong> 片道 約' + c.travel + '分<span class="text-slate-400 text-xs">（' + (c.spot.travelKnown ? '別の土日に調べた時刻からの見込み' : '距離からの概算') + '）</span>。正確な時刻と運賃は上の「電車を調べる」で確認' + (fromHome() ? '（到着時刻を入れた状態で開きます）' : '（Googleマップが開きます）') + '。</p>';
    }
    // 家を出る・撮る・帰るの3つの時刻。帰りのバスの乗車は往路の実績（8〜12分）から12分で見込む
    function dayTimes(c, d) {
        const p = c.plan, a = acc(c.spot, d);
        if (c.verified) {
            const last = a.back[a.back.length - 1], bus = last[1] === '北本駅西口';
            // 帰りの最初の乗り物に、現地からの徒歩分を引いて間に合う時刻まで
            const leave = A.toMin(a.back[0][0]) - (a.walkOnly ? 0 : Math.max(10, a.walk || 0));
            return { out: a.go[0][0], s: Math.max(p.win.s, A.toMin(a.go[a.go.length - 1][0])), e: Math.min(p.win.e, leave), home: bus ? S.hhmm(A.toMin(last[0]) + 12) + 'ごろ' : last[0] };
        }
        const bus = fromHome() && !p.dawn ? A.busBefore(p.win.s - c.travel + 14, d) : null, now = nowJst(), leave = p.dawn ? p.dawn.out : p.win.s - c.travel;
        // 現在地発でも、帰りは北本団地までの見込みで出す
        const end = p.win.e + (p.dawn ? Math.max(c.spot.homeMinutes, c.travel) : c.spot.homeMinutes);
        return { out: bus ? bus.t : A.iso(d) === A.iso(now) && leave <= now.min + 5 ? 'すぐ' : S.hhmm(Math.max(0, leave)) + 'ごろ', late: end > LAST_BUS + 12, s: p.win.s, e: p.win.e, home: (end >= 1440 ? '翌' + S.hhmm(end - 1440) : S.hhmm(end)) + 'ごろ' };
    }
    // ---- 行きたくなる材料 ----
    // その被写体が写っている作例
    const sample = (sp, p) => (window.SpotPhotos[sp.id] || []).find(x => !x.match || new RegExp(x.match).test(p.sub.label)) || null;
    const daysTo = (d, now) => Math.round((S.msAt(d, 0) - S.msAt(now, 0)) / 86400000);
    const until = d => { const n = daysTo(d, nowJst()); return n <= 0 ? '今日' : n === 1 ? '明日' : 'あと' + n + '日'; };
    // その景色を撮れる休みが、今回を入れてあと何回あるか。通年のものと、まだ8回より多いものは言わない
    function chances(sp, p, d) {
        if (p.rare) return '富士山頂に日が沈む休みは年に数日だけ';
        if (!p.sub.windows.length || p.st.state === 'any') return '';
        let n = 0, last = d;
        for (let i = 0; i < 200; i++) {
            const e = addDays(d, i), st = S.subjectStatus(p.sub, e).state;
            if (i && (st === 'off' || (st === 'soon' && p.st.state !== 'soon'))) break;
            if (A.isOff(e) && !A.closedOn(sp.id, e)) { n++; last = e; }
        }
        return n > 8 ? '' : n <= 1 ? '今季、休みに撮れるのは今回が最後' : '今季、休みに撮れるのは今回を入れてあと' + n + '回（' + last.m + '/' + last.d + 'ごろまで）';
    }
    function hero(sp, p, d) {
        const x = sample(sp, p), my = B && B.last(sp.id), n = chances(sp, p, d), good = p.look && p.weather && S.weatherLevel(p.kind, p.weather, p.indoor).level !== 'bad' && p.look.score >= 0;
        return (x ? '<figure class="-mx-4 -mt-4 relative"><img src="' + esc(x.src) + '" alt="' + esc(sp.name) + 'の作例" loading="lazy" onerror="this.parentNode.remove()" class="w-full h-44 object-cover rounded-t-xl"><figcaption class="absolute right-0 bottom-0 bg-black/70 text-[11px] text-slate-200 px-2 py-1"><a href="' + esc(x.page) + '" target="_blank" rel="noopener noreferrer">' + esc(x.note ? x.note + '（' + x.by : '作例（' + x.by) + '／' + esc(x.lic) + '）</a></figcaption></figure>' : '') +
            [good ? '<p data-why="1" class="text-base font-bold text-amber-200">📷 ' + esc(p.look.title) + '</p>' : '', n ? '<p data-left="1" class="text-sm font-bold text-rose-200">⏳ ' + n + '</p>' : '',
                my ? '<div class="flex items-center gap-3 bg-slate-900/70 rounded-lg p-2"><img src="' + my.src + '" alt="前回の自分の写真" class="w-20 h-14 object-cover rounded"><span class="text-sm text-slate-200">前回（' + my.day.slice(5).replace('-', '/').replace(/0(\d)/g, '$1') + '）の自分の1枚。<strong class="block text-white">今度はこれを超える</strong></span></div>' : ''].filter(Boolean).join('').replace(/^(.+)$/s, '@@$1');
    }
    // 自分の作品帳。行った後の1枚を貯める
    let bookFor = null, bookMsg = '';
    function bookBox(now) {
        if (!B) return '';
        const l = B.all(), y = l.filter(x => x.day.slice(0, 4) === String(now.y)).length, sp = bookFor && spotsData.find(s => s.id === bookFor.spot);
        return '<div id="bookBox" class="bg-slate-800/60 border border-slate-700 rounded-xl p-4 space-y-3"><h3 class="text-base font-bold text-white">📔 自分の作品帳' + (l.length ? '<span class="ml-2 text-sm font-normal text-slate-300">' + now.y + '年 ' + y + '枚／全部で' + l.length + '枚</span>' : '') + '</h3>' +
            (l.length ? '<div class="grid grid-cols-3 gap-2">' + l.slice(0, 60).map(x => '<button type="button" data-shot="' + x.id + '" class="text-left"><img src="' + x.src + '" alt="' + esc(x.name) + '" class="w-full h-20 object-cover rounded"><span class="block text-xs text-slate-300 truncate">' + x.day.slice(5).replace('-', '/') + ' ' + esc(x.name) + '</span></button>').join('') + '</div>' : '<p class="text-sm text-slate-300">1回の撮影で1枚だけ残す。同じ場所にまた行く時、前回の1枚を横に出します。</p>') +
            '<label class="flex items-center justify-center min-h-[48px] rounded-lg bg-slate-700 text-white text-sm font-bold cursor-pointer">＋ ' + (sp ? esc(sp.name.replace(/（.*/, '').split('・')[0]) + 'の' : '') + '1枚を残す<input id="bookFile" type="file" accept="image/*" class="sr-only"></label>' +
            (bookMsg ? '<p class="text-sm text-amber-200">' + esc(bookMsg) + '</p>' : '') + '<p class="text-xs text-slate-400">写真はこの端末の中だけに保存し、どこにも送りません。元の写真はカメラロールに残してください。</p></div>';
    }
    function showShot(id) {
        const x = B.all().find(y => y.id === id);
        if (!x) return;
        const el = document.createElement('div');
        el.className = 'fixed inset-0 bg-black flex flex-col items-center justify-center gap-3 p-3';
        el.style.zIndex = 9999;
        el.innerHTML = '<img src="' + x.src + '" alt="' + esc(x.name) + '" class="max-w-full max-h-[75vh] object-contain"><p class="text-white text-sm">' + x.day.replace(/-/g, '/') + ' ' + esc(x.name) + '</p><div class="flex gap-3"><button type="button" class="min-h-[44px] px-6 rounded-lg bg-slate-700 text-white font-bold">閉じる</button><button type="button" data-del="1" class="min-h-[44px] px-4 rounded-lg text-rose-300 text-sm">作品帳から消す</button></div>';
        el.addEventListener('click', e => {
            if (e.target.dataset.del) { if (confirm('この1枚を作品帳から消しますか？ 元に戻せません。')) B.remove(id).then(renderWeekend); else return; }
            el.remove();
        });
        document.body.appendChild(el);
    }
    function addShot(file) {
        const now = nowJst(), day = bookFor ? bookFor.day : A.iso(now), id = bookFor ? bookFor.spot : prefs.chosen[day] || '', sp = spotsData.find(s => s.id === id);
        bookMsg = '保存しています…'; renderWeekend();
        B.add(file, { day: day, spot: id, name: sp ? sp.name.replace(/（.*/, '').split('・')[0] : '' }).then(() => { bookFor = null; bookMsg = ''; }, e => { bookMsg = '保存できませんでした。' + (e && e.message || ''); }).then(renderWeekend);
    }
    function planCard(c, d, chosen, best) {
        const sp = c.spot, p = c.plan, a = acc(sp, d), key = sp.id + A.iso(d);
        p.date = d;
        const t = dayTimes(c, d), cell = (name, v, cls) => '<div class="' + (cls || '') + '"><div class="text-xs text-slate-400">' + name + '</div><div class="font-extrabold tabular-nums whitespace-nowrap ' + (cls ? 'text-amber-300' : 'text-white') + '">' + v + '</div></div>';
        const top = hero(sp, p, d).split('@@'), cloudy = cloudTheme(sp, p), g = gearOf(sp, p, d), day = A.iso(d);
        const row = (n, v) => '<p class="text-sm text-slate-200"><strong class="text-amber-300">' + n + '</strong> ' + v + '</p>';
        const lens = cloudy ? GEAR(cloudy) : g.main + (g.zoom ? ' ' + g.mm : '');
        const shots = cloudy ? cloudy.how : G.threeShots(p.kind, p.sub.label, p.indoor, sp.structure, g.how);
        // 表に出すのは、行く・撮るに要ることだけ。残りは下の「くわしく」へ
        return '<article data-plan="' + day + '" class="min-w-0 scroll-mt-28 bg-slate-800 border border-emerald-700/70 rounded-xl p-4 space-y-3">' + top[0] +
            '<div class="flex flex-wrap items-center gap-2"><span class="text-lg font-extrabold text-emerald-300">' + label(d) + '</span>' + (best ? '<span class="bg-amber-400 text-slate-900 text-xs font-extrabold px-2 py-0.5 rounded-full">⭐ 本命</span>' : '') + (A.holiday(d) ? '<span class="text-sm text-slate-300">' + A.holiday(d) + '</span>' : '') + (chosen ? '<span class="text-sm font-bold text-emerald-300">✓ 決定</span>' : stateBadge(p, a.seasonOk)) +
                (chosen ? '<button type="button" data-unswap="' + day + '" class="ml-auto min-h-[44px] px-2 text-sm text-sky-300 underline">おすすめに戻す</button>' : '') + '</div>' +
            '<div><h3 class="text-xl font-bold text-white leading-snug">' + esc(sp.name) + '</h3><p class="text-sm text-slate-200 mt-1">' + esc(c.verified && a.pitch ? a.pitch : p.sub.label) + '</p></div>' + (top[1] || '') +
            '<div class="bg-slate-900/70 rounded-lg p-3 flex justify-between gap-1 text-sm min-[360px]:text-base">' + cell((fromHome() ? '家を出る' : '出発') + (c.verified ? '' : '（概算）'), t.out) + cell('撮る', S.hhmm(t.s) + '〜' + S.hhmm(t.e), 'text-center') + cell('帰宅', t.home) + '</div>' +
            ((a.special || {})[day] ? '<p class="text-base font-bold text-amber-300">🎉 ' + esc(a.special[day]) + '</p>' : '') + weatherLine(p) + (p.dawn ? '<p data-dawn="1" class="text-sm font-bold text-amber-200">🌅 始発で行く。北本駅 ' + S.hhmm(p.dawn.train) + '発 → ' + esc(p.dawn.station) + '駅 ' + S.hhmm(p.dawn.arrive) + '着、そこから歩いて約' + p.dawn.walk + '分。団地から北本駅も歩き（約30分）</p>' : '') + (p.hot && !p.indoor ? '<p data-cool="1" class="text-sm font-bold text-sky-200">🌡 ' + (/[ホボ]タル/.test(p.sub.label) ? '日が沈んだ後に撮る。ライトと虫よけを持ち、光を水辺へ向けない' : p.win.e <= 660 ? '暑くなる前に撮り終える。' + S.hhmm(p.win.e) + 'には切り上げて帰る' : '日中を避け、' + S.hhmm(p.win.s) + 'から撮る。行きの道はまだ暑いので水を持つ') + '</p>' : '') +
            '<div data-front="1" class="space-y-1.5">' + row('⏰ 勝負の時刻', '<strong class="text-white">' + moment(p, t) + '</strong>') + row('📍 ' + (stand(sp, p).at ? '立つ位置' : '撮る場所'), esc(stand(sp, p).text)) + (stand(sp, p).note ? '<p class="text-sm text-amber-200">' + esc(stand(sp, p).note) + '。</p>' : '') + '</div>' +
            '<div class="grid grid-cols-2 gap-2">' + link(stand(sp, p).url, '📍 撮る場所の地図', 'bg-emerald-600 hover:bg-emerald-500 text-white') + link(a.walkOnly ? mapUrl(sp, 'walking') : transitUrl(sp, d, p.dawn ? p.dawn.arrive : p.win.s, p.dawn && p.dawn.station), a.walkOnly ? '🚶 歩きの道順' : '🚃 電車を調べる', 'bg-emerald-600 hover:bg-emerald-500 text-white') + '</div>' +
            '<div data-gearline="1" class="space-y-1.5">' + row('🎒 持ち物', '<strong class="text-white">' + lens + '</strong>' + (!cloudy && g.plus ? '＋' + g.plus : '') + (/sunrise|star/.test(p.kind) ? '＋ライト・防寒着' : '')) + row('⚙️ 設定', cloudy ? cloudy.set : g.set) + '</div>' +
            '<div data-three="1"><strong class="block text-sm text-amber-300">🎯 ' + (cloudy ? '曇りなので「' + cloudy.title + '」' : 'この3枚を撮って帰る') + '</strong><ol class="list-decimal pl-5 mt-1 text-sm text-white space-y-1">' + shots.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol></div>' +
            '<div class="grid grid-cols-2 gap-2">' +
                link(calendarUrl(c, d, t, lens, cloudy ? cloudy.set : g.set, shots), '📅 予定に入れる') + (chosen ? link(sp.ganrefUrl, '🖼 みんなの作例') : '<button type="button" data-swap="' + sp.id + '" data-date="' + day + '" class="min-h-[44px] px-3 rounded-lg text-sm font-bold bg-slate-700 hover:bg-slate-600 text-white">✓ ここに決める</button>') + '</div>' +
            (t.late ? '<p class="text-sm text-amber-200">⚠️ 団地行きの最終バス（土日祝は北本駅西口 ' + S.hhmm(LAST_BUS) + '）に間に合わない見込み。駅からの帰り方を決めてから。</p>' : '') +
            (/-(12-(29|3[01])|01-0[1-3])$/.test(day) && !a.checked ? '<p class="text-sm text-amber-200">⚠️ 年末年始の営業は未確認。公式サイトを見てから出発を。</p>' : '') +
            '<details data-key="' + key + '"' + (openPlans.has(key) ? ' open' : '') + ' class="border-t border-slate-700 pt-1"><summary class="cursor-pointer min-h-[44px] flex items-center text-sm font-bold text-emerald-300">▼ くわしく（空の変化・行き方・注意・近くの店）</summary><div class="space-y-3 pt-1">' +
            skyBox(sp, p, d) + whenBox(sp, p, d) + mapBox(sp, p) + (cloudy ? '' : gearBox(sp, p, d)) +
            '<p class="text-sm text-slate-200">' + (c.verified ? (a.walkOnly ? '🚶 ' : '🚃 ') + esc(a.best) + '。' + esc(a.fare) : '🚃 片道 約' + c.travel + '分（' + (p.dawn ? '団地から駅までの徒歩を含む' : sp.travelKnown ? '別の土日に調べた時刻からの見込み' : '距離からの概算') + '。行く前に「電車を調べる」で確認）') + '</p>' +
            (c.verified ? '<div class="grid sm:grid-cols-2 gap-3">' + legs('行き', a.go) + legs('帰り', a.back) + '</div>' + stepsLine(a)
                : genericAccess(c, d) + (a.best ? '<p class="text-sm text-slate-200">' + esc(a.best) + (a.fare ? '。' + esc(a.fare) : '') + '</p>' : '')) +
            '<div class="grid grid-cols-2 gap-2">' + link(mapUrl(sp, 'driving'), '🚗 車のルート') + link(sp.ganrefUrl, '🖼 みんなの作例') + '</div>' + parkingRow(a) +
            (a.caution ? '<p class="text-sm text-amber-200">⚠️ ' + esc(a.caution) + '</p>' : '<p class="text-sm text-slate-300">営業日と開園時間は公式サイトで確認してください。</p>') +
            '<div class="text-sm text-slate-300 space-y-1"><p>🕒 ' + p.win.why + '。' + lightLine(sp, p) + '</p>' + shiftLine(sp, p, d) + '<p>時期: ' + esc(p.sub.label) + '（' + period(p) + '）</p></div>' +
            nearbyShops(sp, d) +
            '<div class="grid grid-cols-3 gap-2">' + link(sp.officialUrl, '公式サイト') + markButtons(sp) + '</div>' + sources(a) + '</div></details></article>';
    }
    // 撮る場所の名前・向き・地図のURL
    function stand(sp, p) {
        const st = G.standFor(sp.id, p.sub.label), ll = st && st.at ? st.at.join(',') : '', place = st && st.q || sp.name.replace(/（.*?）/g, '').split(/[・ ]/)[0] + ' ' + (sp.address.match(/^(?:東京都|北海道|(?:京都|大阪)府|.{2,3}県)?.+?[市区町村]/) || [''])[0];
        const from = st && (st.at || (st.fuji ? [sp.lat, sp.lng] : null)), fuji = st && st.fuji && /富士/.test(p.sub.label);
        const az = !from ? null : st.to ? S.bearing(from[0], from[1], st.to[0], st.to[1]) : fuji ? S.bearing(from[0], from[1], S.FUJI.lat, S.FUJI.lng) : st.az;
        return { at: ll, az: az, st: st, target: ll || place, text: (ll ? st.name : place) + (az != null ? '。' + S.dirName(az) + 'を向く' : ''), note: st && st.note && fuji ? st.note : '', url: GM + 'search/?api=1&query=' + encodeURIComponent(ll || place) };
    }
    // Googleカレンダーの新しい予定。家を出る時刻から帰宅まで、現地で要ることを説明に入れる
    function calendarUrl(c, d, t, lens, set, shots) {
        const sp = c.spot, p = c.plan, m = x => { const r = /(翌)?(\d+):(\d+)/.exec(x); return r ? (r[1] ? 1440 : 0) + +r[2] * 60 + +r[3] : nowJst().min; };
        const at = x => { const e = addDays(d, Math.floor(x / 1440)), z = x % 1440; return A.iso(e).replace(/-/g, '') + 'T' + S.hhmm(z).replace(':', '') + '00'; }, s = stand(sp, p);
        const text = ['勝負の時刻: ' + moment(p, t), '立つ位置: ' + s.text, 'レンズ: ' + lens, '設定: ' + set, ''].concat(shots.map((x, i) => (i + 1) + '. ' + x), acc(sp, d).caution ? ['', '注意: ' + acc(sp, d).caution] : [], ['', '地図: ' + s.url, '天気の確認: https://c6cgv9cnj4-ops.github.io/wbc/photo/index.html']).join('\n');
        return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('📷 ' + sp.name) + '&dates=' + at(m(t.out)) + '/' + at(Math.max(m(t.home), t.e + 10)) + '&ctz=Asia/Tokyo&location=' + encodeURIComponent(sp.name + ' ' + sp.address) + '&details=' + encodeURIComponent(text);
    }
    // 押すとその日の提案が入れ替わる
    function miniRow(c, d) {
        const p = c.plan, t = dayTimes(c, d), v = S.weatherLevel(p.kind, p.weather, p.indoor);
        const wx = v ? '<span class="block ' + (v.level === 'bad' ? 'text-rose-300' : v.level === 'mid' ? 'text-amber-200' : 'text-slate-300') + '">' + wxIcon(v, p.weather) + ' ' + (v.level === 'in' ? '屋内で撮れる' : v.why.join('・') || (p.weather.cloud > 70 ? 'くもり' : '天気よし')) + (p.look && v.level !== 'bad' ? '・' + esc(p.look.title) : '') + '</span>' : '', g = gearOf(c.spot, p, d), sp = (acc(c.spot, d).special || {})[A.iso(d)];
        return '<li><button type="button" data-swap="' + c.spot.id + '" data-date="' + A.iso(d) + '" class="w-full text-left min-h-[56px] py-2.5 flex items-center gap-3 text-sm"><span class="flex-1 min-w-0"><strong class="block text-white text-base">' + esc(c.spot.name) + '</strong><span class="block text-slate-300">' + esc(p.sub.label) + '</span>' +
            '<span class="block text-slate-300 tabular-nums">' + t.out + (t.out === 'すぐ' ? '出発' : '発') + ' → <span class="text-amber-300">' + S.hhmm(t.s) + '〜' + S.hhmm(t.e) + '</span> → ' + t.home + '帰宅' + (c.verified ? '' : '（概算）') + (t.late ? '・最終バス後' : '') + '</span>' + (sp ? '<span class="block text-amber-300 font-bold">🎉 ' + esc(sp) + '</span>' : '') + '<span class="block text-sky-200">🎒 ' + g.main + (g.zoom ? ' ' + g.mm : '') + '</span>' + wx + '</span><span class="shrink-0 text-emerald-300 font-bold">これにする</span></button></li>';
    }
    function chips() {
        const chip = (on, attr, text) => '<button type="button" ' + attr + ' aria-pressed="' + on + '" class="min-h-[40px] px-3 rounded-full text-sm border whitespace-nowrap ' + (on ? 'bg-emerald-600 border-emerald-500 text-white font-bold' : 'border-slate-600 text-slate-200 hover:bg-slate-700') + '">' + text + '</button>';
        return '<details class="bg-slate-800/60 border border-slate-700 rounded-xl"' + (prefs.open ? ' open' : '') + ' id="prefBox"><summary class="cursor-pointer px-4 py-3 text-sm font-bold text-white">好みと移動時間で絞る<span class="font-normal text-slate-400 ml-2">' +
            (prefs.tastes.length ? TASTES.filter(t => prefs.tastes.includes(t[0])).map(t => t[1]).join('、') : '好み: すべて') + '／片道' + prefs.budget / 60 + '時間まで</span></summary>' +
            '<div class="px-4 pb-4 space-y-3"><div class="flex flex-wrap gap-2">' + TASTES.map(t => chip(prefs.tastes.includes(t[0]), 'data-taste="' + t[0] + '"', t[1])).join('') + '</div>' +
            '<div class="flex flex-wrap gap-2">' + [60, 120, 180, 240].map(b => chip(prefs.budget === b, 'data-budget="' + b + '"', '片道' + b / 60 + '時間まで')).join('') + '</div>' + learned() + '</div></details>';
    }
    // 休みの切り替え。押した日の1か所だけを下に出す
    let dayTab = null, dayPick = null; // dayPick は自分で押した日。天気が届いて本命が変わっても、押した日は動かさない
    function glance(x) {
        const p = x[0].plan, v = S.weatherLevel(p.kind, p.weather, p.indoor), on = A.iso(x[1]) === dayTab;
        return '<button type="button" role="tab" data-jump="' + A.iso(x[1]) + '" aria-selected="' + on + '" class="min-w-0 min-h-[72px] rounded-xl border px-1.5 py-2 text-center ' + (on ? 'bg-emerald-700 border-emerald-400' : 'bg-slate-800 border-slate-700') + '"><span class="block text-xs text-amber-200 whitespace-nowrap">' + (x[3] ? '⭐ ' : '') + until(x[1]) + '</span><span class="block text-sm font-bold text-white whitespace-nowrap">' + x[1].m + '/' + x[1].d + '（' + (A.holiday(x[1]) ? '祝' : WD[A.weekday(x[1])]) + '）' + (v ? wxIcon(v, p.weather) : '') + '</span><span class="block text-xs text-slate-200 truncate">' + (x[2] ? '✓ ' : '') + esc(x[0].spot.name.replace(/（.*?）/g, '').split('・')[0]) + '</span></button>';
    }
    function showDay(day) {
        dayTab = dayPick = day;
        document.querySelectorAll('#weekendPanel [data-day]').forEach(e => e.classList.toggle('hidden', e.dataset.day !== day));
        document.querySelectorAll('#glance [data-jump]').forEach(e => { const on = e.dataset.jump === day; e.setAttribute('aria-selected', on); ['bg-emerald-700', 'border-emerald-400'].forEach(c => e.classList.toggle(c, on)); ['bg-slate-800', 'border-slate-700'].forEach(c => e.classList.toggle(c, !on)); });
    }
    // 1か所で終わらせない。同じ日に、近くで・帰ってから・出かける前に、もう1つ撮る案
    const nameOf = sp => esc(sp.name.replace(/（.*?）/g, '').split('・')[0]);
    function dayMore(x, list, now) {
        const c = x[0], d = x[1], W = window.MuseumWalk, t = dayTimes(c, d), m0 = s => A.toMin((String(s).match(/\d\d:\d\d/) || ['00:00'])[0]);
        const today = A.iso(d) === A.iso(now), out = t.out === 'すぐ' ? now.min : m0(t.out), home = /翌/.test(t.home) ? 1440 : m0(t.home), rows = [], iso = A.iso(d), dow = A.weekday(d), hol = !!A.holiday(d);
        const fine = y => (S.weatherLevel(y.plan.kind, y.plan.weather, y.plan.indoor) || {}).level !== 'bad';
        const row = (when, title, text, btn) => '<li class="py-3 space-y-1"><span class="block text-sm font-bold text-amber-300 tabular-nums">' + when + '</span><strong class="block text-white">' + title + '</strong><span class="block text-sm text-slate-200">' + text + '</span>' + (btn || '') + '</li>';
        const pick = (sp, txt) => '<a href="' + stand(sp.spot, sp.plan).url + '" target="_blank" rel="noopener noreferrer" class="inline-flex items-center min-h-[44px] text-sm text-sky-300 underline">📍 ' + txt + '</a>';
        const tip = y => esc(G.threeShots(y.plan.kind, y.plan.sub.label, y.plan.indoor, y.spot.structure, gearOf(y.spot, y.plan, d).how)[0]);
        const used = new Set([c.spot.id]);
        // 歩いて行ける所（直線2km以内）
        list.filter(y => !used.has(y.spot.id) && fine(y)).map(y => ({ y: y, km: calcDist(c.spot.lat, c.spot.lng, y.spot.lat, y.spot.lng) })).filter(v => v.km > 0.15 && v.km <= 2).sort((a, b) => b.y.plan.score - 8 * b.km - a.y.plan.score + 8 * a.km).forEach(v => {
            if (used.size > 2) return;
            const w = v.y.plan.win, walk = Math.round(v.km * 1300 / 70), after = Math.max(w.s, t.e + walk), before = t.s - walk - 40, wait = after - t.e - walk;
            const at = w.e - after >= 30 && wait <= 40 ? after : before >= w.s && before + 30 <= w.e && before - c.travel >= (today ? now.min : 373) ? before : null;
            if (at == null) return;
            used.add(v.y.spot.id);
            rows.push([at, row(S.hhmm(at) + 'ごろ・歩いて約' + walk + '分' + (at < t.s ? '（先に寄る。家を' + S.hhmm(out - (t.s - at)) + 'ごろ出る）' : ''), nameOf(v.y.spot), esc(v.y.plan.sub.label) + '。' + tip(v.y), pick(v.y, '地図'))]);
        });
        if (fromHome()) {
            const open = W ? Object.keys(W.MUSEUMS).filter(m => !W.shutOn(m, iso, dow, hol)) : [], sun = S.sunTimes(d, 35.69, 139.75);
            const mBtn = m => '<button type="button" data-museum="' + m + '" data-date="' + iso + '" class="inline-flex items-center min-h-[44px] text-sm text-sky-300 underline">🖼 歩く道と撮る時刻を見る</button>';
            const free = Math.max(home + 30, today ? now.min : 0);
            if (home <= 840) { // 昼すぎまでに帰るなら、午後にもう一度出られる
                const sky = (w => w ? S.skyOf ? S.skyOf(w) : w.rain >= 0.3 || w.pop >= 60 ? 'r' : w.cloud > 70 ? 'c' : 's' : 's')((h => h && S.weatherSpan(m => h[m / 60], 900, 1080))(weather[homeKey() + iso]));
                const ok = open.map(m => ({ m: m, w: W.byMuseum(m)[0] })).map(o => Object.assign(o, { s: W.bestStart(o.w, o.m, sun.set, sky, dow) })).filter(o => o.s - 90 - 80 >= free);
                const o = ok[Math.floor(S.msAt(d, 0) / 604800000) % (ok.length || 1)];
                if (o) { const go = Math.max(free, o.s - 120 - 80); rows.push([go, row(S.hhmm(Math.round(go / 5) * 5) + 'ごろ家を出る・北本へ' + S.hhmm(Math.min(1439, o.s + W.offsets(o.w, o.m).end + 10 + W.HOME[o.w.station])) + 'ごろ', W.MUSEUMS[o.m][0] + 'を見て、歩いて撮る', S.hhmm(o.s) + 'に館を出て「' + o.w.title + '」。' + W.PLACES[o.w.star][0] + 'に、いちばん良い時刻に着く', mBtn(o.m))]); }
                const again = candidates(d, { y: d.y, m: d.m, d: d.d, min: free }).filter(y => !used.has(y.spot.id) && fine(y) && y.plan.kind !== c.plan.kind && y.plan.win.e + y.spot.homeMinutes <= LAST_BUS).sort((a, b) => b.plan.score - a.plan.score)[0];
                if (again) { const at = Math.max(again.plan.win.s, free + again.travel), go = again.verified ? dayTimes(again, d).out : S.hhmm(at - again.travel) + 'ごろ'; rows.push([at - again.travel, row(go + ' 家を出る → ' + S.hhmm(at) + '〜' + S.hhmm(again.plan.win.e) + ' 撮る', nameOf(again.spot), esc(again.plan.sub.label) + '。' + tip(again), '<button type="button" data-swap="' + again.spot.id + '" data-date="' + iso + '" class="inline-flex items-center min-h-[44px] text-sm text-sky-300 underline">この場所をくわしく見る</button>')]); }
            } else if (W && c.spot.pref === '東京都' && t.e <= sun.set - 60) { // 都内で昼に撮り終わるなら、帰らずに美術館へ
                const o = open.map(m => ({ m: m, w: W.byMuseum(m)[0], km: calcDist(c.spot.lat, c.spot.lng, W.MUSEUMS[m][1], W.MUSEUMS[m][2]) })).filter(v => v.km <= 10).map(v => Object.assign(v, { s: W.bestStart(v.w, v.m, sun.set, 's', dow) })).filter(v => v.s - t.e - 45 >= 60).sort((a, b) => a.km - b.km)[0];
                if (o) rows.push([t.e, row(S.hhmm(t.e) + 'に撮り終えたら、帰らずに', W.MUSEUMS[o.m][0] + 'を見て、歩いて撮る', S.hhmm(o.s) + 'に館を出て「' + o.w.title + '」。北本へ' + S.hhmm(Math.min(1439, o.s + W.offsets(o.w, o.m).end + 10 + W.HOME[o.w.station])) + 'ごろ', mBtn(o.m))]);
            } else if (W && c.spot.pref === '東京都' && out >= 690) { // 夕方に都内へ行くなら、先に近くの美術館へ
                const o = open.map(m => ({ m: m, km: calcDist(c.spot.lat, c.spot.lng, W.MUSEUMS[m][1], W.MUSEUMS[m][2]) })).filter(v => v.km <= 3).sort((a, b) => a.km - b.km)[0];
                if (o) { const walk = Math.round(o.km * 1300 / 70), leave = Math.min(t.s - walk, W.closeAt(o.m, dow)), come = leave - 120; if (!today || come - 80 >= now.min) rows.push([come, row(S.hhmm(come) + 'ごろ着く（家を' + S.hhmm(come - 80) + 'ごろ出る）', W.MUSEUMS[o.m][0] + 'を先に見る', S.hhmm(leave) + 'に館を出て、撮る場所まで歩いて約' + walk + '分')]); }
            } else if (out < 720 && home > 840 && home < 1140) { // 夕方前に帰るなら、近所で夕方をもう一度
                const y = candidates(d, { y: d.y, m: d.m, d: d.d, min: free }).filter(v => !used.has(v.spot.id) && fine(v) && v.spot.distanceLinear <= 15 && v.plan.win.s >= 930 && v.plan.win.e - Math.max(v.plan.win.s, free + v.travel) >= 20 && v.plan.win.e + v.spot.homeMinutes <= LAST_BUS).sort((a, b) => b.plan.score - a.plan.score)[0];
                if (y) { const at = Math.max(y.plan.win.s, free + y.travel); rows.push([at - y.travel, row('帰って一休みしてから・' + S.hhmm(at - y.travel) + 'ごろ家を出る → ' + S.hhmm(at) + '〜' + S.hhmm(y.plan.win.e) + ' 撮る', nameOf(y.spot), esc(y.plan.sub.label) + '。' + tip(y), pick(y, '地図'))]); }
            } else if (out >= 720 && !today) { // 遠くの夕方だけの日は、午前に近所で
                const y = candidates(d, now).filter(v => !used.has(v.spot.id) && fine(v) && v.plan.win.s + 60 + v.spot.homeMinutes <= out - 30 && v.spot.distanceLinear <= 25).sort((a, b) => b.plan.score - a.plan.score)[0];
                if (y) { const e = Math.min(y.plan.win.e, out - 30 - y.spot.homeMinutes); rows.push([0, row('午前 ' + S.hhmm(y.plan.win.s) + '〜' + S.hhmm(e) + ' 撮る', nameOf(y.spot), esc(y.plan.sub.label) + '。' + tip(y) + '。' + S.hhmm(e + y.spot.homeMinutes) + 'ごろ帰宅して、次に出かける', pick(y, '地図'))]); }
            }
        }
        if (!rows.length) return '';
        rows.sort((a, b) => a[0] - b[0]);
        return '<section data-more-day="1" class="bg-slate-800 border border-slate-700 rounded-xl px-4 pt-3"><h3 class="text-base font-bold text-white">🗓 ' + (fromHome() && home <= 840 ? S.hhmm(home) + 'に帰ってからの続き' : 'この日、ほかにも撮るなら') + '</h3><p class="text-xs text-slate-400">時刻は見込み。時間が重なるものは、どれか1つ。美術館は行く前に公式サイトで開館を確認</p><ul class="divide-y divide-slate-700">' + rows.map(r => r[1]).join('') + '</ul></section>';
    }
    function otherBox(g) {
        if (!g || !g[0].length) return '';
        const k = 'o' + A.iso(g[1]);
        return '<details data-key="' + k + '" data-others="1"' + (openPlans.has(k) ? ' open' : '') + ' class="bg-slate-800/60 border border-slate-700 rounded-xl px-4"><summary class="cursor-pointer min-h-[48px] py-2 flex items-center text-sm text-slate-200"><span><strong class="text-emerald-300">▼ ほかの候補</strong> ' + g[0].map(c => esc(c.spot.name.replace(/（.*/, '').split('・')[0])).join('、') + '</span></summary><ul class="divide-y divide-slate-700/70">' + g[0].map(c => miniRow(c, g[1])).join('') + '</ul></details>';
    }
    // 行った後に1回だけ聞く。答えは次の提案の点数に使う
    function askBox(now) {
        if (!fromHome()) return '';
        for (let i = now.min >= 1080 ? 0 : 1; i <= 7; i++) { // 当日の分は18時から聞く
            const d = addDays(now, -i), k = A.iso(d), id = prefs.chosen[k] || (prefs.shown || {})[k], sp = id && spotsData.find(s => s.id === id);
            if (!sp || prefs.log[k]) continue;
            const b = (v, text) => '<button type="button" data-ask="' + v + '" data-date="' + k + '" class="min-h-[44px] rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-sm font-bold">' + text + '</button>';
            return '<div id="askBox" class="bg-sky-950 border border-sky-700 rounded-xl p-4 space-y-2"><p class="text-base text-white"><strong>' + label(d) + ' ' + esc(sp.name) + '、どうでした？</strong><span class="block text-sm text-slate-300">答えると、次の提案に反映します</span></p><div class="grid grid-cols-2 gap-2">' + b('good', '😊 良かった') + b('sky', '🌧 天気が外れた') + b('no', '🙅 合わなかった') + b('skip', '行かなかった') + '</div></div>';
        }
        return '';
    }
    function answer(day, v) {
        const id = prefs.chosen[day] || prefs.shown[day], add = (l, x) => { if (!prefs[l].includes(x)) prefs[l].push(x); };
        prefs.log[day] = v;
        if (v !== 'skip') bookFor = { day: day, spot: id };
        if (v === 'good') add('visited', id);
        if (v === 'no') { add('visited', id); add('no', id); }
        if (v === 'sky') add('want', id); // 天気のいい日にもう一度
        if (v === 'sky' || v === 'skip') delete prefs.shown[day]; // 撮れていないので、また出してよい
        [prefs.log, prefs.kinds, prefs.chosen].forEach(o => Object.keys(o).sort().slice(0, -60).forEach(k => delete o[k]));
        save();
    }
    function learned() {
        const good = {};
        Object.keys(prefs.log).forEach(k => { if (prefs.log[k] === 'good') good[prefs.kinds[k]] = (good[prefs.kinds[k]] || 0) + 1; });
        const t = Object.keys(good).map(k => ((TASTES.find(x => x[0] === k) || [])[1] || k) + ' ' + good[k] + '回');
        return (t.length ? '<p class="text-sm text-slate-200">良かった: ' + t.join('、') + '。この種類を少し優先しています。</p>' : '') + (prefs.no.length ? '<button type="button" data-clearno="1" class="min-h-[44px] text-sm text-sky-300 underline">合わなかった場所 ' + prefs.no.length + '件をまた候補に入れる</button>' : '');
    }
    // iPhoneのSafariは、7日間使わないサイトの保存内容を消す。ホーム画面から開けば消えない
    function homeHint() {
        if (navigator.standalone !== false || !/iPhone|iPad/.test(navigator.userAgent) || prefs.hint) return '';
        return '<div id="homeHint" class="bg-slate-800/60 border border-slate-700 rounded-xl px-4 py-3 text-sm text-slate-200"><strong class="block text-white">📱 ホーム画面に追加すると、決めた場所や感想が残ります</strong>Safariは、しばらく開かないサイトの保存内容を消すことがあります。共有ボタン →「ホーム画面に追加」で、そのアイコンから開いてください。<button type="button" data-hint="1" class="block min-h-[44px] text-sky-300 underline">閉じる</button></div>';
    }
    function renderWeekend() {
        const box = document.getElementById('weekendPanel');
        if (!box) return;
        const now = nowJst(), gps = !fromHome(), pick = prefs.chosen;
        const days = planDays(now), lists = days.map(d => candidates(d, now));
        const picks = S.pickDays(lists).map((c, i) => c && [c, days[i]]).filter(Boolean);
        if (!gps) rememberPicks(picks.filter(x => A.iso(x[1]) !== A.iso(now) || !(prefs.shown || {})[A.iso(now)]));
        // 自分で決めた場所があればそれを出す。今日の分は出発後も消さない
        const fit = days.map((d, i) => {
            const id = !gps && pick[A.iso(d)], sp = id && spotsData.find(s => s.id === id), c = sp && (lists[i].find(y => y.spot.id === id) || candidate(sp, d, now, true)), x = picks.find(y => y[1] === d);
            return c ? [c, d, true] : x;
        }).filter(Boolean);
        if (!gps) { fit.forEach(x => { prefs.kinds[A.iso(x[1])] = x[0].plan.kind; }); save(); }
        // 点数がいちばん高い日を本命にする。どの日も雨や強風なら付けない
        const top = fit.filter(x => (S.weatherLevel(x[0].plan.kind, x[0].plan.weather, x[0].plan.indoor) || {}).level === 'good').sort((a, b) => b[0].plan.score - a[0].plan.score)[0];
        if (top && fit.length > 1) top[3] = true;
        const used = new Set(fit.map(x => x[0].spot.id));
        const others = days.map((d, i) => {
            const three = S.diversify(lists[i].filter(c => !used.has(c.spot.id)).slice(0, 15), 3);
            // 都内の散歩を1つは入れる
            const walk = lists[i].find(c => (G.SHOTS[c.spot.id] || {}).walk && !used.has(c.spot.id));
            if (walk && !fit.some(x => x[1] === d && (G.SHOTS[x[0].spot.id] || {}).walk) && !three.some(c => (G.SHOTS[c.spot.id] || {}).walk)) three.splice(2, 1, walk);
            // 今日の朝に勧めた場所は、出発時刻を過ぎても選べるように残す
            const am = !gps && A.iso(d) === A.iso(now) && (prefs.shown || {})[A.iso(d)], sp = am && !used.has(am) && !three.some(c => c.spot.id === am) && spotsData.find(s => s.id === am), c = sp && candidate(sp, d, now, true);
            if (c) three.unshift(c);
            three.forEach(x => used.add(x.spot.id)); // 前の日に出した場所は重ねない
            return [three, d];
        });
        const waits = gps ? [] : spotsData.filter(sp => acc(sp).wait && A.closedOn(sp.id, days[0]) && !(acc(sp).waitUntil < A.iso(days[0])));
        // 最初に出すのは、今日が休みなら今日、そうでなければ本命の日
        dayTab = fit.some(x => A.iso(x[1]) === dayPick) ? dayPick : fit.length ? A.iso((fit.find(x => A.iso(x[1]) === A.iso(now)) || top || fit[0])[1]) : null;
        box.innerHTML = '<div class="flex items-center justify-between gap-2"><h2 class="text-xl font-bold text-white">' + (gps ? 'いまここから' : days.some(A.holiday) ? '次の休みはここ' : '次の土日はここ') + '</h2><button type="button" data-origin="1" class="shrink-0 min-h-[44px] px-3 rounded-lg border border-slate-600 text-sm text-slate-200">' + (fromHome() ? '現在地発にする' : '団地発に戻す') + '</button></div>' + askBox(now) +
            (fit.length > 1 ? '<div id="glance" role="tablist" class="grid gap-2" style="grid-template-columns:repeat(' + Math.min(fit.length, 3) + ',minmax(0,1fr))">' + fit.slice().sort((a, b) => S.msAt(a[1], 0) - S.msAt(b[1], 0)).map(glance).join('') + '</div>' : '') + weekendWeather(fit, now) +
            (gps && picks.length && A.iso(picks[0][1]) !== A.iso(now) ? '<p class="text-sm text-amber-200">今日はもう、着いてから30分以上撮れる場所がありません。明日の候補です。</p>' : '') +
            (fit.length ? fit.map(x => '<div data-day="' + A.iso(x[1]) + '" class="min-w-0 max-w-2xl space-y-2' + (A.iso(x[1]) === dayTab ? '' : ' hidden') + '">' + planCard(x[0], x[1], x[2], x[3]) + dayMore(x, lists[days.indexOf(x[1])] || [], now) + otherBox(others.find(g => g[1] === x[1])) + '</div>').join('') : '<p class="text-slate-300 text-sm">この条件で行ける候補がありません。' + (gps ? '登録は関東の場所だけです。関東の外にいる時は「団地発に戻す」を押してください。' : '移動時間を長くするか、好みを減らしてください。') + '</p>') +
            '<button type="button" data-museum="1" class="w-full min-h-[52px] px-4 py-2 rounded-xl border border-slate-700 text-left"><strong class="block text-white">🖼 美術館の帰りに撮る</strong><span class="text-sm text-slate-300">都内の21館から、高崎線の駅まで歩く道</span></button><div id="wxBar" class="flex items-center gap-3 px-1">' + wxBarHtml() + '</div>' + homeHint() +
            '<details data-key="more" id="moreBox"' + (openPlans.has('more') ? ' open' : '') + ' class="border border-slate-700 rounded-xl"><summary class="cursor-pointer min-h-[52px] px-4 py-2 flex items-center"><span><strong class="block text-white">▼ もっと見る</strong><span class="text-sm text-slate-300">作品帳・曇りの日の撮り方・年に数日の光・好み</span></span></summary><div class="p-3 space-y-3">' +
            bookBox(now) + cloudBox(days.map((d, i) => [lists[i], d]).filter(g => g[0].length)) + rareBox(now) + chips() +
            (waits.length ? '<details class="text-sm text-slate-300 px-1"><summary class="cursor-pointer min-h-[44px] flex items-center">▼ 今回見送った場所と理由（' + waits.length + '件）</summary><ul class="space-y-1 pb-2">' + waits.map(sp => '<li><strong class="text-white">' + esc(sp.name) + '</strong>: ' + esc(acc(sp).wait) + '</li>').join('') + '</ul></details>' : '') + '</div></details>';
    }
    function listDate() { return planDays(nowJst()).sort((a, b) => S.msAt(a, 0) - S.msAt(b, 0))[0]; }
    function listBest(sp, d, month) {
        if (month) {
            const sub = S.hasMonth(subjectsOf(sp), month)[0];
            return sub && { sub: sub, st: { state: 'peak', win: sub.windows.find(w => S.hasMonth([{ windows: [w] }], month).length), precise: false } };
        }
        return S.spotSeason(subjectsOf(sp), d).best;
    }
    function detailHtml(sp, d, month) {
        const all = S.spotSeason(subjectsOf(sp), d).all, a = acc(sp, d), sun = S.sunTimes(d, sp.lat, sp.lng);
        return '<div class="border-t border-slate-700 p-4 space-y-3 text-sm">' +
            '<ul class="space-y-1.5">' + all.map(x => '<li class="flex flex-wrap items-center gap-2">' + stateBadge(x) + '<span class="text-white">' + esc(x.sub.label) + '</span><span class="text-xs text-slate-400">' +
                (x.sub.windows.length ? x.sub.windows.map(S.windowText).join('、') : '通年') + '</span></li>').join('') + '</ul>' +
            (b => b ? '<div data-best="1" class="bg-slate-900/70 rounded-lg p-3 space-y-1"><strong class="block text-base text-amber-300">📅 ' + (anytime(b.p) ? '季節を選ばない。次に行ける土日: ' : 'いちばん良い土日: ') + b.d.y + '年' + label(b.d) + '</strong><p class="text-white">⏰ ' + moment(b.p) + '</p><p class="text-slate-200">' + esc(b.p.sub.label) + '</p><p class="text-slate-200">🌤 ' + G.idealSky(sp.id, b.p.kind, b.p.sub.label, b.p.indoor) + '</p><p class="text-sky-200">🎒 ' + gearOf(sp, b.p, b.d).main + '（' + gearOf(sp, b.p, b.d).mm + '）</p></div>' : '')(fromHome() ? bestDay(sp, nowJst()) : null) +
            '<p class="text-slate-300">構図の軸: ' + esc(sp.structure) + '</p>' +
            '<p class="text-slate-300">' + label(d) + 'の光: 日の出 ' + S.hhmm(sun.rise) + '（' + S.dirName(sun.riseAz) + '）／日の入り ' + S.hhmm(sun.set) + '（' + S.dirName(sun.setAz) + '）／夕方の斜光 ' + S.hhmm(sun.goldenPmStart) + 'から</p>' +
            (A.tooFar(sp.id) ? '<p data-far="1" class="text-amber-200">🚫 自動では勧めません: ' + esc(A.tooFar(sp.id)) + '。</p>' : '') +
            (A.FAR[sp.id] && fromHome() ? '<p class="text-slate-200">🚃 ' + esc(A.FAR[sp.id][2]) + 'で降り、' + esc(A.FAR[sp.id][3]) + '約' + A.FAR[sp.id][4] + '分（この分は目安）</p>' : '') +
            '<p class="text-slate-300">移動（' + (sp.travelKnown ? '電車は調べた土曜の時刻から' : '距離からの概算') + '）: 電車 約' + sp.trainMinutes + '分／車 一般道 約' + sp.carAcc.minutesLocal + '分' + (sp.carAcc.hasExpress ? '、高速 約' + sp.carAcc.minutesExpress + '分・約' + sp.carAcc.tollExpress.toLocaleString() + '円' : '') + '</p>' +
            parkingRow(a) + (a.caution ? '<p class="text-amber-200">⚠️ ' + esc(a.caution) + '</p>' : '') +
            '<p class="text-xs text-slate-400">' + esc(sp.address) + '</p>' +
            mapBox(sp, { sub: all[0] ? all[0].sub : { label: '' }, indoor: false }) +
            '<div class="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">' + link(a.walkOnly ? mapUrl(sp, 'walking') : transitUrl(sp, d, sun.goldenPmStart), a.walkOnly ? '歩きの道順' : '電車を調べる', 'bg-emerald-600 hover:bg-emerald-500 text-white') + link(mapUrl(sp, 'driving'), '車のルート') + link(sp.officialUrl, '公式・開花情報') + link(sp.ganrefUrl, 'GANREF作例') + markButtons(sp) + '</div>' + sources(a) + '</div>';
    }
    function renderList() {
        const box = document.getElementById('spotList');
        if (!box) return;
        const val = id => (document.getElementById(id) || {}).value || '';
        const q = val('searchInput').trim().toLowerCase(), pref = val('prefFilter'), month = +val('monthFilter'), sort = val('sortBy'), d = listDate();
        const rows = spotsData.map(sp => { refreshDistance(sp); return { sp: sp, best: listBest(sp, d, month) }; })
            .filter(r => r.best && (!pref || r.sp.pref === pref) && (!q || (r.sp.name + r.sp.pref + r.sp.mainSubject + r.sp.structure).toLowerCase().includes(q)));
        rows.forEach(r => { r.wait = !month && A.closedOn(r.sp.id, d); r.rank = r.wait ? 5.5 : S.STATE_RANK[r.best.st.state]; });
        rows.sort((a, b) => (sort === 'distance' ? 0 : a.rank - b.rank) || a.sp.distanceLinear - b.sp.distanceLinear);
        document.getElementById('spotCount').textContent = rows.length;
        document.getElementById('spotTotal').textContent = spotsData.length;
        document.getElementById('listDate').textContent = month ? month + '月に撮れるもの' : label(d) + '時点の状態';
        box.innerHTML = rows.length ? rows.slice(0, limit).map(r => {
            const sp = r.sp, open = openCards.has(sp.id);
            return '<article class="bg-slate-800 border border-slate-700 rounded-xl overflow-hidden"><button type="button" data-open="' + sp.id + '" aria-expanded="' + open + '" class="w-full text-left p-3 sm:p-4 flex items-center gap-3 hover:bg-slate-700/40">' +
                '<span class="flex-1 min-w-0"><span class="flex flex-wrap items-center gap-2">' + (r.wait ? badge('wait') : stateBadge(r.best, !month && acc(sp).seasonOk)) + '<strong class="text-base text-white">' + (prefs.want.includes(sp.id) ? '★ ' : '') + esc(sp.name) + '</strong></span>' +
                '<span class="block text-sm text-slate-300 mt-1">' + esc(r.wait && acc(sp).wait ? acc(sp).wait : r.best.sub.label + (r.best.st.win ? '（' + S.windowText(r.best.st.win) + '）' : '')) + '</span>' +
                '<span class="block text-xs text-slate-400 mt-1">' + sp.pref + '・直線 ' + sp.distanceLinear.toFixed(1) + 'km' + (prefs.visited.includes(sp.id) ? '・✓ 行った' : '') + '</span></span>' +
                '<span class="text-slate-400 shrink-0" aria-hidden="true">' + (open ? '▲' : '▼') + '</span></button>' + (open ? detailHtml(sp, d, month) : '') + '</article>';
        }).join('') + (rows.length > limit ? '<button type="button" data-more="1" class="w-full min-h-[48px] rounded-xl border border-slate-600 text-white font-bold hover:bg-slate-800">さらに表示（残り' + (rows.length - limit) + '件）</button>' : '')
            : '<p class="bg-slate-800 rounded-xl p-8 text-center text-slate-300 border border-slate-700">条件に合うスポットがありません。</p>';
    }
    function fillPrefOptions() {
        const sel = document.getElementById('prefFilter');
        sel.innerHTML = '<option value="">全都県（' + spotsData.length + '）</option>' + P.map(p => '<option value="' + p + '">' + p + '（' + spotsData.filter(s => s.pref === p).length + '）</option>').join('');
    }
    function toggle(list, v) { const i = list.indexOf(v); if (i < 0) list.push(v); else list.splice(i, 1); }
    const jump = day => { showDay(day); const el = document.querySelector('[data-plan="' + day + '"]'); if (el) el.scrollIntoView({ block: 'start' }); };
    let wxTimer = 0;
    function refreshWeather(force) { clearTimeout(wxTimer); wxTimer = setTimeout(() => { const n = nowJst(); loadWeather(planDays(n), n, force === true); }, 300); }
    // 開いたままにしていて日付が変わった時も、画面に戻ったらその日の1回目を取りに行く
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshWeather(); });

    document.getElementById('tabContentSpot').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const v = b.dataset;
        if (v.open) { if (!openCards.delete(v.open)) openCards.add(v.open); renderList(); }
        else if (v.more) { limit += PAGE; renderList(); }
        else if (v.origin) toggleOrigin();
        else if (v.museum) { if (v.date) window.openMuseum(v.museum, v.date); switchTab('route'); window.scrollTo(0, 0); }
        else if (v.wxnow) { wxTries = 0; b.disabled = true; b.textContent = '更新中…'; refreshWeather(true); }
        else if (v.swap || v.unswap) {
            const day = v.date || v.unswap;
            if (v.swap) prefs.chosen[day] = v.swap; else delete prefs.chosen[day];
            openPlans.delete('o' + day);
            save(); renderWeekend(); refreshWeather(); jump(day);
        }
        else if (v.jump) showDay(v.jump);
        else if (v.ask) { answer(v.date, v.ask); if (bookFor) openPlans.add('more'); renderWeekend(); renderList(); if (bookFor) document.getElementById('bookBox').scrollIntoView({ block: 'center' }); }
        else if (v.shot) showShot(+v.shot);
        else if (v.clearno) { prefs.no = []; save(); renderWeekend(); }
        else if (v.hint) { prefs.hint = 1; save(); renderWeekend(); }
        else if (v.mark) { toggle(prefs[v.mark], v.id); save(); renderWeekend(); renderList(); }
        else if (v.taste || v.budget) {
            if (v.taste) toggle(prefs.tastes, v.taste); else prefs.budget = +v.budget;
            prefs.open = true; save(); renderWeekend(); refreshWeather();
        }
    });
    document.getElementById('weekendPanel').addEventListener('change', e => { if (e.target.id === 'bookFile' && e.target.files[0]) addShot(e.target.files[0]); });
    if (B) B.load().then(l => { if (l.length) renderWeekend(); }).catch(() => {});
    // 天気の更新などで描き直しても、開いた詳細は開いたままにする
    document.getElementById('weekendPanel').addEventListener('toggle', e => {
        const k = e.target.dataset.key;
        if (k) { if (e.target.open) openPlans.add(k); else openPlans.delete(k); }
        if (e.target.id === 'cloudBox') cloudFlip = e.target.open !== (e.target.dataset.on === 'true');
        if (e.target.id === 'prefBox') { prefs.open = e.target.open; save(); }
    }, true);
    ['searchInput', 'prefFilter', 'monthFilter', 'sortBy'].forEach(id => {
        const el = document.getElementById(id);
        el.addEventListener(id === 'searchInput' ? 'input' : 'change', () => { limit = PAGE; renderList(); });
    });
    // 起点の切り替え（現在地/北本団地）時に index.html から呼ばれる
    window.photoNearby = nearbyShops;
    window.renderSpots = function () { renderWeekend(); renderList(); refreshWeather(); };
    fillPrefOptions();
    window.renderSpots();
    // 埼玉などの蕎麦店データ（失敗しても提案は表示したまま）
    fetch('data/saitama_soba.json').then(r => r.ok ? r.json() : null).then(j => {
        if (!j) return;
        saitamaSoba = (j.shops || []).filter(s => s.h).map(s => ({ name: s.n, lat: s.lat, lng: s.lng, addr: s.a || '', hours: s.h, closed: s.x || '' }));
        renderWeekend();
    }).catch(() => {});
})();
