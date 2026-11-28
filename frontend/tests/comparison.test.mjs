import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { compareServiceAreas, summarizeTravel } from '../src/comparison.ts';

test('actual service polygon includes territory with no category allocation and partial grid intersections', () => {
  const grids = [{id:'a',area:2,overlaps:{'111':0.5}}, {id:'b',area:3,overlaps:{'111':1}}];
  const rows = compareServiceAreas(grids, {'111':10}, {MVC:{a:'111'},'Non-MVC':{a:'111',b:'111'}});
  const row = rows[0];
  assert.equal(row.existing,10);
  assert.deepEqual(row.areas.MVC,{area:2,retained:0.5,gained:1.5,lost:9.5,net:-8});
  assert.equal(row.areas.Combined.area,5);
  assert.equal(row.areas.Combined.retained,1.5);
});
test('station without an existing polygon is marked unavailable, not zero baseline', () => {
  const rows = compareServiceAreas([{id:'a',area:2}], {}, {MVC:{a:'144'}});
  assert.equal(rows[0].existing,null);
});
test('overall travel weights demand rather than averaging category means; zero demand is omitted', () => {
  const result = summarizeTravel([{station:'111',category:'MVC',weight:1,time:100}, {station:'111',category:'Non-MVC',weight:3,time:200}, {station:'111',category:'Zero',weight:100,time:1000}]);
  assert.equal(result.network.Combined,175);
  assert.equal(result.stations['111'].Combined,175);
  assert.equal(result.network.MVC,100);
  assert.equal(result.network['Non-MVC'],200);
});

test('combined territory deduplicates categories and includes zero-demand grids', () => {
  const [row] = compareServiceAreas([{id:'a',area:2}, {id:'b',area:3}], {'111':10}, {
    MVC:{a:'111'}, 'Non-MVC':{a:'111'}, Zero:{b:'111'}
  });
  assert.equal(row.areas.MVC.area,2);
  assert.equal(row.areas['Non-MVC'].area,2);
  assert.equal(row.areas.Combined.area,5);
});

test('all revised scenarios have finite areas and consistent gains and losses', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../public/layers/comparison.json',import.meta.url)));
  assert.equal(data.scenarios.length,12);
  assert.equal(new Set(data.grids.map(g=>g.id)).size,4292);
  assert.ok(data.grids.every(g=>Number.isFinite(g.area)&&g.area>0));
  for (const scenario of data.scenarios) {
    const rows = compareServiceAreas(data.grids,data.serviceAreas,scenario.assignments);
    assert.ok(rows.length>0);
    for (const row of rows) for (const category of ['MVC','Non-MVC','Combined']) {
      const area = row.areas[category];
      assert.ok(Object.values(area).every(Number.isFinite));
      assert.ok(area.retained <= area.area + 1e-8);
      if (row.existing != null) {
        assert.ok(area.retained <= row.existing + 1e-8);
        assert.ok(Math.abs(area.gained - area.lost - area.net) < 1e-8);
      }
    }
  }
});
