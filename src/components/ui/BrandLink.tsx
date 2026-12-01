import { Link } from 'react-router-dom';

export function BrandLink({ small = false }: { small?: boolean }) {
  return (
    <Link to="/" className="brand-link" aria-label="realfeed. home">
      <span className={`brand-mark ${small ? 'h-7 w-7 text-label-lg' : ''}`} aria-hidden="true">
        r
      </span>
      <span className={`font-title tracking-tight text-on-surface ${small ? 'text-title-md' : 'text-title-lg'}`}>
        realfeed.
      </span>
    </Link>
  );
}
