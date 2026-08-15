const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const SETTINGS_KEY = 'verisanadSettings.v1';
const LEGACY_SETTINGS_KEYS = [];
const LOG_KEY = 'verisanadSessionDebugLog';
const JOBS_KEY = 'verisanadSessionJobs';
const LOG_MAX = 200;
const EXTENSION_VERSION = chrome.runtime.getManifest().version;
const IS_SIDE_PANEL = globalThis.VERISANAD_SURFACE === 'sidepanel';
const HANDOFF_PREFIX = 'verisanadSidePanelHandoff:';
const HANDOFF_TTL_MS = 2 * 60 * 1000;

const screens = {
  idle: $('#screen-idle'),
  progress: $('#screen-progress'),
  result: $('#screen-result'),
  error: $('#screen-error'),
  settings: $('#screen-settings'),
};

const I18N = {
  en: {
    skip: 'Skip to content', tagline: 'See beyond the headline.', versionLabel: 'Version', settings: 'Settings', analysisWorkspace: 'Analysis',
    competitionMode: 'On-device check', offlineDisclosure: 'Private analysis inside this extension',
    currentPage: 'Current page', analyze: 'Analyze this page', openFullAnalysis: 'Open full analysis', closePanel: 'Close Side Panel',
    fullAnalysisTitle: 'VeriSanad full analysis', sidePanelUnavailable: 'The full Side Panel could not be opened. Reload the extension and try again.',
    sidePanelPageChanged: 'Page changed', sidePanelNeedsAccess: 'Click the VeriSanad toolbar icon in this tab to refresh access, then analyze the page.',
    idlePrivacy: 'Analysis starts only when you click.',
    preparingEvidence: 'Analyzing this page…', stepExtract: 'Read page',
    stepFixture: 'Run the local rule set', stepCompare: 'Separate page quality from warning signals',
    stepResult: 'Prepare result', result: 'Result',
    copy: 'Copy result', another: 'Back to current page',
    disclaimer: 'Use original or independent sources for important decisions.',
    errorTitle: 'Something went wrong', back: 'Back', retry: 'Try again', localControls: 'Preferences', done: 'Done',
    language: 'Language',
    serverPrivacy: 'Local analysis & privacy', serverPrivacyHelp: 'On-device checks · no API or account',
    privacy: 'Privacy', readLabel: 'Reads:', readValue: 'this page after your click',
    storeLabel: 'Keeps:', storeValue: 'settings only',
    discardLabel: 'Discards:', discardValue: 'page text after analysis',
    neverLabel: 'Never:', neverValue: 'sends page text or keeps previous checks',
    diagnostics: 'Diagnostics', diagnosticsHelp: 'Troubleshooting and export', debugLabel: 'Keep redacted technical events for this session',
    runDiagnostics: 'Run check', exportLog: 'Export report', exportHelp: 'Downloads a redacted JSON report.',
    localChecksTitle: 'Six local check areas',
    checkSource: 'Source', checkSourceDetail: 'author, date, domain',
    checkClaim: 'Claim', checkClaimDetail: 'clarity, headline match',
    checkEvidence: 'Evidence', checkEvidenceDetail: 'links, quotes, attribution',
    checkLanguage: 'Language', checkLanguageDetail: 'pressure, certainty, framing',
    checkContext: 'Context', checkContextDetail: 'length, freshness, structure',
    checkMedia: 'Media', checkMediaDetail: 'captions, alt text, balance',
    localEngineSecurity: 'Works immediately after installation. The page is checked inside this extension and nothing is sent to a server.',
    ready: 'Ready for on-device analysis.',
    readyHeuristic: 'Ready to analyze.',
    notDemo: 'This page will use local text signals.',
    unsupported: 'Open a normal HTTP or HTTPS webpage to analyze it.', untitled: 'Untitled page',
    extracting: 'Reading the page locally…', loadingFixture: 'Inspecting local rule groups…',
    comparing: 'Applying transparent local rules…', building: 'Preparing the explanation…',
    offlineBadge: 'Checked on this device',
    scoreTitle: 'Evidence Score', scoreUnavailable: 'Not scored', scoreScale: '0–100 evidence scale',
    localIndicatorTitle: 'Local assessment', localIndicatorNote: 'Risk-first indicator · not a truth percentage',
    pageReviewTitle: 'Page review', pageReviewNote: 'Page-quality indicator · not a truth percentage',
    transparencyTitle: 'Page transparency', transparencyUnavailable: 'Not enough page data',
    transparencyStrong: 'Strong page signals', transparencyMixed: 'Mixed page signals', transparencyWeak: 'Weak page signals',
    riskTitle: 'Warning signals', riskNone: 'None found', riskLow: 'Few', riskMedium: 'Some', riskHigh: 'Strong', riskCritical: 'Critical',
    indicatorStrong: 'Few warning signals', indicatorMixed: 'Review recommended', indicatorWeak: 'Strong warning signals',
    riskCapApplied: 'Strong warning signals limited the result, even though the page may look well structured.',
    coverageCapApplied: 'Limited readable context reduced the result.',
    confidence: 'Analysis coverage', confidenceLow: 'limited', confidenceMedium: 'good', confidenceHigh: 'strong',
    strong: 'Strong supporting evidence', mixed: 'Mixed or incomplete evidence', contradicting: 'Mostly contradicting evidence',
    noScore: 'Not enough evidence to score', whatMeans: 'In short', claimChecked: 'Claim checked', claimDetected: 'Claim found',
    claimStatus: 'Claim status', claimNotVerified: 'Not checked against outside evidence', claimNotApplicable: 'No single factual claim detected',
    claimUnavailable: 'The page content was unavailable', notScoredPageType: 'Page review complete', notScoredCopy: 'No single claim score',
    notScoredPageTypeDetail: 'Visible source, context, and warning signals were reviewed.',
    selectClaimHint: 'To assess one statement, highlight it on the page and analyze again.',
    resultIdLabel: 'Result ID', pageTypeLabel: 'Page type',
    typeFactualNews: 'Factual report', typeEducationalReference: 'Educational / explanatory',
    typeCorporateOverview: 'Company / mission overview', typeProductService: 'Product / service page',
    typeOpinion: 'Opinion', typeSatire: 'Satire / parody', typePrediction: 'Prediction',
    typeReferenceContent: 'Collection / reference', typeCommercialComparison: 'Commercial comparison',
    typeAcademicReference: 'Academic / research reference', typePolicyReference: 'Policy / ethics reference',
    typeEncyclopedicReference: 'Encyclopedic reference', typeUnavailablePage: 'Unavailable page',
    typeGeneralInformation: 'General information',
    evidenceBalance: 'Evidence balance', supports: 'support', contradicts: 'contradict', unclear: 'unclear',
    factChecks: 'Fact-checks', sources: 'Evidence sources', open: 'Open', moreDetail: 'See what was checked', aboutResult: 'Technical note',
    whyResult: 'Why this result', supportedPoints: 'What is supported', uncertainPoints: 'What is uncertain',
    contradictedPoints: 'What is contradicted', verifyNext: 'How to verify next', limitations: 'Limitations', tip: 'MIL tip',
    performance: 'Local timing', method: 'Method', methodHeuristic: 'transparent local rule engine', copied: 'Copied', copyFailed: 'Copy failed',
    scanOverview: 'Result breakdown', checksDone: 'rules evaluated', concernsFound: 'warning signals', reassuringFound: 'transparency strengths',
    groupOverview: 'Page areas', groupReassuring: 'Strong', groupAttention: 'Needs review', groupMixed: 'Mixed', groupLimited: 'Limited data', groupNotApplicable: 'Not applicable',
    topConcerns: 'What needs attention', topReassuring: 'What improves transparency', noStrongConcerns: 'No strong local warning signals were found.',
    transparencyNote: 'Visible page quality only · not whether the claim is true', nextBestStep: 'How to verify the claim', technicalDetails: 'Method and limits',
    restored: 'Restored the local result saved at', analysisStarted: 'Analysis started.', analysisComplete: 'Analysis complete:',
    settingsSaved: 'Settings saved.',
    diagnosticRunning: 'Checking the local system…',
    noLog: 'No debug events have been saved.', logExported: 'Diagnostic report downloaded.', exportFailed: 'Could not download the diagnostic report. Try again.',
    errorExtractionTitle: 'Could not read this page', errorExtraction: 'The page did not contain enough readable text. Reload it, open a text-rich article, or select the specific claim before analyzing.',
    errorIntegrityTitle: 'Result check failed', errorIntegrity: 'The local result did not pass the built-in consistency check. Reload the page and extension, then try again.',
    errorLocalTitle: 'Local analysis could not start', errorLocal: 'Reload the page and the extension, then try again.',
    errorDemoTitle: 'Open a normal webpage', errorDemo: 'VeriSanad can analyze regular HTTP and HTTPS pages. Browser settings, extension pages, and internal pages cannot be read.',
    errorValidationTitle: 'Content could not be analyzed', errorValidation: 'The page did not provide enough readable content. Reload it or try a text-rich article.',
    errorGenericTitle: 'Analysis did not finish', errorGeneric: 'Reload the page and try again. VeriSanad does not require a server or API.',
    vSupported: 'Likely Supported', vSupportedSub: 'The prepared evidence supports the main claim.',
    vVerify: 'Review recommended', vVerifySub: 'Some local signals or missing context need review.',
    vMisleading: 'Strong warning signals', vMisleadingSub: 'Strong wording or source signals need careful review.',
    vInsufficient: 'Insufficient Evidence', vInsufficientSub: 'There is not enough evidence to assess this claim responsibly.',
    vNonFactual: 'No single central claim', vNonFactualSub: 'The page is mainly contextual, educational, reference, opinion, or comparative content.',
    vLowLocal: 'Few warning signals', vLowLocalSub: 'The local scan found few warning signals in the available context.',
    vVerifyHeuristicSub: 'Some signals need review or the available context is limited.',
    vMisleadingHeuristicSub: 'Strong local warning signals were found; page polish does not cancel them.',
  },
  ar: {
    skip: 'تخطَّ إلى المحتوى', tagline: 'انظر إلى ما وراء العنوان.', versionLabel: 'الإصدار', settings: 'الإعدادات', analysisWorkspace: 'التحليل',
    competitionMode: 'فحص داخل الجهاز', offlineDisclosure: 'تحليل خاص داخل الإضافة',
    currentPage: 'الصفحة الحالية', analyze: 'حلّل هذه الصفحة', openFullAnalysis: 'افتح التحليل الكامل', closePanel: 'إغلاق اللوحة الجانبية',
    fullAnalysisTitle: 'التحليل الكامل في VeriSanad', sidePanelUnavailable: 'تعذّر فتح اللوحة الجانبية. أعد تحميل الإضافة ثم حاول مجدداً.',
    sidePanelPageChanged: 'تغيّرت الصفحة', sidePanelNeedsAccess: 'اضغط أيقونة VeriSanad في هذا التبويب لتحديث صلاحية الوصول، ثم حلّل الصفحة.',
    idlePrivacy: 'يبدأ التحليل بعد نقرك فقط.',
    preparingEvidence: 'جارٍ تحليل الصفحة…', stepExtract: 'قراءة الصفحة',
    stepFixture: 'تشغيل مجموعة القواعد المحلية', stepCompare: 'فصل جودة الصفحة عن إشارات التحذير',
    stepResult: 'إعداد النتيجة', result: 'النتيجة',
    copy: 'نسخ النتيجة', another: 'العودة إلى الصفحة الحالية',
    disclaimer: 'استخدم مصادر أصلية أو مستقلة للقرارات المهمة.',
    errorTitle: 'حدث خطأ', back: 'رجوع', retry: 'حاول مجدداً', localControls: 'التفضيلات', done: 'تم',
    language: 'اللغة',
    serverPrivacy: 'التحليل المحلي والخصوصية', serverPrivacyHelp: 'فحص داخل الجهاز · دون API أو حساب',
    privacy: 'الخصوصية', readLabel: 'يقرأ:', readValue: 'هذه الصفحة بعد نقرك',
    storeLabel: 'يحتفظ بـ:', storeValue: 'الإعدادات فقط',
    discardLabel: 'يتخلص من:', discardValue: 'نص الصفحة بعد التحليل',
    neverLabel: 'لا يفعل:', neverValue: 'لا يرسل نص الصفحة ولا يحفظ الفحوص السابقة',
    diagnostics: 'التشخيص', diagnosticsHelp: 'استكشاف الأخطاء وتصدير التقرير', debugLabel: 'احتفظ بأحداث تقنية منزوعة البيانات لهذه الجلسة',
    runDiagnostics: 'شغّل الفحص', exportLog: 'صدّر التقرير', exportHelp: 'ينزّل تقرير JSON منزوع البيانات الحساسة.',
    localChecksTitle: 'ستة مجالات للفحص المحلي',
    checkSource: 'المصدر', checkSourceDetail: 'الكاتب والتاريخ والنطاق',
    checkClaim: 'الادعاء', checkClaimDetail: 'الوضوح وتطابق العنوان',
    checkEvidence: 'الأدلة', checkEvidenceDetail: 'الروابط والاقتباسات والنسبة',
    checkLanguage: 'اللغة', checkLanguageDetail: 'الضغط واليقين والتأطير',
    checkContext: 'السياق', checkContextDetail: 'الطول والحداثة والبنية',
    checkMedia: 'الوسائط', checkMediaDetail: 'الشروحات والنص البديل والتوازن',
    localEngineSecurity: 'يعمل مباشرة بعد التثبيت. تُفحص الصفحة داخل الإضافة ولا يُرسل شيء إلى خادم.',
    ready: 'جاهز للفحص داخل الجهاز.',
    readyHeuristic: 'جاهزة للتحليل.',
    notDemo: 'ستُفحص إشارات النص محلياً.',
    unsupported: 'افتح صفحة ويب عادية عبر HTTP أو HTTPS لتحليلها.', untitled: 'صفحة بلا عنوان',
    extracting: 'جارٍ قراءة الصفحة محلياً…', loadingFixture: 'جارٍ فحص مجموعات القواعد المحلية…',
    comparing: 'جارٍ تطبيق القواعد المحلية الشفافة…', building: 'جارٍ إعداد الشرح…',
    offlineBadge: 'فُحص داخل الجهاز',
    scoreTitle: 'درجة الأدلة', scoreUnavailable: 'بلا درجة', scoreScale: 'مقياس الأدلة من 0 إلى 100',
    localIndicatorTitle: 'المؤشر المحلي', localIndicatorNote: 'مؤشر يعطي الأولوية للمخاطر · وليس نسبة صحة',
    pageReviewTitle: 'تقييم الصفحة', pageReviewNote: 'مؤشر لجودة الصفحة · وليس نسبة صحة',
    transparencyTitle: 'شفافية الصفحة', transparencyUnavailable: 'بيانات الصفحة غير كافية',
    transparencyStrong: 'مؤشرات الصفحة قوية', transparencyMixed: 'مؤشرات الصفحة مختلطة', transparencyWeak: 'مؤشرات الصفحة ضعيفة',
    riskTitle: 'إشارات التحذير', riskNone: 'لم تُكتشف', riskLow: 'قليلة', riskMedium: 'متوسطة', riskHigh: 'قوية', riskCritical: 'حرجة',
    indicatorStrong: 'إشارات تحذير قليلة', indicatorMixed: 'تُنصح المراجعة', indicatorWeak: 'إشارات تحذير قوية',
    riskCapApplied: 'قيّدت إشارات التحذير القوية النتيجة، حتى لو كانت الصفحة مرتبة جيداً.',
    coverageCapApplied: 'خفّض السياق المقروء المحدود النتيجة.',
    confidence: 'تغطية التحليل', confidenceLow: 'محدودة', confidenceMedium: 'جيدة', confidenceHigh: 'قوية',
    strong: 'أدلة داعمة قوية', mixed: 'أدلة مختلطة أو غير مكتملة', contradicting: 'أدلة مناقضة في الغالب',
    noScore: 'لا توجد أدلة كافية لإعطاء درجة', whatMeans: 'باختصار', claimChecked: 'الادعاء الذي فُحص', claimDetected: 'الادعاء المكتشف',
    claimStatus: 'حالة الادعاء', claimNotVerified: 'لم يُقارن بأدلة خارجية', claimNotApplicable: 'لم يُكتشف ادعاء واقعي واحد',
    claimUnavailable: 'محتوى الصفحة غير متاح', notScoredPageType: 'اكتمل تقييم الصفحة', notScoredCopy: 'لا توجد درجة لادعاء واحد',
    notScoredPageTypeDetail: 'تمت مراجعة المصدر والسياق وإشارات التحذير الظاهرة.',
    selectClaimHint: 'لفحص جملة محددة، ظلّلها في الصفحة ثم أعد التحليل.',
    resultIdLabel: 'معرّف النتيجة', pageTypeLabel: 'نوع الصفحة',
    typeFactualNews: 'تقرير واقعي', typeEducationalReference: 'تعليمي / تفسيري',
    typeCorporateOverview: 'تعريف بشركة / رسالة', typeProductService: 'صفحة منتج / خدمة',
    typeOpinion: 'رأي', typeSatire: 'سخرية / محاكاة', typePrediction: 'توقع',
    typeReferenceContent: 'تجميع / مرجع', typeCommercialComparison: 'مقارنة تجارية',
    typeAcademicReference: 'مرجع أكاديمي / بحثي', typePolicyReference: 'مرجع سياسات / أخلاقيات',
    typeEncyclopedicReference: 'مرجع موسوعي', typeUnavailablePage: 'صفحة غير متاحة',
    typeGeneralInformation: 'معلومات عامة',
    evidenceBalance: 'توازن الأدلة', supports: 'مؤيد', contradicts: 'مناقض', unclear: 'غير واضح',
    factChecks: 'عمليات تدقيق الحقائق', sources: 'مصادر الأدلة', open: 'افتح', moreDetail: 'اعرض ما تم فحصه', aboutResult: 'ملاحظة تقنية',
    whyResult: 'سبب النتيجة', supportedPoints: 'ما الذي تدعمه الأدلة', uncertainPoints: 'ما الذي لم يُحسم',
    contradictedPoints: 'ما الذي تناقضه الأدلة', verifyNext: 'خطوات التحقق التالية', limitations: 'القيود', tip: 'نصيحة في التربية الإعلامية',
    performance: 'التوقيت المحلي', method: 'الطريقة', methodHeuristic: 'محرك قواعد محلي شفاف', copied: 'تم النسخ', copyFailed: 'تعذر النسخ',
    scanOverview: 'تفصيل النتيجة', checksDone: 'قاعدة مقيّمة', concernsFound: 'إشارات تحذير', reassuringFound: 'نقاط شفافية',
    groupOverview: 'مجالات الصفحة', groupReassuring: 'قوي', groupAttention: 'يحتاج مراجعة', groupMixed: 'مختلط', groupLimited: 'بيانات محدودة', groupNotApplicable: 'لا ينطبق',
    topConcerns: 'ما الذي يحتاج انتباهاً؟', topReassuring: 'ما الذي يحسّن الشفافية؟', noStrongConcerns: 'لم تُكتشف إشارات تحذير محلية قوية.',
    transparencyNote: 'تقيس جودة الصفحة الظاهرة · ولا تثبت صحة الادعاء', nextBestStep: 'كيف تتحقق من الادعاء؟', technicalDetails: 'الطريقة والقيود',
    restored: 'تمت استعادة النتيجة المحلية المحفوظة في', analysisStarted: 'بدأ التحليل.', analysisComplete: 'اكتمل التحليل:',
    settingsSaved: 'حُفظت الإعدادات.',
    diagnosticRunning: 'جارٍ فحص النظام المحلي…',
    noLog: 'لا توجد أحداث تقنية محفوظة.', logExported: 'تم تنزيل تقرير التشخيص.', exportFailed: 'تعذر تنزيل تقرير التشخيص. حاول مجدداً.',
    errorExtractionTitle: 'تعذرت قراءة الصفحة', errorExtraction: 'لم تحتوِ الصفحة على نص مقروء كافٍ. أعد تحميلها أو افتح مقالاً غنياً بالنص أو حدّد الادعاء المطلوب قبل التحليل.',
    errorIntegrityTitle: 'فشل فحص النتيجة', errorIntegrity: 'لم تجتز النتيجة المحلية فحص الاتساق المدمج. أعد تحميل الصفحة والإضافة ثم حاول مجدداً.',
    errorLocalTitle: 'تعذر بدء التحليل المحلي', errorLocal: 'أعد تحميل الصفحة والإضافة ثم حاول مجدداً.',
    errorDemoTitle: 'افتح صفحة ويب عادية', errorDemo: 'يستطيع VeriSanad تحليل صفحات HTTP وHTTPS العادية، لكنه لا يستطيع قراءة إعدادات المتصفح أو صفحات الإضافات أو الصفحات الداخلية.',
    errorValidationTitle: 'تعذر تحليل المحتوى', errorValidation: 'لم توفر الصفحة نصاً مقروءاً كافياً. أعد تحميلها أو جرّب مقالاً غنياً بالنص.',
    errorGenericTitle: 'لم يكتمل التحليل', errorGeneric: 'أعد تحميل الصفحة ثم حاول مجدداً. لا يحتاج VeriSanad إلى خادم أو API.',
    vSupported: 'مرجّح أنه مدعوم', vSupportedSub: 'تدعم الأدلة المعدّة الادعاء الرئيسي.',
    vVerify: 'تُنصح المراجعة', vVerifySub: 'تحتاج بعض الإشارات المحلية أو جوانب السياق إلى مراجعة.',
    vMisleading: 'إشارات تحذير قوية', vMisleadingSub: 'تحتاج إشارات قوية في الصياغة أو المصدر إلى مراجعة دقيقة.',
    vInsufficient: 'أدلة غير كافية', vInsufficientSub: 'لا توجد أدلة كافية لتقييم الادعاء بمسؤولية.',
    vNonFactual: 'لا يوجد ادعاء مركزي واحد', vNonFactualSub: 'الصفحة سياقية أو تعليمية أو مرجعية أو رأي أو مقارنة في الأساس.',
    vLowLocal: 'إشارات تحذير قليلة', vLowLocalSub: 'وجد الفحص المحلي إشارات تحذير قليلة في السياق المتاح.',
    vVerifyHeuristicSub: 'تحتاج بعض الإشارات إلى المراجعة أو أن السياق المتاح محدود.',
    vMisleadingHeuristicSub: 'اكتُشفت إشارات تحذير محلية قوية؛ ولا يلغيها ترتيب الصفحة.',
  },
};

