// Check route identity against the maintained editorial review ledger rather than
// relying only on a page count. The canonical identity of an article is its slug.
// Legacy article IDs are not unique and are intentionally not used for routes.
const assert = require('node:assert/strict');

function verifyArticleInventory(articles, ledger, awaitingReview) {
  assert(Array.isArray(articles) && Array.isArray(ledger.records) && Array.isArray(awaitingReview),
    'Invalid article inventory inputs');
  const verifySlugs = (slugs, label) => {
    assert(slugs.every(slug => typeof slug === 'string' && /^[a-z0-9-]+$/.test(slug)),
      label + ': invalid slug');
    assert.equal(new Set(slugs).size, slugs.length, label + ': duplicate slug');
  };
  const actual = articles.map(article => article.slug);
  const expected = ledger.records.map(record => record.slug);
  verifySlugs(actual, 'Article source');
  verifySlugs(expected, 'Editorial ledger');
  verifySlugs(awaitingReview, 'Editorial holds');
  assert.equal(ledger.total, expected.length, 'Ledger total does not match its records');
  const actualSet = new Set(actual);
  const expectedSet = new Set(expected);
  const missing = expected.filter(slug => !actualSet.has(slug));
  const added = actual.filter(slug => !expectedSet.has(slug));
  assert(!missing.length && !added.length,
    'Article inventory mismatch. Missing: ' + (missing.join(', ') || 'none') +
    '; unreviewed additions: ' + (added.join(', ') || 'none'));
  assert(ledger.records.every(record => typeof record.indexable === 'boolean'),
    'Editorial ledger indexability is missing');
  const ledgerHeld = ledger.records.filter(record => !record.indexable).map(record => record.slug);
  assert.equal(ledger.held, ledgerHeld.length, 'Ledger held count does not match its records');
  assert.deepEqual([...awaitingReview].sort(), [...ledgerHeld].sort(),
    'Review holds differ from the editorial ledger');
}

module.exports = { verifyArticleInventory };
