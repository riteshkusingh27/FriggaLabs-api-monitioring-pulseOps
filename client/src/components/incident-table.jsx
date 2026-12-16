import { ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { duration, Empty, formatDate, Status } from './ui.jsx';

const reasons = { timeout: 'Request timeout', dns: 'DNS failure', network: 'Connection failure' };
export function failureReason({ errorType, statusCode }) {
  if (errorType === 'http_status') return statusCode ? 'HTTP ' + statusCode : 'HTTP error';
  return reasons[errorType] ?? '—';
}

export function IncidentTable({ incidents, showMonitor = true, compact = false }) {
  if (!incidents.length) return <Empty icon={ShieldCheck} title="No incidents found" description="Matching outages will appear here." />;
  return (
    <div className="table-scroll">
      <table>
        <thead><tr>
          {showMonitor && <th>Service</th>}<th>Status</th><th>Failure reason</th><th>Detected</th>
          {!compact && <><th>Recovered</th><th>Duration</th></>}
        </tr></thead>
        <tbody>
          {incidents.map((incident) => <tr key={incident._id}>
            {showMonitor && <td>{incident.monitorName
              ? <Link className="cell-title" to={'/monitors/' + incident.monitorId}>{incident.monitorName}</Link>
              : <span className="cell-title">Deleted monitor</span>}</td>}
            <td><Status value={incident.status} /></td>
            <td>{failureReason(incident)}</td>
            <td>{formatDate(incident.openedAt)}</td>
            {!compact && <><td>{formatDate(incident.recoveredAt)}</td><td>{duration(incident.durationMs)}</td></>}
          </tr>)}
        </tbody>
      </table>
    </div>
  );
}
