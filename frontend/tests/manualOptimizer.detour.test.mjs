import assert from 'node:assert/strict';
import GLPK from 'glpk.js/node';
import {solveManualInputs} from '../src/manualOptimizer.ts';
const settings={mvcLower:0,mvcUpper:1.3,nonMvcLower:0,nonMvcUpper:1.3,maxPaths:250};
const geometry={type:'FeatureCollection',features:['m','n','z'].map(GRID_ID=>({type:'Feature',geometry:null,properties:{GRID_ID}}))};
const od=['m','n','z'].map(g=>[g,[['111',100],['335',1000]]]);
const inputs={schemaVersion:2,mvcDemandStats:[['m',1,10,10,1]],nonMvcDemandStats:[['n',1,10,10,1]],mvcODByGrid:od,nonMvcODByGrid:od,mvcCapacity:[['111',100],['335',100]],nonMvcCapacity:[['111',100],['335',100]],mvcPaths250:[['335','m',250]],mvcPaths500:[['335','m',500]],zeroWorkloadSec:1};
const result=await solveManualInputs(inputs,geometry,{mvcTime:0,mvcPaths:1,nonMvcTime:0},settings,await GLPK());
assert.equal(result.mvcGeojson.features[0].properties.Allocated_Station,'111','Path-only weights must not bypass the detour limit');
assert.ok([...result.mvcGeojson.features,...result.nonMvcGeojson.features].every(f=>f.properties.FreeFlow_Time_sec<=400));
assert.equal(result.diagnostics.allocationRevision.detourLimitSec,300);
const blocked=structuredClone(inputs);blocked.mvcCapacity=[['111',1],['335',100]];
const blockedSolver=await GLPK();
await assert.rejects(()=>solveManualInputs(blocked,geometry,{mvcTime:.6,mvcPaths:.2,nonMvcTime:.2},settings,blockedSolver),/five minutes/);
console.log('Passed: path-only objective cannot bypass detour limit; zero grids remain nearby; insufficient nearby workload capacity fails explicitly.');

const comparisonSolver=await GLPK();
const weakIncumbent={...comparisonSolver,solve:async lp=>{
 const worst=lp.objective.vars.reduce((a,b)=>a.coef>b.coef?a:b);
 return {result:{status:comparisonSolver.GLP_FEAS,z:worst.coef,vars:{[worst.name]:1}}};
}};
const nearby=structuredClone(inputs);nearby.mvcODByGrid=nearby.nonMvcODByGrid=['m','n'].map(g=>[g,[['111',100],['335',200]]]);
const best=await solveManualInputs(nearby,{...geometry,features:geometry.features.slice(0,2)},{mvcTime:.8,mvcPaths:0,nonMvcTime:.2},settings,weakIncumbent);
assert.ok([...best.mvcGeojson.features,...best.nonMvcGeojson.features].every(f=>f.properties.Allocated_Station==='111'));
assert.equal(best.diagnostics.solver.heuristicFallback,true);
console.log('Passed: a worse feasible solver incumbent cannot replace a better capacity-checked fallback.');
