import Link from '@docusaurus/Link';
import { useLocation } from '@docusaurus/router';
import styles from './styles.module.css';

/** The framework of the docs page, from its route (`/docs/{framework}/...`). Angular when the path names none. */
function getFramework(pathname: string): 'angular' | 'react' | 'vue' {
  const match = pathname.match(/\/docs\/(angular|react|vue)(\/|$)/);
  return (match?.[1] as 'angular' | 'react' | 'vue' | undefined) ?? 'angular';
}

/**
 * A quiet note that a live demo doesn't call a real LLM: its requests are answered by a script in the browser. Every
 * mocked demo shows the same note, with a "Connect a real model" link to the Chat page of the page's framework. Put
 * it right before the `<LiveDemo />` it is about.
 *
 * ```mdx
 * import MockedLlmNotice from '@site/src/components/MockedLlmNotice';
 *
 * <MockedLlmNotice />
 *
 * <LiveDemo … />
 * ```
 */
export default function MockedLlmNotice() {
  const { pathname } = useLocation();
  const serverHref = `/docs/${getFramework(pathname)}/advanced/ai-chat/#connecting-your-server`;
  return (
    <aside className={styles.notice} aria-label="About this demo">
      <span>
        <strong className={styles.title}>Mocked Demo:</strong>
        Requests to the LLM are mocked by a script in the browser, so the demo delivers consistent results and runs
        without an API key or server. The script plays the same answer whatever you type, so try the suggested prompt.
      </span>
      <Link to={serverHref} className={styles.serverLink}>
        Connect a real model
      </Link>
    </aside>
  );
}
