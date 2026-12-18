import json, hashlib
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
P=Path('lab/fixtures');P.mkdir(parents=True,exist_ok=True)
rows=[]
texts=['VENDITORE: ESEMPIO ALFA','ACQUIRENTE: ESEMPIO BETA','TARGA: ZZ000ZZ','COGNOME: ESEMPIO','CODICE FISCALE: TEST DI PROVA','DOCUMENTO UNICO: FACSIMILE']
hold=['PATENTE: ESEMPIO PROVA','LIBRETTO: VEICOLO TEST','NOME: FACSIMILE','DATA: 18/12/2026','TELAIO: ABC123456789','RAGIONE SOCIALE: ESEMPIO SRL']
for i in range(36):
 test=i>=24;j=i-24 if test else i
 W,H=(960,350) if test else (1000,380)
 rng=np.random.default_rng((20270119 if test else 20261218)+j)
 families=['/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf','/usr/share/fonts/truetype/lato/Lato-Medium.ttf'] if test else ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf','/usr/share/fonts/truetype/lato/Lato-Regular.ttf']
 font=ImageFont.truetype(families[j%3],([30,35,28] if test else [28,33,38])[j%3])
 txt=(hold if test else texts)[j%6]
 mask=Image.new('L',(W,H));ImageDraw.Draw(mask).text((65,135) if test else (85,150),txt,font=font,fill=255)
 ma=np.asarray(mask,dtype=float)/255
 xx,yy=np.meshgrid(np.arange(W),np.arange(H))
 if test:
  glare=np.exp(-((yy-150)/([36,49,60][j%3]))**6-((xx-430)/405)**6)
  contrast=[9,15,23,14,24,35][j%6];noise=[.4,1.0,1.6][j%3]
  if j<9: bg=213+42*glare;a=bg-ma*(80*(1-glare)+contrast*glare)
  else: bg=220+4*np.sin(xx/120)+3*np.cos(yy/75);a=bg-ma*contrast
 else:
  glare=np.exp(-((yy-169)/([41,55,72][(j//3)%3]))**8-((xx-480)/460)**8)
  noise=[0,.7,1.3][j%3]
  if j<18: contrast=[7,10,14,20,27,40][j//3];bg=220+35*glare;a=bg-ma*(95*(1-glare)+contrast*glare)
  else: contrast=[12,25][(j-18)//3];bg=220+2*np.sin(xx/90);a=bg-ma*contrast
 im=Image.fromarray(np.clip(np.rint(a+rng.normal(0,noise,(H,W))),0,255).astype('uint8'),'L').convert('RGBA')
 id=('H' if test else '')+f'{j+1:02d}';file=P/(id+'.png');im.save(file)
 rows.append(dict(id=id,w=W,h=H,expected=txt,contrast=contrast,noise=noise,sha256=hashlib.sha256(file.read_bytes()).hexdigest()))
(P/'manifest.json').write_text(json.dumps(rows,indent=2))
print('FIXTURES_READY',len(rows))
