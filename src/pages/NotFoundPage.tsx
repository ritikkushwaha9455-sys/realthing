import { Link } from 'react-router-dom';
import { StatusCard } from '../components/ui/StatusCard';
import { usePageMeta } from '../hooks/usePageMeta';

export function NotFoundPage() {
  usePageMeta('Page not found · realfeed.');
  return (
    <StatusCard
      icon="explore_off"
      title="This page isn’t here."
      text="The link may be wrong or the page may have moved."
      action={
        <Link to="/" className="btn-primary py-2.5">
          Go to the feed
        </Link>
      }
    />
  );
}
