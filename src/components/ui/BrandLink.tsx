import { Link } from 'react-router-dom';
import { LogoMark } from './LogoMark';

/** `compactText`: wordmark only from 640px (the header needs the room for the Install App button). */
export function BrandLink({ small = false, compactText = false }: { small?: boolean; compactText?: boolean }) {
  return (
    <Link to="/" className="brand-link gap-2.5 text-on-surface" aria-label="Realfeed home">
      <LogoMark className={small ? 'h-5 w-auto' : 'h-7 w-auto'} />
      <span className={`font-title font-bold tracking-tight ${compactText ? 'max-sm:sr-only' : 'max-[399px]:sr-only'} ${small ? 'text-title-md' : 'text-title-lg'}`}>Realfeed</span>
    </Link>
  );
}
