import type { TicketDto, TicketStatus, UserRole } from '@core/api/models';

export type ActionId =
  | 'accept'
  | 'resolveNow'
  | 'acceptAndAsk'
  | 'withdraw'
  | 'cancel'
  | 'resolve'
  | 'ask'
  | 'resume'
  | 'closeNoReply'
  | 'confirm'
  | 'close'
  | 'notSolved'
  | 'reopen'
  | 'escalate';
export type Relation = 'requester' | 'OPERATOR' | 'EXECUTOR' | 'ADMIN';
export interface ActionStep {
  status: TicketStatus;
  with?: 'comment' | 'resolution';
}
export interface ActionField {
  name: 'comment' | 'resolution';
  label: string;
  required: boolean;
  hint?: string;
}
export interface TicketAction {
  id: ActionId;
  label: string;
  look: 'primary' | 'secondary' | 'quiet';
  icon?: string;
  /** Пусто для эскалации. */
  steps: ActionStep[];
  dialog: null | {
    title: string;
    text?: string;
    field: ActionField | null;
    confirmLabel: string;
    tone: 'primary' | 'danger';
  };
  success: string;
}

interface Row {
  from: TicketStatus[];
  who: Relation[];
  action: TicketAction;
}

const STAFF: Relation[] = ['OPERATOR', 'EXECUTOR', 'ADMIN'];
const MANAGERS: Relation[] = ['OPERATOR', 'ADMIN'];
const REQUESTER: Relation[] = ['requester'];

const CANCEL_TEXT = 'Заявка будет отменена. Это действие нельзя отменить.';

const RESOLUTION: ActionField = {
  name: 'resolution',
  label: 'Решение',
  required: true,
  hint: 'Что было сделано',
};

function commentField(label: string, required = true): ActionField {
  return { name: 'comment', label, required };
}

function dialog(
  title: string,
  field: ActionField | null,
  confirmLabel: string,
  extra: { text?: string; tone?: 'danger' } = {},
): NonNullable<TicketAction['dialog']> {
  return { title, field, confirmLabel, text: extra.text, tone: extra.tone ?? 'primary' };
}

