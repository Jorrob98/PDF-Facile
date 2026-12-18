'use strict';
const fs=require('node:fs'),path=require('node:path');
function extract(s){const i=s.indexOf("function businessFields("),j=s.indexOf("function validatedFields(",i);if(i<0||j<=i)throw Error("OCR source fragment missing");return new Function(s.slice(i,j)+";return {businessFields,reconcileBusinessFields,geometricBusinessFields};")()}
function runCase(f,c){const [label,initial,results,expected,errorCount]=c,errors=[];const out=f.reconcileBusinessFields(f.businessFields(initial),results.map(r=>withGeometry(f,r)),errors).map(x=>[x.name,x.value]);if(JSON.stringify(out)!==JSON.stringify(expected)||errors.length!==errorCount)throw Error(label+": "+JSON.stringify({out,errors}));}
function withGeometry(f,r){
 const header='level\tpage_num\tblock_num\tpar_num\tline_num\tword_num\tleft\ttop\twidth\theight\tconf\ttext';
 if(/[\f\r]/.test(r.text)||/\n[ \t]*\n/.test(r.text))return r;
 const rows=r.text.split('\n').map((line,i)=>[5,1,1,i+1,1,1,50,50+i*60,200,30,95,line.trim()].join('\t'));
 return {...r,geometryRoles:f.geometricBusinessFields(r.text,header+'\n'+rows.join('\n'),1000,1000)};
}
const cases=[
  [
    "vendor two passes",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nesempio alfa",
        "confidence": 95
      }
    ],
    [
      [
        "Venditore",
        "ESEMPIO ALFA"
      ]
    ],
    0
  ],
  [
    "buyer wrap and inline",
    "",
    [
      {
        "name": "natural",
        "text": "CESSIONARIO:\nESEMPIO BETA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "ACQUIRENTE: ESEMPIO BETA",
        "confidence": 95
      }
    ],
    [
      [
        "Acquirente",
        "ESEMPIO BETA"
      ]
    ],
    0
  ],
  [
    "company legal name",
    "",
    [
      {
        "name": "natural",
        "text": "RAGIONE SOCIALE:\nESEMPIO SRL",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "DENOMINAZIONE SOCIALE:\nESEMPIO SRL",
        "confidence": 95
      }
    ],
    [
      [
        "Denominazione / ragione sociale",
        "ESEMPIO SRL"
      ]
    ],
    0
  ],
  [
    "commercial name",
    "",
    [
      {
        "name": "natural",
        "text": "DENOMINAZIONE COMMERCIALE:\nTEST AUTO",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "DENOMINAZIONE COMMERCIALE:\nTEST AUTO",
        "confidence": 95
      }
    ],
    [
      [
        "Denominazione commerciale",
        "TEST AUTO"
      ]
    ],
    0
  ],
  [
    "single pass",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "duplicate pass not independent",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "natural",
        "text": "CEDENTE:\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "low confidence",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nESEMPIO ALFA",
        "confidence": 50
      }
    ],
    [],
    0
  ],
  [
    "conflict veto",
    "VENDITORE: ESEMPIO ALFA",
    [
      {
        "name": "natural",
        "text": "VENDITORE: ESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nESEMPIO BETA",
        "confidence": 50
      }
    ],
    [],
    1
  ],
  [
    "blank line not crossed",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\n\nESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\n\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "next field not name",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nCODICE FISCALE ABCDEF",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nCODICE FISCALE ABCDEF",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "page break not crossed",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\n\fESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\n\fESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "compound labels not name",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA ACQUIRENTE: ESEMPIO BETA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nESEMPIO ALFA ACQUIRENTE: ESEMPIO BETA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "numeric value not name",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\n123456789",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\n123456789",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "two roles in same document",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA\nACQUIRENTE:\nESEMPIO BETA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nESEMPIO ALFA\nCESSIONARIO:\nESEMPIO BETA",
        "confidence": 95
      }
    ],
    [
      [
        "Venditore",
        "ESEMPIO ALFA"
      ],
      [
        "Acquirente",
        "ESEMPIO BETA"
      ]
    ],
    0
  ],
  [
    "multiple values conflict",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE:\nESEMPIO ALFA\nCEDENTE:\nESEMPIO BETA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "VENDITORE:\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    1
  ],
  [
    "no explicit separator",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE\nESEMPIO ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [],
    0
  ],
  [
    "spaces normalized",
    "",
    [
      {
        "name": "natural",
        "text": "VENDITORE : \nESEMPIO   ALFA",
        "confidence": 95
      },
      {
        "name": "contrast",
        "text": "CEDENTE:\nESEMPIO ALFA",
        "confidence": 95
      }
    ],
    [
      [
        "Venditore",
        "ESEMPIO ALFA"
      ]
    ],
    0
  ]
];
const f=extract(fs.readFileSync(path.join(__dirname,'app/ocr-max.js'),'utf8'));
for(const c of cases)runCase(f,c);
console.log('PASS '+cases.length+' wrapped role consensus cases');
