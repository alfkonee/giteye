"""Regenerate the design atlas with Python 3: python3 source/render.py."""
from pathlib import Path
from html import escape as esc
from itertools import groupby
import json
from xml.etree import ElementTree
from workspace import PAGES as workspace
from repository import PAGES as repository
from review import PAGES as review
from application import PAGES as application

ROOT = Path(__file__).resolve().parents[1]
PAGES = [*workspace, *repository, *review, *application]
INK, QUIET, EDGE, PAPER, PLUM, GREEN = '#252b28','#5d665e','#d9dcd3','#fbfaf6','#684a64','#345c48'

ACTION_TONES = {
    'fetch': ('#deedf6', '#254e69'),
    'local': ('#e0eddf', '#31523c'),
    'integrate': ('#f7ebc8', '#684d12'),
    'publish': ('#f6ddcd', '#753d20'),
    'destructive': ('#923c41', '#ffffff'),
}

class Canvas:
    def __init__(self,dense=False):
        self.parts=[];self.dense=dense;self.vertical_scale=1
    def add(self,v): self.parts.append(v)
    def rect(self,x,y,w,h,fill,r=0): self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{fill}" rx="{r}"/>')
    def line(self,x1,y1,x2,y2,color=EDGE,width=1): self.path(f'M{x1} {y1}L{x2} {y2}',color,width)
    def path(self,d,color,width=2): self.add(f'<path d="{d}" stroke="{color}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round" fill="none"/>')
    def dot(self,x,y,r,color): self.add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>')
    def text(self,x,y,text,size=13,color=INK,weight=400,mono=False):
        font='DejaVu Sans Mono' if mono else 'DejaVu Sans'
        # Tighten vertical spacing without distorting text in compact panels.
        restore=f' transform="translate(0 {y}) scale(1 {1/self.vertical_scale}) translate(0 {-y})"' if self.vertical_scale!=1 else ''
        self.add(f'<text x="{x}" y="{y}"{restore} fill="{color}" font-family="{font}" font-size="{size}" font-weight="{weight}">{esc(str(text))}</text>')
    def pill(self,x,y,label,fill='#e8ebe3',color=GREEN):
        w=len(label)*7.3+16; self.rect(x,y,w,21,fill,5); self.text(x+8,y+15,label,11,color,600); return w
    def button(self,x,y,label,primary=False,*,tone=None):
        bg,fg=ACTION_TONES[tone] if tone else ((GREEN,'#ffffff') if primary else ('#e9eae3',INK))
        w=len(label)*7.5+20; self.rect(x,y,w,25,bg,6); self.text(x+10,y+17,label,12,fg,600); return w
    def table(self,x,y,width,headers,rows,widths,selected=0):
        self.rect(x,y,width,25,'#eeefe9',4)
        def cells(vals,base,header):
            xx=x
            for v,w in zip(vals,widths):
                self.add(f'<svg x="{xx+6}" y="{base-16}" width="{max(1,w-10)}" height="22" overflow="hidden">');self.text(0,16,str(v),10.5 if header else 12,QUIET if header else INK,600 if header else 400);self.add('</svg>');xx+=w
        cells(headers,y+17,True)
        for i,row in enumerate(rows):
            yy=y+25+29*i
            if i==selected:self.rect(x,yy,width,29,'#e9e4ea',3);self.rect(x,yy+4,3,21,PLUM,1)
            cells(row,yy+19,False);self.line(x,yy+29,x+width,yy+29)

def space_mark(c,i,x,y):
    d=('M2 10Q10 0 18 10Q10 20 2 10Z','M2 16L9 4l4 7 2-3 4 8Z','M2 13l5-8h6l5 8-5 4H7Z')[i]
    c.add(f'<g transform="translate({x} {y})">');c.path(d,'#ffffff',1.6)
    if i==0:c.dot(10,10,2.5,'#ffffff')
    if i==2:c.path('M7 5l6 12M13 5l-6 12','#ffffff',1)
    c.add('</g>')

RAIL_ACCENT = '#ded6e8'

def chevron(c,x,y,expanded=False):
    c.path(f'M{x} {y}l3 3 3-3' if expanded else f'M{x} {y-3}l3 3-3 3',QUIET,1.3)

def repo_space(c,compact):
    if not compact:
        c.rect(15,14,26,26,PLUM,8);space_mark(c,0,18,17)
        c.text(50,31,'GitEye',14,INK,650);chevron(c,129,26,True)
        c.path('M158 22l-4 4 4 4',QUIET,1.4)
        c.rect(13,52,155,28,'#f3edf1',7);c.text(23,70,'Search commands…',11,QUIET)
        c.text(16,562,'REPOSITORIES',10,QUIET,650,True)
    else:
        c.path('M25 19l4 4-4 4',QUIET,1.4)
    c.rect(8,497 if compact else 572,46 if compact else 162,142 if compact else 65,'#e9e4ea',10)
    for i,(name,color) in enumerate([('GitEye',PLUM),('Atlas','#546a5d'),('Studio','#6c6880')]):
        x=16 if compact else 19+53*i;y=506+45*i if compact else 579
        c.add(f'<g><title>{name} repository space{" (current)" if not i else ""}</title>');c.rect(x,y,30,30,color,10);space_mark(c,i,x+5,y+5)
        if not compact:c.text(x-2,y+44,name,10,INK,650 if i==0 else 400)
        if not i:c.rect(x+9,y+(33 if compact else 48),12,3,INK,1.5)
        c.add('</g>')

