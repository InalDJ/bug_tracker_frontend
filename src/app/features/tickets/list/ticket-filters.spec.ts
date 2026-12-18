import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { vi } from 'vitest';

import { TicketFilters } from './ticket-filters';
import type { ListState } from './ticket-list-url';

const NUMBER = '20261204-0001';
const STATE: ListState = { view: 'all', filters: {}, page: 0, size: 20 };

async function setup() {
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
      // Спрайт иконок в тесте не регистрируется.
      { provide: ErrorHandler, useValue: { handleError: () => undefined } },
    ],
  });
  const fixture = TestBed.createComponent(TicketFilters);
  fixture.componentRef.setInput('state', STATE);
  fixture.componentRef.setInput('role', 'ADMIN');
  const filtersChange = vi.fn();
  const jump = vi.fn();
  fixture.componentInstance.filtersChange.subscribe(filtersChange);
  fixture.componentInstance.jump.subscribe(jump);
  fixture.detectChanges();
  await fixture.whenStable();
  const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    'input[type="search"]',
  )!;

  function type(value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  function pressEnter() {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  }

  return { type, pressEnter, filtersChange, jump };
}

describe('TicketFilters: Enter with a ticket number', () => {
  afterEach(() => vi.useRealTimers());

  it('flushes the pending search before the jump and does not repeat it', async () => {
    const { type, pressEnter, filtersChange, jump } = await setup();
    vi.useFakeTimers();

    type(NUMBER);
    pressEnter();

    expect(filtersChange).toHaveBeenCalledOnce();
    expect(filtersChange).toHaveBeenCalledWith(expect.objectContaining({ q: NUMBER }));
    expect(jump).toHaveBeenCalledWith(NUMBER);
    expect(filtersChange.mock.invocationCallOrder[0]).toBeLessThan(jump.mock.invocationCallOrder[0]!);

    vi.advanceTimersByTime(400);

    expect(filtersChange).toHaveBeenCalledOnce();
  });

  it('does not search again when the debounce has already fired', async () => {
    const { type, pressEnter, filtersChange, jump } = await setup();
    vi.useFakeTimers();

    type(NUMBER);
    vi.advanceTimersByTime(300);
    expect(filtersChange).toHaveBeenCalledOnce();

    pressEnter();

    expect(filtersChange).toHaveBeenCalledOnce();
    expect(jump).toHaveBeenCalledWith(NUMBER);
  });
});
