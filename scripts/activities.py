"""Translate a conservative subset of Foundry activities into data, never code."""
import re, math

def number(x):
    return int(x) if re.fullmatch(r'-?\d+',str(x)) else None

def activities(item, actor=None):
    s=item['system']
    source=s.get('activities') or {}
    for a in list(source.values()) or [{}]:
        kind=a.get('type','utility')
        attack=a.get('attack',{})
        save=a.get('save',{})
        target=a.get('target',{})
        if not target.get('override') and s.get('target'): target=s['target']
        area=target.get('template',{})
        affects=target.get('affects',{})
        r=a.get('range',{})
        if not r.get('override') and s.get('range'): r=s['range']
        weapon=item['type']=='weapon'
        melee=attack.get('type',{}).get('value') or ('ranged' if str(s.get('type',{}).get('value','')).endswith('R') else 'melee')
        props=s.get('properties',[])
        ability=attack.get('ability') or ('best' if 'fin' in props else 'dex' if melee=='ranged' else 'str') if weapon else attack.get('ability') or 'spell'
        dist=number(r.get('reach') if weapon and melee=='melee' else r.get('value'))
        if weapon and melee=='melee' and not dist:dist=10 if 'rch' in props else 5
        if r.get('units')=='touch':dist=5
        damage=a.get('damage',{})
        parts=[]
        if damage.get('includeBase') and s.get('damage',{}).get('base'):parts.append((s['damage']['base'],weapon))
        parts.extend((part,False) for part in damage.get('parts',[]))
        if a.get('healing'):parts.append((a['healing'],False))
        formulas=[]
        manual=False
        for part,base in parts:
            count=number(part.get('number'))
            sides=number(part.get('denomination'))
            bonus=str(part.get('bonus') or '0')
            if not count or not sides or part.get('custom',{}).get('enabled') or (number(bonus) is None and bonus!='@mod'):
                manual=True
                continue
            scale=part.get('scaling',{})
            formulas.append(dict(count=count,sides=sides,bonus=number(bonus) or 0,mod=base or bonus=='@mod',
                                 type='/'.join(part.get('types',[])),scale=number(scale.get('number')) if scale.get('mode')=='whole' else None))
        dc=save.get('dc',{})
        ab=save.get('ability')
        if isinstance(ab,list): ab='/'.join(ab)
        extra=number(attack.get('bonus') or 0)
        if extra is None:manual=True
        costs = a.get('consumption', {}).get('targets', [])
        spell = a.get('spell') or {}
        metadata = dict(
            useSpellRange=item["type"] == "spell" and not a.get("range", {}).get("override"),
            units=area.get('units'), width=area.get('width'), height=area.get('height'),
            angle=area.get('angle'), length=area.get('length'), radius=area.get('radius'),
            sizeFormula=area.get('size') if number(area.get('size')) is None else None,
            origin=r.get('units') if r.get('units') in ('self','touch') else None,
            rangeValue=r.get('value'), rangeUnits=r.get('units'), affects=affects.get('type'),
            count=affects.get('count'), special=affects.get('special'), choice=affects.get('choice'),
            contiguous=area.get('contiguous'), spellRef=spell.get('uuid'), castLevel=spell.get('level'),
            cost=', '.join(str(c.get('value', ''))+' '+str(c.get('type','')) for c in costs),
            recovery=', '.join(str(c.get('period',''))+' '+str(c.get('formula','')) for c in
                               (s.get('uses') or {}).get('recovery', [])))
        yield dict(**{k:v for k,v in metadata.items() if v is not None and v != ''}, name=item['name']+(' · '+a['name'] if a.get('name') and a['name']!=item['name'] else ''),
                   kind=kind,ability=ability,attack=melee if kind=='attack' else None,flat=attack.get('flat',False),
                   extra=extra,save=ab,dc=dc.get('calculation') or number(dc.get('formula')),onSave=damage.get('onSave'),
                   distance=dist if r.get('units') in ['ft','touch',None] else None,shape=area.get('type'),size=float(area['size']) if re.fullmatch(r'\d+\.\d+',str(area.get('size'))) else number(area.get('size')),
                   multiple=bool(affects.get('type') and str(affects.get('count'))!='1'),selfOnly=affects.get('type')=='self',
                   parts=formulas,manual=manual or kind not in ('attack','save','heal','damage'),timing=a.get('activation',{}).get('type'))

