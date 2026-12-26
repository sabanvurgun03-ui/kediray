'use strict';
'require baseclass';

/* "kediray band now" çıktısını okunur hâle getirir (Ayarlar → Bant kartı ve Kontrol Paneli ortak kullanır). */
const NET = { 'EN-DC': '5G NSA', 'NR5G-SA': '5G SA', 'LTE': '4G', 'WCDMA': '3G' };
const LV = [['', ''], ['d', 'Çok zayıf'], ['d', 'Zayıf'], ['a', 'Orta'], ['g', 'İyi'], ['g', 'Çok iyi']];
const RB = { 6: '1.4', 15: '3', 25: '5', 50: '10', 75: '15', 100: '20' };   // QCAINFO LTE genişliği kaynak bloğu sayısıdır
const isNr = c => /^NR/i.test(c.rat || '');
const level = rsrp => rsrp == null ? 0 : (rsrp >= -85 ? 5 : rsrp >= -95 ? 4 : rsrp >= -105 ? 3 : rsrp >= -115 ? 2 : 1);
const num = v => { const n = parseFloat(v); return isNaN(n) || n < -200 ? null : n; };   // -32768 = modem ölçemedi

/* Sinyal yüzdesi: AW1K Panel uygulamasıyla AYNI hesap (PanelRepository.signalQuality) — biri değişirse öteki de değişmeli.
   RSSI varsa CSQ ölçeği (0-31), yoksa RSRP/SINR/RSRQ ağırlıklı toplamı. */
function percent(sig) {
	const avg = key => {
		const l = (sig || []).filter(x => x.key === key).map(x => num(x.value)).filter(v => v != null);
		return l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
	};
	const clamp = v => Math.min(1, Math.max(0, v)), rssi = avg('RSSI');
	if (rssi != null) return Math.round(clamp((rssi + 113) / 2 / 31) * 100);
	let w = 0, t = 0;
	[['RSRP', .5, -120, -70], ['SINR', .3, -3, 25], ['RSRQ', .2, -20, -6]].forEach(p => {
		const v = avg(p[0]);
		if (v != null) { w += p[1]; t += p[1] * clamp((v - p[2]) / (p[3] - p[2])); }
	});
	return w ? Math.round(t / w * 100) : null;
}
const pctLevel = p => p == null ? 0 : (p >= 80 ? 5 : p >= 60 ? 4 : p >= 40 ? 3 : p >= 20 ? 2 : 1);   // uygulamadaki signalLevel eşikleri

/* AT+QCAINFO'dan ek LTE taşıyıcıları (NR olanlar get_current_band'de zaten var): SCC,EARFCN,RB,LTE BAND n,durum,PCI,RSRP,RSRQ,RSSI,SINR; durum 0 = kapalı */
function lteScc(ca) {
	return (ca || []).map(l => String(l).split(',').map(x => x.trim()))
		.filter(f => f[0] === 'SCC' && /^LTE BAND \d+/.test(f[3] || '') && f[4] !== '0')
		.map(f => ({ name: 'B' + f[3].replace(/\D/g, ''), bw: RB[f[2]] || '', nr: false, role: 'scc', rsrp: num(f[6]), sinr: num(f[9]) }));
}

/* -> { cells:[{name,bw,nr,role,rsrp,sinr}], net, pct } ya da { none: 'unsupported' | 'offline' } */
function parse(j) {
	const cb = j && j.cur && j.cur.current_band;
	if (!cb || cb.status === 'unsupported') return { none: 'unsupported' };
	if (cb.status === 'not_registered' || !(cb.cells || []).length) return { none: 'offline' };
	// değer hangi hücrenin? NSA'da extra_info LTE/NR; boşsa (5G SA) tek değerdir
	const val = (c, key) => {
		if (c.role === 'scc') return null;
		const l = (j.sig || []).filter(x => x.key === key && !/^CA/.test(x.extra_info || ''));
		const m = l.filter(x => x.extra_info && /^NR/i.test(x.extra_info) === isNr(c))[0] || (l.length === 1 && !l[0].extra_info ? l[0] : null);
		return m ? num(m.value) : null;
	};
	const cells = cb.cells.slice().sort((a, b) => isNr(b) - isNr(a)).map(c => ({
		name: String(c.band_name || '').replace(/^(LTE|NR|WCDMA)\s+(Band\s+)?/i, '').toUpperCase() || '—',
		bw: c.dl_bandwidth || '', nr: isNr(c), role: c.role, rsrp: val(c, 'RSRP'), sinr: val(c, 'SINR')
	}));
	const scc = cb.cells.some(c => c.rat === 'LTE') ? lteScc(j.ca) : [];
	let net = NET[cb.network_mode] || cb.network_mode || '—';
	if (cb.network_mode === 'LTE' && scc.length) net = 'LTE-A (' + (scc.length + 1) + 'CA)';
	return { cells: cells.concat(scc), net: net, pct: percent(j.sig) };
}

return baseclass.extend({ parse: parse, level: level, pctLevel: pctLevel, LV: LV });
