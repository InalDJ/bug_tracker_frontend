import type { NotificationType } from '@core/api/models';

import { unknownVariables } from '../rules/template-render';
import { SEED_TEMPLATES, TEMPLATE_SAMPLE } from './templates';

const TYPES: NotificationType[] = [
  'TICKET_CREATED_REQUESTER',
  'TICKET_CREATED_OPERATOR',
  'TICKET_ASSIGNED_EXECUTOR',
  'TICKET_STATUS_CHANGED_REQUESTER',
  'TICKET_RESOLVED_REQUESTER',
  'TICKET_CLOSED_REQUESTER',
  'TICKET_COMMENT_REQUESTER',
  'TICKET_COMMENT_STAFF',
  'TICKET_REOPENED_STAFF',
  'TICKET_ESCALATED',
  'SLA_WARNING',
  'SLA_BREACHED',
  'SLA_DIGEST_OPERATOR',
];

describe('seed notification templates', () => {
  it('has one template per notification type', () => {
    const codes = SEED_TEMPLATES.map((item) => item.code);

    expect(SEED_TEMPLATES).toHaveLength(13);
    expect(new Set(codes).size).toBe(13);
    expect([...codes].sort()).toEqual([...TYPES].sort());
  });

  it('uses only allowed variables in the default texts', () => {
    for (const { subject, body, variables } of SEED_TEMPLATES) {
      expect(unknownVariables(subject, variables)).toEqual([]);
      expect(unknownVariables(body, variables)).toEqual([]);
    }
  });

  it.each(['ticketNumber', 'requesterName', 'createdAt', 'category', 'resolution'])(
    'uses %s in at least one text',
    (name) => {
      expect(SEED_TEMPLATES.some((item) => `${item.subject}\n${item.body}`.includes(`{{${name}}}`))).toBe(
        true,
      );
    },
  );

  it('has a preview sample for every variable', () => {
    for (const name of SEED_TEMPLATES.flatMap((item) => item.variables)) {
      expect(TEMPLATE_SAMPLE[name], name).toBeTruthy();
    }
  });

  it('fits the length limits', () => {
    for (const { subject, body } of SEED_TEMPLATES) {
      expect(subject.length).toBeLessThanOrEqual(255);
      expect(body.length).toBeLessThanOrEqual(10_000);
    }
  });
});
