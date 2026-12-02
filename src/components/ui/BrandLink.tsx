import { Link } from 'react-router-dom';
import { LogoMark } from './LogoMark';

export function BrandLink({ small = false }: { small?: boolean }) {
  return (
    <Link to="/" className="brand-link gap-2.5 text-on-surface" aria-label="Realfeed home">
      <LogoMark className={small ? 'h-5 w-auto' : 'h-7 w-auto'} />
      <span className={`font-title font-bold tracking-tight max-[399px]:sr-only ${small ? 'text-title-md' : 'text-title-lg'}`}>Realfeed</span>
    </Link>
  );
}
