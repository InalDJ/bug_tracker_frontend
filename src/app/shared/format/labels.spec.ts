import type { SlaState, TicketPriority, TicketStatus, UserRole } from '@core/api/models';

import { LabelMeta, PRIORITY_META, ROLE_LABEL, SLA_META, STATUS_META } from './labels';

const STATUSES: TicketStatus[] = [
  'NEW',
  'IN_PROGRESS',
  'AWAITING_REQUESTER',
  'RESOLVED',
  'CLOSED',
  'CANCELLED',
];
const PRIORITIES: TicketPriority[] = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'];
const SLA_STATES: SlaState[] = ['OK', 'WARNING', 'BREACHED', 'MET', 'NOT_APPLICABLE'];
const ROLES: UserRole[] = ['REQUESTER', 'OPERATOR', 'EXECUTOR', 'ANALYST', 'ADMIN'];
const TONES = ['info', 'primary', 'warning', 'success', 'danger', 'neutral'];

describe('labels', () => {
  const cases: [string, Record<string, LabelMeta>, string[]][] = [
    ['STATUS_META', STATUS_META, STATUSES],
    ['PRIORITY_META', PRIORITY_META, PRIORITIES],
    ['SLA_META', SLA_META, SLA_STATES],
  ];

  for (const [name, meta, values] of cases) {
    it(`${name} has a label, icon and tone for every value`, () => {
      expect(Object.keys(meta).sort()).toEqual([...values].sort());
      for (const item of Object.values(meta)) {
        expect(item.label).toBeTruthy();
        expect(item.icon).toBeTruthy();
        expect(TONES).toContain(item.tone);
      }
    });
  }

  it('ROLE_LABEL names every role', () => {
    expect(Object.keys(ROLE_LABEL).sort()).toEqual([...ROLES].sort());
    expect(Object.values(ROLE_LABEL).every(Boolean)).toBe(true);
  });
});
