import {test as base,expect,type Page} from '@playwright/test'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {mkdtemp,rm,mkdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {baseline,midnight} from '../packages/fixtures/src'
const evidence=process.env.YOZORA_SHOTS||'test-results/screens'
const test=base.extend<{server:{url:string;secret:string}} >({
 server:async({browserName},use)=>{
  const root=await mkdtemp(join(tmpdir(),'yozora-'+browserName+'-e2e-'))
  const dir=join(root,'data')
  const child=spawn('./yozora',['--listen','127.0.0.1:0','--data-dir',dir],{env:{...process.env,YOZORA_BASE_URL:'',YOZORA_EPHEMERAL_VISITORS:''}})
  try{
    const [raw]=await once(child.stdout,'data')
    const match=String(raw).match(/localhost:(\d+)\/admin#setup=(\S+)/)
    if(!match)throw Error('No Owner URL')
    await mkdir(evidence,{recursive:true})
    await use({url:'http://127.0.0.1:'+match[1],secret:match[2]})
  } finally{
    if(child.exitCode===null){child.kill('SIGTERM');await once(child,'close')}
    await rm(root,{recursive:true,force:true})
  }
 }
})
const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true})
const capture=async(page:Page,name:string)=>{
 await page.waitForTimeout(450)
 await page.screenshot({path:join(evidence,name+'.png')})
}
async function init(page:Page,url:string){
 await page.goto(url)
 await expect(page.locator('main[data-ready=true]')).toBeVisible()
 await expect(page.locator('.presence.active')).toBeVisible()
}
test.beforeEach(async({page})=>{
 await page.addInitScript(()=>localStorage.setItem('yozora.visited','true'))
})
test('A01 · Shanghai baseline and both layouts',async({page,server})=>{
 const errors:string[]=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.clock.setFixedTime(baseline)
 await page.route('**/api/v1/time',r=>r.fulfill({json:{s1:baseline,s2:baseline}}))
 await init(page,server.url)
 await expect(page.getByRole('timer')).toHaveAttribute('aria-label','07:03:18:32')
 expect(await page.evaluate(()=>typeof Reflect.get(window,'yozoraTest'))).toBe('undefined')
 await capture(page,'01-winter')
 await button(page,'下一个场景').click()
 await expect(page.locator('main')).toHaveAttribute('data-scene','coast')
 await capture(page,'02-coast')
 await button(page,'上一个场景').click()
 for(const [width,height] of [[390,844],[320,568],[844,390],[1920,1080]]){
  await page.setViewportSize({width,height});await page.mouse.move(7,112)
  await capture(page,width===390?'03-phone':'layout-'+width)
  const overflow=await page.locator('.field,header button,footer button,.phrase').evaluateAll(els=>els.filter(el=>{
    const r=el.getBoundingClientRect()
    return r.width>0&&(r.x<-.5||r.right>innerWidth+.5||r.y<-.5||r.bottom>innerHeight+.5)
   }).map(el=>el.className))
  expect(overflow).toEqual([])
 }
 expect(errors).toEqual([])
})
test('A06 · actual show frames via isolated embedded player',async({page,server})=>{
 await page.goto(server.url+'/?embed=1')
 await expect(page.locator('main[data-ready=true]')).toBeVisible()
 for(const time of [-10000,-1000,0,10000,12000,30000]){
  await page.evaluate(t=>window.postMessage({type:'yozora.preview',t,playing:false},location.origin),time)
  await expect(page.locator('main')).toHaveAttribute('data-phase',time===-10000?'countdown':time===-1000?'last':time===0?'burst':time===30000?'return':'year')
  if(time===10000)await page.waitForTimeout(1600)
  await capture(page,time===10000?'04-midnight':'show-'+time)
 }
 const data=await (await page.request.get(server.url+'/api/v1/admin/session')).json()
 expect(data.online).toBe(0)
})
test('A04 · explicit pack, offline reload, entire last twelve seconds with no GPU',async({page,server,context})=>{
 await page.addInitScript(()=>{
   const orig=HTMLCanvasElement.prototype.getContext
   Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{value:function(type:string,...args:unknown[]){
     return type.startsWith('webgl')?null:Reflect.apply(orig,this,[type,...args])
   }})
 })
 await init(page,server.url)
 await expect(page.locator('canvas.world')).toHaveAttribute('data-renderer','canvas2d')
 await button(page,'设置').click();await button(page,'离线包').click()
 await button(page,'保存当前场景').click();await expect(page.getByText('已保存')).toBeVisible()
 await context.setOffline(true)
 await page.reload()
 await expect(page.locator('main[data-ready=true]')).toBeVisible()
 await expect(page.locator('.presence')).toContainText('离线')
 await button(page,'设置').click();await page.getByText(/预演跨年/).click()
 await expect(page.locator('main')).toHaveAttribute('data-phase','farewell')
 await expect(page.locator('main')).toHaveAttribute('data-phase','countdown')
 await expect(page.locator('main')).toHaveAttribute('data-phase','burst',{timeout:14000})
 await expect(page.locator('.greeting')).toBeVisible({timeout:13500})
 await capture(page,'offline')
 await page.keyboard.press('Escape')
 await button(page,'设置').click();await button(page,'离线包').click()
 await button(page,'删除').click()
 await expect(button(page,'删除')).toHaveCount(0)
})
test('A07 · global wish across clients, report, like, retract',async({page,server,browser})=>{
 const visitor=await browser.newPage({locale:'zh-CN',viewport:{width:390,height:844}})
 try{
  await init(page,server.url);await init(visitor,server.url)
  await expect(page.locator('.presence')).toContainText('2 人在线')
  await button(page,'许愿星图').click();await button(visitor,'许愿星图').click()
  await button(page,'点亮第一颗心愿星').click()
  const text='愿明年，我们还能一起看雪。'
  await page.locator('textarea').fill(text)
  await page.getByRole('dialog').getByRole('button',{name:'许下心愿'}).click()
  await button(visitor,text).click()
  await button(visitor,'喜欢').click()
  await expect(button(page,'喜欢')).toHaveText('1')
  await button(visitor,'举报').click();await expect(visitor.getByText('已提交审核')).toBeVisible()
  await capture(page,'05-wishes');await capture(visitor,'wishes-phone')
  await button(page,'删除').click()
  await expect(visitor.locator('.popup')).toHaveCount(0)
  await button(visitor,'列表').click();await expect(visitor.locator('article')).toHaveCount(0)
  await button(page,'返回').click();await expect(button(page,'许愿星图')).toBeFocused()
 }finally{await visitor.close()}
})
test('A08 · setup, private director seeking and live return',async({page,server})=>{
 const calls:string[]=[]
 page.on('request',r=>{if(r.url().endsWith('/admin/cues'))calls.push(r.url())})
 await page.goto(server.url+'/admin#setup='+server.secret)
 await page.locator('input[name=username]').fill('Admin')
 await page.locator('input[name=password]').fill(randomUUID())
 expect(new URL(page.url()).hash).toBe('')
 await page.locator('button[type=submit]').click()
 const scene=page.frameLocator('.ya-frame iframe').locator('main')
 await expect(scene).toHaveAttribute('data-ready','true')
 await capture(page,'06-director')
 const slider=page.locator('.ya-timeline input[type=range]')
 await slider.evaluate((el:HTMLInputElement)=>{el.value='120000';el.dispatchEvent(new Event('input',{bubbles:true}))})
 await expect(scene).toHaveAttribute('data-phase','burst')
 await page.locator('.ya-leave').click()
 await expect(scene).not.toHaveAttribute('data-phase','burst')
 expect(calls).toHaveLength(0)
})
test('A09 · private memory, image export, deletion, no material in HTTP requests',async({page,server})=>{
 const marker='local-'+randomUUID(),traffic:string[]=[]
 page.on('request',req=>traffic.push(req.url(),req.postData()||''))
 page.on('websocket',ws=>ws.on('framesent',event=>traffic.push(String(event.payload))))
 await init(page,server.url)
 await button(page,'设置').click();await button(page,'年度回忆').click()
 const input=page.locator('textarea').first()
 await input.fill(marker);await button(page,'保存').click()
 await expect(page.getByText('已保存')).toBeVisible()
 await page.reload()
 await button(page,'设置').click();await button(page,'年度回忆').click()
 await expect(input).toHaveValue(marker)
 await button(page,'返回').click();await button(page,'分享').click()
 await button(page,'海报').click()
 await expect(page.locator('dialog img')).toBeVisible()
 await expect.poll(()=>page.locator('dialog img').evaluate((el:HTMLImageElement)=>el.naturalWidth)).toBe(1080)
 const png=await page.locator('dialog img').evaluate(async(el:HTMLImageElement)=>{
  const bytes=await (await fetch(el.src)).arrayBuffer()
  return new TextDecoder('latin1').decode(bytes).includes('local-')
 })
 expect(png).toBe(false)
 await button(page,'返回').click();await button(page,'年度回忆').click()
 await button(page,'全部清除').click()
 await expect(input).toHaveValue('')
 await page.reload()
 await button(page,'设置').click();await button(page,'年度回忆').click()
 await expect(input).toHaveValue('')
 expect(traffic.join('')).not.toContain(marker)
})
test('A03 · target independent of browser time zone',async({page,server})=>{
 await init(page,server.url);await button(page,'设置').click()
 await page.getByLabel('时区').selectOption('Asia/Tokyo')
 await button(page,'关闭').click()
 await expect(page.locator('.stamp')).toContainText('Tokyo')
 expect(midnight-baseline).toBe(616712000)
})
