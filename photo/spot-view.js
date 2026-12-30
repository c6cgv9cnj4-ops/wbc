// 「次の土日はここ」の提案と、撮影スポット一覧の表示。
// 計算は spot-logic.js、交通・休業の確認済みデータは access-data.js、スポット本体は index.html の spotsData を使う。
(function () {
    'use strict';
    const S = window.SpotLogic, A = window.AccessData;
    const PREF_KEY = 'photoPrefs', PAGE = 20, WD = '日月火水木金土';
    const TASTES = [['sunset', '🗻 富士山・夕景'], ['night', '✨ 夜景・イルミ'], ['plant', '🌸 花・紅葉'], ['arch', '🏛 建築・街並み'], ['sunrise', '🌅 朝日'], ['bird', '🦆 野鳥'], ['star', '⭐ 星空'], ['rail', '🚃 鉄道・飛行機'], ['nature', '🏞 自然・水辺']];
    const STATE = {
        peak: ['見頃', 'bg-pink-950 text-pink-300 border-pink-700'], early: ['始まり', 'bg-lime-950 text-lime-300 border-lime-700'],
        soon: ['もうすぐ', 'bg-lime-950 text-lime-300 border-lime-700'], event: ['行事', 'bg-violet-950 text-violet-300 border-violet-700'],
        late: ['終わりごろ', 'bg-amber-950 text-amber-300 border-amber-700'], any: ['通年', 'bg-slate-700 text-slate-300 border-slate-600'],
        off: ['時期外れ', 'bg-slate-800 text-slate-400 border-slate-600'], wait: ['いまは待ち', 'bg-slate-800 text-amber-300 border-amber-700']
    };
    const esc = escapeHtml;
    const prefs = Object.assign({ tastes: [], budget: 240, want: [], visited: [] }, load());
    prefs.open = false; // 絞り込みは毎回たたんで始める
    let limit = PAGE, weather = {}, weatherState = '', openCards = new Set(), saitamaSoba = [];
    const swapped = {}, openPlans = new Set(); // その日だけ選び直した場所 / 開いている詳細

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
    function weekend(now) {
        const w = A.weekday(now);
        if (w === 0) return [addDays(now, 6), now.min < 600 ? now : addDays(now, 7)];
        return [now.min >= 600 && w === 6 ? addDays(now, 7) : addDays(now, 6 - w), addDays(now, 7 - w)];
    }
    // 団地発は次の土日、現在地発は「いま外にいる」前提で今日と明日
    const planDays = now => window.currentOrigin.isGPS ? [now, addDays(now, 1)] : weekend(now);
    const FIRST_BUS = A.toMin(A.BUS.toStation.slice(0, 5)), FIRST_TRAIN = 300; // 始発電車は5時台とみなす
    const LAST_BUS = A.toMin(A.BUS.fromStation.slice(-5)); // 北本駅西口から団地へ戻る最終（土日）
    const label = d => (A.iso(d) === A.iso(nowJst()) ? '今日 ' : '') + d.m + '/' + d.d + '（' + WD[A.weekday(d)] + '）';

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
    function transitUrl(sp, d, min) {
        if (!fromHome()) return mapUrl(sp, 'transit');
        return 'https://transit.yahoo.co.jp/search/result?from=' + encodeURIComponent('北本') + '&to=' + encodeURIComponent(acc(sp).station || sp.name.replace(/（.*/, '').split('・')[0]) +
            '&y=' + d.y + '&m=' + String(d.m).padStart(2, '0') + '&d=' + String(d.d).padStart(2, '0') +
            '&hh=' + String(Math.floor(min / 60)).padStart(2, '0') + '&m1=' + Math.floor(min % 60 / 10) + '&m2=' + Math.floor(min % 10) + '&type=4&ticket=ic';
    }
    const mapUrl = (sp, mode) => 'https://www.google.com/maps/dir/?api=1&origin=' + originLat() + ',' + originLng() + '&destination=' + sp.lat + ',' + sp.lng + '&travelmode=' + mode;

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
    function candidates(d, now) {
        const today = A.iso(d) === A.iso(now);
        return spotsData.map(sp => {
            refreshDistance(sp);
            if (A.closedOn(sp.id, d)) return null;
            const a = acc(sp, d), timed = fromHome() && A.timesValid(a, d) && !(today && A.toMin(a.go[0][0]) < now.min);
            const first = sp.distanceLinear < 4 ? 0 : fromHome() ? FIRST_BUS : FIRST_TRAIN; // 4km未満は歩いて行ける
            const w = weather[sp.id + A.iso(d)];
            const make = ok => S.planSpot({ lat: sp.lat, lng: sp.lng, subjects: subjectsOf(sp).filter(x => !ok || !a.kinds || a.kinds.includes(x.kind)) }, {
                date: d, tastes: prefs.tastes, budget: prefs.budget, travel: ok ? a.travel : sp.trainMinutes, open: a.open, verified: ok,
                nowMin: today ? now.min : null, earliest: ok ? null : Math.max(first, today ? now.min : 0), want: prefs.want.includes(sp.id), repeat: shownBefore(sp.id, d), visited: prefs.visited.includes(sp.id),
                weatherAt: w ? min => w[Math.min(23, Math.round(min / 60))] : null
            });
            // 行程が合う被写体と、それ以外（移動は概算）を比べて良いほうを採る
            const best = [timed && make(true), make(false)].map((p, i) => p && { spot: sp, plan: p, travel: i ? sp.trainMinutes : a.travel, verified: !i }).filter(Boolean)
                .filter(c => c.verified || !timed || !a.kinds || !a.kinds.includes(c.plan.kind));
            return best.sort((x, y) => y.plan.score - x.plan.score)[0];
        }).filter(Boolean).sort((x, y) => y.plan.score - x.plan.score);
    }

    // ---- 天気（Open-Meteo。候補の場所と時刻ごとの予報） ----
    async function loadWeather(days, now) {
        const near = days.filter(d => (S.msAt(d, 720) - Date.now()) / 86400000 < 14);
        if (!near.length) { weatherState = '予報が出る前の日付です'; return; }
        try {
            const spots = new Map();
            near.forEach(d => candidates(d, now).filter((c, i) => i < 10 || c.spot.id === swapped[A.iso(d)]).forEach(c => spots.set(c.spot.id, c.spot)));
            const list = [...spots.values()];
            if (!list.length) return;
            const ds = near.map(A.iso).sort();
            const res = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + list.map(s => s.lat).join(',') + '&longitude=' + list.map(s => s.lng).join(',') +
                '&hourly=cloud_cover,precipitation_probability,precipitation,temperature_2m,wind_speed_10m&wind_speed_unit=ms&timezone=Asia%2FTokyo&start_date=' + ds[0] + '&end_date=' + ds[ds.length - 1]);
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const json = await res.json();
            (Array.isArray(json) ? json : [json]).forEach((r, i) => {
                const h = r.hourly;
                near.forEach(d => {
                    const at = h.time.indexOf(A.iso(d) + 'T00:00');
                    if (at < 0) return;
                    weather[list[i].id + A.iso(d)] = Array.from({ length: 24 }, (_, k) => ({
                        cloud: h.cloud_cover[at + k], pop: h.precipitation_probability[at + k] || 0, rain: h.precipitation[at + k] || 0,
                        temp: h.temperature_2m[at + k], wind: h.wind_speed_10m[at + k]
                    }));
                });
            });
            weatherState = 'ok';
        } catch (e) {
            weatherState = '天気を取得できませんでした';
        }
        renderWeekend();
    }
    function weatherLine(w) {
        if (!w) return '☁️ ' + (weatherState && weatherState !== 'ok' ? weatherState : '天気を確認中…');
        const icon = w.rain >= 0.3 || w.pop >= 60 ? '☔' : w.cloud <= 30 ? '☀️' : w.cloud <= 70 ? '🌤' : '☁️';
        return icon + ' 雲量' + Math.round(w.cloud) + '%・降水' + Math.round(w.pop) + '%・' + Math.round(w.temp) + '℃・風' + Math.round(w.wind) + 'm/s';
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
            parts.push('富士山は' + S.dirName(f.az) + ' ' + Math.round(f.az) + '°' + (n < 1 ? '、ほぼ真上に日が沈む' : '、日はその' + (f.diff > 0 ? '右' : '左') + '約' + Math.round(n) + '°に沈む'));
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
        const shut = s => { const c = s.closed || ''; return /不定|要確認/.test(c) ? false : new RegExp(wd + '曜|(^|[・、,／/ ])' + wd + '([・、,／/ ]|$)' + (wd === '日' ? '|日祝' : wd === '土' ? '|土日' : '')).test(c); };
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
        const bus = fromHome() ? A.busBefore(p.win.s - c.travel + 14, d) : null, now = nowJst(), leave = p.win.s - c.travel;
        // 現在地発でも、帰りは北本団地までの見込みで出す
        const end = p.win.e + c.spot.homeMinutes;
        return { out: bus ? bus.t : A.iso(d) === A.iso(now) && leave <= now.min + 5 ? 'すぐ' : S.hhmm(Math.max(0, leave)) + 'ごろ', late: end > LAST_BUS + 12, s: p.win.s, e: p.win.e, home: (end >= 1440 ? '翌' + S.hhmm(end - 1440) : S.hhmm(end)) + 'ごろ' };
    }
    function planCard(c, d, isSwapped) {
        const sp = c.spot, p = c.plan, a = acc(sp, d), key = sp.id + A.iso(d);
        p.date = d;
        const t = dayTimes(c, d), cell = (name, v, cls) => '<div class="' + (cls || '') + '"><div class="text-xs text-slate-400">' + name + '</div><div class="font-extrabold tabular-nums whitespace-nowrap ' + (cls ? 'text-amber-300' : 'text-white') + '">' + v + '</div></div>';
        return '<article data-plan="' + A.iso(d) + '" class="scroll-mt-28 bg-slate-800 border border-emerald-700/70 rounded-xl p-4 space-y-3">' +
            '<div class="flex flex-wrap items-center gap-2"><span class="text-lg font-extrabold text-emerald-300">' + label(d) + '</span>' + stateBadge(p, a.seasonOk) +
                (isSwapped ? '<button type="button" data-unswap="' + A.iso(d) + '" class="ml-auto min-h-[44px] px-2 text-sm text-sky-300 underline">おすすめに戻す</button>' : '') + '</div>' +
            '<div><h3 class="text-xl font-bold text-white leading-snug">' + esc(sp.name) + '</h3>' +
                '<p class="text-sm text-slate-200 mt-1">' + esc(c.verified && a.pitch ? a.pitch : p.sub.label) + '</p></div>' +
            '<div class="bg-slate-900/70 rounded-lg p-3 flex justify-between gap-2 text-base">' + cell((fromHome() ? '家を出る' : '出発') + (c.verified ? '' : '（概算）'), t.out) + cell('撮る', S.hhmm(t.s) + '〜' + S.hhmm(t.e), 'text-center') + cell('帰宅', t.home) + '</div>' +
            '<p class="text-sm text-slate-200">' + weatherLine(p.weather) + '</p>' +
            '<p class="text-sm text-slate-200">' + (c.verified ? (a.walkOnly ? '🚶 ' : '🚃 ') + esc(a.best) + '。' + esc(a.fare) : '🚃 片道 約' + c.travel + '分（' + (sp.travelKnown ? '別の土日に調べた時刻からの見込み' : '距離からの概算') + '。行く前に「電車を調べる」で確認）') + '</p>' +
            (t.late ? '<p class="text-sm text-amber-200">⚠️ 団地行きの最終バス（土日は北本駅西口 ' + S.hhmm(LAST_BUS) + '）に間に合わない見込み。駅からの帰り方を決めてから。</p>' : '') +
            '<div class="grid grid-cols-2 gap-2">' + link(a.walkOnly ? mapUrl(sp, 'walking') : transitUrl(sp, d, p.win.s), a.walkOnly ? '歩きの道順' : '電車を調べる', 'bg-emerald-600 hover:bg-emerald-500 text-white') + link(mapUrl(sp, 'driving'), '車のルート') + '</div>' +
            '<details data-key="' + key + '"' + (openPlans.has(key) ? ' open' : '') + ' class="border-t border-slate-700 pt-1"><summary class="cursor-pointer min-h-[44px] flex items-center text-sm font-bold text-emerald-300">▼ 乗る時刻・駐車場・注意・近くの店</summary><div class="space-y-3 pt-1">' +
            (c.verified ? '<div class="grid sm:grid-cols-2 gap-3">' + legs('行き', a.go) + legs('帰り', a.back) + '</div>' + stepsLine(a)
                : genericAccess(c, d) + (a.best ? '<p class="text-sm text-slate-200">' + esc(a.best) + (a.fare ? '。' + esc(a.fare) : '') + '</p>' : '')) +
            parkingRow(a) +
            (a.caution ? '<p class="text-sm text-amber-200">⚠️ ' + esc(a.caution) + '</p>' : '<p class="text-sm text-slate-300">営業日と開園時間は公式サイトで確認してください。</p>') +
            '<div class="text-sm text-slate-300 space-y-1"><p>🕒 ' + p.win.why + '。' + lightLine(sp, p) + '</p><p>📷 ' + S.LENS[p.kind] + '（35mm判換算）</p><p>時期: ' + esc(p.sub.label) + '（' + period(p) + '）</p></div>' +
            nearbyShops(sp, d) +
            '<div class="grid grid-cols-3 gap-2">' + link(sp.officialUrl, '公式サイト') + markButtons(sp) + '</div>' + sources(a) + '</div></details></article>';
    }
    // 押すとその日の提案が入れ替わる
    function miniRow(c, d) {
        const p = c.plan, t = dayTimes(c, d);
        return '<li><button type="button" data-swap="' + c.spot.id + '" data-date="' + A.iso(d) + '" class="w-full text-left min-h-[56px] py-2.5 flex items-center gap-3 text-sm"><span class="flex-1 min-w-0"><strong class="block text-white text-base">' + esc(c.spot.name) + '</strong><span class="block text-slate-300">' + esc(p.sub.label) + '</span>' +
            '<span class="block text-slate-300 tabular-nums">' + t.out + (t.out === 'すぐ' ? '出発' : '発') + ' → <span class="text-amber-300">' + S.hhmm(t.s) + '〜' + S.hhmm(t.e) + '</span> → ' + t.home + '帰宅' + (c.verified ? '' : '（概算）') + (t.late ? '・最終バス後' : '') + '</span></span><span class="shrink-0 text-emerald-300 font-bold">これにする</span></button></li>';
    }
    function chips() {
        const chip = (on, attr, text) => '<button type="button" ' + attr + ' aria-pressed="' + on + '" class="min-h-[40px] px-3 rounded-full text-sm border whitespace-nowrap ' + (on ? 'bg-emerald-600 border-emerald-500 text-white font-bold' : 'border-slate-600 text-slate-200 hover:bg-slate-700') + '">' + text + '</button>';
        return '<details class="bg-slate-800/60 border border-slate-700 rounded-xl"' + (prefs.open ? ' open' : '') + ' id="prefBox"><summary class="cursor-pointer px-4 py-3 text-sm font-bold text-white">好みと移動時間で絞る<span class="font-normal text-slate-400 ml-2">' +
            (prefs.tastes.length ? TASTES.filter(t => prefs.tastes.includes(t[0])).map(t => t[1]).join('、') : '好み: すべて') + '／片道' + prefs.budget / 60 + '時間まで</span></summary>' +
            '<div class="px-4 pb-4 space-y-3"><div class="flex flex-wrap gap-2">' + TASTES.map(t => chip(prefs.tastes.includes(t[0]), 'data-taste="' + t[0] + '"', t[1])).join('') + '</div>' +
            '<div class="flex flex-wrap gap-2">' + [60, 120, 180, 240].map(b => chip(prefs.budget === b, 'data-budget="' + b + '"', '片道' + b / 60 + '時間まで')).join('') + '</div></div></details>';
    }
    function renderWeekend() {
        const box = document.getElementById('weekendPanel');
        if (!box) return;
        const now = nowJst(), days = planDays(now), gps = !fromHome();
        const c0 = candidates(days[0], now), c1 = candidates(days[1], now), pair = S.pickPair(c0, c1);
        const picks = pair ? [[pair.sat, days[0]], [pair.sun, days[1]]] : [[c0[0], days[0]], [c1[0], days[1]]].filter(x => x[0]);
        picks.sort((a, b) => S.msAt(a[1], 0) - S.msAt(b[1], 0));
        if (fromHome()) rememberPicks(picks);
        const fit = picks.map((x, i) => {
            const id = swapped[A.iso(x[1])], c = id && (A.iso(x[1]) === A.iso(days[0]) ? c0 : c1).find(y => y.spot.id === id);
            return c ? [c, x[1], true] : x;
        });
        const used = new Set(fit.map(x => x[0].spot.id));
        const others = [[c0, days[0]], [c1, days[1]]].sort((a, b) => S.msAt(a[1], 0) - S.msAt(b[1], 0))
            .map(g => {
                const three = S.diversify(g[0].filter(c => !used.has(c.spot.id)).slice(0, 15), 3);
                three.forEach(c => used.add(c.spot.id)); // 土曜に出した場所は日曜に重ねない
                return [three, g[1]];
            }).filter(g => g[0].length);
        const waits = gps ? [] : spotsData.filter(sp => acc(sp).wait && A.closedOn(sp.id, days[0]) && !(acc(sp).waitUntil < A.iso(days[0])));
        box.innerHTML = '<div class="flex flex-wrap items-baseline justify-between gap-2"><h2 class="text-xl font-bold text-white">' + (gps ? 'いまここから行ける場所' : '次の土日はここ') + '</h2><button type="button" data-origin="1" class="min-h-[44px] px-3 rounded-lg border border-slate-600 text-sm text-slate-200">' + (fromHome() ? '北本団地発 ▸ 現在地発にする' : '現在地発 ▸ 団地発に戻す') + '</button></div>' +
            (gps && picks.length && A.iso(picks[0][1]) !== A.iso(now) ? '<p class="text-sm text-amber-200">今日はもう、着いてから30分以上撮れる場所がありません。明日の候補です。</p>' : '') +
            (picks.length ? '<div class="grid lg:grid-cols-2 gap-4 items-start">' + fit.map(x => planCard(x[0], x[1], x[2])).join('') + '</div>' : '<p class="text-slate-300 text-sm">この条件で行ける候補がありません。' + (gps ? '登録は関東の場所だけです。関東の外にいる時は「団地発に戻す」を押してください。' : '移動時間を長くするか、好みを減らしてください。') + '</p>') +
            others.map(g => '<div class="bg-slate-800/60 border border-slate-700 rounded-xl px-4 py-2"><h3 class="text-sm font-bold text-emerald-300 pt-1">' + label(g[1]) + ' ほかの候補</h3><ul class="divide-y divide-slate-700/70">' + g[0].map(c => miniRow(c, g[1])).join('') + '</ul></div>').join('') + chips() +
            (waits.length ? '<details class="text-sm text-slate-300 px-1"><summary class="cursor-pointer min-h-[44px] flex items-center">▼ 今回見送った場所と理由（' + waits.length + '件）</summary><ul class="space-y-1 pb-2">' + waits.map(sp => '<li><strong class="text-white">' + esc(sp.name) + '</strong>: ' + esc(acc(sp).wait) + '</li>').join('') + '</ul></details>' : '');
    }

    // ---- 一覧 ----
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
            '<p class="text-slate-300">構図の軸: ' + esc(sp.structure) + '</p>' +
            '<p class="text-slate-300">' + label(d) + 'の光: 日の出 ' + S.hhmm(sun.rise) + '（' + S.dirName(sun.riseAz) + '）／日の入り ' + S.hhmm(sun.set) + '（' + S.dirName(sun.setAz) + '）／夕方の斜光 ' + S.hhmm(sun.goldenPmStart) + 'から</p>' +
            '<p class="text-slate-300">移動（距離からの概算）: 電車 約' + sp.trainMinutes + '分／車 一般道 約' + sp.carAcc.minutesLocal + '分' + (sp.carAcc.hasExpress ? '、高速 約' + sp.carAcc.minutesExpress + '分・約' + sp.carAcc.tollExpress.toLocaleString() + '円' : '') + '</p>' +
            parkingRow(a) + (a.caution ? '<p class="text-amber-200">⚠️ ' + esc(a.caution) + '</p>' : '') +
            '<p class="text-xs text-slate-400">' + esc(sp.address) + '</p>' +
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
    let wxTimer = 0;
    function refreshWeather() { clearTimeout(wxTimer); wxTimer = setTimeout(() => { const n = nowJst(); loadWeather(planDays(n), n); }, 300); }

    document.getElementById('tabContentSpot').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const v = b.dataset;
        if (v.open) { if (!openCards.delete(v.open)) openCards.add(v.open); renderList(); }
        else if (v.more) { limit += PAGE; renderList(); }
        else if (v.origin) toggleOrigin();
        else if (v.swap || v.unswap) {
            const day = v.date || v.unswap;
            if (v.swap) swapped[day] = v.swap; else delete swapped[day];
            renderWeekend(); refreshWeather();
            const el = document.querySelector('[data-plan="' + day + '"]');
            if (el) el.scrollIntoView({ block: 'start' });
        }
        else if (v.mark) { toggle(prefs[v.mark], v.id); save(); renderWeekend(); renderList(); }
        else if (v.taste || v.budget) {
            if (v.taste) toggle(prefs.tastes, v.taste); else prefs.budget = +v.budget;
            prefs.open = true; save(); renderWeekend(); refreshWeather();
        }
    });
    // 天気の更新などで描き直しても、開いた詳細は開いたままにする
    document.getElementById('weekendPanel').addEventListener('toggle', e => {
        const k = e.target.dataset.key;
        if (k) { if (e.target.open) openPlans.add(k); else openPlans.delete(k); }
        if (e.target.id === 'prefBox') { prefs.open = e.target.open; save(); }
    }, true);
    ['searchInput', 'prefFilter', 'monthFilter', 'sortBy'].forEach(id => {
        const el = document.getElementById(id);
        el.addEventListener(id === 'searchInput' ? 'input' : 'change', () => { limit = PAGE; renderList(); });
    });
    // 起点の切り替え（現在地/北本団地）時に index.html から呼ばれる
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