let settings = {
  language: 'en',
  debug: false,
};
let activeTab = null;
let lastResult = null;
let isAnalyzing = false;
let stepTimer = null;
let settingsReturnScreen = 'idle';
let sidePanelTabId = null;
let sidePanelSyncTimer = null;

function t(key) { return I18N[settings.language]?.[key] || I18N.en[key] || key; }

function make(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined && text !== null) element.textContent = String(text);
  return element;
}

const ICON_PATHS = Object.freeze({
  check: [['polyline', { points: '4 12 9 17 20 6' }]],
  search: [['circle', { cx: '10.5', cy: '10.5', r: '6.5' }], ['path', { d: 'm16 16 4.5 4.5' }]],
  alert: [['path', { d: 'M12 3 2.8 20h18.4L12 3Z' }], ['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }]],
  info: [['circle', { cx: '12', cy: '12', r: '9' }], ['path', { d: 'M12 11v6' }], ['path', { d: 'M12 7h.01' }]],
  minus: [['path', { d: 'M5 12h14' }]],
  shield: [['path', { d: 'M12 3 5 6v5c0 4.7 2.8 8.1 7 10 4.2-1.9 7-5.3 7-10V6l-7-3Z' }], ['path', { d: 'm8.5 12 2.2 2.2 4.8-5' }]],
  flag: [['path', { d: 'M5 21V4' }], ['path', { d: 'M5 5h11l-2 4 2 4H5' }]],
});

function iconNode(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  (ICON_PATHS[name] || ICON_PATHS.info).forEach(([tag, attrs]) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
    svg.append(node);
  });
  return svg;
}

function handoffKey(tabId) { return `${HANDOFF_PREFIX}${tabId}`; }

function pageInfo(value) {
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return {
      domain: url.host,
      path: url.pathname,
    };
  } catch { return null; }
}

