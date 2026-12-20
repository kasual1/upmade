import { useEffect, type ReactNode } from "react";
import Layout from "@theme/Layout";
import Head from "@docusaurus/Head";
import { HtmlClassNameProvider } from "@docusaurus/theme-common";
import useBaseUrl from "@docusaurus/useBaseUrl";
import { LandingPageProvider } from "./context";
import { kitError, LandingKitContext, missingFromKit, unusedInKit, type LandingKit } from "./kit";
import SectionRenderer from "./SectionRenderer";
import { buildFaqJsonLd, buildSoftwareAppJsonLd, jsonLdText } from "./seo";
import type { FaqSection, LandingPageConfig } from "./types";
import { validateLandingConfig } from "./validate";
import styles from "./LandingPage.module.css";

/**
 * A config-driven landing page (plan §3): the <html> class, the page context (read by theme/Footer), the site
 * Layout, the <Head> built from `config.meta` plus structured data, and `<main data-lp-page>` with the sections.
 *
 * `kit` holds the section, media and agent components the config renders (kit.ts, LandingPage/kits): the sections
 * take them from it. A kit that lacks one throws here, on the server too, so the build fails naming what to add.
 */
export default function LandingPage({ config, kit }: { config: LandingPageConfig; kit: LandingKit }): ReactNode {
  const { title, description, ogImage } = config.meta;
  const pageUrl = useBaseUrl("/", { absolute: true });
  const ogImageUrl = useBaseUrl(ogImage ?? "", { absolute: true });
  const faq = config.sections.find((s): s is FaqSection => s.type === "faq" && !s.hidden && s.jsonLd === true);

  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const errors = validateLandingConfig(config);
    if (errors.length) console.warn(`Landing page config has problems:\n- ${errors.join("\n- ")}`);
    const unused = unusedInKit(config, kit);
    if (unused.length) console.warn(`The landing kit ${kit.name} ships what the page does not use (remove them): ${unused.join(", ")}`);
  }, [config, kit]);

  const missing = missingFromKit(config, kit);
  if (missing.length) throw kitError(kit, config, missing);

  return (
    <HtmlClassNameProvider className={config.htmlClassName}>
      <LandingPageProvider config={config}>
        <Layout description={description}>
          <Head>
            {/* Set directly so the site-wide title is not appended to the page title. */}
            <title>{title}</title>
            <meta property="og:title" content={title} />
            <meta name="twitter:title" content={title} />
            {ogImage && <meta property="og:image" content={ogImageUrl} />}
            {ogImage && <meta name="twitter:image" content={ogImageUrl} />}
            <script type="application/ld+json">{jsonLdText(buildSoftwareAppJsonLd({ url: pageUrl, description }))}</script>
            {faq && <script type="application/ld+json">{jsonLdText(buildFaqJsonLd(faq))}</script>}
          </Head>
          <main className={styles.main} data-lp-page="">
            <LandingKitContext.Provider value={kit}>
              <SectionRenderer sections={config.sections} />
            </LandingKitContext.Provider>
          </main>
        </Layout>
      </LandingPageProvider>
    </HtmlClassNameProvider>
  );
}
