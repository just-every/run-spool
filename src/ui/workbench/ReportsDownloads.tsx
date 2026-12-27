import { type MouseEvent, useState } from 'react';
import { historyCsv, HistoryExportError } from '../../domain/reports/export';

type ExportProblem = { error?: string; matched?: number; limit?: number; action?: string };
type Format = 'csv' | 'json' | 'history';

function refusal(problem: ExportProblem) {
  if ((problem.error === 'report_export_limit' || problem.error === 'report_scope_limit') && problem.matched != null && problem.limit != null) {
    const unit = problem.error === 'report_scope_limit' ? 'source rows' : 'fields';
    return `This report needs ${problem.matched.toLocaleString()} ${unit}. The limit is ${problem.limit.toLocaleString()}. Choose fewer projects or a shorter window.`;
  }
  if (problem.error?.startsWith('reporting_export_bytes')) return 'The saved export exceeds 8 MiB. Narrow the saved window or project scope in Settings.';
  if (problem.error?.startsWith('reporting_export_limit')) return 'The saved export exceeds 10,000 rows. Narrow the saved window or project scope in Settings.';
  return problem.action || 'Narrow the window or project scope and try again.';
}

function save(file: Blob, filename: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function ReportsDownloads({ csv, json, view }: { csv: string; json: string; view?: 'report' | 'dashboard' | 'table' }) {
  const label = view ? 'view' : 'report', report = !view || view === 'report';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download(format: Format) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      // Always request a fresh, bounded export. Keep refusals on the page
      // with the selected window and leave ordinary file bytes untouched.
      const response = await fetch(format === 'csv' ? csv : json);
      if (response.status === 413) {
        setError(refusal(await response.json()));
        return;
      }
      const filename = response.headers.get('content-disposition')?.match(/filename="([^"]+)"/)?.[1];
      if (response.status !== 200 || !filename) throw new Error();
      if (format === 'history') {
        save(historyCsv(await response.json()), 'spool-history.csv');
      } else {
        save(await response.blob(), filename);
      }
    } catch (failure) {
      setError(failure instanceof HistoryExportError ? failure.message : 'The complete export could not be read. Refresh the report and try again.');
    } finally {
      setBusy(false);
    }
  }

  function follow(event: MouseEvent<HTMLAnchorElement>, format: 'csv' | 'json') {
    if (!report || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void download(format);
  }

  return <div className="button-row">
    <a className="text-button" href={csv} onClick={event => follow(event, 'csv')} aria-disabled={busy || undefined}>Export {label} CSV</a>
    <a className="text-button" href={json} onClick={event => follow(event, 'json')} aria-disabled={busy || undefined}>Export {label} JSON</a>
    {report && <button type="button" className="text-button" disabled={busy} onClick={() => download('history')}>Export history CSV</button>}
    {busy && <span role="status">Preparing download…</span>}
    {error && <p role="alert">No file was downloaded. {error}</p>}
  </div>;
}
