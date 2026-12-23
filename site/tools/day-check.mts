// Says whether days are found in what people type.  node --experimental-strip-types site/tools/day-check.mts
import assert from 'node:assert/strict';
import { dayOf } from '../src/day.ts';

const cases: [typed: string, place: string, day: string | null][] = [
  ['Boston, February 7, 1978', 'Boston', '1978-02-07'],
  ['boston feb 7 1978', 'boston', '1978-02-07'],
  ['7 February 1978, Boston', 'Boston', '1978-02-07'],
  ['7th of Feb. 1978 in Boston', 'Boston', '1978-02-07'],
  ['Boston 1978-02-07', 'Boston', '1978-02-07'],
  ['Boston, February 7, 19', 'Boston', null], // still typing
  ['Tokyo, right now', 'Tokyo', 'now'],
  ['Knowle', 'Knowle', null],
  ['Rome, May 5 1930', 'Rome', null], // before the record
  ['May 5 2030 Rome', 'Rome', null], // not yet
  ['Feb 30 1990 Rome', 'Feb 30 1990 Rome', null], // no such day
  ['3 May Street, Boston', '3 May Street, Boston', null],
  ['March, Cambridgeshire', 'March, Cambridgeshire', null],
];
for (const [typed, place, day] of cases) { const d = dayOf(typed, new Date('2026-12-23T12:00Z')); assert.deepEqual([d.place, d.day], [place, day], typed); }
console.log(`${cases.length} ways to say a day are understood`);
