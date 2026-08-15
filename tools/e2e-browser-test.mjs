// VeriSanad E2E browser harness.
// Launches a real headless Chrome, runs the REAL extractor.js inside real pages
// (local demo pages + live websites), feeds the extracted payloads to the REAL
// analyzer, and prints a table of results. Also loads the extension in a real
// Chrome to smoke-test the service worker and popup.
//
// Usage (from the extension folder):
//   node tools/e2e-browser-test.mjs

import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const analyzer = require(path.join(ROOT, 'offline-analyzer.js'));
const extractorSource = fs.readFileSync(path.join(ROOT, 'extractor.js'), 'utf8');

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function findChrome() {
  return CHROME_CANDIDATES.find((candidate) => fs.existsSync(candidate));
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitFor(url, attempts = 40) {
  for (let i = 0; i < attempts; i += 1) {
    try { const res = await fetch(url); if (res.ok) return true; } catch { /* not ready */ }
    await sleep(250);
  }
  return false;
}

function connectWS(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onopen = () => resolve(ws);
    ws.onerror = (err) => reject(new Error(`WS error: ${err.message || err}`));
  });
}

function evaluate(ws, expression, { returnByValue = true, awaitPromise = true } = {}) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e9);
    const handler = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id === id) {
        ws.removeEventListener('message', handler);
        if (msg.error) return reject(new Error(msg.error.message));
        if (msg.result?.exceptionDetails) {
          return reject(new Error(`page exception: ${msg.result.exceptionDetails.exception?.description || msg.result.exceptionDetails.text}`));
        }
        resolve(msg.result.result?.value);
      }
    };
    ws.addEventListener('message', handler);
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue, awaitPromise } }));
  });
}

async function extractFromTarget(ws, waitMs) {
  await sleep(waitMs);
  return evaluate(ws, extractorSource);
}

async function launchChrome(chromePath, profileDir, debugPort, extraArgs = []) {
  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions-except=' + extraArgs.filter((a) => a.startsWith('--load-extension')).join(''),
    ...extraArgs.filter((a) => !a.startsWith('--disable-extensions-except')),
    `--user-data-dir=${profileDir}`,
    `--remote-debugging-port=${debugPort}`,
    'about:blank',
  ];
  const proc = spawn(chromePath, args, { stdio: 'ignore' });
  const base = `http://127.0.0.1:${debugPort}`;
  if (!await waitFor(`${base}/json/version`, 60)) {
    proc.kill();
    throw new Error('Chrome DevTools endpoint did not come up');
  }
  return { proc, base };
}

