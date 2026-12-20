import React, { type ReactNode } from 'react';
import clsx from 'clsx';
import Translate from '@docusaurus/Translate';
import Link from '@docusaurus/Link';
import type { Props } from '@theme/BlogPostItem/Footer/ReadMoreLink';
import styles from './styles.module.css';

/**
 * The "Read more" link under a post's excerpt in the blog list (swizzled from theme-classic). It shows "Read more"
 * as the theme does; the post's title follows in the link text, hidden on screen, where the excerpt sits under that
 * title (WCAG technique C7). The theme put the title only in an aria-label, but "Read more" alone describes nothing:
 * Lighthouse's SEO audit "Links do not have descriptive text" fails on it, and it reads the text, not the label.
 * Without the label, the text is also the link's accessible name: "Read more about <title>".
 *
 * "blog-read-more" is what src/css/blog.css styles the link by (a button with an arrow).
 */
export default function BlogPostItemFooterReadMoreLink(props: Props): ReactNode {
  const { blogPostTitle, className, ...linkProps } = props;
  return (
    <Link {...linkProps} className={clsx('blog-read-more', className)}>
      <b>
        <Translate
          id="theme.blog.post.readMore"
          description="The label used in blog post item excerpts to link to full blog posts">
          Read more
        </Translate>
      </b>
      <span className={styles.srOnly}> about {blogPostTitle}</span>
    </Link>
  );
}