function announce(message) { $('#status-live').textContent = message; }

function showScreen(name) {
  Object.values(screens).forEach((screen) => screen.classList.remove('active'));
  screens[name].classList.add('active');
  const scroller = document.scrollingElement;
  if (scroller) { scroller.scrollTop = 0; scroller.scrollLeft = 0; }
  document.body.scrollTop = 0;
}

async function loadSettings() {
  try {
    const stored = await chrome.storage.local.get([SETTINGS_KEY, ...LEGACY_SETTINGS_KEYS]);
    const current = stored[SETTINGS_KEY] || LEGACY_SETTINGS_KEYS.map((key) => stored[key]).find(Boolean) || {};
    settings = {
      language: current.language === 'ar' ? 'ar' : 'en',
      debug: Boolean(current.debug),
    };
    await chrome.storage.local.remove(LEGACY_SETTINGS_KEYS);
    if ('analysisMode' in current) await chrome.storage.local.set({ [SETTINGS_KEY]: settings });
  } catch { /* retain safe defaults */ }
}

async function saveSettings() { await chrome.storage.local.set({ [SETTINGS_KEY]: settings }); }

async function log(level, message, data) {
  if (level === 'error') console.error('[VeriSanad]', message, data || '');
  else console.debug('[VeriSanad]', message, data || '');
  if (!settings.debug) return;
  try {
    const stored = await chrome.storage.session.get(LOG_KEY);
    const events = Array.isArray(stored[LOG_KEY]) ? stored[LOG_KEY] : [];
    events.push({ ts: new Date().toISOString(), level, message, ...(data ? { data } : {}) });
    while (events.length > LOG_MAX) events.shift();
    await chrome.storage.session.set({ [LOG_KEY]: events });
  } catch { /* session diagnostics are optional */ }
}

