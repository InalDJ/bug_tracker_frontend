import { BreakpointObserver } from '@angular/cdk/layout';
import { TestBed } from '@angular/core/testing';
import { MATERIAL_ANIMATIONS } from '@angular/material/core';
import { of } from 'rxjs';

import { TicketActionBar } from './ticket-action-bar';
import type { ActionId, TicketAction } from './ticket-actions';

function action(id: ActionId, label: string, look: TicketAction['look']): TicketAction {
  return { id, label, look, steps: [], dialog: null, success: '' };
}

const ACTIONS = [
  { ...action('resolve', 'Отметить решенной', 'primary'), icon: 'task_alt' },
  action('ask', 'Запросить уточнение', 'secondary'),
  action('cancel', 'Отменить', 'quiet'),
];

describe('TicketActionBar', () => {
  async function setup(mobile: boolean, actions: TicketAction[] = ACTIONS, disabled = false) {
    TestBed.configureTestingModule({
      providers: [
        { provide: MATERIAL_ANIMATIONS, useValue: { animationsDisabled: true } },
        {
          provide: BreakpointObserver,
          useValue: { observe: () => of({ matches: mobile }), isMatched: () => mobile },
        },
      ],
    });
    const fixture = TestBed.createComponent(TicketActionBar);
    fixture.componentRef.setInput('actions', actions);
    fixture.componentRef.setInput('disabled', disabled);
    const selected = vi.fn();
    fixture.componentInstance.selected.subscribe(selected);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    const buttons = () => Array.from(host.querySelectorAll('button'));
    const labels = () => buttons().map((button) => button.textContent?.trim());
    return { fixture, host, buttons, labels, selected };
  }

  it('renders the buttons in order with their looks', async () => {
    const { host, buttons, labels, selected } = await setup(false);

    expect(host.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe('Действия с заявкой');
    expect(labels()).toEqual(['Отметить решенной', 'Запросить уточнение', 'Отменить']);
    expect(buttons()[0]!.classList).toContain('mat-mdc-unelevated-button');
    expect(buttons()[0]!.querySelector('mat-icon')).not.toBeNull();
    expect(buttons()[1]!.classList).toContain('mat-mdc-outlined-button');

    buttons()[1]!.click();

    expect(selected).toHaveBeenCalledWith(ACTIONS[1]);
  });

  it('moves the rest into a menu on a narrow screen', async () => {
    const { fixture, host, buttons, selected } = await setup(true);

    expect(buttons()).toHaveLength(2);
    expect(buttons()[0]!.textContent).toContain('Отметить решенной');

    host.querySelector<HTMLButtonElement>('[aria-label="Еще действия"]')!.click();
    await fixture.whenStable();
    const items = Array.from(document.querySelectorAll<HTMLButtonElement>('[mat-menu-item]'));

    expect(items.map((item) => item.textContent?.trim())).toEqual(['Запросить уточнение', 'Отменить']);

    items[1]!.click();

    expect(selected).toHaveBeenCalledWith(ACTIONS[2]);
  });

  it('disables every button', async () => {
    const { buttons } = await setup(false, ACTIONS, true);

    expect(buttons().every((button) => button.disabled)).toBe(true);
  });

  it('focuses the first enabled button', async () => {
    const { fixture, buttons } = await setup(false);

    expect(fixture.componentInstance.focusFirst()).toBe(true);
    expect(document.activeElement).toBe(buttons()[0]);
  });

  it('has nothing to focus when every button is disabled', async () => {
    const { fixture } = await setup(false, ACTIONS, true);

    expect(fixture.componentInstance.focusFirst()).toBe(false);
  });

  it('renders nothing without actions', async () => {
    const { host } = await setup(false, []);

    expect(host.querySelector('[role="group"]')).toBeNull();
  });
});
