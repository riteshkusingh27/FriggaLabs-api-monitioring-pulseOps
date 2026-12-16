import { Activity, AlertCircle, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

const fullDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

export const formatDate = (value) => value ? fullDate.format(new Date(value)) : '—';
export const percentage = (value) => value == null ? '—' : number.format(value) + '%';
export const latency = (value) => value == null ? '—' : number.format(value) + ' ms';
export function duration(value) {
  if (value == null) return '—';
  if (value < 1000) return latency(value);
  if (value < 60_000) return number.format(value / 1000) + ' s';
  if (value < 3600_000) return number.format(value / 60_000) + ' min';
  return number.format(value / 3600_000) + ' hr';
}

const statusLabels = {
  UP: ['Operational', 'green'], DEGRADED: ['Degraded', 'amber'], DOWN: ['Down', 'red'],
  PENDING: ['Pending', 'grey'], PAUSED: ['Paused', 'grey'], OPEN: ['Active', 'red'],
  RESOLVED: ['Resolved', 'green'], PASSED: ['Passed', 'green'], FAILED: ['Failed', 'red'],
};

export function Status({ value }) {
  const [label, color] = statusLabels[value] ?? statusLabels.PENDING;
  return <span className={'status status-' + color}><i aria-hidden="true" />{label}</span>;
}

export function Button({ children, variant = 'secondary', className = '', ...props }) {
  return <button type="button" className={'button button-' + variant + ' ' + className} {...props}>{children}</button>;
}

export function PageHeader({ title, description, children }) {
  return (
    <header className="page-heading">
      <div><h1>{title}</h1>{description && <p>{description}</p>}</div>
      {children && <div className="heading-actions">{children}</div>}
    </header>
  );
}

export function Panel({ title, description, actions, children, className = '' }) {
  return (
    <section className={'panel ' + className}>
      {title && <header className="panel-heading">
        <div><h2>{title}</h2>{description && <p>{description}</p>}</div>
        {actions}
      </header>}
      {children}
    </section>
  );
}

export function Empty({ title, description, icon: Icon = Activity, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon size={20} /></div>
      <strong>{title}</strong>
      {description && <p>{description}</p>}
      {children}
    </div>
  );
}

export function ErrorNotice({ error, retry }) {
  return (
    <div className="error-notice" role="alert">
      <AlertCircle size={17} />
      <span>{error?.message || 'Unable to load this data.'}</span>
      {retry && <Button onClick={retry}>Retry</Button>}
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return <div className="skeleton-stack" role="status" aria-label="Loading">
    {Array.from({ length: rows }, (_, index) => <div className="skeleton" key={index} />)}
  </div>;
}

export function QueryContent({ query, children, rows }) {
  if (query.isPending) return <Skeleton rows={rows} />;
  if (!query.data) return <ErrorNotice error={query.error} retry={() => query.refetch()} />;
  return <>
    {query.isError && <ErrorNotice error={query.error} retry={() => query.refetch()} />}
    {children(query.data)}
  </>;
}

export function RangeSelect({ value, onChange }) {
  return (
    <select className="control" aria-label="Time range" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option>
    </select>
  );
}

export function Pagination({ meta, onChange }) {
  if (meta.totalPages < 2 && meta.page === 1) return null;
  return (
    <div className="pagination">
      <span>Page {meta.page} of {Math.max(1, meta.totalPages)}</span>
      <Button aria-label="Previous page" disabled={meta.page <= 1} onClick={() => onChange(meta.page - 1)}><ChevronLeft size={16} /></Button>
      <Button aria-label="Next page" disabled={meta.page >= meta.totalPages} onClick={() => onChange(meta.page + 1)}><ChevronRight size={16} /></Button>
    </div>
  );
}

export function Dialog({ title, children, close, busy }) {
  const dialog = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog className="dialog" ref={dialog} aria-labelledby={titleId} onCancel={(event) => {
      event.preventDefault();
      if (!busy) close();
    }}>
      <div className="dialog-header">
        <h2 id={titleId}>{title}</h2>
        <Button className="icon-button" aria-label="Close dialog" disabled={busy} onClick={close}><X size={17} /></Button>
      </div>
      {children}
    </dialog>
  );
}
