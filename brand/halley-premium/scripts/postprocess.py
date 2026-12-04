"""Convierte bundle.html (salida de Parcel + html-inline) en manual-halley.html listo para publicar como artifact.

Quita doctype/html/head/body/meta (el artifact los agrega), deja el <title> arriba y suma las fuentes de Google Fonts,
que html-inline no puede incrustar. Uso: python3 scripts/postprocess.py (desde brand/halley-premium).
"""
import re

src = open('bundle.html', encoding='utf-8').read()
parts = re.split(r'(<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>)', src, flags=re.S)
out = []
for p in parts:
    if p.startswith('<script') or p.startswith('<style'):
        out.append(p)
        continue
    p = re.sub(r'<!DOCTYPE[^>]*>', '', p, flags=re.I)
    p = re.sub(r'</?(html|head|body)\b[^>]*>', '', p, flags=re.I)
    p = re.sub(r'<meta\b[^>]*>', '', p, flags=re.I)
    p = re.sub(r'<title>.*?</title>', '', p, flags=re.S)
    out.append(p)
body = ''.join(out).replace('<div id=root></div>', '').replace('<div id="root"></div>', '')
i = body.find('<script')
body = body[:i] + '<div id="root"></div>' + body[i:]
head = '''<title>Manual de marca Halley</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Manrope:wght@400..800&family=JetBrains+Mono:wght@400;500&display=swap">
'''
open('manual-halley.html', 'w', encoding='utf-8').write(head + body)
print('manual-halley.html', len(head + body), 'bytes')
