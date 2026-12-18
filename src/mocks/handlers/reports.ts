import { buildSummary, parseGranularity, parseReportPeriod, periodDays } from '../rules/report-summary';
import { reportFileName, reportSheets } from '../rules/report-workbook';
import type { MockContext, MockHandler, MockResult } from '../router';
import { XLSX_MIME, buildXlsx } from '../xlsx/workbook';
import { requireUser } from './validation';

function mainReport(ctx: MockContext) {
  const { start, end } = parseReportPeriod(ctx.query, 'start', 'end');
  const granularity = parseGranularity(ctx.query, periodDays(start, end));
  return buildSummary(ctx.db, start, end, granularity, ctx.now);
}

function summary(ctx: MockContext): MockResult {
  requireUser(ctx);
  return { status: 200, body: mainReport(ctx) };
}

function compare(ctx: MockContext): MockResult {
  requireUser(ctx);
  const current = mainReport(ctx);
  const { start, end } = parseReportPeriod(ctx.query, 'compareStart', 'compareEnd');
  const comparison = buildSummary(ctx.db, start, end, current.period.granularity, ctx.now);
  return { status: 200, body: { current, comparison } };
}

function exportReport(ctx: MockContext): MockResult {
  requireUser(ctx);
  const report = mainReport(ctx);
  const name = reportFileName(report.period.start, report.period.end);
  return {
    status: 200,
    body: new Blob([buildXlsx(reportSheets(report))], { type: XLSX_MIME }),
    headers: {
      'Content-Type': XLSX_MIME,
      'Content-Disposition': `attachment; filename="${name}"; filename*=UTF-8''${name}`,
    },
  };
}

export const REPORT_HANDLERS: Record<string, MockHandler> = {
  'GET /api/reports/summary': summary,
  'GET /api/reports/compare': compare,
  'GET /api/reports/export': exportReport,
};
