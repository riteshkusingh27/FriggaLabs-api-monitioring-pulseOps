import { Activity, Pause, Pencil, Play, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, ErrorNotice } from './ui.jsx';

export function MonitorActions({ monitor, busy, change, edit, remove }) {
  return (
    <div className="row-actions">
      <Button className="icon-button" title="Run check" aria-label={'Run check for ' + monitor.name}
        disabled={busy || !monitor.enabled} onClick={() => change({ type: 'check', id: monitor._id })}>
        <Activity size={16} />
      </Button>
      <Button className="icon-button" title={monitor.enabled ? 'Pause' : 'Resume'}
        aria-label={(monitor.enabled ? 'Pause ' : 'Resume ') + monitor.name} disabled={busy}
        onClick={() => change({ type: 'toggle', id: monitor._id, enabled: !monitor.enabled })}>
        {monitor.enabled ? <Pause size={16} /> : <Play size={16} />}
      </Button>
      <Button className="icon-button" title="Edit" aria-label={'Edit ' + monitor.name} disabled={busy} onClick={edit}><Pencil size={15} /></Button>
      <Button className="icon-button remove-icon" title="Delete" aria-label={'Delete ' + monitor.name} disabled={busy} onClick={remove}><Trash2 size={15} /></Button>
    </div>
  );
}

export function MonitorEditor({ monitor, mutation, close }) {
  const [invalid, setInvalid] = useState(null);
  async function submit(event) {
    event.preventDefault();
    setInvalid(null);
    const fields = new FormData(event.currentTarget);
    const name = fields.get('name').trim();
    const endpoint = fields.get('url').trim();
    try {
      const url = new URL(endpoint);
      if (!name || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || endpoint.includes('#')) {
        throw new Error();
      }
    } catch {
      setInvalid(new Error('Enter a name and an HTTP or HTTPS endpoint without credentials or a fragment.'));
      return;
    }

    const body = {
      name,
      url: endpoint,
      description: fields.get('description').trim(),
      intervalSeconds: Number(fields.get('intervalSeconds')),
      timeoutMs: Number(fields.get('timeoutMs')),
      failureThreshold: Number(fields.get('failureThreshold')),
    };
    try {
      await mutation.mutateAsync({ type: monitor ? 'update' : 'create', id: monitor?._id, body });
      close();
    } catch {
      // The mutation error stays visible while the form is open.
    }
  }
  return (
    <Dialog title={monitor ? 'Edit monitor' : 'Register monitor'} close={close} busy={mutation.isPending}>
      <form className="monitor-form" onSubmit={submit}>
        {(invalid || mutation.error) && <ErrorNotice error={invalid || mutation.error} />}
        <label>Name<input name="name" required maxLength={120} defaultValue={monitor?.name} placeholder="Status service" /></label>
        <label>Endpoint URL<input name="url" type="url" required maxLength={2048} defaultValue={monitor?.url}
          placeholder="https://status.example.com/health" /><small>Use a URL configured in the backend allowlist.</small></label>
        <label>Description <span className="muted">(optional)</span><textarea name="description" rows={2} maxLength={1000} defaultValue={monitor?.description} /></label>
        <div className="form-grid">
          <label>Interval (s)<input name="intervalSeconds" type="number" min="1" max="2147483" step="1" required defaultValue={monitor?.intervalSeconds ?? 60} /></label>
          <label>Timeout (ms)<input name="timeoutMs" type="number" min="1" max="2147483647" step="1" required defaultValue={monitor?.timeoutMs ?? 5000} /></label>
          <label>Failure threshold<input name="failureThreshold" type="number" min="1" max="9007199254740991" step="1" required defaultValue={monitor?.failureThreshold ?? 3} /></label>
        </div>
        <div className="dialog-actions">
          <Button disabled={mutation.isPending} onClick={close}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={mutation.isPending}>
            {mutation.isPending ? 'Saving…' : monitor ? 'Save changes' : 'Register monitor'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function DeleteMonitor({ monitor, mutation, close, onDeleted }) {
  async function remove() {
    try {
      await mutation.mutateAsync({ type: 'remove', id: monitor._id });
      onDeleted();
    } catch {
      // Keep the confirmation open so the error and retry are visible.
    }
  }
  return (
    <Dialog title="Delete monitor?" close={close} busy={mutation.isPending}>
      <div className="dialog-body">
        <p>Delete <strong>{monitor.name}</strong> from the monitor list? Its recorded checks and incidents will be kept.</p>
        {mutation.error && <ErrorNotice error={mutation.error} />}
        <div className="dialog-actions">
          <Button disabled={mutation.isPending} onClick={close}>Cancel</Button>
          <Button variant="danger" disabled={mutation.isPending} onClick={remove}>{mutation.isPending ? 'Deleting…' : 'Delete monitor'}</Button>
        </div>
      </div>
    </Dialog>
  );
}
