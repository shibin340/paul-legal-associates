const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const { loadSource } = require('./load-source');
const { verifyArticleInventory, loadReviewedArticleInventory } = require('./verify-article-inventory');

const build = path.resolve(__dirname, '../build');
const origin = 'https://paullegalassociates.com';
const readPage = route => fs.readFileSync(path.join(build, route.slice(1), 'index.html'), 'utf8');
const legacyRedirects = require('../src/legacy-redirects.json');
const pagePaths = [];
const redirectPaths = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const filename = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(filename);
    else if (entry.name === 'index.html') {
      const relative = path.relative(build, path.dirname(filename));
      const route = relative ? `/${relative}/` : '/';
      if (Object.prototype.hasOwnProperty.call(legacyRedirects, route)) redirectPaths.push(route);
      else pagePaths.push(route);
    }
  }
}
walk(build);
const routes = new Set(pagePaths);
const sitemap = [...fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8').matchAll(/<loc>(.*?)<\/loc>/g)].map(m => m[1]);
assert.equal(pagePaths.length, 270, 'Unexpected change to the reviewed content inventory');
assert.deepEqual(redirectPaths.sort(), Object.keys(legacyRedirects).sort(), 'Missing legacy redirect artifact');
for (const [oldRoute, targetRoute] of Object.entries(legacyRedirects)) {
  assert(routes.has(targetRoute), `${oldRoute}: redirect target is not an existing canonical page`);
  assert(!Object.prototype.hasOwnProperty.call(legacyRedirects, targetRoute), `${oldRoute}: chained redirect`);
  assert(!sitemap.includes(origin + oldRoute), `${oldRoute}: legacy URL leaked into sitemap`);
  const d = new JSDOM(readPage(oldRoute), { url: origin + oldRoute }).window.document;
  assert.equal(d.querySelector('meta[http-equiv="refresh"]')?.content, `0; url=${origin + targetRoute}`, `${oldRoute}: missing instant permanent redirect`);
  assert.equal(d.querySelectorAll('link[rel="canonical"]').length, 1, `${oldRoute}: canonical count`);
  assert.equal(d.querySelector('link[rel="canonical"]').href, origin + targetRoute, `${oldRoute}: wrong canonical target`);
  assert(d.querySelector(`a[href="${targetRoute}"]`), `${oldRoute}: missing accessible fallback link`);
  assert.equal(d.querySelectorAll('script').length, 0, `${oldRoute}: redirect must work without JavaScript`);
}
const pageUpdates = require('../src/pageUpdates.json');
const preparationReviewDates = require('../src/preparationPageReview.json');
const { sections: preparationSections, verifyPreparationReviewDates } = require('./verify-preparation-review-dates');
verifyPreparationReviewDates(preparationReviewDates, pageUpdates);
const datedSitemap = [...fs.readFileSync(path.join(build, 'sitemap.xml'), 'utf8').matchAll(/<url><loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod><\/url>/g)];
assert.equal(datedSitemap.length, Object.keys(pageUpdates).length, 'Missing or manufactured sitemap dates');
for (const [, url, date] of datedSitemap) assert.equal(date, pageUpdates[new URL(url).pathname], `Unmaintained sitemap date: ${url}`);
assert.equal(sitemap.length, new Set(sitemap).size, 'Duplicate sitemap URLs');
assert.equal(sitemap.length, 262, 'Unexpected change to the reviewed sitemap inventory');
const serviceTopics = require('../src/serviceTopics.json');
const heldArticleRoutes = new Set(require('../src/seo-awaiting-review.json').map(slug => `/insights/${slug}/`));
const serviceSlugs = serviceTopics.flatMap(topic => topic.members);
const decisionGuides = loadSource(path.resolve(__dirname, '../src/serviceDecisionGuideData.ts')).remainingDecisionGuides;
const articleContentPaths = require('../src/data/articleContentPaths.json');
const articleSummaries = require('../src/data/articleIndex.json');
const { serviceReading, insightServiceLinks } = loadSource(path.resolve(__dirname, '../src/serviceReading.ts'));
verifyArticleInventory(articleSummaries, loadReviewedArticleInventory(), require('../src/seo-awaiting-review.json'));
const { getRelatedArticles } = loadSource(path.resolve(__dirname, '../src/data/articles.ts'));
const heldSlugs = new Set(require('../src/seo-awaiting-review.json'));
for (const article of articleSummaries) {
  const related = getRelatedArticles(article);
  assert(related.every(item => !heldSlugs.has(item.slug) && item.slug !== article.slug), `${article.slug}: held/self article recommendation`);
}
const employmentRelated = getRelatedArticles(articleSummaries.find(article => article.slug === 'labour-code-readiness-2026'));
assert(employmentRelated.some(article => article.slug === 'pf-esic-factory-contract-labour-compliance'), 'Employment recommendation lost relevant workforce support');
assert(employmentRelated.every(article => !article.slug.startsWith('property-')), 'Employment sidebar contains unrelated property recommendations');
assert.equal(articleSummaries.length, 177, 'Unexpected article inventory');
assert(articleSummaries.every(article => !('content' in article)), 'Article bodies leaked into shared metadata');
assert.equal(serviceSlugs.length, 83, 'Topic map must cover all 83 practices');
assert.equal(new Set(serviceSlugs).size, 83, 'Practice assigned to multiple topics');
for (const topic of serviceTopics) {
  assert(topic.members.includes(topic.hub), `${topic.id}: missing topic hub`);
  assert(topic.featured.every(slug => topic.members.includes(slug)), `${topic.id}: featured service outside topic`);
}
let links = 0;
const titles = new Map();
for (const route of pagePaths) {
  const dom = new JSDOM(readPage(route), { url: origin + route });
  const d = dom.window.document;
  const payload = d.querySelector('#route-content');
  if (route.startsWith('/insights/') && route !== '/insights/') {
    const slug = route.split('/')[2];
    assert(payload, `${route}: missing hydration article body`);
    const article = JSON.parse(payload.textContent);
    assert.equal(article.slug, slug, `${route}: unrelated article payload`);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(build, articleContentPaths[slug].slice(1)), 'utf8')), article, `${route}: fetched article differs from static payload`);
    assert(article.content.some(section => section.paragraphs?.some(text => d.querySelector('main').textContent.includes(text))), `${route}: article text missing from initial HTML`);
  } else assert(!payload, `${route}: unrelated article body shipped`);
  assert(d.title.trim(), `${route}: missing title`);
  assert(!titles.has(d.title), `${route}: duplicate title shared with ${titles.get(d.title)}`);
  titles.set(d.title, route);
  assert.equal(d.querySelectorAll('h1').length, 1, `${route}: H1`);
  assert(d.querySelector('main').textContent.trim().length > 100, `${route}: empty main`);
  assert(d.querySelector('header a[href="/"]'), `${route}: missing initial navigation`);
  assert(d.querySelector('header a[href="/contact/"]'), `${route}: missing header contact path`);
  assert.equal(d.querySelectorAll('link[rel="canonical"]').length, 1, `${route}: canonical count`);
  assert.equal(d.querySelector('link[rel="canonical"]').href, origin + route, `${route}: canonical URL`);
  assert.equal(d.querySelector('meta[property="og:url"]').content, origin + route, `${route}: og:url`);
  assert.equal(d.querySelectorAll('meta[name="description"]').length, 1, `${route}: description count`);
  const graphScript = d.querySelector('#seo-graph[type="application/ld+json"]');
  assert.equal(d.querySelectorAll('script[type="application/ld+json"]').length, 1, `${route}: structured-data script count`);
  assert(graphScript, `${route}: structured-data graph missing`);
  const graphDocument = JSON.parse(graphScript.textContent);
  assert.equal(graphDocument['@context'], 'https://schema.org', `${route}: schema context`);
  const graph = graphDocument['@graph'];
  assert(Array.isArray(graph), `${route}: @graph missing`);
  const findType = type => graph.filter(node => node['@type'] === type);
  const firm = findType('LegalService');
  const website = findType('WebSite');
  const webPage = findType('WebPage');
  assert.equal(firm.length, 1, `${route}: LegalService count`);
  assert.equal(website.length, 1, `${route}: WebSite count`);
  assert.equal(webPage.length, 1, `${route}: WebPage count`);
  assert.equal(firm[0]['@id'], origin + '/#firm', `${route}: firm entity ID`);
  assert.equal(website[0].publisher['@id'], firm[0]['@id'], `${route}: website publisher`);
  assert.equal(webPage[0].url, origin + route, `${route}: WebPage canonical mismatch`);
  assert.equal(webPage[0].dateModified, pageUpdates[route], `${route}: misleading modification date`);
  assert.equal(webPage[0].isPartOf['@id'], website[0]['@id'], `${route}: website relationship`);
  assert.equal(new Set(graph.map(node => node['@id'])).size, graph.length, `${route}: duplicate entity IDs`);
  assert(!graphScript.textContent.includes('AggregateRating') && !graphScript.textContent.includes('sameAs'), `${route}: unverified ratings or profiles`);
  if (route.startsWith('/expertise/') && route !== '/expertise/' || route === '/finance-tax-regulatory-advisory/') {
    const service = findType('Service');
    assert.equal(service.length, 1, `${route}: Service count`);
    assert.equal(service[0].name, d.querySelector('h1').textContent.trim(), `${route}: service differs from visible H1`);
    assert.equal(service[0].provider['@id'], firm[0]['@id'], `${route}: service provider`);
    assert.equal(webPage[0].mainEntity['@id'], service[0]['@id'], `${route}: Service mainEntity`);
  }
  if (route.startsWith('/expertise/') && route !== '/expertise/') {
    const breadcrumb = findType('BreadcrumbList');
    assert.equal(breadcrumb.length, 1, `${route}: service breadcrumb count`);
    assert.deepEqual(breadcrumb[0].itemListElement.map(item => item.item), [origin + '/', origin + '/expertise/', origin + route], `${route}: breadcrumb URLs`);
    assert.equal(webPage[0].breadcrumb['@id'], breadcrumb[0]['@id']);
  }
  if (route === '/finance-tax-regulatory-advisory/') {
    const breadcrumb = findType('BreadcrumbList');
    assert.equal(breadcrumb.length, 1, 'Finance breadcrumb missing');
    assert.deepEqual(breadcrumb[0].itemListElement.map(item => item.item), [origin + '/', origin + route]);
    assert(d.querySelector('nav[aria-label="Breadcrumb"] a[href="/"]'), 'Finance breadcrumb not visible');
  }
  if (route.startsWith('/partners/') && route !== '/partners/') {
    const person = findType('Person');
    assert.equal(person.length, 1, `${route}: profile Person count`);
    assert.equal(person[0].name, d.querySelector('h1').textContent.trim(), `${route}: Person name`);
    assert.equal(person[0].url, origin + route, `${route}: Person profile URL`);
    assert.equal(webPage[0].mainEntity['@id'], person[0]['@id']);
    for (const a of d.querySelectorAll('nav[aria-label^="Selected insights by"] a')) {
      assert(sitemap.includes(origin + a.getAttribute('href')), `${route}: linked held article`);
    }
  }
  if (route.startsWith('/insights/') && route !== '/insights/') {
    const article = findType('BlogPosting');
    if (heldArticleRoutes.has(route)) {
      assert.equal(article.length, 0, `${route}: held article should not have BlogPosting schema`);
      assert(d.querySelector('meta[name="robots"]').content.includes('noindex'), `${route}: held article missing noindex`);
      assert(!sitemap.includes(origin + route), `${route}: held article in sitemap`);
    } else {
      assert.equal(article.length, 1, `${route}: BlogPosting count`);
      assert.equal(article[0].headline, d.querySelector('h1').textContent.trim(), `${route}: article headline`);
      assert.equal(article[0].dateModified, pageUpdates[route], `${route}: Article date differs from maintained update`);
      if (pageUpdates[route]) assert.equal(d.querySelector('main time[datetime]').getAttribute('datetime'), pageUpdates[route], `${route}: modification date not visible`);
      assert.equal(article[0].publisher['@id'], firm[0]['@id'], `${route}: article publisher`);
      assert.equal(webPage[0].mainEntity['@id'], article[0]['@id'], `${route}: Article mainEntity`);
      const author = findType('Person');
      const summary = articleSummaries.find(item => `/insights/${item.slug}/` === route);
      if (summary.author === 'Paul Legal Associates') {
        assert.equal(author.length, 0, `${route}: organizational author must not be a Person`);
        assert.equal(article[0].author['@id'], firm[0]['@id'], `${route}: institutional author relationship`);
        assert(d.querySelector('main section[aria-label="Article header"]').textContent.includes(summary.author), `${route}: visible institutional attribution`);
        assert(d.querySelector('article').textContent.includes('Published by'), `${route}: institutional publication label`);
      } else {
        assert.equal(author.length, 1, `${route}: article author Person count`);
        assert.equal(article[0].author['@id'], author[0]['@id'], `${route}: article author relationship`);
        assert(d.querySelector(`main a[href="${new URL(author[0].url).pathname}"]`), `${route}: visible author profile link`);
      }
      assert.equal(findType('BreadcrumbList').length, 1, `${route}: Insights breadcrumb count`);
    }
  }
  assert(d.querySelector('a[href="tel:+917977063567"]'), `${route}: call path`);
  assert(d.querySelector('a[href="mailto:info@paullegalassociates.com"]'), `${route}: email path`);
  assert(!d.querySelector('[style*="opacity:0"]'), `${route}: initially hidden content`);
  for (const img of d.querySelectorAll('img')) {
    assert(Number(img.getAttribute('width')) > 0 && Number(img.getAttribute('height')) > 0, `${route}: missing image dimensions`);
    assert(fs.existsSync(path.join(build, img.getAttribute('src').slice(1))), `${route}: missing image`);
  }
  for (const a of d.querySelectorAll('a[href]')) {
    const url = new URL(a.href);
    if (url.origin === origin) {
      assert(routes.has(url.pathname), `${route}: invalid/noncanonical link ${a.href}`);
      if (url.hash && url.pathname === route) assert(d.getElementById(url.hash.slice(1)), `${route}: missing fragment ${url.hash}`);
      links++;
    }
  }
  if (route === '/expertise/') assert.equal(d.querySelectorAll('nav[aria-label="Complete practice areas index"] a').length, 83);
  if (route === '/expertise/') assert(d.querySelector('main a[href="/finance-tax-regulatory-advisory/"]'), 'Finance advisory contextual link missing');
  if (route === '/insights/property-title-search-legal-due-diligence/') {
    assert(d.querySelector('nav[aria-label="Related legal service"] a[href="/expertise/property-title-verification-due-diligence/"]'), 'Title guide should point to its service');
  }
  if (route === '/insights/labour-code-readiness-2026/') {
    assert(d.querySelector('nav[aria-label="Related legal service"] a[href="/expertise/labour-employment-hr-workplace-compliance/"]'), 'Labour guide should point to its service');
  }
  if (route.startsWith('/expertise/') && route !== '/expertise/') {
    const slug = route.split('/')[2];
    assert(serviceSlugs.includes(slug), `${route}: practice omitted from topic map`);
    const breadcrumb = d.querySelector('nav[aria-label="Breadcrumb"]');
    assert(breadcrumb?.querySelector('a[href="/"]') && breadcrumb?.querySelector('a[href="/expertise/"]'), `${route}: breadcrumb path`);
    const related = d.querySelector('nav[aria-label="Related practice areas"]');
    assert(related, `${route}: related service navigation missing`);
    const siblingLinks = related.querySelectorAll('li a[href^="/expertise/"]');
    assert(siblingLinks.length >= 4 && siblingLinks.length <= 7, `${route}: unfocused related links (${siblingLinks.length})`);
    assert(related.querySelector('a[href="/expertise/"]'), `${route}: catalogue route missing`);
    const topic = serviceTopics.find(group => group.members.includes(slug));
    if (slug !== topic.hub) assert(related.querySelector(`a[href="/expertise/${topic.hub}/"]`), `${route}: parent hub missing`);
    const reading = d.querySelector('nav[aria-label="Related insights"]');
    const expectedReading = (serviceReading[slug] || []).map(articleSlug => `/insights/${articleSlug}/`);
    const actualReading = reading ? [...reading.querySelectorAll('a')].map(link => link.getAttribute('href')) : [];
    assert.deepEqual(actualReading, expectedReading, `${route}: related reading differs from selected guide list`);
    for (const href of actualReading) {
      assert(sitemap.includes(origin + href), `${route}: related reading held from indexing`);
    }
  }
  if (route === '/finance-tax-regulatory-advisory/') {
    assert(d.querySelector('main .finance-hero a[href="tel:+917977063567"]'), 'Finance hero call path missing');
    assert(d.querySelector('main .finance-hero a[href="/contact/"]'), 'Finance hero enquiry path missing');
    assert.equal(d.querySelectorAll('#finance-faq details').length, 10, 'Finance FAQ answers missing from initial HTML');
    assert(d.querySelector('#finance-faq').textContent.includes('Panvel office'), 'Local finance FAQ answer missing');
    assert(d.querySelector('meta[name="description"]').content.includes('Virtual CFO'), 'Finance description missing service intent');
    const taxPeriod = d.getElementById('income-tax-period-guidance');
    assert(taxPeriod && taxPeriod.querySelector('a[href="https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/tds-compliance"]'), 'Official TDS transition guidance missing');
    assert(taxPeriod.parentElement.querySelector(`time[datetime="${pageUpdates[route]}"]`), 'Finance tax reference update date missing');
    for (const phrase of ['Forms 138', '140 (resident', '144 (non-resident', 'section 63 of the Income-tax Act, 2025', 'section 44AB of the Income-tax Act, 1961']) {
      assert(d.querySelector('main').textContent.includes(phrase), `Finance: period-aware tax reference missing: ${phrase}`);
    }
  }
  if (route === '/expertise/property-title-verification-due-diligence/') {
    assert(d.getElementById('title-review-guide'), 'Title review guide missing');
    assert.equal(d.querySelectorAll('nav[aria-label="Related property guidance"] a').length, 4);
    assert.equal(d.title, 'Property Title Verification in Panvel | Paul Legal Associates');
  }
  if (route === '/expertise/property-real-estate/') {
    const guide = d.getElementById('property-service-guide');
    assert(guide, 'Property decision guide missing from initial HTML');
    assert(guide.parentElement.querySelector('a[href="/expertise/rera-maharera-legal-services/"]'), 'Property route to RERA missing');
  }
  if (route === '/expertise/rera-maharera-legal-services/') {
    const guide = d.getElementById('rera-service-guide');
    assert(guide, 'RERA decision guide missing from initial HTML');
    assert(guide.parentElement.querySelector('a[href="https://maharera.maharashtra.gov.in/"]'), 'Official MahaRERA source missing');
    assert(guide.parentElement.querySelector('a[href="/expertise/property-title-verification-due-diligence/"]'), 'Related title-review path missing');
  }
  if (route === '/expertise/corporate-commercial-advisory/') {
    const guide = d.getElementById('corporate-service-guide');
    assert(guide, 'Corporate decision guide missing from initial HTML');
    assert(guide.parentElement.querySelector('a[href="/expertise/contract-drafting-vetting-transaction-documentation/"]'), 'Corporate contract route missing');
  }
  if (route === '/expertise/commercial-litigation-arbitration/') {
    const guide = d.getElementById('commercial-dispute-guide');
    assert(guide, 'Dispute preparation guide missing from initial HTML');
    assert(guide.parentElement.querySelector('a[href="/expertise/arbitration-mediation-adr/"]'), 'Arbitration route missing');
  }
  if (route === '/expertise/naina-town-planning-scheme-services/') {
    assert(d.getElementById('naina-preparation-guide'), 'NAINA preparation guide missing');
    assert.equal(d.querySelectorAll('nav[aria-label="Related NAINA guidance"] a').length, 3);
    assert(d.querySelector('a[href="https://cidco.maharashtra.gov.in/Page?Token=D4AAA8D3366"]'), 'CIDCO source missing');
  }
  if (route === '/expertise/land-acquisition-compensation-matters/') {
    assert(d.getElementById('acquisition-preparation-guide'), 'Land acquisition preparation guide missing');
    assert.equal(d.querySelectorAll('nav[aria-label="Related land acquisition guidance"] a').length, 3);
    assert(d.querySelector('a[href="https://raigad.gov.in/en/land-acquisition-department/"]'), 'Raigad source missing');
    assert.equal(d.title, 'Land Acquisition and Compensation in Raigad | Paul Legal Associates');
  }
  if (route === '/expertise/posh-compliance-internal-committee/') {
    assert(d.getElementById('posh-preparation-guide'), 'POSH preparation guide missing');
    assert.equal(d.querySelectorAll('nav[aria-label="Related POSH guidance"] a').length, 3);
    assert(d.querySelector('a[href="https://www.indiacode.nic.in/handle/123456789/2104"]'), 'India Code source missing');
    assert.equal(d.title, 'POSH Compliance for Employers in Navi Mumbai | Paul Legal Associates');
  }
  if (route === '/expertise/labour-employment-hr-workplace-compliance/') {
    assert(d.querySelector('nav[aria-label="Related workplace service"] a[href="/expertise/posh-compliance-internal-committee/"]'), 'Workplace service cross-link missing');
  }
  if (preparationSections[route]) {
    const heading = d.getElementById(preparationSections[route]);
    assert(heading && heading.closest('section').querySelector(`time[datetime="${preparationReviewDates[route]}"]`), `${route}: approved preparation update date missing from the existing guide`);
  }
  const guideSlug = route.startsWith('/expertise/') ? route.split('/')[2] : '';
  if (decisionGuides[guideSlug]) {
    const heading = d.getElementById(`${guideSlug}-decision-guide`);
    assert(heading, `${route}: practical decision guide missing from initial HTML`);
    const section = heading.closest('section');
    assert(section.querySelector('ol li'), `${route}: initial next steps missing`);
    assert(section.querySelector('a[href^="https://"]'), `${route}: official resource missing`);
    const guide = decisionGuides[guideSlug];
    assert(guide.updatedOn !== null, `${route}: draft guide requires a verified public update date before release`);
    const guideDate = guide.updatedOn?.iso || '2026-10-05';
    assert(section.querySelector(`time[datetime="${guideDate}"]`), `${route}: meaningful update date missing`);
    if (guide.updatedOn) assert.equal(pageUpdates[route], guideDate, `${route}: page update date differs from guide date`);
  }
  if (route === '/insights/') {
    const newSlugs = ["missing-original-sale-deed-certified-copy-maharashtra","posh-internal-committee-vacancy-reconstitution-pending-inquiry","company-borrowing-charge-registration-release-records","commercial-contract-termination-cure-notices-handover","maharashtra-housing-society-nomination-provisional-membership","micro-small-enterprise-buyer-payment-acceptance-records","related-party-transactions-company-approval-interest-register","posh-annual-report-calendar-year-board-disclosure","inherited-property-sale-maharashtra-title-document-reconciliation","naina-tps-11-original-final-plot-document-reconciliation","contract-labour-vendor-exit-handover-compliance","workplace-regulatory-inspection-records-response-readiness","company-financial-close-legal-records-audit-handover","vendor-data-processing-agreements-dpdp-readiness","employer-separation-termination-decision-documentation","warehouse-cargo-loss-damage-claims-evidence","cersai-mortgage-search-property-title-verification","intercompany-services-agreements-indian-overseas-group","company-signing-authority-board-approvals","commercial-contract-change-orders-acceptance-payment","posh-contractor-outsourced-workforce-shared-workplace","foreign-investment-indian-subsidiary-pre-funding-checklist","gst-demand-show-cause-notice-financial-year-response"];
    const latestLinks = [...d.querySelectorAll('nav[aria-label="Recently added insights"] a')].map(a => a.getAttribute('href'));
    assert.deepEqual(latestLinks, newSlugs.map(slug => `/insights/${slug}/`), 'New Insights links missing or reordered');
    for (const link of latestLinks) assert(sitemap.includes(origin + link), `New Insight not indexable: ${link}`);
    assert.equal(d.querySelectorAll('nav[aria-label="Property and land guides"] a').length, 8);
    assert.equal(d.querySelectorAll('nav[aria-label="Workplace and business guides"] a').length, 4);
    assert(d.querySelector('nav[aria-label="Workplace and business guides"] a[href="/insights/posh-compliance-employers-mumbai-navi-mumbai/"]'), 'Employer POSH guide missing');
    assert(d.querySelector('label[for="insights-search"]') && d.querySelector('input[type="search"]#insights-search'), 'Accessible Insights search is missing');
    const archive = d.querySelector('nav[aria-label="Recently added insights"] details');
    assert(archive && !archive.hasAttribute('open') && archive.querySelector('summary'), 'Recent archive should be a native collapsed disclosure');
    assert.equal(archive.querySelectorAll('a').length, newSlugs.length - 6, 'Earlier additions not preserved');
    for (const group of [{"title":"Property records and succession","slugs":["inherited-property-sale-maharashtra-title-document-reconciliation","maharashtra-housing-society-nomination-provisional-membership","cersai-mortgage-search-property-title-verification","naina-tps-11-original-final-plot-document-reconciliation","missing-original-sale-deed-certified-copy-maharashtra"]},{"title":"Employment and workplace compliance","slugs":["employer-separation-termination-decision-documentation","contract-labour-vendor-exit-handover-compliance","workplace-regulatory-inspection-records-response-readiness","posh-contractor-outsourced-workforce-shared-workplace","posh-annual-report-calendar-year-board-disclosure","posh-internal-committee-vacancy-reconstitution-pending-inquiry"]},{"title":"Corporate governance and commercial contracts","slugs":["company-signing-authority-board-approvals","related-party-transactions-company-approval-interest-register","commercial-contract-change-orders-acceptance-payment","vendor-data-processing-agreements-dpdp-readiness","company-financial-close-legal-records-audit-handover","commercial-contract-termination-cure-notices-handover"]},{"title":"Business payments, tax and cross-border records","slugs":["micro-small-enterprise-buyer-payment-acceptance-records","msme-delayed-payment-recovery-msefc","gst-demand-show-cause-notice-financial-year-response","foreign-investment-indian-subsidiary-pre-funding-checklist","intercompany-services-agreements-indian-overseas-group","company-borrowing-charge-registration-release-records"]}]) {
      const actual = [...d.querySelectorAll(`nav[aria-label="${group.title} guides"] a`)].map(a => a.getAttribute('href'));
      assert.deepEqual(actual, group.slugs.map(slug => `/insights/${slug}/`), 'Issue-specific guide links missing or reordered');
      for (const href of actual) assert(sitemap.includes(origin + href), 'A held or missing route was promoted in a topic group');
    }
  }
  if (route === '/insights/posh-compliance-employers-mumbai-navi-mumbai/') {
    assert.equal(d.querySelectorAll('article nav a[href="/expertise/posh-compliance-internal-committee/"]').length, 1, 'POSH article must have one preferred service prompt');
  }
  if (route.startsWith('/insights/') && route !== '/insights/') {
    assert(d.querySelector('main a[href="tel:+917977063567"]'), `${route}: article call path`);
    const linkedService = insightServiceLinks[route.split('/')[2]];
    if (linkedService) {
      const serviceRoute = `/expertise/${linkedService}/`;
      assert(!heldArticleRoutes.has(route) && sitemap.includes(origin + route), `${route}: held article used for contextual service navigation`);
      assert(routes.has(serviceRoute) && sitemap.includes(origin + serviceRoute), `${route}: missing preferred service destination`);
      const contextual = d.querySelectorAll('article nav[aria-label="Related legal service"] a');
      assert.equal(contextual.length, 1, `${route}: expected one related legal service`);
      assert.equal(contextual[0].getAttribute('href'), serviceRoute, `${route}: incorrect preferred legal service`);
    }
  }
  if (route === '/contact/') assert(!d.querySelector('main').textContent.includes('[...]'), 'Truncated FAQ still visible');
  dom.window.close();
}
for (const url of sitemap) assert(routes.has(new URL(url).pathname) && url.startsWith(origin + '/'), `Missing sitemap page ${url}`);

