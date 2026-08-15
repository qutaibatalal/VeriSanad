// VeriSanad page extractor. Injected on demand via chrome.scripting.executeScript.
// Runs only when the user clicks "Analyze this content".
(() => {
  const MIN_SELECTION = 40;
  const MIN_TEXT = 80;
  const MAX_TEXT = 25_000;

  function collapse(s) {
    return (s || '').replace(/\s+/g, ' ').trim();
  }

  function meta(selector, attr = 'content') {
    const el = document.querySelector(selector);
    return el ? collapse(el.getAttribute(attr) || el.textContent) : '';
  }

  function getSelectionText() {
    const sel = window.getSelection()?.toString() || '';
    return sel.length >= MIN_SELECTION ? collapse(sel) : null;
  }

  function structuredName(value) {
    if (Array.isArray(value)) return value.map(structuredName).filter(Boolean).join(', ');
    if (value && typeof value === 'object') return collapse(value.name || value.headline || '');
    return collapse(value);
  }

  function getStructuredDataContext() {
    let article = null;
    const schemaTypes = new Set();
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const value = JSON.parse(script.textContent || 'null');
        const queue = Array.isArray(value) ? [...value] : [value];
        while (queue.length) {
          const item = queue.shift();
          if (!item || typeof item !== 'object') continue;
          const types = Array.isArray(item['@type']) ? item['@type'] : [item['@type']];
          types.filter(Boolean).forEach((type) => schemaTypes.add(String(type)));
          if (!article && types.some((type) => /^(?:Article|NewsArticle|Report|BlogPosting|ScholarlyArticle|TechArticle)$/i.test(String(type || '')))) {
            article = item;
          }
          if (Array.isArray(item['@graph'])) queue.push(...item['@graph']);
        }
      } catch { /* Invalid structured data is ignored safely. */ }
    }
    return { article, schemaTypes: [...schemaTypes] };
  }

  function getMetadata(structuredArticle, schemaTypes) {
    const canonical = document.querySelector('link[rel="canonical"]')?.href || '';
    const citationAuthors = [...document.querySelectorAll('meta[name="citation_author"]')]
      .map((node) => collapse(node.getAttribute('content')))
      .filter(Boolean);
    return {
      title:
        meta('meta[property="og:title"]') ||
        meta('meta[name="twitter:title"]') ||
        meta('meta[name="citation_title"]') ||
        collapse(structuredArticle?.headline) ||
        collapse(document.title) ||
        collapse(document.querySelector('h1')?.textContent),
      description: meta('meta[property="og:description"]') || meta('meta[name="description"]'),
      author:
        meta('meta[name="author"]') ||
        meta('meta[property="article:author"]') ||
        citationAuthors.join(', ') ||
        collapse(document.querySelector('[rel="author"], .author, .byline')?.textContent) ||
        structuredName(structuredArticle?.author),
      publishedTime:
        meta('meta[property="article:published_time"]') ||
        meta('meta[name="date"]') ||
        meta('meta[name="citation_publication_date"]') ||
        meta('meta[name="citation_date"]') ||
        document.querySelector('time[datetime]')?.getAttribute('datetime') ||
        collapse(structuredArticle?.datePublished) ||
        '',
      modifiedTime:
        meta('meta[property="article:modified_time"]') ||
        collapse(structuredArticle?.dateModified) ||
        '',
      siteName:
        meta('meta[property="og:site_name"]') ||
        structuredName(structuredArticle?.publisher) ||
        location.hostname,
      canonicalUrl: canonical,
      language: document.documentElement.lang || '',
      section: meta('meta[property="article:section"]'),
      documentType: meta('meta[name="dc.type"]') || meta('meta[name="DC.type"]'),
      journalName: meta('meta[name="citation_journal_title"]'),
      doi: meta('meta[name="citation_doi"]'),
      schemaTypes,
      mainImageUrl: /^https:\/\//.test(meta('meta[property="og:image"]'))
        ? meta('meta[property="og:image"]')
        : undefined,
    };
  }

  // Note: substring class matches are chosen carefully — e.g. [class*="ad-"] would
  // also strip legitimate classes like "lead-image" or "breadcrumb-".
  const STRIP_SELECTOR =
    'nav, header, footer, aside, script, style, noscript, form, iframe, ' +
    '[role="navigation"], [role="banner"], [role="contentinfo"], ' +
    '[class*="cookie"], [id*="cookie"], [class*="advert"], [id*="advert"], [class*="ads-"], [class*="ads_"], ' +
    '[class*="promo"], [class*="newsletter"], [class*="subscribe"], [class*="social"], [class*="share"], [class*="related"], [class*="comment"]';

  function findContainer() {
    const candidates = [
      'article',
      'main',
      '[role="main"]',
      '.article-body',
      '.article-content',
      '.post-content',
      '.entry-content',
      '.story-body',
      '.content-body',
      '#article-body',
      '#content',
    ];
    for (const sel of candidates) {
      const el = document.querySelector(sel);
      if (el && collapse(el.textContent).length >= MIN_TEXT) return el;
    }
    return document.body;
  }

  function extractContent(structuredArticle, metadata) {
    const container = findContainer();
    const clone = container.cloneNode(true);
    clone.querySelectorAll(STRIP_SELECTOR).forEach((el) => el.remove());

    const seen = new Set();
    const paragraphs = [];
    for (const el of clone.querySelectorAll('p, h1, h2, h3, li, blockquote')) {
      const text = collapse(el.textContent);
      if (text.length < MIN_SELECTION) continue;
      const key = text.toLowerCase().slice(0, 120);
      if (seen.has(key)) continue;
      seen.add(key);
      paragraphs.push(text);
    }

    if (paragraphs.length === 0) {
      const body = collapse(clone.textContent);
      if (body.length >= MIN_TEXT) paragraphs.push(body);
    }
    const links = [...clone.querySelectorAll('a[href]')]
      .map((anchor) => {
        try { return new URL(anchor.getAttribute('href'), location.href); }
        catch { return null; }
      })
      .filter((url) => url && ['http:', 'https:'].includes(url.protocol));
    const externalLinks = links.filter((url) => url.hostname !== location.hostname);
    const externalDomains = new Set(externalLinks.map((url) => url.hostname.replace(/^www\./, '')));
    const citationLinks = [...clone.querySelectorAll('a[href]')].filter((anchor) =>
      /source|reference|citation|report|study|data|المصدر|المراجع|دراسة|تقرير/i.test(collapse(anchor.textContent)),
    );
    const images = [...clone.querySelectorAll('img')];
    const imagesWithAlt = images.filter((image) => collapse(image.getAttribute('alt')).length >= 5);
    const sectionLabels = [...clone.querySelectorAll('h2, h3, h4')]
      .map((node) => collapse(node.textContent).toLowerCase());
    const contentText = collapse(clone.textContent);

    return {
      paragraphs,
      pageSignals: {
        wordCount: contentText ? contentText.split(/\s+/).length : 0,
        paragraphCount: paragraphs.length,
        headingCount: clone.querySelectorAll('h1, h2, h3').length,
        linkCount: links.length,
        internalLinkCount: links.length - externalLinks.length,
        externalLinkCount: externalLinks.length,
        externalDomainCount: externalDomains.size,
        citationLinkCount: citationLinks.length,
        quoteCount: clone.querySelectorAll('blockquote, q').length,
        imageCount: images.length,
        imageWithAltCount: imagesWithAlt.length,
        figureCaptionCount: clone.querySelectorAll('figure figcaption').length,
        hasMainLandmark: container.matches('article, main, [role="main"]'),
        hasReferencesSection: sectionLabels.some((label) => /references|sources|citations|المراجع|المصادر/.test(label)),
        hasCorrectionNote: /\b(?:correction|corrected|updated)\b|تصحيح|تحديث/.test(contentText.toLowerCase()),
        hasArticleSchema: Boolean(structuredArticle),
        hasScholarlyMetadata: Boolean(metadata.journalName || metadata.doi
          || metadata.schemaTypes.some((type) => /ScholarlyArticle/i.test(type))),
      },
    };
  }

  // Size controls: selection > title > lead > entity/number-dense > conclusion
  function composeText(paragraphs, metadata) {
    const scored = paragraphs.map((text, i) => {
      const numbers = (text.match(/\d/g) || []).length;
      const capitals = (text.match(/\b[A-Z][a-z]+\b/g) || []).length;
      const density = (numbers + capitals) / Math.max(text.split(' ').length, 1);
      const positionBonus = i === 0 ? 2 : i < 3 ? 1 : 0;
      return { text, score: density + positionBonus, index: i };
    });

    const out = [];
    let length = 0;
    const push = (t) => {
      if (length + t.length > MAX_TEXT) return false;
      out.push(t);
      length += t.length;
      return true;
    };

    if (metadata.title) push(metadata.title);
    // Preserve document order. Reordering high-density paragraphs can detach a
    // number or warning phrase from the sentence that explains it.
    for (const p of scored) {
      if (!push(p.text)) break;
    }
    return out.join('\n\n');
  }

  try {
    const structuredData = getStructuredDataContext();
    const structuredArticle = structuredData.article;
    const metadata = getMetadata(structuredArticle, structuredData.schemaTypes);
    const selectedText = getSelectionText();
    const content = extractContent(structuredArticle, metadata);
    const paragraphs = content.paragraphs;
    metadata.pageSignals = content.pageSignals;
    const mainText = selectedText || composeText(paragraphs, metadata);

    if (!mainText || mainText.length < MIN_TEXT) {
      return { ok: false, error: 'EXTRACTION_FAILED' };
    }

    return {
      ok: true,
      extraction: {
        mode: selectedText ? 'selection' : 'page',
        url: location.href,
        title: metadata.title,
        selectedText,
        mainText,
        metadata,
        preview: mainText.slice(0, 280),
        length: mainText.length,
      },
    };
  } catch (err) {
    return { ok: false, error: 'EXTRACTION_FAILED' };
  }
})();
