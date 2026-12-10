
import { Button } from './Button';

export function Pagination({ page, hasNext, onChange, label }: {
  page: number; hasNext: boolean; onChange: (page: number) => void; label?: string;
}) {
  return <nav className="pagination" aria-label="分页">
    <Button variant="secondary" disabled={page === 0} onClick={() => onChange(page - 1)}>上一页</Button>
    <span>{label ?? `第 ${page + 1} 页`}</span>
    <Button variant="secondary" disabled={!hasNext} onClick={() => onChange(page + 1)}>下一页</Button>
  </nav>;
}
