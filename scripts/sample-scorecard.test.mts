import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sampleScorecard } from './sample-scorecard.mts';

// The project site shows a picture of this scorecard, so it must look like
// a real run of today's renderer and name no real site.

const markdown = sampleScorecard();

test('is the same on every run', () => {
  assert.equal(sampleScorecard(), markdown);
});

test('shows every scanner, failures by severity, a warning and a disagreement', () => {
  for (const name of ['IsItAgentReady', 'IsAgentReady', 'afdocs']) assert.ok(markdown.includes(name), name);
  assert.doesNotMatch(markdown, /unavailable:/);
  const fixFirst = markdown.split('### Fix first')[1]!.split('\n<details>')[0]!;
  assert.ok(fixFirst.indexOf('High') < fixFirst.indexOf('Medium'), fixFirst);
  assert.match(markdown, /<b>Warnings \(1\)<\/b>/);
  assert.match(markdown, /<b>Scanners disagree \(1\)<\/b>/);
  assert.doesNotMatch(markdown, /<b>Unmapped checks/);
});

test('judges nothing about the content of an llms.txt that is not there', () => {
  assert.match(markdown, /\| Links in llms\.txt work \|  \|  \| ⚪ \|/);
});

test('is about example.com, not a real site', () => {
  const hosts = [...markdown.matchAll(/https?:\/\/([\w.-]+)/g)].map((match) => match[1]!);
  assert.ok(hosts.includes('example.com'));
  assert.doesNotMatch(markdown, /andrewconnell\.com/);
});
