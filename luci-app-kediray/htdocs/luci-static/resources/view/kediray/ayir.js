'use strict';
'require view';
'require view.kediray.i18n as i18n';
'require view.kediray.conns as conns';
'require fs';
'require ui';
'require poll';
'require dom';

/* KediRay - VPN Ayırma: hangi motor çalışsın, hangi uygulama VPN'den / direkt gitsin */

/* Lisans uyarısı: lisanssızsa sayfanın üstünde bant gösterir (VPN çalışmaya devam eder; ayar değişiklikleri kilitlidir) */
function krLicBanner() {
	const box = document.createElement('div');
	fs.exec('/usr/bin/kediray', ['license', 'status', '--json']).then(r => {
		let j = null; try { j = JSON.parse((r.stdout || '').trim()); } catch (e) { }
		if (!j || j.licensed) return;
		const d = document.createElement('div'), b = document.createElement('b'), c = document.createElement('code'), a = document.createElement('a');
		d.setAttribute('style', 'margin:0 0 14px;padding:12px 16px;border:1px solid #e0a020;border-left-width:5px;border-radius:10px;background:rgba(224,160,32,.12);max-width:900px;line-height:1.5');
		b.textContent = 'Lisans gerekli. ';
		c.textContent = j.imei || '—';
		a.href = L.url('admin', 'vpn', 'kediray', 'about'); a.textContent = 'Lisansı gir';
		d.appendChild(b);
		d.appendChild(document.createTextNode('VPN çalışmaya devam ediyor; ancak sunucu, uygulama ve cihaz ayarları lisans girilene kadar değiştirilemez. Modem IMEI: '));
		d.appendChild(c);
		d.appendChild(document.createTextNode(' · '));
		d.appendChild(a);
		box.appendChild(d);
	}).catch(() => { });
	return box;
}

function h(tag, attrs, children) {
	if (attrs != null && (typeof attrs !== 'object' || Array.isArray(attrs) || attrs.nodeType)) { children = attrs; attrs = {}; }
	const out = [];
	(function walk(c) {
		if (Array.isArray(c)) c.forEach(walk);
		else if (c != null && c !== false && c !== '') out.push((typeof c === 'object' && c.nodeType) ? c : String(c));
	})(children);
	return E(tag, attrs || {}, out);
}

const CLI = '/usr/bin/kediray';

function run(args) {
	return fs.exec(CLI, args).catch(e => ({ code: 1, stdout: '', stderr: String(e) }));
}
function runJson(args) {
	return run(args).then(r => { try { return JSON.parse(r.stdout || 'null'); } catch (e) { return null; } });
}

/* Çekirdek ayarı modu açıksa (mihomo / sing-box kendi dosyasıyla çalışıyor) bu sayfadaki KediRay ayarları kullanılmaz: uyar ve soluklaştır */
function ownNote(box, pos, dim) {
	fs.exec(CLI, ['dash', 'info']).then(r => {
		let d = null; try { d = JSON.parse(r.stdout || 'null'); } catch (e) {}
		if (!d || !d.own) return;
		box.insertBefore(E('div', { 'style': 'border:1px solid rgba(224,168,46,.5);border-left:4px solid #e0a82e;border-radius:8px;padding:10px 14px;margin:0 0 14px;background:rgba(224,168,46,.07);max-width:900px;line-height:1.5' },
			[E('b', {}, 'Çekirdek ayarı modu açık (' + d.engine + '). '), 'Bu sayfadaki sunucu, uygulama ve cihaz ayarları kullanılmıyor; VPN kendi yapılandırma dosyasıyla çalışıyor. Değiştirmek için "Çekirdek ayarı" sayfasını kullan.']), box.children[pos] || null);
		(dim || []).forEach(el => { if (el) { el.style.opacity = '.45'; el.style.pointerEvents = 'none'; } });
	}).catch(() => {});
}
function outOf(r) { return ((r.stdout || '') + (r.stderr || '')).trim(); }

const PRESETS = [
	{ name: 'WhatsApp', route: 'vpn', ports: '5222', domains: ['geosite:whatsapp', 'domain:whatsapp.com', 'domain:whatsapp.net', 'domain:wa.me'], ips: ['geoip:facebook'] },
	{ name: 'Metin2', route: 'direct', ports: '11000-13999', expand: '24',
	  domains: ['domain:gameforge.com', 'domain:metin2.gameforge.com', 'domain:gameforge.io', 'domain:gameforge.net'],
	  ips: ['79.110.80.0/20', '79.110.87.192/32', '79.110.92.148/32', '79.110.90.244/32', '79.110.90.99/32', '79.110.91.96/32', '79.110.91.98/32', '79.110.92.117/32', '79.110.92.96/32', '79.110.92.97/32', '79.110.92.98/32'] },
	{ name: 'Microsoft Teams', route: 'direct', domains: ['domain:teams.microsoft.com', 'domain:teams.live.com', 'domain:teams.cloud.microsoft', 'domain:skype.com', 'domain:lync.com'], ips: ['13.107.64.0/18', '52.112.0.0/14', '52.122.0.0/15'] },
	{ name: 'YouTube', domains: ['geosite:youtube', 'domain:googlevideo.com', 'domain:ytimg.com'] },
	{ name: 'Netflix', domains: ['geosite:netflix', 'domain:nflxvideo.net', 'domain:nflximg.net'] },
	{ name: 'Telegram', domains: ['geosite:telegram'], ips: ['geoip:telegram'] },
	{ name: 'Instagram', domains: ['domain:instagram.com', 'domain:cdninstagram.com'] },
	{ name: 'Discord', dns: true, domains: ['domain:discord.com', 'domain:discord.gg', 'domain:discordapp.com', 'domain:discord.media', 'domain:discordapp.net', 'domain:discordcdn.com'] },
	{ name: 'Steam', domains: ['domain:steampowered.com', 'domain:steamcommunity.com', 'domain:steamstatic.com'] },
	{ name: 'Spotify', domains: ['domain:spotify.com', 'domain:scdn.co'] },
	{ name: 'Zoom', domains: ['domain:zoom.us', 'domain:zoom.com'] }
];

