import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {readLand,readView} from '../src/landscape/plan.mjs';

test('the landscape editor keeps an orbit and a weather beat from phone through export and reopen',
  {skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:55000},async t=>{
    const store=openStudio(':memory:'),key=randomUUID();
    const p=store.createProject({media:'film',title:'A place',description:'Establish the shore.',creator:'Studio'});
    const server=createStudioServer({store,accessKey:key,missionDispatch:false,runner:{}}).listen(0,'127.0.0.1');
    t.after(()=>{server.closeAllConnections();server.close();store.close();});
    await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port;
    const base=origin+'/studio/projects/'+p;
    const {chromium}=await import('playwright-core');
    const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
      chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(message.type()==='error')errors.push(message.text().slice(0,160));});
    const response=await fetch(base+'/landscape',{redirect:'manual'});
    assert.ok(response.status!==200);
    const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
    const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
    await page.context().addCookies([{url:origin,name,value}]);
    await page.goto(base+'/content');
    await page.locator('a[href$="/landscape"]').first().click();
    const el=k=>page.locator('[data-ls-'+k+']');
    const download=async key=>{
      const waiting=page.waitForEvent('download');
      await el(key).click();
      return readFile(await (await waiting).path());
    };
    await page.waitForSelector('[data-ls-report]:not(:empty)');
    assert.equal(await el('fallback').isVisible(),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await el('tab=Sky').tap();
    await page.selectOption('[data-land-key=weather]','storm');
    await el('scrub').fill('16');
    await el('screen').press('ArrowRight');
    const raw=await download('save');
    const file=JSON.parse(raw);
    const {position,clock}=readView(file);
    assert.equal(clock,16);
    assert.equal(position.turn,-10);
    assert.equal(readLand(file).weather,'storm');
    await el('view=survey').tap();
    await el('scrub').fill('0');
    const load=buffer=>el('file').setInputFiles({name:'land.json',mimeType:'application/json',buffer});
    await load(Buffer.from(JSON.stringify({...file,frame:{...file.frame,tilt:95}})));
    await page.waitForFunction(()=>document.querySelector('[data-ls-notice]').textContent.includes('4 KiB'));
    assert.equal(await el('scrub').inputValue(),'0');
    await load(raw);
    await page.waitForFunction(()=>document.querySelector('[data-ls-report]').textContent.includes('78 mm/h'));
    assert.equal(await el('scrub').inputValue(),'16');
    assert.deepEqual(JSON.parse(await download('save')),file);
    await page.locator('.ls-exports summary').tap();
    assert.equal((await download('height'))[24],16);
    assert.equal(JSON.parse(await download('weather')).keyframes.at(-1).rain,78);
    const still=await download('still');
    assert.equal(still.readUInt32BE(16),1152);
    assert.equal(still.readUInt32BE(20),648);
    assert.ok(still.length>20000);
    await page.evaluate(()=>{
      const read=File.prototype.text;
      File.prototype.text=function(){
        if(this.name!=='slow.json')return read.call(this);
        return new Promise(resolve=>{window.finishRead=()=>resolve(read.call(this));});
      };
    });
    const slow=async()=>{
      await el('file').setInputFiles({name:'slow.json',mimeType:'application/json',
        buffer:Buffer.from(JSON.stringify({...file,land:{...file.land,weather:'lift'}}))});
      await page.waitForFunction(()=>!!window.finishRead);
    };
    const finish=async()=>{
      await page.evaluate(async()=>{
        window.finishRead();delete window.finishRead;
        await new Promise(resolve=>setTimeout(resolve,120));
      });
    };
    const weather=page.locator('[data-land-key=weather]');
    await slow();
    await load(raw);
    await finish();
    assert.equal(await weather.inputValue(),'storm');
    await slow();
    await weather.selectOption('mist');
    await finish();
    assert.equal(await weather.inputValue(),'mist');
    assert.deepEqual(errors,[]);
  });
