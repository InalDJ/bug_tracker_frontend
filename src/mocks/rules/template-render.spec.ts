import { placeholders, renderTemplate, unknownVariables } from './template-render';

describe('template rendering', () => {
  it('allows spaces inside braces', () => {
    expect(placeholders('{{ title }} и {{status}}')).toEqual(['title', 'status']);
    expect(renderTemplate('[{{  title  }}]', { title: 'Принтер' })).toBe('[Принтер]');
  });

  it('lists duplicates once', () => {
    expect(placeholders('{{title}} {{ title }} {{title}}')).toEqual(['title']);
  });

  it('reports malformed names as unknown', () => {
    expect(unknownVariables('{{ some-thing }} {{}} {{title}}', ['title'])).toEqual(['some-thing', '']);
  });

  it('ignores single braces', () => {
    expect(placeholders('{title} } {')).toEqual([]);
  });

  it('leaves unknown placeholders unchanged', () => {
    expect(renderTemplate('{{title}} {{ nope }}', { title: 'A' })).toBe('A {{ nope }}');
  });
});
