import { splitLinks } from './links';

describe('splitLinks', () => {
  it('moves a trailing dot back into the text', () => {
    expect(splitLinks('См. https://example.com/a.')).toEqual([
      { text: 'См. ' },
      { text: 'https://example.com/a', href: 'https://example.com/a' },
      { text: '.' },
    ]);
  });

  it('finds two links', () => {
    expect(splitLinks('http://a.ru и (https://b.ru/x?y=1), всё')).toEqual([
      { text: 'http://a.ru', href: 'http://a.ru' },
      { text: ' и (' },
      { text: 'https://b.ru/x?y=1', href: 'https://b.ru/x?y=1' },
      { text: '), всё' },
    ]);
  });

  it('returns plain text without links', () => {
    expect(splitLinks('Без ссылок')).toEqual([{ text: 'Без ссылок' }]);
  });

  it('does not match javascript: URLs', () => {
    expect(splitLinks('javascript:alert(1)')).toEqual([{ text: 'javascript:alert(1)' }]);
  });
});
