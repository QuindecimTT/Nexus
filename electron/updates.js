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
      const r = await this.fetch(file.url, { cache: 'no-store' });
      if (!r.ok) throw new Error(`The download failed (${r.status}).`);
      const hash = crypto.createHash('sha256');
      let done = 0, told = 0;
      h = await fs.promises.open(tmp, 'wx');
      for await (const chunk of r.body) {
        done += chunk.length;
        if (done > file.size) break;
        hash.update(chunk);
        await h.writeFile(chunk);
        if (Date.now() - told > 200) { told = Date.now(); this.set({ ...state, status: 'downloading', done: done / file.size }); }
      }
      await h.close(); h = null;
      if (done !== file.size || hash.digest('hex') !== file.sha) throw new Error('The download did not match the file on GitHub, so it was thrown away. Try again.');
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