function applyLanguage(language, rerender = true) {
  settings.language = language === 'ar' ? 'ar' : 'en';
  document.documentElement.lang = settings.language;
  document.documentElement.dir = settings.language === 'ar' ? 'rtl' : 'ltr';
  document.title = `${IS_SIDE_PANEL ? t('fullAnalysisTitle') : 'VeriSanad'} v${EXTENSION_VERSION}`;
  $('#app-version').textContent = `v${EXTENSION_VERSION}`;
  $$('[data-i18n]').forEach((node) => { node.textContent = t(node.dataset.i18n); });
  $$('[data-i18n-aria]').forEach((node) => { node.setAttribute('aria-label', t(node.dataset.i18nAria)); });
  $('#btn-language').textContent = settings.language === 'en' ? 'ع' : 'EN';
  $('#btn-language').setAttribute('aria-label', settings.language === 'en' ? 'Switch to Arabic' : 'التبديل إلى الإنجليزية');
  $$('[data-language]').forEach((button) => {
    const active = button.dataset.language === settings.language;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('#status-live').textContent = '';
  if (activeTab) updateIdleState();
  if (rerender && lastResult && screens.result.classList.contains('active')) renderResult(lastResult);
}

async function initIdle() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTab = tab || null;
    if (IS_SIDE_PANEL && !sidePanelTabId && Number.isInteger(tab?.id)) sidePanelTabId = tab.id;
  } catch { activeTab = null; }
  updateIdleState();
}

async function syncSidePanelContext() {
  if (!IS_SIDE_PANEL || !Number.isInteger(sidePanelTabId)) return;
  let tab = null;
  try { tab = await chrome.tabs.get(sidePanelTabId); } catch { /* tab may have closed */ }
  if (!tab) return;
  const previousUrl = activeTab?.url || '';
  activeTab = tab;
  updateIdleState();
  if (previousUrl !== (tab.url || '')) {
    lastResult = null;
    stopProgress();
    showScreen('idle');
    await restoreState();
  }
}

function scheduleSidePanelSync() {
  if (!IS_SIDE_PANEL) return;
  clearTimeout(sidePanelSyncTimer);
  sidePanelSyncTimer = setTimeout(() => { syncSidePanelContext().catch(() => {}); }, 120);
}

function updateIdleState() {
  const button = $('#btn-analyze');
  const readiness = $('#page-readiness');
  readiness.classList.remove('ready');
  const info = pageInfo(activeTab?.url || '');
  if (info) {
    $('#idle-heading').textContent = info.domain;
    $('#page-title').textContent = activeTab?.title || t('untitled');
    readiness.textContent = t('readyHeuristic');
    readiness.classList.add('ready');
    button.disabled = false;
    return;
  }
  if (IS_SIDE_PANEL && activeTab?.id && !activeTab?.url) {
    $('#idle-heading').textContent = t('sidePanelPageChanged');
    $('#page-title').textContent = t('sidePanelNeedsAccess');
    readiness.textContent = t('sidePanelNeedsAccess');
    button.disabled = true;
    return;
  }
  let title = t('unsupported');
  try { title = new URL(activeTab?.url || '').hostname || title; } catch { /* use fallback */ }
  $('#idle-heading').textContent = title;
  $('#page-title').textContent = activeTab?.title || t('untitled');
  readiness.textContent = t('unsupported');
  button.disabled = true;
}

async function openFullAnalysis() {
  if (!activeTab?.id || !chrome.sidePanel?.open || !chrome.sidePanel?.setOptions) {
    announce(t('sidePanelUnavailable'));
    return;
  }
  const key = handoffKey(activeTab.id);
  const handoffPromise = lastResult
    ? chrome.storage.session.set({
      [key]: { url: activeTab.url, tabId: activeTab.id, result: lastResult, updatedAt: Date.now() },
    })
    : Promise.resolve();
  const isolatePromise = chrome.tabs.query({}).then((tabs) => Promise.all(tabs
    .filter((tab) => Number.isInteger(tab.id) && tab.id !== activeTab.id)
    .map((tab) => chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {}))));
  const openPromise = chrome.sidePanel
    .setOptions({ tabId: activeTab.id, path: 'sidepanel.html', enabled: true })
    .then(() => chrome.sidePanel.open({ tabId: activeTab.id }));
  const [openResult] = await Promise.allSettled([openPromise, handoffPromise, isolatePromise]);
  if (openResult.status === 'rejected') {
    await chrome.storage.session.remove(key).catch(() => {});
    announce(t('sidePanelUnavailable'));
    await log('error', 'side panel open failed', { error: String(openResult.reason?.message || openResult.reason) });
    return;
  }
  if (!IS_SIDE_PANEL) globalThis.close();
}

async function closeSidePanel() {
  if (!IS_SIDE_PANEL || !activeTab?.id) return;
  const response = await chrome.runtime.sendMessage({ type: 'VERISANAD_CLOSE_PANEL', tabId: activeTab.id }).catch(() => null);
  if (!response?.ok) announce(t('sidePanelUnavailable'));
}

const STEPS = ['extract', 'fixture', 'compare', 'result'];

function setStep(name) {
  const index = STEPS.indexOf(name);
  $$('#progress-steps li').forEach((row) => {
    const position = STEPS.indexOf(row.dataset.step);
    row.classList.toggle('done', position < index);
    row.classList.toggle('current', position === index);
  });
  const headings = { extract: 'extracting', fixture: 'loadingFixture', compare: 'comparing', result: 'building' };
  $('#progress-heading').textContent = t(headings[name] || 'preparingEvidence');
}

function startProgress() {
  let position = 0;
  setStep(STEPS[position]);
  clearInterval(stepTimer);
  stepTimer = setInterval(() => { position = Math.min(position + 1, STEPS.length - 1); setStep(STEPS[position]); }, 520);
}

