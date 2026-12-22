'use strict';
const sample=[
 ['Интерстеллар',2014,'8.7','gEU2QniE6E77NI6lCU6MxlNBvIx','4K',.61,'Осталось 1 ч 06 мин'],
 ['Дюна',2021,'8.0','d5NXSklXo0qyIYkgV94XAgMIckC','4K',.28,'Осталось 1 ч 51 мин'],
 ['Бегущий по лезвию 2049',2017,'8.2','gajva2L0rPYkEWjzgFlBXCAVBE5','FHD',.78,'Осталось 36 мин'],
 ['Оппенгеймер',2023,'8.3','8Gxv8gSFCU0XGDykEGv7zR1n2ua','4K',.42,'Осталось 1 ч 45 мин'],
 ['Начало',2010,'8.8','oYuLEt3zVCKq57qu2F8dT7NIa6f','FHD',.18,'Осталось 2 ч 01 мин'],
 ['Дюна. Часть вторая',2024,'8.5','1pdfLvkbY9ohJlCjQH2CZjjYVvJ','4K'],
 ['Дикий робот',2024,'8.4','wTnV3PCVW5O92JMrFvvrRcV39RU','4K'],
 ['Одни из нас',2023,'8.6','uKvVjHNqB5VmOrdxqAt2F7J78ED','FHD'],
 ['Матрица',1999,'8.7','f89U3ADr1oiB1s9GkdPOEpXUk5H','4K'],
 ['Марсианин',2015,'8.0','5BHuvQ6p9kfc091Z8RiFNhCwL4b','FHD']
];
const plots=[
 'Когда Земля становится непригодной для жизни, группа исследователей отправляется сквозь червоточину в поисках нового дома для человечества.',
 'Наследник знатного рода оказывается на пустынной планете, где добывают самое ценное вещество во Вселенной.',
 'Новый блейдраннер раскрывает тайну, которая может погрузить остатки общества в хаос, и отправляется на поиски исчезнувшего коллеги.',
 'История физика, возглавившего секретный проект, и цены, которую он заплатил за своё открытие.',
 'Профессиональный вор похищает секреты из снов и получает невозможное задание — не украсть идею, а внедрить её.',
 'Продолжение истории о пустынной планете: герой объединяется с кочевниками и готовится к решающей битве.',
 'После кораблекрушения робот оказывается на неисследованном острове и учится выживать среди диких животных.',
 'Двадцать лет после краха цивилизации контрабандист сопровождает девочку-подростка через разорённую страну.',
 'Хакер узнаёт, что привычный мир — симуляция, и присоединяется к сопротивлению машинам.',
 'Астронавт остаётся один на Марсе и должен продержаться до прибытия спасателей, полагаясь только на науку.'
];
const files=sample.map(([title,year,rating,key,q,pct,left],i)=>({
 title,year,rating,plot:plots[i],art:'https://image.tmdb.org/t/p/w342/'+key+'.jpg',q,pct,left,tv:i===7,
 genres:[['Фантастика','Приключения'],['Драма'],['Триллер']][i%3],name:title+'.mkv',dir:'',path:'/'+title+'.mkv',added:i<5?5-i:15-i
}));
const series=files.splice(7,1)[0];
for(let season=1;season<=2;season++){
  for(let n=1;n<=(season===1?9:7);n++){
    const name=series.title+'.S0'+season+'E0'+n+'.1080p.mkv';
    files.push({...series,name,path:'/'+name,dir:'',added:8});
  }
}
const landscape=i=>'data:image/svg+xml,'+encodeURIComponent(
 '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="'+['#f5ac82','#82c5cf','#b598cd'][i%3]+'"/><circle cx="'+(135+i*34)+'" cy="158" r="70" fill="#fff2be"/><path d="M0 380L235 157L460 355L640 122L800 310V500H0" fill="#425371"/><path d="M0 285L375 410L800 260V500H0" fill="#183a50"/></svg>');
window.demo={
 sources:[{id:'p',name:'Альбомы',host:'demo',share:'Альбомы',path:''},
          {id:'p2',name:'Camera',host:'demo',share:'Фото',path:'Camera'}],
 videos:{files,failed:[]},
 channels:playlist('#EXTM3U\n'+['Джаз','Классика','Рок','Концерты','Океан','Горы'].map((n,i)=>'#EXTINF:-1 group-title="'+(i<4?'Музыка':'Природа')+'",'+n+'\nhttps://example.org/'+i).join('\n')),
 list:async dir=>[
 ...(dir==='/Camera'?['2023','2024','2025']:!dir?['Алтай','Кавказ','Карелия','Казань','Балтика','Урал','Байкал','Калининград','Суздаль','Валдай','Камчатка','Кольский','Псков','Выборг','Архыз']:dir==='/Алтай'?['День 2','День 10']:[]).map(name=>({name,isDir:true})),
 ...Array.from({length:dir==='/Camera/2025'?91:dir?4:10},(_,i)=>({name:'Кадр '+(i+1)+'.jpg',art:landscape((i+dir.length)%17)}))
 ]
};

function fit(){
  const scale=Math.min(innerWidth/1920,innerHeight/1080);
  Object.assign(document.body.style,{width:'1920px',height:'1080px',transformOrigin:'0 0',
    transform:'translate('+((innerWidth-1920*scale)/2)+'px,'+((innerHeight-1080*scale)/2)+'px) scale('+scale+')'});
  document.documentElement.style.background='#090f1c';
}
addEventListener('resize',fit);
fit();
