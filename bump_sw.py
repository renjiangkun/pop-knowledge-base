import io, re, datetime
import os
p = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'sw.js')
s = io.open(p, encoding='utf-8').read()
v = 'pop-kb-' + datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
s2 = re.sub(r'const SW_BUILD = "[^"]+";', 'const SW_BUILD = "' + v + '";', s, count=1)
io.open(p, 'w', encoding='utf-8').write(s2)
print('SW_BUILD ->', v)
