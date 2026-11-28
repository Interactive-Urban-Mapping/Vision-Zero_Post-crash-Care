import { useEffect, useMemo, useState } from 'react';
import { categories, compareServiceAreas, summarizeTravel } from '../comparison';
import type { Assignments, StationPopupContext, Category, ComparisonData, ComparisonScenario, TravelSummary } from '../comparison';
import type { GeoJsonCollection, Workspace } from '../types';
import type { ManualAllocationResult } from '../manualOptimizer';

const url = (name: string) => `${import.meta.env.BASE_URL}layers/${name}`;
const fmt = (value: number | null | undefined) => value == null ? '—' : value.toFixed(2);
const label = (category: Category) => category === 'Combined' ? 'Overall / combined' : category;
function download(name: string, content: string, type: string) {
  const href = URL.createObjectURL(new Blob([content], {type}));
  const link = document.createElement('a'); link.href = href; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
function csv(rows: unknown[][]) {
  return rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}
function TravelTable({before, after, caption}: {before: TravelSummary['network']; after: TravelSummary['network']; caption: string}) {
  return <div className="comparison-table"><table><caption>{caption}</caption><thead><tr><th>Demand</th><th>Existing (s)</th><th>Model (s)</th><th>Change (s)</th><th>Change (%)</th></tr></thead><tbody>{categories.map(category => {
    const a = before[category], b = after[category], change = a != null && b != null ? b - a : null;
    return <tr key={category}><th scope="row">{label(category)}</th><td>{fmt(a)}</td><td>{fmt(b)}</td><td>{fmt(change)}</td><td>{fmt(change != null && a ? 100 * change / a : null)}</td></tr>;
  })}</tbody></table></div>;
}
export function ScenarioComparison({workspace, manual, onOverlay, onPopupContext, onStationSelect}: {workspace: Workspace; manual: ManualAllocationResult | null; onOverlay: (data: GeoJsonCollection | null) => void; onPopupContext: (data: StationPopupContext | null) => void; onStationSelect: (station: string) => void}) {
  const [data, setData] = useState<ComparisonData | null>(null);
  const [geometry, setGeometry] = useState<GeoJsonCollection | null>(null);
  const [service, setService] = useState<GeoJsonCollection | null>(null);
  const [locations, setLocations] = useState<Record<string, [number, number]>>({});
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [family, setFamily] = useState('RF');
  const [focus, setFocus] = useState(true);
  const [right, setRight] = useState(workspace === 'manual' ? 'manual' : '');
  const [station, setStation] = useState('');
  const [showMap, setShowMap] = useState(false);
  const [showTravel, setShowTravel] = useState(false);
  const [mapCategory, setMapCategory] = useState('Both');
  useEffect(() => {
    const controller = new AbortController(); setError(false);
    Promise.all(['comparison.json', 'baseline_grids.geojson', 'service_area.geojson', 'fire_stations.geojson'].map(async name => {
      const response = await fetch(url(name), {signal: controller.signal});
      if (!response.ok) throw new Error('Load failed'); return response.json();
    })).then(([d, g, s, stations]) => {setData(d); setGeometry(g); setService(s); setLocations(Object.fromEntries(stations.features.map((f: {properties: {STATION10: number}; geometry: {coordinates: [number, number]}}) => [String(Number(f.properties.STATION10)), f.geometry.coordinates])));}).catch(e => {if (e.name !== 'AbortError') setError(true);});
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => () => onOverlay(null), [onOverlay]);
  const selectedFamily = workspace === 'ml' ? family : 'Historical';
  const choices = useMemo(() => {
    const saved = data?.scenarios.filter(s => s.family === selectedFamily) ?? [];
    if (workspace !== 'manual' || !manual) return saved;
    const assignments: Assignments = {};
    const records = [...manual.mvcGeojson.features, ...manual.nonMvcGeojson.features].map(f => {
      const p = f.properties, category = String(p.Demand_Type).startsWith('Zero') ? 'Zero' : String(p.Demand_Type);
      (assignments[category] ??= {})[String(p.Grid_ID)] = String(p.Allocated_Station);
      return {station: String(p.Allocated_Station), category, weight: Number(p.Severity_Weight), time: Number(p.FreeFlow_Time_sec)};
    });
    const current: ComparisonScenario = {id: 'manual', family: 'Historical', label: 'Current manual result', assignments, travel: summarizeTravel(records), metrics: manual.travelTime[0]};
    return [current, ...saved];
  }, [data, selectedFamily, workspace, manual]);
  const selected = choices.find(s => s.id === right) ?? (right === 'manual' ? null : choices[0]);
  useEffect(() => {
    onPopupContext(data && selected ? {scenario: selected.label, existingAreas: data.serviceAreas, before: data.baselines[selectedFamily], after: selected.travel, locations} : null);
    return () => onPopupContext(null);
  }, [data, selected, selectedFamily, locations, onPopupContext]);
  const rows = useMemo(() => {
    if (!data || !selected) return [];
    const ranked = data.stations.map(s => s.station);
    const rank = (station: string) => {const index = ranked.indexOf(station); return index < 0 ? Infinity : index;};
    return compareServiceAreas(data.grids, data.serviceAreas, selected.assignments)
      .filter(r => !focus || ranked.slice(0, 10).includes(r.station))
      .sort((a, b) => rank(a.station) - rank(b.station) || a.station.localeCompare(b.station));
  }, [data, selected, focus]);
  const active = rows.find(r => r.station === station) ?? rows[0];
  const overlay = useMemo<GeoJsonCollection | null>(() => {
    if (!geometry || !service || !selected || !active) return null;
    const features = geometry.features.flatMap(f => {
      const id = String(f.properties.GRID_ID);
      const mvc = selected.assignments.MVC?.[id] === active.station;
      const non = selected.assignments['Non-MVC']?.[id] === active.station;
      const zero = selected.assignments.Zero?.[id] === active.station;
      if (mapCategory === 'MVC' ? !mvc : mapCategory === 'Non-MVC' ? !non : mapCategory === 'Both' ? !mvc && !non : !mvc && !non && !zero) return [];
      const kind = mapCategory === 'Combined' ? 'Combined' : mvc && non && mapCategory === 'Both' ? 'Both' : mvc && mapCategory !== 'Non-MVC' ? 'MVC' : 'Non-MVC';
      return [{...f, properties: {Grid_ID: id, Station: active.station, Territory: kind, Scenario: selected.label}}];
    });
    return {type: 'FeatureCollection', features: [...features, ...service.features.filter(f => String(f.properties.RUN_AREA) === active.station).map(f => ({...f, properties: {Station: active.station, Territory: 'Existing', Scenario: 'Existing service area — City context'}}))]};
  }, [geometry, service, selected, active, mapCategory]);
  useEffect(() => {onOverlay(showMap ? overlay : null);}, [overlay, showMap, onOverlay]);
  if (error) return <section className="comparison-panel"><p role="alert">Could not load comparisons.</p><button onClick={() => setAttempt(n => n + 1)}>Retry comparisons</button></section>;
  if (!data) return <p role="status">Loading comparisons…</p>;
  const baseline = data.baselines[selectedFamily];
  return <section className="comparison-panel" aria-label="Comparison with existing service areas">
    <p className="small">Reference: <strong>existing service areas from City context</strong>. Compare each model’s MVC, Non-MVC and combined territory with the actual station boundary.</p>
    {workspace === 'ml' && <label>Model<select value={family} onChange={e => {setFamily(e.target.value); setRight('');}}><option>RF</option><option>XGB</option></select></label>}
    <label>Model scenario<select value={selected?.id ?? 'manual'} onChange={e => setRight(e.target.value)}>{workspace === 'manual' && !manual && <option value="manual">Current manual result — run optimizer first</option>}{choices.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></label>
    <label><input type="checkbox" checked={focus} onChange={e => setFocus(e.target.checked)}/> Focus on 10 stations with highest observed MVC density</label>
    {!selected || !active ? <p>Run the manual optimizer to compare its result, or choose a saved scenario.</p> : <>
      <div className="comparison-table"><table><caption>Station areas (km²). Combined is a union, not the sum of MVC and Non-MVC.</caption><thead><tr>{['Station','Existing','MVC','Non-MVC','Combined'].map(s => <th key={s}>{s}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={r.station} aria-selected={active.station === r.station}><td><button onClick={() => {setStation(r.station); setShowMap(true); onStationSelect(r.station);}}>{r.station}</button></td><td>{fmt(r.existing)}</td>{categories.map(c => <td key={c}>{fmt(r.areas[c].area)}</td>)}</tr>)}</tbody></table></div>
      <h3>Station {active.station}: boundary changes</h3>
      {active.existing == null ? <p className="small">No existing service-area polygon is available for this station.</p> : <div className="comparison-table"><table><caption>Change from the full existing service area (km²)</caption><thead><tr><th>Territory</th><th>Gained</th><th>Lost</th><th>Net</th></tr></thead><tbody>{categories.map(c => <tr key={c}><th scope="row">{label(c)}</th><td>{fmt(active.areas[c].gained)}</td><td>{fmt(active.areas[c].lost)}</td><td>{fmt(active.areas[c].net)}</td></tr>)}</tbody></table></div>}
      <label>Map territories<select value={mapCategory} onChange={e => setMapCategory(e.target.value)}><option value="Both">MVC and Non-MVC together</option><option>MVC</option><option>Non-MVC</option><option value="Combined">Combined (including zero-demand territory)</option></select></label>
      <label><input type="checkbox" checked={showMap} onChange={e => setShowMap(e.target.checked)}/> Show station {active.station} against its existing boundary</label>
      <p className="small comparison-legend">Dashed dark outline: existing service area. Blue: MVC; orange: Non-MVC; purple: both. Combined view: teal.</p>
      <label className="comparison-travel-toggle"><input type="checkbox" checked={showTravel} onChange={e => setShowTravel(e.target.checked)}/> Show changes in average travel times</label>
      {showTravel && <>
        <TravelTable before={baseline.stations[active.station] ?? {}} after={selected.travel.stations[active.station] ?? {}} caption={`Station ${active.station}: weighted average travel time`} />
        <TravelTable before={baseline.network} after={selected.travel.network} caption="Network-wide weighted average travel time" />
        <p className="small">Negative change means faster travel. Values are free-flow travel estimates, excluding dispatch and turnout. Station demand mixes can change; the network totals use the same demand weighting in each comparison.</p>
      </>}
      <div className="comparison-actions"><button onClick={() => {
        const lines: unknown[][] = [['Scenario','Station','Territory','Existing_km2','Model_km2','Gained_km2','Lost_km2','Net_km2']];
        for (const row of rows) for (const c of categories) lines.push([selected.label,row.station,c,fmt(row.existing),fmt(row.areas[c].area),...['gained','lost','net'].map(k => row.existing == null ? '—' : fmt(row.areas[c][k as 'gained' | 'lost' | 'net']))]);
        download('existing-service-area-comparison.csv',csv(lines),'text/csv');
      }}>Export area CSV</button><button disabled={!overlay} onClick={() => download('station-territories.geojson',JSON.stringify(overlay),'application/geo+json')}>Export map GeoJSON</button>
      {showTravel && <button onClick={() => {
        const lines: unknown[][] = [['Scenario','Station','Demand','Existing_sec','Model_sec','Change_sec','Change_percent']];
        for (const station of ['Network', ...rows.map(r => r.station)]) for (const c of categories) {
          const a = (station === 'Network' ? baseline.network : baseline.stations[station])?.[c], b = (station === 'Network' ? selected.travel.network : selected.travel.stations[station])?.[c];
          const change = a != null && b != null ? b-a : null;
          lines.push([selected.label,station,c,fmt(a),fmt(b),fmt(change),fmt(change != null && a ? 100*change/a : null)]);
        }
        download('average-travel-time-comparison.csv',csv(lines),'text/csv');
      }}>Export travel-time CSV</button>}
      {selected.id === 'manual' && manual && <button onClick={() => download('manual-allocation.json',JSON.stringify(manual),'application/json')}>Export manual result & settings</button>}</div>
    </>}
    <details><summary>How this comparison works</summary><p className="small">{data.method}</p></details>
  </section>;
}
