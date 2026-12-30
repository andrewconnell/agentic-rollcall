// The checks of the own scanner, each under the id of its catalog rule.
import type { Check } from '../own/check.ts';
import { aiCrawlersAllowed } from './ai-crawlers-allowed.ts';
import { botHttpAccess } from './bot-http-access.ts';
import { contentSecurityPolicy } from './content-security-policy.ts';
import { frameProtection } from './frame-protection.ts';
import { hsts } from './hsts.ts';
import { https } from './https.ts';
import { llmsTxtStructure } from './llms-txt-structure.ts';
import { llmsTxt } from './llms-txt.ts';
import { missingPagesReturn404 } from './missing-pages-return-404.ts';
import { nosniff } from './nosniff.ts';
import { referrerPolicy } from './referrer-policy.ts';
import { robotsTxt } from './robots-txt.ts';
import { sitemap } from './sitemap.ts';

export const CHECKS: ReadonlyMap<string, Check> = new Map([
  robotsTxt, sitemap, llmsTxt, llmsTxtStructure, aiCrawlersAllowed, botHttpAccess, missingPagesReturn404,
  https, hsts, contentSecurityPolicy, nosniff, frameProtection, referrerPolicy,
].map((check) => [check.rule, check]));
