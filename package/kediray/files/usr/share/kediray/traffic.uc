'use strict';
// KediRay trafik sayacı: VPN (tünelin dış baytları, nft sayacı) ve Direkt (WAN toplamı − VPN) günlük kovalarda.
// 1.19.6: ek olarak cihaz bazlı (LAN IP'si başına) indirme/yükleme günlük kovaları.
//   ucode traffic.uc sample    (KR_VR KR_VT KR_WR KR_WT KR_DEVF ortamdan)   -> farkı bugünün kovasına ekler
//   ucode traffic.uc report    (aynı ortam)                          -> şu anki sayaçlar + bugün/hafta/ay/30 gün + cihazlar
//   ucode traffic.uc save | restore | reset
const fs = require('fs');
const RUN = getenv('KR_RUN') || '/var/etc/kediray';
const RAMF = RUN + '/traffic.json';
const FLASHF = getenv('KR_TRAFFIC_FLASH') || '/etc/kediray.traffic.json';
const CMD = ARGV[0];

function readj(p) { try { let t = fs.readfile(p); return t ? json(t) : null; } catch (e) { return null; } }
function writej(p, v) { fs.writefile(p + '.tmp', sprintf('%J', v)); fs.rename(p + '.tmp', p); }
function n(v) { let x = int(v ?? 0); return x != x ? 0 : x; }
function dkey(ts) { let t = localtime(ts); return sprintf('%04d-%02d-%02d', t.year, t.mon, t.mday); }
function cur() { return { vr: n(getenv('KR_VR')), vt: n(getenv('KR_VT')), wr: n(getenv('KR_WR')), wt: n(getenv('KR_WT')), t: time() }; }
// Bir sayaç o an okunamadıysa (nft/ağ okuması boş döndü) 0 SAYILMAZ: son bilinen değer taşınır.
// 0 sayılırsa son değer 0'a iner, sonraki doğru okuma "tüm sayaç bir anda geldi" diye bir daha eklenirdi (çift sayım).
function fixc(c, l) {
	for (let k in ['vr', 'vt', 'wr', 'wt'])
		if (!length(getenv('KR_' + uc(k)) ?? '')) c[k] = n(l?.[k]);
	return c;
}
function load() {
	let s = readj(RAMF) ?? readj(FLASHF) ?? {};
	s.days ??= {};
	s.dev ??= {};
	return s;
}
// sayaç sıfırlanmışsa (tablo yeniden kuruldu / modem yeniden başladı) fark = şimdiki değer
function d(c, l) { return c >= l ? c - l : c; }

function delta(s, c) {
	let l = s.last;
	if (!l) return null;
	let vr = d(c.vr, l.vr), vt = d(c.vt, l.vt), wr = d(c.wr, l.wr), wt = d(c.wt, l.wt);
	// WAN sayacı VPN'den küçük kalamaz; kalırsa (farklı anlarda okuma) direkt 0 sayılır
	return { vr: vr, vt: vt, dr: wr > vr ? wr - vr : 0, dt: wt > vt ? wt - vt : 0 };
}
function add(b, x) { b.vr = n(b.vr) + x.vr; b.vt = n(b.vt) + x.vt; b.dr = n(b.dr) + x.dr; b.dt = n(b.dt) + x.dt; }

