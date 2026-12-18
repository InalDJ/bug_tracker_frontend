import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import type { ChangePasswordRequest, LoginRequest, LoginResponse, UserDto } from './models';

@Injectable({ providedIn: 'root' })
export class AuthApi {
  private readonly http = inject(HttpClient);

  login(body: LoginRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>('/api/auth/login', body);
  }

  me(): Observable<UserDto> {
    return this.http.get<UserDto>('/api/auth/me');
  }

  changePassword(body: ChangePasswordRequest): Observable<LoginResponse> {
    return this.http.post<LoginResponse>('/api/auth/change-password', body);
  }
}