function stopProgress() { clearInterval(stepTimer); stepTimer = null; }

async function runAnalysis() {
  if (isAnalyzing) return;
  const info = pageInfo(activeTab?.url || '');
  if (!activeTab?.id || !info) { showError('UNSUPPORTED_PAGE'); return; }
  isAnalyzing = true;
  $('#btn-analyze').disabled = true;
  showScreen('progress');
  startProgress();
  announce(t('analysisStarted'));
  const job = {
    url: activeTab.url,
    tabId: activeTab.id,
    title: activeTab.title || '',
    extensionVersion: EXTENSION_VERSION,
    locale: settings.language,
    runtimeMode: 'standalone',
  };
  await log('info', 'analysis started', { engine: 'on-device', locale: job.locale });
  try {
    const response = await chrome.runtime.sendMessage({ type: 'VERISANAD_ANALYZE', job });
    if (response && !response.ok && response.error && response.error !== 'BAD_JOB') {
      stopProgress();
      showError(response.error);
      return;
    }
    if (response?.ok && response.result && screens.progress.classList.contains('active')) {
      await presentCompletedResult(response.result, activeTab.url);
    }
  } catch (error) {
    stopProgress();
    await log('error', 'could not start background job', { error: String(error?.message || error) });
    showError('LOCAL_ANALYSIS_FAILED');
  } finally {
    isAnalyzing = false;
    updateIdleState();
  }
}

const VERDICTS = {
  LIKELY_SUPPORTED: { cls: 'v-supported', icon: 'check', label: 'vSupported', sub: 'vSupportedSub' },
  LOW_LOCAL_CONCERN: { cls: 'v-local-low', icon: 'check', label: 'vLowLocal', sub: 'vLowLocalSub' },
  NEEDS_VERIFICATION: { cls: 'v-verify', icon: 'search', label: 'vVerify', sub: 'vVerifySub' },
  POTENTIALLY_MISLEADING: { cls: 'v-misleading', icon: 'alert', label: 'vMisleading', sub: 'vMisleadingSub' },
  INSUFFICIENT_EVIDENCE: { cls: 'v-insufficient', icon: 'minus', label: 'vInsufficient', sub: 'vInsufficientSub' },
  NON_FACTUAL_CONTENT: { cls: 'v-nonfactual', icon: 'info', label: 'vNonFactual', sub: 'vNonFactualSub' },
};

async function presentCompletedResult(result, url) {
  stopProgress();
  setStep('result');
  renderResult(result);
  showScreen('result');
  const verdict = VERDICTS[result.verdict] || VERDICTS.INSUFFICIENT_EVIDENCE;
  announce(`${t('analysisComplete')} ${verdictTitle(result, verdict)}`);
  log('info', 'analysis completed', {
    verdict: result.verdict,
    analysisType: result.meta?.analysisType,
    totalMs: result.meta?.clientTimings?.totalMs,
  });
  if (url) await chrome.runtime.sendMessage({ type: 'VERISANAD_CONSUME', url }).catch(() => {});
}

function transparencyDescription(score) {
  if (!Number.isFinite(score)) return t('transparencyUnavailable');
  if (score >= 80) return t('transparencyStrong');
  if (score >= 60) return t('transparencyMixed');
  return t('transparencyWeak');
}

function transparencyColor(score) {
  if (score >= 80) return 'var(--supported)';
  if (score >= 60) return 'var(--verify)';
  return 'var(--misleading)';
}

function riskSignalCount(result) {
  const count = Number(result?.meta?.riskSignalCount);
  if (Number.isFinite(count)) return count;
  return Array.isArray(result?.concernFindings) ? result.concernFindings.length : 0;
}

function riskLabel(result) {
  if (riskSignalCount(result) === 0) return t('riskNone');
  const level = result?.meta?.riskLevel;
  const keys = { low: 'riskLow', medium: 'riskMedium', high: 'riskHigh', critical: 'riskCritical' };
  return t(keys[level] || 'riskLow');
}

function contentTypeLabel(contentType) {
  const keys = {
    factual_news: 'typeFactualNews',
    educational_reference: 'typeEducationalReference',
    corporate_overview: 'typeCorporateOverview',
    product_service: 'typeProductService',
    opinion: 'typeOpinion',
    satire: 'typeSatire',
    prediction: 'typePrediction',
    reference_content: 'typeReferenceContent',
    commercial_comparison: 'typeCommercialComparison',
    academic_reference: 'typeAcademicReference',
    policy_reference: 'typePolicyReference',
    encyclopedic_reference: 'typeEncyclopedicReference',
    unavailable_page: 'typeUnavailablePage',
    general_information: 'typeGeneralInformation',
  };
  return t(keys[contentType] || 'typeGeneralInformation');
}

function indicatorDescription(score) {
  if (!Number.isFinite(score)) return t('transparencyUnavailable');
  if (score >= 75) return t('indicatorStrong');
  if (score >= 50) return t('indicatorMixed');
  return t('indicatorWeak');
}

function assessmentColor(level, score) {
  if (level === 'critical' || level === 'high' || score < 50) return 'var(--misleading)';
  if (level === 'medium' || score < 75) return 'var(--verify)';
  return 'var(--supported)';
}

function offlineResultText(result) {
  const performed = Number(result?.meta?.checksPerformed) || 0;
  const available = Number(result?.meta?.checksAvailable) || performed;
  return settings.language === 'ar'
    ? `انطبقت ${performed} من أصل ${available} قاعدة محلية على هذه الصفحة وتم تقييمها داخل الإضافة، دون خادم أو API أو بحث خارجي.`
    : `${performed} of ${available} local rules applied to this page and were evaluated inside the extension. No server, API, or external search was used.`;
}

function isOfflineHeuristic(result) {
  return result?.meta?.analysisType === 'offline_heuristic';
}

function verdictSubtitle(result, verdict) {
  if (result.verdict === 'NON_FACTUAL_CONTENT') {
    const local = localizedResult(result);
    return local?.summary || result.summary || t(verdict.sub);
  }
  const keys = {
    NEEDS_VERIFICATION: 'vVerifyHeuristicSub',
    POTENTIALLY_MISLEADING: 'vMisleadingHeuristicSub',
  };
  return t(keys[result.verdict] || verdict.sub);
}

function verdictTitle(result, verdict) {
  return result.verdict === 'NON_FACTUAL_CONTENT'
    ? contentTypeLabel(result.contentType)
    : t(verdict.label);
}

function claimStatusKey(status) {
  if (status === 'unavailable') return 'claimUnavailable';
  if (status === 'not_applicable') return 'claimNotApplicable';
  return 'claimNotVerified';
}

function localizedResult(result) {
  return settings.language === 'ar' ? result.localizations?.ar || null : null;
}

function addSectionCard(parent, title, contentNode, extraClass = '') {
  const card = make('section', `card${extraClass ? ` ${extraClass}` : ''}`);
  card.append(make('h3', 'section-title', title), contentNode);
  parent.append(card);
  return card;
}

