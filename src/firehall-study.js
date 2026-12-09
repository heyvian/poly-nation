'use strict';

function firehallStudyFigure(model, plan, route = null) {
  const width = 1180, height = 680, svg = studySVG(width,height,'Marine Firehall crew access and rescue launch'),
    ink = '#213b34', muted = '#50685d', paper = '#f2f4eb', water = '#bedce0', crew = '#a75549', launch = '#275e76',
    label = (x,y,text,size=20,fill=ink,weight='normal')=>
      studyMark(svg,'text',{x,y,fill,'font-size':size,'font-weight':weight,'font-family':'system-ui, sans-serif'},text);
  studyMark(svg,'rect',{width,height,fill:paper});
  const bay = plan?.boatBay;
  if (!bay) {
    label(56,102,'Marine Firehall',32,ink,'bold');
    label(56,154,'The current site placement has no fitted canal wing.',24,muted);
    return svg;
  }
  const frame = { x:26, y:28, width:834, height:622 },
    sample = route?.samples.slice(0,route.turnEnd+19) ?? [],
    limit = [...bay.outline,...bay.connection.outline,...(bay.workshop?.outline ?? []),plan.position,...sample.map(s=>s.p)],
    xs = limit.map(p=>p[0]), zs = limit.map(p=>p[1]),
    x0 = Math.min(...xs)-8, x1 = Math.max(...xs)+8, z0 = Math.min(...zs)-8, z1 = Math.max(...zs)+8,
    scale = Math.min(frame.width/(x1-x0),frame.height/(z1-z0)),
    at = ([x,z])=>[frame.x+frame.width/2+(x1/2+x0/2-x)*scale,frame.y+frame.height/2+(z1/2+z0/2-z)*scale],
    points = list=>list.map(p=>at(p).map(v=>v.toFixed(2)).join(',')).join(' '),
    polygon = (list,fill,stroke='none',line=1.4)=>studyMark(sheet,'polygon',{points:points(list),fill,stroke,'stroke-width':line}),
    line = (list,stroke,w,dash,marker)=>studyMark(sheet,'polyline',{points:points(list),fill:'none',stroke,
      'stroke-width':w,'stroke-linejoin':'round','stroke-linecap':'round',
      ...(dash ? {'stroke-dasharray':dash} : {}),...(marker ? {'marker-end':`url(#${marker})`} : {})}),
    box = (a,b,c,d)=>[bay.point(a,c),bay.point(b,c),bay.point(b,d),bay.point(a,d)];
  const defs = studyMark(svg,'defs',{}),
    clip = studyMark(defs,'clipPath',{id:'firehall-plan-window'}),
    arrow = (id,color)=>{
      const mark = studyMark(defs,'marker',{id,viewBox:'0 0 10 10',refX:8,refY:5,markerWidth:5,markerHeight:5,orient:'auto'});
      studyMark(mark,'path',{d:'M0 0L10 5L0 10Z',fill:color});
    };
  studyMark(clip,'rect',frame);
  arrow('firehall-crew-arrow',crew);
  arrow('firehall-launch-arrow',launch);
  const sheet = studyMark(svg,'g',{'clip-path':'url(#firehall-plan-window)'});
  studyMark(sheet,'rect',{...frame,fill:'#faf9f1'});
  const tiles = [];
  for (const triangle of [...(plan.surface?.existing ?? []),...(plan.surface?.proposed ?? []),...bay.triangles]) {
    const [a,b,c,d,e,f] = triangle.flat(), coords = [[a,b],[c,d],[e,f]],
      screen = coords.map(at);
    if (screen.every(p=>p[0]<frame.x) || screen.every(p=>p[0]>frame.x+frame.width) ||
        screen.every(p=>p[1]<frame.y) || screen.every(p=>p[1]>frame.y+frame.height)) continue;
    tiles.push('M'+points(coords).replaceAll(' ','L')+'Z');
  }
  studyMark(sheet,'path',{d:tiles.join(''),fill:water,stroke:water,'stroke-width':.55});
  const [coreX,coreY] = at(plan.position);
  studyMark(sheet,'circle',{cx:coreX,cy:coreY,r:model.R*scale,fill:'#e1e9df','fill-opacity':.48,stroke:'#56776b','stroke-width':2});
  studyMark(sheet,'circle',{cx:coreX,cy:coreY,r:model.r*scale,fill:'none',stroke:'#91a398','stroke-width':1.3});
  polygon(bay.outline,'#eddfce',ink,2.2);
  polygon(box(bay.quayBack,bay.rim,-bay.halfWidth,bay.halfWidth),'#e2eade',ink);
  polygon(box(bay.serviceBack,bay.quayBack,-bay.halfWidth,bay.halfWidth),'#e4b0a1',ink);
  if (bay.workshop) polygon(bay.workshop.outline,'#e4b0a1',ink,2);
  polygon(bay.connection.outline,'#e4b0a1',ink,2);
  for (const [i,offset] of bay.slipCenters.entries()) {
    const active = route?.index===i, half = bay.berthWidth/2, hull = bay.boat.beam/2;
    polygon(box(bay.back,bay.rim,offset-half,offset+half),active?'#a4cbd5':water,ink,.9);
    const nose = bay.rim-1.2, tail = nose-bay.boat.length;
    polygon([bay.point(tail,offset-hull),bay.point(nose-1.8,offset-hull),
      bay.point(nose,offset),bay.point(nose-1.8,offset+hull),bay.point(tail,offset+hull)],active?'#a64e43':'#e9ece1','#4a655c',1.2);
    line([bay.point(bay.rim,offset-half),bay.point(bay.rim,offset+half)],active?crew:'#4a655c',3);
  }
  if (sample.length) line(sample.map(s=>s.p),launch,4.2,'9 7','firehall-launch-arrow');
  for (const deck of siteFirehallCrewDecks(bay)) {
    const platform = polygon(box(...deck),'#eac6b9',crew,1.25);
    platform.setAttribute('fill-opacity','.72');
  }
  const passage = bay.connection.path, side = bay.connection.side,
    fromRing = drawingMix(plan.position,passage[0],.87),
    edge = (bay.halfWidth-bay.sideLane/2)*(side===2 ? Math.sign(bay.connection.station || 1) : side),
    gallery = side===2 ? [bay.point(bay.rim-1.08,edge),bay.point(bay.quayBack-.15,edge)]
      : side ? [bay.point(bay.connection.station,edge),bay.point(bay.quayBack-.15,edge)] : [],
    staff = bay.point((bay.serviceBack+bay.quayBack)/2,edge);
  line([fromRing,...passage,...gallery,staff],crew,4.6,'8 6','firehall-crew-arrow');
  const badge = (world,char,color)=>{
    const [x,y] = at(world);
    studyMark(sheet,'circle',{cx:x,cy:y,r:14,fill:color,stroke:'#fffefa','stroke-width':2});
    studyMark(sheet,'text',{x,y:y+5,fill:'#fffefa','text-anchor':'middle',
      'font-family':'system-ui, sans-serif','font-size':15,'font-weight':'700'},char);
  };
  badge(fromRing,'A',crew);
  badge(staff,'B',crew);
  badge(bay.point(bay.rim-5,bay.slipCenters[0]),'C',launch);
  if (sample.length) badge(sample.at(-1).p,'D',launch);
  studyMark(svg,'rect',{...frame,fill:'none',stroke:'#c9d7cc','stroke-width':1.5});
  studyMark(svg,'path',{d:'M65 115V69m-7 10 7-10 7 10',stroke:ink,'stroke-width':2,fill:'none'});
  label(58,61,'N',18,ink,'bold');
  label(899,66,'Crew access',27,ink,'bold');
  label(899,110,'A  Ring connection',21,crew,'bold');
  label(899,138,side ? 'Link and upper gallery' : 'Enclosed crew link',18,muted);
  label(899,189,'B  Maintenance',21,crew,'bold');
  label(899,217,'Workshop and quay',18,muted);
  label(899,294,'Canal launch',27,ink,'bold');
  label(899,339,'C  Covered slips',21,launch,'bold');
  label(899,367,`${bay.capacity} craft · ${bay.slipCenters.length} doors`,18,muted);
  if (route) {
    label(899,416,'D  Response route',21,launch,'bold');
    label(899,444,'East toward downtown',18,muted);
    label(899,473,'Canal below the ring',18,muted);
  }
  studyMark(svg,'path',{d:`M900 611h${10*scale}m-${10*scale} 5v-10m${10*scale} 0v10`,stroke:ink,'stroke-width':1.8,fill:'none'});
  label(899,636,'10 m',16,muted);
  return svg;
}
