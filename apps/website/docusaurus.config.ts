import { themes as prismThemes } from "prism-react-renderer";
import fs from "node:fs";
import nodePath from "node:path";
import type { Config, LoadContext } from "@docusaurus/types";
import type * as Preset from "@docusaurus/preset-classic";
import type { PluginOptions as LlmsPluginOptions } from "docusaurus-plugin-llms";
// The origins come from the environment (see site-urls.mjs), so the site can be built for another domain.
import { APP_URL, SITE_URL } from "./site-urls.mjs";
import { optimizeCriticalPath } from "./scripts/critical-path.mjs";
import { REPO_URL, SOCIAL_LINKS } from "./src/components/Brand/links";
import { LANDING_PAGE_MODULES } from "./src/components/LandingPage/pages";

const SITE_BASE_URL = process.env.Docusaurus_BASE_URL || "/";
// The copyright year in the prerendered footers (customFields.copyrightYear). In the browser, useCopyrightYear
// (src/utils/copyrightYear.ts) replaces it with the current year.
const COPYRIGHT_YEAR = new Date().getFullYear();
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const USE_RSPACK = IS_PRODUCTION || process.platform !== "win32";
const DEFAULT_DEMO_BASE_URLS = IS_PRODUCTION
  ? {
    angular: "https://kasual1.github.io/upmade/angular",
    react: "https://kasual1.github.io/upmade/react",
    vue: "https://kasual1.github.io/upmade/vue",
  }
  : {
    angular: "http://localhost:4200",
    react: "http://localhost:5173",
    vue: "http://localhost:5174",
  };