const CSS = `
.ka-card{border:1px solid rgba(128,128,128,.3);border-radius:10px;padding:14px;margin:0 0 14px}
.ka-card h3{margin:0 0 10px}
.ka-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid rgba(128,128,128,.18);flex-wrap:wrap}
.ka-row:first-of-type{border-top:0}
.ka-sub{opacity:.65;font-size:.85em}
.ka-tag{display:inline-block;padding:1px 8px;border-radius:10px;font-size:.78em;margin-left:8px;background:rgba(128,128,128,.25)}
.ka-on{background:#22a04b;color:#fff}
.ka-seg{display:inline-flex;border:1px solid rgba(128,128,128,.45);border-radius:6px;overflow:hidden}
.ka-seg button{border:0;background:transparent;padding:4px 14px;cursor:pointer;color:inherit}
.ka-seg button.a-vpn{background:#3b82f6;color:#fff}
.ka-seg button.a-dir{background:#e08a1e;color:#fff}
.ka-seg button.a-warp{background:#f6821f;color:#fff}
.ka-seg button.a-frag{background:#8b5cf6;color:#fff}
.ka-form{display:grid;gap:8px;max-width:520px}
.ka-form textarea,.ka-form input,.ka-form select{width:100%}
.ka-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
`;

/* Tema (Ayarlar → Görünüm): mod ve vurgu rengi tarayıcıda saklanır, tüm KediRay sayfalarında uygulanır.
 * Mod "Otomatik" ise LuCI'nin kendi teması aynen kalır. Açık/Koyu seçilince sayfa renkleri zorlanır. */
function krTheme() {
	try {
		let c = {};
		try { c = JSON.parse(localStorage.getItem('kediray-theme') || '{}') || {}; } catch (e) {}
		const mode = (c.mode === 'dark' || c.mode === 'light') ? c.mode : 'auto';
		const ac = /^#[0-9a-f]{6}$/i.test(c.accent || '') ? c.accent : '';
		let st = document.getElementById('kr-theme-css');
		if (!st) { st = document.createElement('style'); st.id = 'kr-theme-css'; document.head.appendChild(st); }
		let css = '';
		/* Kedi tasarım sistemi: ortak stil dosyası + koyu/açık tema (Otomatik = sistem teması) */
		if (!document.getElementById('kedi-css') && document.head) {
			const lk = document.createElement('link');
			lk.id = 'kedi-css'; lk.rel = 'stylesheet'; lk.href = '/luci-static/kedi.css?v=1.22.1';
			document.head.appendChild(lk);
		}
		const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
		document.documentElement.setAttribute('data-kedi', mode === 'auto' ? ((mq && mq.matches) ? 'dark' : 'light') : mode);
		if (mq && !window.__krMq) { window.__krMq = true; const f = () => krTheme(); if (mq.addEventListener) mq.addEventListener('change', f); }
		if (ac) {
			css += 'html[data-kedi]{--k-a2:' + ac + ';--k-a1:color-mix(in srgb,' + ac + ' 55%,#000);--k-accent:color-mix(in srgb,' + ac + ' 55%,#fff)}';
		}
		/* Yakınlaştırma / uzaklaştırma: % değeri tarayıcıda saklanır; sağ alttaki − % + düğmeleri her KediRay sayfasında görünür */
		const zm = Math.min(160, Math.max(60, Math.round((+c.zoom || 100) / 10) * 10));
		if (zm !== 100) css += 'body #maincontent{zoom:' + (zm / 100) + '}';
		let zb = document.getElementById('kr-zoom');
		if (!zb && document.body) {
			zb = document.createElement('div'); zb.id = 'kr-zoom';
			zb.setAttribute('style', 'position:fixed;right:12px;bottom:12px;z-index:9999;display:flex;align-items:center;gap:2px;padding:3px;border-radius:999px;background:rgba(30,34,41,.88);color:#fff;box-shadow:0 2px 10px rgba(0,0,0,.35);font:600 13px system-ui,sans-serif;user-select:none');
			const mk = (t, title, fn, w) => {
				const b = document.createElement('button');
				b.type = 'button'; b.textContent = t; b.title = title;
				b.setAttribute('style', 'border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;height:28px;min-width:' + w + 'px;padding:0 6px;border-radius:999px');
				b.addEventListener('click', ev => {
					ev.preventDefault();
					let cc = {}; try { cc = JSON.parse(localStorage.getItem('kediray-theme') || '{}') || {}; } catch (e) {}
					const cur = Math.min(160, Math.max(60, Math.round((+cc.zoom || 100) / 10) * 10));
					cc.zoom = fn(cur);
					try { localStorage.setItem('kediray-theme', JSON.stringify(cc)); } catch (e) {}
					krTheme();
				});
				zb.appendChild(b); return b;
			};
			mk('\u2212', 'Uzaklaştır', z => Math.max(60, z - 10), 28);
			mk('100%', 'Sıfırla (%100)', () => 100, 52).id = 'kr-zoom-val';
			mk('+', 'Yakınlaştır', z => Math.min(160, z + 10), 28);
			(() => {
				const tb = document.createElement('button');
				const lab = m => { tb.textContent = m === 'dark' ? '🌙' : (m === 'light' ? '☀️' : '◐'); tb.title = 'Tema: ' + (m === 'dark' ? 'Koyu' : (m === 'light' ? 'Açık\u200b' : 'Otomatik')) + ' (değiştirmek için tıkla)'; };
				const cur = () => { let cc = {}; try { cc = JSON.parse(localStorage.getItem('kediray-theme') || '{}') || {}; } catch (e) {} return (cc.mode === 'dark' || cc.mode === 'light') ? cc.mode : 'auto'; };
				tb.type = 'button';
				tb.setAttribute('style', 'border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;height:28px;min-width:28px;padding:0 6px;border-radius:999px');
				tb.addEventListener('click', ev => {
					ev.preventDefault();
					let cc = {}; try { cc = JSON.parse(localStorage.getItem('kediray-theme') || '{}') || {}; } catch (e) {}
					const m = cur(), n = m === 'auto' ? 'dark' : (m === 'dark' ? 'light' : 'auto');
					cc.mode = n;
					try { localStorage.setItem('kediray-theme', JSON.stringify(cc)); } catch (e) {}
					lab(n); krTheme();
				});
				lab(cur()); zb.appendChild(tb);
			})();
			document.body.appendChild(zb);
		}
		const zv = document.getElementById('kr-zoom-val');
		if (zv) zv.textContent = zm + '%';
		st.textContent = css;
		document.documentElement.setAttribute('data-krt', mode);
	} catch (e) {}
}
krTheme();

