"""Generate offline assets from trusted sibling checkouts. Never submit compute."""
import sys, json, ast
from pathlib import Path
from subprocess import check_output
from prepare_kaggle_gpu import BATCH
root = Path(__file__).resolve().parents[2]
hunter = root.parent / 'free-route-hunter'
if check_output(['git','-C',hunter,'rev-parse','HEAD'],text=True).strip() != 'af5d03c85422e6d32672c616846b0de8cd361155':
    raise ValueError('Review the new Hunter revision before importing')
sys.path.insert(0,str(hunter))
from plugins.capability_manifest import capability_manifest
out = root/'client/public/compute'
data = capability_manifest(json.loads((hunter/'routes.json').read_text()))
(out/'routes.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
tasks = ['Write a Python function to add two integers.', 'Explain binary search in two sentences.']
for platform in ('kaggle','colab'):
    code = 'PROMPTS_JSON = '+repr(json.dumps(tasks))+'\n'+BATCH
    if platform == 'colab':
        code = code.replace('/kaggle/working/', '/content/')
    code += '\nprint("GPU-Ausgabe gespeichert: frh-results.json")\n'
    ast.parse(code)
    notebook = dict(nbformat=4,nbformat_minor=4,metadata={'kernelspec':{'name':'python3','display_name':'Python 3'}},
        cells=[dict(cell_type='markdown',metadata={},source=['Nur mit bestätigtem Gratis-GPU-Kontingent ausführen. Zwei öffentliche Testaufgaben, keine Projektdaten. GPU auswählen und Internet für den Modelldownload aktivieren.']),
        dict(cell_type='code',metadata={},execution_count=None,outputs=[],source=code.splitlines(True))])
    (out/(platform+'.ipynb')).write_text(json.dumps(notebook,indent=1,ensure_ascii=False)+'\n')
# Minimal CLI profile. No remote control, subprocess tools or paid/provider overrides.
config = json.loads((hunter/'routes.json').read_text())
config.pop('unified_proxy')
config['generator_agent'] = {'enabled':False}
config['routes']['mcp'] = []
config['routes']['api'] = []
config['fallback_chains'] = {'default_reasoning_chain':config['fallback_chains']['default_reasoning_chain']}
for route in config['routes']['llm']:
    if route['free_only'] is not True or route['cost'] != 0:
        raise ValueError('Non-free model')
    if route['endpoint'] == 'http://127.0.0.1:11434/api/chat':
        continue
    if route['endpoint'] != 'https://openrouter.ai/api/v1/chat/completions' or not (
            route['model']=='openrouter/free' or route['model'].endswith(':free')):
        raise ValueError('Unexpected endpoint or model')
(Path(__file__).parent/'hunter/routes.json').write_text(json.dumps(config,indent=2)+'\n')
