import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const siteBase = "https://seong918.github.io/beauty_blog/";
const measurementId = "G-WC42SVESY5";
const referralTrackerUrl = `${siteBase}assets/search-referral-tracker.js`;
const applyChanges = process.argv.includes("--apply");
const publicDirectories = ["compare", "guides", "posts"];
const excludedPublicPaths = new Set([
  "posts/product.html",
  "posts/iope.html",
  "posts/kirin-please-wait-a-moment.html",
  "posts/biodance.html",
]);
const excludedPublicUrls = new Set(
  [...excludedPublicPaths].map((path) => `${siteBase}${path}`),
);
const excludedPublicBasenames = new Set(
  [...excludedPublicPaths].map((path) => path.split("/").at(-1)),
);
const excludedVisibleLabels = [
  "IOPE 잠시만 기다리십시오",
  "잠시만 기다리십시오",
  "Kirin Please Wait a Moment",
];
const publicRootFiles = [
  "404.html",
  "about.html",
  "index.html",
  "llms-full.txt",
  "llms.txt",
  "rankings.html",
  "rss.xml",
  "skin-type.html",
];
const guideLinks = [
  {
    href: "guides/k-beauty-review-rating-distribution-2026.html",
    label: "Why are K-beauty ratings so high? 322,854 reviews analyzed",
  },
  {
    href: "guides/best-k-beauty-moisturizer-dry-vs-combination-skin.html",
    label: "Best K-beauty moisturizers for dry vs combination skin",
  },
  {
    href: "guides/best-korean-serum-for-dry-skin.html",
    label: "Best Korean serum for dry skin: 8 hydrating picks by review data",
  },
  {
    href: "guides/pdrn-vs-hyaluronic-acid-k-beauty-review-data.html",
    label: "PDRN vs hyaluronic acid serum: what does the data say?",
  },
  {
    href: "guides/anua-vs-medicube-pdrn-serum-review-data.html",
    label: "Anua vs Medicube PDRN serum: 44,540 reviews compared",
  },
  {
    href: "guides/k-beauty-products-for-redness-review-data.html",
    label: "Which K-beauty products have the strongest soothing-redness poll signals?",
  },
];
const forbiddenSource = new RegExp(["olive", "young"].join("[\\s_-]*"), "i");
const requiredSitemapDeclarations = [
  `Sitemap: ${siteBase}sitemap.xml`,
  `Sitemap: ${siteBase}sitemap.txt`,
];

function walk(directory) {
  return readdirSync(directory)
    .flatMap((name) => {
      const path = join(directory, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    })
    .filter((path) => /\.(?:html|txt|xml)$/i.test(path));
}

function publicFiles() {
  return [
    ...publicRootFiles,
    ...publicDirectories.flatMap((directory) => walk(directory)),
  ].filter((path) => !excludedPublicPaths.has(relative(".", path).replaceAll("\\", "/")));
}

function removeExcludedItemListEntries(value) {
  if (Array.isArray(value)) return value.map(removeExcludedItemListEntries);
  if (!value || typeof value !== "object") return value;

  const normalized = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "itemListElement" && Array.isArray(child)) {
      normalized[key] = child
        .filter((item) => !excludedPublicUrls.has(item?.url) && !excludedPublicUrls.has(item?.item))
        .map((item, index) => ({
          ...removeExcludedItemListEntries(item),
          position: index + 1,
        }));
    } else {
      normalized[key] = removeExcludedItemListEntries(child);
    }
  }
  return normalized;
}

