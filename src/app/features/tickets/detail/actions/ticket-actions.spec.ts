import type { TicketDto, TicketStatus, UserRole } from '@core/api/models';

import { type ActionId, buildActions, relationOf } from './ticket-actions';

type Who =
  | 'requester-owner'
  | 'other requester'
  | 'OPERATOR'
  | 'EXECUTOR'
  | 'ADMIN'
  | 'OPERATOR-owner'
  | 'EXECUTOR-owner';

const OWNER_ID = 1;
const OTHER_ID = 2;

const PEOPLE: Record<Who, { id: number; role: UserRole }> = {
  'requester-owner': { id: OWNER_ID, role: 'REQUESTER' },
  'other requester': { id: OTHER_ID, role: 'REQUESTER' },
  OPERATOR: { id: OTHER_ID, role: 'OPERATOR' },
  EXECUTOR: { id: OTHER_ID, role: 'EXECUTOR' },
  ADMIN: { id: OTHER_ID, role: 'ADMIN' },
  'OPERATOR-owner': { id: OWNER_ID, role: 'OPERATOR' },
  'EXECUTOR-owner': { id: OWNER_ID, role: 'EXECUTOR' },
};

/** Копия правил переходов (plan_backend 8). */
function allowed(status: TicketStatus, me: { id: number; role: UserRole }): TicketStatus[] {
  const staff = ['OPERATOR', 'EXECUTOR', 'ADMIN'].includes(me.role);
  const manager = me.role === 'OPERATOR' || me.role === 'ADMIN';
  const owner = me.role === 'REQUESTER' && me.id === OWNER_ID;
  const rules: Record<TicketStatus, [TicketStatus, boolean][]> = {
    NEW: [
      ['IN_PROGRESS', staff],
      ['CANCELLED', manager || owner],
    ],
    IN_PROGRESS: [
      ['AWAITING_REQUESTER', staff],
      ['RESOLVED', staff],
      ['CANCELLED', manager],
    ],
    AWAITING_REQUESTER: [['IN_PROGRESS', staff]],
    RESOLVED: [
      ['IN_PROGRESS', manager || owner],
      ['CLOSED', manager || owner],
    ],
    CLOSED: [],
    CANCELLED: [],
  };
  return rules[status].filter(([, ok]) => ok).map(([target]) => target);
}

function ticket(status: TicketStatus, allowedTransitions: TicketStatus[], canEscalate = false): TicketDto {
  return {
    status,
    allowedTransitions,
    requester: { id: OWNER_ID },
    permissions: { canEscalate },
  } as TicketDto;
}

const MANAGER_ACTIONS: Record<TicketStatus, ActionId[]> = {
  NEW: ['accept', 'resolveNow', 'acceptAndAsk', 'cancel'],
  IN_PROGRESS: ['resolve', 'ask', 'cancel'],
  AWAITING_REQUESTER: ['resume', 'closeNoReply'],
  RESOLVED: ['close', 'reopen'],
  CLOSED: [],
  CANCELLED: [],
};

const OWNER_ACTIONS: Record<TicketStatus, ActionId[]> = {
  NEW: ['withdraw'],
  IN_PROGRESS: [],
  AWAITING_REQUESTER: [],
  RESOLVED: ['confirm', 'notSolved'],
  CLOSED: [],
  CANCELLED: [],
};

const NOTHING: Record<TicketStatus, ActionId[]> = {
  NEW: [],
  IN_PROGRESS: [],
  AWAITING_REQUESTER: [],
  RESOLVED: [],
  CLOSED: [],
  CANCELLED: [],
};

const EXECUTOR_ACTIONS: Record<TicketStatus, ActionId[]> = {
  ...NOTHING,
  NEW: ['accept', 'resolveNow', 'acceptAndAsk'],
  IN_PROGRESS: ['resolve', 'ask'],
  AWAITING_REQUESTER: ['resume'],
};

const EXPECTED: Record<Who, Record<TicketStatus, ActionId[]>> = {
  'requester-owner': OWNER_ACTIONS,
  'other requester': NOTHING,
  OPERATOR: MANAGER_ACTIONS,
  EXECUTOR: EXECUTOR_ACTIONS,
  ADMIN: MANAGER_ACTIONS,
  // Персонал-автор действует по своей роли.
  'OPERATOR-owner': MANAGER_ACTIONS,
  'EXECUTOR-owner': EXECUTOR_ACTIONS,
};

const CASES = (Object.keys(EXPECTED) as Who[]).flatMap((who) =>
  (Object.keys(EXPECTED[who]) as TicketStatus[]).map(
    (status) => [status, who, EXPECTED[who][status]] as const,
  ),
);

describe('buildActions', () => {
  it.each(CASES)('%s / %s', (status, who, expected) => {
    const me = PEOPLE[who];

    const ids = buildActions(ticket(status, allowed(status, me)), me).map((action) => action.id);

    expect(ids).toEqual(expected);
  });

  it('puts escalation before the quiet actions', () => {
    const me = PEOPLE.ADMIN;

    const ids = buildActions(ticket('NEW', allowed('NEW', me), true), me).map((a) => a.id);

    expect(ids).toEqual(['accept', 'resolveNow', 'acceptAndAsk', 'escalate', 'cancel']);
  });

  it('hides a button whose first transition is not allowed', () => {
    const ids = buildActions(ticket('IN_PROGRESS', ['RESOLVED']), PEOPLE.OPERATOR).map((a) => a.id);

    expect(ids).toEqual(['resolve']);
  });

  it('does not require a reason for a withdrawal', () => {
    const me = PEOPLE['requester-owner'];

    const withdraw = buildActions(ticket('NEW', ['CANCELLED']), me).find((a) => a.id === 'withdraw');

    expect(withdraw?.dialog?.field).toMatchObject({ name: 'comment', required: false });
  });

  it('titles every dialog like its button', () => {
    for (const status of Object.keys(NOTHING) as TicketStatus[]) {
      for (const me of Object.values(PEOPLE)) {
        for (const action of buildActions(ticket(status, allowed(status, me), true), me)) {
          expect(action.dialog?.title ?? action.label).toBe(action.label);
        }
      }
    }
  });
});

describe('relationOf', () => {
  it('treats only a requester as the owner and ignores outsiders', () => {
    const t = ticket('NEW', []);

    expect(relationOf(t, PEOPLE['requester-owner'])).toBe('requester');
    expect(relationOf(t, PEOPLE['OPERATOR-owner'])).toBe('OPERATOR');
    expect(relationOf(t, PEOPLE.EXECUTOR)).toBe('EXECUTOR');
    expect(relationOf(t, PEOPLE['other requester'])).toBeNull();
    expect(relationOf(t, { id: OTHER_ID, role: 'ANALYST' })).toBeNull();
  });
});
