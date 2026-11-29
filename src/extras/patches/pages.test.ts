/**
 * The pages of the patch book, checked once for every mission: one page for
 * each mission in the list, so the book's count and its pages agree, and a
 * patch on exactly the pages whose mission has an emblem in the shared
 * records, so the book and the end of each flight agree. Then how the book
 * reads the missions this device has opened from what the site stored. What
 * the book shows and does is in patches.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { emblemFor } from '../../content/emblems.ts';
import { summaries } from '../../content/missions/index.ts';
import { openedMissions, pages } from './pages.ts';

describe('the pages of the patch book', () => {
  it('has one page for each mission in the list, and none for a mission not in it', () => {
    const listed = new Set(summaries.map((summary) => summary.id));
    const paged = new Set(pages.map((page) => page.mission));

    expect(summaries.map((summary) => summary.id).filter((id) => !paged.has(id))).toEqual([]);
    expect(pages.map((page) => page.mission).filter((id) => !listed.has(id))).toEqual([]);
    expect(paged.size).toBe(pages.length);
  });

  it('shows a patch on exactly the pages whose mission has an emblem in the shared records', () => {
    const disagree = pages.filter(
      (page) => Boolean(page.emblem) !== Boolean(emblemFor(page.mission)),
    );

    expect(disagree.map((page) => page.mission)).toEqual([]);
  });
});

describe('openedMissions', () => {
  it.each([
    ['nothing stored yet', undefined, []],
    ['one id that is not in a list', 'apollo-11', []],
    ['something that is not a list', { 'apollo-11': true }, []],
    ['a list, keeping only its ids', ['gemini-8', 7, null, 'apollo-11'], ['gemini-8', 'apollo-11']],
  ])('reads %s', (_name, stored, ids) => {
    expect(openedMissions(stored)).toEqual(new Set(ids));
  });
});
