// "Search for updates": looks at the newest GitHub release, and only when asked.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const REPO = 'QuindecimTT/Nexus';
const PAGE = `https://github.com/${REPO}/releases`;

const parts = (v) => String(v).trim().replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
function isNewer(a, b) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

const sum = (f) => new Promise((ok) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('error', () => ok(null)).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))); });

class Updater {
  constructor({ version, dir, fetch, onChange = () => {}, api = 'https://api.github.com', downloads = `https://github.com/${REPO}/releases/download/` }) {
    Object.assign(this, { version, dir, fetch, onChange, api, downloads });
    this.state = { status: 'idle' };
  }

  set(state) { this.state = state; this.onChange(state); return state; }

  async check() {
    if (['checking', 'downloading'].includes(this.state.status)) return this.state;
    this.set({ status: 'checking' });
    try {
      const r = await this.fetch(`${this.api}/repos/${REPO}/releases/latest`, { headers: { accept: 'application/vnd.github+json' }, cache: 'no-store', signal: AbortSignal.timeout(20000) });
      if (r.status === 404) return this.set({ status: 'none' });
      if (r.status === 403 || r.status === 429) throw new Error('GitHub is busy right now. Try again in an hour.');
      if (!r.ok) throw new Error(`GitHub answered with an error (${r.status}). Try again later.`);
      const rel = await r.json();
      if (!isNewer(rel.tag_name, this.version)) return this.set({ status: 'current' });
      const file = (rel.assets || []).find((a) => /^Nexus-Setup-[\w.-]+\.exe$/.test(a.name) && a.browser_download_url?.startsWith(this.downloads));
      const sha = /^sha256:([0-9a-f]{64})$/i.exec(file?.digest || '')?.[1]?.toLowerCase();
      // Without a checksum the download could not be verified, so the release page is offered instead.
      this.file = file && sha ? { name: file.name, url: file.browser_download_url, size: file.size, sha } : null;
      return this.set({ status: 'available', version: String(rel.tag_name).replace(/^v/i, ''), notes: String(rel.body || '').slice(0, 4000), size: file?.size || 0, canInstall: !!this.file });
    } catch (e) {
      const offline = e.name === 'TimeoutError' || /net::|fetch failed/i.test(e.message);
      return this.set({ status: 'error', message: offline ? 'Nexus could not reach GitHub. Check your internet connection.' : e.message });
    }
  }

