import { ErrorHandler } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      // Спрайт иконок в тесте не регистрируется.
      providers: [{ provide: ErrorHandler, useValue: { handleError: () => undefined } }],
    });
  });

  it.each<[1 | 2 | 3 | undefined, string]>([
    [undefined, 'H2'],
    [1, 'H1'],
    [2, 'H2'],
    [3, 'H3'],
  ])('renders the title for level %s as %s', async (level, tag) => {
    const fixture = TestBed.createComponent(EmptyState);
    fixture.componentRef.setInput('icon', 'inbox');
    fixture.componentRef.setInput('title', 'Заявок нет');
    if (level) {
      fixture.componentRef.setInput('level', level);
    }
    await fixture.whenStable();

    const headings = (fixture.nativeElement as HTMLElement).querySelectorAll('h1, h2, h3');
    expect(Array.from(headings, (node) => [node.tagName, node.textContent?.trim()])).toEqual([
      [tag, 'Заявок нет'],
    ]);
  });
});
