import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, CircleAlert, CircleCheck, CircleX, Plus, Radio } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { readQuery } from '../api.js';
import { HistoryChart } from '../components/charts.jsx';
import { IncidentTable } from '../components/incident-table.jsx';
import { duration, ErrorNotice, latency, PageHeader, Panel, percentage, QueryContent, RangeSelect } from '../components/ui.jsx';

const monitorCards = [
  { field: 'total', title: 'Total monitors', icon: Radio, color: 'indigo' },
  { field: 'up', title: 'Operational', icon: CircleCheck, color: 'green' },
  { field: 'degraded', title: 'Degraded', icon: CircleAlert, color: 'amber' },
  { field: 'down', title: 'Down', icon: CircleX, color: 'red' },
];

export function Overview() {
  const [range, setRange] = useState('24h');
  const [metric, setMetric] = useState('latency');
  const dashboard = useQuery(readQuery(['dashboard'], '/dashboard', { range }));
  const active = useQuery(readQuery(['incidents'], '/incidents', { status: 'OPEN', limit: 5 }));
  const data = dashboard.data?.data;
  return (
    <>
      <PageHeader title="Overview" description="Service health and reliability across your monitors.">
        <RangeSelect value={range} onChange={setRange} />
        <Link className="button button-primary" to="/monitors?new=1"><Plus size={17} /> Add monitor</Link>
      </PageHeader>
      {dashboard.isError && <ErrorNotice error={dashboard.error} retry={() => dashboard.refetch()} />}
      <div className="stat-grid">
        {monitorCards.map(({ field, title, icon: Icon, color }) => (
          <div className="stat-card" key={field}>
            <div className={'stat-icon tone-' + color}><Icon size={19} /></div>
            <div>
              <span>{title}</span>
              <strong className={dashboard.isPending ? 'skeleton stat-placeholder' : ''}>{data?.monitors[field] ?? '—'}</strong>
            </div>
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <Panel title="Performance" description="Recorded checks in the selected range" actions={
          <div className="segmented" aria-label="Performance metric">
            <button type="button" aria-pressed={metric === 'latency'} onClick={() => setMetric('latency')}>Response time</button>
            <button type="button" aria-pressed={metric === 'uptime'} onClick={() => setMetric('uptime')}>Uptime</button>
          </div>
        }>
          <QueryContent query={dashboard}>
            {({ data: analytics }) => <HistoryChart series={analytics.series} range={range} metric={metric} />}
          </QueryContent>
        </Panel>
        <Panel title="Reliability" description="Selected time range" className="reliability-panel">
          <div className="reliability-main">
            <span className="muted"><Activity size={15} /> Check-based uptime</span>
            <strong>{percentage(data?.reliability.uptimePercent)}</strong>
            <small>{data ? data.reliability.successfulChecks + ' of ' + data.reliability.checks + ' checks passed' : 'Awaiting measurements'}</small>
          </div>
          <dl className="reliability-values">
            <div><dt>Average latency</dt><dd>{latency(data?.reliability.averageLatencyMs)}</dd></div>
            <div><dt>P95 latency</dt><dd>{latency(data?.reliability.p95LatencyMs)}</dd></div>
            <div><dt>Mean time to resolve</dt><dd>{duration(data?.incidents.meanTimeToResolveMs)}</dd></div>
          </dl>
        </Panel>
      </div>
      <Panel title="Active incidents" description={data ? data.incidents.active + ' open across all monitors' : 'Unresolved service outages'}
        actions={<Link className="text-link" to="/incidents?status=OPEN">View incidents <ArrowRight size={15} /></Link>}>
        <QueryContent query={active}>{({ data: rows }) => <IncidentTable incidents={rows} compact />}</QueryContent>
      </Panel>
    </>
  );
}
