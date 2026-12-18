import type { CategoryRefDto, ImpactLevel } from '@core/api/models';

export const IMPACT_LABEL: Record<ImpactLevel, string> = {
  LOW: 'Низкое',
  MEDIUM: 'Среднее',
  HIGH: 'Высокое',
};

export const URGENCY_LABEL: Record<ImpactLevel, string> = {
  LOW: 'Низкая',
  MEDIUM: 'Средняя',
  HIGH: 'Высокая',
};

export function categoryPath(ref: CategoryRefDto | null): string {
  if (!ref) {
    return 'Без категории';
  }
  return ref.parentName ? `${ref.parentName} / ${ref.name}` : ref.name;
}
