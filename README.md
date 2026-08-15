# VeriSanad (v0.15.0)

Bilingual (Arabic/English, full RTL) Chrome MV3 extension that helps readers see beyond the headline. After the user clicks **Analyze this page**, the extension runs a transparent, deterministic rule registry **on the device** and shows:

- a **local indicator** (prioritizes risk signals),
- a separate **page transparency** score,
- a **claim status** (verifiable claim present? compared to external evidence?),
- the strongest **reasons** behind the result,
- a concrete **next step** for verification.

It never sends page text to a server, never claims to prove a claim true or false, and needs no account, API key, or backend.

## Install (unpacked)

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select this folder.
3. Open any ordinary webpage, click the VeriSanad icon, then **Analyze this page**.

## Architecture

| File | Role |
|---|---|
| `offline-analyzer.js` | Deterministic on-device analyzer. Single source of truth: `GROUP_LABELS` + `RULE_DEFINITIONS`. Loadable by the MV3 service worker and by Node's test runner. |
| `extractor.js` | Extracts text/metadata already present in the tab (no network). |
| `service-worker.js` | MV3 background service worker. Claims each analysis job atomically and separates extraction/analysis/integrity error handling. |
| `popup.js` / `popup.html` / `popup.css` | Bilingual RTL UI. The analyze button disables immediately on click to prevent double-run races. |
| `surface-mode.js` | Minimal content-script entry for surface mode. |
| `test/offline-analyzer.test.js` | Automated unit tests for the analyzer (Node's built-in test runner). |
| `tools/e2e-browser-test.mjs` | Real-browser E2E harness: launches headless Chrome, runs the real `extractor.js` inside live pages (local demo + real websites), feeds the payloads to the real analyzer. |
| `demo/` | Local demo pages for live presentation: `clean-source.html`, `high-risk.html`, `spa.html`. |
| `package.json` | `npm test` (unit tests) entry point. |

## Tests

```sh
npm test
```

Unit tests cover the registry (41 rules / 6 groups), each of the five verdicts, confidence and score caps, and Arabic/English pressure-language detection.

Real-browser E2E (needs Chrome/Edge installed):

```sh
node tools/e2e-browser-test.mjs
```

It opens real pages (the local demo pages plus live websites such as Wikipedia and BBC), runs the actual extractor in the browser DOM, analyzes the extracted payloads, and validates the result contract (`schemaVersion`, `resultId`, `pageFingerprint`, `analysisType`, bilingual localization). Latest run: 6/6 pages extracted and analyzed successfully.

## Live demo

Serve the demo pages over HTTP, open them in Chrome, click the VeriSanad icon and analyze:

```sh
python -m http.server 8080
# open http://localhost:8080/demo/
```

- `clean-source.html` — a well-sourced article (author, date, structured metadata) → expected `LOW_LOCAL_CONCERN`.
- `high-risk.html` — sensational, pressuring page with no author/date → expected `POTENTIALLY_MISLEADING` (risk-capped).
- `spa.html` — client-side-rendered content, to show that JS-rendered pages are extracted fine.

## Rule registry

`GROUP_LABELS` in `offline-analyzer.js:17` defines the six inspection areas. `RULE_DEFINITIONS` (`offline-analyzer.js:29`) is the registry that dynamically counts rules — the marketed total of **41 rules** comes from this registry, never from hard-coded UI numbers.

| Group id | Label (EN / AR) | Rules |
|---|---|---|
| `source` | Source identity / هوية المصدر | 10 |
| `claim` | Claim clarity / وضوح الادعاء | 5 |
| `evidence` | Evidence transparency / شفافية الأدلة | 9 |
| `language` | Language and pressure / اللغة والضغط | 8 |
| `context` | Context and freshness / السياق والحداثة | 6 |
| `media` | Media context / سياق الوسائط | 3 |

Total: **41** rules. Counts are computed at runtime (`RULE_GROUPS`), so the table above is informational only.

## Methodology

The six inspection areas in `GROUP_LABELS` are aligned with the **three thematic areas** of the official UNESCO *Media and Information Literacy* curriculum:

> Grizzle, A., Wilson, C., Tuazon, R., et al. (2021). *Media and Information Literate Citizens: Think Critically, Click Wisely — Media & Information Literacy Curriculum for Educators and Learners*. UNESCO. ISBN 978-92-3-100448-3. Open access: `https://unesdoc.unesco.org/ark:/48223/pf0000377068`

The curriculum framework (Part 1) is built on three thematic areas:

1. **Knowledge and understanding** of information, media and digital communications for sustainable development, peace, and democratic discourse and social participation;
2. **Evaluation of content and related institutions**;
3. **Production and use of content**.

The VeriSanad areas map to these as follows:

- `source` → Thematic area 2, plus Module 1 (functions of content providers, pp. 56–87) and Module 3, Unit 3 *Evaluation of Academic and Scientific Information* (pp. 126–129), whose explicit criteria are author, publisher, place and date.
- `claim` → Thematic area 2 and Module 4, Unit 1 *Truth Matters* (p. 151): identifying a clear, verifiable claim is the precondition for critical evaluation.
- `evidence` → Thematic area 2 and the curriculum competency *Critically Evaluating Information and Information Sources*, and Module 3, Unit 4 (information-literacy stages, p. 129).
- `language` → Module 7 *How Media and Technology Influence Content* (p. 210), Unit 1 *Reading media and information texts* (p. 215), and Module 4 on misinformation techniques; Module 10 *Advertising* (p. 272) informs the promotional-pressure rules.
- `context` → Curriculum competency *Situating the Sociocultural Context of Information, Media, and Digital Content*, and Module 3, Unit 3's explicit criterion of how updated/recent information is (p. 126).
- `media` → Module 6 *Representation in Media and Information* (p. 190), Unit 2 *News settings and the power of the image* (p. 197).

The individual rules inside each area were formulated and hand-tested by the team to reflect practical patterns **within this framework** — they are not the output of a trained machine-learning model. Internal team reference: `../UNESCO_MIL_Mapping_Internal.md`.

## Honest boundaries

- The local indicator and page transparency are not a probability of the claim being true; a well-ranked page cannot cancel a strong risk signal.
- The extension does not compare the claim against external evidence and must never be described as a fact-check.
- Media context (image captions/alt text) and language-pressure checks are structural signals, not content adjudication.

## Privacy

Analysis starts only after the user clicks; page text stays inside the extension and is discarded after analysis. No previous-check history, account, payment, or API key. Manifest permissions: `activeTab`, `scripting`, `storage`, `sidePanel` (no network).