/* Genel efektler: tüm KediRay sayfalarında (tek sefer eklenir). Mavi/yeşil düğmeler nefes alır gibi parlar, kartlar yumuşak belirir, giriş alanları odakta parlar. */
(function () {
	if (document.getElementById('kr-fx-css')) return;
	const st = document.createElement('style');
	st.id = 'kr-fx-css';
	st.textContent = `
@keyframes krIn{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes krFade{from{opacity:0}to{opacity:1}}
@keyframes krBtnB{0%,100%{box-shadow:0 0 3px color-mix(in srgb,var(--kr-accent,#2a7de1) 25%,transparent)}50%{box-shadow:0 0 12px color-mix(in srgb,var(--kr-accent,#2a7de1) 70%,transparent)}}
@keyframes krBtnG{0%,100%{box-shadow:0 0 3px rgba(34,163,85,.25)}50%{box-shadow:0 0 12px rgba(34,163,85,.7)}}
@keyframes krChip{0%,100%{box-shadow:0 0 3px color-mix(in srgb,var(--kr-accent,#2a7de1) 30%,transparent)}50%{box-shadow:0 0 11px color-mix(in srgb,var(--kr-accent,#2a7de1) 70%,transparent)}}
.kr-card,.ka-card,.kr-smart,.cbi-map{animation:krIn .38s ease backwards}
.modal{animation:krFade .2s ease backwards}
.btn,.cbi-button{transition:background .2s ease,box-shadow .25s ease,border-color .2s ease,transform .12s ease,color .2s ease}
.cbi-button:not(:disabled):active{transform:scale(.97)}
.cbi-button-action:not(:disabled){animation:krBtnB 2.8s ease-in-out infinite}
.cbi-button-positive:not(:disabled){animation:krBtnG 2.8s ease-in-out infinite}
.cbi-button-action:not(:disabled):hover,.cbi-button-positive:not(:disabled):hover{animation-play-state:paused;filter:brightness(1.12)}
.cbi-button-negative:not(:disabled):hover{box-shadow:0 0 11px rgba(210,63,63,.6)}
.cbi-button:not(.cbi-button-action):not(.cbi-button-positive):not(.cbi-button-negative):not(:disabled):hover{box-shadow:0 0 8px rgba(128,128,128,.4)}
.cbi-input-text,.cbi-input-select,.cbi-dropdown,input[type=text],input[type=number],input[type=password],select,textarea{transition:box-shadow .2s ease,border-color .2s ease}
.cbi-input-text:focus,.cbi-input-select:focus,input[type=text]:focus,input[type=number]:focus,input[type=password]:focus,select:focus,textarea:focus,.cbi-dropdown:focus-within{box-shadow:0 0 0 3px color-mix(in srgb,var(--kr-accent,#2a7de1) 35%,transparent)!important;border-color:var(--kr-accent,#2a7de1)!important;outline:0}
.kr-switch input:checked + span.kr-knob{box-shadow:0 0 9px rgba(34,163,85,.65)}
.kr-smart .ks-chip{transition:background .2s ease,border-color .2s ease,box-shadow .25s ease}
.kr-smart .ks-chip:hover{box-shadow:0 0 8px rgba(128,128,128,.45)}
.kr-smart .ks-chip.ks-on{animation:krChip 2.6s ease-in-out infinite}
.kr-smart .ks-bar>div{box-shadow:0 0 8px color-mix(in srgb,var(--kr-accent,#2a7de1) 55%,transparent)}
.cbi-tabmenu li.cbi-tab,.cbi-tabmenu li{transition:background .2s ease,box-shadow .2s ease,color .2s ease}
.cbi-tabmenu li.cbi-tab:hover{box-shadow:0 2px 0 color-mix(in srgb,var(--kr-accent,#2a7de1) 60%,transparent)}
.kr-table tr,.table .tr{transition:background .2s ease}
.kr-table tr:hover td{background:rgba(128,128,128,.07)}
@media (prefers-reduced-motion:reduce){.kr-card,.ka-card,.kr-smart,.cbi-map,.modal,.cbi-button-action,.cbi-button-positive,.kr-smart .ks-chip.ks-on{animation:none!important}}
`;
	document.head.appendChild(st);
})();

