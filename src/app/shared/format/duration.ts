export function formatDuration(min: number): string {
  if (min < 60) {
    return `${min} мин`;
  }
  if (min < 1440) {
    const rest = min % 60;
    return rest ? `${Math.floor(min / 60)} ч ${rest} мин` : `${min / 60} ч`;
  }
  const days = Math.floor(min / 1440);
  const hours = Math.floor((min % 1440) / 60);
  return hours ? `${days} д ${hours} ч` : `${days} д`;
}

export function formatHours(min: number | null): string {
  return min === null ? '-' : (min / 60).toFixed(1).replace('.', ',');
}