function renderResult(result) {
  lastResult = result;
  const root = $('#result-body');
  root.replaceChildren();
  const local = localizedResult(result);
  const verdict = VERDICTS[result.verdict] || VERDICTS.INSUFFICIENT_EVIDENCE;
  const disclosureBadge = 'offlineBadge';

  const summaryCard = make('section', `result-summary ${verdict.cls}`);
  summaryCard.setAttribute('role', 'status');
  const methodRow = make('div', 'result-method');
  methodRow.append(make('span', 'method-badge', t(disclosureBadge)));

  const verdictRow = make('div', 'verdict-row');
  const verdictIcon = make('span', 'verdict-icon');
  verdictIcon.append(iconNode(verdict.icon));
  verdictIcon.setAttribute('aria-hidden', 'true');
  const verdictCopy = make('div');
  verdictCopy.append(make('h2', '', verdictTitle(result, verdict)), make('p', '', verdictSubtitle(result, verdict)));
  verdictRow.append(verdictIcon, verdictCopy);

  const metric = make('div', 'result-metric');
  const displayedScore = result.meta?.localAssessmentScore;
  const pageReviewScore = result.meta?.pageTransparencyScore;
  const riskLevel = result.meta?.riskLevel || 'low';
  const hasScore = Number.isFinite(displayedScore);
  const hasPageReviewScore = !hasScore && Number.isFinite(pageReviewScore);
  const primaryScore = hasScore ? displayedScore : hasPageReviewScore ? pageReviewScore : null;
  const scoreNumber = make('div', 'score-number', Number.isFinite(primaryScore) ? `${primaryScore}%` : '—');
  if (Number.isFinite(primaryScore)) scoreNumber.style.color = hasScore
    ? assessmentColor(riskLevel, displayedScore)
    : assessmentColor('low', pageReviewScore);
  const scoreCopy = make('div', 'score-copy');
  scoreCopy.append(
    make('strong', '', hasScore ? indicatorDescription(displayedScore) : t('notScoredPageType')),
    make('span', '', hasScore
      ? `${t('localIndicatorTitle')} · ${displayedScore}%`
      : hasPageReviewScore ? `${t('pageReviewTitle')} · ${pageReviewScore}%` : t('notScoredPageTypeDetail')),
    make('span', 'score-truth-note', t(hasScore ? 'localIndicatorNote' : 'pageReviewNote')),
  );
  metric.append(scoreNumber, scoreCopy);
  summaryCard.append(methodRow, verdictRow);
  summaryCard.append(metric);
  if (hasScore) {
    const gauge = make('div', 'gauge');
    gauge.setAttribute('role', 'meter');
    gauge.setAttribute('aria-valuemin', '0'); gauge.setAttribute('aria-valuemax', '100'); gauge.setAttribute('aria-valuenow', String(displayedScore));
    const fill = make('span'); fill.style.width = `${displayedScore}%`; fill.style.background = assessmentColor(riskLevel, displayedScore); gauge.append(fill); summaryCard.append(gauge);
  }
  if (result.meta?.cappedByRisk || result.meta?.cappedByCoverage) {
    const capNote = make('div', `score-limit-note ${result.meta?.cappedByRisk ? 'risk-limit' : 'coverage-limit'}`);
    capNote.append(iconNode(result.meta?.cappedByRisk ? 'flag' : 'info'));
    capNote.append(make('span', '', t(result.meta?.cappedByRisk ? 'riskCapApplied' : 'coverageCapApplied')));
    summaryCard.append(capNote);
  }
  const claimStatus = make('div', 'claim-status-row');
  claimStatus.append(iconNode('info'));
  const statusCopy = make('span');
  statusCopy.append(
    make('strong', '', t('claimStatus')),
    make('small', '', t(claimStatusKey(result.meta?.claimVerificationStatus))),
    make('small', 'page-type-line', `${t('pageTypeLabel')}: ${contentTypeLabel(result.contentType)}`),
  );
  if (!hasScore && result.contentType !== 'unavailable_page') {
    statusCopy.append(make('small', 'claim-selection-hint', t('selectClaimHint')));
  }
  claimStatus.append(statusCopy);
  summaryCard.append(claimStatus);
  root.append(summaryCard);

  const claimText = local?.mainClaim || result.mainClaim?.text;
  if (claimText) addSectionCard(root, t('claimDetected'), make('p', 'claim', claimText));

  const overview = make('section', 'card scan-overview');
  overview.append(make('h3', 'section-title', t('scanOverview')));
  const dimensions = make('div', 'assessment-dimensions');
  const transparencyScore = result.meta?.pageTransparencyScore;
  const transparencyItem = make('div', 'assessment-dimension');
  transparencyItem.append(
    iconNode('shield'),
    make('span', 'assessment-dimension-label', t('transparencyTitle')),
    make('strong', '', Number.isFinite(transparencyScore) ? `${transparencyScore}%` : '—'),
    make('small', '', transparencyDescription(transparencyScore)),
  );
  const riskItem = make('div', `assessment-dimension risk-${riskLevel}`);
  riskItem.append(
    iconNode(riskLevel === 'low' ? 'check' : 'flag'),
    make('span', 'assessment-dimension-label', t('riskTitle')),
    make('strong', '', riskLabel(result)),
    make('small', '', t('localIndicatorNote')),
  );
  dimensions.append(transparencyItem, riskItem);
  overview.append(dimensions);
  const stats = make('div', 'scan-stats');
  const statValues = [
    [result.meta?.checksPerformed || 0, t('checksDone'), 'shield'],
    [result.meta?.riskSignalCount || 0, t('concernsFound'), 'flag'],
    [result.meta?.reassuringSignalCount || 0, t('reassuringFound'), 'check'],
  ];
  statValues.forEach(([value, label, icon]) => {
    const item = make('div', 'scan-stat');
    item.append(iconNode(icon), make('strong', '', value), make('span', '', label));
    stats.append(item);
  });
  overview.append(stats);

  const concerns = local?.concernFindings || result.concernFindings || [];
  const quickFinding = make('div', `quick-finding ${concerns.length ? 'finding-concern' : 'finding-reassuring'}`);
  quickFinding.append(iconNode(concerns.length ? 'flag' : 'check'));
  quickFinding.append(make('span', '', concerns[0] || t('noStrongConcerns')));
  overview.append(quickFinding);
  root.append(overview);

  const details = make('details', 'card detail-card');
  details.append(make('summary', '', t('moreDetail')));
  const detailContent = make('div', 'detail-content');
  const timings = result.meta?.clientTimings || result.meta?.timings;

  const groupLabels = {
      source: 'checkSource', claim: 'checkClaim', evidence: 'checkEvidence',
      language: 'checkLanguage', context: 'checkContext', media: 'checkMedia',
    };
    const statusLabels = {
      reassuring: 'groupReassuring', attention: 'groupAttention', mixed: 'groupMixed', limited: 'groupLimited', not_applicable: 'groupNotApplicable',
    };
    const statusIcons = { reassuring: 'check', attention: 'flag', mixed: 'search', limited: 'minus', not_applicable: 'minus' };
    const groupGrid = make('div', 'group-assessment-grid');
    (result.meta?.groupAssessments || []).forEach((group) => {
      const item = make('div', `group-assessment group-${group.status || 'limited'}`);
      item.append(iconNode(statusIcons[group.status] || 'minus'));
      const copy = make('span');
      copy.append(
        make('strong', '', t(groupLabels[group.id] || group.id)),
        make('small', '', t(statusLabels[group.status] || 'groupLimited')),
      );
      item.append(copy);
      groupGrid.append(item);
    });
    detailContent.append(make('h4', '', t('groupOverview')), groupGrid);

    const appendFindings = (titleKey, values, type) => {
      if (!Array.isArray(values) || !values.length) return;
      detailContent.append(make('h4', '', t(titleKey)));
      const list = make('ul', `finding-list finding-list-${type}`);
      values.slice(0, 4).forEach((value) => {
        const row = make('li');
        row.append(iconNode(type === 'concern' ? 'flag' : 'check'), make('span', '', value));
        list.append(row);
      });
      detailContent.append(list);
    };
    appendFindings('topConcerns', local?.concernFindings || result.concernFindings, 'concern');
    appendFindings('topReassuring', local?.reassuringFindings || result.reassuringFindings, 'reassuring');

    const nextSteps = local?.verifyNext || result.verifyNext || [];
    if (nextSteps.length) {
      detailContent.append(make('h4', '', t('nextBestStep')));
      const stepList = make('ol', 'verify-steps');
      nextSteps.slice(0, 3).forEach((value, index) => {
        const row = make('li');
        row.append(make('span', 'step-number', index + 1), make('span', '', value));
        stepList.append(row);
      });
      detailContent.append(stepList);
    }

    const technical = make('details', 'technical-details');
    technical.append(make('summary', '', t('technicalDetails')));
    const technicalBody = make('div', 'technical-body');
    technicalBody.append(make('p', 'body-copy', offlineResultText(result)));
    const limitations = local?.limitations || result.limitations || [];
    if (limitations.length) {
      const list = make('ul');
      limitations.slice(0, 3).forEach((value) => list.append(make('li', '', value)));
      technicalBody.append(list);
    }
    if (timings) {
      const total = timings.totalMs ?? result.meta?.processingMs ?? 0;
      technicalBody.append(make('p', 'performance-line', `${t('performance')}: ${total} ms · ${t('method')}: ${t('methodHeuristic')} · v${result.meta?.heuristicVersion || '—'}`));
    }
    technicalBody.append(make(
      'p',
      'performance-line result-id-line',
      `${t('resultIdLabel')}: ${result.meta?.resultId || result.requestId || '—'} · ${t('pageTypeLabel')}: ${contentTypeLabel(result.contentType)}`,
    ));
  technical.append(technicalBody);
  detailContent.append(technical);
  details.append(detailContent);
  root.append(details);
  $('#btn-again').textContent = t('another');
}

