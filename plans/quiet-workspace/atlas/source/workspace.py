import json
import subprocess
from functools import lru_cache
from pathlib import Path

PLUM, GREEN, MUTED, LINE = '#684a64','#345c48','#59635b','#d9dcd3'
COMMITS=[('a7f32bc','Quiet the workspace header','Mira','12 min'),('934bc10','Keep repository actions in reach','Mira','36 min'),('b60fd27','Align remote counters','Leo','1 hr'),('bec28ad','Fix branch tracking hint','Leo','2 hr'),('3ce2c14','Refresh toolbar snapshots','Leo','2 hr'),('08ebac2','Restore focus to the graph','Ari','Yesterday'),('9a0cd4f','Merge branch “worktree-list”','Mira','Yesterday'),('a3d9bf1','Track locked worktrees','Ari','Yesterday'),('de016ca','Sort linked paths by name','Ari','Tue'),('57c0f32','Remove stale selection','Leo','Tue'),('588d340','Describe branch divergence','Mira','Tue'),('a0b8b13','Show tag annotations','Mira','Mon'),('a2213dd','Release candidate notes','Leo','Mon')]
COMMITS += [('831ac94','Keep upstream labels stable','Leo','Mon'),('7e2a911','Add the command strip','Mira','Sun'),('bb276a1','Read repository metadata','Ari','Sun'),('629e270','Initialize the workspace','Mira','Sat'),('529b7c0','Create the project','Mira','Sat')]

@lru_cache(maxsize=1)
def graph_layout():
    # Two diverged tips and a later two-parent merge, in display order.
    parents={1:[5],4:[5],6:[9,7],8:[9]}
    dag=[dict(hash=row[0],parents=[COMMITS[j][0] for j in parents.get(i,[i+1] if i+1<len(COMMITS) else [])]) for i,row in enumerate(COMMITS)]
    return json.loads(subprocess.check_output(['bun',str(Path(__file__).with_name('graph-layout.ts'))],input=json.dumps(dag),text=True))

def graph_cell(c,index,y,h,focus=None):
    layout=graph_layout();xs=layout['xs'];top=y-h/2;bottom=y+h/2
    sha=COMMITS[max(0,index)][0];g=layout['rows'][sha];x=xs[g['commitLane']];color=g['color'];paper='#fbfaf6'
    def edge(path,color,opacity=1,dash=''):
        c.add(f'<path d="{path}" fill="none" stroke="{color}" stroke-width="1.6" stroke-linecap="round" opacity="{opacity}" {dash}/>')
    def opacity(sources,normal=1):return normal if focus is None or any(s in focus for s in sources) else .16
    if index<0:
        edge(f'M{x} {y}V{bottom}',color,opacity([]),'stroke-dasharray="2 2"')
        c.add(f'<circle cx="{x}" cy="{y}" r="3.75" fill="{paper}" stroke="{color}" stroke-width="1.6" stroke-dasharray="2 1.5" opacity="{1 if focus is None else .35}"/>');return
    for conn in g['passthroughConnections']:
        a,b=xs[conn['fromLane']],xs[conn['toLane']]
        edge(f'M{a} {top}C{a} {y-h*.075} {b} {y+h*.075} {b} {bottom}',conn['color'],opacity(conn['sourceHashes'],.9))
    for conn in g['parentConnections']:
        b=xs[conn['toLane']];cy=y+h*.22
        edge(f'M{x} {y}C{x} {cy} {b} {cy} {b} {bottom}',conn['color'],opacity(conn['sourceHashes']))
    if g['hasCommitLineBefore'] or index==0:edge(f'M{x} {top}V{y}',color,opacity(g['incomingSourceHashes']))
    c.add(f'<circle cx="{x}" cy="{y}" r="{4 if index in (0,2) else 3.25}" fill="{color}" stroke="{paper}" stroke-width="1.75" opacity="{1 if focus is None or sha in focus else .35}"/>');c.dot(x,y,1.75 if index==0 else 1.5,paper)
