'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const analyzer = require('../offline-analyzer.js');
const { analyze } = analyzer;

const ALLOWED_SEVERITIES = new Set(['info', 'moderate', 'strong', 'critical']);
const ALLOWED_DIMENSIONS = new Set(['structure', 'risk']);
const EXPECTED_GROUP_COUNTS = { source: 10, claim: 5, evidence: 9, language: 8, context: 6, media: 3 };

function extraction(overrides = {}) {
  return {
    mode: 'page',
    url: 'https://example.org/article/12345',
    title: 'Default page title',
    mainText: 'Default body text with enough words to read.',
    metadata: {},
    ...overrides,
  };
}

function analyzeExtraction(overrides = {}) {
  return analyze(extraction(overrides));
}

test('registry: 41 rules across six expected groups', () => {
  assert.equal(analyzer.CHECK_COUNT, 41);
  assert.equal(analyzer.RULE_DEFINITIONS.length, 41);
  const groups = analyzer.RULE_GROUPS;
  assert.equal(groups.length, 6);
  const counts = Object.fromEntries(groups.map((g) => [g.id, g.checks]));
  assert.deepEqual(counts, EXPECTED_GROUP_COUNTS);
  assert.equal(groups.reduce((sum, g) => sum + g.checks, 0), 41);
});

test('registry: ids are unique and every field is well-formed', () => {
  const ids = analyzer.RULE_DEFINITIONS.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'rule ids must be unique');
  const groupIds = new Set(analyzer.RULE_GROUPS.map((g) => g.id));
  for (const rule of analyzer.RULE_DEFINITIONS) {
    assert.ok(rule.id.length > 0);
    assert.ok(groupIds.has(rule.group), `unknown group ${rule.group} for ${rule.id}`);
    assert.ok(ALLOWED_DIMENSIONS.has(rule.dimension), `bad dimension ${rule.dimension} for ${rule.id}`);
    assert.ok(ALLOWED_SEVERITIES.has(rule.severity), `bad severity ${rule.severity} for ${rule.id}`);
  }
  for (const group of analyzer.RULE_GROUPS) {
    assert.ok(group.en && group.ar, `group ${group.id} needs bilingual labels`);
  }
});

test('clean, well-sourced factual page is LOW_LOCAL_CONCERN with high confidence', () => {
  const body = [
    'The Ministry of Energy announces its new national solar policy for 2027.',
    'The policy increases the target share of solar electricity from twenty to thirty-five percent by the end of the decade.',
    'The announcement follows a two-year consultation with universities, utilities, and regional authorities.',
    'According to the report, the new framework simplifies the permitting process for rooftop installations on residential buildings.',
    'The report also describes a separate fund to support low-income households that want to install solar panels.',
    'Projections in the document were prepared by the ministry research unit and reviewed by an independent expert panel.',
    'The document does not commit to any specific subsidy amount and notes that final figures depend on annual budgets.',
    'Several regional governments have already announced pilot projects aligned with the new policy targets.',
    'Analysts quoted in the report said the permitting reform is the most concrete change in the document.',
    'The full policy text is published on the ministry website together with the underlying technical studies.',
    'Reaction from civil society groups has been generally positive, with some requests for stronger grid investment.',
    'The ministry said it will publish an implementation timeline before the end of the year.',
    'Researchers from two universities contributed background studies on solar capacity and grid stability.',
    'The document emphasizes that distributed generation requires coordinated investment in storage and transmission.',
    'This announcement is one of several energy reforms expected during the current legislative session.',
    'Public comments on the draft will be collected through a dedicated online consultation portal.',
    'The final implementation plan is expected to be presented to the regional energy forum in early autumn.',
  ].join(' ');

  const result = analyzeExtraction({
    url: 'https://example.org/solar-2027',
    title: 'Ministry of Energy announces new solar policy for 2027',
    mainText: body,
    metadata: {
      author: 'Sara Ahmed',
      publishedTime: '2026-08-01',
      canonicalUrl: 'https://example.org/solar-policy-2027',
      language: 'en',
      pageSignals: {
        wordCount: body.split(/\s+/).length,
        paragraphCount: 15,
        externalLinkCount: 6,
        externalDomainCount: 3,
        citationLinkCount: 4,
        quoteCount: 1,
        hasArticleSchema: true,
        hasReferencesSection: true,
      },
    },
  });

  assert.equal(result.verdict, 'LOW_LOCAL_CONCERN');
  assert.equal(result.contentType, 'factual_news');
  assert.equal(result.meta.confidenceLevel, 'high');
  assert.equal(result.meta.riskLevel, 'low');
  assert.equal(result.meta.cappedByRisk, false);
  assert.equal(result.meta.localAssessmentScore, 92, 'high coverage must cap the score at 92');
  assert.ok(result.mainClaim && result.mainClaim.text.length > 0);
  assert.ok(Array.isArray(result.reasons) && result.reasons.length > 0);
  assert.ok(Array.isArray(result.limitations) && result.limitations.length > 0);
});

