/*
 * VeriSanad deterministic offline analyzer.
 *
 * This module inspects only the text and metadata already extracted from the
 * active tab. It does not retrieve evidence and must never describe its output
 * as a fact-check. The same file is loadable by the MV3 service worker and by
 * Node's test runner.
 */
(function exposeOfflineAnalyzer(root, factory) {
  const api = factory();
  root.VeriSanadOfflineAnalyzer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const HEURISTIC_VERSION = '2026.08.12';
  const GROUP_LABELS = Object.freeze([
    { id: 'source', en: 'Source identity', ar: 'هوية المصدر' },
    { id: 'claim', en: 'Claim clarity', ar: 'وضوح الادعاء' },
    { id: 'evidence', en: 'Evidence transparency', ar: 'شفافية الأدلة' },
    { id: 'language', en: 'Language and pressure', ar: 'اللغة والضغط' },
    { id: 'context', en: 'Context and freshness', ar: 'السياق والحداثة' },
    { id: 'media', en: 'Media context', ar: 'سياق الوسائط' },
  ]);

  // This registry is the single source of truth for rule identity, grouping,
  // direction, severity, and count. UI and diagnostics must never hard-code a
  // marketed check total separately from this list.
  const RULE_DEFINITIONS = Object.freeze([
    { id: 'missing-author', group: 'source', dimension: 'structure', severity: 'moderate' },
    { id: 'missing-date', group: 'source', dimension: 'structure', severity: 'moderate' },
    { id: 'future-publication-date', group: 'source', dimension: 'structure', severity: 'strong' },
    { id: 'unclear-publication-date', group: 'source', dimension: 'structure', severity: 'moderate' },
    { id: 'author-and-date-present', group: 'source', dimension: 'structure', severity: 'info' },
    { id: 'canonical-source-consistency', group: 'source', dimension: 'structure', severity: 'info' },
    { id: 'site-identity-consistency', group: 'source', dimension: 'structure', severity: 'info' },
    { id: 'secure-connection', group: 'source', dimension: 'structure', severity: 'info' },
    { id: 'insecure-connection', group: 'source', dimension: 'structure', severity: 'moderate' },
    { id: 'suspicious-url-structure', group: 'source', dimension: 'risk', severity: 'strong' },
    { id: 'headline-body-mismatch', group: 'claim', dimension: 'risk', severity: 'strong' },
    { id: 'headline-body-consistency', group: 'claim', dimension: 'structure', severity: 'info' },
    { id: 'unattributed-number', group: 'claim', dimension: 'risk', severity: 'moderate' },
    { id: 'clear-claim', group: 'claim', dimension: 'structure', severity: 'info' },
    { id: 'question-headline', group: 'claim', dimension: 'structure', severity: 'moderate' },
    { id: 'vague-attribution', group: 'evidence', dimension: 'risk', severity: 'strong' },
    { id: 'named-attribution', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'article-structure', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'external-references', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'diverse-references', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'citation-links', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'references-section', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'quoted-material', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'correction-transparency', group: 'evidence', dimension: 'structure', severity: 'info' },
    { id: 'sensational-language', group: 'language', dimension: 'risk', severity: 'strong' },
    { id: 'absolute-claims', group: 'language', dimension: 'risk', severity: 'strong' },
    { id: 'sharing-pressure', group: 'language', dimension: 'risk', severity: 'critical' },
    { id: 'conspiracy-framing', group: 'language', dimension: 'risk', severity: 'strong' },
    { id: 'promotional-pressure', group: 'language', dimension: 'risk', severity: 'strong' },
    { id: 'excess-punctuation', group: 'language', dimension: 'risk', severity: 'moderate' },
    { id: 'all-caps', group: 'language', dimension: 'risk', severity: 'moderate' },
    { id: 'cautious-language', group: 'language', dimension: 'structure', severity: 'info' },
    { id: 'high-stakes-topic', group: 'context', dimension: 'risk', severity: 'info' },
    { id: 'limited-context', group: 'context', dimension: 'structure', severity: 'moderate' },
    { id: 'main-content-structure', group: 'context', dimension: 'structure', severity: 'info' },
    { id: 'language-mismatch', group: 'context', dimension: 'structure', severity: 'moderate' },
    { id: 'updated-context', group: 'context', dimension: 'structure', severity: 'info' },
    { id: 'date-order-conflict', group: 'context', dimension: 'structure', severity: 'strong' },
    { id: 'image-context-present', group: 'media', dimension: 'structure', severity: 'info' },
    { id: 'image-context-limited', group: 'media', dimension: 'structure', severity: 'moderate' },
    { id: 'image-heavy-thin-text', group: 'media', dimension: 'structure', severity: 'moderate' },
  ].map((rule) => Object.freeze(rule)));
  const RULE_BY_ID = Object.freeze(Object.fromEntries(RULE_DEFINITIONS.map((rule) => [rule.id, rule])));
  const SIGNAL_GROUPS = Object.freeze(Object.fromEntries(RULE_DEFINITIONS.map((rule) => [rule.id, rule.group])));
  const CHECK_COUNT = RULE_DEFINITIONS.length;
  const RULE_GROUPS = Object.freeze(GROUP_LABELS.map((group) => Object.freeze({
    ...group,
    checks: RULE_DEFINITIONS.filter((rule) => rule.group === group.id).length,
  })));

  const PHRASES = {
    sensational: [
      'shocking', 'you won\'t believe', 'they do not want you to know', "they don't want you to know",
      'what they won\'t tell you', 'secret revealed', 'hidden truth', 'miracle', 'urgent warning',
      'breaking truth', 'before it is too late', 'فضيحة', 'صادم', 'لن تصدق',
      'لا يريدونك أن تعرف', 'ما لا يخبرونك به', 'سر خطير', 'معجزة', 'تحذير عاجل',
      'الحقيقة المخفية', 'قبل فوات الاوان',
    ],
    // Only explicit claim-like certainty belongs here. Ambiguous standalone
    // words such as everyone/الجميع are handled by contextual patterns below.
    absolute: [
      'proves once and for all', '100% guaranteed', 'guaranteed result', 'guaranteed results',
      'works every time', 'never fails', 'zero chance of failure',
      'يثبت نهائيا', 'مضمون 100%', 'مؤكد 100%', 'نتائج مضمونة', 'لا يفشل ابدا',
      'ينجح دائما', 'فعال 100%', 'مضمون للجميع',
    ],
    vagueAttribution: [
      'experts say', 'scientists say', 'sources confirm', 'studies prove', 'people are saying',
      'research shows', 'doctors confirm', 'a recent study proves',
      'خبراء يقولون', 'العلماء يقولون', 'مصادر تؤكد', 'دراسات تثبت', 'دراسة حديثة تثبت',
      'اطباء يؤكدون', 'يتداول الناس', 'مصدر مطلع',
    ],
    pressure: [
      'share before', 'share this now', 'before it is deleted', 'spread the word', 'act immediately',
      'forward this now', 'send this to everyone',
      'انشر قبل', 'شارك الآن', 'قبل أن يحذف', 'انشرها فوراً', 'تحرك فوراً',
      'ارسلها للجميع', 'لا تدع الخبر يقف عندك',
    ],
    conspiracy: [
      'mainstream media hides', 'cover-up', 'secret cabal', 'they are hiding',
      'censored truth', 'what they do not tell you',
      'الإعلام يخفي', 'مؤامرة كبرى', 'جهات خفية', 'يتسترون', 'يخفون الحقيقة',
      'الحقيقة المحظورة', 'يمنعونك من المعرفة',
    ],
    cautious: [
      'might', 'could', 'preliminary', 'according to', 'has not been independently verified',
      'ربما', 'قد يكون', 'مبدئي', 'بحسب', 'وفقاً', 'وفقا', 'لم يتم التحقق بشكل مستقل',
    ],
    promotional: [
      'buy now', 'limited time', 'risk-free', 'guaranteed return', 'double your money',
      'exclusive offer', 'only today', 'act now', 'last chance', 'few spots left', 'instant results',
      'اشتر الآن', 'لفترة محدودة', 'بدون مخاطر', 'عائد مضمون', 'ضاعف أموالك', 'عرض حصري',
      'اليوم فقط', 'فرصتك الاخيرة', 'اماكن محدودة', 'نتائج فورية',
    ],
    commercialMarketing: [
      'our top pick', 'our number one', 'best choice', 'must-have tool', 'indispensable tool',
      'trusted by millions', 'game changer',
      'خيارنا الأول', 'اختيارنا الأول', 'أفضل خيار', 'أداة لا غنى عنها', 'ضرورة لا غنى عنها',
      'موثوق لدى الملايين', 'يغير قواعد اللعبة', 'الأذكى والأكثر كفاءة',
    ],
    highStakes: [
      'cure', 'treatment', 'vaccine', 'diagnosis', 'investment', 'stock', 'crypto', 'election', 'vote',
      'علاج', 'لقاح', 'تشخيص', 'استثمار', 'أسهم', 'عملات رقمية', 'انتخابات', 'تصويت',
    ],
    namedAttribution: [
      'according to the', 'according to a', 'announced by', 'reported by', 'data from', 'the report said',
      'بحسب وزارة', 'بحسب منظمة', 'وفقاً لوزارة', 'وفقًا لوزارة', 'وفقاً لمنظمة', 'وفقًا لمنظمة', 'أعلنت شركة', 'أعلنت وزارة',
    ],
    opinion: [
      'in my opinion', 'i think', 'i believe', 'my view', 'editorial:', 'opinion:',
      'برأيي', 'في رأيي', 'أعتقد', 'وجهة نظري', 'رأي:', 'افتتاحية:',
    ],
    satire: ['satire', 'parody', 'satirical', 'سخرية', 'ساخر', 'محاكاة ساخرة'],
    prediction: [
      'my prediction', 'is expected to happen', 'will definitely happen next',
      'توقعي', 'من المتوقع أن يحدث', 'سيحدث بالتأكيد مستقبلاً',
    ],
    collection: [
      'selected articles', 'article collection', 'recommended reading', 'reading list', 'roundup',
      'مقالات مختارة', 'المقالات المختارة', 'مختارات المقالات', 'مجموعة مقالات', 'أبرز المقالات', 'قائمة قراءة', 'فهرس المقالات',
    ],
    policy: [
      'policy framework', 'policy recommendation', 'recommendation on the ethics', 'ethical framework',
      'code of ethics', 'governance principles',
      'توصية بشأن', 'توصية حول', 'إطار سياسات', 'إطار أخلاقي', 'أخلاقيات الذكاء الاصطناعي',
      'مبادئ الحوكمة', 'مجالات السياسة',
    ],
    encyclopedia: [
      'encyclopedia', 'encyclopaedia', 'wikipedia',
      'موسوعة', 'الموسوعة الحرة', 'ويكيبيديا',
    ],
    educational: [
      'introduction to', 'what is', 'what are', 'beginner guide', 'guide to', 'basics of',
      'explained', 'learn about', 'overview of',
      'مقدمة عن', 'مقدمة في', 'ما هو', 'ما هي', 'دليل المبتدئين', 'دليل الى', 'اساسيات',
      'شرح', 'تعرف على', 'نظرة عامة على', 'نبذة عن', 'إيجابيات وسلبيات', 'ايجابيات وسلبيات',
    ],
    service: [
      'free online', 'online tool', 'generator', 'article writer', 'pricing', 'features',
      'مجانا اونلاين', 'مجاني اونلاين', 'اداة اونلاين', 'مولد', 'كاتب مقالات',
      'منصة', 'انشاء محتوى', 'خدمة', 'الاسعار', 'المميزات',
    ],
    corporate: [
      'about us', 'our mission', 'our values', 'for humanity', 'responsible ai', 'company overview',
      'عن الشركة', 'من نحن', 'رسالتنا', 'قيمنا', 'لخدمة الانسانية', 'الذكاء الاصطناعي المسؤول',
    ],
  };

  function collapse(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function normalizeForMatch(value) {
    return collapse(String(value || '')
      .normalize('NFKC')
      .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/\u0640/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ى/g, 'ي'))
      .toLowerCase();
  }

  function arabicTokenVariants(value) {
    const token = normalizeForMatch(value);
    const variants = new Set([token]);
    if (!/[\p{Script=Arabic}]/u.test(token)) return variants;

    const add = (candidate) => {
      if (candidate && [...candidate].length >= 3) variants.add(candidate);
    };
    const firstLayer = [token];
    if (/^[وف]/u.test(token) && [...token].length >= 5) {
      add(token.slice(1));
      firstLayer.push(token.slice(1));
    }
    firstLayer.forEach((candidate) => {
      if (/^لل/u.test(candidate) && [...candidate].length >= 6) add(candidate.slice(2));
      if (/^[بكل]ال/u.test(candidate) && [...candidate].length >= 7) add(candidate.slice(3));
      if (/^ال/u.test(candidate) && [...candidate].length >= 5) add(candidate.slice(2));
      if (/^[بكل]/u.test(candidate) && [...candidate].length >= 5) add(candidate.slice(1));
    });
    return variants;
  }

  function phraseTokens(value) {
    return normalizeForMatch(value).match(/[\p{L}\p{N}]+|[%٪]/gu) || [];
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function escapePattern(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function containsPhrase(lowerText, phrase) {
    const normalizedPhrase = normalizeForMatch(phrase);
    if (!/[\p{Script=Arabic}]/u.test(normalizedPhrase)) {
      const escaped = escapePattern(normalizedPhrase);
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu')
        .test(normalizeForMatch(lowerText));
    }

    const textTokens = phraseTokens(lowerText);
    const expectedTokens = phraseTokens(normalizedPhrase);
    if (!expectedTokens.length || textTokens.length < expectedTokens.length) return false;
    for (let start = 0; start <= textTokens.length - expectedTokens.length; start += 1) {
      const matches = expectedTokens.every((expected, offset) => {
        const actualVariants = arabicTokenVariants(textTokens[start + offset]);
        const expectedVariants = arabicTokenVariants(expected);
        return [...expectedVariants].some((variant) => actualVariants.has(variant));
      });
      if (matches) return true;
    }
    return false;
  }

  function countPhrases(lowerText, phrases) {
    return phrases.reduce((count, phrase) => count + (containsPhrase(lowerText, phrase) ? 1 : 0), 0);
  }

  function matchingPhrases(value, phrases, limit = 4) {
    return phrases.filter((phrase) => containsPhrase(value, phrase)).slice(0, limit);
  }

  function contextualAbsoluteMatches(value) {
    const normalized = normalizeForMatch(value);
    const matches = matchingPhrases(normalized, PHRASES.absolute);
    const contextualPatterns = [
      { pattern: /\b(?:always|never)\s+(?:works?|cures?|prevents?|wins?|succeeds?|fails?|proves?|guarantees?|delivers?)\b/iu, label: 'always/never + outcome' },
      { pattern: /\b(?:everyone|nobody)\s+(?:must|will|can|gets?|wins?|succeeds?|needs?)\b/iu, label: 'everyone/nobody + outcome' },
      { pattern: /(?:دائما|ابدا)\s+(?:يعمل|ينجح|يعالج|يحمي|يثبت|يفشل)/u, label: 'دائماً/أبداً + نتيجة' },
      { pattern: /(?:الجميع|كل شخص|لا احد)\s+(?:يجب|سينجح|ينجح|يحصل|يستفيد|يعالج|يحتاج)/u, label: 'الجميع/لا أحد + نتيجة' },
      { pattern: /(?:يعالج|يشفي|يمنع)\s+(?:الجميع|كل الحالات|جميع الامراض)/u, label: 'ادعاء علاجي شامل' },
    ];
    contextualPatterns.forEach(({ pattern, label }) => {
      if (pattern.test(normalized) && !matches.includes(label)) matches.push(label);
    });
    return matches.slice(0, 4);
  }

  function decodedUrl(value) {
    try { return decodeURIComponent(String(value || '')); }
    catch { return String(value || ''); }
  }

  function contentTypeFromTitle(title, metadata = {}, url = '') {
    const normalizedTitle = normalizeForMatch(title);
    const normalizedDescription = normalizeForMatch(metadata?.description);
    const normalizedUrl = normalizeForMatch(decodedUrl(url).replace(/[-_/]+/g, ' '));
    const titleAndDescription = `${normalizedTitle} ${normalizedDescription}`;
    if (/\b(?:request rejected|access denied|page not found|not found|error 404)\b|(?:الصفحه غير موجوده|تعذر الوصول|لم نتمكن من العثور)/iu.test(titleAndDescription)) {
      return 'unavailable_page';
    }
    const commercialComparison = /\b(?:top|best)\b|(?:افضل)/iu.test(`${titleAndDescription} ${normalizedUrl}`)
      && /\b(?:writers?|tools?|apps?|software|products?)\b|(?:كاتب مقالات|كتاب مقالات|ادوات|تطبيقات|منتجات)/iu
        .test(`${titleAndDescription} ${normalizedUrl}`);
    if (commercialComparison) return 'commercial_comparison';
    if (countPhrases(titleAndDescription, PHRASES.policy)
      || /\b(?:policy|recommendation|governance|ethics)\b/u.test(normalizedUrl)) return 'policy_reference';
    if (countPhrases(titleAndDescription, PHRASES.encyclopedia)) return 'encyclopedic_reference';
    if (countPhrases(titleAndDescription, PHRASES.collection)) return 'reference_content';
    if (countPhrases(titleAndDescription, PHRASES.educational)) return 'educational_reference';
    if (countPhrases(titleAndDescription, PHRASES.corporate)
      || /\b(?:about us|company about|mission|values|responsible ai)\b/u.test(normalizedUrl)) return 'corporate_overview';
    if (countPhrases(titleAndDescription, PHRASES.service)
      || /\b(?:generator|writer|tool|pricing|features)\b/u.test(normalizedUrl)) return 'product_service';
    return null;
  }

  function countCautiousLanguage(value) {
    const normalized = normalizeForMatch(value);
    const fixedPhraseHits = countPhrases(normalized, PHRASES.cautious);
    const modalMayHits = normalized.match(/\bmay\s+(?:be|have|not|cause|lead|change|increase|decrease|affect|include|require|occur|happen|result|remain|vary|help|allow|reduce|add)\b/g)?.length || 0;
    return fixedPhraseHits + modalMayHits;
  }

  function namedAttributionMatch(value) {
    const normalized = normalizeForMatch(value);
    const fixed = matchingPhrases(normalized, PHRASES.namedAttribution, 1)[0];
    if (fixed) return fixed;
    const patterns = [
      { pattern: /\b(?:study|research|report)\s+(?:conducted|published|prepared|released)\s+by\b/iu, label: 'study/report by a named source' },
      { pattern: /\b(?:researchers?|scientists?)\s+at\s+(?:the\s+)?[\p{L}]/iu, label: 'researchers at a named institution' },
      { pattern: /\bsource\s*:\s*[\p{L}]/iu, label: 'visible source label' },
      { pattern: /(?:دراسة|بحث|تقرير).{0,80}(?:اجراها|اعده|اعدها|اصدره|اصدرتها).{0,80}(?:جامعة|وزارة|منظمة|مركز|معهد|باحث)/u, label: 'دراسة/تقرير من جهة مسماة' },
      { pattern: /(?:باحثون|علماء)\s+(?:في|من)\s+(?:جامعة|مركز|معهد)/u, label: 'باحثون في جهة مسماة' },
      { pattern: /(?:المصدر|مصدر الخبر)\s*[:：]\s*[\p{Script=Arabic}\p{L}]/u, label: 'بيان مصدر ظاهر' },
    ];
    return patterns.find(({ pattern }) => pattern.test(normalized))?.label || null;
  }

  function hasMeaningfulNumericClaim(value) {
    const withoutStandaloneYears = String(value || '').replace(/\b(?:19|20)\d{2}\b/g, ' ');
    return /(?:[$€£¥₹]\s*\d|[%٪]\s*\d+(?:[.,]\d+)?|\d+(?:[.,]\d+)?\s*(?:%|percent|million|billion|trillion|thousand|km|kg|years?|days?|hours?|دولار|بالمئة|٪|مليون|مليار|ألف|كيلومتر|كيلوغرام|سنة|سنوات|يوم|أيام))/iu.test(withoutStandaloneYears);
  }

  function meaningfulTokens(value) {
    const stop = new Set([
      'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'is', 'are', 'was', 'were',
      'this', 'that', 'from', 'by', 'as', 'at', 'be', 'it', 'its', 'عن', 'في', 'من', 'على', 'إلى', 'الى',
      'هذا', 'هذه', 'هو', 'هي', 'مع', 'أن', 'ان', 'تم', 'و', 'أو', 'او',
    ].map(normalizeForMatch));
    return new Set(normalizeForMatch(value).match(/[\p{L}\p{N}]{3,}/gu)?.filter((token) => !stop.has(token)) || []);
  }

  function titleBodySimilarity(title, text) {
    const titleTokens = meaningfulTokens(title);
    const bodyTokens = meaningfulTokens(String(text || '').slice(0, 2_000));
    if (titleTokens.size < 3 || bodyTokens.size < 8) return null;
    let overlap = 0;
    titleTokens.forEach((token) => { if (bodyTokens.has(token)) overlap += 1; });
    return overlap / titleTokens.size;
  }

  function publicationDateState(value) {
    if (!collapse(value)) return 'missing';
    const timestamp = Date.parse(value);
    if (!Number.isFinite(timestamp)) return 'invalid';
    const futureTolerance = 36 * 60 * 60 * 1000;
    return timestamp > Date.now() + futureTolerance ? 'future' : 'valid';
  }

  function identifyContentType(lowerText, title, metadata = {}, url = '') {
    const normalizedUrl = normalizeForMatch(decodedUrl(url).replace(/[-_/]+/g, ' '));
    const classificationContext = normalizeForMatch(`${title} ${metadata?.description || ''} ${metadata?.section || ''} ${String(lowerText || '').slice(0, 700)}`);
    if (countPhrases(classificationContext, PHRASES.satire) || /\b(?:satire|parody)\b/u.test(normalizedUrl)) return 'satire';
    if (countPhrases(classificationContext, PHRASES.opinion) || /\b(?:opinion|editorial)\b/u.test(normalizedUrl)) return 'opinion';
    if (countPhrases(classificationContext, PHRASES.prediction)) return 'prediction';
    const classifiedTitle = contentTypeFromTitle(title, metadata, url);
    if (classifiedTitle) return classifiedTitle;
    const schemaTypes = Array.isArray(metadata?.schemaTypes) ? metadata.schemaTypes.join(' ') : '';
    if (metadata?.journalName || metadata?.doi || /ScholarlyArticle/i.test(schemaTypes)
      || /\b(?:journal article|research article|academic article)\b|(?:مقال علمي|بحث علمي)/iu.test(`${metadata?.documentType || ''} ${metadata?.section || ''}`)) {
      return 'academic_reference';
    }
    if (metadata?.pageSignals?.hasArticleSchema || collapse(metadata?.author) || collapse(metadata?.publishedTime)) {
      return 'factual_news';
    }
    const normalizedTitle = normalizeForMatch(title);
    const reportLikeTitle = /\b(?:announces?|reports?|publishes?|launches?|finds?|confirms?|approves?|builds?|is building|are building)\b|(?:اعلن|اعلنت|نشر|نشرت|اطلق|اطلقت|اكد|اكدت|وجد|وجدت|وافق|وافقت|يبني|تبني)/iu.test(normalizedTitle);
    return reportLikeTitle ? 'factual_news' : 'general_information';
  }

  function claimCandidates(title, text, metadata = {}) {
    const cleanTitle = collapse(title).replace(/\s*[|–—-]\s*[^|–—-]{1,60}$/, '').trim();
    const description = collapse(metadata?.description);
    const conciseDescription = description.length <= 350 ? description : '';
    return [conciseDescription, cleanTitle, ...String(text || '')
      .split(/[.!?؟؛\n]+/)
      .map(collapse)
      .filter((sentence) => sentence.length >= 35 && sentence.length <= 500)]
      .filter((candidate, index, items) => candidate && items.indexOf(candidate) === index);
  }

  function hasClaimPredicate(value) {
    const normalized = normalizeForMatch(value);
    return /\b(?:is|are|was|were|will|has|have|announces?|reports?|publishes?|launches?|finds?|found|confirms?|approves?|builds?|building|causes?|cures?|prevents?|increases?|decreases?|shows?|said)\b|(?:اعلن|اعلنت|قال|قالت|ذكر|ذكرت|وجد|وجدت|اظهر|اظهرت|اكد|اكدت|نشر|نشرت|كتب|كتبت|اطلق|اطلقت|يبني|تبني|يسبب|تعالج|يعالج|يمنع|يرفع|يخفض|يظهر|تظهر|يوفر|توفر)/iu.test(normalized);
  }

  function identifyClaim(title, text, contentType, metadata = {}, selectionMode = false) {
    const candidates = claimCandidates(title, text, metadata);
    const explicitCandidate = candidates.find((candidate) => (
      meaningfulTokens(candidate).size >= 5
      && (hasClaimPredicate(candidate) || hasMeaningfulNumericClaim(candidate))
      && !/[?؟]\s*$/.test(candidate)
    ));
    if (selectionMode) return explicitCandidate || candidates.find((candidate) => candidate.length >= 35) || null;

    if (['opinion', 'satire', 'prediction', 'reference_content', 'educational_reference', 'corporate_overview',
      'commercial_comparison', 'academic_reference', 'policy_reference', 'encyclopedic_reference', 'unavailable_page'].includes(contentType)) {
      return null;
    }
    if (contentType === 'product_service') {
      return candidates.find((candidate) => (
        contextualAbsoluteMatches(candidate).length
        || countPhrases(candidate, PHRASES.promotional)
        || (hasMeaningfulNumericClaim(candidate) && hasClaimPredicate(candidate))
      )) || null;
    }
    if (contentType === 'general_information') return explicitCandidate || null;
    return explicitCandidate || null;
  }

  function signal(id, points, en, ar, match = null) {
    const definition = RULE_BY_ID[id];
    if (!definition) throw new Error(`Unknown local rule: ${id}`);
    return {
      id,
      group: definition.group,
      dimension: definition.dimension,
      severity: definition.severity,
      points,
      en,
      ar,
      ...(match ? { match } : {}),
    };
  }

  function normalizedDomain(value) {
    try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); }
    catch { return ''; }
  }

  function inspectSourceContext(url, title, text, metadata) {
    const domain = normalizedDomain(url);
    let parsedUrl = null;
    try { parsedUrl = new URL(url); } catch { /* Invalid URLs are handled as limited context. */ }
    const canonicalDomain = normalizedDomain(metadata?.canonicalUrl);
    const siteName = collapse(metadata?.siteName);
    const entityText = collapse(`${title} ${text.slice(0, 1200)}`).toLowerCase();
    const labels = domain.split('.');
    const domainToken = labels.length > 1 ? labels[labels.length - 2] : labels[0];
    const meaningfulSiteName = siteName.length >= 4 ? siteName.toLowerCase() : '';
    const entityMatchesDomain = Boolean(
      domainToken?.length >= 4 && entityText.includes(domainToken)
      || meaningfulSiteName && entityText.includes(meaningfulSiteName),
    );
    const canonicalMatchesDomain = Boolean(domain && canonicalDomain && domain === canonicalDomain);
    const siteIdentityConsistent = Boolean(domain && entityMatchesDomain);
    const pageSignals = metadata?.pageSignals && typeof metadata.pageSignals === 'object'
      ? metadata.pageSignals
      : {};
    const headlineBodySimilarity = titleBodySimilarity(title, text);
    const documentLanguage = collapse(metadata?.language).toLowerCase().split(/[-_]/)[0];
    const letters = collapse(`${title} ${text.slice(0, 4000)}`).match(/\p{L}/gu) || [];
    const arabicLetters = collapse(`${title} ${text.slice(0, 4000)}`).match(/[\p{Script=Arabic}]/gu) || [];
    const detectedLanguage = letters.length && arabicLetters.length / letters.length >= 0.45 ? 'ar' : 'en';
    const publishedTimestamp = Date.parse(metadata?.publishedTime || '');
    const modifiedTimestamp = Date.parse(metadata?.modifiedTime || '');
    return {
      domain,
      protocol: parsedUrl?.protocol || null,
      secureConnection: parsedUrl?.protocol === 'https:',
      suspiciousUrlStructure: Boolean(
        parsedUrl && (
          parsedUrl.hostname.includes('xn--')
          || parsedUrl.hostname.split('.').length > 5
          || parsedUrl.username
          || parsedUrl.password
        )
      ),
      siteName: siteName || null,
      hasAuthor: Boolean(collapse(metadata?.author)),
      hasPublishedDate: Boolean(collapse(metadata?.publishedTime)),
      hasModifiedDate: Boolean(collapse(metadata?.modifiedTime)),
      canonicalMatchesDomain,
      entityMatchesDomain,
      siteIdentityConsistent,
      publicationDateState: publicationDateState(metadata?.publishedTime),
      modifiedDateState: publicationDateState(metadata?.modifiedTime),
      dateOrderConflict: Number.isFinite(publishedTimestamp) && Number.isFinite(modifiedTimestamp)
        && modifiedTimestamp < publishedTimestamp,
      documentLanguage: documentLanguage || null,
      detectedLanguage,
      languageMismatch: Boolean(documentLanguage && ['ar', 'en'].includes(documentLanguage) && documentLanguage !== detectedLanguage),
      headlineBodySimilarity,
      pageSignals: {
        wordCount: Number(pageSignals.wordCount) || 0,
        paragraphCount: Number(pageSignals.paragraphCount) || 0,
        externalLinkCount: Number(pageSignals.externalLinkCount) || 0,
        externalDomainCount: Number(pageSignals.externalDomainCount) || 0,
        citationLinkCount: Number(pageSignals.citationLinkCount) || 0,
        quoteCount: Number(pageSignals.quoteCount) || 0,
        imageCount: Number(pageSignals.imageCount) || 0,
        imageWithAltCount: Number(pageSignals.imageWithAltCount) || 0,
        figureCaptionCount: Number(pageSignals.figureCaptionCount) || 0,
        hasMainLandmark: pageSignals.hasMainLandmark === true,
        hasReferencesSection: pageSignals.hasReferencesSection === true,
        hasCorrectionNote: pageSignals.hasCorrectionNote === true,
        hasArticleSchema: pageSignals.hasArticleSchema === true,
      },
      classification: siteIdentityConsistent ? 'site_identity_consistent' : 'limited_source_context',
    };
  }

  function collectSignals(text, title, metadata, sourceContext, contentType, detectedClaim) {
    const combined = collapse(`${title || ''} ${text || ''}`);
    const lower = combined.toLowerCase();
    const claimAndLead = collapse(`${detectedClaim || ''} ${title || ''} ${String(text || '').slice(0, 4_000)}`);
    const signals = [];

    if (sourceContext.secureConnection) signals.push(signal(
      'secure-connection',
      -2,
      'The page uses an encrypted HTTPS connection.',
      'تستخدم الصفحة اتصال HTTPS مشفراً.',
    ));
    else if (sourceContext.protocol === 'http:') signals.push(signal(
      'insecure-connection',
      6,
      'The page uses an unencrypted HTTP connection.',
      'تستخدم الصفحة اتصال HTTP غير مشفر.',
    ));

    if (sourceContext.suspiciousUrlStructure) signals.push(signal(
      'suspicious-url-structure',
      8,
      'The page address has an unusually complex or encoded domain structure.',
      'يحتوي عنوان الصفحة على بنية نطاق معقدة أو مشفرة بصورة غير معتادة.',
    ));

    const claimTokens = meaningfulTokens(detectedClaim || '');
    if (detectedClaim && claimTokens.size >= 5 && hasClaimPredicate(detectedClaim)) signals.push(signal(
      'clear-claim',
      -3,
      'A specific central claim with named entities and an action was detected.',
      'اكتُشف ادعاء مركزي محدد يتضمن جهات أو أسماء وفعلًا واضحاً.',
    ));

    if (/[?؟]\s*$/.test(collapse(title))) signals.push(signal(
      'question-headline',
      3,
      'The headline is phrased as a question, so the body should be checked for a clear answer.',
      'صيغ العنوان كسؤال، لذلك ينبغي التأكد من أن المتن يقدم إجابة واضحة.',
    ));

    const sensationalMatches = matchingPhrases(claimAndLead, PHRASES.sensational);
    if (sensationalMatches.length) signals.push(signal(
      'sensational-language',
      Math.min(25, 8 + sensationalMatches.length * 5),
      `The phrase “${sensationalMatches[0]}” adds sensational or emotionally pressuring language.`,
      `اكتُشفت العبارة «${sensationalMatches[0]}» ضمن لغة مثيرة أو ضاغطة عاطفياً.`,
      { phrase: sensationalMatches[0], surface: 'claim_or_lead' },
    ));

    const absoluteMatches = contextualAbsoluteMatches(claimAndLead);
    if (absoluteMatches.length) signals.push(signal(
      'absolute-claims',
      Math.min(18, 5 + absoluteMatches.length * 4),
      `The matched pattern “${absoluteMatches[0]}” is an explicit guarantee or absolute outcome; a standalone “everyone” is not counted.`,
      `يشير النمط «${absoluteMatches[0]}» إلى ضمان صريح أو نتيجة مطلقة؛ ولا تُحتسب كلمة «الجميع» وحدها.`,
      { phrase: absoluteMatches[0], surface: 'claim_or_lead' },
    ));

    const vagueMatches = matchingPhrases(claimAndLead, PHRASES.vagueAttribution);
    if (vagueMatches.length) signals.push(signal(
      'vague-attribution',
      12,
      `The phrase “${vagueMatches[0]}” attributes a claim to unnamed experts, studies, or sources.`,
      `تنسب العبارة «${vagueMatches[0]}» ادعاءً إلى خبراء أو دراسات أو مصادر غير مسماة.`,
      { phrase: vagueMatches[0], surface: 'claim_or_lead' },
    ));

    const pressureMatches = matchingPhrases(claimAndLead, PHRASES.pressure);
    if (pressureMatches.length) signals.push(signal(
      'sharing-pressure',
      15,
      `The phrase “${pressureMatches[0]}” pressures the reader to share or act before checking.`,
      `تضغط العبارة «${pressureMatches[0]}» على القارئ للمشاركة أو التصرف قبل التحقق.`,
      { phrase: pressureMatches[0], surface: 'claim_or_lead' },
    ));

    const conspiracyMatches = matchingPhrases(claimAndLead, PHRASES.conspiracy);
    if (conspiracyMatches.length) signals.push(signal(
      'conspiracy-framing',
      14,
      `The phrase “${conspiracyMatches[0]}” uses hidden-plot framing without checkable support.`,
      `تستخدم العبارة «${conspiracyMatches[0]}» إطار المؤامرة الخفية من دون دعم قابل للفحص.`,
      { phrase: conspiracyMatches[0], surface: 'claim_or_lead' },
    ));

    const promotionalMatches = matchingPhrases(claimAndLead, PHRASES.promotional);
    if (['product_service', 'commercial_comparison'].includes(contentType)) {
      matchingPhrases(claimAndLead, PHRASES.commercialMarketing).forEach((phrase) => {
        if (!promotionalMatches.includes(phrase)) promotionalMatches.push(phrase);
      });
    }
    if (promotionalMatches.length) signals.push(signal(
      'promotional-pressure',
      14,
      `The phrase “${promotionalMatches[0]}” combines a claim with promotional or financial pressure.`,
      `تجمع العبارة «${promotionalMatches[0]}» بين الادعاء والضغط الترويجي أو المالي.`,
      { phrase: promotionalMatches[0], surface: 'claim_or_lead' },
    ));

    const highStakesMatches = matchingPhrases(claimAndLead, PHRASES.highStakes);
    if (highStakesMatches.length && (detectedClaim || ['product_service', 'commercial_comparison'].includes(contentType))) signals.push(signal(
      'high-stakes-topic',
      4,
      'The claim concerns health, money, or civic decisions, so it deserves a more careful check.',
      'يتعلق الادعاء بالصحة أو المال أو القرارات العامة، لذلك يستحق تحققاً أدق.',
      { phrase: highStakesMatches[0], surface: 'claim_or_lead' },
    ));

    const namedAttribution = namedAttributionMatch(lower);
    const numericClaim = hasMeaningfulNumericClaim(`${detectedClaim || ''} ${claimAndLead}`);
    if (detectedClaim && numericClaim && !namedAttribution && !countPhrases(claimAndLead, PHRASES.cautious)) signals.push(signal(
      'unattributed-number',
      8,
      'A specific number appears without a clearly detected named source or cautious attribution.',
      'يظهر رقم محدد من دون اكتشاف مصدر مسمى أو نسبة حذرة بوضوح.',
    ));

    if (namedAttribution && detectedClaim) signals.push(signal(
      'named-attribution',
      -4,
      'The page names an organization, report, or publisher for part of the claim; the citation still needs checking.',
      'تسمي الصفحة جهة أو تقريراً أو ناشراً لجزء من الادعاء، مع بقاء الحاجة إلى فحص الإحالة.',
      { phrase: namedAttribution, surface: 'page_context' },
    ));

    if ((detectedClaim || ['product_service', 'commercial_comparison'].includes(contentType))
      && /(?:!|؟|\?){3,}/.test(claimAndLead)) signals.push(signal(
      'excess-punctuation',
      8,
      'Repeated exclamation or question marks increase the urgency of the message.',
      'تزيد علامات التعجب أو الاستفهام المتكررة من استعجال الرسالة.',
    ));

    const allCapsWords = combined.match(/\b[A-Z]{5,}\b/g) || [];
    if (allCapsWords.length >= 2
      && (detectedClaim || ['product_service', 'commercial_comparison'].includes(contentType))) signals.push(signal(
      'all-caps',
      Math.min(10, allCapsWords.length * 3),
      'Several words use all-capital emphasis.',
      'تستخدم عدة كلمات أحرفاً كبيرة للتأكيد المبالغ فيه.',
    ));

    if (!collapse(metadata?.author)) signals.push(signal(
      'missing-author',
      sourceContext.siteIdentityConsistent ? 2 : 4,
      'No clear author or byline was detected.',
      'لم يُكتشف اسم كاتب أو سطر تعريف واضح.',
    ));

    if (!collapse(metadata?.publishedTime)) signals.push(signal(
      'missing-date',
      sourceContext.siteIdentityConsistent ? 2 : 4,
      'No clear publication date was detected.',
      'لم يُكتشف تاريخ نشر واضح.',
    ));

    if (sourceContext.publicationDateState === 'future') signals.push(signal(
      'future-publication-date',
      16,
      'The detected publication date is unexpectedly in the future.',
      'يظهر تاريخ النشر المكتشف في المستقبل بشكل غير متوقع.',
    ));

    if (sourceContext.publicationDateState === 'invalid') signals.push(signal(
      'unclear-publication-date',
      5,
      'A publication date was present but could not be interpreted reliably.',
      'يوجد تاريخ نشر، لكن تعذر تفسيره بصورة موثوقة.',
    ));

    if (sourceContext.hasAuthor && sourceContext.hasPublishedDate) signals.push(signal(
      'author-and-date-present',
      -5,
      'A named author and publication date provide useful source context, but do not verify the claim.',
      'يوفر اسم الكاتب وتاريخ النشر سياقاً مفيداً للمصدر، لكنهما لا يثبتان الادعاء.',
    ));

    if (sourceContext.canonicalMatchesDomain) signals.push(signal(
      'canonical-source-consistency',
      -2,
      'The canonical page address matches the displayed source domain.',
      'يتطابق عنوان الصفحة الأساسي مع نطاق المصدر الظاهر.',
    ));

    if (sourceContext.siteIdentityConsistent) signals.push(signal(
      'site-identity-consistency',
      -5,
      'The site name and page address are consistent, which helps identify the publisher.',
      'يتطابق اسم الموقع مع عنوان الصفحة، مما يساعد على تحديد الجهة الناشرة.',
    ));

    if (sourceContext.headlineBodySimilarity !== null && sourceContext.headlineBodySimilarity < 0.18) signals.push(signal(
      'headline-body-mismatch',
      11,
      'The headline has limited overlap with the article text, which can indicate missing context or overstatement.',
      'يوجد تطابق محدود بين العنوان ونص المقال، وقد يشير ذلك إلى نقص السياق أو المبالغة.',
    ));

    if (sourceContext.headlineBodySimilarity !== null && sourceContext.headlineBodySimilarity >= 0.5) signals.push(signal(
      'headline-body-consistency',
      -3,
      'The article text substantially matches the subject stated in the headline.',
      'يتطابق نص المقال بدرجة جيدة مع الموضوع المذكور في العنوان.',
    ));

    if (sourceContext.pageSignals.hasArticleSchema) signals.push(signal(
      'article-structure',
      -3,
      'The page exposes standard article metadata that improves transparency.',
      'تعرض الصفحة بيانات منظمة قياسية للمقال تحسن الشفافية.',
    ));

    if (sourceContext.pageSignals.externalLinkCount >= 2) signals.push(signal(
      'external-references',
      -4,
      'The article includes multiple external links that can be opened and checked.',
      'يتضمن المقال عدة روابط خارجية يمكن فتحها وفحصها.',
    ));

    if (sourceContext.pageSignals.externalDomainCount >= 2) signals.push(signal(
      'diverse-references',
      -3,
      'External references point to more than one domain, which makes source comparison easier.',
      'تشير المراجع الخارجية إلى أكثر من نطاق، مما يسهل مقارنة المصادر.',
    ));

    if (sourceContext.pageSignals.citationLinkCount > 0) signals.push(signal(
      'citation-links',
      -3,
      'The page labels one or more links as a source, report, study, or citation.',
      'تُعرّف الصفحة رابطاً واحداً أو أكثر كمصدر أو تقرير أو دراسة أو إحالة.',
    ));

    if (sourceContext.pageSignals.hasReferencesSection) signals.push(signal(
      'references-section',
      -5,
      'A references or sources section was detected.',
      'اكتُشف قسم للمراجع أو المصادر.',
    ));

    if (sourceContext.pageSignals.quoteCount > 0) signals.push(signal(
      'quoted-material',
      -2,
      'Quoted material is present and can be traced back to its speaker or source.',
      'توجد مادة مقتبسة يمكن تتبعها إلى المتحدث أو المصدر.',
    ));

    if (sourceContext.pageSignals.hasCorrectionNote) signals.push(signal(
      'correction-transparency',
      -2,
      'The page visibly identifies an update or correction.',
      'توضح الصفحة وجود تحديث أو تصحيح.',
    ));

    if (sourceContext.pageSignals.hasMainLandmark && sourceContext.pageSignals.paragraphCount >= 3) signals.push(signal(
      'main-content-structure',
      -2,
      'A clear main article area with multiple readable sections was detected.',
      'اكتُشفت منطقة مقال رئيسية واضحة تضم عدة أقسام مقروءة.',
    ));

    if (sourceContext.languageMismatch) signals.push(signal(
      'language-mismatch',
      4,
      'The declared page language does not match the main text, which may affect extraction quality.',
      'لا تتطابق لغة الصفحة المعلنة مع النص الرئيسي، وقد يؤثر ذلك في جودة الاستخراج.',
    ));

    if (sourceContext.dateOrderConflict) signals.push(signal(
      'date-order-conflict',
      8,
      'The detected modification date is earlier than the publication date.',
      'تاريخ التعديل المكتشف أقدم من تاريخ النشر.',
    ));
    else if (sourceContext.hasModifiedDate && sourceContext.modifiedDateState === 'valid') signals.push(signal(
      'updated-context',
      -2,
      'The page provides a valid modification date for updated context.',
      'توفر الصفحة تاريخ تعديل صالحاً يوضح تحديث السياق.',
    ));

    const { imageCount, imageWithAltCount, figureCaptionCount, wordCount } = sourceContext.pageSignals;
    if (imageCount > 0 && (imageWithAltCount > 0 || figureCaptionCount > 0)) signals.push(signal(
      'image-context-present',
      -2,
      'At least one image includes alternative text or a visible caption.',
      'تتضمن صورة واحدة على الأقل نصاً بديلاً أو شرحاً ظاهراً.',
    ));
    if (imageCount >= 2 && imageWithAltCount === 0 && figureCaptionCount === 0) signals.push(signal(
      'image-context-limited',
      4,
      'Images were detected without useful alternative text or captions.',
      'اكتُشفت صور من دون نص بديل مفيد أو شروحات.',
    ));
    if (imageCount >= 4 && wordCount > 0 && wordCount < 180) signals.push(signal(
      'image-heavy-thin-text',
      5,
      'The page is image-heavy with little readable text, so the local assessment has limited context.',
      'تعتمد الصفحة كثيراً على الصور مع نص مقروء قليل، لذلك يظل سياق الفحص المحلي محدوداً.',
    ));

    if (collapse(text).length < 320 && sourceContext.pageSignals.wordCount < 80) signals.push(signal(
      'limited-context',
      8,
      'The available text is short, so important context may be missing.',
      'النص المتاح قصير، لذلك قد يكون جزء مهم من السياق مفقوداً.',
    ));

    const cautiousHits = countCautiousLanguage(combined);
    if (cautiousHits) signals.push(signal(
      'cautious-language',
      -Math.min(10, 3 + cautiousHits * 2),
      'The page uses cautious or attributed wording, which makes its framing more transparent.',
      'تستخدم الصفحة صياغة حذرة أو منسوبة، مما يجعل طريقة عرضها أكثر شفافية.',
    ));

    return signals;
  }

  function assessRuleGroups(signals, applicableRuleIds) {
    return RULE_GROUPS.map((group) => {
      const groupSignals = signals.filter((item) => item.group === group.id);
      const concerns = groupSignals.filter((item) => item.points > 0);
      const reassuring = groupSignals.filter((item) => item.points < 0);
      const concernWeight = concerns.reduce((total, item) => total + item.points, 0);
      const applicableChecks = RULE_DEFINITIONS.filter((rule) => (
        rule.group === group.id && applicableRuleIds.has(rule.id)
      )).length;
      const status = !applicableChecks
        ? 'not_applicable'
        : concernWeight >= 8
        ? 'attention'
        : concerns.length && reassuring.length ? 'mixed' : reassuring.length ? 'reassuring' : concerns.length ? 'attention' : 'limited';
      return {
        id: group.id,
        checks: applicableChecks,
        availableChecks: group.checks,
        status,
        concernCount: concerns.length,
        reassuringCount: reassuring.length,
      };
    });
  }

  function calculatePageTransparency(signals, confidenceLevel) {
    const structuralSignals = signals.filter((item) => item.dimension === 'structure');
    const strengthWeight = structuralSignals
      .filter((item) => item.points < 0)
      .reduce((total, item) => total + Math.abs(item.points), 0);
    const concernWeight = structuralSignals
      .filter((item) => item.points > 0)
      .reduce((total, item) => total + item.points, 0);
    const coveragePenalty = confidenceLevel === 'low' ? 12 : confidenceLevel === 'medium' ? 4 : 0;
    return clamp(Math.round(64 + strengthWeight * 1.35 - concernWeight * 1.45 - coveragePenalty), 20, 95);
  }

  function assessRisk(signals) {
    const allRiskSignals = signals.filter((item) => item.dimension === 'risk' && item.points > 0);
    const scoredSignals = allRiskSignals.filter((item) => item.severity !== 'info');
    const ids = new Set(allRiskSignals.map((item) => item.id));
    const has = (id) => ids.has(id);
    const pairedWarningCount = [
      'sensational-language', 'absolute-claims', 'sharing-pressure', 'conspiracy-framing',
      'promotional-pressure', 'vague-attribution',
    ].filter(has).length;
    const critical = (has('sharing-pressure') && pairedWarningCount >= 2)
      || (has('high-stakes-topic') && pairedWarningCount >= 2)
      || (has('promotional-pressure') && has('absolute-claims'));
    const riskWeight = scoredSignals.reduce((total, item) => total + item.points, 0);
    const riskScore = clamp(Math.round(riskWeight * 1.35), 0, 100);
    let level = 'low';
    if (critical) level = 'critical';
    else if (
      has('sharing-pressure')
      || (has('conspiracy-framing') && pairedWarningCount >= 2)
      || (has('promotional-pressure') && pairedWarningCount >= 2)
      || (has('sensational-language') && has('absolute-claims'))
      || riskWeight >= 28
    ) level = 'high';
    else if (
      scoredSignals.length >= 2
      || riskWeight >= 14
      || scoredSignals.some((item) => item.points >= 12)
      || scoredSignals.some((item) => item.severity === 'strong' && item.points >= 9)
    ) level = 'medium';
    const caps = { low: 92, medium: 82, high: 49, critical: 35 };
    return {
      level,
      score: riskScore,
      cap: caps[level],
      riskWeight,
      pairedWarningCount,
      signals: scoredSignals.sort((a, b) => b.points - a.points),
      contextSignals: allRiskSignals.filter((item) => item.severity === 'info'),
    };
  }

  function calculateLocalAssessment(pageTransparencyScore, riskAssessment, confidenceLevel) {
    const rawScore = Math.round(pageTransparencyScore * 0.58 + (100 - riskAssessment.score) * 0.42);
    const coverageCap = confidenceLevel === 'low' ? 69 : confidenceLevel === 'medium' ? 84 : 92;
    const appliedCap = Math.min(riskAssessment.cap, coverageCap);
    return {
      score: clamp(Math.min(rawScore, appliedCap), 10, 92),
      rawScore,
      appliedCap,
      cappedByRisk: riskAssessment.level !== 'low' && riskAssessment.cap < rawScore && riskAssessment.cap <= coverageCap,
      cappedByCoverage: confidenceLevel !== 'high' && coverageCap < rawScore && coverageCap < riskAssessment.cap,
    };
  }

  function localizedResult({ claim, summaryAr, reasonsAr, nonFactual, pageUnavailable, concernFindingsAr, reassuringFindingsAr }) {
    return {
      summary: summaryAr,
      mainClaim: nonFactual ? '' : claim,
      reasons: reasonsAr,
      concernFindings: concernFindingsAr,
      reassuringFindings: reassuringFindingsAr,
      supportedPoints: [],
      uncertainPoints: nonFactual
        ? []
        : ['لم تُقارن حقيقة الادعاء بأي دليل أو مصدر خارجي.'],
      contradictedPoints: [],
      verifyNext: pageUnavailable
        ? ['أعد تحميل الصفحة أو افتح نسخة يمكن قراءتها، ثم حاول التحليل مجدداً.']
        : nonFactual
        ? ['ميّز بين الرأي والمعلومة الواقعية قبل محاولة التحقق.']
        : [
          'ابحث عن الجملة الأساسية نفسها في مصدرين مستقلين وموثوقين.',
          'افتح المصدر الأصلي وتحقق من اسم الكاتب والتاريخ والدليل المذكور.',
          'افحص الصور والأرقام والاقتباسات في سياقها الأصلي.',
        ],
      limitations: [
        'هذا فحص محلي للنص فقط، وليس تدقيقاً للحقائق أو بحثاً خارجياً.',
        'قد تظهر إشارات التحذير في محتوى صحيح، وقد يغيب بعضها عن محتوى خاطئ.',
        'يفحص هذا الوضع سياق النطاق والكاتب والتاريخ فقط؛ ولا يتحقق من أصالة الصور أو صحة المصادر.',
      ],
      milTip: 'اعتبر المؤشر دعوة إلى التحقق، لا حكماً على الحقيقة.',
      evidenceSummaries: [],
      factCheckClaims: [],
    };
  }

  function shortHash(value) {
    let hash = 2166136261;
    for (const character of String(value || '')) {
      hash ^= character.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36).padStart(7, '0').slice(0, 7);
  }

  function contentTypeSummary(contentType) {
    const summaries = {
      educational_reference: {
        en: 'This is mainly educational or explanatory content, so no single central factual claim was forced from its title.',
        ar: 'هذا محتوى تعليمي أو تفسيري في الأساس، لذلك لم يُحوّل عنوانه قسراً إلى ادعاء واقعي واحد.',
      },
      corporate_overview: {
        en: 'This is mainly a company or mission overview, not one central factual claim that can be checked locally.',
        ar: 'هذه صفحة تعريفية بشركة أو رسالة مؤسسية في الأساس، وليست ادعاءً واقعياً مركزياً واحداً يمكن فحصه محلياً.',
      },
      product_service: {
        en: 'This is mainly a product or service page. VeriSanad reviewed its visible promotional signals without treating the product name as a factual claim.',
        ar: 'هذه صفحة منتج أو خدمة في الأساس. فحص VeriSanad إشاراتها الترويجية الظاهرة من دون اعتبار اسم المنتج ادعاءً واقعياً.',
      },
      reference_content: {
        en: 'This is mainly a collection or reference page rather than one central factual claim.',
        ar: 'هذه صفحة تجميع أو مرجع في الأساس، وليست ادعاءً واقعياً مركزياً واحداً.',
      },
      commercial_comparison: {
        en: 'This is mainly a commercial comparison or ranked product guide. Its recommendations and visible marketing claims should be checked individually.',
        ar: 'هذه مقارنة تجارية أو دليل منتجات مرتب في الأساس. ينبغي فحص التوصيات والادعاءات التسويقية الظاهرة كلٌّ على حدة.',
      },
      academic_reference: {
        en: 'This is an academic or research reference. VeriSanad reviewed its visible publication context without treating the paper title as a proven conclusion.',
        ar: 'هذا مرجع أكاديمي أو بحثي. فحص VeriSanad سياق النشر الظاهر دون اعتبار عنوان البحث نتيجة مثبتة.',
      },
      policy_reference: {
        en: 'This is mainly a policy, ethics, or governance reference rather than one central news claim.',
        ar: 'هذه صفحة سياسة أو أخلاقيات أو حوكمة في الأساس، وليست ادعاءً خبرياً مركزياً واحداً.',
      },
      encyclopedic_reference: {
        en: 'This is mainly an encyclopedic reference containing many statements, not one central claim.',
        ar: 'هذه صفحة موسوعية تضم معلومات متعددة، وليست ادعاءً مركزياً واحداً.',
      },
      unavailable_page: {
        en: 'The readable page is an access or not-found message, so there is not enough content to assess.',
        ar: 'المحتوى المقروء هو رسالة منع وصول أو صفحة غير موجودة، لذلك لا يتوفر محتوى كافٍ للتقييم.',
      },
      opinion: {
        en: 'This is mainly opinion or commentary rather than one central factual claim.',
        ar: 'هذا رأي أو تعليق في الأساس، وليس ادعاءً واقعياً مركزياً واحداً.',
      },
      satire: {
        en: 'This appears to be satire or parody rather than a literal factual claim.',
        ar: 'يبدو هذا المحتوى ساخراً أو محاكاة، وليس ادعاءً واقعياً حرفياً.',
      },
      prediction: {
        en: 'This is mainly a prediction, not a present factual claim that can be confirmed from the page alone.',
        ar: 'هذا توقع في الأساس، وليس ادعاءً واقعياً حالياً يمكن تأكيده من الصفحة وحدها.',
      },
      general_information: {
        en: 'This is mainly general information and no clear central factual claim was detected.',
        ar: 'هذه معلومات عامة في الأساس، ولم يُكتشف ادعاء واقعي مركزي واضح.',
      },
      factual_news: {
        en: 'No clear central factual claim was detected in the readable page text.',
        ar: 'لم يُكتشف ادعاء واقعي مركزي واضح في نص الصفحة المقروء.',
      },
    };
    return summaries[contentType] || summaries.general_information;
  }

  function analyze(extraction) {
    const startedAt = Date.now();
    const text = collapse(extraction?.selectedText || extraction?.mainText).slice(0, 25_000);
    const title = collapse(extraction?.title || extraction?.metadata?.title);
    const metadata = extraction?.metadata || {};
    const sourceContext = inspectSourceContext(extraction?.url, title, text, metadata);
    const lower = normalizeForMatch(`${title} ${text}`);
    const contentType = identifyContentType(lower, title, metadata, extraction?.url);
    const claim = identifyClaim(title, text, contentType, metadata, Boolean(extraction?.selectedText));
    const nonFactual = !claim;
    const pageUnavailable = contentType === 'unavailable_page';
    const signals = collectSignals(text, title, metadata, sourceContext, contentType, claim)
      .filter((item) => !(nonFactual && item.group === 'claim'));
    const pageSignalCount = Object.values(sourceContext.pageSignals).filter((value) => value === true || Number(value) > 0).length;
    const metadataCoverage = [sourceContext.hasAuthor, sourceContext.hasPublishedDate, sourceContext.canonicalMatchesDomain]
      .filter(Boolean).length + Math.min(pageSignalCount, 3);
    const effectiveTextLength = Math.max(text.length, sourceContext.pageSignals.wordCount * 5);
    const confidenceLevel = effectiveTextLength >= 1_200 && metadataCoverage >= 4
      ? 'high'
      : effectiveTextLength >= 500 && metadataCoverage >= 2 ? 'medium' : 'low';
    const applicableRuleIds = new Set(RULE_DEFINITIONS
      .filter((rule) => !(nonFactual && rule.group === 'claim'))
      .map((rule) => rule.id));
    const groupAssessments = assessRuleGroups(signals, applicableRuleIds);
    const pageTransparencyScore = calculatePageTransparency(signals, confidenceLevel);
    const pageTransparencyBand = pageTransparencyScore >= 80 ? 'strong' : pageTransparencyScore >= 60 ? 'mixed' : 'weak';
    const riskAssessment = assessRisk(signals);
    const localAssessment = calculateLocalAssessment(pageTransparencyScore, riskAssessment, confidenceLevel);
    const scoreApplicable = !pageUnavailable && (!nonFactual || riskAssessment.level !== 'low'
      || ['product_service', 'commercial_comparison'].includes(contentType));
    const localAssessmentBand = localAssessment.score >= 75 ? 'strong' : localAssessment.score >= 50 ? 'mixed' : 'weak';
    const contextCanCarryRisk = ['product_service', 'commercial_comparison', 'corporate_overview', 'educational_reference', 'general_information'].includes(contentType);
    const strongRiskVerdict = ['critical', 'high'].includes(riskAssessment.level) && (!nonFactual || contextCanCarryRisk);
    const verdict = pageUnavailable
      ? 'INSUFFICIENT_EVIDENCE'
      : strongRiskVerdict
        ? 'POTENTIALLY_MISLEADING'
      : nonFactual
        ? 'NON_FACTUAL_CONTENT'
        : riskAssessment.level === 'medium' || confidenceLevel === 'low' || pageTransparencyScore < 60
          ? 'NEEDS_VERIFICATION'
          : 'LOW_LOCAL_CONCERN';

    let summary;
    let summaryAr;
    if (pageUnavailable) {
      const typeSummary = contentTypeSummary(contentType);
      summary = typeSummary.en;
      summaryAr = typeSummary.ar;
    } else if (strongRiskVerdict) {
      summary = 'Strong local warning signals were found. A polished page cannot cancel those signals; review the highlighted wording before relying on it. This does not prove the content is false.';
      summaryAr = 'اكتُشفت إشارات تحذير محلية قوية. لا يلغي ترتيب الصفحة هذه الإشارات؛ راجع الصياغات المحددة قبل الاعتماد عليها. وهذا لا يثبت أن المحتوى خاطئ.';
    } else if (nonFactual) {
      const typeSummary = contentTypeSummary(contentType);
      summary = typeSummary.en;
      summaryAr = typeSummary.ar;
    } else if (riskAssessment.level === 'medium' || confidenceLevel === 'low' || pageTransparencyScore < 60) {
      summary = 'Some visible signals need review, or the available page context is limited. Check the highlighted points before relying on the claim.';
      summaryAr = 'تحتاج بعض الإشارات الظاهرة إلى المراجعة، أو أن سياق الصفحة المتاح محدود. افحص النقاط المحددة قبل الاعتماد على الادعاء.';
    } else {
      summary = 'Few local warning signals were found and the visible page context is reasonably clear. The claim was not checked against outside evidence.';
      summaryAr = 'اكتُشفت إشارات تحذير محلية قليلة، وسياق الصفحة الظاهر واضح بدرجة معقولة. لم يُقارن الادعاء بأدلة خارجية.';
    }

    const riskSignals = riskAssessment.signals;
    const structuralConcerns = signals
      .filter((item) => item.dimension === 'structure' && item.points > 0)
      .sort((a, b) => b.points - a.points);
    const reassuringSignals = signals
      .filter((item) => item.dimension === 'structure' && item.points < 0)
      .sort((a, b) => a.points - b.points);
    const orderedSignals = [...riskSignals, ...structuralConcerns, ...reassuringSignals];
    const reasons = orderedSignals.length
      ? orderedSignals.map((item) => item.en)
      : ['No strong textual warning sign was detected; absence of a warning sign is not evidence of truth.'];
    const reasonsAr = orderedSignals.length
      ? orderedSignals.map((item) => item.ar)
      : ['لم تُكتشف إشارة تحذير نصية قوية؛ وغياب الإشارة ليس دليلاً على الحقيقة.'];
    const concernFindings = [...riskSignals, ...structuralConcerns].slice(0, 4).map((item) => item.en);
    const concernFindingsAr = [...riskSignals, ...structuralConcerns].slice(0, 4).map((item) => item.ar);
    const reassuringFindings = reassuringSignals.slice(0, 4).map((item) => item.en);
    const reassuringFindingsAr = reassuringSignals.slice(0, 4).map((item) => item.ar);
    const processingMs = Math.max(0, Date.now() - startedAt);

    const pageFingerprint = shortHash(`${sourceContext.domain}|${normalizeForMatch(title)}`);
    const resultId = `VS-${Date.now().toString(36).slice(-6).toUpperCase()}-${pageFingerprint.toUpperCase()}`;

    return {
      requestId: resultId,
      verdict,
      evidenceScore: null,
      summary,
      contentType,
      mainClaim: nonFactual ? null : {
        text: claim,
        assessment: 'This claim was identified from the page text; its truth was not checked against external evidence.',
      },
      claims: [],
      reasons: reasons.slice(0, 8),
      concernFindings,
      reassuringFindings,
      supportedPoints: [],
      uncertainPoints: nonFactual
        ? []
        : ['The truth of the claim was not compared with external evidence.'],
      contradictedPoints: [],
      verifyNext: pageUnavailable
        ? ['Reload the page or open a readable version, then run the analysis again.']
        : nonFactual
        ? ['Separate viewpoints from checkable factual statements before verifying.']
        : [
          'Search the exact central claim in two independent, reliable sources.',
          'Open the original source and check the author, date, and named evidence.',
          'Check images, numbers, and quotations in their original context.',
        ],
      evidence: [],
      factChecks: [],
      limitations: [
        'This is local text analysis only, not a fact-check or external evidence search.',
        'Warning signs can occur in accurate content and can be absent from false content.',
        'This mode inspects domain, author, and date context only; it does not verify image authenticity or cited sources.',
      ],
      milTip: 'Treat the indicator as a reason to verify, not as a truth ruling.',
      localizations: {
        ar: localizedResult({
          claim,
          summaryAr,
          reasonsAr: reasonsAr.slice(0, 8),
          nonFactual,
          pageUnavailable,
          concernFindingsAr,
          reassuringFindingsAr,
        }),
      },
      meta: {
        schemaVersion: '2.1',
        resultId,
        pageFingerprint,
        runtimeMode: 'competition',
        analysisType: 'offline_heuristic',
        heuristicVersion: HEURISTIC_VERSION,
        checksAvailable: CHECK_COUNT,
        checksPerformed: applicableRuleIds.size,
        ruleGroups: RULE_GROUPS.map((group) => ({ ...group })),
        signalIds: signals.map((item) => item.id),
        assessmentBand: pageUnavailable ? 'insufficient' : nonFactual ? 'non_factual' : localAssessmentBand,
        confidenceLevel,
        localAssessmentScore: scoreApplicable ? localAssessment.score : null,
        localAssessmentRawScore: scoreApplicable ? localAssessment.rawScore : null,
        localAssessmentBand: scoreApplicable ? localAssessmentBand : 'not_scored',
        pageTransparencyScore,
        pageTransparencyBand,
        riskLevel: riskAssessment.level,
        riskScore: riskAssessment.score,
        scoreCap: scoreApplicable ? localAssessment.appliedCap : null,
        scoreCapApplied: scoreApplicable && (localAssessment.cappedByRisk || localAssessment.cappedByCoverage),
        cappedByRisk: scoreApplicable && localAssessment.cappedByRisk,
        cappedByCoverage: scoreApplicable && localAssessment.cappedByCoverage,
        claimVerificationStatus: pageUnavailable ? 'unavailable' : nonFactual ? 'not_applicable' : 'not_externally_verified',
        riskSignalCount: riskSignals.length,
        structuralConcernCount: structuralConcerns.length,
        reassuringSignalCount: reassuringSignals.length,
        groupAssessments,
        signalDetails: signals.map((item) => ({
          id: item.id,
          group: item.group,
          dimension: item.dimension,
          severity: item.severity,
          direction: item.points > 0 ? (item.dimension === 'risk' ? 'risk' : 'concern') : 'reassuring',
          ...(item.match ? { match: { ...item.match } } : {}),
        })),
        sourceContext,
        analyzedAt: new Date().toISOString(),
        processingMs,
        providersUsed: [],
        mock: false,
        illustrative: false,
        fixtureId: null,
        fixtureVersion: null,
        timings: {
          extractionMs: 0,
          evidenceMs: 0,
          evaluationMs: processingMs,
          imageMs: 0,
          totalMs: processingMs,
        },
      },
    };
  }

  return {
    HEURISTIC_VERSION,
    RULE_DEFINITIONS,
    RULE_GROUPS,
    CHECK_COUNT,
    normalizeForMatch,
    containsPhrase,
    analyze,
  };
}));