def cap(c,x,y,s):c.text(x,y,s.upper(),10.5,MUTED,650,True)
def meta(c,x,y,k,v):c.text(x,y,k,12,MUTED);c.text(x+82,y,v,12,'#28302b',500,True)
def hunk(c,x,y,w,header,rows):
    c.rect(x,y,w,25,'#eae9ee',4);c.text(x+8,y+17,header,11,PLUM,500,True)
    for n,(lineno,code) in enumerate(rows):
        yy=y+25+n*22; add=code.startswith('+'); rem=code.startswith('−');c.rect(x,yy,w,22,'#e1ecde' if add else '#f4e1dc' if rem else '#f6f6f0');c.text(x+9,yy+15,lineno,11,MUTED,400,True);c.text(x+68,yy+15,code,12,GREEN if add else '#843e36' if rem else '#282e2a',400,True)
def history(c):
    c.pill(0,3,'feat/quiet-shell');c.text(140,18,'2 ahead · 3 behind',12,PLUM,600);c.button(278,2,'Upstream tip');c.button(394,2,'Merge base');c.line(650,0,650,508)
    c.rect(0,38,637,24,'#eceee7',4)
    for x,v in [(8,'LANES'),(78,'SUBJECT'),(409,'COMMIT'),(500,'AUTHOR'),(570,'WHEN')]:cap(c,x,54,v)
    h=22 if c.dense else graph_layout()['height']; rows=[('','Working tree  ·  3 changed paths','',''),*COMMITS];y=lambda n:62+h*(n+.5)
    c.rect(0,y(1)-h/2,637,h,'#eae4ea',5);c.rect(0,y(1)-h/2+3,3,h-6,PLUM,1)
    for i,(sha,subject,author,when) in enumerate(rows):
        yy=y(i)
        if yy+h/2>510:break
        graph_cell(c,i-1,yy,h);c.text(78,yy+4,subject,12.5,weight=600 if i==1 else 400);c.text(409,yy+4,sha,11.5,MUTED,400,True);c.text(500,yy+4,author,12);c.text(570,yy+4,when,11,MUTED);c.line(70,yy+h/2,637,yy+h/2)
    cap(c,671,18,'Selected commit');c.text(671,49,'Quiet the workspace header',16,weight=650);c.pill(671,62,'HEAD');c.pill(728,62,'feat/quiet-shell','#ede6ed',PLUM);meta(c,671,120,'Commit','a7f32bc');meta(c,671,147,'Parent','934bc10');meta(c,671,174,'Author','Mira Chen');c.line(670,194,950,194);cap(c,671,220,'Files  /  2');c.table(671,234,278,['STATUS','PATH'],[['M','AppChrome.tsx'],['M','Toolbar.tsx']],[63,215]);c.button(671,333,'Inspect diff');c.button(791,333,'Actions  …');c.text(671,405,'Selection inspects the commit.',12,MUTED);c.text(671,425,'HEAD stays on feat/quiet-shell.',12,MUTED)
def changes(c):
    c.line(318,0,318,509);c.button(0,2,'List');c.text(63,19,'Tree',12,MUTED);c.button(204,2,'Columns');cap(c,0,58,'Unstaged   /   2');c.table(0,70,305,['','PATH','INDEX'],[['M','AppChrome.tsx','Partial'],['M','index.css','—']],[26,172,107]);cap(c,0,200,'Staged   /   2');c.table(0,214,305,['','PATH','INDEX'],[['M','AppChrome.tsx','Partial'],['M','Toolbar.tsx','Staged']],[26,172,107],-1);cap(c,0,342,'Commit message');c.rect(0,355,305,54,'#f0f1eb',6);c.text(10,376,'Quiet the toolbar actions',13);c.text(10,395,'Commit to feat/quiet-shell',11,MUTED);c.text(0,430,'Generate with AI',12,GREEN);c.text(165,430,'□  Amend HEAD',12);c.button(0,448,'Commit 2 staged files',True)
    c.text(334,20,'AppChrome.tsx',15,weight=650);c.text(334,43,'Unstaged   /   index → working tree',12,MUTED);c.button(744,2,'Discard…');c.button(835,2,'Stage hunk',True);c.text(334,76,'Diff     ·     Blame     ·     File history',12,GREEN,600);c.text(814,76,'Hunk 1 of 2   ‹  ›',12,MUTED);hunk(c,334,91,617,'@@ −18,5 +18,6 @@  function Header()', [('18 18','  return ('),('19   ','−   <Toolbar dense />'),('   19','+   <CommandBar />'),('   20','+   <RepoActions />'),('20 21','  );'),('21 22','}')]);hunk(c,334,280,617,'@@ −49,4 +50,4 @@  function RepoActions()', [('49 50','  <nav>'),('50   ','−   <FetchButton compact />'),('   51','+   <FetchButton />'),('51 52','  </nav>')]);c.text(334,459,'Hunk actions affect this file, not the entire working tree.',12,MUTED)
