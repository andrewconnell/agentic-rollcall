// The checks of the own scanner, each under the id of its catalog rule.
import type { Check } from '../own/check.ts';
import { a2aAgentCard } from './a2a-agent-card.ts';
import { aiCatalogCheck } from './ai-catalog.ts';
import { acp } from './acp.ts';
import { agentCheckout } from './agent-checkout.ts';
import { aiCrawlerRules } from './ai-crawler-rules.ts';
import { agentSearch } from './agent-search.ts';
import { agentSkillsIndex } from './agent-skills-index.ts';
import { agentTaskAccess } from './agent-task-access.ts';
import { aiCrawlerResponseTime } from './ai-crawler-response-time.ts';
import { aiCrawlersAllowed } from './ai-crawlers-allowed.ts';
import { aiTxt } from './ai-txt.ts';
import { apiCatalog } from './api-catalog.ts';
import { apiErrors } from './api-errors.ts';
import { apiRateLimits } from './api-rate-limits.ts';
import { ap2 } from './ap2.ts';
import { authMd } from './auth-md.ts';
import { authorAttribution } from './author-attribution.ts';
import { ariaHiddenUse } from './aria-hidden-use.ts';
import { botHttpAccess } from './bot-http-access.ts';
import { bulkDataKeptOut } from './bulk-data-kept-out.ts';
import { buttonNames } from './button-names.ts';
import { cacheHeaders } from './cache-headers.ts';
import { contentDates } from './content-dates.ts';
import { contentRefreshed } from './content-refreshed.ts';
import { contentSecurityPolicy } from './content-security-policy.ts';
import { contentSignals } from './content-signals.ts';
import { contentStartsEarly } from './content-starts-early.ts';
import { contentUsage } from './content-usage.ts';
import { corsPolicy } from './cors-policy.ts';
import { dnsAid } from './dns-aid.ts';
import { developerDocsLinked } from './developer-docs-linked.ts';
import { docsPagesStructured } from './docs-pages-structured.ts';
import { documentTitle } from './document-title.ts';
import { faqStructuredData } from './faq-structured-data.ts';
import { formAutocomplete } from './form-autocomplete.ts';
import { formLabels } from './form-labels.ts';
import { frameProtection } from './frame-protection.ts';
import { headingOrder } from './heading-order.ts';
import { hsts } from './hsts.ts';
import { htmlDownloadSize } from './html-download-size.ts';
import { htmlTextSize } from './html-text-size.ts';
import { https } from './https.ts';
import { imageAltText } from './image-alt-text.ts';
import { indexingAllowed } from './indexing-allowed.ts';
import { linkHeaders } from './link-headers.ts';
import { linkText } from './link-text.ts';
import { listingStructuredData } from './listing-structured-data.ts';
import { llmsTxtCoverage } from './llms-txt-coverage.ts';
import { llmsTxtLinksMarkdown } from './llms-txt-links-markdown.ts';
import { llmsTxtLinksResolve } from './llms-txt-links-resolve.ts';
import { llmsTxtPointerHtml } from './llms-txt-pointer-html.ts';
import { llmsTxtPointerMarkdown } from './llms-txt-pointer-markdown.ts';
import { llmsTxtSize } from './llms-txt-size.ts';
import { llmsTxtStructure } from './llms-txt-structure.ts';
import { llmsTxt } from './llms-txt.ts';
import { loginWallAlternative } from './login-wall-alternative.ts';
import { markdownCodeFences } from './markdown-code-fences.ts';
import { markdownComplete } from './markdown-complete.ts';
import { markdownLinksPortable } from './markdown-links-portable.ts';
import { markdownSize } from './markdown-size.ts';
import { markdownNegotiation } from './markdown-negotiation.ts';
import { markdownParity } from './markdown-parity.ts';
import { markdownUrlsCheck } from './markdown-urls.ts';
import { mcpServerCard } from './mcp-server-card.ts';
import { mcpServerCardComplete } from './mcp-server-card-complete.ts';
import { mcpServerResponds } from './mcp-server-responds.ts';
import { missingPagesReturn404 } from './missing-pages-return-404.ts';
import { mpp } from './mpp.ts';
import { nlwebAsk } from './nlweb-ask.ts';
import { noBotInterference } from './no-bot-interference.ts';
import { noLoginWall } from './no-login-wall.ts';
import { nosniff } from './nosniff.ts';
import { oauthChainComplete } from './oauth-chain-complete.ts';
import { oauthProtectedResource } from './oauth-protected-resource.ts';
import { oauthServerMetadata } from './oauth-server-metadata.ts';
import { openapiDetail } from './openapi-detail.ts';
import { openapiPublished } from './openapi-published.ts';
import { openapiWorks } from './openapi-works.ts';
import { pageLanguage } from './page-language.ts';
import { pagesOpenToAiSearch } from './pages-open-to-ai-search.ts';
import { personalAgentProtocol } from './personal-agent-protocol.ts';
import { pricingPage } from './pricing-page.ts';
import { redirectsAreSimple } from './redirects-are-simple.ts';
import { referrerPolicy } from './referrer-policy.ts';
import { robotsTxt } from './robots-txt.ts';
import { sdkOrCli } from './sdk-or-cli.ts';
import { semanticLandmarks } from './semantic-landmarks.ts';
import { serverRenderedContent } from './server-rendered-content.ts';
import { sharedTrainingToken } from './shared-training-token.ts';
import { siteIdentity } from './site-identity.ts';
import { sitemap } from './sitemap.ts';
import { structuredDataLinked } from './structured-data-linked.ts';
import { structuredDataPageType } from './structured-data-page-type.ts';
import { structuredDataValid } from './structured-data-valid.ts';
import { tabbedContentHeadings } from './tabbed-content-headings.ts';
import { tabbedContentSize } from './tabbed-content-size.ts';
import { tdmrep } from './tdmrep.ts';
import { trainingCrawlerPolicy } from './training-crawler-policy.ts';
import { trainingPolicyConsistent } from './training-policy-consistent.ts';
import { trustPages } from './trust-pages.ts';
import { ucp } from './ucp.ts';
import { webBotAuth } from './web-bot-auth.ts';
import { webmcpFormDescriptions } from './webmcp-form-descriptions.ts';
import { webmcpSafeSubmit } from './webmcp-safe-submit.ts';
import { x402 } from './x402.ts';

