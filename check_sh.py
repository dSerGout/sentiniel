import re
p=r'C:\Users\PC\Downloads\vps-sentinel-&-backup-manager (1)\installer.sh'
lines=open(p,encoding='utf-8').read().splitlines()
for i,l in enumerate(lines,1):
    for kw in ['if','then','fi','for','while','do','done','case','esac']:
        if re.search(r'\b'+kw+r'\b',l):
            print(f'{i:4d}: {kw:6s} {l.strip()[:90]}')
PYEOF