function buildCopyText(result) {
  const local = localizedResult(result);
  const verdict = VERDICTS[result.verdict] || VERDICTS.INSUFFICIENT_EVIDENCE;
  const scoreValue = result.meta?.localAssessmentScore;
  const transparencyValue = result.meta?.pageTransparencyScore;
  const hasClaimScore = Number.isFinite(scoreValue);
  const lines = [
    'VeriSanad',
    `${t('result')}: ${verdictTitle(result, verdict)}`,
    `${hasClaimScore ? t('localIndicatorTitle') : t('pageReviewTitle')}: ${hasClaimScore
      ? `${scoreValue}%`
      : Number.isFinite(transparencyValue) ? `${transparencyValue}%` : t('notScoredCopy')}`,
    `${t('riskTitle')}: ${riskLabel(result)}`,
    `${t('transparencyTitle')}: ${Number.isFinite(transparencyValue) ? `${transparencyValue}%` : 'N/A'}`,
    `${t('claimStatus')}: ${t(claimStatusKey(result.meta?.claimVerificationStatus))}`,
    `${t('pageTypeLabel')}: ${contentTypeLabel(result.contentType)}`,
    `${t('resultIdLabel')}: ${result.meta?.resultId || result.requestId || 'N/A'}`,
    `${t('whatMeans')}: ${local?.summary || result.summary}`,
  ];
  const claim = local?.mainClaim || result.mainClaim?.text;
  if (claim) lines.push(`${t('claimChecked')}: ${claim}`);
  lines.push('', `${t('aboutResult')}: ${offlineResultText(result)}`);
  return lines.join('\n');
}

async function copyResult() {
  if (!lastResult) return;
  try {
    await navigator.clipboard.writeText(buildCopyText(lastResult));
    $('#btn-copy').textContent = t('copied');
  } catch { $('#btn-copy').textContent = t('copyFailed'); }
  setTimeout(() => { $('#btn-copy').textContent = t('copy'); }, 1400);
}

function errorCopy(code) {
  if (code === 'INTEGRITY_CHECK_FAILED') return { icon: '↯', title: t('errorIntegrityTitle'), message: t('errorIntegrity') };
  if (code === 'EXTRACTION_FAILED') return { icon: '↯', title: t('errorExtractionTitle'), message: t('errorExtraction') };
  if (code === 'UNSUPPORTED_PAGE') return { icon: 'i', title: t('errorDemoTitle'), message: t('unsupported') };
  if (code === 'VALIDATION_FAILED') return { icon: '!', title: t('errorValidationTitle'), message: t('errorValidation') };
  if (code === 'LOCAL_ANALYSIS_FAILED') return { icon: '↯', title: t('errorLocalTitle'), message: t('errorLocal') };
  return { icon: '!', title: t('errorGenericTitle'), message: t('errorGeneric') };
}

function showError(code) {
  const copy = errorCopy(code);
  $('#error-icon').textContent = copy.icon;
  $('#error-title').textContent = copy.title;
  $('#error-message').textContent = copy.message;
  const action = $('#error-action'); action.replaceChildren();
  announce(`${copy.title}. ${copy.message}`);
  showScreen('error');
}

async function openSettings() {
  settingsReturnScreen = Object.entries(screens).find(([, node]) => node.classList.contains('active'))?.[0] || 'idle';
  $('#set-debug').checked = settings.debug;
  applyLanguage(settings.language, false);
  $('#diagnostics-output').hidden = true;
  showScreen('settings');
}

async function saveSettingsFromForm() {
  settings.debug = $('#set-debug').checked;
  await saveSettings();
  announce(t('settingsSaved'));
  return true;
}

async function runDiagnostics() {
  const output = $('#diagnostics-output'); output.hidden = false; output.textContent = t('diagnosticRunning');
  const rows = [];
  const engine = globalThis.VeriSanadOfflineAnalyzer;
  const arabic = settings.language === 'ar';
  output.dir = arabic ? 'rtl' : 'ltr';
  if (arabic) {
    rows.push(`المحرك المحلي:     ${engine?.analyze ? 'جاهز' : 'غير متاح'}`);
    rows.push(`إصدار المحرك:      ${engine?.HEURISTIC_VERSION || '?'}`);
    rows.push(`مجموعات القواعد:   ${engine?.RULE_GROUPS?.length || 0}`);
    rows.push(`عدد الفحوص:        ${engine?.CHECK_COUNT || 0}`);
    rows.push('مكان التحليل:      داخل الإضافة');
    rows.push('اتصال خارجي:       لا يوجد');
    rows.push('API أو حساب:       غير مطلوب');
    rows.push('الفحوص السابقة:    لا تُحفظ');
    rows.push(`إصدار الإضافة:     ${EXTENSION_VERSION}`);
    rows.push('اللغة:             العربية');
    rows.push(`معرّف النتيجة:      ${lastResult?.meta?.resultId || lastResult?.requestId || 'لا توجد نتيجة ظاهرة'}`);
  } else {
    rows.push(`Local engine       ${engine?.analyze ? 'READY' : 'UNAVAILABLE'}`);
    rows.push(`Engine version     ${engine?.HEURISTIC_VERSION || '?'}`);
    rows.push(`Rule groups        ${engine?.RULE_GROUPS?.length || 0}`);
    rows.push(`Checks             ${engine?.CHECK_COUNT || 0}`);
    rows.push('Analysis location  THIS EXTENSION');
    rows.push('External network   NONE');
    rows.push('API/account        NOT REQUIRED');
    rows.push('Previous checks    NOT STORED');
    rows.push(`Extension          ${EXTENSION_VERSION}`);
    rows.push(`Language           ${settings.language}`);
    rows.push(`Visible result ID  ${lastResult?.meta?.resultId || lastResult?.requestId || 'NONE'}`);
  }

  output.textContent = rows.join('\n');
  await log('info', 'diagnostics completed', { ok: Boolean(engine?.analyze), checks: engine?.CHECK_COUNT || 0 });
}