return view.extend({
	load() {
		return Promise.all([runJson(['engines']), runJson(['apps']), runJson(['warp', 'status', '--json']), runJson(['snibypass', 'status', '--json'])]);
	},

	render(data) {
		this.elEng = h('div', { 'class': 'ka-card' });
		this.elApps = h('div', { 'class': 'ka-card' });
		this.elWarp = h('div', { 'class': 'ka-card' });
		this.elSni = h('div', { 'class': 'ka-card' });
		const root = h('div', {}, [
			h('style', {}, CSS),
			h('h2', {}, 'VPN Ayırma'),
			krLicBanner(),
			h('p', { 'class': 'ka-sub' }, 'Hangi VPN motorunun çalışacağını seç ve hangi uygulamaların VPN\'den, hangilerinin direkt gideceğini belirle.'),
			this.elEng, this.elWarp, this.elSni, this.elApps, this.buildAdd()
		]);
		ownNote(root, 3, [this.elApps, this.elWarp, this.elSni]);
		this.fill(data[0], data[1], data[2], data[3]);
		poll.add(() => this.refresh(), 6);
		return root;
	},

	refresh() {
		if (this.busyNow) return Promise.resolve();
		return Promise.all([runJson(['engines']), runJson(['apps']), runJson(['warp', 'status', '--json']), runJson(['snibypass', 'status', '--json'])]).then(d => this.fill(d[0], d[1], d[2], d[3]));
	},

	fill(engines, apps, warp, sni) {
		this.warp = warp || {};
		this.sni = sni || {};
		this.renderEngines(engines || []);
		// Adres kutusuna yazılırken 6 sn'lik yenileme kutuyu silmesin
		const ae = document.activeElement;
		if (!(ae && ae.tagName === 'INPUT' && this.elWarp.contains(ae))) this.renderWarp(this.warp);
		this.renderSni(this.sni);
		this.renderApps(apps || []);
	},

	renderEngines(list) {
		const rows = list.map(e => h('div', { 'class': 'ka-row' }, [
			h('div', {}, [h('b', {}, e.name), h('span', { 'class': 'ka-tag' + (e.running ? ' ka-on' : '') }, e.running ? 'Çalışıyor' : 'Durdu'),
				e.id !== 'kediray' ? h('div', { 'class': 'ka-sub' }, 'servis: ' + e.id) : '']),
			h('div', {}, e.running
				? h('button', { 'class': 'btn cbi-button cbi-button-negative', 'click': ui.createHandlerFn(this, () => this.engine(e, 'stop')) }, 'Durdur')
				: h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => this.engine(e, 'start')) }, 'Başlat'))
		]));
		dom.content(this.elEng, [
			h('h3', {}, 'VPN motoru'),
			...rows,
			h('div', { 'class': 'ka-sub', 'style': 'margin-top:8px' }, 'Aynı anda yalnızca biri çalışır: birini başlatınca çalışan diğeri durdurulur ve açılışta da seçtiğin motor çalışır. KediRay\'de internet gelmezse otomatik geri alınır.')
		]);
	},

	engine(e, act) {
		const label = e.name;
		return new Promise(resolve => {
			ui.showModal(label + (act === 'start' ? ' başlatılsın mı?' : ' durdurulsun mu?'), [
				h('p', {}, act === 'start'
					? 'Çalışan diğer VPN motorları durdurulur ve ' + label + ' başlatılır. İnternet birkaç saniye kesilebilir.'
					: label + ' durdurulur. Başka bir motor çalışmıyorsa internet VPN\'siz (kendi hattınla) devam eder.'),
				h('div', { 'class': 'right' }, [
					h('button', { 'class': 'btn', 'click': () => { ui.hideModal(); resolve(); } }, 'Vazgeç'), ' ',
					h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': () => { resolve(this.runEngine(e, act)); } }, 'Evet')
				])
			]);
		});
	},

	runEngine(e, act) {
		this.busyNow = true;
		const out = h('pre', { 'style': 'max-height:260px;overflow:auto;white-space:pre-wrap;font-size:.85em' }, 'Başlatılıyor…');
		const close = h('button', { 'class': 'btn', 'disabled': true, 'click': () => { ui.hideModal(); this.busyNow = false; this.refresh(); } }, 'Kapat');
		ui.showModal(e.name + (act === 'start' ? ' başlatılıyor…' : ' durduruluyor…'), [
			h('p', {}, 'İşlem arka planda sürüyor; bu sayfa donarsa birkaç saniye bekle.'), out, h('div', { 'class': 'right' }, close)
		]);
		let fails = 0;
		const poll1 = () => run(['engine-log']).then(r => {
			fails = 0;
			const lines = (r.stdout || '').split('\n'), st = lines.shift() || '';
			out.textContent = lines.join('\n').trim();
			out.scrollTop = out.scrollHeight;
			if (/^DONE/.test(st)) {
				out.textContent += '\n\n' + (st === 'DONE 0' ? 'Tamamlandı ✔' : 'Hata ile bitti (' + st.slice(5) + ')');
				close.disabled = false;
			} else setTimeout(poll1, 2000);
		}).catch(() => { if (++fails < 10) setTimeout(poll1, 2500); else { close.disabled = false; } });
		return run(['engine-bg', e.id, act]).then(r => {
			if (r.code !== 0) { out.textContent = outOf(r) || 'Başlatılamadı'; close.disabled = false; return; }
			setTimeout(poll1, 1500);
		});
	},

	renderWarp(w) {
		const reg = !!w.registered, mq = w.net === 'h3' || w.net === 'h2';   // mq: mihomo (MASQUE); 'wg': Xray (WireGuard)
		const via = h('select', { 'change': ui.createHandlerFn(this, ev => this.warpSet(['warp', 'via', ev.target.value])) }, mq
			? [h('option', { 'value': 'direct' }, 'Doğrudan hattan (düşük ping)'), h('option', { 'value': 'vpn' }, 'VPN sunucusunun içinden')]
			: [h('option', { 'value': 'vpn' }, 'VPN sunucusunun içinden (önerilen)'), h('option', { 'value': 'direct' }, 'Doğrudan hattan')]);
		via.value = w.main ? 'direct' : (w.via || (mq ? 'direct' : 'vpn'));
		if (w.main) via.disabled = true;
		const net = h('select', { 'change': ui.createHandlerFn(this, ev => this.warpSet(['warp', 'net', ev.target.value])) }, [
			h('option', { 'value': 'h3' }, 'UDP 443 (düşük ping)'), h('option', { 'value': 'h2' }, 'TCP 443 (UDP kesilen hatta)')]);
		net.value = w.net;
		const addr = h('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': w.addr_def || '162.159.199.4:443', 'spellcheck': 'false', 'autocomplete': 'off',
			'style': 'flex:1 1 150px;min-width:0;width:auto;max-width:100%;box-sizing:border-box', 'input': ev => { this.warpAddr = ev.target.value; } });
		addr.value = this.warpAddr != null ? this.warpAddr : (w.addr || '');
		const saveAddr = v => { addr.blur(); this.warpAddr = null; return this.warpSet(['warp', 'addr', v || 'auto']); };
		const sni = h('input', { 'type': 'text', 'class': 'cbi-input-text', 'placeholder': w.sni_def || 'cdn.openai.com', 'spellcheck': 'false', 'autocomplete': 'off',
			'style': 'flex:1 1 150px;min-width:0;width:auto;max-width:100%;box-sizing:border-box', 'input': ev => { this.warpSni = ev.target.value; } });
		sni.value = this.warpSni != null ? this.warpSni : (w.sni || '');
		const saveSni = v => { sni.blur(); this.warpSni = null; return this.warpSet(['warp', 'sni', v || 'auto']); };
		dom.content(this.elWarp, [
			h('h3', {}, 'Cloudflare WARP'),
			h('div', { 'class': 'ka-sub' }, 'Seçtiğin uygulamaların çıkışı Cloudflare WARP olur: site seni VPN sunucusunun değil Cloudflare\'in IP\'si olarak görür. Her uygulamanın yanındaki "WARP" düğmesiyle seçilir. WARP\'ı Aç\'ınca VPN sunucusu kapanır ve bağlantının tamamı (Direkt hariç) WARP\'tan gider.'),
			h('div', { 'class': 'ka-row' }, [
				h('div', {}, [h('b', {}, 'Durum'), h('span', { 'class': 'ka-tag' + (reg && w.enabled ? ' ka-on' : '') }, !reg ? 'Hesap yok' : (w.enabled ? 'Açık' : 'Kapalı'))]),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, !reg
					? [h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => this.warpRegister()) }, 'WARP hesabı oluştur')]
					: [mq && w.enabled ? h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => this.warpTest()) }, 'Test et') : '',
						h('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () => this.warpSet(['warp', w.enabled ? 'off' : 'on'])) }, w.enabled ? 'Kapat' : 'Aç'),
						h('button', { 'class': 'btn cbi-button cbi-button-negative', 'click': ui.createHandlerFn(this, () => this.warpSet(['warp', 'forget'])) }, 'Hesabı sil')])
			]),
			reg && w.enabled && w.can_main ? h('div', { 'class': 'ka-row' }, [
				h('div', {}, [h('b', {}, 'Ana çıkış (VPN sunucusuz)'), h('div', { 'class': 'ka-sub' }, 'WARP açıkken bağlantının tamamı (Direkt seçili olanlar hariç) WARP üzerinden çıkar; VPN sunucusu kullanılmaz. Kapatırsan bağlantı VPN sunucusuna döner. WARP bağlantısı SNI\'dan engelleniyorsa bağlantı türünü TCP 443 (h2) yap.')]),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [
					h('button', { 'class': 'btn cbi-button' + (w.main ? '' : ' cbi-button-action'), 'click': ui.createHandlerFn(this, () => this.warpSet(['warp', 'main', w.main ? 'off' : 'on'])) }, w.main ? 'Kapat' : 'Aç')
				])
			]) : '',
			w.main ? h('div', { 'class': 'ka-row' }, [
				h('div', {}, [h('b', {}, 'Hybrid (web Direkt + Zapret)'), h('div', { 'class': 'ka-sub' }, 'Açıkken TCP 80/443 (web) doğrudan hattan SNI Bypass/zapret ile çıkar; kalan TCP ve tüm UDP WARP\'tan gider (X28 rehberi). QUIC (UDP 443) LAN\'da reddedilir. Kapatırsan her şey WARP\'tan gider.')]),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [
					h('button', { 'class': 'btn cbi-button' + (w.hybrid ? '' : ' cbi-button-action'), 'click': ui.createHandlerFn(this, () => this.warpSet(['warp', 'hybrid', w.hybrid ? 'off' : 'on'])) }, w.hybrid ? 'Kapat' : 'Aç')
				])
			]) : '',
			reg ? h('div', { 'class': 'ka-row' }, [h('div', {}, ['WARP bağlantı yolu', w.main ? h('div', { 'class': 'ka-sub' }, 'Ana çıkış açıkken doğrudan hat kullanılır.') : '']), via]) : '',
			reg && mq ? h('div', { 'class': 'ka-row' }, [h('div', {}, 'WARP bağlantı türü'), net]) : '',
			reg && mq ? h('div', { 'class': 'ka-row' }, [
				h('div', {}, ['WARP adresi', h('div', { 'class': 'ka-sub' }, 'IP ya da IP:port. Boş bırakırsan otomatik.')]),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;flex:1 1 200px;min-width:0;max-width:min(460px,100%)' }, [addr,
					h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => saveAddr(addr.value.trim())) }, 'Kaydet'),
					w.addr ? h('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () => saveAddr('')) }, 'Otomatik') : '',
					h('button', { 'class': 'btn cbi-button', 'title': 'WARP adaylarını gerçek tünelle dener; Türkiye çıkışlı (IST/ADB) en düşük gecikmeli adresi seçer ve TCP 443 (h2) yapar.', 'click': ui.createHandlerFn(this, () => this.warpBest()) }, 'En iyi adresi bul')])
			]) : '',
			reg && mq ? h('div', { 'class': 'ka-row' }, [
				h('div', {}, ['WARP SNI (MASQUE)', h('div', { 'class': 'ka-sub' }, 'Cloudflare TLS el sıkışmasındaki ad. Varsayılan cdn.openai.com (operatör DPI whitelist\'i; X28 rehberi). "www.vodafone.com.tr" kullanma, bağlantıyı keser. Boş bırakıp Kaydet: varsayılana döner.')]),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap;flex:1 1 200px;min-width:0;max-width:min(460px,100%)' }, [sni,
					h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => saveSni(sni.value.trim())) }, 'Kaydet'),
					w.sni && w.sni !== w.sni_def ? h('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () => saveSni('')) }, 'Varsayılan') : ''])
			]) : '',
			reg && mq && w.enabled && this.warpRes ? this.warpResult(this.warpRes) : ''
		]);
	},

	// Ayar değişince eski test sonucu geçersizdir
	warpSet(args) { this.warpRes = null; return this.app(args); },

	warpTest() {
		return runJson(['warp', 'test', '--json']).then(r => {
			this.warpRes = (r && r.net) ? r : { ok: false };
			this.renderWarp(this.warp);
		});
	},

	// WARP uç noktalarına TCP 443 gecikmesini ölçtür, en iyisini adres olarak kaydet (X28 ping rehberi)
	warpBest() {
		ui.showModal('WARP adresleri ölçülüyor…', [h('p', {}, 'WARP adayları tünelle deneniyor (şehir ve gecikme); birkaç saniye sürer.')]);
		return runJson(['warp', 'best', '--json']).then(r => {
			ui.hideModal();
			if (!r || !r.best) { ui.addNotification(null, h('p', {}, 'Uygun WARP adresi bulunamadı'), 'error'); return this.refresh(); }
			const msg = 'En iyi WARP adresi: ' + r.best + (r.colo ? ' · ' + r.colo : '') + ' (' + r.ms + ' ms)' + (r.tr === false ? ' · Türkiye çıkışı bulunamadı' : '');
			ui.addNotification(null, h('p', {}, msg), 'info');
			this.warpAddr = null; this.warpRes = null;
			return this.refresh();
		}).catch(() => { ui.hideModal(); ui.addNotification(null, h('p', {}, 'Ölçüm başarısız'), 'error'); });
	},

	warpResult(r) {
		if (!r.ok) return h('div', { 'class': 'ka-row' }, [h('div', {}, [h('b', { 'style': 'color:#d23f3f' }, 'WARP bağlanamadı'),
			h('div', { 'class': 'ka-sub' }, r.why === 'noinet' ? 'Hattın VPN\'siz interneti yok. Doğrudan WARP bu hatta çalışmaz.'
				: r.why === 'blocked' ? 'İnternet var ama bu WARP adresine hattan ulaşılamıyor. Başka bir adres ya da port dene.'
				: r.why === 'tunnel' ? 'Tünel kurulamadı. Bağlantı türünü ya da adresi değiştirip yeniden dene.'
				: 'Test sonucu alınamadı. KediRay\'in çalıştığından emin olup yeniden dene.'),
			r.addr ? h('div', { 'class': 'ka-sub', 'style': 'overflow-wrap:anywhere' }, r.addr + (r.err ? ' · ' + r.err : '')) : ''])]);
		const diff = r.ms != null && r.direct_ms != null ? r.ms - r.direct_ms : null;
		return h('div', { 'class': 'ka-row' }, [
			h('div', {}, [
				h('b', {}, r.colo === 'IST' ? 'WARP çalışıyor · İstanbul' : 'WARP çalışıyor · ' + (r.colo || '?')),
				h('div', { 'class': 'ka-sub' }, r.colo === 'IST' ? 'Türkiye sunucusuna bağlısın.' : 'İstanbul (IST) değil. Şehri operatörün yönlendirmesi belirler, buradan seçilemez.')
			]),
			h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, [
				h('span', { 'class': 'ka-tag' }, 'WARP ' + (r.ms != null ? r.ms + ' ms' : '?')),
				h('span', { 'class': 'ka-tag' }, 'Direkt ' + (r.direct_ms != null ? r.direct_ms + ' ms' : '?')),
				diff !== null ? h('span', { 'class': 'ka-tag' + (diff <= 10 ? ' ka-on' : '') }, (diff > 0 ? '+' : '') + diff + ' ms') : ''
			])
		]);
	},

	warpRegister() {
		ui.showModal('WARP hesabı oluşturuluyor…', [h('p', { 'class': 'spinning' }, 'Cloudflare\'e kaydolunuyor, 30 sn kadar sürebilir')]);
		return run(['warp', 'register']).then(r => {
			ui.hideModal();
			if (r.code !== 0) ui.addNotification(null, h('p', {}, outOf(r) || 'Kayıt başarısız'), 'error');
			return this.refresh();
		});
	},

	renderSni(s) {
		const on = !!s.enabled, inst = !!s.installed, km = !!s.kmod;
		let txt = 'Kapalı', cls = 'ka-tag', note = '';
		if (on) {
			if (s.own) txt = 'Kendi modda kullanılmaz';
			else if (!inst) txt = 'Kurulu değil';
			else if (!km) txt = 'Çekirdek desteği yok';
			else if (s.active) { txt = 'Açık'; cls += ' ka-on'; }
			else txt = 'Etkin değil';
			if (!s.own) {
				if (!inst) note = 'nfqws ikilisi kurulu değil. "Kur" ile indir ya da SSH: kediray snibypass install';
				else if (!km) note = 'Çekirdekte NFQUEUE (nft queue) yok: kmod-nft-queue kurulmalı (opkg install kmod-nft-queue). VPN etkilenmez.';
				else if (s.active) note = 'Etkin arayüz: ' + (s.iface || '?') + ' · nfqws ' + (s.version || '?');
				else note = 'VPN ve WAN hazır olunca kendiliğinden başlar.';
			}
		}
		const btns = [];
		if (on && !s.own && !inst) btns.push(h('button', { 'class': 'btn cbi-button cbi-button-action', 'click': ui.createHandlerFn(this, () => this.sniInstall()) }, 'Kur'));
		btns.push(h('button', { 'class': 'btn cbi-button' + (on ? '' : ' cbi-button-action'), 'click': ui.createHandlerFn(this, () => this.app(['snibypass', on ? 'off' : 'on'])) }, on ? 'Kapat' : 'Aç'));
		dom.content(this.elSni, [
			h('h3', {}, 'SNI Bypass'),
			h('div', { 'class': 'ka-sub' }, 'Zapret (nfqws) ile DPI/SNI atlatma katmanı: yalnızca Direkt giden TLS/HTTP bağlantılarının ilk paketleri yanıltılır; VPN tüneline ve Parçala uygulamalarına dokunulmaz. Operatörün alan adına (SNI) göre engellediği sitelere doğrudan erişim içindir. WARP ana çıkışken WARP\'ın Cloudflare TLS bağlantısı da (mihomo, TCP 443) korunur.'),
			h('div', { 'class': 'ka-row' }, [
				h('div', {}, [h('b', {}, 'Durum'), h('span', { 'class': cls }, txt), note ? h('div', { 'class': 'ka-sub' }, note) : '']),
				h('div', { 'style': 'display:flex;gap:8px;flex-wrap:wrap' }, btns)
			])
		]);
	},

	// nfqws ikilisi eksikse arka planda indir (panel isteği zaman aşımına uğramasın; engine-bg deseni)
	sniInstall() {
		const out = h('pre', { 'style': 'max-height:220px;overflow:auto;white-space:pre-wrap;font-size:.85em' }, 'İndiriliyor…');
		const close = h('button', { 'class': 'btn', 'disabled': true, 'click': () => { ui.hideModal(); this.refresh(); } }, 'Kapat');
		ui.showModal('SNI Bypass kuruluyor…', [
			h('p', {}, 'Zapret nfqws indiriliyor ve çekirdek desteği denetleniyor. İşlem arka planda sürer.'),
			out, h('div', { 'class': 'right' }, close)
		]);
		let fails = 0;
		const poll1 = () => run(['snibypass', 'install-log']).then(r => {
			fails = 0;
			const lines = (r.stdout || '').split('\n'), st = lines.shift() || '';
			out.textContent = lines.join('\n').trim() || 'İndiriliyor…';
			out.scrollTop = out.scrollHeight;
			if (/^DONE/.test(st)) {
				const good = st === 'DONE 0';
				out.textContent += '\n\n' + (good ? 'Tamamlandı ✔' : 'Hata ile bitti — VPN etkilenmedi; sonra yeniden dene.');
				close.disabled = false;
				if (good) run(['snibypass', 'restart']).then(() => this.refresh()); else this.refresh();
			} else setTimeout(poll1, 2000);
		}).catch(() => { if (++fails < 10) setTimeout(poll1, 2500); else { close.disabled = false; } });
		return run(['snibypass', 'install-bg']).then(r => {
			if (r.code !== 0) { out.textContent = outOf(r) || 'Başlatılamadı'; close.disabled = false; return; }
			setTimeout(poll1, 1200);
		});
	},

	renderApps(apps) {
		const rows = apps.map(a => h('div', { 'class': 'ka-row', 'style': a.enabled ? '' : 'opacity:.55' }, [
			h('div', {}, [h('b', {}, a.name),
				h('div', { 'class': 'ka-sub' }, [a.ports ? 'port ' + a.ports : '', a.ips ? ' · ' + a.ips + ' IP bloğu' : '', a.domains ? ' · ' + a.domains + ' alan adı' : ''].join('').replace(/^ · /, ''))]),
			h('div', { 'style': 'display:flex;gap:8px;align-items:center;flex-wrap:wrap' }, [
				h('div', { 'class': 'ka-seg' }, [
					h('button', { 'title': 'VPN: Bu uygulamanın trafiği VPN tünelinden çıkar. Operatör ne yaptığını görmez, siteler seni VPN sunucusunun IP\'siyle görür. Tünel koparsa bağlantı da kopar.', 'class': a.route === 'vpn' ? 'a-vpn' : '', 'click': ui.createHandlerFn(this, () => a.route !== 'vpn' && this.app(['app', a.sec, 'vpn'])) }, 'VPN'),
					h('button', { 'title': 'Direkt: Tünele girmez, doğrudan hattan çıkar. En düşük ping; VPN yeniden başlasa bile bağlantı kopmaz. Siteler seni operatörün IP\'siyle görür (oyun ve görüntülü görüşme için uygun).', 'class': a.route === 'direct' ? 'a-dir' : '', 'click': ui.createHandlerFn(this, () => a.route !== 'direct' && this.app(['app', a.sec, 'direct'])) }, 'Direkt'),
					h('button', { 'title': 'Parçala: Direkt çıkar (VPN yok, ping düşük) ama TLS el sıkışması parçalanır; operatörün site adı (SNI) engelini aşabilir. IP\'n operatörün IP\'si kalır.', 'class': a.route === 'frag' ? 'a-frag' : '', 'click': ui.createHandlerFn(this, () => a.route !== 'frag' && this.app(['app', a.sec, 'frag'])) }, 'Parçala'),
					(this.warp && this.warp.registered) || a.route === 'warp' ? h('button', { 'title': 'WARP: Çıkış Cloudflare WARP ağından olur; siteler seni VPN sunucusunun değil Cloudflare\'in IP\'siyle görür. VPN sunucusunun IP\'sini engelleyen siteler için.', 'class': a.route === 'warp' ? 'a-warp' : '', 'click': ui.createHandlerFn(this, () => a.route !== 'warp' && this.app(['app', a.sec, 'warp'])) }, 'WARP') : ''
				]),
				h('button', { 'class': 'btn cbi-button' + (a.tunnel_dns ? ' cbi-button-action' : ''), 'title': a.tunnel_dns ? 'DNS: tünel: Bu uygulamanın alan adları tünel içinden çözülür; yanlış ya da engelli adres geliyorsa işe yarar. Tıkla: normale döndür.' : 'DNS: normal: Bu uygulamanın alan adları normal DNS ayarınla çözülür. Tıkla: tünel DNS\'ine al (Discord gibi DNS\'i bozulan uygulamalar için).',
					'click': ui.createHandlerFn(this, () => this.app(['app', a.sec, 'dns', a.tunnel_dns ? 'off' : 'on'])) }, a.tunnel_dns ? 'DNS: tünel ✔' : 'DNS: normal'),
				h('button', { 'class': 'btn cbi-button', 'title': 'Test: Bu uygulamanın şu an açık bağlantılarını ve her birinin gerçekte hangi yoldan (VPN / Direkt) gittiğini gösterir. Önce uygulamayı aç ve kullan.', 'click': ui.createHandlerFn(this, () => conns.show({ sec: a.sec, appName: a.name, title: a.name + ' testi' })) }, 'Test'),
				h('button', { 'class': 'btn cbi-button', 'title': 'Bir ad yaz (örn. discord.com): yönlendirici çözer, ilgili ve alt alan adlarını listeler, seçtiklerin bu uygulamaya eklenir. Uygulamanın bazı adresleri kurala girmiyorsa kullan.', 'click': ui.createHandlerFn(this, () => this.finder(a)) }, 'Alan adı bul'),
				h('button', { 'class': 'btn cbi-button', 'title': a.enabled ? 'Kapat: Bu uygulama kuralını geçici kapatır (silinmez); trafik genel kurala göre gider.' : 'Aç: Bu uygulama kuralını yeniden etkinleştirir.', 'click': ui.createHandlerFn(this, () => this.app(['app', a.sec, a.enabled ? 'off' : 'on'])) }, a.enabled ? 'Kapat' : 'Aç'),
				h('button', { 'class': 'btn cbi-button cbi-button-negative', 'title': 'Sil: Bu uygulama kuralını kalıcı olarak siler.', 'click': ui.createHandlerFn(this, () => this.delApp(a)) }, 'Sil')
			])
		]));
		const have = new Set(apps.map(a => (a.name || '').toLowerCase()));
		const chips = PRESETS.filter(p => !have.has(p.name.toLowerCase())).map(p =>
			h('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () => this.preset(p)) }, '+ ' + p.name));
		dom.content(this.elApps, [
			h('div', { 'style': 'display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap' }, [h('h3', { 'style': 'margin:0' }, 'Uygulamalar (' + apps.length + ')'),
				h('button', { 'class': 'btn cbi-button cbi-button-action', 'title': 'Tüm cihazların açık bağlantılarını ve gerçekte hangi yoldan gittiklerini gösterir; uygulama kuralına uymayanlar kırmızı işaretlenir.', 'click': ui.createHandlerFn(this, () => conns.show({ title: 'Bağlantı testi' })) }, 'Bağlantı testi')]),
			...rows,
			chips.length ? h('div', { 'class': 'ka-sub', 'style': 'margin-top:10px' }, 'Hazır uygulamalar:') : '',
			chips.length ? h('div', { 'class': 'ka-chips' }, chips) : '',
			h('div', { 'class': 'ka-sub', 'style': 'margin-top:8px' }, 'Direkt: çekirdekte bypass, VPN yeniden başlasa bile bağlantı kopmaz.')
		]);
	},

	async app(args) {
		const r = await run(args);
		if (r.code !== 0) ui.addNotification(null, h('p', {}, outOf(r) || 'İşlem başarısız'), 'error');
		return this.refresh();
	},

	delApp(a) {
		return new Promise(resolve => {
			ui.showModal(a.name + ' silinsin mi?', [
				h('p', {}, 'Bu uygulama kuralı kalıcı olarak silinir.'),
				h('div', { 'class': 'right' }, [
					h('button', { 'class': 'btn', 'click': () => { ui.hideModal(); resolve(); } }, 'Vazgeç'), ' ',
					h('button', { 'class': 'btn cbi-button cbi-button-negative', 'click': () => { ui.hideModal(); resolve(this.app(['app-del', a.sec])); } }, 'Sil')
				])
			]);
		});
	},

	// Alan adı bulucu: adı yaz -> yönlendirici çözer, ilgili/alt alan adlarını listeler -> seçilenler eklenir.
	// onAdd(seçilen alan adları dizisi) -> Promise
	finder(a, onAdd) {
		const inp = h('input', { 'type': 'text', 'placeholder': 'ör. discord.com', 'style': 'flex:1 1 auto;min-width:0;width:auto' });
		const res = h('div', { 'style': 'margin:6px 0 10px;max-height:min(300px,50vh);overflow:auto' });
		// Tümünü seç / Seçimi kaldır: yalnızca seçilebilir (çözülen, listede olmayan) satırlar
		const boxes = () => Array.from(res.querySelectorAll('input[type=checkbox]')).filter(c => !c.disabled);
		const add = h('button', { 'class': 'btn cbi-button cbi-button-positive', 'disabled': true });
		const all = h('button', { 'class': 'btn cbi-button', 'style': 'display:none' });
		const sync = () => {
			const b = boxes(), on = b.filter(c => c.checked).length;
			all.style.display = b.length ? '' : 'none';
			all.textContent = b.length && on === b.length ? 'Seçimi kaldır' : 'Tümünü seç';
			add.disabled = !on;
		};
		all.addEventListener('click', ev => {
			ev.preventDefault();
			const b = boxes(), to = !(b.length && b.every(c => c.checked));
			b.forEach(c => { c.checked = to; });
			sync();
		});
		res.addEventListener('change', sync);
		const have = new Set(a ? (a.domain_list || []).map(x => x.replace(/^domain:/, '')) : []);
		let found = [];
		const search = () => {
			const v = inp.value.trim();
			if (!v) return;
			res.textContent = 'Aranıyor…'; add.disabled = true; all.style.display = 'none';
			return run(['domain-find', v]).then(r => {
				if (r.code !== 0) { res.textContent = outOf(r) || 'Hata'; sync(); return; }
				found = (r.stdout || '').split('\n').map(l => l.split('\t')).filter(x => x[0]);
				const rows = found.map((f, i) => {
					const ok = f[1] !== 'yok';
					const cb = h('input', { 'type': 'checkbox', 'data-d': f[0] });
					cb.disabled = !ok || have.has(f[0]);
					cb.checked = ok && !have.has(f[0]) && (f[1] === 'ana' || f[1] === 'ilgili');
					return h('label', { 'style': 'display:flex;gap:8px;align-items:center;padding:3px 0' }, [cb, h('span', {}, f[0]),
						h('span', { 'class': 'ka-tag' }, have.has(f[0]) ? 'listede' : f[1] === 'ana' ? 'ana alan adı' : f[1] === 'ilgili' ? 'ilgili hizmet' : f[1] === 'yok' ? 'çözülemedi' : 'alt alan adı')]);
				});
				dom.content(res, rows.length ? rows : 'Sonuç yok');
				sync();
			});
		};
		add.textContent = 'Seçilenleri listeye ekle';
		add.addEventListener('click', ui.createHandlerFn(this, () => {
			const sel = Array.from(res.querySelectorAll('input[type=checkbox]')).filter(c => c.checked && !c.disabled).map(c => c.getAttribute('data-d'));
			ui.hideModal();
			// ana alan adı "domain:" ile eklenir: alt alan adlarının hepsini kapsar
			const base = sel.filter(d => !sel.some(o => o !== d && d.endsWith('.' + o)));
			return a ? this.addDomains(a, base) : onAdd(base);
		}));
		inp.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); search(); } });
		ui.showModal('Alan adı bul' + (a ? ' — ' + a.name : ''), [
			h('p', { 'class': 'ka-sub' }, 'Uygulamanın bilinen bir adresini yaz; ana alan adı, yaygın alt alan adları ve (biliniyorsa) ilgili hizmetlerin adları aranır. "domain:" kaydı alt alan adlarını da kapsar.'),
			h('div', { 'style': 'display:flex;gap:8px;align-items:stretch' }, [inp, h('button', { 'class': 'btn cbi-button cbi-button-action', 'style': 'flex:0 0 auto;white-space:nowrap;min-width:auto;width:auto', 'click': ui.createHandlerFn(this, search) }, 'Bul')]),
			h('div', { 'style': 'margin-top:10px' }, [all]),
			res,
			h('div', { 'class': 'right' }, [h('button', { 'class': 'btn', 'click': ui.hideModal }, 'Vazgeç'), ' ', add])
		]);
		inp.focus();
	},

	async addDomains(a, list) {
		for (const d of list) {
			const r = await run(['app', a.sec, 'add-domain', d]);
			if (r.code !== 0) ui.addNotification(null, h('p', {}, outOf(r) || 'Eklenemedi: ' + d), 'error');
		}
		return this.refresh();
	},

	preset(p) {
		return this.app(['app-add', p.name, p.route || 'vpn', p.ports || '', (p.domains || []).join(','), (p.ips || []).join(','), p.dns ? 'dns' : '', p.expand || '']);
	},

	buildAdd() {
		const name = h('input', { 'type': 'text', 'placeholder': 'Uygulama / oyun adı' });
		const route = h('select', {}, [h('option', { 'value': 'vpn' }, 'VPN'), h('option', { 'value': 'direct' }, 'Direkt'), h('option', { 'value': 'warp' }, 'WARP (Cloudflare)'), h('option', { 'value': 'frag' }, 'Direkt + TLS parçala (SNI engeli)')]);
		const ports = h('input', { 'type': 'text', 'placeholder': 'Portlar (boşlukla): 5222 11000-13999' });
		const doms = h('textarea', { 'rows': 3, 'placeholder': 'Alan adları (satır ya da virgülle): example.com, domain:foo.net, geosite:youtube' });
		const ips = h('textarea', { 'rows': 2, 'placeholder': 'IP / CIDR (satır ya da virgülle): 79.110.80.0/20' });
		const clean = s => s.value.split(/[\n,]+/).map(x => x.trim()).filter(x => x).join(',');
		const dns = h('input', { 'type': 'checkbox' });
		const find = h('button', { 'class': 'btn cbi-button', 'click': ui.createHandlerFn(this, () => this.finder(null, list => {
			const cur = clean(doms);
			doms.value = (cur ? cur + ',' : '') + list.map(d => 'domain:' + d).join(',');
		})) }, 'Alan adı bul…');
		const btn = h('button', { 'class': 'btn cbi-button cbi-button-positive', 'click': ui.createHandlerFn(this, () => {
			if (!name.value.trim()) { ui.addNotification(null, h('p', {}, 'Bir ad yaz.'), 'error'); return; }
			return this.app(['app-add', name.value.trim(), route.value, ports.value.trim(), clean(doms), clean(ips), dns.checked ? 'dns' : '']).then(() => {
				name.value = ports.value = doms.value = ips.value = ''; dns.checked = false;
			});
		}) }, 'Ekle');
		return h('div', { 'class': 'ka-card' }, [
			h('h3', {}, 'Yeni uygulama ekle'),
			h('div', { 'class': 'ka-form' }, [name, route, ports, doms, h('div', {}, find), ips,
				h('label', { 'style': 'display:flex;gap:8px;align-items:center' }, [dns, 'Alan adlarını tünel DNS\'iyle çöz (DNS\'i bozulan uygulamalar için)']),
				h('div', {}, btn)])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
