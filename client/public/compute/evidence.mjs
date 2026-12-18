export function inspectGPU(d){
  if(typeof d?.device!=='string'|| !d.device.trim() || !/^cuda:[0-9]+$/.test(d.model_device)
    ||typeof d.cuda!=='string'||!d.cuda.trim()||!Number.isSafeInteger(d.peak_gpu_bytes)||d.peak_gpu_bytes<=0
    ||d.model!=='Qwen/Qwen2.5-Coder-1.5B-Instruct'||d.revision!=='71754d9e15bcc0c2223ad2854682b4ea58fd6f66'
    ||d.passes!==2||!Array.isArray(d.results)||d.results.length!==2
    ||!d.results.every(r=>typeof r?.output==='string'&&r.output.trim())) throw Error('Unvollständige GPU-Daten');
  return d.device+' · CUDA '+d.cuda+' · '+Math.ceil(d.peak_gpu_bytes/1048576)+' MiB · 2 Ausgaben. Dateiformat gültig, Herkunft ungeprüft.';
}
