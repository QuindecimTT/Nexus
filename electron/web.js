// Web search: which search page to use, and which browser opens it.
const fs = require('fs');
const path = require('path');

const ENGINES = {
  google: ['Google', 'https://www.google.com/search?q='], images: ['Google Images', 'https://www.google.com/search?udm=2&q='], youtube: ['YouTube', 'https://www.youtube.com/results?search_query='],
  brave: ['Brave Search', 'https://search.brave.com/search?q='], duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/?q='], bing: ['Bing', 'https://www.bing.com/search?q='], wikipedia: ['Wikipedia', 'https://en.wikipedia.org/w/index.php?search='],
};

/** Browsers found on this computer, as { id, name, path }. */
function browsers(env = process.env, exists = fs.existsSync) {
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  const known = [['brave', 'Brave', 'BraveSoftware/Brave-Browser/Application/brave.exe'], ['chrome', 'Chrome', 'Google/Chrome/Application/chrome.exe'], ['firefox', 'Firefox', 'Mozilla Firefox/firefox.exe'], ['edge', 'Edge', 'Microsoft/Edge/Application/msedge.exe'], ['vivaldi', 'Vivaldi', 'Vivaldi/Application/vivaldi.exe'], ['opera', 'Opera', 'Programs/Opera/opera.exe']];
  return known.flatMap(([id, name, tail]) => { const p = roots.map((r) => path.join(r, tail)).find((x) => exists(x)); return p ? [{ id, name, path: p }] : []; });
}

/** The address to open. A custom address may mark the spot for the words with %s, or just end where they go. */
function searchUrl(settings, words, engine) {
  const q = encodeURIComponent(String(words).trim());
  const base = (engine || settings.engine) === 'custom' ? settings.engineUrl.trim() : (ENGINES[engine || settings.engine] || ENGINES.google)[1];
  if (!/^https?:\/\/[^\s/]+/i.test(base)) throw new Error('The custom search address has to start with https://. You can change it in Settings, under Search.');
  return base.includes('%s') ? base.replaceAll('%s', q) : base + q;
}

/** 'auto' means Brave when it is installed, otherwise the Windows default (null). */
function pickBrowser(choice, found) {
  if (choice === 'default') return null;
  if (choice === 'auto') return found.find((b) => b.id === 'brave')?.path || null;
  return found.find((b) => b.id === choice)?.path || (path.isAbsolute(choice) ? choice : null);
}

module.exports = { ENGINES, browsers, searchUrl, pickBrowser };