const DEMO_BASE_URLS = {
  angular: process.env.DEMO_BASE_URL_ANGULAR || DEFAULT_DEMO_BASE_URLS.angular,
  react: process.env.DEMO_BASE_URL_REACT || DEFAULT_DEMO_BASE_URLS.react,
  vue: process.env.DEMO_BASE_URL_VUE || DEFAULT_DEMO_BASE_URLS.vue,
};
const ABSOLUTE_URL = (path: string) =>
  `${SITE_URL}${SITE_BASE_URL.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;

const FRAMEWORKS = ["angular", "react", "vue"] as const;

const config: Config = {
  title: "Upmade",
  tagline: "Upmade helps you build infinite canvas experiences featuring real-time collaboration and high-performance drawing tools. Fully open-source and easy to integrate into React, Vue & Angular.",
  favicon: "img/favicon.svg",
  future: {
    v4: true,
    faster: {
      // Rspack 1.7.12 panics in cssExtractHmr.js during Windows development.
      rspackBundler: USE_RSPACK,
      rspackPersistentCache: USE_RSPACK,
    },
  },
  url: SITE_URL,
  baseUrl: SITE_BASE_URL,
  trailingSlash: true,
  organizationName: "kasual1",
  projectName: "upmade",
  onBrokenLinks: "warn",
  i18n: {
    defaultLocale: "en",
    locales: ["en"],
  },
  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: "warn",
    },
  },
  customFields: {
    demoBaseUrls: DEMO_BASE_URLS,
    appUrl: APP_URL,
    copyrightYear: COPYRIGHT_YEAR,
  },
  clientModules: [
    require.resolve("./src/clientModules/pageTransition.ts"),
    require.resolve("./src/clientModules/prefetchSharedChunks.ts"),
    require.resolve("./src/clientModules/mermaidTooltipFix.ts"),
  ],
  themes: ["@docusaurus/theme-mermaid"],

  presets: [
    [
      "classic",
      {
        docs: false,
        blog: {
          showReadingTime: true,
          blogSidebarTitle: 'All posts',
          blogTitle: 'Blog',
          blogDescription: 'Updates, guides and deep dives on building infinite and agentic canvases with Upmade.',
          routeBasePath: 'blog',
        },
        sitemap: {
          changefreq: "weekly",
          priority: 0.5,
          filename: "sitemap.xml",
        },
        theme: {
          customCss: [
            require.resolve("./src/css/theming.css"),
            require.resolve("./src/css/fonts.css"),
            require.resolve("./src/css/typography.css"),
            require.resolve("./src/css/header.css"),
            require.resolve("./src/css/navbar.css"),
            require.resolve("./src/css/hero.css"),
            require.resolve("./src/css/buttons.css"),
            require.resolve("./src/css/general.css"),
            // the --lp-* tokens of the config-driven landing pages (scoped to html.landing-page)
            require.resolve("./src/components/LandingPage/tokens.css"),
            require.resolve("./src/css/footer.css"),
            // the blog in the landing pages' art style (scoped to html.plugin-blog; reads the --lp-* tokens)
            require.resolve("./src/css/blog.css"),
            // the docs in the landing pages' style, with each framework's agent colour as its accent
            // (scoped to html.plugin-docs; reads the --lp-* tokens)
            require.resolve("./src/css/docs.css"),
          ],
        },
      } satisfies Preset.Options,
    ],
  ],

  plugins: [
    [
      "docusaurus-plugin-llms",
      {
        title: "Upmade",
        description: "The infinite canvas development kit for Angular, React, and Vue.",
        docsDir: FRAMEWORKS.map((framework) => ({
          path: `docs/${framework}`,
          routeBasePath: `docs/${framework}`,
          label: { angular: "Angular", react: "React", vue: "Vue" }[framework],
        })),
        generateLLMsTxt: true,
        generateLLMsFullTxt: false,
        generateMarkdownFiles: true,
        preserveDirectoryStructure: true,
        addMdExtension: true,
        useRelativeUrls: false,
        includeBlog: false,
        excludeImports: true,
        preserveComponents: ["LiveDemo"],
        removeDuplicateHeadings: false,
        rewriteImageUrls: true,
        keepFrontMatter: [],
        includeOrder: [
          "**/getting-started/quick-start.md",
          "**/getting-started/basic-usage.md",
          "**/fundamentals/**",
          "**/api-reference/**",
          "**/customization/**",
          "**/advanced/**",
          "**/examples/**",
        ],
        includeUnmatchedLast: true,
        logLevel: "normal",
        rootContent: [
          "Choose the application's framework first and read only the matching setup and API references. Do not mix Angular, React, and Vue wrappers.",
          "- Use @upmade/angular-editor, @upmade/react-editor, or @upmade/vue-editor for the complete editor UI. Use the matching engine wrapper for a bare canvas and custom UI; the engine registers no tools by default.",
          "- Give the canvas host an explicit width and height. Wait for the editor's isReady or the engine's isEngineReady event before calling methods, and await asynchronous methods.",
          "- Check the installed package version and prefer its TypeScript types when they differ from these current documentation pages.",
          "- Persistence is opt-in through syncConfig. Use a distinct editorId for each instance when multiple canvases can exist.",
          "- Use addObject/addObjects to insert objects and updateObject to change them. Object positions use world coordinates; use screenToWorld to convert pointer coordinates.",
          "- For a reusable coding-agent integration workflow, install the Upmade skill with `npx skills add kasual1/upmade`.",
          "LiveDemo tags are source metadata, not instructions to execute JSX: repoUrl identifies the public framework demo directory, repoFiles lists source files relative to it, and demoPath identifies the runnable example route. For a source file, replace /tree/ with /blob/ in repoUrl and append its repoFiles path. Runnable demos are hosted at https://kasual1.github.io/upmade/{framework}{demoPath}.",
          "Start with the matching framework's Quick Start and Basic Usage, then follow the focused API or concept pages below. The linked Markdown pages are generated from the same sources as the human documentation.",
        ].join("\n\n"),
      } satisfies LlmsPluginOptions,
    ],
    function suppressWebpackCacheWarnings() {
      return {
        name: "suppress-webpack-cache-warnings",
        configureWebpack() {
          return {
            infrastructureLogging: {
              level: "error",
            },
            ignoreWarnings: [
              {
                module: /vscode-languageserver-types/,
                message: /Critical dependency/,
              },
            ],
          };
        },
      };
    },
    function productionSourceMaps() {
      return {
        name: "production-source-maps",
        configureWebpack(_config, isServer) {
          // Emit source maps for the client bundles so production JS can be debugged
          if (isServer || process.env.NODE_ENV !== "production") {
            return {};
          }
          return {
            devtool: "source-map",
          };
        },
      };
    },
    function deferPrism(context: LoadContext) {
      // theme-classic's client module prism-include-languages imports Prism (prism-react-renderer and its grammars,
      // about 110 KB minified) only to register themeConfig.prism.additionalLanguages, which put Prism in main.js, the
      // bundle every page loads. With no additional languages it registers nothing, so it is swapped for an empty
      // module, and Prism is only loaded with the pages that show code (CodeBlock imports it). Once languages are
      // added, this does nothing: they are registered as Docusaurus does it.
      const { prism } = context.siteConfig.themeConfig as Preset.ThemeConfig;
      const languages = prism?.additionalLanguages?.length ?? 0;
      return {
        name: "defer-prism",
        configureWebpack(_config, _isServer, { currentBundler }) {
          if (languages > 0) return {};
          return {
            plugins: [
              new currentBundler.instance.NormalModuleReplacementPlugin(
                /[\\/]@docusaurus[\\/]theme-classic[\\/]lib[\\/]prism-include-languages(\.js)?$/,
                require.resolve("./src/utils/emptyModule.ts"),
              ),
            ],
          };
        },
      };
    },
    function robotsTxt() {
      // Generated instead of static, so its sitemap URL follows SITE_URL.
      return {
        name: "robots-txt",
        async postBuild({ outDir, baseUrl }) {
          fs.writeFileSync(
            nodePath.join(outDir, "robots.txt"),
            `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}${baseUrl}sitemap.xml\n`,
          );
        },
      };
    },
    function criticalPath() {
      // Inlines each page's critical CSS and loads the stylesheet without blocking the first paint, and preloads the
      // fonts above the fold (scripts/critical-path.mjs). One plugin for both: postBuild hooks run concurrently, so two
      // that rewrite the same HTML files would race.
      return {
        name: "critical-path",
        async postBuild({ outDir, baseUrl, siteConfig }) {
          const { colorMode } = siteConfig.themeConfig as Preset.ThemeConfig;
          await optimizeCriticalPath({ outDir, baseUrl, colorMode: colorMode?.defaultMode });
        },
      };
    },
    function landingChunk() {
      // Each landing page (/ and /agentic) imports its own kit (src/components/LandingPage/kits): the sections, media
      // and agents its config renders. A page runs its own chunk and what it shares with the other landing pages, not
      // their own code. (Its page toggle links to the other page, so Docusaurus prefetches that page's chunk once the
      // page is idle, as for any visible link: it is downloaded then, not run, and the switch is instant.)
      // What the landing pages share (the LandingPage frame, AgentSlot, the sections and agents they all render) goes
      // into one chunk, "landing"; Docusaurus alone shares a module only once half of all pages use it, so each page
      // would carry its own copy. Should there be more landing pages, what only some of them share goes into a chunk
      // named after those ("landing-agentic+index"), so no page loads what it does not render.
      // The landing pages are found by the import Docusaurus makes of them (LANDING_PAGE_MODULES, pages.ts). /agent,
      // the agents' preview page, is not one of them: it keeps a chunk of its own. The class maps of the CSS modules
      // go with their components (their CSS stays in styles.css, the `styles` group). prefetchSharedChunks.ts
      // prefetches "landing" by name on the other pages; tests/landing-chunks.spec.ts checks the split after a build.
      type RouteChunk = {
        canBeInitial(): boolean;
        groupsIterable: Iterable<{ origins: readonly { request?: string | null }[] }>;
      };
      const landingPages = new Set<string>(LANDING_PAGE_MODULES);
      /** the landing page module a route chunk was split from ("@site/src/pages/index.tsx"), if any */
      const landingPageOf = (chunk: RouteChunk) => {
        if (chunk.canBeInitial()) return undefined;
        for (const group of chunk.groupsIterable) {
          const origin = group.origins.find((o) => landingPages.has(o.request ?? ""));
          if (origin) return origin.request!;
        }
        return undefined;
      };
      const sharedName = (_module: unknown, chunks: readonly RouteChunk[]) => {
        const pages = chunks.map((c) => (landingPageOf(c) ?? "").replace(/^@site\/src\/pages\//, "").replace(/\.[jt]sx?$/, "")).sort();
        return pages.length >= landingPages.size ? "landing" : `landing-${pages.join("+").replace(/\//g, "-")}`;
      };
      return {
        name: "landing-chunk",
        configureWebpack(_config, isServer) {
          if (isServer) return {};
          return {
            optimization: {
              splitChunks: {
                cacheGroups: {
                  landing: {
                    name: sharedName,
                    test: /[\\/]src[\\/]components[\\/](?:LandingPage|Agents)[\\/].*\.(?:[jt]sx?|module\.css)$/,
                    type: /^javascript\//,
                    chunks: (chunk: RouteChunk) => landingPageOf(chunk) !== undefined,
                    minChunks: 2,
                    minSize: 0,
                    priority: 30,
                  },
                },
              },
            },
          };
        },
      };
    },
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "angular",
        path: "docs/angular",
        routeBasePath: "docs/angular",
        sidebarPath: "./sidebars.ts",
        breadcrumbs: true,
      },
    ],
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "react",
        path: "docs/react",
        routeBasePath: "docs/react",
        sidebarPath: "./sidebars.ts",
        breadcrumbs: true,
      },
    ],
    [
      "@docusaurus/plugin-content-docs",
      {
        id: "vue",
        path: "docs/vue",
        routeBasePath: "docs/vue",
        sidebarPath: "./sidebars.ts",
        breadcrumbs: true,
      },
    ],
  ],

  themeConfig: {
    blog: {
      sidebar: {
        groupByYear: false,
      },
    },
    // the default share image (npm run social-card:generate); blog posts have their own
    image: "img/social-card.png",
    // Shown above the navbar on every page. src/theme/AnnouncementBar renders it as the RenameBanner component
    // (the names with their logos); `content` is only the plain-text fallback.
    announcementBar: {
      id: "kritzel-is-now-upmade",
      content: "Kritzel is now Upmade",
      backgroundColor: "#0a0a0a",
      textColor: "#ffffff",
      isCloseable: false,
    },
    navbar: {
      title: "Upmade",
      logo: {
        alt: "Upmade Infinite Canvas",
        src: "img/logo.svg",
        width: 19,
        height: 24,
      },
      items: [
        {
          type: 'custom-blogLink',
          label: 'Blog',
          position: 'right',
        },
        {
          type: 'custom-docsLink',
          label: 'Documentation',
          to: '/docs/react/getting-started/quick-start',
          position: 'right',
        },
        {
          type: 'custom-docsLink',
          label: 'Get Started',
          to: '/docs/react/getting-started/quick-start',
          position: 'right',
          className: 'navbar-get-started-link',
        },
        {
          type: 'dropdown',
          position: 'right',
          label: 'Angular',
          items: [
            {
              label: 'React',
              to: '/docs/react/getting-started/quick-start',
              activeBasePath: 'docs/react'
            },
            {
              label: 'Vue',
              to: '/docs/vue/getting-started/quick-start',
              activeBasePath: 'docs/vue'
            },
            {
              label: 'Angular',
              to: '/docs/angular/getting-started/quick-start',
              activeBasePath: 'docs/angular'
            },
          ],
        },
        {
          label: 'GitHub',
          href: REPO_URL,
          position: 'right',
          className: 'navbar-main-github-link',
        },
      ],
    },
    colorMode: {
      defaultMode: 'light',
      disableSwitch: true,
      respectPrefersColorScheme: false,
    },
    // Diagrams are laid out in the docs' font and spacing; their colours come from src/css/docs.css, in the
    // framework's accent.
    mermaid: {
      theme: { light: 'base', dark: 'base' },
      options: {
        fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
        themeVariables: {
          fontFamily: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif',
          fontSize: '15px',
        },
        flowchart: { curve: 'basis', padding: 14, nodeSpacing: 36, rankSpacing: 52 },
      },
    },
    prism: {
      theme: prismThemes.github,
    },
    footer: {
      style: 'light',
      links: [
        {
          title: 'Documentation',
          items: [
            {
              label: 'Getting Started',
              to: '/docs/react/getting-started/quick-start',
            },
            {
              label: 'Examples',
              to: '/docs/react/examples/object-explorer',
            },
          ],
        },
        {
          title: 'Frameworks',
          items: [
            {
              label: 'Angular',
              to: '/docs/angular/getting-started/quick-start',
            },
            {
              label: 'React',
              to: '/docs/react/getting-started/quick-start',
            },
            {
              label: 'Vue',
              to: '/docs/vue/getting-started/quick-start',
            },
          ],
        },
        {
          title: 'Community',
          // `rel` is a custom field: theme/Footer/Links renders these in a new tab with that rel (Mastodon's `me`
          // verifies the profile) and without Docusaurus' external-link icon; the landing footer honours it too.
          items: SOCIAL_LINKS.map(({ label, href, rel }) => ({ label, href, rel })),
        },
      ],
      // theme/Footer/Copyright fills in {year}.
      copyright: '<span class="footer__meta"><span class="footer__meta-item">Copyright © {year} Upmade</span></span>',
    },
  } satisfies Preset.ThemeConfig,
  headTags: [
    {
      tagName: "link",
      attributes: {
        rel: "describedby",
        href: ABSOLUTE_URL("/llms.txt"),
      },
    },
    {
      tagName: "link",
      attributes: {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/img/apple-touch-icon.png",
      },
    },
    // the site's name for link previews, and a hint for the name Google shows above a result
    {
      tagName: "meta",
      attributes: {
        property: "og:site_name",
        content: "Upmade",
      },
    },
    {
      tagName: "script",
      attributes: {
        defer: true,
        src: "https://cloud.umami.is/script.js",
        "data-website-id": "f5a72d39-5ee9-4d3d-852c-a0dc99199d9e",
      },
    },
    // Structured data: WebSite (enables Sitelinks Searchbox eligibility)
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "Upmade",
        alternateName: "Upmade Infinite Canvas Library",
        url: ABSOLUTE_URL("/"),
        description:
          "Upmade is a framework-agnostic infinite canvas and collaborative whiteboard library for Angular, React, and Vue.",
      }),
    },
    // Structured data: Organization
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "Upmade",
        url: ABSOLUTE_URL("/"),
        logo: ABSOLUTE_URL("/img/logo.svg"),
        sameAs: [REPO_URL],
      }),
    },
    // Structured data: SiteNavigationElement list (helps Google surface Sitelinks)
    {
      tagName: "script",
      attributes: {
        type: "application/ld+json",
      },
      innerHTML: JSON.stringify({
        "@context": "https://schema.org",
        "@type": "ItemList",
        itemListElement: [
          {
            "@type": "SiteNavigationElement",
            position: 1,
            name: "Documentation",
            description: "Guides, concepts, and API reference for the Upmade infinite canvas library.",
            url: ABSOLUTE_URL("/docs/react/getting-started/quick-start/"),
          },
          {
            "@type": "SiteNavigationElement",
            position: 2,
            name: "Getting Started",
            description: "Quick start guide to install and integrate Upmade into your app.",
            url: ABSOLUTE_URL("/docs/react/getting-started/quick-start/"),
          },
          {
            "@type": "SiteNavigationElement",
            position: 3,
            name: "API Reference",
            description: "Detailed reference for the Upmade editor and engine components.",
            url: ABSOLUTE_URL("/docs/react/api-reference/editor/"),
          },
          {
            "@type": "SiteNavigationElement",
            position: 4,
            name: "Angular",
            description: "Use Upmade in Angular applications.",
            url: ABSOLUTE_URL("/docs/angular/getting-started/quick-start/"),
          },
          {
            "@type": "SiteNavigationElement",
            position: 5,
            name: "React",
            description: "Use Upmade in React applications.",
            url: ABSOLUTE_URL("/docs/react/getting-started/quick-start/"),
          },
          {
            "@type": "SiteNavigationElement",
            position: 6,
            name: "Vue",
            description: "Use Upmade in Vue applications.",
            url: ABSOLUTE_URL("/docs/vue/getting-started/quick-start/"),
          },
        ],
      }),
    },
  ],
};

export default config;