async function exportLog() {
  try {
    const stored = await chrome.storage.session.get([LOG_KEY, JOBS_KEY]);
    const entries = Array.isArray(stored[LOG_KEY]) ? stored[LOG_KEY] : [];
    const jobs = stored[JOBS_KEY] && typeof stored[JOBS_KEY] === 'object' ? stored[JOBS_KEY] : {};
    const safePage = (value) => {
      try {
        const parsed = new URL(value);
        return parsed.hostname || 'unavailable';
      } catch { return 'unavailable'; }
    };
    const report = {
      schemaVersion: 4,
      exportedAt: new Date().toISOString(),
      extensionVersion: EXTENSION_VERSION,
      runtimeMode: 'standalone',
      language: settings.language,
      storagePolicy: 'session-only-results-and-diagnostics',
      localEngine: {
        ready: Boolean(globalThis.VeriSanadOfflineAnalyzer?.analyze),
        version: globalThis.VeriSanadOfflineAnalyzer?.HEURISTIC_VERSION || null,
        checkCount: globalThis.VeriSanadOfflineAnalyzer?.CHECK_COUNT || 0,
        ruleGroups: (globalThis.VeriSanadOfflineAnalyzer?.RULE_GROUPS || []).map((group) => ({
          id: group.id,
          checks: group.checks,
        })),
        analysisLocation: 'extension',
        externalNetwork: false,
      },
      latestLocalAssessment: isOfflineHeuristic(lastResult) ? {
        resultId: lastResult.meta?.resultId || lastResult.requestId || null,
        pageFingerprint: lastResult.meta?.pageFingerprint || null,
        analyzedAt: lastResult.meta?.analyzedAt || null,
        contentType: lastResult.contentType || null,
        verdict: lastResult.verdict,
        localAssessmentScore: lastResult.meta?.localAssessmentScore ?? null,
        localAssessmentRawScore: lastResult.meta?.localAssessmentRawScore ?? null,
        localAssessmentBand: lastResult.meta?.localAssessmentBand || null,
        riskLevel: lastResult.meta?.riskLevel || null,
        riskScore: lastResult.meta?.riskScore ?? null,
        pageTransparencyScore: lastResult.meta?.pageTransparencyScore ?? null,
        pageTransparencyBand: lastResult.meta?.pageTransparencyBand || null,
        claimVerificationStatus: lastResult.meta?.claimVerificationStatus || null,
        assessmentBand: lastResult.meta?.assessmentBand || null,
        analysisCoverage: lastResult.meta?.confidenceLevel || null,
        checksPerformed: lastResult.meta?.checksPerformed || 0,
        concernSignals: lastResult.meta?.riskSignalCount || 0,
        reassuringSignals: lastResult.meta?.reassuringSignalCount || 0,
        groupAssessments: lastResult.meta?.groupAssessments || [],
        signalIds: lastResult.meta?.signalIds || [],
        riskSignalDetails: (lastResult.meta?.signalDetails || [])
          .filter((signal) => signal.dimension === 'risk' && signal.direction === 'risk')
          .map((signal) => ({
            id: signal.id,
            severity: signal.severity,
            match: signal.match || null,
          })),
      } : null,
      technicalEventLoggingEnabled: settings.debug,
      technicalEvents: entries,
      jobs: Object.entries(jobs).map(([pageUrl, job]) => ({
        page: safePage(pageUrl),
        status: job?.status || 'unknown',
        updatedAt: job?.updatedAt ? new Date(job.updatedAt).toISOString() : null,
        error: job?.error || null,
        verdict: job?.result?.verdict || null,
        analysisType: job?.result?.meta?.analysisType || null,
        resultId: job?.result?.meta?.resultId || job?.result?.requestId || null,
        pageFingerprint: job?.result?.meta?.pageFingerprint || null,
      })),
      privacy: 'No extracted full-page text, personal API keys, cookies, browser history, or persistent analysis history are included. Match labels come only from the built-in public rule vocabulary.',
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const anchor = make('a');
    anchor.href = url;
    const resultId = lastResult?.meta?.resultId || lastResult?.requestId || 'no-result';
    anchor.download = `verisanad-diagnostic-${resultId}-${Date.now()}.json`;
    anchor.hidden = true;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    announce(t('logExported'));
  } catch (error) {
    console.error('[VeriSanad] diagnostic export failed', error);
    announce(t('exportFailed'));
  }
}

function findJobForActiveTab(jobs) {
  if (!jobs || typeof jobs !== 'object') return [null, null];
  if (activeTab?.url && jobs[activeTab.url]) return [activeTab.url, jobs[activeTab.url]];
  if (!IS_SIDE_PANEL || !Number.isInteger(activeTab?.id)) return [null, null];
  return Object.entries(jobs)
    .filter(([, job]) => job?.tabId === activeTab.id)
    .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))[0] || [null, null];
}

function adoptJobContext(url, job) {
  if (!url || !activeTab) return;
  activeTab = { ...activeTab, url, title: job?.title || activeTab.title || '' };
  updateIdleState();
}

async function restoreState() {
  try {
    if (IS_SIDE_PANEL && activeTab?.id) {
      const key = handoffKey(activeTab.id);
      const handoffStored = await chrome.storage.session.get(key);
      const handoff = handoffStored[key];
      const fresh = handoff?.result && Date.now() - (handoff.updatedAt || 0) <= HANDOFF_TTL_MS;
      if (fresh && (!activeTab.url || handoff.url === activeTab.url)) {
        adoptJobContext(handoff.url, handoff);
        renderResult(handoff.result);
        showScreen('result');
        await chrome.storage.session.remove(key);
        return;
      }
      if (handoff) await chrome.storage.session.remove(key);
    }
    const stored = await chrome.storage.session.get(JOBS_KEY);
    const [jobUrl, job] = findJobForActiveTab(stored[JOBS_KEY]);
    if (jobUrl && jobUrl !== activeTab?.url) adoptJobContext(jobUrl, job);
    if (job?.status === 'running') { showScreen('progress'); startProgress(); return; }
    if (job?.status === 'done' && job.result) {
      renderResult(job.result); showScreen('result');
      await chrome.runtime.sendMessage({ type: 'VERISANAD_CONSUME', url: jobUrl }).catch(() => {});
      return;
    }
    if (job?.status === 'error') { showError(job.error || 'LOCAL_ANALYSIS_FAILED'); return; }
  } catch { /* idle is a safe fallback */ }
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'session') return;
  const key = activeTab?.id ? handoffKey(activeTab.id) : null;
  const handoff = key ? changes[key]?.newValue : null;
  if (IS_SIDE_PANEL && handoff?.result && (!activeTab?.url || handoff.url === activeTab.url)) {
    adoptJobContext(handoff.url, handoff);
    renderResult(handoff.result);
    showScreen('result');
    chrome.storage.session.remove(key).catch(() => {});
    return;
  }
  if (!changes[JOBS_KEY]) return;
  const [jobUrl, job] = findJobForActiveTab(changes[JOBS_KEY].newValue);
  if (!job) return;
  if (jobUrl !== activeTab?.url) adoptJobContext(jobUrl, job);
  if (job.status === 'running') { showScreen('progress'); startProgress(); }
  if (job.status === 'done' && job.result) {
    presentCompletedResult(job.result, jobUrl).catch(() => {});
  }
  if (job.status === 'error') { stopProgress(); showError(job.error || 'LOCAL_ANALYSIS_FAILED'); }
});

if (IS_SIDE_PANEL) {
  chrome.tabs?.onUpdated?.addListener((tabId, changeInfo) => {
    if (tabId === sidePanelTabId && (changeInfo.status || changeInfo.url || changeInfo.title)) scheduleSidePanelSync();
  });
  chrome.tabs?.onActivated?.addListener(({ tabId }) => {
    if (tabId === sidePanelTabId) scheduleSidePanelSync();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleSidePanelSync();
  });
  globalThis.addEventListener('pageshow', scheduleSidePanelSync);
}

$('#btn-analyze').addEventListener('click', runAnalysis);
$('#btn-open-panel-result').addEventListener('click', openFullAnalysis);
$('#btn-close-panel').addEventListener('click', closeSidePanel);
$('#btn-language').addEventListener('click', async () => { applyLanguage(settings.language === 'en' ? 'ar' : 'en'); await saveSettings(); });
$('#btn-settings').addEventListener('click', openSettings);
$('#btn-copy').addEventListener('click', copyResult);
$('#btn-again').addEventListener('click', async () => { lastResult = null; await initIdle(); showScreen('idle'); });
$('#btn-error-back').addEventListener('click', () => showScreen('idle'));
$('#btn-error-retry').addEventListener('click', runAnalysis);
$('#btn-settings-back').addEventListener('click', async () => {
  if (await saveSettingsFromForm()) showScreen(settingsReturnScreen);
});
$('#btn-diagnostics').addEventListener('click', runDiagnostics);
$('#btn-export-log').addEventListener('click', exportLog);
$$('[data-language]').forEach((button) => button.addEventListener('click', () => applyLanguage(button.dataset.language, true)));

(async () => {
  await loadSettings();
  applyLanguage(settings.language, false);
  await initIdle();
  await restoreState();
  log('info', `${IS_SIDE_PANEL ? 'side panel' : 'popup'} opened`, { runtimeMode: 'standalone', language: settings.language, engine: 'on-device' });
})();
