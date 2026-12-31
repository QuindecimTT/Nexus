// The heart next to a song of Spotify. Windows cannot like songs, so there are two ways. Without any setup Nexus presses Spotify's own
// shortcut in its window. Connected with an app id from Spotify, it asks Spotify itself, and then also knows what was liked before.
const { net, safeStorage } = require('electron');
const http = require('http'), crypto = require('crypto');

const PORT = 8888, WANTS = 'user-library-read user-library-modify user-read-currently-playing';
const songKey = (m) => `${m.title || ''}|${m.artist || ''}`.toLowerCase();
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), b64 = (b) => b.toString('base64url');

class Spotify {
  constructor({ n, win32 }) { Object.assign(this, { n, win32 }); this.TEST = n.TEST; const t = this.TEST && process.env.NEXUS_TEST_SPOTIFY; this.accounts = t || 'https://accounts.spotify.com'; this.web = t || 'https://api.spotify.com'; this.song = null; this.access = null; }
  get mine() { return this.n.store.data.spotify; }
  hide(text) { if (safeStorage.isEncryptionAvailable()) return 'e:' + safeStorage.encryptString(text).toString('base64'); if (this.TEST) return 'p:' + text; throw new Error('Windows cannot keep the sign-in safe on this account.'); }
  show(text) { return text.startsWith('e:') ? safeStorage.decryptString(Buffer.from(text.slice(2), 'base64')) : text.slice(2); }

  /** What the heart next to this song looks like. Spotify is asked once per song, and the answer is there the next time. */
  about(m) {
    if (!/spotify/i.test(m.app || '') || !m.title) return null;
    const key = songKey(m); if (!this.mine?.token) return { on: this.n.store.data.liked.includes(key), sure: false };
    if (this.song?.key !== key) this.song = { key, uri: null, on: false, tries: 0, next: 0 };
    const s = this.song; if (!s.uri && s.tries < 5 && Date.now() > s.next) { s.tries++; s.next = Date.now() + 5000; this.find(s, m).catch((e) => { this.trouble = e.message; }); }
    return { on: s.on, sure: !!s.uri };
  }
  async find(s, m) {
    const now = await this.call('GET', '/v1/me/player/currently-playing'), t = now?.item; if (!t?.uri || t.name.toLowerCase() !== m.title.toLowerCase()) return; // Spotify can be a moment behind
    const [on] = await this.call('GET', '/v1/me/library/contains?uris=' + encodeURIComponent(t.uri)); s.on = !!on; s.uri = t.uri;
  }
  async like(m) {
    if (!/spotify/i.test(m?.app || '')) throw new Error('Only songs in Spotify can be liked from here.');
    const key = songKey(m), s = this.song;
    if (this.mine?.token) {
      if (s?.key === key && !s.uri) await this.find(s, m); if (s?.key !== key || !s.uri) throw new Error('Spotify does not say which song this is yet. Try again in a moment.');
      await this.call(s.on ? 'DELETE' : 'PUT', '/v1/me/library?uris=' + encodeURIComponent(s.uri)); s.on = !s.on; return { on: s.on, sure: true };
    }
    await this.press(); const l = this.n.store.data.liked, on = !l.includes(key); this.n.store.quietly((d) => { d.liked = on ? [key, ...l].slice(0, 800) : l.filter((x) => x !== key); }); return { on, sure: false };
  }
  /** Alt+Shift+B is Like in Spotify. Its window comes forward for a moment and goes back to how it was. */
  async press() {
    if (this.TEST && !this.win32) { global.nexusTest.liked = (global.nexusTest.liked || 0) + 1; return; }
    const w = this.n.openWindows().find((x) => /\\spotify\.exe$/i.test(x.exe)), k = this.win32; if (!w) throw new Error('Open the window of Spotify once, or connect Spotify under Settings > General.');
    const before = k.frontId(); k.activate(w.id); for (let i = 0; i < 30 && k.frontId() !== w.id; i++) await sleep(40);
    if (k.frontId() !== w.id) throw new Error('Windows did not let Nexus reach Spotify. Try again.');
    await sleep(w.min ? 450 : 140); if (k.frontId() === w.id) k.chord([0x12, 0x10, 0x42]); await sleep(200);
    if (w.min) k.minimize(w.id); if (before && before !== '0' && before !== w.id) k.focus(before);
  }

