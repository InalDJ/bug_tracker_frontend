import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';

import { adminResource } from './admin-resource';

let requests: Subject<string>[] = [];

@Component({ template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class Host {
  readonly resource = adminResource(() => {
    const request = new Subject<string>();
    requests.push(request);
    return request;
  });
}

describe('adminResource', () => {
  beforeEach(() => {
    requests = [];
  });

  function create() {
    const fixture = TestBed.createComponent(Host);
    return { fixture, resource: fixture.componentInstance.resource };
  }

  function respond(index: number, value: string): void {
    requests[index]?.next(value);
    requests[index]?.complete();
  }

  /** Даёт выполниться уже разрешенным промисам. */
  const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

  it('goes from loading to ok', () => {
    const { resource } = create();
    expect(resource.state()).toEqual({ status: 'loading' });
    expect(resource.data()).toBeNull();

    respond(0, 'a');

    expect(resource.state()).toEqual({ status: 'ok', data: 'a' });
    expect(resource.data()).toBe('a');
  });

  it('exposes an error and recovers on reload', () => {
    const { resource } = create();
    requests[0]?.error(new HttpErrorResponse({ status: 500 }));
    expect(resource.state()).toMatchObject({ status: 'error', problem: { status: 500 } });

    resource.reload();
    expect(resource.state()).toEqual({ status: 'loading' });
    respond(1, 'b');
    expect(resource.data()).toBe('b');
  });

  it('keeps data during refresh and resolves after it', async () => {
    const { resource } = create();
    respond(0, 'a');
    let done = false;
    const refreshed = resource.refresh().then(() => (done = true));
    await settle();
    expect(resource.data()).toBe('a');
    expect(done).toBe(false);

    respond(1, 'b');
    await refreshed;

    expect(resource.data()).toBe('b');
  });

  it('never resolves a superseded refresh', async () => {
    const { resource } = create();
    respond(0, 'a');
    let first = false;
    void resource.refresh().then(() => (first = true));
    const second = resource.refresh();

    respond(2, 'c');
    await second;
    await settle();

    expect(first).toBe(false);
    expect(resource.data()).toBe('c');
  });

  it('does nothing after destroy', async () => {
    const { fixture, resource } = create();
    respond(0, 'a');
    let done = false;
    void resource.refresh().then(() => (done = true));

    fixture.destroy();
    respond(1, 'b');
    await settle();

    expect(resource.data()).toBe('a');
    expect(done).toBe(false);
  });
});
