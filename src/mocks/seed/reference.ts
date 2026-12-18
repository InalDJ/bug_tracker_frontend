import type { SettingsDto, WorkDayDto } from '@core/api/admin-models';

export const SEED_SETTINGS: SettingsDto = {
  slaWarningThresholdPercent: 80,
  slaDefaultResponseMinutes: 1440,
  slaDefaultResolutionMinutes: 2400,
  priorityFactors: { LOW: 1.0, MEDIUM: 1.0, HIGH: 1.0, CRITICAL: 1.0 },
  autoCloseWorkingDays: 3,
  maxAssignmentsPerExecutor: 10,
  timezone: 'Europe/Moscow',
};

function workDay(dayOfWeek: WorkDayDto['dayOfWeek']): WorkDayDto {
  return {
    dayOfWeek,
    working: true,
    startTime: '09:00',
    endTime: '18:00',
    breakStart: '13:00',
    breakEnd: '14:00',
  };
}

function dayOff(dayOfWeek: WorkDayDto['dayOfWeek']): WorkDayDto {
  return { dayOfWeek, working: false, startTime: null, endTime: null, breakStart: null, breakEnd: null };
}

export const SEED_SCHEDULE: WorkDayDto[] = [
  workDay(1),
  workDay(2),
  workDay(3),
  workDay(4),
  workDay(5),
  dayOff(6),
  dayOff(7),
];
