// node --test scripts/: the display and publish policy in src/lib/content.ts,
// on the real content set and on copies of real photos with planted marks.
// Planted people values live only in memory here; they say nothing about who
// is in any photograph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  blockingPublish,
  buildMode,
  content,
  displayable,
  isDisplayable,
  isPublishable,
  publishable,
  withheldReasons,
} from '../src/lib/content.ts';
import { stageWiringProblem, supportsTypeStripping } from './policy-runtime.mjs';

// The rule as the task states it, written out independently of content.ts.
const specShown = (p) => p.curation !== 'reject' && p.people !== 'friends-uncleared' && p.wrong_version !== true;
const specPublish = (p) => specShown(p) && ['none', 'strangers', 'friends-cleared'].includes(p.people);
const ids = (photos) => photos.map((p) => p.id);
const planted = (i, marks) => ({ ...structuredClone(content.photos[i]), ...marks });

test('the real content set: displayable() and publishable() match the rule, and the local build has photos to show', () => {
  const real = content.photos;
  assert.ok(real.length > 0);
  assert.deepEqual(ids(displayable()), ids(real.filter(specShown)));
  assert.deepEqual(ids(publishable()), ids(real.filter(specPublish)));
  assert.deepEqual(ids(blockingPublish()), ids(real.filter((p) => specShown(p) && !specPublish(p))));
  assert.ok(displayable().length > 0, 'the default build renders at least one photo');
});

test('reject, friends-uncleared and wrong_version: true are each withheld on their own', () => {
  assert.deepEqual(withheldReasons(planted(0, { curation: 'reject' })), ['reject']);
  assert.deepEqual(withheldReasons(planted(0, { people: 'friends-uncleared' })), ['friends-uncleared']);
  assert.deepEqual(withheldReasons(planted(0, { wrong_version: true })), ['wrong-version']);
  assert.deepEqual(
    withheldReasons(planted(0, { curation: 'reject', people: 'friends-uncleared', wrong_version: true })),
    ['reject', 'friends-uncleared', 'wrong-version'],
  );
  const set = [
    planted(0, { curation: 'reject' }),
    planted(1, { people: 'friends-uncleared' }),
    planted(2, { wrong_version: true }),
    planted(3, { curation: 'flagship', people: 'strangers', wrong_version: true }),
    // The control is marked here rather than inheriting the real photo's people value (set on every photo since
    // ec79eee3), so the expectation does not move with the content set.
    planted(4, { curation: 'candidate', people: 'none' }),
  ];
  assert.deepEqual(ids(displayable(set)), [content.photos[4].id]);
  assert.deepEqual(ids(publishable(set)), [content.photos[4].id]);
});

test('wrong_version false or absent does not withhold', () => {
  const p = planted(0, { wrong_version: false });
  assert.equal(isDisplayable(p), true);
  const q = planted(0, {});
  delete q.wrong_version;
  assert.equal(isDisplayable(q), true);
});

test('fails closed on values the schema would reject', () => {
  for (const w of ['true', 1, 'yes', null]) assert.equal(isDisplayable(planted(0, { wrong_version: w })), false, `wrong_version ${JSON.stringify(w)}`);
  for (const c of ['rejected', 'Reject', '', undefined, null]) assert.equal(isDisplayable(planted(0, { curation: c })), false, `curation ${JSON.stringify(c)}`);
  for (const pe of ['friends', 'None', '', null]) assert.equal(isPublishable(planted(0, { people: pe })), false, `people ${JSON.stringify(pe)}`);
});

test('publishable needs people set to a cleared value; unset people blocks a publish build', () => {
  const unset = planted(0, {});
  delete unset.people;
  assert.equal(isDisplayable(unset), true);
  assert.equal(isPublishable(unset), false);
  assert.deepEqual(ids(blockingPublish([unset])), [unset.id]);
  for (const people of ['none', 'strangers', 'friends-cleared']) {
    const p = planted(0, { people });
    assert.equal(isPublishable(p), true, people);
    assert.deepEqual(blockingPublish([p]), [], people);
  }
  assert.equal(isPublishable(planted(0, { people: 'friends-uncleared', curation: 'reject' })), false);
  assert.equal(isPublishable(planted(0, { people: 'none', curation: 'reject' })), false);
  assert.equal(isPublishable(planted(0, { people: 'none', wrong_version: true })), false);
});

test('every combination: publishable implies displayable, and both equal the stated rule', () => {
  for (const curation of ['candidate', 'keep', 'flagship', 'reject']) {
    for (const people of [undefined, 'none', 'strangers', 'friends-cleared', 'friends-uncleared']) {
      for (const wrong_version of [undefined, false, true]) {
        const p = planted(0, { curation, people, wrong_version });
        if (people === undefined) delete p.people;
        if (wrong_version === undefined) delete p.wrong_version;
        const tag = JSON.stringify({ curation, people, wrong_version });
        assert.equal(isDisplayable(p), specShown(p), tag);
        assert.equal(isPublishable(p), specPublish(p), tag);
        if (isPublishable(p)) assert.equal(isDisplayable(p), true, tag);
      }
    }
  }
});

test('buildMode: only "1" is a publish build, and a typo never falls back to local', () => {
  assert.equal(buildMode(undefined), 'local');
  assert.equal(buildMode(''), 'local');
  assert.equal(buildMode('0'), 'local');
  assert.equal(buildMode('1'), 'publish');
  for (const v of ['true', 'yes', '2', ' 1', 'publish']) assert.throws(() => buildMode(v), /PUBLISH must be 1/, v);
});

test('the Node versions that can import content.ts without a flag', () => {
  for (const v of ['22.18.0', '22.20.1', '23.6.0', '24.0.0', '24.14.1', 'v26.1.0']) assert.equal(supportsTypeStripping(v), true, v);
  for (const v of ['22.12.0', '22.17.1', '23.5.0', '20.19.0', '18.0.0', 'garbage']) assert.equal(supportsTypeStripping(v), false, v);
  assert.equal(supportsTypeStripping(process.versions.node), true, 'this test run itself imported content.ts');
});

test('stageWiringProblem: the publish gate knows whether the build runs the rendition copy', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wiring-'));
  const pkg = (build) => {
    const f = join(dir, `${Math.random().toString(36).slice(2)}.json`);
    writeFileSync(f, JSON.stringify({ scripts: { build } }));
    return f;
  };
  try {
    const t0 = 'npm run validate && npm run check && ASTRO_TELEMETRY_DISABLED=1 astro build';
    assert.match(stageWiringProblem(pkg(t0)), /does not run "node scripts\/stage-renditions\.mjs" after "astro build"/);
    assert.equal(stageWiringProblem(pkg(`${t0} && node scripts/stage-renditions.mjs`)), null);
    assert.match(stageWiringProblem(pkg(`node scripts/stage-renditions.mjs && ${t0}`)), /does not run/);
    assert.match(stageWiringProblem(pkg(`${t0} && node scripts/stage-renditions.mjs.bak`)), /does not run/);
    assert.match(stageWiringProblem(join(dir, 'missing.json')), /cannot read/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
