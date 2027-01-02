import type { SiteContent, TextPage as TextPageContent } from "./content/types";
import { Faq } from "./components/Faq";
import { Features, FEATURES_ID } from "./components/Features";
import { Footer } from "./components/Footer";
import { Header, type NavItem } from "./components/Header";
import { Hero } from "./components/Hero";
import { HowItWorks, HOW_IT_WORKS_ID } from "./components/HowItWorks";
import { Modes } from "./components/Modes";
import { QuickStart, QUICK_START_ID } from "./components/QuickStart";
import { ReportTour } from "./components/ReportTour";
import { TextPage } from "./components/TextPage";
import { UsedOn } from "./components/UsedOn";

/** Header links: the sections that have content, in page order, then the sponsor page. `home` is "/" on a page other than the home page. */
export function buildNav(content: SiteContent, home = ""): NavItem[] {
  const nav: NavItem[] = [];
  const { howItWorks, features, quickStart } = content;
  if (howItWorks) nav.push({ label: howItWorks.navLabel ?? howItWorks.title, href: `${home}#${HOW_IT_WORKS_ID}` });
  if (features) nav.push({ label: features.navLabel ?? features.title, href: `${home}#${FEATURES_ID}` });
  if (quickStart) nav.push({ label: quickStart.navLabel ?? quickStart.title, href: `${home}#${QUICK_START_ID}` });
  if (content.product.sponsorUrl) nav.push({ label: "Support", href: content.product.sponsorUrl, external: true });
  return nav;
}

/** The home page, or the text page it is given. */
export function App({ content, page }: { content: SiteContent; page?: TextPageContent | undefined }) {
  const { product, hero, agent, reportTour, modes, howItWorks, features, quickStart, usedOn, faq, footer, analytics } = content;
  return (
    <div id="top">
      <Header product={product} nav={buildNav(content, page ? "/" : "")} home={page ? "/" : "#top"} />
      <main id="main">
        {page ? (
          <TextPage page={page} />
        ) : (
          <>
            <Hero product={product} hero={hero} agent={agent} />
            {reportTour && <ReportTour section={reportTour} />}
            {modes && <Modes section={modes} />}
            {howItWorks && <HowItWorks section={howItWorks} />}
            {features && <Features section={features} />}
            {quickStart && <QuickStart section={quickStart} agent={agent} />}
            {usedOn && usedOn.sites.length > 0 && <UsedOn section={usedOn} />}
            {faq && <Faq section={faq} />}
          </>
        )}
      </main>
      <Footer product={product} footer={footer} privacyNote={analytics?.privacyNote} />
    </div>
  );
}
