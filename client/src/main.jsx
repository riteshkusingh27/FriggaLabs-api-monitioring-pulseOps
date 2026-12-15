import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function App() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl items-start px-6 py-16 sm:px-10">
      <div>
        <h1 className="text-4xl font-semibold tracking-tight text-slate-950">PulseOps</h1>
        <p className="mt-3 text-slate-600">Service reliability and incident monitoring</p>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