const ROWS: Row[] = [
  {
    from: ['NEW'],
    who: STAFF,
    action: {
      id: 'accept',
      label: 'Принять в работу',
      look: 'primary',
      icon: 'autorenew',
      steps: [{ status: 'IN_PROGRESS' }],
      dialog: null,
      success: 'Заявка принята в работу',
    },
  },
  {
    from: ['NEW'],
    who: STAFF,
    action: {
      id: 'resolveNow',
      label: 'Решить сразу',
      look: 'secondary',
      icon: 'task_alt',
      steps: [{ status: 'IN_PROGRESS' }, { status: 'RESOLVED', with: 'resolution' }],
      dialog: dialog('Решить сразу', RESOLUTION, 'Решить'),
      success: 'Заявка решена',
    },
  },
  {
    from: ['NEW'],
    who: STAFF,
    action: {
      id: 'acceptAndAsk',
      label: 'Принять и запросить уточнение',
      look: 'secondary',
      steps: [{ status: 'IN_PROGRESS' }, { status: 'AWAITING_REQUESTER', with: 'comment' }],
      dialog: dialog('Принять и запросить уточнение', commentField('Вопрос заявителю'), 'Отправить вопрос'),
      success: 'Вопрос отправлен заявителю',
    },
  },
  {
    from: ['NEW'],
    who: REQUESTER,
    action: {
      id: 'withdraw',
      label: 'Отозвать заявку',
      look: 'quiet',
      steps: [{ status: 'CANCELLED', with: 'comment' }],
      dialog: dialog('Отозвать заявку', commentField('Причина (необязательно)', false), 'Отозвать', {
        text: CANCEL_TEXT,
        tone: 'danger',
      }),
      success: 'Заявка отозвана',
    },
  },
  {
    from: ['NEW', 'IN_PROGRESS'],
    who: MANAGERS,
    action: {
      id: 'cancel',
      label: 'Отменить',
      look: 'quiet',
      steps: [{ status: 'CANCELLED', with: 'comment' }],
      dialog: dialog('Отменить', commentField('Причина'), 'Отменить заявку', {
        text: CANCEL_TEXT,
        tone: 'danger',
      }),
      success: 'Заявка отменена',
    },
  },
  {
    from: ['IN_PROGRESS'],
    who: STAFF,
    action: {
      id: 'resolve',
      label: 'Отметить решенной',
      look: 'primary',
      icon: 'task_alt',
      steps: [{ status: 'RESOLVED', with: 'resolution' }],
      dialog: dialog('Отметить решенной', RESOLUTION, 'Отметить решенной'),
      success: 'Заявка отмечена решенной',
    },
  },
  {
    from: ['IN_PROGRESS'],
    who: STAFF,
    action: {
      id: 'ask',
      label: 'Запросить уточнение',
      look: 'secondary',
      steps: [{ status: 'AWAITING_REQUESTER', with: 'comment' }],
      dialog: dialog('Запросить уточнение', commentField('Вопрос заявителю'), 'Отправить вопрос'),
      success: 'Вопрос отправлен заявителю',
    },
  },
  {
    from: ['AWAITING_REQUESTER'],
    who: STAFF,
    action: {
      id: 'resume',
      label: 'Возобновить работу',
      look: 'secondary',
      icon: 'autorenew',
      steps: [{ status: 'IN_PROGRESS' }],
      dialog: null,
      success: 'Работа возобновлена',
    },
  },
  {
    from: ['AWAITING_REQUESTER'],
    who: MANAGERS,
    action: {
      id: 'closeNoReply',
      label: 'Закрыть без ответа',
      look: 'secondary',
      steps: [{ status: 'IN_PROGRESS' }, { status: 'RESOLVED', with: 'resolution' }, { status: 'CLOSED' }],
      // Текст диалога задает страница.
      dialog: dialog(
        'Закрыть без ответа',
        { name: 'resolution', label: 'Решение', required: true },
        'Закрыть заявку',
      ),
      success: 'Заявка закрыта',
    },
  },
  {
    from: ['RESOLVED'],
    who: REQUESTER,
    action: {
      id: 'confirm',
      label: 'Подтвердить решение',
      look: 'primary',
      icon: 'check_circle',
      steps: [{ status: 'CLOSED' }],
      dialog: dialog('Подтвердить решение', null, 'Подтвердить', {
        text: 'Заявка будет закрыта. После закрытия можно оценить решение.',
      }),
      success: 'Решение подтверждено',
    },
  },
  {
    from: ['RESOLVED'],
    who: REQUESTER,
    action: {
      id: 'notSolved',
      label: 'Проблема не решена',
      look: 'secondary',
      steps: [{ status: 'IN_PROGRESS', with: 'comment' }],
      dialog: dialog('Проблема не решена', commentField('Что не устранено'), 'Вернуть в работу'),
      success: 'Заявка возвращена в работу',
    },
  },
  {
    from: ['RESOLVED'],
    who: MANAGERS,
    action: {
      id: 'close',
      label: 'Закрыть',
      look: 'secondary',
      steps: [{ status: 'CLOSED' }],
      dialog: dialog('Закрыть', null, 'Закрыть', { text: 'Заявка будет закрыта.' }),
      success: 'Заявка закрыта',
    },
  },
  {
    from: ['RESOLVED'],
    who: MANAGERS,
    action: {
      id: 'reopen',
      label: 'Вернуть в работу',
      look: 'secondary',
      steps: [{ status: 'IN_PROGRESS', with: 'comment' }],
      dialog: dialog('Вернуть в работу', commentField('Комментарий'), 'Вернуть в работу'),
      success: 'Заявка возвращена в работу',
    },
  },
];

const ESCALATE: TicketAction = {
  id: 'escalate',
  label: 'Эскалировать',
  look: 'secondary',
  icon: 'campaign',
  steps: [],
  dialog: dialog('Эскалировать', commentField('Причина эскалации'), 'Эскалировать', {
    text: 'Исполнитель и операторы получат уведомление. Причина сохранится как внутренний комментарий.',
  }),
  success: 'Заявка эскалирована',
};

export function relationOf(ticket: TicketDto, me: { id: number; role: UserRole }): Relation | null {
  if (me.role === 'REQUESTER' && ticket.requester.id === me.id) {
    return 'requester';
  }
  return me.role === 'OPERATOR' || me.role === 'EXECUTOR' || me.role === 'ADMIN' ? me.role : null;
}

/** Порядок: основная, остальные по таблице, эскалация, затем тихие. */
export function buildActions(ticket: TicketDto, me: { id: number; role: UserRole }): TicketAction[] {
  const relation = relationOf(ticket, me);
  const actions = ROWS.filter(
    ({ from, who, action }) =>
      relation !== null &&
      who.includes(relation) &&
      from.includes(ticket.status) &&
      ticket.allowedTransitions.includes(action.steps[0]!.status),
  ).map(({ action }) => action);
  const byLook = (look: TicketAction['look']) => actions.filter((action) => action.look === look);
  return [
    ...byLook('primary'),
    ...byLook('secondary'),
    ...(ticket.permissions.canEscalate ? [ESCALATE] : []),
    ...byLook('quiet'),
  ];
}
