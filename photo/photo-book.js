// 自分の作品帳。写真は縮小してこの端末の中（IndexedDB）だけに置き、どこにも送らない
(function () {
    'use strict';
    let db = null, items = [];
    const open = () => db ? Promise.resolve(db) : new Promise((ok, ng) => {
        const r = indexedDB.open('photoBook', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id' });
        r.onsuccess = () => ok(db = r.result);
        r.onerror = () => ng(r.error);
    });
    const run = (mode, f) => open().then(d => new Promise((ok, ng) => {
        const t = d.transaction('shots', mode), q = f(t.objectStore('shots'));
        t.oncomplete = () => ok(q.result);
        t.onerror = t.onabort = () => ng(t.error);
    }));
    const load = () => run('readonly', s => s.getAll()).then(l => (items = l.sort((a, b) => a.day < b.day ? 1 : a.day > b.day ? -1 : b.id - a.id)));
    // 長辺1600pxのJPEGにする
    function shrink(file) {
        return new Promise((ok, ng) => {
            const url = URL.createObjectURL(file), img = new Image();
            img.onload = () => {
                const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
                c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                URL.revokeObjectURL(url);
                ok(c.toDataURL('image/jpeg', 0.85));
            };
            img.onerror = () => { URL.revokeObjectURL(url); ng(new Error('この写真は読み込めませんでした')); };
            img.src = url;
        });
    }
    const add = (file, o) => shrink(file).then(src => run('readwrite', s => s.put(Object.assign({ id: Date.now(), src: src }, o)))).then(load);
    const remove = id => run('readwrite', s => s.delete(id)).then(load);
    window.PhotoBook = { load, add, remove, all: () => items, last: spot => items.find(x => x.spot === spot) };
})();
