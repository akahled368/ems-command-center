'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../web/js/application/search.js');
const E = globalThis.EMS;
function fixture() {
  const schema = { order: ['notes', 'mailbox', 'hum'], collections: {
    notes: { fields: [{ k: 'title', t: 't' }, { k: 'body', t: 'l' }] },
    mailbox: { private: 1, fields: [{ k: 'title', t: 't' }, { k: 'body', t: 'l' }] },
    hum: { hidden: 1, fields: [{ k: 'title', t: 't' }] }
  } };
  const taskRows = [{ id: 't1', title: 'Task', system: 'EMS OS', nextAction: 'Review', blocker: '', acceptance: '', evidence: '' }];
  const notes = [{ id: 'n1', title: 'Public note', body: 'Research source' }];
  const state = { notes: [{ id: 'wrong', title: 'Must not be read from raw state' }], mailbox: [{ id: 'm1', title: 'Private mail', body: 'secret' }], hum: [{ id: 'h1', title: 'Private HUM' }] };
  const systems = [{ id: 'os', code: 'OS', name: { ar: 'النظام', en: 'System' }, purpose: { ar: 'تنظيم', en: 'Organize' } }];
  return E.application.createSearch({ schema, tasks: { list: () => taskRows }, knowledge: { list: () => notes },
    getState: () => state, systems, lang: 'en', titleOf: (c, r) => r.title, href: (c, id) => '#/rec/' + c + '/' + id });
}
test('search service requires explicit safe dependencies', () => {
  assert.throws(() => E.application.createSearch({}), /search-schema-required/);
});
test('indexes tasks, public notes and systems while excluding private and hidden collections', () => {
  const docs = fixture().documents();
  assert.deepEqual(docs.map(x => x.kind), ['task', 'notes', 'system']);
  assert.equal(docs.find(x => x.kind === 'notes').title, 'Public note');
  assert.equal(docs.some(x => /secret|Private HUM|wrong/.test(x.title + ' ' + x.text)), false);
});
test('preserves stable navigation targets and current document shape', () => {
  const docs = fixture().documents();
  assert.deepEqual(Object.keys(docs[0]).sort(), ['href', 'kind', 'text', 'title']);
  assert.equal(docs[0].href, '#/task/t1');
  assert.equal(docs[1].href, '#/rec/notes/n1');
  assert.equal(docs[2].href, '#/system/os');
});
