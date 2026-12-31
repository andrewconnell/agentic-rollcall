import { describe, expect, it } from 'vitest';
import { judgePage } from './context.ts';

const judge = (html: string) => judgePage('tabbed-content-headings', html);

// one tab set; each panel is its label and its headings
const tabs = (...panels: Array<[string, ...string[]]>): string => `<div><div role="tablist">${
  panels.map(([label]) => `<button role="tab">${label}</button>`).join('')}</div>${
  panels.map(([, ...headings]) => `<div role="tabpanel">${headings.map((text) => `<h3>${text}</h3>`).join('')}</div>`)
    .join('')}</div>`;

const own = (count: number): string[] => Array.from({ length: count }, (_, index) => `Own ${index}`);
const other = (count: number): string[] => Array.from({ length: count }, (_, index) => `Other ${index}`);

describe('tabbed-content-headings', () => {
  it('passes headings that name their tab', async () => {
    await expect(judge(tabs(['Python', 'Install (Python)'], ['Go', 'Install (Go)']))).resolves.toEqual({
      status: 'pass', message: '0 of 2 headings in tabs are the same in several tabs and name none',
    });
  });

  it('passes a heading that repeats and holds the label of its tab in each', async () => {
    await expect(judge(tabs(['npm', 'Install with npm or yarn'], ['yarn', 'Install with npm or yarn'])))
      .resolves.toMatchObject({ status: 'pass' });
  });

  it.each(['R', 'C', 'Go'])('does not take the letters of "%s" within a word for the label', async (label) => {
    await expect(judge(tabs([label, 'Configure your Google server'], ['Zed', 'Configure your Google server'])))
      .resolves.toMatchObject({ status: 'warn', message: expect.stringContaining('2 of 2') });
  });

  it.each([
    ['C', 'Setup in C'], ['C#', 'Setup (C#)'], ['.NET', 'Setup for .NET'], ['中文', '安装中文版'], ['Python', 'Python에서 설치'],
  ])('finds the label "%s" as a word of "%s"', async (label, heading) => {
    await expect(judge(tabs([label, heading], [label, heading]))).resolves.toMatchObject({ status: 'pass' });
  });

  it('does not take the slides of a carousel for tabs', async () => {
    const slide = '<div role="tabpanel" aria-roledescription="Slide"><h3>Read more</h3></div>';
    await expect(judge(`<div>${slide}${slide}</div>`)).resolves.toMatchObject({ status: 'skip' });
  });

  it('warns when one heading text repeats, however often', async () => {
    await expect(judge(tabs(['Python', 'Install'], ['Go', ' INSTALL ']))).resolves.toEqual({
      status: 'warn',
      message: '2 of 2 headings in tabs are the same in several tabs and name none; "install" is in 2 panels',
    });
  });

  it('fails when two heading texts repeat and are most of the headings', async () => {
    await expect(judge(tabs(['Kit', 'Setup', 'Usage'], ['Zed', 'Setup', 'Usage'], ['C', 'Setup']))).resolves.toEqual({
      status: 'fail',
      message: '5 of 5 headings in tabs are the same in several tabs and name none; "setup" is in 3 panels',
    });
  });

  it('names the text that is in the most panels', async () => {
    await expect(judge(tabs(['Kit', 'Usage', 'Setup'], ['Zed', 'Usage', 'Setup'], ['Qux', 'Setup']))).resolves
      .toMatchObject({ message: expect.stringContaining('"setup" is in 3 panels') });
  });

  it.each([
    [6, 'pass'], [5, 'warn'], [2, 'warn'], [1, 'fail'],
  ])('judges 4 generic headings and %i of their own in each tab as %s', async (count, status) => {
    // 4 of 4 + 2 * count: 25% at 6, 29% at 5, 50% at 2, 67% at 1
    const html = tabs(['Kit', 'Setup', 'Usage', ...own(count)], ['Zed', 'Setup', 'Usage', ...other(count)]);
    await expect(judge(html)).resolves.toMatchObject({ status });
  });

  it('takes the share over all groups of tabs', async () => {
    const html = tabs(['Kit', 'Setup', 'Usage'], ['Zed', 'Setup', 'Usage']) + tabs(['C', ...own(20)], ['D']);
    await expect(judge(html)).resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('4 of 24') });
  });

  it('does not count a heading that repeats across two groups', async () => {
    const group = tabs(['A', 'Setup'], ['B', 'Other']);
    await expect(judge(group + group)).resolves.toMatchObject({ status: 'pass' });
  });

  it('counts a heading of a tab without a label', async () => {
    const html = '<div><div role="tabpanel"><h2>Install</h2></div><div role="tabpanel"><div role="heading">Install</div></div></div>';
    await expect(judge(html)).resolves.toMatchObject({ status: 'warn' });
  });

  it('leaves out headings under <aside>, and the anchor that a heading ends in', async () => {
    await expect(judge(tabs(['A', 'Setup'], ['B', 'Usage<a>\u200B</a>']).replaceAll('</h3>', '</h3><aside><h4>Note</h4></aside>')))
      .resolves.toMatchObject({ status: 'pass', message: expect.stringContaining('0 of 2') });
  });

  it.each([
    ['no tabs', '<h1>a</h1>'],
    ['an accordion', '<details><h3>A</h3></details><details><h3>A</h3></details>'],
    ['one tab', tabs(['A', 'Setup', 'Setup'])],
    ['headings in only one tab', tabs(['A', 'Setup'], ['B'])],
  ])('skips %s', async (_, html) => {
    await expect(judge(html)).resolves.toEqual({
      status: 'skip', message: 'no tabs with headings in two or more of their panels',
    });
  });

  it('ends the text of a heading where the next one starts within it', async () => {
    const open = '<h2>Setup <div>of <h3>Usage</h3></div></h2>';
    await expect(judge(`<div><div role="tabpanel">${open}</div><div role="tabpanel">${open}</div></div>`)).resolves
      .toMatchObject({ status: 'fail', message: expect.stringMatching(/^4 of 4 .*"setup of" is in 2 panels$/) });
  });

  it('judges 50,000 headings left open quickly', async () => {
    const start = Date.now();
    await judge(`<div><div role="tabpanel"><h2>a</h2></div><div role="tabpanel">${'<h2>a <div>'.repeat(50_000)}</div></div>`);
    expect(Date.now() - start).toBeLessThan(5000);
  });

  it('judges 50,000 panels quickly', async () => {
    const start = Date.now();
    await judge(`<div>${'<div role="tabpanel"><h3>a</h3></div>'.repeat(50_000)}</div>`);
    expect(Date.now() - start).toBeLessThan(5000);
  });
});
