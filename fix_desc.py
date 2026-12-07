import re
base = r'C:\Users\PC\Downloads\vps-sentinel-&-backup-manager (1)'

# package.json description
p = f'{base}\\package.json'
s = open(p, encoding='utf-8').read()
s = s.replace('"description": "Sentiniel Webpanel - Server Panel: self-hosted Linux VPS control panel', '"description": "Sentiniel — self-hosted Linux VPS control panel')
open(p, 'w', encoding='utf-8').write(s)
print('package.json desc done')

# index.html descriptions
p = f'{base}\\index.html'
s = open(p, encoding='utf-8').read()
s = s.replace('content="Sentiniel Webpanel - Server Panel: self-hosted Linux VPS control panel', 'content="Sentiniel — self-hosted Linux VPS control panel')
open(p, 'w', encoding='utf-8').write(s)
print('index.html desc done')

# metadata.json description
p = f'{base}\\metadata.json'
s = open(p, encoding='utf-8').read()
s = s.replace('"description": "Sentiniel Webpanel - Server Panel: панель управления VPS', '"description": "Sentiniel — панель управления VPS')
open(p, 'w', encoding='utf-8').write(s)
print('metadata.json desc done')

print('DESCRIPTIONS DONE')
PYEOF
