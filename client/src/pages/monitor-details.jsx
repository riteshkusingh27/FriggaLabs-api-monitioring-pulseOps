import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Clock3, Gauge, HeartPulse } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { readQuery, useMonitorActions } from '../api.js';
import { Availability, HistoryChart } from '../components/charts.jsx';
import { failureReason, IncidentTable } from '../components/incident-table.jsx';
import { DeleteMonitor, MonitorActions, MonitorEditor } from '../components/monitor-actions.jsx';
import { Empty, ErrorNotice, formatDate, latency, PageHeader, Panel, percentage, QueryContent, RangeSelect, Status } from '../components/ui.jsx';

function RecentChecks({ checks }) {
  if (!checks.length) return <Empty title="No checks yet" description="Start or resume monitoring to collect results." />;
  return (
    <div className="table-scroll"><table>
      <thead><tr><th>Checked at</th><th>Result</th><th>HTTP status</th><th>Latency</th><th>Failure reason</th></tr></thead>
      <tbody>{checks.map((check) => <tr key={check._id}>
        <td>{formatDate(check.checkedAt)}</td><td><Status value={check.success ? 'PASSED' : 'FAILED'} /></td>
        <td>{check.statusCode ?? '—'}</td><td>{latency(check.responseTimeMs)}</td><td>{failureReason(check)}</td>
      </tr>)}</tbody>
    </table></div>
  );
}

export function MonitorDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [range, setRange] = useState('24h');
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState('');
  const path = '/monitors/' + id;
  const monitorQuery = useQuery(readQuery(['monitors', id], path));
  const metrics = useQuery(readQuery(['monitors', id, 'metrics'], path + '/metrics', { range }));
  const checks = useQuery(readQuery(['monitors', id, 'checks'], path + '/checks', { limit: 8 }));
  const incidents = useQuery(readQuery(['monitors', id, 'incidents'], path + '/incidents', { limit: 5 }));
  const mutation = useMonitorActions();

  async function change(action) {
    setNotice('');
    try {
      await mutation.mutateAsync(action);
      setNotice(action.type === 'check' ? 'Health check recorded.' : action.enabled ? 'Monitor resumed.' : 'Monitor paused.');
    } catch {
      // The mutation error is visible above the monitor panels.
    }
  }

  const monitor = monitorQuery.data?.data;
  const data = metrics.data?.data;
  const stats = [
    { title: 'Check-based uptime', value: percentage(data?.reliability.uptimePercent), icon: HeartPulse, tone: 'green' },
    { title: 'Average latency', value: latency(data?.reliability.averageLatencyMs), icon: Clock3, tone: 'indigo' },
    { title: 'P95 latency', value: latency(data?.reliability.p95LatencyMs), icon: Gauge, tone: 'amber' },
  ];
  return (
    <>
      <Link className="text-link back-link" to="/monitors"><ArrowLeft size={16} /> Monitors</Link>
      <PageHeader title={monitor?.name || 'Monitor details'} description={monitor?.description}>
        <RangeSelect value={range} onChange={setRange} />
        {monitor && <MonitorActions monitor={monitor} busy={mutation.isPending} change={change}
          edit={() => { mutation.reset(); setDialog('edit'); }}
          remove={() => { mutation.reset(); setDialog('delete'); }} />}
      </PageHeader>
      {notice && <p className="notice" role="status">{notice}</p>}
      {mutation.error && !dialog && <ErrorNotice error={mutation.error} />}
      <Panel title="Service configuration" actions={monitor && <Status value={monitor.enabled ? data?.status : 'PAUSED'} />}>
        <QueryContent query={monitorQuery}>{({ data: configuration }) => <dl className="config-grid">
          <div><dt>Endpoint</dt><dd className="break-text">{configuration.url}</dd></div>
          <div><dt>Check interval</dt><dd>{configuration.intervalSeconds} s</dd></div>
          <div><dt>Timeout</dt><dd>{latency(configuration.timeoutMs)}</dd></div>
          <div><dt>Failure threshold</dt><dd>{configuration.failureThreshold}</dd></div>
          <div><dt>Last check</dt><dd>{formatDate(data?.lastCheckedAt)}</dd></div>
        </dl>}</QueryContent>
      </Panel>
      <div className="stat-grid detail-stats">
        {stats.map(({ title, value, icon: Icon, tone }) => (
          <div className="stat-card" key={title}><div className={'stat-icon tone-' + tone}><Icon size={19} /></div>
            <div><span>{title}</span><strong className={metrics.isPending ? 'skeleton stat-placeholder' : ''}>{value}</strong></div>
          </div>
        ))}
      </div>
      <Panel title="Availability history" description="Most recent checks in the selected range" actions={
        <span className="availability-key"><i className="availability-up" /> Passed <i className="availability-down" /> Failed</span>
      }>
        <QueryContent query={metrics}>{({ data: analytics }) => <Availability checks={analytics.availability} />}</QueryContent>
      </Panel>
      <Panel title="Response time" description="Average successful response latency">
        <QueryContent query={metrics}>{({ data: analytics }) => <HistoryChart series={analytics.series} range={range} />}</QueryContent>
      </Panel>
      <Panel title="Recent health checks">
        <QueryContent query={checks}>{({ data: history }) => <RecentChecks checks={history} />}</QueryContent>
      </Panel>
      <Panel title="Associated incidents" actions={<Link className="text-link" to={'/incidents?monitorId=' + id}>View all <ArrowRight size={15} /></Link>}>
        <QueryContent query={incidents}>{({ data: history }) => <IncidentTable incidents={history} showMonitor={false} />}</QueryContent>
      </Panel>
      {monitor && dialog === 'edit' && <MonitorEditor monitor={monitor} mutation={mutation} close={() => setDialog(null)} />}
      {monitor && dialog === 'delete' && <DeleteMonitor monitor={monitor} mutation={mutation}
        close={() => setDialog(null)} onDeleted={() => navigate('/monitors')} />}
    </>
  );
}