def ref_history(c):
    cap(c,0,20,'Reachable from');c.pill(109,4,'origin/main');c.text(0,56,'Single-ref history',15,weight=650);c.text(0,80,'Select a commit to locate it in the main graph. Escape closes this view.',13,MUTED);rows=[(sha,msg,name,when) for sha,msg,name,when in COMMITS[2:]];c.table(0,102,950,['COMMIT','SUBJECT','AUTHOR','WHEN'],rows,[120,536,140,154],2);c.button(0,459,'Load more');c.button(837,459,'Close history')
def commit_detail(c):
    c.pill(0,3,'a7f32bc');c.text(88,19,'Quiet the workspace header',15,weight=650);c.text(0,49,'Mira Chen    ·    parent 934bc10    ·    HEAD → feat/quiet-shell',12,MUTED);c.line(0,65,950,65);cap(c,0,91,'Changed files');c.table(0,103,260,['STATUS','PATH'],[['M','AppChrome.tsx'],['M','Toolbar.tsx']],[60,200]);c.text(0,230,'Tree   /   List',12,GREEN);c.line(277,77,277,501);c.text(294,92,'src/components/layout/AppChrome.tsx',14,weight=600);c.text(294,122,'Diff     ·     Blame     ·     File history',12,GREEN,600);hunk(c,294,144,656,'@@ −18,5 +18,5 @@  function Header()', [('18 18','  const repo = useActiveRepo();'),('19 19','  return ('),('20   ','−   <Toolbar repo={repo} verbose />'),('   20','+   <Toolbar repo={repo} />'),('21 21','  );'),('22 22','}')]);cap(c,294,367,'Commit actions');c.text(294,397,'Cherry-pick   ·   Revert   ·   New branch   ·   Tag   ·   Focus ancestry',13);c.text(294,425,'Integration and reset actions open their own target-specific previews.',12,MUTED)
def file_inspect(c):
    c.text(0,22,'src/components/layout/AppChrome.tsx',15,weight=600);c.pill(0,37,'Blame');c.text(86,52,'Diff     ·     File history',12,MUTED);lines=['import { Toolbar } from "./Toolbar";','','export function Header() {','  const repo = useActiveRepo();','  const branch = repo.currentBranch;','  return (','    <Toolbar','      branch={branch}','      repo={repo}','    />','  );','}'];c.table(0,82,950,['REVISION','AUTHOR','LINE','CONTENTS'],[[['934bc10','08ebac2','a7f32bc'][i%3],['Mira','Ari','Mira'][i%3],str(12+i),s] for i,s in enumerate(lines)],[112,134,60,644],6);c.text(0,490,'File history lists revisions for this path; blame attributes each line.',12,MUTED)
def ignore(c):
    c.text(0,23,'Ignore path',15,weight=650);c.pill(114,6,'File');c.text(0,51,'fixtures/local.env',13,PLUM,500,True);c.line(0,66,952,66);cap(c,0,96,'Pattern');options=[('◉  Exact path','/fixtures/local.env'),('○  File name','local.env'),('○  Extension','*.env'),('○  Custom pattern','Enter a gitignore pattern')];
    for i,(a,b) in enumerate(options):
        yy=111+44*i;c.rect(0,yy,436,38,'#e8e3e9' if i==0 else '#f1f2ec',5);c.text(12,yy+23,a,13);c.text(190,yy+23,b,12,MUTED,400,True)
    c.line(457,80,457,458);cap(c,477,96,'Where to save');c.button(477,112,'.gitignore',True);c.button(591,112,'.git/info/exclude');c.text(477,168,'Shared repository rule; commit the change to share it.',13);cap(c,477,225,'Tracked files');c.text(477,254,'◉  Add rules only',14,weight=600);c.text(477,284,'○  Also stop tracking this exact file',13);c.rect(477,312,474,75,'#f3e9d7',7);c.text(491,337,'This file is already tracked.',13,weight=600);c.text(491,363,'A rule alone will not hide modifications.',12);c.button(477,416,'Cancel');c.button(563,416,'Add rule',True)
