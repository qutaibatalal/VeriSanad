importScripts('offline-analyzer.js');

// VeriSanad service worker: extraction relay + background analysis jobs.
// Settings persist locally, but page results and technical events live only in
// chrome.storage.session and are consumed after display. A one-time Side Panel
// handoff also uses session storage and is removed as soon as the panel reads it.

const JOBS_KEY = 'verisanadSessionJobs';
const LEGACY_LOCAL_KEYS = [
  'verisanadResults',
  'verisanadJobs',
  'verisanadLastUrl',
  'verisanadDebugLog',
];
const JOBS_MAX = 12;
const JOB_TTL_MS = 60 * 60 * 1000;
let storageQueue = Promise.resolve();

function withStorageLock(operation) {
  const next = storageQueue.then(operation, operation);
  storageQueue = next.catch(() => {});
  return next;
}

async function purgeLegacyPersistentResults() {
  await chrome.storage.local.remove(LEGACY_LOCAL_KEYS);
}

async function resetSidePanels() {
  if (!chrome.sidePanel?.setOptions) return;
  await chrome.sidePanel.setOptions({ enabled: false }).catch(() => {});
  const tabs = await chrome.tabs.query({}).catch(() => []);
  await Promise.all(tabs
    .filter((tab) => Number.isInteger(tab.id))
    .map((tab) => chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {})));
}

async function initializeRuntime() {
  await Promise.all([purgeLegacyPersistentResults(), resetSidePanels()]);
}

chrome.runtime.onInstalled.addListener(() => initializeRuntime().catch(() => {}));
chrome.runtime.onStartup.addListener(() => initializeRuntime().catch(() => {}));
purgeLegacyPersistentResults().catch(() => {});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'VERISANAD_EXTRACT') {
    handleExtraction(message.tabId)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (message?.type === 'VERISANAD_ANALYZE') {
    startAnalysis(message.job)
      .then(sendResponse)
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }
  if (message?.type === 'VERISANAD_CONSUME') {
    clearJob(message.url).then(() => sendResponse({ ok: true })).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (message?.type === 'VERISANAD_CLOSE_PANEL') {
    closeSidePanel(message.tabId).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  return false;
});

async function closeSidePanel(tabId) {
  if (!Number.isInteger(tabId) || !chrome.sidePanel?.close || !chrome.sidePanel?.setOptions) return { ok: false };
  await chrome.sidePanel.close({ tabId }).catch(() => {});
  await chrome.sidePanel.setOptions({ tabId, enabled: false }).catch(() => {});
  return { ok: true };
}

async function handleExtraction(tabId) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    files: ['extractor.js'],
  });
  if (!result?.ok) return { ok: false, error: result?.error || 'EXTRACTION_FAILED' };
  return { ok: true, extraction: result.extraction };
}

async function readJobs() {
  const stored = await chrome.storage.session.get(JOBS_KEY);
  return stored[JOBS_KEY] && typeof stored[JOBS_KEY] === 'object' ? stored[JOBS_KEY] : {};
}

async function setJob(url, patch) {
  return withStorageLock(async () => {
    const jobs = await readJobs();
    jobs[url] = { ...jobs[url], ...patch, updatedAt: Date.now() };
    for (const [key, job] of Object.entries(jobs)) {
      if (job.status !== 'running' && Date.now() - (job.updatedAt || 0) > JOB_TTL_MS) delete jobs[key];
    }
    const entries = Object.entries(jobs).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    for (const [key, job] of entries.slice(JOBS_MAX)) if (job.status !== 'running') delete jobs[key];
    await chrome.storage.session.set({ [JOBS_KEY]: jobs });
  });
}

async function clearJob(url) {
  if (!url) return;
  return withStorageLock(async () => {
    const jobs = await readJobs();
    delete jobs[url];
    await chrome.storage.session.set({ [JOBS_KEY]: jobs });
  });
}

async function runJobExclusive(url, tabId, title) {
  return withStorageLock(async () => {
    const jobs = await readJobs();
    if (jobs[url]?.status === 'running') return false;
    jobs[url] = { ...jobs[url], status: 'running', tabId, title: String(title || '').slice(0, 300) };
    const entries = Object.entries(jobs).sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
    for (const [key, job] of entries) {
      if (key !== url && job.status !== 'running' && Date.now() - (job.updatedAt || 0) > JOB_TTL_MS) delete jobs[key];
    }
    for (const [key, job] of entries.slice(JOBS_MAX)) if (key !== url && job.status !== 'running') delete jobs[key];
    jobs[url].updatedAt = Date.now();
    await chrome.storage.session.set({ [JOBS_KEY]: jobs });
    return true;
  });
}

function assertResultIntegrity(data) {
  if (!data?.meta) throw Object.assign(new Error('missing result metadata'), { code: 'INTEGRITY_CHECK_FAILED' });
  if (data.meta.analysisType !== 'offline_heuristic') {
    throw Object.assign(new Error('on-device result contract mismatch'), { code: 'INTEGRITY_CHECK_FAILED' });
  }
  if (data.meta.schemaVersion !== '2.1' || data.meta.resultId !== data.requestId || !data.meta.pageFingerprint) {
    throw Object.assign(new Error('traceable result contract mismatch'), { code: 'INTEGRITY_CHECK_FAILED' });
  }
}

async function startAnalysis(job) {
  const { url, tabId, title } = job || {};
  if (!url || !tabId) return { ok: false, error: 'BAD_JOB' };

  const claimed = await runJobExclusive(url, tabId, title);
  if (!claimed) return { ok: true, already: true };
  const totalStartedAt = performance.now();

  try {
    const extractionStartedAt = performance.now();
    const ext = await handleExtraction(tabId);
    if (!ext.ok) throw Object.assign(new Error('extraction failed'), { code: 'EXTRACTION_FAILED' });
    const extraction = ext.extraction;
    const extractionMs = Math.round(performance.now() - extractionStartedAt);
    const requestStartedAt = performance.now();
    let data;
    try {
      data = globalThis.VeriSanadOfflineAnalyzer.analyze(extraction);
    } catch (err) {
      throw Object.assign(
        new Error(`analyzer threw: ${err?.message || err}`),
        { code: 'LOCAL_ANALYSIS_FAILED', cause: err },
      );
    }
    try {
      assertResultIntegrity(data);
    } catch (err) {
      throw Object.assign(
        new Error(`result integrity check failed: ${err?.message || err}`),
        { code: 'INTEGRITY_CHECK_FAILED', cause: err },
      );
    }
    data.meta.clientTimings = {
      extractionMs,
      requestMs: Math.round(performance.now() - requestStartedAt),
      totalMs: Math.round(performance.now() - totalStartedAt),
    };
    await setJob(url, { status: 'done', result: data });
    return { ok: true, result: data };
  } catch (err) {
    const code = err.code || 'LOCAL_ANALYSIS_FAILED';
    await setJob(url, { status: 'error', error: code });
    return { ok: false, error: code };
  }
}
