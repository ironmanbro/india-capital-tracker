# One-off: move the big inline blocks of index.html into files. Run from the repo root.
import re,io
h=io.open('site/index.html',encoding='utf8').read()
blocks=list(re.finditer(r'<(script|style)([^>]*)>(.*?)</\1>\n?',h,flags=re.S))
css=[];app=None;extra=[];out=h
for m in blocks:
    if m[1]=='style': css.append(m); 
    elif len(m[3])>300000: app=m
    elif len(m[3])>600: extra.append(m)
first_css=css[0].start()
def w(p,s): io.open(p,'w',encoding='utf8',newline='\n').write(s.strip('\n')+'\n')
w('site/app.css','\n'.join(m[3].strip('\n') for m in css))
w('site/app.js',app[3]); w('site/extras.js','\n'.join(m[3].strip('\n') for m in extra))
pos=0;o=[]
for m in blocks:
    r=None
    if m is css[0]: r='<link rel="stylesheet" href="/app.css">\n<link rel="preload" href="/app.js" as="script">\n'
    elif m in css: r=''
    elif m is app: r='<script src="/app.js"></script>\n'
    elif m is extra[0]: r='<script src="/extras.js"></script>\n'
    elif m in extra: r=''
    if r is None: continue
    o.append(h[pos:m.start()]); o.append(r); pos=m.end()
o.append(h[pos:]); io.open('site/index.html','w',encoding='utf8',newline='\n').write(''.join(o))