PAGES=[]
def add(id,title,src,desc,draw): PAGES.append(dict(id=id,title=title,group='Workspace',source='src/components/'+src,description=desc,draw=draw))
add('history','History','commit-history/CommitHistory.tsx','Current GitEye lanes with the selected commit and tracking jumps.',history)
add('changes','Changes','working-tree/WorkingCommitDetails.tsx','A partially staged path appears on both sides of the index; the diff names which side is open.',changes)
add('commit-detail','Commit detail','commit-history/CommitDetails.tsx','Inspect a historical patch and its parent without exposing worktree staging controls.',commit_detail)
add('ref-history','Single-ref history','commit-history/RefHistoryDialog.tsx','Browse only reachable commits, then jump back to the selected graph row.',ref_history)
add('file-inspect','File blame & history','diff-viewer/FileDetailsViews.tsx','Review line attribution and switch to the revision list for the same path.',file_inspect)
add('ignore-path','Ignore a path','working-tree/IgnorePathDialog.tsx','Choose the pattern, sharing scope, and tracked-file effect separately.',ignore)

def sync(c):
    cap(c,0,20,'Remote actions');c.text(0,54,'feat/quiet-shell',15,weight=650);c.text(0,80,'tracks origin/feat/quiet-shell',12,MUTED,400,True);c.pill(0,96,'2 ahead');c.pill(90,96,'3 behind','#eee6de','#725839')
    c.table(0,146,500,['ACTION','EFFECT'],[('Fetch','Update remote-tracking refs'),('Pull','Integrate from upstream'),('Push','Fast-forward the remote branch'),('Sync','Pull, then push'),('Refresh','Reload repository state'),('Force push with lease…','Replace the tracked remote tip')],[184,316],5)
    c.line(523,0,523,497);cap(c,545,21,'Push options   /   confirmation');c.text(545,55,'Force push with lease?',16,weight=650);meta(c,545,96,'Local tip','a7f32bc');meta(c,545,126,'Remote tip','b60fd27');c.text(545,167,'Destination',12,MUTED);c.text(545,192,'origin/feat/quiet-shell',14,PLUM,600,True)
    c.rect(545,221,401,106,'#f3e9d7',6);c.text(559,247,'This may replace remote-only commits.',13,weight=600);c.text(559,274,'The lease refuses the push if the remote moved',12);c.text(559,296,'since your last fetch. There is no automatic retry.',12);c.button(545,353,'Cancel');c.button(627,353,'Force push with lease…',tone='destructive');c.text(0,474,'Remote jobs report progress and cancellation in the command log.',12,MUTED)
add('remote-actions','Fetch, pull & push','layout/Toolbar.tsx','Keep routine sync fast, but give a history-replacing push its own destination and warning.',sync)

def file_list(c):
    cap(c,0,18,'Working tree   /   List view');c.button(740,2,'Stage all');c.button(843,2,'Columns  ▾');c.text(0,52,'Unstaged',15,weight=600)
    c.table(0,65,950,['','PATH','FOLDER','RENAMED FROM','PARTIAL'],[('M','AppChrome.tsx','src/components/layout','—','Yes'),('R','RepoActions.tsx','src/components/layout','ActionBar.tsx','—'),('?','sample.json','fixtures','—','—')],[35,235,282,244,154],0)
    c.text(0,223,'Staged',15,weight=600);c.table(0,237,638,['','PATH','FOLDER','PARTIAL'],[('M','AppChrome.tsx','src/components/layout','Yes'),('A','theme.ts','src/lib','—')],[35,218,251,134],-1)
    c.rect(671,208,279,228,'#ecece5',8);cap(c,685,232,'List columns');c.text(685,260,'Path and actions always visible',12,MUTED)
    for i,label in enumerate(['□  Status as text','☑  Folder','☑  Renamed from','☑  Partial']):c.text(685,289+i*31,label,13)
    c.text(0,394,'File and folder actions',13,weight=600);c.text(0,421,'Stage or unstage   ·   Discard…   ·   Ignore…   ·   Open path',13);c.text(0,472,'Column choices apply to both lists without changing the tree view.',12,MUTED)
add('list-columns','Working tree list','working-tree/WorkingTreeColumnPicker.tsx','Expose renames and partially staged paths without spending permanent width on every column.',file_list)

