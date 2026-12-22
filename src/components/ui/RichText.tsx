import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

const TOKEN = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;

/** Renders trusted text from src/content with [label](href) links and **bold**. Site paths use the router. */
export function RichText({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(text.slice(last, index));
    const [, label, href, bold] = match;
    if (bold) {
      parts.push(<strong key={index} className="font-semibold text-on-surface">{bold}</strong>);
    } else if (href.startsWith('/')) {
      parts.push(<Link key={index} to={href} className="link-accent font-body">{label}</Link>);
    } else {
      const external = href.startsWith('http');
      parts.push(
        <a key={index} href={href} className="link-accent break-words font-body" {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
          {label}
        </a>,
      );
    }
    last = index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts.map((part, i) => <Fragment key={i}>{part}</Fragment>)}</>;
}
