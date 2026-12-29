"""python scripts/foundry.py /path/to/dnd5e/packs/_source (release-6.1.2, PyYAML)."""
import base64, gzip, html, json, re, sys, yaml
from pathlib import Path
from collections import Counter
from rules5 import rules
from activities import activities, readable

def documents(folder):
    for path in sorted(folder.rglob('*.yml')):
        if path.name.startswith('_') or (folder.name=='content24' and 'monsters' in path.parts): continue
        x=yaml.load(path.read_text(encoding="utf8"),Loader=yaml.CSafeLoader)
        if x and '_id' in x: yield x

def values(obj):
    return obj.values() if isinstance(obj,dict) else obj or []

def measure(d):
    return ' '.join(str(d.get(k) or '') for k in ('value','units','type')).strip()

def display(v):
    if not isinstance(v,str):return v
    v=v.replace('@item.level','slot level').replace('@mod','modifier').replace('@item.uses.value','charges').replace('15 * pow(2, @scaling.increase) ft','15 ft at base level')
    return v

def damage(s):
    parts=[s.get('damage',{}).get('base',{})]
    for a in values(s.get('activities')):
        parts.extend(a.get('damage',{}).get('parts',[]))
    return ', '.join(dict.fromkeys(f"{p['number']}d{p['denomination']} " .strip()+(' + '+str(p['bonus'])+' ' if p.get('bonus') else ' ')+' '.join(p.get('types',[])) for p in parts if p.get('number') and p.get('denomination')))

root=Path(sys.argv[1])
assert (root/'content24/legal-information.yml').exists()
docs={}
spell_lists={}
for pack in ['content24','classes24','origins24','feats24','equipment24','actors24','spells24']:
    for x in documents(root/pack):
        if pack=='content24':
            for p in x.get('pages',[]):
                if p.get("type") == "spells" and p["system"].get("type") == "class" and p["name"].endswith(" Spell List"):
                    for uuid in p["system"].get("spells", []):
                        if uuid.startswith("Compendium.dnd5e.spells24.Item."):
                            spell_lists.setdefault("spells24." + uuid.split(".")[-1], set()).add(p["name"].removesuffix(" Spell List"))
                if p.get('text',{}).get('content'):
                    docs[pack+'.'+p['_id']]=dict(name=x['name']+' · '+p['name'],type='rule',system=dict(description=dict(value=p['text']['content'])))
        elif x.get('system',{}).get('source',{}).get('license')=='CC-BY-4.0' and x.get('type') not in ('character','vehicle'):
            docs[pack+'.'+x['_id']]=x
index={k.split('.')[-1]:v for k,v in docs.items()}
issues=Counter()
def clean(raw,depth=0,acts=None,actor=None,system=None,owner=None):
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
    t=readable(t,acts or [],issues,actor,system,owner)
    return '\n'.join(l.strip(' ·') for l in t.splitlines() if l.strip(' ·'))

rows=[]
for key,x in docs.items():
    s=x['system']; kind=x['type']; group=key.split('.')[0]
    category={'content24':'Rules','actors24':'Bestiary','equipment24':'Equipment','spells24':'Spells'}.get(group,'Character Options')
    acts=list(activities(x)) if kind in ('weapon','spell','consumable') or (kind in ('feat','equipment','tool') and s.get('activities')) else []
    name=x['name']; text=clean(s.get('description',{}).get('value',''),acts=acts,system=s)
    fields={}; grants=[]
    if kind=='npc':
        a=s['attributes']; hp=a['hp']['max']
        fields={k:v['value'] for k,v in s['abilities'].items()}
        fields.update(hp=hp,max=hp,ac=a['ac'].get('flat'),speed=a['movement'].get('walk'),cr=s['details'].get('cr'))
        text=''
        for i in x.get('items',[]):
            sub=i.get('system',{})
            if sub.get('source',{}).get('license')!='CC-BY-4.0': continue
            moves=list(activities(i,x))
            desc=clean(sub.get('description',{}).get('value',''),acts=moves,actor=name,system=sub,owner=x)
            for move in moves:move['text']=desc
            acts.extend(moves)
            text+='\n'+i['name']+'\n'+desc
        fields['saves']=', '.join(k for k,v in s['abilities'].items() if v.get('proficient'))
        fields['creature']=s['details'].get('type',{}).get('value')
    elif kind=='spell':
        fields=dict(classes=', '.join(sorted(spell_lists.get(key,[]))),level=s['level'],school=s['school'],range=measure(s['range']),duration=measure(s['duration']),casting=measure(s['activation']),damage=damage(s),materials=s.get('materials',{}).get('value'),components=', '.join(s.get('properties',[])))
    elif category=='Equipment':
        fields=dict(weight=measure(s.get('weight',{})),price=measure(s.get('price',{}))+' '+s.get('price',{}).get('denomination',''),damage=damage(s))
        armor=s.get('armor') or {}
        category_id=(s.get('type') or {}).get('value')
        if category_id in ('shield','light','medium','heavy') and armor.get('value'):
            fields.update(armorType=category_id,armor=armor['value'],dexCap=armor.get('dex'),armorBonus=armor.get('magicalBonus'))
    else:
        fields=dict(parent=s.get('classIdentifier'),hitDie=s.get('hd',{}).get('denomination'))
        if kind=='class':
            fields['identifier']=s.get('identifier')
    tables, grants = rules(x, acts, docs, issues)
    if kind=='rule' and not text: continue
    rows.append(dict(id=key,name=name,kind=kind,group=category,fields={k:display(v) for k,v in fields.items() if v!=None and v!=''},text=text.strip(),grants=grants,activities=acts,tables=tables))
print(Counter(r['kind'] for r in rows),sum(issues.values()),"conversion notes in data/foundry-diagnostics.json")
Path('data').mkdir(exist_ok=True)
Path('data/foundry-diagnostics.json').write_text(json.dumps(issues,indent=2),encoding='utf8')
Path('src/packages/revised.txt').write_bytes(base64.b64encode(gzip.compress(json.dumps(rows,ensure_ascii=False).encode(),mtime=0)))