def compare(c):
    c.button(0,0,'‹ Target commit');cap(c,169,18,'Comparing');c.pill(254,2,'08ebac2');c.text(332,18,'→',14,MUTED);c.pill(359,2,'a7f32bc','#ede6ed',PLUM);c.line(0,40,954,40)
    cap(c,0,70,'Changed paths  /  4');c.line(218,50,218,505)
    for i,(x,name) in enumerate([(1,'⌄ src'),(12,'⌄ components'),(26,'⌄ layout'),(44,'AppChrome.tsx'),(44,'Toolbar.tsx'),(26,'⌄ common'),(44,'CommandPalette.tsx'),(12,'index.css')]):
        yy=99+i*28
        if i==3:c.rect(0,yy-17,207,26,'#e9e4ea',4)
        c.text(x,yy,name,12,PLUM if i==3 else MUTED,600 if i==3 else 400,True)
    c.text(234,70,'AppChrome.tsx',14,weight=600);c.text(785,70,'Unified   /   Split',12,GREEN)
    for x,sha,label in [(234,'08ebac2','BASE'),(599,'a7f32bc','TARGET')]:
        cap(c,x,103,label);c.text(x+67,103,sha,12,MUTED,500,True)
    c.line(585,111,585,399);before=['  return (','    <Header>','      <RepoTabs />','      <Toolbar dense />','    </Header>','  );'];after=['  return (','    <Header>','      <RepoSwitcher />','      <CommandBar />','    </Header>','  );']
    for i,(a,b) in enumerate(zip(before,after)):
        yy=125+26*i;changed=i in (2,3)
        for x,s,fc,fg,sign in [(234,a,'#f4e1dc','#843e36','−'),(599,b,'#e1ecde',GREEN,'+')]:
            c.rect(x,yy,344,26,fc if changed else '#f2f2ed');c.text(x+6,yy+17,str(i+17),11,MUTED,400,True);c.text(x+38,yy+17,(sign if changed else ' ')+s,12,fg if changed else '#28302b',400,True)
    c.text(234,342,'Both sides are committed snapshots. No index actions here.',12,MUTED)
add('compare-range','Compare two commits','layout/PanelLayout.tsx','Read a file side by side at two selected graph revisions, independent of local edits.',compare)

def focus(c):
    c.pill(0,2,'Focusing v0.9.0','#ece4eb',PLUM);c.text(156,18,'×   Clear focus',12,MUTED);c.line(555,0,555,494)
    cap(c,0,64,'Graph   /   all rows retained');cap(c,579,64,'Ref inspector')
    focused={row[0] for i,row in enumerate(COMMITS) if i not in (0,1)}
    for i,(sha,s,_,_) in enumerate(COMMITS[:14]):
        y=88+i*28+(28 if i>=5 else 0)
        if i==5:
            # Stash snapshot immediately above its base, while both live lanes pass through.
            sy=y-28;g=graph_layout()['rows'][COMMITS[4][0]]
            for lane in g['outgoingLanes']:
                lx=graph_layout()['xs'][lane['lane']];c.line(lx,sy-14,lx,sy+14,lane['color'],1.6)
            sx=22;bx=10;color='#38bdf8'
            c.add(f'<path d="M{sx} {sy}C{sx} {sy+5} {bx} {sy+9} {bx} {sy+14}" fill="none" stroke="{color}" stroke-width="1.6" stroke-dasharray="3 2"/><circle cx="{sx}" cy="{sy}" r="4" fill="#fbfaf6" stroke="{color}" stroke-width="2"/>');c.dot(sx,sy,1.3,color);c.text(78,sy+5,'Saved release notes',13);c.pill(374,sy-10,'stash@{0}')
        if i==2:c.rect(66,y-14,465,28,'#ebe5eb',5)
        graph_cell(c,i,y,28,focused)
        c.text(78,y+5,s,13,PLUM if sha in focused else MUTED,600 if i==2 else 400)
        if i==2:c.pill(374,y-10,'v0.9.0','#dfd3df',PLUM)
    c.pill(579,83,'ANNOTATED TAG');c.text(579,139,'v0.9.0',16,weight=650);meta(c,579,176,'Target','b60fd27');c.text(579,209,'Release snapshot for review.',13);c.button(579,245,'Single-ref history');c.button(757,245,'Ref actions  …');c.line(579,305,950,305);cap(c,579,333,'History focus');c.text(579,361,'Non-ancestor lanes fade but retain their position.',12,MUTED);c.text(579,384,'The selected tag does not change HEAD.',12,MUTED)
add('focus-ancestry','Focus a ref’s ancestry','commit-history/CommitHistory.tsx','Keep graph geometry stable while inspecting tags, stash nodes and shared ancestors.',focus)
