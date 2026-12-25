"""python scripts/foundry.py /path/to/dnd5e/packs/_source (release-6.1.2, PyYAML)."""
import base64, gzip, html, json, re, sys, yaml
from pathlib import Path
from collections import Counter

def documents(folder):
    for path in sorted(folder.rglob('*.yml')):
        if path.name.startswith('_') or (folder.name=='content24' and 'monsters' in path.parts): continue
        x=yaml.load(path.read_text(),Loader=yaml.CSafeLoader)
        if x and '_id' in x: yield x

def values(obj):
    return obj.values() if isinstance(obj,dict) else obj or []

def measure(d):
    return ' '.join(str(d.get(k) or '') for k in ('value','units','type')).strip()

def damage(s):
    parts=[s.get('damage',{}).get('base',{})]
    for a in values(s.get('activities')):
        parts.extend(a.get('damage',{}).get('parts',[]))
    return ', '.join(dict.fromkeys(f"{p['number']}d{p['denomination']} " .strip()+(' + '+str(p['bonus'])+' ' if p.get('bonus') else ' ')+' '.join(p.get('types',[])) for p in parts if p.get('number') and p.get('denomination')))

root=Path(sys.argv[1])
assert (root/'content24/legal-information.yml').exists()
docs={}
for pack in ['content24','classes24','origins24','feats24','equipment24','actors24','spells24']:
    for x in documents(root/pack):
        if pack=='content24':
            for p in x.get('pages',[]):
                if p.get('text',{}).get('content'):
                    docs[pack+'.'+p['_id']]=dict(name=x['name']+' · '+p['name'],type='rule',system=dict(description=dict(value=p['text']['content'])))
        elif x.get('system',{}).get('source',{}).get('license')=='CC-BY-4.0' and x.get('type') not in ('character','vehicle'):
            docs[pack+'.'+x['_id']]=x
index={k.split('.')[-1]:v for k,v in docs.items()}
issues=Counter()
def clean(raw,depth=0):
    def link(m):
        mode,key,label=m.groups()
        uid=key.split()[0].split('.')[-1]
        doc=docs.get('content24.'+uid) if 'JournalEntryPage' in key else index.get(uid)
        if mode=='Embed' and doc and depth<2:
            return clean(doc['system'].get('description',{}).get('value',''),depth+1)
        if label: return label
        if doc: return doc['name']
        if mode=='Reference': return key.split()[0]
        issues[mode]+=1
        return '[External reference]'
    t=re.sub(r'<section class="secret".*?</section>','',raw or '',flags=re.S)
    t=re.sub(r'</(?:p|li|tr|h\d)>|<br */?>','\n',t)
    t=re.sub(r'</t[dh]>',' · ',t)
    t=html.unescape(re.sub('<[^>]+>','',t))
    t=re.sub(r'(?:@|&)(UUID|Embed|Reference)\[([^\]]+)\](?:\{([^}]+)\})?',link,t)
    t=re.sub(r'\[\[(.*?)\]\](?:\{([^}]+)\})?',lambda m:m[2] or m[1].strip('/'),t)
    return '\n'.join(l.strip(' ·') for l in t.splitlines() if l.strip(' ·'))

rows=[]
for key,x in docs.items():
    s=x['system']; kind=x['type']; group=key.split('.')[0]
    category={'content24':'Rules','actors24':'Bestiary','equipment24':'Equipment','spells24':'Spells'}.get(group,'Character Options')
    name=x['name']; text=clean(s.get('description',{}).get('value',''))
    fields={}; grants=[]
    if kind=='npc':
        a=s['attributes']; hp=a['hp']['max']
        fields={k:v['value'] for k,v in s['abilities'].items()}
        fields.update(hp=hp,max=hp,ac=a['ac'].get('flat'),speed=a['movement'].get('walk'),cr=s['details'].get('cr'))
        text=''
        for i in x.get('items',[]):
            sub=i.get('system',{})
            if sub.get('source',{}).get('license')!='CC-BY-4.0': continue
            text+='\n'+i['name']+' '+damage(sub)+'\n'+clean(sub.get('description',{}).get('value',''))
    elif kind=='spell':
        fields=dict(level=s['level'],school=s['school'],range=measure(s['range']),duration=measure(s['duration']),casting=measure(s['activation']),damage=damage(s),materials=s.get('materials',{}).get('value'),components=', '.join(s.get('properties',[])))
    elif category=='Equipment':
        fields=dict(weight=measure(s.get('weight',{})),price=measure(s.get('price',{}))+' '+s.get('price',{}).get('denomination',''),damage=damage(s))
    else:
        fields=dict(parent=s.get('classIdentifier'),hitDie=s.get('hd',{}).get('denomination'))
    for a in values(s.get('advancement')):
        if a['type']=='ItemGrant':
            for i in a['configuration']['items']:
                if not i.get('optional'): grants.append([a.get('level') or 1,'.'.join(i['uuid'].split('.')[j] for j in (2,-1))])
    if kind=='rule' and not text: continue
    rows.append(dict(id=key,name=name,kind=kind,group=category,fields={k:v for k,v in fields.items() if v!=None and v!=''},text=text.strip(),grants=grants))
print(Counter(r['kind'] for r in rows),issues)
Path('src/packages/revised.txt').write_bytes(base64.b64encode(gzip.compress(json.dumps(rows,ensure_ascii=False).encode(),mtime=0)))
