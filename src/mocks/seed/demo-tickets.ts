import { toIsoDate } from '@core/api/http-params';
import type { TicketEventType, TicketPriority, TicketStatus } from '@core/api/models';

import type { MockDb, MockTicket } from '../db';
import { slaDeadlines } from '../rules/sla';
import { addWorkingMinutes } from '../rules/working-time';
import { toIsoDateTime } from '../time';
import { SEED_GROUP_ID } from './catalog';

interface DemoTicket {
  hoursAgo: number;
  status: TicketStatus;
  requesterId: number;
  categoryId: number | null;
  priority: TicketPriority;
  title: string;
  description: string;
  unassigned?: boolean;
  /** Публичный комментарий исполнителя, а без исполнителя - заявителя. */
  comment?: string;
  /** Внутренний комментарий исполнителя. */
  note?: string;
  /** Вопрос заявителю при переходе в ожидание ответа. */
  question?: string;
  resolution?: string;
  score?: number;
  sla?: 'warning' | 'breached';
  /** Решена после срока. */
  lateResolution?: true;
  attachment?: 'txt' | 'png';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const OPERATOR_ID = 2;
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Порядок - от старых к новым: id растет вместе с датой создания. */
const DEMO_TICKETS: readonly DemoTicket[] = [
  {
    hoursAgo: 480,
    status: 'CLOSED',
    requesterId: 7,
    categoryId: 4,
    priority: 'MEDIUM',
    title: 'Доступ новому сотруднику к проектному серверу',
    description: 'Прошу выдать доступ к проектному серверу сотруднику, вышедшему на этой неделе.',
    resolution: 'Учетная запись добавлена в группу доступа к проектному серверу.',
    score: 5,
  },
  {
    hoursAgo: 452,
    status: 'CLOSED',
    requesterId: 8,
    categoryId: 10,
    priority: 'LOW',
    title: 'Заменить картридж в принтере бухгалтерии',
    description: 'Принтер в бухгалтерии печатает бледно, индикатор тонера мигает.',
    comment: 'Картридж получен со склада, заменим сегодня.',
    resolution: 'Картридж заменен, пробная страница напечатана.',
  },
  {
    hoursAgo: 430,
    status: 'CANCELLED',
    requesterId: 7,
    categoryId: 5,
    priority: 'LOW',
    title: 'Нужен второй монитор',
    description: 'Для работы с чертежами не хватает одного монитора.',
    unassigned: true,
    comment: 'Монитор нашелся в отделе, заявку отменяю.',
  },
  {
    hoursAgo: 405,
    status: 'CLOSED',
    requesterId: 9,
    categoryId: 9,
    priority: 'HIGH',
    title: 'Из 1С не печатается форма КС-2',
    description: 'При печати акта КС-2 появляется сообщение об ошибке макета.',
    resolution: 'Обновлена внешняя печатная форма КС-2.',
    lateResolution: true,
  },
  {
    hoursAgo: 380,
    status: 'CLOSED',
    requesterId: 8,
    categoryId: 2,
    priority: 'MEDIUM',
    title: 'Не работают клавиши на клавиатуре',
    description: 'Перестали нажиматься несколько клавиш в цифровом блоке.',
    resolution: 'Клавиатура заменена на новую.',
  },
  {
    hoursAgo: 355,
    status: 'CLOSED',
    requesterId: 7,
    categoryId: 3,
    priority: 'HIGH',
    title: 'VPN не подключается из дома',
    description: 'Клиент VPN зависает на проверке учетных данных.',
    comment: 'Перевыпустили сертификат, проверьте подключение.',
    note: 'Сертификат пользователя истек, нужно проверить сроки у всего отдела.',
    resolution: 'Выпущен новый сертификат VPN.',
    score: 4,
  },
  {
    hoursAgo: 330,
    status: 'CANCELLED',
    requesterId: 8,
    categoryId: 6,
    priority: 'MEDIUM',
    title: 'AutoCAD долго запускается',
    description: 'Запуск AutoCAD занимает несколько минут.',
  },
  {
    hoursAgo: 300,
    status: 'RESOLVED',
    requesterId: 7,
    categoryId: 7,
    priority: 'HIGH',
    title: 'Revit не видит семейства из общей библиотеки',
    description: 'После переустановки Revit пропал путь к общей библиотеке семейств.',
    comment: 'Восстановил пути к библиотеке в настройках.',
    resolution: 'Прописаны пути к общей библиотеке семейств.',
  },
  {
    hoursAgo: 260,
    status: 'RESOLVED',
    requesterId: 8,
    categoryId: 10,
    priority: 'MEDIUM',
    title: 'Плоттер печатает с полосами',
    description: 'На листах формата А1 появляются горизонтальные полосы. Фото приложено.',
    comment: 'Выполнили прочистку печатающей головки.',
    resolution: 'Прочищена и откалибрована печатающая головка плоттера.',
    attachment: 'png',
  },
  {
    hoursAgo: 220,
    status: 'IN_PROGRESS',
    requesterId: 7,
    categoryId: 4,
    priority: 'MEDIUM',
    title: 'Восстановить доступ к корпоративной почте',
    description: 'После смены пароля почтовый клиент не принимает новые данные.',
  },
  {
    hoursAgo: 190,
    status: 'RESOLVED',
    requesterId: 8,
    categoryId: 9,
    priority: 'HIGH',
    title: 'В 1С не открывается отчет по материалам',
    description: 'Отчет по списанию материалов завершается ошибкой.',
    resolution: 'Исправлены настройки отчета и очищен кэш 1С.',
  },
  {
    hoursAgo: 150,
    status: 'AWAITING_REQUESTER',
    requesterId: 7,
    categoryId: 8,
    priority: 'HIGH',
    title: 'ЛИРА-САПР: ошибка электронного ключа',
    description: 'При запуске расчета программа сообщает, что ключ защиты не найден.',
    question: 'Уточните, пожалуйста, номер ключа и в какой порт он вставлен.',
  },
  {
    hoursAgo: 120,
    status: 'IN_PROGRESS',
    requesterId: 8,
    categoryId: 3,
    priority: 'HIGH',
    title: 'Нет доступа к сетевой папке отдела',
    description: 'При открытии сетевой папки появляется сообщение об отказе в доступе.',
    comment: 'Проверяем права на папку.',
    note: 'Права слетели после переноса сервера.',
    sla: 'breached',
  },
  {
    hoursAgo: 100,
    status: 'RESOLVED',
    requesterId: 7,
    categoryId: 3,
    priority: 'LOW',
    title: 'Медленный Wi-Fi в переговорной',
    description: 'Во время видеозвонков в переговорной пропадает связь.',
    resolution: 'Переставлена точка доступа и изменен канал.',
  },
  {
    hoursAgo: 96,
    status: 'IN_PROGRESS',
    requesterId: 7,
    categoryId: 9,
    priority: 'CRITICAL',
    title: '1С зависает при проведении КС-2',
    description: 'Проведение акта КС-2 зависает, сдача отчетности под угрозой.',
    sla: 'breached',
  },
  {
    hoursAgo: 76,
    status: 'AWAITING_REQUESTER',
    requesterId: 8,
    categoryId: 2,
    priority: 'LOW',
    title: 'Мерцает монитор',
    description: 'Монитор периодически мерцает и гаснет на пару секунд.',
    question: 'Пропадает ли изображение при подключении другим кабелем?',
  },
  {
    hoursAgo: 70,
    status: 'IN_PROGRESS',
    requesterId: 7,
    categoryId: 7,
    priority: 'CRITICAL',
    title: 'Revit падает при синхронизации с хранилищем',
    description: 'При синхронизации с файлом хранилища Revit закрывается без сообщения. Журнал приложен.',
    comment: 'Изучаем журнал, повторяем ошибку на тестовой копии модели.',
    note: 'Похоже на поврежденный локальный кэш.',
    attachment: 'txt',
  },
  {
    hoursAgo: 52,
    status: 'IN_PROGRESS',
    requesterId: 8,
    categoryId: 1,
    priority: 'MEDIUM',
    title: 'Обновить продукты Autodesk',
    description: 'Подрядчик присылает файлы в новой версии, наши программы их не открывают.',
  },
  {
    hoursAgo: 50,
    status: 'AWAITING_REQUESTER',
    requesterId: 7,
    categoryId: 3,
    priority: 'MEDIUM',
    title: 'Не подключается удаленный рабочий стол',
    description: 'Удаленный рабочий стол обрывается сразу после ввода пароля.',
    question: 'Пришлите, пожалуйста, имя компьютера и текст ошибки.',
  },
  {
    hoursAgo: 46,
    status: 'IN_PROGRESS',
    requesterId: 9,
    categoryId: 2,
    priority: 'MEDIUM',
    title: 'Настроить рабочее место',
    description: 'Нужно установить программы и подключить принтер на новом рабочем месте.',
  },
  {
    hoursAgo: 30,
    status: 'IN_PROGRESS',
    requesterId: 8,
    categoryId: 10,
    priority: 'HIGH',
    title: 'Принтер на третьем этаже зажевывает бумагу',
    description: 'Каждый второй лист застревает в принтере.',
    comment: 'Заказали ролики подачи.',
    sla: 'warning',
  },
  {
    hoursAgo: 27,
    status: 'AWAITING_REQUESTER',
    requesterId: 7,
    categoryId: 6,
    priority: 'MEDIUM',
    title: 'AutoCAD: пропали шрифты в чертежах',
    description: 'В чертежах вместо подписей отображаются вопросительные знаки.',
    question: 'Приложите, пожалуйста, пример чертежа с ошибкой.',
  },
  {
    hoursAgo: 22,
    status: 'IN_PROGRESS',
    requesterId: 7,
    categoryId: 3,
    priority: 'MEDIUM',
    title: 'Пропадает интернет на рабочем месте',
    description: 'Соединение обрывается несколько раз в час.',
  },
  {
    hoursAgo: 8,
    status: 'IN_PROGRESS',
    requesterId: 8,
    categoryId: 8,
    priority: 'HIGH',
    title: 'ЛИРА-САПР не запускает расчет',
    description: 'Расчет схемы останавливается на этапе формирования матрицы.',
    sla: 'warning',
  },
  {
    hoursAgo: 6,
    status: 'NEW',
    requesterId: 7,
    categoryId: 2,
    priority: 'MEDIUM',
    title: 'Не работает мышь',
    description: 'Курсор не реагирует на движения мыши.',
  },
  {
    hoursAgo: 5,
    status: 'NEW',
    requesterId: 8,
    categoryId: null,
    priority: 'MEDIUM',
    title: 'Сильно гудит системный блок',
    description: 'С утра компьютер шумит и перегревается.',
    unassigned: true,
  },
  {
    hoursAgo: 4,
    status: 'NEW',
    requesterId: 7,
    categoryId: 9,
    priority: 'HIGH',
    title: 'Не запускается 1С после обновления',
    description: 'После ночного обновления 1С сообщает о несовпадении версий.',
  },
  {
    hoursAgo: 3,
    status: 'NEW',
    requesterId: 8,
    categoryId: 4,
    priority: 'LOW',
    title: 'Изменить фамилию в учетной записи',
    description: 'Прошу изменить фамилию в учетной записи и почте.',
    unassigned: true,
  },
  {
    hoursAgo: 2,
    status: 'NEW',
    requesterId: 7,
    categoryId: 3,
    priority: 'HIGH',
    title: 'VPN отключается каждые десять минут',
    description: 'Соединение VPN постоянно разрывается, работать удаленно невозможно.',
  },
  {
    hoursAgo: 1,
    status: 'NEW',
    requesterId: 8,
    categoryId: null,
    priority: 'MEDIUM',
    title: 'Вопрос по заказу оборудования',
    description: 'Подскажите, как заказать графический планшет.',
    unassigned: true,
  },
];

function addEvent(
  db: MockDb,
  t: MockTicket,
  type: TicketEventType,
  actorId: number | null,
  newValue: string,
  createdAt = t.createdAt,
): void {
  db.events.push({
    id: db.events.length + 1,
    ticketId: t.id,
    type,
    actorId,
    oldValue: null,
    newValue,
    createdAt,
  });
}

function addTicket(db: MockDb, demo: DemoTicket, id: number, now: Date): void {
  const created = new Date(now.getTime() - demo.hoursAgo * HOUR);
  const after = (minutes: number) => toIsoDateTime(new Date(created.getTime() + minutes * MINUTE));
  const fromNow = (minutes: number) => toIsoDateTime(new Date(now.getTime() + minutes * MINUTE));

  const parentId = db.categories.find((c) => c.id === demo.categoryId)?.parentId;
  const routed = db.groups.find((g) => g.categoryIds.some((c) => c === demo.categoryId || c === parentId));
  // Категории без группы назначаются оператором вручную в группу "Сеть".
  const group = demo.unassigned
    ? undefined
    : (routed ?? db.groups.find((g) => g.id === SEED_GROUP_ID.network));
  const assignee = db.users.find((u) => u.role === 'EXECUTOR' && !!group && u.groupIds.includes(group.id));

  const resolved = demo.status === 'RESOLVED' || demo.status === 'CLOSED';
  const answered = demo.status !== 'NEW' && !(demo.status === 'CANCELLED' && demo.unassigned);
  const day = toIsoDate(created).replaceAll('-', '');
  const sequence = db.tickets.filter((t) => t.number.startsWith(day)).length + 1;
  const ticket: MockTicket = {
    id,
    number: `${day}-${String(sequence).padStart(4, '0')}`,
    title: demo.title,
    description: demo.description,
    status: demo.status,
    priority: demo.priority,
    impact: null,
    urgency: null,
    categoryId: demo.categoryId,
    requesterId: demo.requesterId,
    assigneeId: assignee?.id ?? null,
    groupId: group?.id ?? null,
    resolution: demo.resolution ?? null,
    createdAt: toIsoDateTime(created),
    updatedAt: toIsoDateTime(created),
    resolvedAt: resolved ? after(90) : null,
    closedAt: demo.status === 'CLOSED' ? after(150) : null,
    autoCloseAt:
      demo.status === 'RESOLVED'
        ? toIsoDateTime(
            addWorkingMinutes(
              new Date(after(90)),
              db.settings.autoCloseWorkingDays * 480,
              db.schedule,
              db.exceptions,
            ),
          )
        : null,
    firstResponseAt: answered ? after(30) : null,
    ...slaDeadlines(db, created, demo.categoryId, demo.priority),
    responseBreachedAt: null,
    resolutionBreachedAt: null,
    rating: demo.score ? { score: demo.score, comment: null, ratedAt: after(180) } : null,
    version: 0,
  };
  // Демонстрационное упрощение: гарантированный набор состояний SLA.
  if (demo.sla === 'warning') {
    ticket.resolutionWarningAt = fromNow(-30);
    ticket.resolutionDueAt = fromNow(70);
  } else if (demo.sla === 'breached') {
    ticket.resolutionWarningAt = fromNow(-25 * 60);
    ticket.resolutionDueAt = fromNow(-(23 * 60 + 10));
  }
  if (demo.lateResolution) {
    ticket.resolutionWarningAt = after(48);
    ticket.resolutionDueAt = after(60);
    ticket.resolutionBreachedAt = after(60);
  }
  db.tickets.push(ticket);

  if (!assignee || !routed) {
    const reason = demo.categoryId === null ? 'Не указана категория' : 'Нет доступных исполнителей';
    addEvent(db, ticket, 'ROUTING_FAILED', null, reason);
    if (assignee) {
      addEvent(db, ticket, 'ASSIGNEE_CHANGED', OPERATOR_ID, assignee.fullName, after(15));
    }
  } else {
    addEvent(db, ticket, 'AUTO_ASSIGNED', null, `${assignee.fullName} (${routed.name})`);
  }

  const addComment = (body: string, authorId: number, internal: boolean, createdAt: string): number => {
    const commentId = db.comments.length + 1;
    db.comments.push({ id: commentId, ticketId: id, authorId, body, internal, createdAt });
    ticket.updatedAt = createdAt;
    return commentId;
  };
  const staffId = assignee?.id ?? OPERATOR_ID;
  if (demo.comment) {
    addComment(demo.comment, assignee?.id ?? demo.requesterId, false, after(45));
  }
  if (demo.note) {
    addComment(demo.note, staffId, true, after(60));
  }
  const questionId = demo.question ? addComment(demo.question, staffId, false, after(90)) : null;

  const addStep = (
    fromStatus: TicketStatus,
    toStatus: TicketStatus,
    changedById: number,
    minutes: number,
    commentId: number | null = null,
  ): void => {
    const changedAt = after(minutes);
    db.history.push({
      id: db.history.length + 1,
      ticketId: id,
      fromStatus,
      toStatus,
      changedById,
      changedAt,
      commentId,
    });
    if (changedAt > ticket.updatedAt) {
      ticket.updatedAt = changedAt;
    }
    ticket.version++;
  };
  if (answered) {
    addStep('NEW', 'IN_PROGRESS', staffId, 30);
  }
  if (demo.status === 'AWAITING_REQUESTER') {
    addStep('IN_PROGRESS', 'AWAITING_REQUESTER', staffId, 90, questionId);
  }
  if (resolved) {
    addStep('IN_PROGRESS', 'RESOLVED', staffId, 90);
  }
  if (demo.status === 'CLOSED') {
    addStep('RESOLVED', 'CLOSED', demo.requesterId, 150);
  }
  if (demo.status === 'CANCELLED') {
    if (answered) {
      addStep('IN_PROGRESS', 'CANCELLED', OPERATOR_ID, 90);
    } else {
      addStep('NEW', 'CANCELLED', demo.requesterId, 90);
    }
  }
  if (demo.score) {
    addEvent(db, ticket, 'RATED', demo.requesterId, String(demo.score), after(180));
  }

  if (demo.attachment) {
    const content =
      demo.attachment === 'png'
        ? new Blob([Uint8Array.from(atob(PNG_1X1), (char) => char.charCodeAt(0))], { type: 'image/png' })
        : new Blob(['Revit: ошибка синхронизации с файлом хранилища.\n'], { type: 'text/plain' });
    const fileName = demo.attachment === 'png' ? 'polosy.png' : 'revit-journal.txt';
    db.attachments.push({
      id: db.attachments.length + 1,
      ticketId: id,
      commentId: null,
      fileName,
      contentType: content.type,
      sizeBytes: content.size,
      internal: false,
      uploaderId: demo.requesterId,
      createdAt: ticket.createdAt,
      content,
    });
    addEvent(db, ticket, 'ATTACHMENT_ADDED', demo.requesterId, fileName);
  }
}

/** Детерминированные демонстрационные заявки: все времена отсчитываются от `now`. */
export function buildDemoData(db: MockDb, now: Date): void {
  DEMO_TICKETS.forEach((demo, index) => addTicket(db, demo, index + 1, now));
}
