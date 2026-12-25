const assert = require('assert/strict');
const sections = {
  '/expertise/property-title-verification-due-diligence/': 'title-review-guide',
  '/expertise/naina-town-planning-scheme-services/': 'naina-preparation-guide',
  '/expertise/posh-compliance-internal-committee/': 'posh-preparation-guide'
};
function verifyPreparationReviewDates(dates, pageUpdates) {
  assert.deepEqual(Object.keys(dates).sort(), Object.keys(sections).sort(), 'Unexpected preparation review scope');
  for (const [route, date] of Object.entries(dates)) {
    assert(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date), `${route}: review approval and actual update date required`);
    const parsed = new Date(date + 'T00:00:00Z');
    assert(!isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date, `${route}: invalid review date`);
    assert.equal(pageUpdates[route], date, `${route}: maintained date differs from review date`);
  }
}
module.exports = { sections, verifyPreparationReviewDates };
