export type Assignments = Record<string, Record<string, string>>;
export type Category = 'MVC' | 'Non-MVC' | 'Combined';
export const categories: Category[] = ['MVC', 'Non-MVC', 'Combined'];
export type TravelSummary = { network: Partial<Record<Category, number>>; stations: Record<string, Partial<Record<Category, number>>> };
export type StationPopupContext = { scenario: string; existingAreas: Record<string, number>; before: TravelSummary; after: TravelSummary; locations: Record<string, [number, number]> };
export type ComparisonGrid = { id: string; area: number; baseline: string | null; overlaps?: Record<string, number> };
export type ComparisonScenario = { id: string; family: string; label: string; assignments: Assignments; travel: TravelSummary; metrics?: {mvc?: number | null; remaining?: number | null; overall?: number | null} };
export type ComparisonData = { grids: ComparisonGrid[]; serviceAreas: Record<string, number>; baselines: Record<string, TravelSummary>; stations: {station: string; density: number}[]; scenarios: ComparisonScenario[]; method: string };
export function compareServiceAreas(grids: ComparisonGrid[], serviceAreas: Record<string, number>, assignments: Assignments) {
  const stations = new Set([...Object.keys(serviceAreas), ...Object.values(assignments).flatMap(a => Object.values(a))]);
  const rows = [...stations].map(station => ({station, existing: serviceAreas[station] ?? null,
    areas: Object.fromEntries(categories.map(category => [category, {area: 0, retained: 0, gained: 0, lost: 0, net: 0}])) as Record<Category, {area: number; retained: number; gained: number; lost: number; net: number}>}));
  const byStation = new Map(rows.map(r => [r.station, r]));
  for (const grid of grids) for (const category of categories) for (const station of owners(assignments, grid.id, category)) {
    const value = byStation.get(station)!.areas[category];
    value.area += grid.area;
    value.retained += grid.overlaps?.[station] ?? 0;
  }
  for (const row of rows) for (const category of categories) {
    const value = row.areas[category];
    value.gained = Math.max(0, value.area - value.retained);
    value.lost = Math.max(0, (row.existing ?? 0) - value.retained);
    value.net = value.area - (row.existing ?? 0);
  }
  return rows;
}

export function summarizeTravel(records: {station: string; category: string; weight: number; time: number}[]): TravelSummary {
  const sums = new Map<string, {weight: number; total: number}>();
  for (const record of records) {
    if (!['MVC', 'Non-MVC'].includes(record.category) || !(record.weight > 0) || !Number.isFinite(record.time)) continue;
    for (const station of ['network', record.station]) for (const category of [record.category, 'Combined']) {
      const key = `${station}:${category}`, sum = sums.get(key) ?? {weight: 0, total: 0};
      sum.weight += record.weight; sum.total += record.weight * record.time; sums.set(key, sum);
    }
  }
  const result: TravelSummary = {network: {}, stations: {}};
  for (const [key, value] of sums) {
    const [station, category] = key.split(':');
    const target = station === 'network' ? result.network : (result.stations[station] ??= {});
    target[category as Category] = value.total / value.weight;
  }
  return result;
}
export function owners(assignments: Assignments, grid: string, category: string): Set<string> {
  return new Set((category === 'Combined' ? Object.values(assignments) : [assignments[category] ?? {}]).map(a => a[grid]).filter(Boolean));
}