test('pressure + sensational + conspiracy page is POTENTIALLY_MISLEADING and risk-capped', () => {
  const result = analyzeExtraction({
    title: 'Ministry of Health announces shocking new diabetes treatment',
    mainText: [
      'You won\'t believe what happened next.',
      'Experts say this new treatment works 100% guaranteed.',
      'Share before it is deleted because mainstream media hides the real story.',
      'Doctors confirm the results are immediate.',
    ].join(' '),
    metadata: {
      author: 'Anon Reporter',
      publishedTime: '2026-07-01',
      canonicalUrl: 'https://example.org/article/99',
      siteName: 'Health News Daily',
      pageSignals: { wordCount: 90, paragraphCount: 4, externalLinkCount: 2 },
    },
  });

  assert.equal(result.verdict, 'POTENTIALLY_MISLEADING');
  assert.equal(result.meta.riskLevel, 'critical');
  assert.equal(result.meta.cappedByRisk, true);
  assert.equal(result.meta.scoreCap, 35);
  assert.ok(result.meta.localAssessmentScore <= 35, 'critical risk cap of 35 must be respected');
  const ids = result.meta.signalIds;
  assert.ok(ids.includes('sharing-pressure'), 'sharing pressure must be detected');
  assert.ok(ids.includes('sensational-language'), 'sensational language must be detected');
  assert.ok(ids.includes('conspiracy-framing'), 'conspiracy framing must be detected');
  assert.ok(ids.includes('vague-attribution'), 'vague attribution must be detected');
});

test('promotional + absolute page is POTENTIALLY_MISLEADING (critical path)', () => {
  const result = analyzeExtraction({
    title: 'Company announces guaranteed investment return',
    mainText: [
      'Buy now and double your money with a 100% guaranteed return.',
      'This offer is available for a limited time only.',
    ].join(' '),
    metadata: { author: 'Sales Desk', publishedTime: '2026-06-15' },
  });

  assert.equal(result.meta.riskLevel, 'critical');
  assert.equal(result.verdict, 'POTENTIALLY_MISLEADING');
  assert.equal(result.meta.cappedByRisk, true);
  const ids = result.meta.signalIds;
  assert.ok(ids.includes('promotional-pressure'));
  assert.ok(ids.includes('absolute-claims'));
});

test('opinion content is NON_FACTUAL_CONTENT with no claim group signals', () => {
  const result = analyzeExtraction({
    title: 'In my opinion, the policy is wrong',
    mainText: [
      'I think this decision will harm the economy.',
      'My view is that the government should reconsider the entire approach.',
    ].join(' '),
    metadata: { author: 'Columnist', publishedTime: '2026-07-10' },
  });

  assert.equal(result.verdict, 'NON_FACTUAL_CONTENT');
  assert.equal(result.mainClaim, null);
  assert.equal(result.meta.claimVerificationStatus, 'not_applicable');
  const ruleById = Object.fromEntries(analyzer.RULE_DEFINITIONS.map((r) => [r.id, r]));
  assert.ok(!result.meta.signalIds.some((id) => ruleById[id]?.group === 'claim'),
    'claim-group rules must be filtered for non-factual content');
  assert.ok(result.meta.riskLevel !== 'high' && result.meta.riskLevel !== 'critical',
    'opinion content must not be over-escalated');
});

