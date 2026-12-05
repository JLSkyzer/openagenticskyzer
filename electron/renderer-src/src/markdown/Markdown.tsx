import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import 'highlight.js/styles/atom-one-dark.css';
import './markdown.css';
import { externalHref } from './links';

// A reply's links (untrusted, see links.ts): an https address opens in the system browser through main.cjs's
// window-open handler, its full address in the tooltip; any other one stays plain text.
const components: Components = {
  a: ({ href, children }) => {
    const target = externalHref(href);
    if (target === null) return <span data-testid="oa-md-inert-link">{children}</span>;
    return (
      <a href={target} target="_blank" rel="noopener noreferrer" title={target}>
        {children}
      </a>
    );
  },
};

export function Markdown({ children }: { children: string }) {
  return (
    <div className="oa-markdown">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={components}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