function stripExcludedReferences(content, file) {
  content = content.replace(
    /<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi,
    (block, json) => {
      try {
        return block.replace(json, JSON.stringify(removeExcludedItemListEntries(JSON.parse(json))));
      } catch {
        return block;
      }
    },
  );

  content = content.replace(
    /<div\b[^>]*class=["'][^"']*\bpost\b[^"']*["'][^>]*>[\s\S]*?(?=<div\b[^>]*class=["'][^"']*\bpost\b|<footer\b)/gi,
    (block) => [...excludedPublicPaths].some((path) => block.includes(`href="${path}"`) || block.includes(`href='${path}'`))
      ? ""
      : block,
  );

  content = content.replace(/<li\b[^>]*>[\s\S]*?<\/li>/gi, (item) => {
    const hasExcludedLink = [...excludedPublicBasenames].some(
      (basename) => item.includes(`href="${basename}"`) || item.includes(`href='${basename}'`)
        || item.includes(`href="posts/${basename}"`) || item.includes(`href='posts/${basename}'`)
        || item.includes(`href="../posts/${basename}"`) || item.includes(`href='../posts/${basename}'`),
    );
    return hasExcludedLink ? "" : item;
  });

  content = content.replace(/<item\b[^>]*>[\s\S]*?<\/item>/gi, (item) => (
    [...excludedPublicUrls].some((url) => item.includes(url)) ? "" : item
  ));
  if (file === "llms-full.txt") {
    content = content
      .split(/(?=^## )/m)
      .filter((section) => ![...excludedPublicUrls].some((url) => section.includes(url)))
      .join("");
  }
  // HTML and XML files are frequently minified to one line. Line-based filtering would erase the
  // entire document when one excluded label appears, so reserve it for line-oriented text files.
  if (file.endsWith(".txt")) {
    content = content
      .split(/\r?\n/)
      .filter((line) => ![...excludedPublicUrls].some((url) => line.includes(url)))
      .filter((line) => !excludedVisibleLabels.some((label) => line.includes(label)))
      .join("\n");
  }

  return content;
}

function verifyExcludedReferenceNormalization() {
  const compactHtml = '<!DOCTYPE html><html><body><div class="post"><a href="posts/valid.html">Valid</a></div><div class="post"><a href="posts/biodance.html">Biodance 잠시만 기다리십시오…</a></div><footer>Footer</footer></body></html>';
  const normalizedHtml = stripExcludedReferences(compactHtml, "index.html");
  if (!normalizedHtml.includes("<!DOCTYPE html>") || !normalizedHtml.includes("posts/valid.html") || normalizedHtml.includes("posts/biodance.html")) {
    throw new Error("Excluded-reference normalization corrupted compact HTML.");
  }

  const compactXml = `<rss><channel><item><link>${siteBase}posts/biodance.html</link></item><item><link>${siteBase}posts/valid.html</link></item></channel></rss>`;
  const normalizedXml = stripExcludedReferences(compactXml, "rss.xml");
  if (!normalizedXml.includes("<rss>") || !normalizedXml.includes("posts/valid.html") || normalizedXml.includes("posts/biodance.html")) {
    throw new Error("Excluded-reference normalization corrupted compact XML.");
  }
}

verifyExcludedReferenceNormalization();

function stripSourceRetailer(content) {
  let normalized = content;
  const sourceProductLinks = [];

  // Keep the dated first-party product citation in published articles. Other source-retailer
  // mentions are still generalized below, but removing this anchor would also remove the only
  // auditable goodsNo from the deployed page.
  normalized = normalized.replace(
    /<a\b[^>]*href=["'][^"']*oliveyoung[^"']*[?&]goodsNo=[A-Z0-9]+[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
    (link) => {
      const token = `__KB_SOURCE_PRODUCT_LINK_${sourceProductLinks.length}__`;
      sourceProductLinks.push(link);
      return token;
    },
  );

  normalized = normalized.replace(
    /<li\b[^>]*>(?:(?!<\/li>)[\s\S])*?(?:https?:\/\/[^"'<>]*oliveyoung[^"'<>]*|olive[\s_-]*young)(?:(?!<\/li>)[\s\S])*?<\/li>/gi,
    "",
  );
  normalized = normalized.replace(
    /<a\b[^>]*href=["'][^"']*oliveyoung[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
    "",
  );
  normalized = normalized.replace(
    /if\(h\.indexOf\(['"]oliveyoung['"]\)>-1\)return['"]oliveyoung['"];/gi,
    "",
  );

  const replacements = [
    [/Olive Young Korea review records/gi, "K-beauty retail review records"],
    [/Olive Young Korea aggregate review data/gi, "aggregate K-beauty retail review data"],
    [/Olive Young aggregate review data/gi, "aggregate K-beauty review data"],
    [/Olive Young Korea aggregates/gi, "K-beauty retail aggregates"],
    [/Olive Young Korea product page/gi, "captured K-beauty retail product page"],
    [/Olive Young Korea aggregate data/gi, "aggregate K-beauty retail data"],
    [/Olive Young Review Signals/gi, "K-Beauty Review Signals"],
    [/Olive Young review signals/gi, "K-beauty review signals"],
    [/Olive Young rankings/gi, "K-beauty retail rankings"],
    [/Olive Young skincare analyses/gi, "K-beauty skincare analyses"],
    [/Olive Young page/gi, "source retail page"],
    [/Olive Young Korea/gi, "a Korean K-beauty retail platform"],
    [/Olive Young/gi, "K-beauty retail"],
    [/olive-youn(?:g)?/gi, "k-beauty"],
  ];

  for (const [pattern, replacement] of replacements) {
    normalized = normalized.replace(pattern, replacement);
  }

  normalized = normalized.replace(
    /The links below search Amazon US and (?:the source retailer's|K-beauty retail's) US storefront\./gi,
    "The shopping links below open current retailer searches.",
  );
  normalized = normalized.replace(
    /the dated a Korean K-beauty retail platform shelf figure/gi,
    "the dated Korean retail shelf figure",
  );
  normalized = normalized.replace(/captured captured K-beauty/gi, "captured K-beauty");
  normalized = normalized.replace(/\.\s+\.<\/em>/g, ".</em>");

  normalized = normalized.replace(/__KB_SOURCE_PRODUCT_LINK_(\d+)__/g, (_, index) => (
    sourceProductLinks[Number(index)] ?? ""
  ));

  return normalized;
}

function contentWithoutAllowedSourceLinks(content) {
  return content.replace(
    /<a\b[^>]*href=["'][^"']*oliveyoung[^"']*[?&]goodsNo=[A-Z0-9]+[^"']*["'][^>]*>[\s\S]*?<\/a>/gi,
    "",
  );
}

function verifySourceProductLinkPreservation() {
  const source = '<p>Captured on date. <a href="https://www.oliveyoung.co.kr/store/goods/getGoodsDetail.do?goodsNo=A000000000001" rel="nofollow noopener">Open the source listing.</a></p>';
  const normalized = stripSourceRetailer(source);
  if (!normalized.includes('goodsNo=A000000000001') || !normalized.includes('Open the source listing.')) {
    throw new Error("Source-product citation normalization removed the auditable goodsNo link.");
  }
  if (forbiddenSource.test(contentWithoutAllowedSourceLinks(normalized))) {
    throw new Error("Source-product citation normalization left an unscoped retailer reference.");
  }
}

verifySourceProductLinkPreservation();

function ensureHomepageLinks(content) {
  if (!content.includes("cosmetics-loving developer")) {
    content = content.replace(
      /(<p class="tag">[\s\S]*?<\/p>)/i,
      '$1<p style="font-size:15px;color:#444">Built by a <a href="about.html">cosmetics-loving developer</a> to turn hard-to-compare review signals into more useful buying context.</p>',
    );
  }

  const guideBlock = `<div data-section="evergreen-guides" style="background:#f5f7ef;border:1px solid #dfe5d2;border-radius:10px;padding:14px 16px;margin:1.4em 0"><b>Start with research, not a product name</b><p style="margin:.45em 0 0">${guideLinks
    .map(({ href, label }) => `<a href="${href}">${label}</a>`)
    .join("<br>")}</p></div>`;
  const existingGuideBlock = /<div\b[^>]*data-section=["']evergreen-guides["'][^>]*>[\s\S]*?<\/div>/i;
  content = existingGuideBlock.test(content)
    ? content.replace(existingGuideBlock, guideBlock)
    : content.replace(/<div class="post">/i, `${guideBlock}<div class="post">`);

  return content;
}

function ensureSkinTypeSearchCopy(content) {
  const title = "K-Beauty by Skin Type: Dry, Combination & Oily Poll Data";
  const description = "Compare 50 K-beauty skincare products by captured dry, combination, oily, and gentle poll shares. Shopping context only—not proof of individual skin fit.";

  content = content
    .replace(/<title>[\s\S]*?<\/title>/i, `<title>${title}</title>`)
    .replace(/<meta\s+name=["']description["'][^>]*>/i, `<meta name="description" content="${description}">`)
    .replace(/<meta\s+property=["']og:title["'][^>]*>/i, `<meta property="og:title" content="${title}">`)
    .replace(/<meta\s+property=["']og:description["'][^>]*>/i, `<meta property="og:description" content="${description}">`)
    .replace(/<meta\s+name=["']twitter:title["'][^>]*>/i, `<meta name="twitter:title" content="${title}">`)
    .replace(/<meta\s+name=["']twitter:description["'][^>]*>/i, `<meta name="twitter:description" content="${description}">`)
    .replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, `<h1>${title}</h1>`)
    .replace(
      /<p class=["']tag["']>[\s\S]*?<\/p>/i,
      '<p class="tag">Compare 50 covered skincare products by captured dry-, combination-, and oily-skin poll shares, plus a separate gentle-response view. These are representation signals, not product-fit scores.</p>',
    );

  content = content.replace(
    /<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/i,
    (block, json) => {
      try {
        const data = JSON.parse(json);
        const nodes = Array.isArray(data?.["@graph"]) ? data["@graph"] : [data];
        const collection = nodes.find((node) => node?.["@type"] === "CollectionPage");
        if (collection) {
          collection.name = title;
          collection.description = description;
          collection.dateModified = "2026-09-20";
        }
        return block.replace(json, JSON.stringify(data));
      } catch {
        return block;
      }
    },
  );

  const shortcuts = '<p data-section="skin-type-shortcuts" style="background:#f5f7ef;border:1px solid #dfe5d2;border-radius:10px;padding:12px 14px"><b>Need a shorter shortlist?</b> Start with the <a href="guides/best-k-beauty-moisturizer-dry-vs-combination-skin.html">five-product dry vs combination moisturizer comparison</a>, or compare <a href="guides/anua-vs-medicube-pdrn-serum-review-data.html">Anua vs Medicube PDRN serum data</a>.</p>';
  const existingShortcuts = /<p\b[^>]*data-section=["']skin-type-shortcuts["'][^>]*>[\s\S]*?<\/p>/i;
  return existingShortcuts.test(content)
    ? content.replace(existingShortcuts, shortcuts)
    : content.replace(/(<p class=["']tag["']>[\s\S]*?<\/p>)/i, `$1${shortcuts}`);
}

function verifySkinTypeSearchCopy() {
  const fixture = '<!doctype html><html><head><meta name="description" content="old"><meta property="og:title" content="old"><meta property="og:description" content="old"><meta name="twitter:title" content="old"><meta name="twitter:description" content="old"><title>Old title</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"CollectionPage","name":"Old","description":"Old"}]}</script></head><body><h1>Old heading</h1><p class="tag">Old intro</p></body></html>';
  const normalized = ensureSkinTypeSearchCopy(fixture);
  const json = JSON.parse(normalized.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/i)?.[1] ?? "{}");
  const collection = json?.["@graph"]?.find((node) => node?.["@type"] === "CollectionPage");
  if (!normalized.includes("K-Beauty by Skin Type") || !normalized.includes('data-section="skin-type-shortcuts"') || collection?.dateModified !== "2026-09-20") {
    throw new Error("Skin-type search-copy normalization failed its fixture check.");
  }
}

verifySkinTypeSearchCopy();

function ensureAboutProfile(content) {
  content = content.replace(
    /<p class="tag">[\s\S]*?<\/p>/i,
    '<p class="tag">Built by betterdxd, a cosmetics-loving developer who wants data to make product research more useful—not more confusing.</p>',
  );
  content = content.replace(
    /<h2>Who runs this<\/h2><p>[\s\S]*?<\/p>/i,
    "<h2>Who runs this</h2><p>This site is written and maintained by <strong>betterdxd</strong>, a cosmetics-loving developer and the editor of this site. I use code to line up aggregate review fields consistently, then add editorial judgment about what the numbers can and cannot support. My goal is to create practical context that helps readers ask better questions before buying.</p>",
  );
  content = content.replace(
    /Every post includes a footer link to the product's source retail page so readers can compare the current display with the dated snapshot; the source page can change after capture\./gi,
    "Every post states its capture date and data limits so readers can distinguish a dated snapshot from current retail information.",
  );
  content = content.replace(
    /Every page links back to its source retailer and states the snapshot date so readers can check newer information\./gi,
    "Every page states its snapshot date and data limits so readers know when newer information may be needed.",
  );

  const guideSection = `<section data-section="evergreen-guides"><h2>Start with a research question</h2><p>Begin with the original <a href="guides/k-beauty-review-rating-distribution-2026.html">322,854-record rating-distribution report</a>, then try the <a href="guides/best-k-beauty-moisturizer-dry-vs-combination-skin.html">dry vs combination skin moisturizer guide</a>, the <a href="guides/pdrn-vs-hyaluronic-acid-k-beauty-review-data.html">PDRN vs hyaluronic acid data guide</a>, the <a href="guides/anua-vs-medicube-pdrn-serum-review-data.html">Anua vs Medicube PDRN comparison</a>, or the <a href="guides/k-beauty-products-for-redness-review-data.html">soothing-redness review-poll guide</a>.</p></section>`;
  const existingGuideSection = /<section\b[^>]*data-section=["']evergreen-guides["'][^>]*>[\s\S]*?<\/section>|<h2>Start with a question<\/h2><p>[\s\S]*?<\/p>/i;
  content = existingGuideSection.test(content)
    ? content.replace(existingGuideSection, guideSection)
    : content.replace(/<h2>Affiliate disclosure<\/h2>/i, `${guideSection}<h2>Affiliate disclosure</h2>`);

  return content;
}

function ensureRankingsReportLink(content) {
  const reportBlock = '<p data-section="rating-distribution-report" style="background:#f5f7ef;border:1px solid #dfe5d2;border-radius:10px;padding:12px 14px"><b>New data report:</b> The star averages below sit in a narrow range. See what changes when review-base size is added in the <a href="guides/k-beauty-review-rating-distribution-2026.html">analysis of 322,854 displayed review records</a>, with a downloadable CSV.</p>';
  const existingReportBlock = /<p\b[^>]*data-section=["']rating-distribution-report["'][^>]*>[\s\S]*?<\/p>/i;
  return existingReportBlock.test(content)
    ? content.replace(existingReportBlock, reportBlock)
    : content.replace(/(<p class="tag">[\s\S]*?<\/p>)/i, `$1${reportBlock}`);
}

function ensureLlmsGuideLinks(content) {
  const guideSection = [
    "## Data reports and evergreen guides",
    "",
    ...guideLinks.map(({ href, label }) => `- [${label}](${siteBase}${href})`),
    "",
  ].join("\n");
  const existingGuideSection = /## Data reports and evergreen guides\n[\s\S]*?(?=## Meta)/i;
  if (existingGuideSection.test(content)) {
    return content.replace(existingGuideSection, `${guideSection}\n`);
  }
  return content.replace(/\n## Meta\n/i, `\n${guideSection}\n## Meta\n`);
}

function ensureMeasurement(content) {
  const externalTag = new RegExp(
    `<script\\b[^>]*src=["']https://www\\.googletagmanager\\.com/gtag/js\\?id=${measurementId}["'][^>]*>\\s*</script>`,
    "gi",
  );
  const markedBootstrap = /<script\b[^>]*data-kbdd-ga4=["'][^"']+["'][^>]*>[\s\S]*?<\/script>/gi;
  const legacyBootstrap = new RegExp(
    `<script>window\\.dataLayer=window\\.dataLayer\\|\\|\\[\\];function gtag\\(\\)\\{dataLayer\\.push\\(arguments\\)\\}gtag\\('js',new Date\\(\\)\\);gtag\\('config','${measurementId}'\\)</script>`,
    "gi",
  );
  content = content.replace(externalTag, "").replace(markedBootstrap, "").replace(legacyBootstrap, "");

  const bootstrap = `<script data-kbdd-ga4="${measurementId}">(function(){var p=new URLSearchParams(location.search);if((p.get('utm_source')||'').toLowerCase()==='healthcheck')return;window.dataLayer=window.dataLayer||[];window.gtag=function(){window.dataLayer.push(arguments)};window.gtag('js',new Date());window.gtag('config','${measurementId}');var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id=${measurementId}';document.head.appendChild(s)})();</script>`;
  content = content.replace(/<\/head>/i, `${bootstrap}</head>`);

  const trackerTag = `<script defer src="${referralTrackerUrl}" data-kbdd-tracker="search-referrals-v1"></script>`;
  const existingTracker = /<script\b[^>]*src=["'][^"']*search-referral-tracker\.js[^"']*["'][^>]*>\s*<\/script>/gi;
  content = content.replace(existingTracker, "");
  return content.replace(/<\/head>/i, `${trackerTag}</head>`);
}

function normalizeRobots(content) {
  const required = new Set(requiredSitemapDeclarations);
  const lines = content
    .trimEnd()
    .split(/\r?\n/)
    .filter((line) => !required.has(line.trim()));
  const guideIndex = lines.findIndex((line) => line.startsWith("# LLM guide:"));

  if (guideIndex >= 0) {
    lines.splice(guideIndex, 0, ...requiredSitemapDeclarations);
  } else {
    if (lines.at(-1) !== "") lines.push("");
    lines.push(...requiredSitemapDeclarations);
  }

  return `${lines.join("\n")}\n`;
}

function canonicalFromHtml(content) {
  return content.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1]
    ?? content.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i)?.[1]
    ?? null;
}

function expectedUrlForFile(file) {
  const normalized = relative(".", file).replaceAll("\\", "/");
  return normalized === "index.html" ? siteBase : `${siteBase}${normalized}`;
}

function existingLastModified() {
  const sitemap = readFileSync("sitemap.xml", "utf8");
  const values = new Map();
  for (const match of sitemap.matchAll(
    /<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?\s*<\/url>/g,
  )) {
    if (match[2]) values.set(match[1], match[2]);
  }
  return values;
}

function rebuildSitemap(files) {
  const previousDates = existingLastModified();
  const entries = new Map();

  for (const file of files.filter((path) => path.endsWith(".html") && path !== "404.html")) {
    if (excludedPublicPaths.has(relative(".", file).replaceAll("\\", "/"))) continue;
    const content = readFileSync(file, "utf8");
    const canonical = canonicalFromHtml(content);
    if (!canonical || canonical !== expectedUrlForFile(file)) continue;

    const pageDate = content.match(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
      ?? content.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
      ?? previousDates.get(canonical)
      ?? null;
    entries.set(canonical, pageDate);
  }

  const rootOrder = [
    siteBase,
    `${siteBase}rankings.html`,
    `${siteBase}skin-type.html`,
    `${siteBase}about.html`,
  ];
  const urls = [...entries.keys()].sort((a, b) => {
    const aRoot = rootOrder.indexOf(a);
    const bRoot = rootOrder.indexOf(b);
    if (aRoot !== -1 || bRoot !== -1) {
      return (aRoot === -1 ? Number.MAX_SAFE_INTEGER : aRoot)
        - (bRoot === -1 ? Number.MAX_SAFE_INTEGER : bRoot);
    }
    return a.localeCompare(b);
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((url) => {
      const lastModified = entries.get(url);
      return lastModified
        ? `  <url><loc>${url}</loc><lastmod>${lastModified}</lastmod></url>`
        : `  <url><loc>${url}</loc></url>`;
    }),
    "</urlset>",
    "",
  ].join("\n");
  const text = `${urls.join("\n")}\n`;

  return { xml, text, count: urls.length };
}

const formatWords = new Set([
  "serum", "cream", "ampoule", "lotion", "mist", "toner", "mask", "gel", "balm", "essence",
  "emulsion", "cleanser", "sunscreen", "oil", "pad", "pads", "shot", "booster",
]);
const guideTopics = [
  { href: "guides/pdrn-vs-hyaluronic-acid-k-beauty-review-data.html", label: "PDRN vs hyaluronic acid: what the review data says", test: /pdrn|hyaluronic/i },
  { href: "guides/anua-vs-medicube-pdrn-serum-review-data.html", label: "Anua vs Medicube PDRN serum comparison", test: /anua|medicube/i },
  { href: "guides/k-beauty-products-for-redness-review-data.html", label: "Which K-beauty products show the strongest soothing-redness signals?", test: /cica|heartleaf|madeca|centell|sooth|redness|barrier|calming|atobarrier|cicaplast|panthenol|teca|zinc|trouble/i },
  { href: "guides/best-k-beauty-moisturizer-dry-vs-combination-skin.html", label: "Best K-beauty moisturizer for dry vs combination skin", test: /cream|lotion|balm|moistur|emulsion|squalane/i },
  { href: "guides/k-beauty-review-rating-distribution-2026.html", label: "Why K-beauty ratings cluster near five stars: 322,854 records analyzed", test: /./ },
];

function isSurfacedPost(file, content) {
  const rel = relative(".", file).replaceAll("\\", "/");
  if (!rel.startsWith("posts/") || excludedPublicPaths.has(rel)) return false;
  if (/<meta name="robots" content="[^"]*noindex/i.test(content) || /http-equiv=["']refresh["']/i.test(content)) return false;
  return true;
}

function postCatalog(files) {
  const rows = [];
  for (const file of files) {
    if (!file.startsWith("posts/") || !file.endsWith(".html")) continue;
    const content = readFileSync(file, "utf8");
    if (!isSurfacedPost(file, content)) continue;
    const rawTitle = content.match(/<title>([^<]*)<\/title>/i)?.[1] ?? file;
    const name = rawTitle.split(":")[0].trim();
    const words = name.toLowerCase().split(/\s+/);
    const format = [...words].reverse().find((w) => formatWords.has(w.replace(/[^a-z]/g, ""))) ?? "";
    const date = content.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"/)?.[1]
      ?? content.match(/article:published_time" content="(\d{4}-\d{2}-\d{2})/)?.[1] ?? "";
    rows.push({ file: relative(".", file).replaceAll("\\", "/"), name, brand: words[0] ?? "", format, date });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

function pickRelated(self, catalog, limit = 4) {
  const others = catalog.filter((row) => row.file !== self.file);
  const chosen = [];
  const add = (rows) => { for (const row of rows) if (chosen.length < limit && !chosen.includes(row)) chosen.push(row); };
  add(others.filter((row) => row.brand && row.brand === self.brand));
  add(others.filter((row) => row.format && row.format === self.format));
  add(others);
  return chosen;
}

function relatedListHtml(items) {
  return `<ul style="margin:.5em 0 0;padding-left:1.2em">${items.map((it) => `<li><a href="${siteBase}${it.href}">${it.label}</a></li>`).join("")}</ul>`;
}

function injectSection(content, sectionHtml, marker) {
  const existing = new RegExp(`<section\\b[^>]*data-section=["']${marker}["'][^>]*>[\\s\\S]*?<\\/section>`, "i");
  if (existing.test(content)) return content.replace(existing, sectionHtml);
  if (/<footer\b/i.test(content)) return content.replace(/<footer\b/i, `${sectionHtml}<footer`);
  return content.replace(/<\/body>/i, `${sectionHtml}</body>`);
}

// Every post links to 4 sibling reviews (same brand, then same format, then newest) and one topical
// guide. Before this no post linked to any other post, so crawlers had no path into the archive and
// the guides (the only pages earning impressions) passed no authority to the reviews.
function ensureRelatedReads(content, file, catalog) {
  if (!isSurfacedPost(file, content)) return content;
  const rel = relative(".", file).replaceAll("\\", "/");
  const self = catalog.find((row) => row.file === rel);
  if (!self) return content;
  const posts = pickRelated(self, catalog).map((row) => ({ href: row.file, label: row.name }));
  const guide = guideTopics.find((g) => g.test.test(self.name)) ?? guideTopics.at(-1);
  const items = [...posts, { href: guide.href, label: `Guide: ${guide.label}` }];
  const section = `<section data-section="related-reads" style="background:#f5f7ef;border:1px solid #dfe5d2;border-radius:10px;padding:14px 16px;margin:1.6em 0"><h2 style="margin:0;font-size:1.05em;border:0;padding:0">Related reviews and guides</h2>${relatedListHtml(items)}</section>`;
  return injectSection(content, section, "related-reads");
}

// Guides link back to the product reviews they draw on, so authority flows both ways.
function ensureGuidePostLinks(content, file, catalog) {
  const rel = relative(".", file).replaceAll("\\", "/");
  const topic = guideTopics.find((g) => g.href === rel);
  if (!topic) return content;
  const matched = topic.test.source === "." ? catalog : catalog.filter((row) => topic.test.test(row.name));
  const items = (matched.length >= 3 ? matched : catalog).slice(0, 6).map((row) => ({ href: row.file, label: row.name }));
  if (items.length === 0) return content;
  const section = `<section data-section="related-reviews" style="background:#f5f7ef;border:1px solid #dfe5d2;border-radius:10px;padding:14px 16px;margin:1.6em 0"><h2 style="margin:0;font-size:1.05em;border:0;padding:0">Product reviews behind this guide</h2>${relatedListHtml(items)}</section>`;
  return injectSection(content, section, "related-reviews");
}

const files = publicFiles();
const changed = [];
const catalog = postCatalog(files);

for (const file of files) {
  const original = readFileSync(file, "utf8");
  let normalized = stripExcludedReferences(original, file);
  if (file.startsWith("posts/")) normalized = ensureRelatedReads(normalized, file, catalog);
  if (file.startsWith("guides/")) normalized = ensureGuidePostLinks(normalized, file, catalog);
  normalized = stripSourceRetailer(normalized);
  if (file === "index.html") normalized = ensureHomepageLinks(normalized);
  if (file === "skin-type.html") normalized = ensureSkinTypeSearchCopy(normalized);
  if (file === "about.html") normalized = ensureAboutProfile(normalized);
  if (file === "rankings.html") normalized = ensureRankingsReportLink(normalized);
  if (file === "llms.txt") normalized = ensureLlmsGuideLinks(normalized);
  if (file.endsWith(".html")) normalized = ensureMeasurement(normalized);

  if (forbiddenSource.test(contentWithoutAllowedSourceLinks(normalized))) {
    throw new Error(`Source-retailer reference remains after normalization: ${file}`);
  }
  if (normalized !== original) {
    changed.push(file);
    if (applyChanges) writeFileSync(file, normalized);
  }
}

const sitemap = rebuildSitemap(files);
const oldSitemap = readFileSync("sitemap.xml", "utf8");
if (oldSitemap !== sitemap.xml) {
  changed.push("sitemap.xml");
  if (applyChanges) writeFileSync("sitemap.xml", sitemap.xml);
}
const oldTextSitemap = existsSync("sitemap.txt") ? readFileSync("sitemap.txt", "utf8") : "";
if (oldTextSitemap !== sitemap.text) {
  changed.push("sitemap.txt");
  if (applyChanges) writeFileSync("sitemap.txt", sitemap.text);
}
const oldRobots = readFileSync("robots.txt", "utf8");
const normalizedRobots = normalizeRobots(oldRobots);
if (oldRobots !== normalizedRobots) {
  changed.push("robots.txt");
  if (applyChanges) writeFileSync("robots.txt", normalizedRobots);
}

if (changed.length > 0 && !applyChanges) {
  console.error(`Public SEO normalization required for ${changed.length} file(s):`);
  for (const file of changed) console.error(`- ${file}`);
  process.exitCode = 1;
} else {
  console.log(
    `${applyChanges ? "Normalized" : "Validated"} ${files.length} public file(s); sitemap contains ${sitemap.count} canonical URL(s).`,
  );
  if (changed.length > 0) {
    for (const file of changed) console.log(`- ${file}`);
  }
}
