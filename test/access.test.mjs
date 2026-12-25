import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {openStore} from '../store.mjs'
import {serve} from '../server.mjs'
import {training} from '../training.mjs'
import {localDay,shift} from '../public/domain.js'
import {localTime,nextDue,notices,outsideStatus} from '../public/rules.js'
import {injuries} from '../public/pages.js'

const today=localDay(), password='a long password'
const base={action:'create',priority:'High',area:'Dock',owner:'Pat',title:'Fell',description:'Notes',repeat:0,occurred:today,due:today}
async function start(t,server) {
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  t.after(()=>{server.closeAllConnections();server.close()})
  return 'http://127.0.0.1:'+server.address().port
}
// One browser: keeps its cookie and always sends the newest version.
function visitor(url) {
  let cookie=''
  const ask=async body=>{
    const res=await fetch(url+'/api',{method:body?'POST':'GET',headers:{origin:url,cookie,'content-type':'application/json'},body:JSON.stringify(body)})
    const set=res.headers.get('set-cookie')
    if(set) {assert.match(set,/HttpOnly; SameSite=Strict/);cookie=set.split(';')[0]}
    return {status:res.status,...await res.json()}
  }
  return {ask,act:async body=>ask({version:(await ask()).version,...body})}
}

test('once locked, only people on the list get injury details from the server',async t=>{
  const store=openStore(':memory:')
  t.after(store.close)
  const url=await start(t,serve(store,true)), dana=visitor(url), other=visitor(url)
  const now=localTime(new Date(Date.now()-60000))
  await dana.act({...base,kind:'Incident'})
  await dana.act({action:'person',name:'Sam',job:'Welder',department:'Paint'})
  const injury={action:'case',id:'CS-0001',hurt:'yes',type:'injury',person:'EMP-0001',date:now.slice(0,10),work_related:'yes',new_case:'yes',
    outcome:'medical',log_text:'Cut palm',cause:'Bare edge'}
  assert.equal((await dana.act(injury)).status,200)
  await dana.act({action:'severe',id:'CS-0001',severe:'hospital',happened:now,learned:now})
  await dana.act({action:'year',year:today.slice(0,4),employees:'6',hours:'11800'})
  assert.equal((await other.ask()).rows[0].case.log_text,'Cut palm','open until someone locks it')

  assert.equal((await dana.act({action:'allow',login:'Dana',password:'short'})).status,400)
  const locked=await dana.act({action:'allow',login:'Dana',password})
  assert.deepEqual([locked.status,locked.access],[200,{on:true,user:'dana',people:['dana']}])
  const seen=await other.ask()
  assert.equal(seen.sealed,true)
  assert.equal(seen.rows[0].title,'Fell')
  assert.doesNotMatch(JSON.stringify(seen),/Cut palm|Bare edge|hospital|Severe|Injury details|11800|"dana"\]/)
  assert.deepEqual(notices(seen).map(n=>[n.level,n.page,n.id]),[['late','injuries',undefined]])
  assert.match(injuries(seen,today.slice(0,4)),/locked/)
  for(const p of [injury,{action:'told',id:'CS-0001'},{action:'severe',id:'CS-0001'},{action:'year'},{action:'allow',login:'eve',password},
    {action:'disallow',login:'dana'},{action:'password',current:password,password}]) {
    const reply=await other.act(p)
    assert.equal(reply.status,403,p.action)
  }
  assert.match((await other.act({action:'close',id:'CS-0001',note:'Done'})).error,/finish its part/)
  assert.equal((await other.act({...base,kind:'Hazard'})).status,200,'the rest stays open')
  assert.equal((await dana.ask()).rows[0].case.log_text,'Cut palm','saves by others keep the details')

  assert.equal((await other.act({action:'signin',login:'dana',password:'a wrong password'})).status,401)
  assert.equal((await dana.act({action:'allow',login:'lee',password})).status,200)
  assert.equal((await other.act({action:'signin',login:'lee',password})).access.user,'lee')
  assert.equal((await other.act({...injury,cause:'Glove off'})).events[0].by,'lee')
  assert.equal((await dana.act({action:'disallow',login:'dana'})).status,400)
  await dana.act({action:'disallow',login:'lee'})
  assert.equal((await other.ask()).sealed,true,'removal ends the session')
  assert.equal((await dana.act({action:'password',current:password,password:'another password'})).access.user,'dana')
  assert.equal((await dana.act({action:'signout'})).sealed,true)
  for(let n=0;n<8;n++) await other.act({action:'signin',login:'dana',password:'a wrong password'})
  assert.equal((await other.act({action:'signin',login:'dana',password:'another password'})).status,429)
  assert.doesNotMatch(JSON.stringify(store.read()),/a long password|another password/)
  store.access.reset()
  assert.equal((await other.ask()).access.on,false)
  assert.equal(store.read().events[0].label,'Injury log unlocked')
})