  // ───────────── the sign-in, as Spotify describes it for programs that cannot keep a secret
  async token(form) {
    const r = await net.fetch(this.accounts + '/api/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString(), signal: AbortSignal.timeout(15000) }), j = await r.json().catch(() => ({}));
    if (!r.ok) { if (j.error === 'invalid_grant' && form.grant_type === 'refresh_token') this.n.store.update((d) => { if (d.spotify) d.spotify.token = null; }); throw new Error(j.error === 'invalid_client' ? 'Spotify does not know that Client ID.' : 'Spotify wants you to connect again, under Settings > General.'); }
    this.access = { token: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 }; return j;
  }
  async call(method, path, again) {
    const mine = this.mine;
    if (!this.access || Date.now() > this.access.until) { this.fresh ||= this.token({ grant_type: 'refresh_token', refresh_token: this.show(mine.token), client_id: mine.client }).then((j) => { if (j.refresh_token) this.n.store.update((d) => { if (d.spotify) d.spotify.token = this.hide(j.refresh_token); }); }).finally(() => { this.fresh = null; }); await this.fresh; }
    const r = await net.fetch(this.web + path, { method, headers: { authorization: 'Bearer ' + this.access.token }, signal: AbortSignal.timeout(12000) });
    if (r.status === 401 && !again) { this.access = null; return this.call(method, path, true); }
    if (r.status === 429) throw new Error('Spotify asks for a short break. Try again in a minute.'); if (r.status === 403) throw new Error('Spotify did not allow that. The account that made the app needs Premium.'); if (!r.ok) throw new Error('Spotify did not answer.');
    const t = await r.text(); return t && /json/.test(r.headers.get('content-type') || '') ? JSON.parse(t) : null;
  }
  async connect(client) {
    client = String(client || '').trim(); if (!/^[0-9a-z]{32}$/i.test(client)) throw new Error('A Client ID has 32 letters and numbers.');
    this.server?.close(); const verifier = b64(crypto.randomBytes(48)), state = b64(crypto.randomBytes(12)); let done;
    const code = new Promise((ok, no) => { done = { ok, no }; }), server = this.server = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://127.0.0.1'); if (u.pathname !== '/callback' || u.searchParams.get('state') !== state) { r.statusCode = 404; return r.end(); }
      const c = u.searchParams.get('code'); r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(`<!doctype html><title>Nexus</title><body style="background:#07090f;color:#fff;font:600 24px system-ui;display:grid;place-items:center;height:95vh">${c ? 'Spotify is connected. You can close this tab.' : 'Spotify was not connected. You can close this tab.'}`);
      c ? done.ok(c) : done.no(new Error('Spotify was not connected.'));
    });
    const listen = (port) => new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', () => { server.removeListener('error', no); ok(server.address().port); }); });
    const port = await listen(this.TEST ? 0 : PORT).catch(() => listen(0)), back = `http://127.0.0.1:${port}/callback`, late = setTimeout(() => done.no(new Error('That took too long. Try again.')), 300000); server.on('close', () => done.no(new Error('Started again.')));
    code.catch(() => {});
    try {
      await this.n.openWeb(`${this.accounts}/authorize?` + new URLSearchParams({ client_id: client, response_type: 'code', redirect_uri: back, scope: WANTS, state, code_challenge_method: 'S256', code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()) }));
      const j = await this.token({ grant_type: 'authorization_code', code: await code, redirect_uri: back, client_id: client, code_verifier: verifier });
      this.n.store.update((d) => { d.spotify = { client, token: this.hide(j.refresh_token) }; }); this.song = null;
    } finally { clearTimeout(late); server.close(); server.closeAllConnections?.(); }
  }
}
module.exports = { Spotify, songKey };
