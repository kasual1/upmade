import type { ReactNode } from "react";
import Link from "@docusaurus/Link";
import { ArrowIcon } from "@site/src/components/Brand/Icon";
import styles from "./styles.module.css";

/** The post announcing the rename (blog/2026-11-17-kritzel-is-now-upmade.md). */
const BLOG_POST_PATH = "/blog/2026/11/17/kritzel-is-now-upmade/";

/**
 * Black notification bar announcing the rename (the names only, no logos). Rendered on every page as Docusaurus'
 * announcement bar (src/theme/AnnouncementBar, themeConfig.announcementBar).
 */
export default function RenameBanner(): ReactNode {
  return (
    <div className={styles.banner} role="status">
      <strong>Kritzel</strong> is now{" "}
      {/* as in the logo (Brand/BrandLogo): a bold "upmade", a thinner ".io" */}
      <strong className={styles.upmade}>
        upmade<span className={styles.io}>.io</span>
      </strong>
      <Link className={styles.link} to={BLOG_POST_PATH}>
        Read more
        {/* The rest of the link text, for search engines and screen readers, hidden on screen, where the banner already
            says what it is about (WCAG technique C7). "Read more" alone describes nothing: Lighthouse's SEO audit
            "Links do not have descriptive text" fails on it, and it reads the text, not an aria-label. */}
        <span className={styles.srOnly}> about the rename from Kritzel to upmade.io</span>
        <ArrowIcon />
      </Link>
    </div>
  );
}
