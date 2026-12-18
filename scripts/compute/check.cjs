const {main}=require('./toolsmith.cjs');
const catalog=require('../../client/public/compute/routes.json');
const checks=['inventory','json-check'];
if(require('node:fs').existsSync('.git')) checks.push('git-check');
for(const id of checks){
  const report=main([id,'.']);
  if(!report.ok || report.skipped) throw Error('Toolsmith: '+id);
  console.log('Werkzeug-Schmiede OK',id);
}
if(catalog.live_verified!==false || catalog.policy!=='STRICT_FREE_ONLY' ||
 !catalog.routes.length || !catalog.routes.every(r=>r.free_only===true && r.cost===0 && r.execution==='cli_only')) throw Error('Unsafe route catalog');
