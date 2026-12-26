from PIL import Image
import sys
for k,sz,cols in(('d',(960,540),2),('m',(390,844),5)):
    n=sys.argv[1:] or ['title','rack1','aim','hit','rack7','play7','rack12','play12','bar','over']
    im=Image.new('RGB',(sz[0]*min(cols,len(n)),sz[1]*((len(n)+cols-1)//cols)))
    for i,x in enumerate(n): im.paste(Image.open(f'/tmp/{k}-{x}.jpg').resize(sz),((i%cols)*sz[0],(i//cols)*sz[1]))
    im.save(f'/tmp/sheet-{k}.jpg',quality=85)