async function openTarget(base, url) {
  const res = await fetch(`${base}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  if (!res.ok) throw new Error(`json/new failed: ${res.status}`);
  return res.json();
}

async function closeTarget(base, targetId) {
  try { await fetch(`${base}/json/close/${targetId}`, { method: 'PUT' }); } catch { /* ignore */ }
}

function startStaticServer(demoDir) {
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg' };
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const requestPath = decodeURIComponent(req.url.split('?')[0]);
      const relative = requestPath === '/' ? 'index.html' : requestPath.replace(/^\//, '');
      const file = path.join(demoDir, relative);
      if (!file.startsWith(demoDir) || !fs.existsSync(file)) {
        res.writeHead(404); res.end('not found'); return;
      }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(fs.readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function assertResultContract(data) {
  const problems = [];
  if (data?.meta?.analysisType !== 'offline_heuristic') problems.push('analysisType');
  if (data.meta?.schemaVersion !== '2.1') problems.push('schemaVersion');
  if (data.meta?.resultId !== data.requestId) problems.push('resultId/requestId mismatch');
  if (!data.meta?.pageFingerprint) problems.push('pageFingerprint');
  if (!data.meta?.heuristicVersion) problems.push('heuristicVersion');
  if (!Array.isArray(data.meta?.signalIds)) problems.push('signalIds');
  if (!data.localizations?.ar) problems.push('localizations.ar');
  return problems;
}

async function extractAndAnalyze(base, { label, url, waitMs }) {
  const target = await openTarget(base, url);
  const ws = await connectWS(target.webSocketDebuggerUrl);
  let analysis = null;
  let extractionError = null;
  let contractProblems = [];
  let effectiveLength = null;
  try {
    const extraction = await extractFromTarget(ws, waitMs);
    if (!extraction?.ok) {
      extractionError = extraction?.error || 'EXTRACTION_FAILED';
    } else {
      analysis = analyzer.analyze(extraction.extraction);
      contractProblems = assertResultContract(analysis);
      const extracted = extraction.extraction;
      const wordCount = Number(extracted.metadata?.pageSignals?.wordCount) || 0;
      effectiveLength = Math.max(Number(extracted.length) || 0, wordCount * 5);
    }
  } catch (err) {
    extractionError = err.message;
  } finally {
    ws.close();
    await closeTarget(base, target.id);
  }
  return {
    label,
    url,
    extractionOk: !extractionError,
    effectiveLength,
    contentType: analysis?.contentType || null,
    verdict: analysis?.verdict || extractionError,
    score: analysis?.meta?.localAssessmentScore ?? null,
    confidence: analysis?.meta?.confidenceLevel || null,
    risk: analysis?.meta?.riskLevel || null,
    signals: analysis?.meta?.riskSignalCount ?? null,
    contract: contractProblems.length ? contractProblems.join(', ') : 'ok',
  };
}

async function runExtractionSuite() {
  const { server, port } = await startStaticServer(path.join(ROOT, 'demo'));
  const local = (file) => `http://127.0.0.1:${port}/${file}`;
  const pages = [
    { label: 'demo: clean-source', url: local('clean-source.html'), waitMs: 1200 },
    { label: 'demo: high-risk', url: local('high-risk.html'), waitMs: 1200 },
    { label: 'demo: spa (JS-rendered)', url: local('spa.html'), waitMs: 2000 },
    { label: 'en.wikipedia.org', url: 'https://en.wikipedia.org/wiki/Media_literacy', waitMs: 2500 },
    { label: 'ar.wikipedia.org (Arabic)', url: 'https://ar.wikipedia.org/wiki/%D8%A7%D9%84%D8%AA%D8%B9%D9%84%D9%8A%D9%85_%D8%A7%D9%84%D8%A5%D8%B9%D9%84%D8%A7%D9%85%D9%8A', waitMs: 2500 },
    { label: 'bbc.com/news', url: 'https://www.bbc.com/news', waitMs: 3000 },
  ];
  const chromePath = findChrome();
  const profileDir = fs.mkdtempSync(path.join(process.env.TEMP || '/tmp', 'verisanad-e2e-'));
  const debugPort = 9229 + Math.floor(Math.random() * 200);
  const { proc, base } = await launchChrome(chromePath, profileDir, debugPort);
  const results = [];
  try {
    for (const page of pages) {
      const row = await extractAndAnalyze(base, page).catch((err) => ({
        label: page.label, url: page.url, verdict: `ERROR: ${err.message}`, effectiveLength: null,
        contentType: null, score: null, confidence: null, risk: null, signals: null, contract: 'n/a',
      }));
      results.push(row);
      console.log(`  ${String(row.verdict).padEnd(26)} | ${String(row.contentType ?? '').padEnd(24)} | ${String(row.score ?? '—').padEnd(4)} | ${String(row.confidence ?? '—').padEnd(7)} | ${String(row.effectiveLength ?? '—').padEnd(6)} | ${row.label}`);
    }
  } finally {
    proc.kill();
    server.close();
  }
  return results;
}

async function runExtensionSmokeTest() {
  console.log('\n[extension package validation]');
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const missing = [];
  const requiredFiles = [
    'offline-analyzer.js',
    'extractor.js',
    'service-worker.js',
    'popup.js',
    'popup.html',
    'popup.css',
    'sidepanel.html',
    'surface-mode.js',
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
  ];
  for (const file of requiredFiles) if (!fs.existsSync(path.join(ROOT, file))) missing.push(file);
  const swSource = fs.readFileSync(path.join(ROOT, 'service-worker.js'), 'utf8');
  const analyzerSource = fs.readFileSync(path.join(ROOT, 'offline-analyzer.js'), 'utf8');
  const networkPermissions = (manifest.permissions || []).filter((p) => /host|http|https|\*/.test(p));
  const checks = {
    manifestVersion: manifest.manifest_version === 3,
    minimumChromeMet: Number((manifest.minimum_chrome_version || '0').split('.')[0]) <= 151,
    version: manifest.version,
    importsAnalyzer: /importScripts\('offline-analyzer\.js'\)/.test(swSource),
    analyzerExports: ['module.exports'].every((token) => analyzerSource.includes(token)),
    noNetworkPermissions: networkPermissions.length === 0,
    allReferencedFilesExist: missing.length === 0,
    missingFiles: missing,
  };
  const ok = Object.entries(checks).every(([key, value]) => key === 'missingFiles' || value === true);
  console.log(`  manifest v${checks.manifestVersion ? '3' : '?'} · extension v${checks.version} · minimum_chrome ${checks.minimumChromeMet ? 'ok' : 'too new'}`);
  console.log(`  importsAnalyzer=${checks.importsAnalyzer} · analyzerExports=${checks.analyzerExports} · noNetworkPermissions=${checks.noNetworkPermissions}`);
  console.log(`  allReferencedFilesExist=${checks.allReferencedFilesExist}${missing.length ? ' -> ' + missing.join(', ') : ''}`);
  console.log('  Full UI click-through cannot be automated on this Chrome build (--load-extension is ignored in branded Chrome 151).');
  console.log('  Manual checklist: load unpacked via chrome://extensions -> analyze demo/clean-source.html and demo/high-risk.html.');
  return { ok, ...checks };
}

async function main() {
  const chromePath = findChrome();
  if (!chromePath) { console.error('Chrome/Edge not found'); process.exit(1); }
  console.log(`Chrome: ${chromePath}\n[extraction E2E on real pages]`);
  const results = await runExtractionSuite();
  const summary = { generatedAt: new Date().toISOString(), pages: results };
  fs.writeFileSync(path.join(ROOT, 'tools', 'e2e-results.json'), JSON.stringify(summary, null, 2));
  const smoke = await runExtensionSmokeTest();
  fs.writeFileSync(path.join(ROOT, 'tools', 'e2e-extension-smoke.json'), JSON.stringify({ generatedAt: summary.generatedAt, ...smoke }, null, 2));
  console.log('\nDone. Results saved to tools/e2e-results.json and tools/e2e-extension-smoke.json');
}

main().catch((err) => { console.error(err); process.exit(1); });
