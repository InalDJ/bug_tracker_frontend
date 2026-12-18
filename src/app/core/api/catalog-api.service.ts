import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import type { PriorityMatrixDto } from './admin-models';
import { toHttpParams } from './http-params';
import type { CategoryDto, GroupDto, UserLookupDto, UserRole } from './models';

@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly http = inject(HttpClient);

  categories(): Observable<CategoryDto[]> {
    return this.http.get<CategoryDto[]>('/api/categories');
  }

  groups(): Observable<GroupDto[]> {
    return this.http.get<GroupDto[]>('/api/groups');
  }

  priorityMatrix(): Observable<PriorityMatrixDto> {
    return this.http.get<PriorityMatrixDto>('/api/priority-matrix');
  }

  users(q: { role?: UserRole[]; active?: boolean; groupId?: number }): Observable<UserLookupDto[]> {
    return this.http.get<UserLookupDto[]>('/api/users', { params: toHttpParams(q) });
  }
}