export const CHECKS: ReadonlyMap<string, Check> = new Map([
  robotsTxt, sitemap, llmsTxt, llmsTxtStructure, llmsTxtLinksResolve, llmsTxtLinksMarkdown, llmsTxtCoverage,
  llmsTxtSize, aiCrawlersAllowed, botHttpAccess, missingPagesReturn404,
  aiCrawlerRules, trainingCrawlerPolicy, trainingPolicyConsistent, sharedTrainingToken, contentSignals,
  contentUsage, tdmrep, aiTxt, webBotAuth, agentSearch, nlwebAsk, linkHeaders, agentSkillsIndex,
  https, hsts, contentSecurityPolicy, nosniff, frameProtection, referrerPolicy,
  indexingAllowed, pagesOpenToAiSearch, serverRenderedContent, documentTitle, headingOrder, semanticLandmarks,
  pageLanguage, imageAltText, linkText, formLabels, formAutocomplete, buttonNames,
  webmcpFormDescriptions, webmcpSafeSubmit, markdownNegotiation, markdownUrlsCheck,
  markdownSize, markdownCodeFences, markdownLinksPortable, markdownComplete, markdownParity, bulkDataKeptOut,
  tabbedContentSize, tabbedContentHeadings, llmsTxtPointerMarkdown, llmsTxtPointerHtml, developerDocsLinked,
  structuredDataValid, structuredDataPageType, structuredDataLinked, faqStructuredData, listingStructuredData,
  siteIdentity, contentDates, contentRefreshed, docsPagesStructured, authorAttribution, trustPages, sdkOrCli,
  noLoginWall, loginWallAlternative, noBotInterference, redirectsAreSimple, cacheHeaders,
  aiCrawlerResponseTime,
  htmlTextSize, htmlDownloadSize, contentStartsEarly, ariaHiddenUse,
  aiCatalogCheck, personalAgentProtocol, a2aAgentCard, dnsAid, pricingPage,
  apiCatalog, openapiPublished, openapiDetail, openapiWorks, apiErrors, apiRateLimits, corsPolicy,
  mcpServerResponds, mcpServerCard, mcpServerCardComplete, agentTaskAccess,
  oauthServerMetadata, oauthProtectedResource, oauthChainComplete, authMd,
  agentCheckout, acp, ucp, x402, mpp, ap2,
].map((check) => [check.rule, check]));
