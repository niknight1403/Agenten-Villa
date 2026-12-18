import {inspectGPU} from './evidence.mjs';
const el=id=>document.getElementById(id);
let revision=0;
el('gpu').onchange=async e=>{
  const seq=++revision;
  try{
    const file=e.target.files[0];
    if(!file||file.size>100000) throw Error();
    const report=inspectGPU(JSON.parse(await file.text()));
    if(seq===revision)el('report').textContent=report;
  }catch{if(seq===revision)el('report').textContent='Kein gültiger Nachweis. Nur frh-results.json bis 100 kB.'}
};
fetch('/api/health',{cache:'no-store'}).then(r=>r.json()).then(h=>{
  el('gateway').textContent=h.freeRouteHunter?'Gateway-Status · '+h.freeRouteHunter.status:'Live-Gateway nicht konfiguriert. Lokaler Katalog verfügbar.';
}).catch(()=>el('gateway').textContent='Gateway-Status unbekannt.');
fetch('./routes.json').then(r=>r.json()).then(data=>{
  const render=()=>{
    const q=el('query').value.trim().toLowerCase();
    const matches=data.routes.filter(r=>r.free_only===true&&r.cost===0&&[r.id,r.label,r.kind,...r.capabilities].join(' ').toLowerCase().includes(q));
    el('count').textContent=matches.length+' Treffer · Version '+data.catalog_version;
    el('routes').replaceChildren(...matches.map(r=>{
      const li=document.createElement('li');
      li.textContent=r.label+' · '+r.capabilities.join(', ');
      return li;
    }));
  };
  el('query').oninput=render;render();
}).catch(()=>el('count').textContent='Katalog nicht verfügbar');
