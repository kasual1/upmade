import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import { ArrowIcon } from '@site/src/components/Brand/Icon';
import styles from './styles.module.css';

interface MockedLlmNoticeProps {
  /** Replaces the default text under the "Mocked Demo:" title, e.g. to name what the demo's script reads and answers. */
  children?: ReactNode;
  /**
   * Where to read about connecting a real model, shown as a "Connect a real model" link at the bottom right. On the
   * Chat page itself `'#connecting-your-server'`; on other docs pages the Chat page's section, e.g.
   * `'../ai-chat/#connecting-your-server'`. Without it, there is no link.
   */
  serverHref?: string;
}

/**
 * A quiet note that a live demo doesn't call a real LLM: its requests are answered by a script in the browser. Put
 * it right before the `<LiveDemo />` it is about.
 *
 * ```mdx
 * import MockedLlmNotice from '@site/src/components/MockedLlmNotice';
 *
 * <MockedLlmNotice serverHref="#connecting-your-server" />
 *
 * <LiveDemo … />
 * ```
 */
export default function MockedLlmNotice({ children, serverHref }: MockedLlmNoticeProps) {
  return (
    <aside className={styles.notice} aria-label="About this demo">
      <span>
        <strong className={styles.title}>Mocked Demo:</strong>
        {children ?? (
          <>
            Requests to the LLM are mocked by a script in the browser, so the demo delivers consistent results and
            runs without an API key or server. The script plays the same answer whatever you type, so try the
            suggested prompt.
          </>
        )}
      </span>
      {serverHref && (
        <Link to={serverHref} className={styles.serverLink}>
          Connect a real model
        </Link>
      )}
    </aside>
  );
}