async function verifyHydration(route) {
  const html = readPage(route);
  const bundle = html.match(/<script[^>]+src="([^\"]+\.js)"/)[1];
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('error', (...e) => errors.push(e.map(String).join(' ')));
  vc.on('jsdomError', e => errors.push(e.message));
  const dom = new JSDOM(html, { url: origin + route, runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  const initialHeading = w.document.querySelector('h1');
  const initialTitle = w.document.title;
  const initialGraph = JSON.parse(w.document.querySelector('#seo-graph').textContent);
  const opened = [];
  const fetched = [];
  w.fetch = async url => {
    fetched.push(url);
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(build, url.slice(1)), 'utf8')) };
  };
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.matchMedia = () => ({ matches: false });
  w.IntersectionObserver = class { constructor(callback) { this.callback = callback; } observe() { this.callback([{ isIntersecting: true }]); } disconnect() {} };
  w.open = (...args) => { opened.push(args); return null; };
  w.eval(fs.readFileSync(path.join(build, bundle.slice(1)), 'utf8'));
  await new Promise(resolve => setTimeout(resolve, 120));
  assert.equal(w.document.querySelector('h1'), initialHeading, `${route}: React replaced the pre-rendered page`);
  assert.equal(w.document.title, initialTitle, `${route}: title drift after hydration`);
  assert.deepEqual(JSON.parse(w.document.querySelector('#seo-graph').textContent), initialGraph, `${route}: schema drift after hydration`);
  assert.equal(errors.length, 0, `${route}: ${errors.join('; ')}`);
  assert.equal(fetched.length, 0, `${route}: unnecessary initial article request`);
  const phone = w.document.querySelector('main a[href="tel:+917977063567"]') || w.document.querySelector('a[href="tel:+917977063567"]');
  phone.addEventListener('click', event => event.preventDefault(), { once: true });
  phone.click();
  const phoneEvents = w.dataLayer.filter(item => item.event === 'phone_click');
  assert.equal(phoneEvents.length, 1, `${route}: phone event missing or duplicated`);
  assert.equal(phoneEvents[0].page_path, route, `${route}: phone event path`);
  assert.equal(phoneEvents[0].landing_page_path, route, `${route}: landing event path`);
  assert(!JSON.stringify(w.dataLayer).includes('7977063567'), `${route}: telephone leaked into analytics`);
  if (route === '/') {
    const menu = w.document.querySelector('button[aria-label="Open menu"]');
    assert(!w.document.querySelector('[role="dialog"]'), 'Closed mobile menu exposed as a dialog');
    menu.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert(w.document.querySelector('[role="dialog"]'), 'Mobile menu did not open');
    w.document.querySelector('button[aria-label="Close menu"]').click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert(!w.document.querySelector('[role="dialog"]'), 'Mobile menu did not close');
  }
  if (route === '/insights/') {
    const input = w.document.querySelector('#insights-search');
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set;
    const typeSearch = async value => {
      setter.call(input, value);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 40));
    };
    const status = () => w.document.querySelector('#insights-results-status').textContent;
    const results = () => w.document.querySelector('#insights-results');
    await typeSearch('POSH annual report');
    assert(results().querySelector('a[href="/insights/posh-annual-report-calendar-year-board-disclosure/"]'), 'Keyword search missed the POSH year-end guide');
    assert(status().includes('matching'), 'Results count is not announced');
    const property = [...w.document.querySelectorAll('[role="group"][aria-label="Filter articles by category"] button')].find(b => b.textContent.includes('Legal Compliance'));
    assert(property, 'Search category filter missing');
    property.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(property.getAttribute('aria-pressed'), 'true', 'Search category selection not announced');
    await typeSearch('unmatchablezzz123');
    assert(results().textContent.includes('No articles match'), 'Search empty state missing');
    const clear = [...w.document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Clear search');
    clear.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(input.value, '', 'Clear search did not reset the input');
    assert(!results().textContent.includes('No articles match'), 'Clear search did not restore category results');
    const all = [...w.document.querySelectorAll('[role="group"][aria-label="Filter articles by category"] button')].find(b => b.textContent.trim().startsWith('All'));
    all.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    await typeSearch('Panama flag vessel ownership transfer');
    assert(!results().querySelector('a[href="/insights/panama-flag-vessel-ownership-transfer/"]'), 'A held article appeared via the new search');
    assert.equal(fetched.length, 0, 'Search should not fetch article bodies or transmit queries');
    assert(!JSON.stringify(w.dataLayer).includes('unmatchablezzz123'), 'Search query leaked into analytics');
    await typeSearch('');
  }
  if (route === '/expertise/') {
    const btn = [...w.document.querySelectorAll('button')].find(b => b.textContent.includes('Show More Practice Areas'));
    btn.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert(w.document.body.textContent.includes('65 Remaining'), 'Practice expansion did not hydrate');
    assert.equal(w.document.querySelectorAll('nav[aria-label="Complete practice areas index"] a').length, 83);
  }
  if (route === '/contact/') {
    const btn = [...w.document.querySelectorAll('button')].find(b => b.textContent.includes('Continue on WhatsApp'));
    btn.click();
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(w.document.querySelectorAll('[role="alert"]').length, 4, 'Contact validation did not hydrate');
    assert.equal(opened.length, 0, 'Empty form opened an external destination');
    assert(!w.dataLayer.some(item => item.event === 'contact_form_handoff'), 'Invalid form recorded a handoff');
    for (const [name, value] of Object.entries({ name: 'Private Test Person', email: 'private-test@example.invalid', phone: '9876543210', message: 'Private matter text' })) {
      const input = w.document.querySelector(`[name="${name}"]`);
      const prototype = input.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement.prototype : w.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
      input.dispatchEvent(new w.Event('input', { bubbles: true }));
    }
    await new Promise(resolve => setTimeout(resolve, 40));
    const submit = new w.Event('submit', { bubbles: true, cancelable: true });
    w.document.querySelector('form').dispatchEvent(submit);
    await new Promise(resolve => setTimeout(resolve, 40));
    assert(submit.defaultPrevented, 'Form could send personal data into a GET URL');
    assert.equal(opened.length, 1, 'Valid form did not hand off to WhatsApp');
    assert.equal(w.dataLayer.filter(item => item.event === 'contact_form_handoff').length, 1, 'Valid form event missing or duplicated');
    assert(!JSON.stringify(w.dataLayer).match(/Private Test Person|private-test@|9876543210|Private matter text/), 'Personal form data leaked into analytics');
    const directions = w.document.querySelector('main a[href^="https://www.google.com/maps/dir/"]');
    assert(directions, 'Directions CTA missing');
    directions.addEventListener('click', event => event.preventDefault(), { once: true });
    directions.click();
    assert.equal(w.dataLayer.filter(item => item.event === 'directions_click').length, 1, 'Directions event missing');
  }
  // Exercise client-side navigation using an existing, canonical internal link.
  const target = route === '/contact/' ? '/expertise/' : '/contact/';
  w.document.querySelector(`a[href="${target}"]`).dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(w.location.pathname, target, `${route}: client navigation`);
  assert.equal(w.document.querySelector('link[rel="canonical"]').href, origin + target, `${route}: navigation canonical`);
  assert.equal(JSON.parse(w.document.querySelector('#seo-graph').textContent)['@graph'].find(node => node['@type'] === 'WebPage').url, origin + target, `${route}: navigation schema URL`);
  assert.equal(w.document.querySelectorAll('h1').length, 1);
  if (route === '/insights/naina-town-planning-scheme-rights/') {
    const article = articleSummaries.find(item => item.slug === 'property-title-search-legal-due-diligence');
    // Use the site's actual React Router links by navigating through Insights.
    w.document.querySelector('a[href="/insights/"]').click();
    await new Promise(resolve => setTimeout(resolve, 60));
    const articleLink = w.document.querySelector(`a[href="/insights/${article.slug}/"]`);
    assert(articleLink, 'Article navigation link missing');
    articleLink.click();
    await new Promise(resolve => setTimeout(resolve, 80));
    assert.equal(w.location.pathname, `/insights/${article.slug}/`, 'SPA article navigation failed');
    assert.equal(fetched.length, 1, 'SPA should request just the selected article');
    assert.equal(fetched[0], articleContentPaths[article.slug], 'Wrong article requested');
    const full = JSON.parse(fs.readFileSync(path.join(build, articleContentPaths[article.slug].slice(1)), 'utf8'));
    assert(w.document.querySelector('article').textContent.includes(full.content.find(section => section.paragraphs?.length).paragraphs[0]), 'SPA article body did not load');
    assert.equal(w.document.querySelector('link[rel="canonical"]').href, `${origin}/insights/${article.slug}/`, 'SPA article canonical');
  }
  assert.equal(errors.length, 0, `${route}: ${errors.join('; ')}`);
  dom.window.close();
}

(async () => {
  for (const route of ['/', '/about/', '/expertise/', '/contact/', '/insights/', '/partners/', '/finance-tax-regulatory-advisory/', '/expertise/property-title-verification-due-diligence/', '/expertise/posh-compliance-internal-committee/', '/insights/naina-town-planning-scheme-rights/', '/insights/posh-compliance-employers-mumbai-navi-mumbai/', '/partners/sojan-paul/']) {
    await verifyHydration(route);
  }
  console.log(`PASS: ${pagePaths.length} initial HTML pages, ${links} internal link occurrences, ${sitemap.length} sitemap URLs; 12 hydration/navigation checks and contact validation; ${redirectPaths.length} legacy redirect checked.`);
})().catch(error => { console.error(error); process.exitCode = 1; });
