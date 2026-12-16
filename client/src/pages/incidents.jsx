import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { readQuery } from '../api.js';
import { IncidentTable } from '../components/incident-table.jsx';
import { Button, PageHeader, Pagination, Panel, QueryContent } from '../components/ui.jsx';

const statusFilters = [['', 'All incidents'], ['OPEN', 'Active'], ['RESOLVED', 'Resolved']];

export function Incidents() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const monitorId = params.get('monitorId') ?? '';
  const page = params.get('page') ?? '1';
  const query = useQuery(readQuery(['incidents'], '/incidents', { page, limit: 12, status, monitorId }));

  function update(key, value) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  return (
    <>
      <PageHeader title="Incidents" description="Review outages, recovery times, and affected services." />
      <Panel>
        <div className="filter-bar">
          <div className="segmented" aria-label="Incident status">
            {statusFilters.map(([value, label]) => (
              <button type="button" key={label} aria-pressed={status === value} onClick={() => update('status', value)}>{label}</button>
            ))}
          </div>
          {monitorId && <Button onClick={() => update('monitorId', '')}>Clear monitor filter</Button>}
        </div>
        <QueryContent query={query} rows={5}>{({ data, meta }) => <>
          <IncidentTable incidents={data} /><Pagination meta={meta} onChange={(next) => update('page', String(next))} />
        </>}</QueryContent>
      </Panel>
    </>
  );
}
