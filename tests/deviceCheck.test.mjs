import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDeviceListing, skipsDeviceCheck } from '../src/lib/sellListing.js';

const draft = (over = {}) => ({
  device: { modelName: 'iPhone 11', brandId: 'b', modelId: 'm', storageLabel: '64 GB', imageUrl: 'cat.png' },
  descriptionType: 'DETAILED',
  workingCondition: 'WORKING',
  screeningAnswers: [{ questionId: 'w1', answer: 'Yes', question: 'Is your phone working properly?' }],
  conditions: [{ groupCode: 'SCREEN', optionLabel: 'Flawless' }],
  issues: [{ issueId: 'i1' }],
  accessories: ['Charger'],
  images: {},
  ...over,
});
const assessment = (d) => JSON.parse(buildDeviceListing(d, 100, 's').assessmentJson);

test('Dead and Unverified skip the Quick Device Check; Working runs it', () => {
  assert.equal(skipsDeviceCheck('DEAD'), true);
  assert.equal(skipsDeviceCheck('UNVERIFIED'), true);
  assert.equal(skipsDeviceCheck('WORKING'), false);
  assert.equal(skipsDeviceCheck(undefined), false);
});

test('Short description keeps the device check answers (app behaviour)', () => {
  const a = assessment(draft({ descriptionType: 'SHORT' }));
  assert.equal(a.screeningAnswers.length, 1);
  assert.equal(a.conditions.length, 1);
  assert.equal(a.issues.length, 1);
});

test('Dead / Unverified clear check, condition and problems but keep accessories', () => {
  for (const w of ['DEAD', 'UNVERIFIED']) {
    const a = assessment(draft({ workingCondition: w }));
    assert.deepEqual([a.screeningAnswers, a.conditions, a.issues], [[], [], []], w);
    assert.deepEqual(a.accessories, ['Charger']);
  }
  assert.equal(buildDeviceListing(draft({ workingCondition: 'UNVERIFIED' }), 1, 's').conditionLabel, 'Unverified');
  assert.equal(buildDeviceListing(draft({ workingCondition: 'DEAD' }), 1, 's').conditionLabel, 'Dead / Unknown');
});

test('old DEAD_SHORT drafts still post a valid listing', () => {
  const l = buildDeviceListing(draft({ descriptionType: 'DEAD_SHORT', workingCondition: 'DEAD' }), 1, 's');
  assert.equal(l.descriptionType, 'SHORT');
  assert.deepEqual(JSON.parse(l.assessmentJson).screeningAnswers, []);
  assert.equal(l.workingCondition, 'DEAD');
});

test('answer payload format unchanged', () => {
  const a = assessment(draft());
  assert.deepEqual(Object.keys(a.screeningAnswers[0]).sort(), ['answer', 'question', 'questionId']);
});

test('Dead / Unverified written description: app length rules and payload', async () => {
  const { descriptionError } = await import('../src/lib/sellListing.js');
  assert.match(descriptionError('too short', 'DETAILED'), /at least 20/);
  assert.equal(descriptionError('Screen cracked, boots fine', 'DETAILED'), null);
  assert.match(descriptionError('x'.repeat(501), 'DETAILED'), /under 500/);
  assert.match(descriptionError('short', 'SHORT'), /at least 10/);
  assert.equal(descriptionError('No power at all', 'SHORT'), null);
  assert.match(descriptionError('x'.repeat(151), 'SHORT'), /under 150/);
  const dead = buildDeviceListing(draft({ workingCondition: 'DEAD', deviceDescription: '  No power, for parts only  ' }), 1, 's');
  assert.equal(dead.description, 'No power, for parts only');
  // App draftToFields: the written description is sent for every condition, then defects and missing parts.
  const working = buildDeviceListing(draft({ deviceDescription: 'Like new, battery 90%', issues: [{ issueId: 'i1', name: 'Speaker' }], missingParts: 'SIM tray' }), 1, 's');
  assert.equal(working.description, 'Like new, battery 90%\nDefects: Speaker\nMissing / damaged parts: SIM tray');
  assert.match(buildDeviceListing(draft({}), 1, 's').description, /iPhone 11/);
});
