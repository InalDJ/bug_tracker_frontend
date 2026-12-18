import { MockHandler, MockRouter } from './router';

const handler: MockHandler = () => ({ status: 200 });

function router(...patterns: string[]): MockRouter {
  const result = new MockRouter();
  for (const pattern of patterns) {
    result.register('GET', pattern, handler);
  }
  return result;
}

describe('MockRouter', () => {
  it('prefers a literal over a parameter regardless of registration order', () => {
    const routes = router('/api/items/:name', '/api/items/counters');
    expect(routes.match('GET', '/api/items/counters')?.pattern).toBe('/api/items/counters');
    expect(routes.match('GET', '/api/items/other')?.pattern).toBe('/api/items/:name');
  });

  it('extracts parameters', () => {
    const match = router('/api/tickets/:id').match('GET', '/api/tickets/42');
    expect(match?.params).toEqual({ id: '42' });
  });

  it.each([
    ['/api/tickets/:id', '/api/tickets/42', '/api/tickets/abc'],
    ['/api/exceptions/:date', '/api/exceptions/2026-06-09', '/api/exceptions/09.06.2026'],
    ['/api/templates/:code', '/api/templates/SLA_WARNING', '/api/templates/sla-warning'],
  ])('constrains %s', (pattern, valid, invalid) => {
    const routes = router(pattern);
    expect(routes.match('GET', valid)?.pattern).toBe(pattern);
    expect(routes.match('GET', invalid)).toBeUndefined();
  });

  it('matches the method and the whole path', () => {
    const routes = router('/api/tickets');
    expect(routes.match('POST', '/api/tickets')).toBeUndefined();
    expect(routes.match('GET', '/api/tickets/extra')).toBeUndefined();
  });
});
