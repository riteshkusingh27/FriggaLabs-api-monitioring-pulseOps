import { useQuery } from '@tanstack/react-query';
import { Plus, Radio, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { readQuery, useMonitorActions } from '../api.js';
import { DeleteMonitor, MonitorActions, MonitorEditor } from '../components/monitor-actions.jsx';
import { Button, Empty, ErrorNotice, formatDate, latency, PageHeader, Pagination, Panel, QueryContent, Status } from '../components/ui.jsx';

export function Monitors() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [enabled, setEnabled] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [notice, setNotice] = useState('');
  const deferredSearch = useDeferredValue(search);
  const active = useQuery(readQuery(['monitors', 'list'], '/monitors', {
    page, limit: 10, enabled, search: deferredSearch, includeStatus: true,
  }));
  const mutation = useMonitorActions();
  const creating = params.get('new') === '1';

  function create() {
    mutation.reset();
    setParams({ new: '1' });
  }
  function closeEditor() {
    setEditing(null);
    if (creating) setParams({}, { replace: true });
  }
  async function change(action) {
    setNotice('');
    try {
      await mutation.mutateAsync(action);
      setNotice(action.type === 'check' ? 'Health check recorded.' : action.enabled ? 'Monitor resumed.' : 'Monitor paused.');
    } catch {
      // Failed actions are displayed beneath the filter controls.
    }
  }

  return (
    <>
      <PageHeader title="Monitors" description="Manage endpoints and run health checks on demand.">
        <Button variant="primary" onClick={create}><Plus size={17} /> Add monitor</Button>
      </PageHeader>
      <Panel className="monitors-panel">
        <div className="filter-bar">
          <label className="search-control"><Search size={17} /><input aria-label="Search monitors" placeholder="Search monitors…" value={search}
            onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
          <select className="control" aria-label="Filter monitors by status" value={enabled}
            onChange={(event) => { setEnabled(event.target.value); setPage(1); }}>
            <option value="">All monitors</option><option value="true">Enabled</option><option value="false">Paused</option>
          </select>
        </div>
        {notice && <p className="notice" role="status">{notice}</p>}
        {mutation.error && !creating && !editing && !deleting && <ErrorNotice error={mutation.error} />}
        <QueryContent query={active} rows={5}>{({ data, meta }) => (
          <>
            {data.length ? <div className="table-scroll">
              <table>
                <thead><tr><th>Monitor</th><th>Status</th><th>Interval</th><th>Last check</th><th>Response time</th><th>Actions</th></tr></thead>
                <tbody>{data.map((monitor) => <tr key={monitor._id}>
                  <td><Link className="monitor-name" to={'/monitors/' + monitor._id}><span className="monitor-icon"><Radio size={17} /></span>
                    <span><strong>{monitor.name}</strong><small>{monitor.url}</small></span></Link></td>
                  <td><Status value={monitor.enabled ? monitor.status : 'PAUSED'} /></td>
                  <td>{monitor.intervalSeconds}s</td><td>{formatDate(monitor.lastCheckedAt)}</td><td>{latency(monitor.lastResponseTimeMs)}</td>
                  <td><MonitorActions monitor={monitor} busy={mutation.isPending} change={change}
                    edit={() => { mutation.reset(); setEditing(monitor); }}
                    remove={() => { mutation.reset(); setDeleting(monitor); }} /></td>
                </tr>)}</tbody>
              </table>
            </div> : <Empty icon={Radio} title={search || enabled ? 'No matching monitors' : 'No monitors yet'}
              description={search || enabled ? 'Try a different search or filter.' : 'Register an approved endpoint to start collecting checks.'}>
              {!search && !enabled && <Button variant="primary" onClick={create}><Plus size={16} /> Add monitor</Button>}
            </Empty>}
            <Pagination meta={meta} onChange={setPage} />
          </>
        )}</QueryContent>
      </Panel>
      {(creating || editing) && <MonitorEditor monitor={editing} mutation={mutation} close={closeEditor} />}
      {deleting && <DeleteMonitor monitor={deleting} mutation={mutation} close={() => setDeleting(null)}
        onDeleted={() => { setDeleting(null); setPage(1); setNotice('Monitor deleted.'); }} />}
    </>
  );
}
