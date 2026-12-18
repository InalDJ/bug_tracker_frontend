import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { toHttpParams } from './http-params';
import type { ReportCompareQuery, ReportComparisonDto, ReportQuery, ReportSummaryDto } from './models';
import { RequestOptions, requestContext } from './request-options';

@Injectable({ providedIn: 'root' })
export class ReportsApiService {
  private readonly http = inject(HttpClient);

  summary(q: ReportQuery): Observable<ReportSummaryDto> {
    return this.http.get<ReportSummaryDto>('/api/reports/summary', { params: toHttpParams(q) });
  }

  compare(q: ReportCompareQuery): Observable<ReportComparisonDto> {
    return this.http.get<ReportComparisonDto>('/api/reports/compare', { params: toHttpParams(q) });
  }

  export(q: ReportQuery, opts?: RequestOptions): Observable<HttpResponse<Blob>> {
    return this.http.get('/api/reports/export', {
      params: toHttpParams(q),
      responseType: 'blob',
      observe: 'response',
      context: requestContext(opts),
    });
  }
}
