import { reportName, reportSummary, type PerceptionReport } from '../state/perception-reports';

/**
 * What the perception model said of each image, folded: under a user message, and in the `look_at_image` tool's card. Names and
 * text come from a model reading an image, or from a saved file: plain text only (never markdown nor HTML), and bounded
 * in the layout — the summary's two parts are cut, the text scrolls.
 */
export function PerceptionReports({ reports }: { reports: readonly PerceptionReport[] }) {
  if (reports.length === 0) return null;
  return (
    <div data-testid="oa-perception-reports" className="flex w-full min-w-0 flex-col gap-1 text-left">
      {reports.map((report, index) => (
        <details key={index} data-testid="oa-perception-report" data-status={report.status} className="min-w-0 rounded border border-gray-800 px-2 py-1">
          <summary className="cursor-pointer select-none text-[11px]" style={{ color: 'var(--text-muted)' }}>
            <span data-testid="oa-perception-report-summary" className="inline-block max-w-[65%] truncate align-bottom" title={reportSummary(report)}>
              {reportSummary(report)}
            </span>
            <span data-testid="oa-perception-report-name" className="ml-2 inline-block max-w-[28%] truncate align-bottom font-mono" title={reportName(report)}>
              {reportName(report)}
            </span>
          </summary>
          <div
            data-testid="oa-perception-report-text"
            className="mt-1 max-h-[240px] overflow-y-auto whitespace-pre-wrap text-[11px]"
            style={{ color: 'var(--text-muted)', overflowWrap: 'anywhere' }}
          >
            {report.text}
          </div>
        </details>
      ))}
    </div>
  );
}