  /**
   * Several pieces at once, each over a connection of its own (`lane`), because a single connection to GitHub is often much slower than the line.
   * One that falls far behind the others is swapped for a new one, more are added while all of them are slow, and a piece that breaks carries on from where it was.
   */
  async pieces(file, h, got, count = file.size > 8e6 ? 6 : 1) {
    const stop = new AbortController(), chunk = count === 1 ? file.size : this.chunk || 5e6, pace = this.pace || 2500, open = new Set(), jobs = [];
    let next = 0, lanes = 0, swaps = 0, direct = '';
    const piece = async (from, to, me) => {
      for (let at = from, tries = 0; at < to;) {
        const quiet = new AbortController(), wake = () => { clearTimeout(timer); timer = setTimeout(() => quiet.abort(), this.patience || 20000); }, url = direct || file.url;
        let timer; wake(); me.swap = () => { me.swapped = true; quiet.abort(); };
        try {
          const r = await this.fetch(url, { cache: 'no-store', signal: AbortSignal.any([quiet.signal, stop.signal]), headers: { range: `bytes=${at}-${to - 1}` } }, me.lane);
          if (direct && url === direct && r.status >= 400) { direct = ''; throw new Error(`The download failed (${r.status}).`); } // the address GitHub gave has run out
          if (r.status !== 206 && !(r.status === 200 && count === 1)) throw Object.assign(new Error(`The download failed (${r.status}).`), { fatal: r.status === 200 || (r.status >= 400 && r.status < 500) });
          if (r.status === 200 && at) { got(-at); at = 0; }
          if (r.status === 206 && /^https:/.test(r.url)) direct = r.url;
          for await (const part0 of r.body) {
            wake();
            const part = part0.length > to - at ? part0.subarray(0, to - at) : part0;
            await h.write(part, 0, part.length, at); at += part.length; me.bytes += part.length; got(part.length); tries = 0;
            if (at >= to) break;
          }
          if (at < to) throw new Error('terminated');
        } catch (e) {
          if (stop.signal.aborted) throw e;
          if (me.swapped) { me.swapped = false; me.lane = ++lanes; me.bytes = 0; me.since = Date.now(); continue; }
          if (e.fatal || ++tries > 4) throw quiet.signal.aborted ? new Error('terminated') : e;
          me.lane = ++lanes; await new Promise((ok) => setTimeout(ok, 500 * tries));
        } finally { clearTimeout(timer); me.swap = null; }
      }
    };
    const work = async () => {
      const me = { lane: ++lanes, bytes: 0, since: Date.now() }; open.add(me);
      try { while (next < file.size) { const from = next; next = Math.min(file.size, from + chunk); await piece(from, next, me); } } catch (e) { stop.abort(); throw e; } finally { open.delete(me); }
    };
    const watch = count === 1 ? null : setInterval(() => {
      const now = Date.now(), all = [...open].filter((x) => now - x.since >= pace * .8).map((x) => ({ x, speed: x.bytes / (now - x.since) * 1000 })), best = Math.max(0, ...all.map((a) => a.speed)), sum = all.reduce((n, a) => n + a.speed, 0);
      for (const { x, speed } of all) { if (speed < best / 4 && x.swap && swaps < 12) { swaps++; x.swap(); } else { x.bytes = 0; x.since = now; } }
      if (all.length && sum < 3e6 && open.size < 12 && next < file.size) for (let i = 0; i < 2; i++) jobs.push(work());
    }, pace);
    for (let i = 0; i < count; i++) jobs.push(work());
    try { for (let i = 0; i < jobs.length; i++) await jobs[i]; } catch (e) {
      stop.abort(); const why = (await Promise.allSettled(jobs)).map((x) => x.reason).filter(Boolean).find((x) => x.name !== 'AbortError') || e;
      // A server that ignores pieces sends everything each time, so it is asked once.
      if (count > 1 && /\(200\)/.test(why.message)) { got(-Infinity); return this.pieces(file, h, got, 1); }
      throw why;
    } finally { clearInterval(watch); }
  }

  /** Download the installer and check it against GitHub's checksum. Resolves to its path. */
  async download() {
    const { file, state } = this;
    if (state.status !== 'available' || !file) throw new Error('Search for updates first.');
    const out = path.join(this.dir, file.name), tmp = out + '.part';
    let h;
    // Already here from an earlier try, and still exactly the published file: no need to download it again.
    if (await sum(out) === file.sha) { this.set({ ...state, status: 'ready' }); return out; }
    try {
      this.set({ ...state, status: 'downloading', done: 0 });
      fs.rmSync(this.dir, { recursive: true, force: true });
      fs.mkdirSync(this.dir, { recursive: true });
      let done = 0, told = 0; const seen = [];
      h = await fs.promises.open(tmp, 'wx');
      const got = (n) => { done = Math.max(0, done + n); if (Date.now() - told > 200) { told = Date.now(); seen.push([told, done]); while (seen.length > 20) seen.shift(); const [t0, d0] = seen[0]; this.set({ ...state, status: 'downloading', done: Math.min(1, done / file.size), speed: told > t0 ? Math.max(0, (done - d0) / (told - t0) * 1000) : 0 }); } };
      await this.pieces(file, h, got);
      await h.close(); h = null;
      if (fs.statSync(tmp).size !== file.size || await sum(tmp) !== file.sha) throw new Error('The download did not match the file on GitHub, so it was thrown away. Try again.');
      fs.renameSync(tmp, out);
      this.set({ ...state, status: 'ready' });
      return out;
    } catch (e) {
      await h?.close().catch(() => {});
      fs.rmSync(tmp, { force: true });
      this.set(state);
      throw /net::|fetch failed|terminated/i.test(e.message) ? new Error('The download was interrupted. Try again.') : e;
    }
  }
}

/** Windows may scan the setup for a while before it appears. Nexus does not wait for that: a small helper opens the setup, and the setup waits for Nexus to be gone. */
async function openSetup(file, more = '') {
  const helper = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"start "" "${file}" /UPDATE ${more}"`], { detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true });
  await new Promise((ok, no) => { helper.once('spawn', ok); helper.once('error', no); });
  helper.unref();
}

module.exports = { Updater, openSetup, isNewer, PAGE };
