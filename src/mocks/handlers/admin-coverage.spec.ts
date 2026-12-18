import { API_ENDPOINTS } from '../endpoints';
import { ADMIN_HANDLERS } from './admin';

describe('mock admin coverage', () => {
  it('implements every admin endpoint of the contract', () => {
    const implemented = Object.keys(ADMIN_HANDLERS).sort();
    expect(implemented).toEqual(API_ENDPOINTS.filter((e) => e.includes(' /api/admin/')).sort());
    expect(implemented).toHaveLength(28);
  });
});