def page(p,dense=False):
    c=Canvas(dense); glob=p.get('global_page',False); compact=p['id'] in ('changes','compare-range','file-inspect'); inset=118 if compact else 0
    width=1176-inset
    c.add(f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="648" viewBox="0 0 {width} 648" role="img">');c.add(f'<title>{esc(p["title"])}</title><desc>{esc(p["description"])} Static illustration; use the atlas controls outside this frame to navigate.</desc>');c.add(f'<defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="{RAIL_ACCENT}"/><stop offset="1" stop-color="#e8e0ed"/></linearGradient></defs>');c.rect(0,0,width,648,PAPER);c.rect(0,0,181-inset,648,'url(#wash)')
    # Cut only the upper paper corners into the chrome accent; keep data rows square.
    left=181-inset; r=16
    c.add(f'<path fill="{RAIL_ACCENT}" d="M{left} 0h{r}a{r} {r} 0 0 0 -{r} {r}z M{width} 0h-{r}a{r} {r} 0 0 1 {r} {r}z"/>')
    if glob:
        c.text(16,27,'APPLICATION',10,QUIET,700,True)
        c.rect(13,43,155,28,'#f3edf1',7);c.text(23,61,'Search commands…',11,QUIET)
    else:repo_space(c,compact)
    act='graph' if p['id'] in ('history','ref-history','commit-detail','focus-ancestry','compare-range') else p['id'] if p['id'] in ('tags','remotes') else 'branches' if p['id'] in ('branches','branches-grid') else {'Workspace':'changes','Repository':'tools','Review & operations':'review'}.get(p['group'])
    row_h=25 if dense else 29
    def nav_row(y,label,key,icon):
        active=key==act
        if active:
            c.rect(10,y,43 if compact else 159,row_h-2,'#f3edf1',7)
            c.rect(10,y+7,2,row_h-16,PLUM,1)
        c.text(25 if compact else 24,y+17,icon,14,PLUM)
        if not compact:c.text(45,y+17,label,11.5,INK,600 if active else 400)
    if not glob:
        if compact:
            for i,(label,key,icon) in enumerate([('History','graph','⌁'),('Changes','changes','±'),('Branches','branches','⑂'),('Repository tools','tools','≡'),('Review & ops','review','◇')]):
                nav_row(46+row_h*i,label,key,icon)
        else:
            y=103
            for group,rows in [('Core Git',[('History','graph','⌁'),('Changes','changes','±'),('Branches','branches','⑂'),('Tags','tags','◇'),('Remotes','remotes','⇄')]),('Repository',[('Repository tools','tools','≡'),('Review & ops','review','◇')])]:
                chevron(c,17,y-4,True);c.text(32,y,group,10.5,QUIET,600);y+=10
                for label,key,icon in rows:
                    nav_row(y,label,key,icon);y+=row_h
                y+=22
            chevron(c,17,y-4);c.text(32,y,'More tools',10.5,QUIET,600)
    for i,label in enumerate(['Repo Hub','Activity','Settings'] if glob else []):
        y=96+i*row_h
        selected=label.lower() in p['title'].lower()
        if selected:c.rect(10,y-19,159,row_h-2,'#f3edf1',7);c.rect(10,y-12,2,row_h-16,PLUM,1)
        c.text(21,y,['▦','≋','⊙'][i],16,QUIET);c.text(43,y,label,12,INK,600 if selected else 400)
    c.add(f'<g transform="translate({-inset} 0)">')
    location='APPLICATION' if glob else 'REPOSITORY ACTIONS'
    c.text(198,32,location,12,GREEN,600,True)
    if glob:
        c.text(1112,31,'•••',13,INK,600)
    else:
        x=716
        for label,tone in [('Commit…','local'),('Stash…','local'),('Fetch','fetch'),('Pull','integrate'),('Push','publish'),('Sync','publish')]:
            if label=='Fetch':
                c.line(x+3,17,x+3,34);x+=12
            x+=c.button(x,13,label,tone=tone)+5
        c.button(x,13,'···')
    title_y=69 if dense else 75
    c.line(182,47,1169,47);c.text(198,title_y,p['title'],18,INK,650);c.text(1010,title_y,p['group'],11,QUIET);c.line(197,title_y+13,1157,title_y+13)
    # History draws its DAG at the chosen row height; never scale its nodes.
    c.vertical_scale=.84 if dense and p['id']!='history' else 1
    c.add(f'<g transform="translate(197 {title_y+20}) scale(1 {c.vertical_scale})">');p['draw'](c);c.add('</g>');c.vertical_scale=1
    c.line(182,611,1169,611);c.dot(201,625,3.5,'#758b76');c.text(212,630,'Local workspace' if not glob else 'GitEye desktop',11,QUIET);c.text(1023,630,'›_  Command log',11,QUIET,500,True);c.add('</g></svg>');return ''.join(c.parts)

# SVG fragments allow the gallery and full-size links to theme the same artwork.
def dark_styles():
    rules=[]
    def recolor(selector,prop,pairs):
        for target,sources in pairs.items():
            selectors=','.join(f':root:target {selector}[{prop}="{source}"]' for source in sources.split())
            rules.append(f'{selectors}{{{prop}:{target}}}')
    recolor('rect','fill',{
        '#202327':PAPER,'#292d31':'#ffffff #f6f6f0 #f2f2ed #f1f2ec #f0f1eb #eeefe9 #ecece5 #eceee7 #e9eae3 #e5e6de',
        '#32383a':'#dfe3d8 #e4e7df #e9e7e2','#2d3934':'#e1e7dc #e1ecde #e4e9de #e5ece2 #e7ecdf #e8ebe3 #c4d6bd',
        '#443849':'#dfd3df #e8e2e7 #e8e3e9 #e9e4ea #eae4ea #eae9ee #ebe5eb #ece4eb #ede6ed #eee4ee #f3edf1',
        '#44392d':'#eee3d7 #eee6d8 #eee6de #f3e9d7 #f3eae3 #f3eddd','#472f33':'#f4e1dc #f0e5e6 #ece2de',
        '#253e51':'#deedf6','#254337':'#e0eddf','#473d24':'#f7ebc8','#50362a':'#f6ddcd','#bdccd0':INK})
    recolor('text','fill',{'#eeefec':'#252b28 #282e2a #28302b','#bcc3be':'#59635b #5d665e #757c72 #777d73 #788077','#a1d9b9':'#31523c #345c48','#dcb8d9':PLUM,'#a9d8fc':'#254e69','#efd28e':'#684d12 #725839 #866b43','#ffc2a0':'#753d20','#f4aba8':'#843e36 #965b50'})
    recolor('stop','stop-color',{'#39313f':RAIL_ACCENT,'#352e3c':'#e8e0ed'})
    recolor('path','fill',{'#39313f':RAIL_ACCENT})
    recolor('path','stroke',{'#40464a':EDGE,'#bcc3be':QUIET,'#65746a':'#bdcbbb','#a1d9b9':GREEN})
    recolor('circle','fill',{'#202327':PAPER,'#abdcbc':GREEN,'#dcb8d9':PLUM,'#657269':'#c9cdc3 #e5ece2'})
    recolor('circle','stroke',{'#202327':PAPER})
    return '<style>'+''.join(rules)+'</style>'

def render():
    assert len({p['id'] for p in PAGES})==len(PAGES)
    screens=ROOT/'screens';(screens/'compact').mkdir(parents=True,exist_ok=True)
    nav=[]; metadata=[]
    styles=dark_styles()
    for group,pages in groupby(PAGES,key=lambda p:p['group']):
        nav.append(f'<details open><summary>{esc(group)}</summary>')
        for p in pages:
            for dense,folder in [(False,screens),(True,screens/'compact')]:
                raw=page(p,dense).replace('<svg ', '<svg id="dark" ',1).replace('<defs>',styles+'<defs>',1);ElementTree.fromstring(raw);(folder/(p['id']+'.svg')).write_text(raw)
            nav.append(f'<a href="#{p["id"]}" data-id="{p["id"]}">{esc(p["title"])}</a>');metadata.append({**{k:p[k] for k in ('id','title','description','source')},'global_page':p.get('global_page',False),'collapsed_rail':p['id'] in ('changes','compare-range','file-inspect')});assert (ROOT.parents[2]/p['source']).exists(),p['source']
        nav.append('</details>')
    # Resolve the same token into the gallery header and the standalone rail artwork.
    template=(ROOT/'source/gallery.html').read_text().replace('@@RAIL_ACCENT@@',RAIL_ACCENT);(ROOT/'index.html').write_text(template.replace('@@NAV@@',''.join(nav)).replace('@@DATA@@',json.dumps(metadata).replace('</','<\\/'))); (ROOT/'pages.md').write_text('# Quiet Workspace · screen index\n\nEach link opens a standalone vector image. Source paths identify the current feature, not a proposed implementation.\n\n'+ '\n'.join('## '+group+'\n\n'+'\n'.join('- ['+p['title']+'](screens/'+p['id']+'.svg) — '+p['description']+' `'+p['source']+'`' for p in pages)+'\n' for group,pages in groupby(PAGES,key=lambda p:p['group'])));print(f'Rendered {len(PAGES)} source-linked screens.')
if __name__=='__main__':render()
