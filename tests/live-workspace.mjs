import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const output = fileURLToPath(new URL('../shots/workspace/', import.meta.url));
mkdirSync(output,{recursive:true});
const errors = [];
const browser = await puppeteer.launch({
  executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true, protocolTimeout:180000,
  args:['--use-gl=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--mute-audio','--window-size=1440,900'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror',e => { errors.push(e.message); console.error(e.stack); });
  page.on('console',m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.evaluateOnNewDocument(() => {
    window.WebSocket = class extends EventTarget { send() {} close() {} };
    window.pads = [];
    Object.defineProperty(navigator,'getGamepads',{value:()=>pads});
  });
  const evaluate = (fn,...args) => page.evaluate(fn,...args);
  const key = code => page.keyboard.press(code);
  const resize = async (width,height) => {
    await page.setViewport({ width,height });
    await evaluate(()=>new Promise(resolve => requestAnimationFrame(resolve)));
  };
  const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
  const load = async () => {
    await page.goto(new URL('?lab=1',process.env.RIFT_TEST_URL || 'http://localhost:8000/').href,
      {waitUntil:'domcontentloaded',timeout:120000});
    await page.waitForFunction(() => window.RIFT?.testing.active,{timeout:90000});
    await evaluate(async () => {
      const g = window.g = RIFT;
      const url = performance.getEntriesByType('resource').find(e=>new URL(e.name).pathname.endsWith('/src/core/Input.js')).name;
      window.input = (await import(url)).Input;
      window.lab = g.testing; window.panel = g.testingPanel; window.w = panel.windows;
      window.main = w.state.windows.main;
      window.tick = (n=1) => { for (let i=0;i<n;i++) update(1/60); };
      window.update = g.update.bind(g);
      window.render = g.renderFrame.bind(g);
      // Deterministic ticks between real browser events. Composite one real WebGL
      // frame per screenshot. The OS frame rate must not change test outcomes.
      g.update = () => {};
      g.presentation.realRender = g.presentation.render;
      g.presentation.render = () => {};
      window.view = () => {
        g.presentation.render = g.presentation.realRender;
        try { render(0); } finally { g.presentation.render = () => {}; }
        panel.tools.sample();
      };
      window.pad = { id:'Workspace virtual pad',index:0,connected:true,mapping:'standard',axes:[0,0,0,0],
        buttons:Array.from({length:18},()=>({pressed:false,value:0})) };
      window.trigger = (i,down) => pad.buttons[i] = { pressed:down,value:down ? 1 : 0 };
      tick(2);
    });
  };
  const shot = async name => {
    await evaluate(()=>view());
    await page.screenshot({path:output+name+'.png'});
  };
  const tab = id => page.select('#labSection',id);
  const bounds = selector => page.$eval(selector,n => n.getBoundingClientRect().toJSON());
  const drag = async (selector,dx,dy,progress = false) => {
    const b = await bounds(selector);
    const x = b.x + (selector.includes('Header') ? 38 : b.width/2), y = b.y + b.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down();
    for (let n=1;n<=6;n++) {
      await page.mouse.move(x+dx*n/6,y+dy*n/6);
      if (progress) await evaluate(()=>tick());
    }
    await page.mouse.up();
  };
  await resize(1440,900);
  await load();
  const before = await evaluate(()=>JSON.stringify(g.save.data));
  assert.deepEqual(await evaluate(()=>[lab.mode,lab.panelOpen,input.enabled,g.paused,g.audio._pauseReasons.has('lab')]),['LIVE',true,true,false,false]);
  assert.ok(await evaluate(()=>Math.abs(document.querySelector('#hud').getBoundingClientRect().width-innerWidth)<1),'Full HUD');
  await page.keyboard.down('d');
  await page.keyboard.down('Space');
  await page.keyboard.down('Shift');
  assert.ok(await evaluate(()=>{tick(10);return g.player.x > 0 && g.player.boosting && g.weapon.shots>0;}));
  for (const k of ['Shift','Space','d']) await page.keyboard.up(k);
  await key('q');
  assert.ok(await evaluate(()=>{tick();return g.player.rollT>0;}));
  const start = await evaluate(()=>{
    lab.clearArena();
    lab.spawnDummies();
    window.enemy = lab.spawnEnemy('heavy',2)[0];
    lab.spawnBulletPattern();
    window.bolt = g.projectiles.enemy.find(b=>b.active);
    return [lab.tick,enemy.z,bolt.z,main.x,g.weapon.shots];
  });
  await drag('#testingGroundsPanel .labHeader',-132,34,true);
  const moved = await evaluate(()=>[lab.tick,enemy.z,bolt.z,main.x,g.weapon.shots,lab.panelOpen,lab.mode]);
  assert.ok(moved[0]>start[0] && moved[1]!==start[1] && moved[2]!==start[2] && moved[3]<start[3], JSON.stringify({start,moved}));
  assert.deepEqual(moved.slice(4),[start[4],true,'LIVE']);
  for (const edge of ['n','s','e','w','nw','ne','sw','se']) {
    await evaluate(()=>{Object.assign(main,{x:450,y:110,w:450,h:512});w.sync();});
    const before = await bounds('#testingGroundsPanel');
    await drag('#testingGroundsPanel [data-edge="'+edge+'"]',edge.includes('w')?-32:32,edge.includes('n')?-24:24);
    const after = await bounds('#testingGroundsPanel');
    assert.equal(after.width-before.width,/[ew]/.test(edge) ? 32 : 0,edge+' width');
    assert.equal(after.height-before.height,/[ns]/.test(edge) ? 24 : 0,edge+' height');
    assert.ok(await evaluate(()=>!input.firing && !w.gesture && lab.mode==='LIVE'));
  }
  await page.click('#labPage-pilot .labToggle');
  assert.ok(await evaluate(()=>{tick(3);return !input.firing && !lab.settings.godMode && !g.weapon.shots;}));
  await page.click('#labPage-pilot .labToggle');
  await tab('tuning');
  await page.focus('#labTuningSearch');
  const x = await evaluate(()=>g.player.x);
  await page.keyboard.down('d');
  await evaluate(()=>tick(6));
  await page.keyboard.up('d');
  await page.keyboard.type('wasd qep 12');
  assert.deepEqual(await evaluate(()=>[g.player.x,lab.mode,g.paused,g.player.rollT,input.firing]),[x,'LIVE',false,0,false]);
  await evaluate(()=>{lab.clearArena(); lab.spawnDummies(); pads=[pad]; tick(2); pad.axes[0]=.5; trigger(7,true); tick(11);});
  await tab('weapons');
  const edit = async (k,fraction) => {
    const sel = '#labPage-weapons [data-tuning-range="'+k+'"]';
    const r = await bounds(sel);
    await page.mouse.move(r.x+r.width*.1,r.y+r.height/2);
    await page.mouse.down();
    const a = await evaluate(()=>[g.player.x,g.weapon.shots]);
    for (let i=1;i<=8;i++) {
      await page.mouse.move(r.x+r.width*(.1+(fraction-.1)*i/8),r.y+r.height/2);
      assert.ok(await evaluate(()=>{tick(3);return input.firing && input.read().x>0 && !g.controllerMenus.root;}),'Controller retains flight during slider drag');
    }
    await page.mouse.up();
    const b = await evaluate(()=>[g.player.x,g.weapon.shots]);
    assert.ok(b[0]>a[0] && b[1]>a[1]);
  };
  await edit('playerDamage',.26);
  assert.equal(await evaluate(()=>lab.experiments.undo.length),3,'Two god mode toggles plus one continuous edit');
  await edit('playerFireRate',.54);
  const outputStats = await evaluate(()=> {
    const shots = g.weapon.shots;
    tick(30);
    const last = g.projectiles.player.filter(o=>o.active).sort((a,b)=>a.age-b.age)[0];
    return [lab.tuning.playerDamage,last?.damage,g.player.stats.damage,g.weapon.shots-shots,lab.experiments.undo.length];
  });
  assert.ok(outputStats[0]>2 && outputStats[1]===outputStats[2]*outputStats[0] && outputStats[3]>5 && outputStats[4]===4,JSON.stringify(outputStats));
  assert.ok(await evaluate(()=>{
    const rate=lab.tuning.playerFireRate;
    lab.experiments.travel();
    const undone = lab.tuning.playerFireRate===1;
    lab.experiments.travel(false);
    return undone && lab.tuning.playerFireRate===rate;
  }));
  await evaluate(()=>{pad.axes[0]=0;trigger(7,false);tick();lab.setMode('INSPECT');});
  await page.keyboard.down('a');
  assert.ok(await evaluate(()=>{trigger(7,true);tick();return input.firing && !input.read().x;}));
  await page.keyboard.up('a');
  await evaluate(()=>{trigger(7,false);lab.setMode('LIVE');lab.resetTuning();lab.clearArena();lab.spawnDummies();tick(40);});
  await key('F3'); await key('F6');
  const paused = await evaluate(()=>[g.time,lab.tick,...g.camera.position.toArray()]);
  await page.keyboard.down('w');
  const camera = await evaluate(()=>{tick(20);return [g.time,lab.tick,...g.camera.position.toArray()];});
  await page.keyboard.up('w');
  assert.deepEqual(camera.slice(0,2),paused.slice(0,2));
  assert.notDeepEqual(camera.slice(2),paused.slice(2));
  await key('F4');
  assert.ok(await evaluate(([time,n])=>Math.abs(g.time-time-1/60)<1e-8 && lab.tick===n+1 && lab.simulationPaused,paused));
  assert.ok(await evaluate(()=>{const n=lab.tick;lab.step(5);lab.step(10);tick();return lab.tick===n+15;}));
  await key('F6'); await key('F3');
  assert.ok(await evaluate(()=>{
    const p=g.player;
    tick(); // Poll a neutral trigger after changing owners.
    trigger(7,true);tick(14);
    const shot=g.projectiles.player.find(b=>b.active);
    const pos = [p.health,p.shield,p.x,p.y,p.vx,p.vy,p.group.rotation.z];
    const damage=p.stats.damage;
    lab.setAugmentRank('hotshot',4);
    const ok = shot?.active && p.stats.damage>damage && pos.every((v,i)=>v===[p.health,p.shield,p.x,p.y,p.vx,p.vy,p.group.rotation.z][i]);
    lab.experiments.toggle('hotshot');const off=p.stats.damage===damage;
    lab.experiments.toggle('hotshot');const on=p.stats.damage>damage;
    lab.experiments.save('Demo',true); lab.applyPreset('empty'); lab.experiments.load('Demo');
    return ok && on && off && g.upgrades.rank('hotshot')===4;
  }),'Live build and solo scenario');
  console.log('PASS: real keyboard, virtual controller + pointer tuning, continuous drag, eight handles, text isolation, history, camera and fixed ticks.');
  await evaluate(()=>{
    trigger(7,false); lab.applyPreset('empty');lab.clearArena();lab.spawnDummies();lab.spawnEnemy('gunship',4);
    Object.assign(main,{x:980,y:92,w:444,h:768});
    w.sync();
    lab.setSetting('autoFire',true);lab.setAugmentRank('helixVolley',2);lab.setAugmentRank('twinFangs',1);
    lab.setTuning('playerProjectileSize',1.5);
    tick(65);lab.spawnBulletPattern();tick(12);
  });
  await tab('pilot'); await shot('01-live');
  await tab('weapons');
  const range = await bounds('#labPage-weapons [data-tuning-range="playerDamage"]');
  await page.mouse.move(range.x+18,range.y+range.height/2);
  await page.mouse.down();
  await page.mouse.move(range.x+range.width*.27,range.y+range.height/2,{steps:6});
  await evaluate(()=>tick(12));
  await shot('02-editing');
  await page.mouse.up();
  await resize(1100,720);
  await evaluate(()=>{Object.assign(main,{x:764,y:50,w:320,h:614});w.sync();tick(9);});
  await shot('03-narrow');
  await resize(1600,960);
  await evaluate(()=>{Object.assign(main,{x:125,y:15,w:1350,h:300});w.sync();tick(6);});
  await shot('04-wide');
  await resize(1440,900);
  await evaluate(()=>{Object.assign(main,{x:952,y:84,w:468,h:760});w.sync();});
  for (const dock of ['top','bottom','left','right']) {
    const result = await evaluate(dock=>{
      w.state.reserved=true;
      main.w=432;main.h=295;
      w.command(panel.dialog,null,dock);
      tick();
      const c=g.renderer.domElement.getBoundingClientRect(), hud=document.querySelector('#hud').getBoundingClientRect();
      const ray=lab.rayAt(c.left+c.width/2,c.top+c.height/2);
      const center=g.camera.getWorldDirection(g.camera.position.clone());
      return {aspect:Math.abs(g.camera.aspect-c.width/c.height),x:Math.abs(c.left-hud.left),y:Math.abs(c.top-hud.top),
        width:Math.abs(c.width-hud.width),height:Math.abs(c.height-hud.height),aligned:ray.direction.dot(center),valid:c.width<innerWidth || c.height<innerHeight};
    },dock);
    assert.ok(result.aspect<.00001 && result.x<1 && result.y<1 && result.width<1 && result.height<1 && result.aligned>.999 && result.valid,JSON.stringify({dock,result}));
  }
  await tab('projectiles');await shot('05-docked');
  await evaluate(()=>{w.command(panel.dialog,null,'');Object.assign(main,{h:680,y:116});w.sync();});
  await page.click('#labCollapse');
  assert.ok(await evaluate(()=>lab.minimized && input.enabled));
  await shot('06-minimized');
  await page.click('#labCollapse');await page.click('#labMaximize');
  assert.equal((await bounds('#testingGroundsPanel')).width,1440);
  await page.click('#labMaximize');
  const dbl = async () => {
    const rect = await bounds('#testingGroundsPanel .labHeader');
    await page.mouse.click(rect.x+50,rect.y+18,{count:2});
  };
  await dbl(); assert.equal((await bounds('#testingGroundsPanel')).width,1440,'Double click maximize');
  await dbl(); assert.equal((await bounds('#testingGroundsPanel')).width,432,'Double click restore');
  await page.click('#labClose');
  assert.ok(await evaluate(()=>!lab.panelOpen && lab.active && input.enabled));
  await key('F2');await key('F8');
  assert.ok(await evaluate(()=>panel.root.hidden));
  await key('F8');
  await page.keyboard.down('Shift'); await key('x'); await page.keyboard.up('Shift');
  assert.ok(await evaluate(()=>w.clickThrough && !document.querySelector('#labRecover').hidden));
  await page.click('#labRecover');
  assert.ok(await evaluate(()=>!w.clickThrough));
  await evaluate(()=>{lab.setSetting('autoFire',false);tick(3);});
  await key('m');
  await page.mouse.move(601,413);await page.mouse.down();
  assert.ok(await evaluate(()=>{tick();return !input.firing && input.mouseOwner==='cursor';}));
  await page.mouse.up(); await key('m');
  await page.mouse.down();
  assert.ok(await evaluate(()=>{tick(10);return input.firing && input.aimPoint.x===601;}));
  await page.mouse.move(1132,248);
  await page.mouse.up();
  assert.ok(await evaluate(()=>!input.firing && !input.aimPoint));
  await page.keyboard.down('d');
  await key('F2');await key('F2');
  assert.ok(await evaluate(()=>{tick();return input.read().x===1 && lab.panelOpen;}));
  await page.keyboard.up('d');
  await tab('weapons');
  await page.click('[data-tool="detach"]');
  await tab('performance');
  await page.click('[data-tool="detach"]');
  await drag('[data-panel="performance"] .labHeader',36,-44);
  const windows = await evaluate(()=>JSON.stringify(w.state.windows));
  await wait(420);
  await load();
  assert.equal(await evaluate(()=>JSON.stringify(w.state.windows)),windows);
  assert.equal(await page.$$eval('.labSatellite',nodes=>nodes.length),2);
  await evaluate(()=>{
    lab.spawnEnemy('elite',2);lab.setSetting('autoFire',true);lab.setAugmentRank('prismLance',2);
    lab.setAugmentRank('scatterNova',1);tick(64);
    panel.selectTab('augments');w.sync();
  });
  await shot('07-detached');
  const fullscreen = await evaluate(async()=>{
    try {await document.documentElement.requestFullscreen();return !!document.fullscreenElement;}
    catch {return false;}
  });
  await resize(852,570);
  assert.ok(await page.$$eval('#labDesktop .labHeader',nodes=>nodes.every(n=>{
    const r=n.getBoundingClientRect();return r.top>=0 && r.left>=0 && r.right<=innerWidth+1 && r.bottom<innerHeight;
  })));
  if (fullscreen) await evaluate(()=>document.exitFullscreen());
  await resize(1440,900);
  console.log('PASS: minimized, close, restore, fullscreen API =',fullscreen,', reserved viewport, reload and recovery.');
  await evaluate(()=>{w.load('Default');panel.selectTab('camera');lab.setMode('PAUSED');lab.inspector.cycle('player');panel.tools.setCamera('orbit');});
  await drag('#gameCanvas',125,38);
  await shot('08-camera');
  await evaluate(()=>{
    panel.tools.setCamera('game');
    panel.selectTab('inspector');
    lab.setSetting('pick',true);
    tick();
  });
  const [cx,cy] = await evaluate(()=>{
    const pt = g.player.group.position.clone().project(g.camera);
    return [(pt.x+1)*innerWidth/2,(1-pt.y)*innerHeight/2];
  });
  await page.mouse.click(cx,cy);
  assert.equal(await evaluate(()=>lab.inspector.selection()?.type),'player');
  assert.ok(await evaluate(()=>{
    const ins = lab.inspector;
    if (!ins.cycle('enemy')) return false;
    const e = ins.selection().o;
    ins.edit('x',4);ins.edit('speed',1.25);ins.edit('freeze',1);ins.edit('hp',1);
    const held = e.labFrozen && e.x===4 && e.mesh.position.x===4 && e.labSpeed===1.25 && e.target.hp===1;
    const duplicated = ins.edit('duplicate',1);
    ins.edit('remove',1);
    if (!ins.cycle('bolt')) return false;
    ins.edit('speed',55);ins.edit('freeze',1);
    const b=ins.selection().o;
    ins.setCamera('selected');tick();
    const following = Math.abs(ins.center.x-b.x)<.001 && b.speed===55 && b.labFrozen;
    ins.edit('freeze',0);
    panel.tools.setCamera('game');
    lab.setTuning('arenaWidth',18);lab.setTuning('arenaHeight',12);
    lab.setSetting('behavior','dive');
    ins.cycle('player');ins.edit('x',20);ins.edit('y',10);
    const bounded = g.player.x===9 && g.player.y===8;
    ins.edit('x',0);ins.edit('y',1);
    lab.resetSettings();
    const reset = lab.tuning.arenaWidth===44 && !lab.settings.behavior;
    lab.experiments.travel();
    const restored = lab.tuning.arenaWidth===18 && lab.settings.behavior==='dive';
    lab.experiments.travel(false);
    lab.setMode('LIVE');
    lab.setSetting('timeScale',5);
    const n=lab.tick,time=g.time;
    tick();
    const accelerated = lab.tick===n+5 && Math.abs(g.time-time-5/60)<1e-8;
    lab.setSetting('timeScale',1);
    lab.setSetting('autoFire',true);
    return held && duplicated && !e.active && following && bounded && reset && restored && accelerated;
  }),'Selection, object editing, flight bounds, overrides, substeps');
  await tab('stats');
  assert.ok(await evaluate(()=>{panel.tools.sample();return document.querySelectorAll('#labPage-stats tbody tr').length>=12;}));
  await evaluate(()=>{
    panel.tools.setCamera('game');lab.setMode('LIVE');w.load('Default');panel.selectTab('performance');
    lab.applyPreset('arsenal');lab.spawnEnemy('heavy',6);lab.spawnBulletPattern();tick(24);
    w.state.pins=['fps','frame','bolts','dps'];panel.tools.pins();
    for(let i=0;i<12;i++){tick(3);panel.tools.sample();}
  });
  await shot('09-performance');
  await evaluate(()=>{
    w.load('Custom'); w.state.pins=['dps','hits','speed'];w.state.favorites=['playerDamage','playerFireRate','boostSpeed','projectileCount','trailWidth','boltGlow','spawn','godMode'];
    w.state.windows.main.w=380;
    w.detach('combat');Object.assign(w.state.windows.combat,{x:16,y:158,w:305,h:308});
    w.save('Dev flight');panel.refreshLayout();w.sync();tick(4);
  });
  await shot('10-custom');
  const results = await evaluate(()=>{
    const records = {};
    const cases = {
      hidden:()=>lab.setPanelOpen(false),
      minimized:()=>w.command(panel.dialog,'collapse'),
      floating:()=>panel.selectTab('weapons'),
      open:()=>panel.selectTab('tuning'),
      docked:()=>{w.state.reserved=true;w.command(panel.dialog,null,'right');},
      detached:()=>{w.detach('weapons');w.detach('augments');w.detach('movement');},
      metrics:()=>{w.detach('combat');w.detach('performance');panel.selectTab('flight');},
      intensive:()=>{lab.applyPreset('all');lab.spawnEnemy('scout',10);lab.spawnBulletPattern();tick(10);w.detach('combat');panel.selectTab('performance');},
    };
    for (const [name,setup] of Object.entries(cases)) {
      w.load('Default');setup();tick(3);
      document.body.getBoundingClientRect();
      const times=[];
      for (let run=0;run<5;run++) {
        const start=performance.now();
        for(let i=0;i<40;i++) panel.tools.sample();
        times.push((performance.now()-start)/40);
      }
      const start=performance.now();
      tick(60);
      records[name]={sampleMs:+times.sort((a,b)=>a-b)[2].toFixed(3),updateMs:+((performance.now()-start)/60).toFixed(3)};
    }
    return records;
  });
  writeFileSync(output+'measurements.json',JSON.stringify(results,null,2));
  console.table(results);
  assert.ok(await evaluate(()=>{
    for (const name of ['Flight testing','Weapon lab','Augment lab','VFX studio','PvP testing','Performance','Cinematic','Custom']) {
      if (!w.load(name) || w.nodes.size !== document.querySelectorAll('.labSatellite').length+1) return false;
      panel.tools.sample();
    }
    if (!w.load('Dev flight')) return false;
    const saved = JSON.stringify(w.record());
    w.load('Default');
    if (!w.apply(w.parse(JSON.parse(saved))) || !w.nodes.has('combat') || !w.state.favorites.includes('boltGlow')) return false;
    w.load('Default');
    lab.setSetting('audioPaused',true);
    const n = lab.tick;
    tick();
    const muted = g.audio._pauseReasons.has('lab') && lab.tick===n+1;
    lab.setSetting('audioPaused',false);
    lab.setMode('PAUSED'); panel.close(); tick();
    const held = lab.tick===n+1 && g.audio._pauseReasons.has('lab');
    lab.setMode('LIVE'); panel.open();
    lab.setSetting('advanced',true); lab.setTuning('playerDamage',500);
    const extended = lab.getTuning('playerDamage')===500;
    lab.setSetting('advanced',false);
    return muted && held && !g.audio._pauseReasons.has('lab') && extended && lab.getTuning('playerDamage')===20;
  }),'Preset and custom layouts, JSON recall, independent mute and experimental bounds');
  await tab('keys');
  await page.click('[data-binding=pause]');
  await key('j'); await key('j');
  assert.equal(await evaluate(()=>lab.mode),'PAUSED');
  await key('j');
  await page.keyboard.down('Shift'); await key('h'); await page.keyboard.up('Shift');
  assert.ok(await evaluate(()=>document.body.classList.contains('labClean')));
  await key('F2');
  assert.ok(await evaluate(()=>!lab.clean && panel.dialog.open));
  console.log('PASS: all layouts, settings validation, audio independence, custom shortcuts and clean view.');
  const exit = await evaluate(()=>{
    w.load('Default');
    for(let i=0;i<4;i++) {lab.exit();lab.enter();tick();}
    const single=document.querySelectorAll('#testingGroundsPanel').length===1;
    lab.exit();g.startRun();g.director.go('TRAVERSAL_1');tick(3);
    return [single,lab.active,input.lab,document.querySelectorAll('.labSatellite').length,g.camera3.camera===g.camera,
      g.display.width===innerWidth,g.audio._pauseReasons.has('lab'),JSON.stringify(g.save.data)];
  });
  assert.deepEqual(exit,[true,false,null,0,true,true,false,before]);
  await page.keyboard.down('d');await page.keyboard.down('Space');
  assert.ok(await evaluate(()=>{tick(15);return g.player.x>0 && g.weapon.shots>0;}));
  await page.keyboard.up('d');await page.keyboard.up('Space');
  await key('p');assert.ok(await evaluate(()=>g.paused));await key('p');
  assert.ok(await evaluate(()=>{
    const t=g.time;
    lab.attachSession({metrics:()=>({ping:23})});
    panel.open();lab.setMode('PAUSED');lab.setSetting('timeScale',.05);lab.setSetting('godMode',true);
    lab.setTuning('playerDamage',10);lab.step();
    tick(6);
    const safe = !lab.active && !lab.simulationPaused && lab.metrics.read().ping===23 && g.time>t &&
      lab.getTuning('playerDamage')===1 && lab.settings.timeScale===1 && !lab.settings.godMode &&
      !!document.querySelector('#labSection option[value=network]');
    lab.attachSession(null);
    return safe;
  }));
  // Repeat the core mixed-device interaction on the ordinary animation loop.
  // Let WebGL actually present between mouse events on slow software GPUs too.
  await evaluate(()=>{
    lab.enter(); w.load('Default'); panel.selectTab('weapons');
    pads=[pad]; trigger(7,false); tick(2);
    pad.axes[0]=.39; trigger(7,true);
    g.presentation.render = g.presentation.realRender;
    g.update = update;
  });
  await page.waitForFunction(()=>input.firing && g.weapon.shots>0 && g.player.x>0,{timeout:60000});
  const damageRange = await bounds('#labPage-weapons [data-tuning-range=playerDamage]');
  const liveStart = await evaluate(()=>[lab.tick,g.weapon.shots]);
  await page.mouse.move(damageRange.left+14,damageRange.top+damageRange.height/2);
  await page.mouse.down();
  await page.mouse.move(damageRange.left+damageRange.width*.35,damageRange.top+damageRange.height/2,{steps:4});
  await page.waitForFunction(([n,shots])=>lab.tick>n && g.weapon.shots>shots &&
    g.projectiles.player.some(o=>o.active && o.damage>=g.player.stats.damage*lab.tuning.playerDamage) &&
    lab.tuning.playerDamage>2 && input.read().x>0 && input.firing && lab.panelOpen && !g.audio._pauseReasons.has('lab'),
    {timeout:60000},liveStart);
  await page.mouse.up();
  await evaluate(()=>{pad.axes[0]=0;trigger(7,false);lab.exit();});
  console.log('PASS: animation loop and WebGL active while the virtual pad flies and fires through pointer tuning.');
  assert.deepEqual(errors,[]);
  console.log('PASS: four re-entry cycles, campaign input, pause, audio, save isolation, read-only adapter. Gamepad is simulated.');
} finally {
  await browser.close();
}
