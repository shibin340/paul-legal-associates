// Run with node scripts/test-article-inventory.js; no dependencies or network.
const assert = require('node:assert/strict');
const { verifyArticleInventory } = require('./verify-article-inventory');
const articles = [{ slug: 'one', id: 'legacy-id' }, { slug: 'two', id: 'legacy-id' }, { slug: 'three' }];
const ledger = { total: 3, held: 1, records: [
  { slug: 'one', indexable: true }, { slug: 'two', indexable: true }, { slug: 'three', indexable: false },
] };
const held = ['three'];
verifyArticleInventory(articles, ledger, held);
verifyArticleInventory([...articles].reverse(), ledger, held);
assert.throws(() => verifyArticleInventory(articles.slice(1), ledger, held), /Missing: one/);
assert.throws(() => verifyArticleInventory([articles[0], { slug: 'unreviewed' }, articles[2]], ledger, held), /Missing: two; unreviewed additions: unreviewed/);
assert.throws(() => verifyArticleInventory([articles[0], articles[0], articles[2]], ledger, held), /duplicate slug/);
assert.throws(() => verifyArticleInventory(articles.concat([{ slug: 'unreviewed' }]), ledger, held), /unreviewed additions: unreviewed/);
assert.throws(() => verifyArticleInventory(articles, ledger, []), /Review holds differ/);
assert.throws(() => verifyArticleInventory(articles, { ...ledger, held: 0 }, held), /Ledger held count/);
assert.throws(() => verifyArticleInventory(articles, { ...ledger, total: 4 }, held), /Ledger total/);
console.log('PASS: 9 article identity and review-hold checks');