test('unavailable page is INSUFFICIENT_EVIDENCE', () => {
  const result = analyzeExtraction({
    title: 'Error 404 – Page not found',
    mainText: 'The requested page could not be found on this server.',
  });

  assert.equal(result.verdict, 'INSUFFICIENT_EVIDENCE');
  assert.equal(result.contentType, 'unavailable_page');
  assert.equal(result.meta.assessmentBand, 'insufficient');
});

test('short page with limited metadata is low-confidence and coverage-capped at 69', () => {
  const result = analyzeExtraction({
    title: 'The company announces record profits last quarter',
    mainText: 'The company announces record profits last quarter. Revenues grew steadily this year. According to the report, the strong performance came from higher international sales and lower operating costs across all major markets.',
  });

  assert.equal(result.meta.confidenceLevel, 'low');
  assert.equal(result.meta.localAssessmentScore, 69, 'low coverage must cap the score at 69');
  assert.equal(result.meta.cappedByCoverage, true);
  assert.equal(result.meta.scoreCapApplied, true);
  assert.equal(result.meta.scoreCap, 69);
  assert.equal(result.verdict, 'NEEDS_VERIFICATION', 'low-confidence pages must be flagged for manual review');
});

test('Arabic pressure language is detected as risk', () => {
  const result = analyzeExtraction({
    title: 'أعلنت وزارة الصحة عن علاج جديد لمرض السكري',
    mainText: [
      'فضيحة جديدة! لا يريدونك أن تعرف الحقيقة.',
      'شارك الآن قبل أن يحذف الخبر.',
      'هذا علاج مضمون 100% بنتائج فورية.',
    ].join(' '),
    metadata: { language: 'ar' },
  });

  const ids = result.meta.signalIds;
  assert.ok(ids.includes('sensational-language'), 'Arabic sensational phrases must be detected');
  assert.ok(ids.includes('sharing-pressure'), 'Arabic sharing pressure must be detected');
  assert.ok(ids.includes('absolute-claims'), 'Arabic absolute claims must be detected');
  assert.ok(ids.includes('promotional-pressure'), 'Arabic promotional pressure must be detected');
  assert.ok(['high', 'critical'].includes(result.meta.riskLevel));
});

test('results carry bilingual localization and honest boundaries', () => {
  const result = analyzeExtraction({
    title: 'Ministry of Health announces shocking new diabetes treatment',
    mainText: 'Experts say this treatment cures diabetes. Share before it is deleted.',
  });

  assert.ok(result.localizations && result.localizations.ar, 'Arabic localization must exist');
  const ar = result.localizations.ar;
  assert.ok(typeof ar.summary === 'string' && ar.summary.length > 0);
  assert.ok(Array.isArray(ar.reasons) && ar.reasons.length > 0);
  assert.ok(result.limitations.some((line) => /not a fact-check|local text analysis/i.test(line)));
  assert.ok(result.verifyNext.length > 0);
  assert.equal(result.meta.analysisType, 'offline_heuristic');
  assert.equal(result.meta.heuristicVersion, analyzer.HEURISTIC_VERSION);
  assert.ok(result.meta.schemaVersion && typeof result.meta.schemaVersion === 'string');
});

test('non-factual content is never described as true or false', () => {
  const result = analyzeExtraction({
    title: 'In my opinion, this is a bad idea',
    mainText: 'I think this approach will fail and everyone should reconsider.',
  });

  assert.ok(result.verdict === 'NON_FACTUAL_CONTENT');
  assert.ok(Array.isArray(result.uncertainPoints));
});

test('normalization helpers normalize Arabic and English variants', () => {
  assert.equal(analyzer.normalizeForMatch('مُحمّد  أحمد'), 'محمد احمد');
  assert.equal(analyzer.normalizeForMatch('أعلنت وزارة'), 'اعلنت وزارة');
  assert.equal(analyzer.normalizeForMatch('SHARE THIS'), 'share this');
  assert.equal(analyzer.containsPhrase('share before it is deleted now', 'share before'), true);
  assert.equal(analyzer.containsPhrase('شارك الآن قبل أن يحذف الخبر', 'قبل أن يحذف'), true);
  assert.equal(analyzer.containsPhrase('normal sentence here', 'share before'), false);
});