test('calendar months keep the day of the due date',async t=>{
  const row=(due,months,day)=>({due,months,day})
  assert.equal(nextDue(row('2026-01-31',1,31),'2026-01-20'),'2026-02-28')
  assert.equal(nextDue(row('2026-02-28',1,31),'2026-02-28'),'2026-03-31')
  assert.equal(nextDue(row('2026-01-15',1,15),'2026-04-15'),'2026-05-15','missed ones are skipped')
  assert.equal(nextDue(row('2024-02-29',12,29),'2024-03-02'),'2025-02-28')
  assert.equal(nextDue({due:'2026-01-01',repeat:30},'2026-01-20'),'2026-02-19')
  const s=openStore(':memory:')
  t.after(s.close)
  const run=p=>s.write({...p,version:s.read().version})
  for(const bad of [{months:2},{months:1,repeat:7},{months:1,kind:'Hazard'},{items:'Brakes',kind:'Obligation'},{items:'x'.repeat(121)}])
    await assert.rejects(run({...base,kind:'Inspection',...bad}),/./)
  await run({...base,kind:'Inspection',months:3,due:shift(today,5),items:' Brakes \n\nHorn\nHorn'})
  const first=s.read().rows[0]
  assert.deepEqual([first.repeat,first.months,first.items.map(i=>i.text)],[90,3,['Brakes','Horn']])
  const close={action:'close',id:'CS-0001',note:'Done'}
  await assert.rejects(run(close),/checklist/)
  await assert.rejects(run({action:'marks',id:'CS-0001',marks:[{result:'problem'},{}]}),/Say what is wrong/)
  await assert.rejects(run({action:'marks',id:'CS-0001',marks:[{result:'toString'},{}]}),/./)
  await run({action:'marks',id:'CS-0001',marks:[{result:'problem',note:'Soft'},{}]})
  await run({action:'items',id:'CS-0001',items:'Lights\nBrakes'})
  assert.deepEqual(s.read().rows[0].items.map(i=>i.result),['','problem'],'answers stay with their item')
  await run({action:'marks',id:'CS-0001',marks:[{result:'na'},{result:'problem',note:'Soft'}]})
  await run({action:'revise',id:'CS-0001',owner:'Pat',due:today,note:'Moved'})
  await run(close)
  const next=s.read().rows[1]
  assert.equal(next.due,nextDue(row(today,3,+today.slice(8)),today))
  assert.deepEqual([next.months,next.items],[3,[{text:'Lights',result:'',note:''},{text:'Brakes',result:'',note:''}]])
})

test('Training is read with a viewer account and only what the page needs is passed on',async t=>{
  let mode='ok', logins=0
  const url=await start(t,createServer(async(req,res)=>{
    let body=''
    for await(const chunk of req) body+=chunk
    const signed=req.headers.cookie==='s=1'
    if(req.method==='POST') {logins++;res.setHeader('set-cookie','s=1; HttpOnly')}
    if(mode==='down') return res.writeHead(500).end()
    res.end(JSON.stringify(signed||req.method==='POST'?{user:{login:'v'},demo:mode==='demo',courses:[{id:1,name:'Lockout'},{id:2,name:'Old',archived:1}],
      people:[{id:7,name:'Sam',role:'Welder'},{id:8,name:'Gone',archived:1}],
      assignments:[{person:7,course:1,passed:shift(today,-300),due:shift(today,10),evidence:'secret'},{person:7,course:2,passed:today}]}:{user:null}))
  }))
  const env={SAFETY_TRAINING_URL:url,SAFETY_TRAINING_LOGIN:'v',SAFETY_TRAINING_PASSWORD:'x'}
  assert.equal(training({}),null)
  assert.match((await training({...env,SAFETY_TRAINING_LOGIN:''})()).issue,/restart/)
  assert.match((await training({...env,SAFETY_TRAINING_URL:'http://192.168.1.2:4400'})()).issue,/private HTTPS/)
  const read=training(env,0), data=await read()
  assert.deepEqual(data,{url,courses:[{id:1,name:'Lockout'}],people:[{name:'Sam',courses:[{id:1,passed:shift(today,-300),until:shift(today,10)}]}]})
  await read()
  assert.equal(logins,1)
  const status=(until,passed=today)=>outsideStatus({courses:[{id:1,passed,until}]},1,today).state
  assert.deepEqual([status(null),status(today),status(shift(today,-1)),status(today,null)],['current','expiring','expired','missing'])
  const store=openStore(':memory:')
  t.after(store.close)
  assert.match(notices({...store.read(),outside:data})[0].text,/1 training record expires/)
  assert.deepEqual(notices({...store.read(),outside:{issue:'x'}}),[])
  const app=await start(t,serve(store,false,read))
  assert.equal((await (await fetch(app+'/api/training')).json()).people[0].name,'Sam')
  mode='demo'
  assert.match((await read()).issue,/sample/)
  mode='down'
  assert.match((await read()).issue,/answer/)
})
