import { ADMIN_PAGE_SIZE } from '../../services/admin';
import { Icon } from '../ui/Icon';

/** Previous / Next under an admin list. Hidden when everything fits on one page. */
export function Pager({ page, total, onPage }: { page: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE));
  if (total <= ADMIN_PAGE_SIZE) return null;
  return (
    <div className="flex items-center justify-between gap-sm border-t border-outline-variant px-md py-sm">
      <button type="button" onClick={() => onPage(Math.max(0, page - 1))} disabled={page === 0} className="pill-outline">
        <Icon name="chevron_left" className="text-[16px]" />
        Previous
      </button>
      <span className="font-body text-body-sm text-on-surface-variant">Page {page + 1} of {pages}</span>
      <button type="button" onClick={() => onPage(Math.min(pages - 1, page + 1))} disabled={page >= pages - 1} className="pill-outline">
        Next
        <Icon name="chevron_right" className="text-[16px]" />
      </button>
    </div>
  );
}
