import type { HttpParams, HttpRequest } from '@angular/common/http';

import type { MockDb } from './db';
import type { MockUser } from './seed/users';

export interface MockContext {
  req: HttpRequest<unknown>;
  params: Record<string, string>;
  query: HttpParams;
  body: unknown;
  user: MockUser | null;
  db: MockDb;
  now: Date;
}

export interface MockResult {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}

export type MockHandler = (ctx: MockContext) => MockResult;

export interface RouteMatch {
  pattern: string;
  handler: MockHandler;
  params: Record<string, string>;
}

const PARAM_PATTERNS: Record<string, string> = {
  id: '\\d+',
  date: '\\d{4}-\\d{2}-\\d{2}',
  code: '[A-Z_]+',
};

interface Route {
  method: string;
  pattern: string;
  regex: RegExp;
  names: string[];
  handler: MockHandler;
}

export class MockRouter {
  private readonly routes: Route[] = [];

  register(method: string, pattern: string, handler: MockHandler): void {
    const names: string[] = [];
    const source = pattern.replace(/:(\w+)/g, (_, name: string) => {
      names.push(name);
      return `(${PARAM_PATTERNS[name] ?? '[^/]+'})`;
    });
    this.routes.push({ method, pattern, regex: new RegExp(`^${source}$`), names, handler });
  }

  /** Из подходящих маршрутов выбирается тот, где меньше параметров: литерал важнее параметра. */
  match(method: string, path: string): RouteMatch | undefined {
    const route = this.routes
      .filter((candidate) => candidate.method === method && candidate.regex.test(path))
      .sort((a, b) => a.names.length - b.names.length)[0];
    if (!route) {
      return undefined;
    }
    const values = route.regex.exec(path)?.slice(1) ?? [];
    const params = Object.fromEntries(route.names.map((name, index) => [name, values[index] ?? '']));
    return { pattern: route.pattern, handler: route.handler, params };
  }
}
