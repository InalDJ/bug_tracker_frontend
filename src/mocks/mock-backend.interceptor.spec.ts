import { responseHeaders } from './mock-backend.interceptor';

describe('responseHeaders', () => {
  it('adds Location for 201', () => {
    expect(responseHeaders('/api/tickets', { status: 201, body: { id: 7 } })).toEqual({
      Location: '/api/tickets/7',
    });
  });

  it('keeps the Location set by a handler', () => {
    const headers = { Location: '/api/other/1' };
    expect(responseHeaders('/api/tickets', { status: 201, body: { id: 7 }, headers })).toEqual(headers);
  });

  it('adds nothing for other statuses or a body without id', () => {
    expect(responseHeaders('/api/tickets', { status: 200, body: { id: 7 } })).toEqual({});
    expect(responseHeaders('/api/tickets', { status: 201 })).toEqual({});
  });
});
