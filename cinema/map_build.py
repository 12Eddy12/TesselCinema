"""Convert Natural Earth 1:50m Admin 0 Countries GeoJSON to a local lookup table."""
from pathlib import Path
import json,sys
source=json.loads(Path(sys.argv[1]).read_text('utf8'))
rows=[]
for f in source['features']:
    props=f['properties']
    g=f['geometry']
    for poly in ([g['coordinates']] if g['type']=='Polygon' else g['coordinates']):
        rings=[]
        for ring in poly:
            flat=[]
            for x,y in ring:
                flat.extend([round(x*10000),round(y*10000)])
            rings.append(flat)
        xs,ys=rings[0][::2],rings[0][1::2]
        rows.append([props['NAME_RU'] or props['NAME'],min(xs),min(ys),max(xs),max(ys),rings])
text='// Natural Earth 1:50m Admin 0 Countries, public domain. See README.md.\nwindow.cinemaMap=[\n'
text+=',\n'.join(json.dumps(r,ensure_ascii=False,separators=(',',':')) for r in rows)
Path(__file__).with_name('countries.js').write_text(text+'\n];\n',encoding='utf8')