// ---------- cihaz bazlı sayaçlar ----------
// KR_DEVF satırları: "ip<TAB>rx|tx<TAB>bayt"  (rx = cihaza gelen, tx = cihazdan giden)
function readdev() {
	let r = {}, f = getenv('KR_DEVF');
	if (!f) return {};
	for (let l in split(fs.readfile(f) ?? '', '\n')) {
		let p = split(l, '\t');
		if (length(p) < 3 || !match(p[0], /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/)) continue;
		if (p[1] != 'rx' && p[1] != 'tx') continue;
		r[p[0]] ??= { rx: null, tx: null };
		r[p[0]][p[1]] = n(p[2]);
	}
	// yalnız iki yönü de okunabilen cihazlar: bir zincir okunamadıysa o cihaz bu turda atlanır (0 sayılmaz)
	let out = {};
	for (let ip, v in r) if (v.rx != null && v.tx != null) out[ip] = v;
	return out;
}
function leases() { // ip -> { mac, name }
	let r = {};
	for (let l in split(fs.readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		let f = split(l, ' ');
		if (length(f) >= 4) r[f[2]] = { mac: lc(f[1]), name: f[3] != '*' ? f[3] : '' };
	}
	return r;
}
function devlive(e, c) { // son örneklemeden bu yana (henüz kovaya yazılmamış) fark
	if (!c) return { rx: 0, tx: 0 };
	let l = e.last ?? { rx: 0, tx: 0 };
	return { rx: d(n(c.rx), n(l.rx)), tx: d(n(c.tx), n(l.tx)) };
}
function devsample(s, c) {
	let cd = readdev(), ls = leases(), day = dkey(c.t);
	for (let ip, v in cd) {
		s.dev[ip] ??= { days: {} };
		let e = s.dev[ip];
		let x = devlive(e, v);
		e.days ??= {};
		e.days[day] ??= { rx: 0, tx: 0 };
		e.days[day].rx = n(e.days[day].rx) + x.rx;
		e.days[day].tx = n(e.days[day].tx) + x.tx;
		e.last = { rx: n(v.rx), tx: n(v.tx) };
		if (ls[ip]) { e.mac = ls[ip].mac; if (ls[ip].name) e.name = ls[ip].name; }
		e.seen = c.t;
	}
	// 100 günden eski günleri ve boş kalan cihazları at
	let cut = dkey(c.t - 100 * 86400);
	for (let ip in keys(s.dev)) {
		let e = s.dev[ip];
		for (let k in keys(e.days ?? {})) if (k < cut) delete e.days[k];
		if (!length(keys(e.days ?? {})) && !cd[ip]) delete s.dev[ip];
	}
}

if (CMD == 'sample') {
	let s = load(), c = fixc(cur(), s.last), x = delta(s, c);
	if (x) { s.days[dkey(c.t)] ??= {}; add(s.days[dkey(c.t)], x); }
	// oturum toplamı: modem açılışından beri (restore açılışta sıfırlar; flash'ta kalıcı değildir)
	s.sess ??= { vr: 0, vt: 0, dr: 0, dt: 0 };
	if (x) add(s.sess, x);
	s.last = c;
	devsample(s, c);
	// 400 günden eski günlük kovaları ("Son 1 yıl" gün gün hesaplanır) ay toplamına (s.months) katıp at: aylık görünüm ve genel toplam kaybolmaz
	let ks = sort(keys(s.days));
	while (length(ks) > 400) {
		let k = shift(ks), mk = substr(k, 0, 7);
		s.months ??= {};
		s.months[mk] ??= {};
		add(s.months[mk], { vr: n(s.days[k]?.vr), vt: n(s.days[k]?.vt), dr: n(s.days[k]?.dr), dt: n(s.days[k]?.dt) });
		delete s.days[k];
	}
	// 12 aydan eski ay toplamlarını sil (bu ay dahil son 12 ay kalır)
	let lt0 = localtime(c.t), cur0 = lt0.year * 12 + lt0.mon - 1;
	for (let mk in keys(s.months ?? {}))
		if (int(substr(mk, 0, 4)) * 12 + int(substr(mk, 5, 2)) - 1 < cur0 - 11) delete s.months[mk];
	fs.mkdir(RUN);
	writej(RAMF, s);
	if (ARGV[1] == 'save' || time() - n(s.saved) >= 3600) { s.saved = time(); writej(RAMF, s); writej(FLASHF, s); }
	print('ok\n');
	exit(0);
}
if (CMD == 'save') { let s = load(); s.saved = time(); fs.mkdir(RUN); writej(RAMF, s); writej(FLASHF, s); print('ok\n'); exit(0); }
if (CMD == 'restore') {
	if (!readj(RAMF) && readj(FLASHF)) {
		fs.mkdir(RUN);
		let s = readj(FLASHF);
		delete s.last;
		delete s.sess;   // modem açıldı: yeni oturum
		for (let ip, e in (s.dev ?? {})) delete e.last;   // modem açıldı: nft sayaçları sıfırdan başlar
		writej(RAMF, s);
	}
	print('ok\n');
	exit(0);
}
if (CMD == 'backup') {
	// Tüm sayaç verisini tek JSON olarak yazdırır (yedek dosyası)
	let s = load();
	delete s.last; delete s.sess;
	for (let ip, e in s.dev) {
		delete e.last;
		for (let k in keys(e.days ?? {})) if (!n(e.days[k].rx) && !n(e.days[k].tx)) delete e.days[k];   // boş günler yer kaplamasın (rpcd çıktı sınırı 256 KB)
	}
	print(sprintf('%J\n', { kediray_traffic_backup: 1, created: time(), data: s }));
	exit(0);
}
if (CMD == 'restorefile') {
	// Yedek dosyasından geri yükler (mevcut verinin yerine geçer). Dosyaya güvenilmez: boyut sınırlanır, yalnızca bilinen alanlar
	// beklenen biçimde (tarih anahtarı, sayı, IP, kısa metin) alınır; gerisi atılır. Hiçbir şey çalıştırılmaz.
	let path = ARGV[1] ?? '';
	let st = fs.stat(path);
	if (!st || st.type != 'file' || st.size > 2097152) { print('geçersiz yedek dosyası (boyut)\n'); exit(1); }
	let b = readj(path);
	let d = (type(b) == 'object' && b.kediray_traffic_backup == 1) ? b.data : null;
	if (type(d) != 'object' || type(d.days) != 'object') { print('geçersiz yedek dosyası\n'); exit(1); }
	let MAX = 1000000000000000;   // günlük üst sınır (1 PB): saçma değerleri ele
	let num = v => { let x = n(v); return (x < 0 || x > MAX) ? 0 : x; };
	let rt = v => ({ vr: num(v?.vr), vt: num(v?.vt), dr: num(v?.dr), dt: num(v?.dt) });
	let txt = (v, m) => { let t = replace(substr('' + (v ?? ''), 0, m), /[[:cntrl:]<>&"'`\\]/g, ''); return t; };
	let o = { days: {}, months: {}, dev: {}, saved: time() }, nd = 0;
	for (let k, v in d.days) if (match(k, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) && nd++ < 400) o.days[k] = rt(v);
	nd = 0;
	if (type(d.months) == 'object') for (let k, v in d.months) if (match(k, /^[0-9]{4}-[0-9]{2}$/) && nd++ < 240) o.months[k] = rt(v);
	let nv = 0;
	if (type(d.dev) == 'object') for (let ip, e in d.dev) {
		if (!match(ip, /^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$/) || nv++ >= 256 || type(e) != 'object') continue;
		let x = { days: {} }, c = 0;
		if (type(e.days) == 'object') for (let k, v in e.days) if (match(k, /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/) && c++ < 400) x.days[k] = { rx: num(v?.rx), tx: num(v?.tx) };
		if (e.name) x.name = txt(e.name, 64);
		if (e.mac && match('' + e.mac, /^[0-9a-fA-F:]{11,17}$/)) x.mac = lc('' + e.mac);
		if (e.seen) x.seen = num(e.seen);
		if (e.active) x.active = num(e.active);
		o.dev[ip] = x;
	}
	// şimdiki sayaçlar başlangıçtır: yazılmazsa cihazların modem açılışından beri birikimi bugüne bir daha eklenirdi
	let old = load(), c = fixc(cur(), old.last), cd = readdev();
	o.last = c; o.restored = c.t;
	if (old.sess) o.sess = old.sess;
	for (let ip, e in old.dev) if (e.last) { o.dev[ip] ??= { days: {}, name: e.name ?? '', mac: e.mac ?? '', seen: c.t }; o.dev[ip].last = e.last; }
	for (let ip, v in cd) { o.dev[ip] ??= { days: {}, seen: c.t }; o.dev[ip].last = { rx: n(v.rx), tx: n(v.tx) }; }
	fs.mkdir(RUN); writej(RAMF, o); writej(FLASHF, o);
	print('ok ' + c.t + '\n');
	exit(0);
}
if (CMD == 'reset') {
	// Tüm veriyi siler ve şimdiki sayaçları başlangıç kabul eder (sayaçlar modem açılışından beri birikir: başlangıç yazılmazsa
	// o birikim sıfırlamadan hemen sonra bugüne eklenirdi). Ortamda sayaçlar gerekir. reset = sıfırlama anı.
	let o = load(), c = fixc(cur(), o.last), cd = readdev();
	let s = { days: {}, dev: {}, sess: { vr: 0, vt: 0, dr: 0, dt: 0 }, last: c, reset: c.t, saved: c.t };
	s.days[dkey(c.t)] = { vr: 0, vt: 0, dr: 0, dt: 0 };
	let keep = (ip, last) => { let e = o.dev[ip] ?? {}; s.dev[ip] = { days: {}, last: last, name: e.name ?? '', mac: e.mac ?? '', seen: c.t }; };
	for (let ip, e in o.dev) if (e.last) keep(ip, e.last);
	for (let ip, v in cd) keep(ip, { rx: n(v.rx), tx: n(v.tx) });
	fs.mkdir(RUN); writej(RAMF, s); writej(FLASHF, s);
	print('ok ' + c.t + '\n');
	exit(0);
}

if (CMD == 'report') {
	let s = load(), c = fixc(cur(), s.last), live = delta(s, c) ?? { vr: 0, vt: 0, dr: 0, dt: 0 };
	let today = dkey(c.t);
	let day = k => ({ vr: n(s.days[k]?.vr), vt: n(s.days[k]?.vt), dr: n(s.days[k]?.dr), dt: n(s.days[k]?.dt) });
	let sum = (from) => {
		let t = { vr: 0, vt: 0, dr: 0, dt: 0 };
		for (let k, v in s.days) if (k >= from && k <= today) add(t, day(k));
		if (from == '0000-00-00')   // genel toplam: 400 günden eski, aylara katılmış kısım da dahil
			for (let mk, mv in (s.months ?? {})) add(t, { vr: n(mv.vr), vt: n(mv.vt), dr: n(mv.dr), dt: n(mv.dt) });
		add(t, live);   // son örneklemeden bu yana (henüz kovaya yazılmamış) kısım
		return t;
	};
	let lt = localtime(c.t);
	// haftanın başı Pazartesi
	let wd = lt.wday == 0 ? 6 : lt.wday - 1;
	let week = dkey(c.t - wd * 86400);
	let month = sprintf('%04d-%02d-01', lt.year, lt.mon);
	let yest = dkey(c.t - 86400);
	let t_today = day(today); add(t_today, live);
	let hist = [];
	for (let i = 29; i >= 0; i--) {
		let k = dkey(c.t - i * 86400), v = day(k);
		if (k == today) add(v, live);
		push(hist, { day: k, ...v });
	}
	let first = sort(keys(s.days))[0];
	// son 1 yıl: bugün dahil son 12 ay. Eski sürümün aya çevirdiği günler yalnız tamamı pencerenin içindeki aylarda sayılır.
	// from = sayılan ilk gün, full = kayıt pencerenin başını kapsıyor
	let yfrom = dkey(timelocal({ year: lt.year - 1, mon: lt.mon, mday: lt.mday + 1, hour: 12, min: 0, sec: 0, isdst: -1 }));
	let year = { vr: 0, vt: 0, dr: 0, dt: 0 }, ystart = today;
	for (let k, v in s.days) if (k >= yfrom && k <= today) { add(year, day(k)); if (k < ystart) ystart = k; }
	for (let mk, mv in (s.months ?? {})) if (mk + '-01' >= yfrom && mk + '-01' <= today) { add(year, { vr: n(mv.vr), vt: n(mv.vt), dr: n(mv.dr), dt: n(mv.dt) }); if (mk + '-01' < ystart) ystart = mk + '-01'; }
	let yfull = ystart <= yfrom;
	for (let k in keys(s.days)) if (k <= yfrom) yfull = true;
	add(year, live);
	// aylık görünüm: son 12 ay (günlük kovalar + 400 günden eski ay toplamları); nd = o ayda geçen gün sayısı (ortalama için)
	let ym = sprintf('%04d-%02d', lt.year, lt.mon);
	let dim = (y, m) => (m == 2 ? ((y % 4 == 0 && (y % 100 != 0 || y % 400 == 0)) ? 29 : 28) : [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1]);
	let mm = {};
	for (let mk, mv in (s.months ?? {})) mm[mk] = { vr: n(mv.vr), vt: n(mv.vt), dr: n(mv.dr), dt: n(mv.dt) };
	for (let k, v in s.days) { let mk = substr(k, 0, 7); mm[mk] ??= { vr: 0, vt: 0, dr: 0, dt: 0 }; add(mm[mk], day(k)); }
	mm[ym] ??= { vr: 0, vt: 0, dr: 0, dt: 0 };
	add(mm[ym], live);
	let months = [];
	for (let mk in sort(keys(mm)))
		push(months, { day: mk + '-01', ...mm[mk], nd: mk == ym ? lt.mday : dim(int(substr(mk, 0, 4)), int(substr(mk, 5, 2))) });
	if (length(months) > 12) months = slice(months, length(months) - 12);

	// cihazlar: bugün / hafta / ay / toplam (rx = indirme, tx = yükleme) + canlı hız için ham sayaç
	let cd = readdev(), devs = [];
	// Bağlı mı? Wi-Fi: "iw station dump" listesi (anında). Kablolu/bilinmeyen: `kediray devices` yoklamasının
	// bıraktığı presence.json (cli.uc) 150 sn içinde doğrulandıysa. İkisi de yoksa canlı trafik kanıt sayılır.
	let rd = (cmd) => { let p = fs.popen(cmd + ' 2>/dev/null'); if (!p) return ''; let o = p.read('all') ?? ''; p.close(); return o; };
	let assoc = {}, haveAssoc = false, pres = {}, arpmac = {};
	// Wi-Fi bağlı listesi 10 sn önbelleğe alınır (panel 2 sn'de bir sorsa da iw her seferinde çalışmasın)
	let ac = readj(RUN + '/assoc.json');
	if (ac && c.t >= n(ac.t) && c.t - n(ac.t) < 10) { assoc = ac.assoc ?? {}; haveAssoc = !!ac.have; }
	else {
		for (let l in split(rd('for i in $(iw dev | awk \'$1=="Interface"{print $2}\'); do echo "IF $i"; iw dev "$i" station dump | awk \'/^Station/{print $2}\'; done'), '\n')) {
			if (match(l, /^IF /)) { haveAssoc = true; continue; }
			if (match(l, /^[0-9a-fA-F]{2}(:[0-9a-fA-F]{2}){5}$/)) assoc[lc(l)] = true;
		}
		try { fs.mkdir(RUN); writej(RUN + '/assoc.json', { t: c.t, have: haveAssoc, assoc: assoc }); } catch (e) {}
	}
	pres = readj(RUN + '/presence.json') ?? {};
	let leaseip = {};
	for (let lip, lv in leases()) leaseip[lv.mac] = lip;
	for (let l in split(fs.readfile('/proc/net/arp') ?? '', '\n')) {
		let f = filter(split(l, ' '), x => length(x));
		if (length(f) >= 6 && match(f[0], /^[0-9.]+$/) && f[3] != '00:00:00:00:00:00') arpmac[f[0]] = lc(f[3]);
	}
	let online = (ip, e, lv) => {
		let mac = lc(e.mac || arpmac[ip] || '');
		if (!length(mac)) return lv.rx + lv.tx > 0;
		// aynı cihazın eski IP'si (yeni kira aldıysa) bağlı sayılmaz: yalnız şu anki IP'si listede kalır
		if (leaseip[mac] != null ? leaseip[mac] != ip : (arpmac[ip] != null && arpmac[ip] != mac)) return false;
		if (assoc[mac]) return true;
		let p = pres[mac];
		if (p?.wifi && haveAssoc) return false;        // Wi-Fi'daydı, şimdi bağlı listesinde yok: ayrıldı
		if (p) return c.t - n(p.last) < 150;
		return lv.rx + lv.tx > 0;
	};
	let others = { n: 0, today: { rx: 0, tx: 0 }, month: { rx: 0, tx: 0 }, total: { rx: 0, tx: 0 }, list: [] };
	let add2 = (t, v) => { t.rx += v.rx; t.tx += v.tx; };
	for (let ip, e in s.dev) {
		let lv = devlive(e, cd[ip]);
		let dsum = (from) => {
			let t = { rx: 0, tx: 0 };
			for (let k, v in (e.days ?? {})) if (k >= from && k <= today) { t.rx += n(v.rx); t.tx += n(v.tx); }
			t.rx += lv.rx; t.tx += lv.tx;
			return t;
		};
		let tot = dsum('0000-00-00');
		if (tot.rx + tot.tx <= 0) continue;
		// Ağdan ayrılan cihaz listeden kalkar; verisi saklanır, geri bağlanınca geri gelir (toplamlar eksilmez)
		if (!online(ip, e, lv)) {
			let td = dsum(today);
			others.n += 1;
			if (td.rx + td.tx > 0) push(others.list, { ip: ip, name: e.name ?? '', mac: e.mac ?? '', today: td });   // bugün kullanıp ayrılanlar (AW1K Panel)
			add2(others.today, td); add2(others.month, dsum(month)); add2(others.total, tot);
			continue;
		}
		push(devs, { ip: ip, name: e.name ?? '', mac: e.mac ?? '', counter: cd[ip] ?? null,
			today: dsum(today), week: dsum(week), month: dsum(month), total: tot });
	}
	others.list = slice(sort(others.list, (a, b) => (b.today.rx + b.today.tx) - (a.today.rx + a.today.tx)), 0, 20);
	devs = sort(devs, (a, b) => ((b.today.rx + b.today.tx) - (a.today.rx + a.today.tx)) || ((b.total.rx + b.total.tx) - (a.total.rx + a.total.tx)));
	if (length(devs) > 40) devs = slice(devs, 0, 40);

	// oturum (modem açılışından beri) + modem açık kalma süresi
	let sess = { vr: n(s.sess?.vr), vt: n(s.sess?.vt), dr: n(s.sess?.dr), dt: n(s.sess?.dt) };
	add(sess, live);
	let upt = int(split(fs.readfile('/proc/uptime') ?? '0', '.')[0]);

	print(sprintf('%J\n', {
		t: c.t, counters: c, today: t_today, yesterday: day(yest), week: sum(week), month: sum(month),
		total: sum('0000-00-00'), since: first, year: { ...year, from: ystart, full: yfull }, days: hist, months: months, devices: devs, others: others,
		session: sess, uptime: upt
	}));
	exit(0);
}
warn('kullanım: traffic.uc sample [save] | report | save | restore | reset\n');
exit(1);
