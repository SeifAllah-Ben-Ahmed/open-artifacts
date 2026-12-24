/** One of the system's own pages: an HTML file, or a component written as a page. */

import { uiFormat, uiText } from '../i18n/locale.ts';
import { BookOpen } from 'lucide-react';
import { useCallback, useMemo } from 'react';
import { Button, Popover } from '@openartifactsai/ui';
import { pageAssetsStamp, type OwnPage } from '../lib/own-pages.ts';
import type { PageLinkMessage } from '../lib/own-page-links.ts';
import { CommentBadge } from '../components/Comments.tsx';
import { EditableMarkdown } from '../components/Markdown.tsx';
import { PreviewFrame } from '../components/PreviewFrame.tsx';
import { editText } from '../services/edit.ts';
import { followPageLink } from '../services/own-pages.ts';
import { usePrinting } from '../services/print.ts';
import { useFiles } from '../state/files.ts';
import { useModel } from '../state/model.ts';
import { anchorId, type Focus } from '../state/view.ts';
import { PageHeader, useFocusProps } from './common.tsx';

/** A component page's README, in a popover: the page takes the place of its card under Components. */
function Guidelines({ component }: { component: string }) {
  const path = `components/${component}/README.md`;
  const readme = useFiles((s) => s.texts[path]);
  const readOnly = useFiles((s) => s.readOnly);
  return (
    <Popover
      align="end"
      className="max-h-[60vh] w-[28rem] max-w-[calc(100vw-1rem)] overflow-y-auto"
      trigger={
        <Button size="sm" variant="ghost" icon={<BookOpen className="size-3.5" />}>
          README
        </Button>
      }
    >
      <EditableMarkdown
        source={readme ?? ''}
        from={path}
        readOnly={readOnly}
        placeholder={uiText('No README. Double-click to write when and how to use it.')}
        onCommit={(text) => editText(path, text, path)}
      />
    </Popover>
  );
}

export function OwnPageView({ page }: { page: OwnPage }) {
  const { ownPages } = useModel();
  const listing = useFiles((s) => s.listing);
  const printing = usePrinting();
  const stamp = useMemo(() => pageAssetsStamp(listing), [listing]);
  const paths = ownPages.map((entry) => entry.path).join('\n');
  const onLink = useCallback((link: PageLinkMessage) => followPageLink(link, paths.split('\n')), [paths]);
  const name = page.component?.name;
  const focus: Focus = name ? { kind: 'component', name } : { kind: 'file', name: page.path };
  const focusProps = useFocusProps(focus);
  const height = Math.min(4000, Math.max(40, page.height));

  return (
    <div>
      <PageHeader
        title={page.title}
        description={page.subtitle}
        actions={
          <>
            <CommentBadge focus={focus} />
            {name ? <Guidelines component={name} /> : null}
          </>
        }
      />
      <div
        // A component's own anchor, so whatever points at the component lands on its page.
        id={name ? anchorId('component', name) : undefined}
        {...focusProps}
        data-own-page={page.path}
        className="scroll-mt-5 overflow-hidden rounded-lg border border-line data-[focused]:border-accent"
        style={name ? undefined : { background: '#fff', colorScheme: 'light', maxWidth: page.width }}
      >
        {typeof page.html === 'string' ? (
          <PreviewFrame
            key={stamp}
            component={name ?? page.title}
            height={height}
            {...(page.width ? { designWidth: page.width } : {})}
            page={{ path: page.path, html: page.html, bare: !name, onLink }}
          />
        ) : (
          <div aria-busy={(printing && page.html === undefined) || undefined} className="flex items-center justify-center text-[13px] text-fg-muted" style={{ height }}>
            {page.html === null ? uiFormat`Couldn\u2019t load ${page.path.split('/').at(-1)!}` : null}
          </div>
        )}
      </div>
    </div>
  );
}
