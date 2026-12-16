import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleX, FlaskConical, Timer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { requestJson } from '../api.js';
import { Button, ErrorNotice, PageHeader, Panel, QueryContent } from '../components/ui.jsx';

const modes = [
  { value: 'healthy', title: 'Healthy', description: 'Responds immediately with HTTP 200.', icon: CircleCheck, tone: 'green' },
  { value: 'unavailable', title: 'HTTP 503', description: 'Responds immediately with Service Unavailable.', icon: CircleX, tone: 'red' },
  { value: 'slow', title: 'Timeout', description: 'Waits 8 seconds before responding. Set the monitor timeout below 8 seconds.', icon: Timer, tone: 'amber' },
];
const demoRequest = (options) => requestJson('/mode', { base: '/demo-control', ...options });

export function Demo() {
  const client = useQueryClient();
  const state = useQuery({ queryKey: ['demo'], queryFn: ({ signal }) => demoRequest({ signal }) });
  const switchMode = useMutation({
    mutationFn: (mode) => demoRequest({ method: 'POST', body: { mode } }),
    onSuccess: (data) => client.setQueryData(['demo'], data),
  });
  return (
    <>
      <PageHeader title="Demo Playground" description="Change the response for all local demo endpoints and observe what the worker records." />
      <Panel title="Local demo service" description="Development environment">
        <div className="demo-connection"><FlaskConical size={18} /><code>http://127.0.0.1:4000/health</code>
          <Link className="text-link" to="/monitors?new=1">Register monitor</Link>
        </div>
        {switchMode.error && <ErrorNotice error={switchMode.error} />}
        <QueryContent query={state}>{({ mode }) => (
          <div className="demo-modes">
            {modes.map(({ value, title, description, icon: Icon, tone }) => (
              <article className={'demo-mode' + (mode === value ? ' demo-mode-active' : '')} key={value}>
                <div className={'stat-icon tone-' + tone}><Icon size={20} /></div>
                <h3>{title}</h3><p>{description}</p>
                <Button disabled={switchMode.isPending || mode === value} onClick={() => switchMode.mutate(value)}>
                  {mode === value ? 'Current mode' : 'Activate'}
                </Button>
              </article>
            ))}
          </div>
        )}</QueryContent>
        <p className="demo-note">Run <code>npm.cmd run dev:demo</code> and approve the endpoint in <code>MONITOR_ALLOWED_URLS</code>. The monitoring worker records the next scheduled or manual probe.</p>
      </Panel>
    </>
  );
}