def readable(text, acts, issues, actor=None,system=None,owner=None):
    system=system or {}
    owner=owner or {}
    by_id={i['_id']:i['name'] for i in owner.get('items',[]) if '_id' in i}
    creature=owner.get('system',{})
    def resolve_dc(dc):
        ab=creature.get('abilities',{}).get(dc,{})
        cr=creature.get('details',{}).get('cr')
        if ab and isinstance(cr,(int,float)):return str(8+max(2,math.ceil(cr/4)+1)+(ab['value']-10)//2)
    def describe(action):
        parts=action['parts']
        dice=' + '.join(str(p['count'])+'d'+str(p['sides'])+(f"{p['bonus']:+}" if p['bonus'] else '')+(' + modifier' if p['mod'] else '')+' '+p['type'] for p in parts)
        return dice.strip()
    def resolve(m):
        command=m[1].strip().lstrip('/')
        key=command.split()[0] if command else ''
        if key in ('r','roll'):
            expr=command.partition(' ')[2].partition('#')[0].strip().replace('−','-')
            if re.fullmatch(r'[\ddkh +*.-]+',expr):return expr
        if key in ('r','roll') and re.fullmatch(r'(?:r|roll) [\dd +\-]+',command):return command.split(' ',1)[1]
        if key=='item' and command.split()[-1].lstrip('.') in by_id:return by_id[command.split()[-1].lstrip('.')]
        if key=='lookup':
            path=command.split()[1].lstrip('@')
            if path=='attributes.spell.dc':return resolve_dc(creature.get('attributes',{}).get('spellcasting')) or 'spell save DC'
            stat=re.fullmatch(r'abilities\.(\w+)\.(mod|dc)',path)
            if stat:
                return (resolve_dc(stat[1]) if stat[2]=='dc' else None) or stat[1].upper()+' '+stat[2]
            if path=='scale.bard.inspiration.die':return 'Bardic Inspiration die'
            if path=='classes.druid.levels':return 'Druid level'
            if path=='item.requirements':return system.get('requirements') or 'prerequisite'
            if path.startswith('item.range.'):
                ref=re.search(r'item=(\w+)',command)
                linked=next((i['system'] for i in owner.get('items',[]) if ref and i['_id']==ref[1]),system)
                val=linked.get('range',{}).get(path.split('.')[-1])
                if val:return str(val)
                if path.endswith('reach'):return '10' if 'rch' in linked.get('properties',[]) else '5'
            if path=='skills.ath.passive':return 'passive Athletics'
            match=re.search(r'activity=(\w+)',command)
            activity=(system.get('activities') or {}).get(match[1],{}) if match else {}
            if path=='healing.formula':
                hp=activity.get('healing',{})
                if hp.get('number') and hp.get('denomination'):return str(hp['number'])+'d'+str(hp['denomination'])+(' + '+str(hp['bonus']) if hp.get('bonus') else '')+' HP'
                if hp.get('bonus'):return str(hp['bonus'])+' HP'
            if path in ('save.dc.value','check.dc.value'):
                dc=activity.get(path.split('.')[0],{}).get('dc',{})
                if not dc.get('calculation') and number(dc.get('formula')) is not None:return str(dc['formula'])
                value=resolve_dc(dc.get('calculation'))
                if value:return value
            for obj in (activity,system,creature):
                for part in path.split('.'):
                    obj=obj.get(part) if isinstance(obj,dict) else None
                if isinstance(obj,(int,float,str)) and str(obj) and not re.search(r'[@\[\]]',str(obj)):return str(obj)
        if key=='item' and ' ' in command and not command.split()[1].startswith('.'):return command[5:]
        if key=='attack' and acts and acts[0]['attack']:
            a=acts[0]
            return a['attack'].title()+' attack'+(f", {a['distance']} ft" if a['distance'] else '')
        if key in ('damage','heal','healing'):
            if len(command.split())>1 and command.split()[1].isdigit():return command.split()[1]
            literal=re.search(r'\b\d+d\d+(?:\s*[+-]\s*\d+)?\b',command)
            if literal:return literal[0]
            if acts and describe(acts[0]):return describe(acts[0])
        if '@name' in command:return actor or 'the creature'
        if 'template' in command and acts:
            a=next((a for a in acts if a['shape']),None)
            if a:return (str(a['size'])+'-foot ' if a['size'] else '')+a['shape']
        if 'affects' in command:return 'creature'
        if '@save.dc' in command and acts:
            dc=next((a['dc'] for a in acts if a['dc']),None)
            if isinstance(dc,int):return str(dc)
            if dc:return resolve_dc(dc) or str(dc).upper()+' based'
        issues[command]+=1
        return {'r':'a roll','save':'saving throw','check':'ability check','attack':'attack','damage':'damage','heal':'healing','item':'ability','cast':'spell'}.get(key,'the listed effect')
    text=re.sub(r'\[\[(.*?)\]\](?:\{([^}]+)\})?',lambda m:m[2] or resolve(m),text)
    text=re.sub(r'\[External reference\]','related rule',text)
    text=re.sub(r'\b(?:lookup\s+)?@[\w.]+(?:\s+activity=\w+)?','the listed effect',text)
    text=re.sub(r'\b(?:activity|item|cast|damage|attack|save)\s*(?:=|\.)[A-Za-z0-9]{16}\b','ability',text)
    text=re.sub(r'\[\[[^\]]*\]\]','determined by spell level',text)
    text=re.sub(r'\b(?=[a-zA-Z0-9]{16}\b)(?=\w*\d)(?=\w*[a-zA-Z])\w+','ability',text)
    return text.replace('spell save DC spell save DC','the spell save DC').replace('spell save DC DC','spell save DC').replace('the listed effect','a value determined by the GM')
