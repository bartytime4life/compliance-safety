import test from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {createServer} from 'node:http'
import {openStore} from '../store.mjs'
import {serve} from '../server.mjs'
import {match,training} from '../training.mjs'
import {localDay,shift} from '../public/domain.js'
import {notices,trainingStatus} from '../public/rules.js'
import {training as page} from '../public/pages.js'

const today=localDay(),ago=n=>shift(today,-n)
async function listen(t,server) {
  await new Promise(done=>server.listen(0,'127.0.0.1',done))
  t.after(()=>new Promise(done=>{server.close(done);server.closeAllConnections()}))
  return 'http://127.0.0.1:'+server.address().port
}
async function register(t) {
  const store=openStore(':memory:')
  t.after(()=>store.close())
  const run=p=>store.write({...p,version:store.read().version})
  for(const name of ['Dana Cole','Sam Rivera']) await run({action:'person',name,job:'Operator',department:'Dock'})
  await run({action:'course',name:'Lift truck evaluation',months:12,departments:''})
  return {store,run}
}
const [dana,sam]=[{id:'EMP-0001',department:'Dock'},{id:'EMP-0002',department:'Dock'}],course={id:'TRN-0001',months:12,departments:[]}
const settings=(url,more)=>({SAFETY_TRAINING_URL:url,SAFETY_TRAINING_LOGIN:'safety',SAFETY_TRAINING_PASSWORD:'x'.repeat(12),...more})

test('the latest training counts, and Training sets its own renewal date',()=>{
  const held=[{id:'CERT-0001',person:dana.id,course:course.id,date:ago(400)}]
  const pass=(date,until)=>[{person:dana.id,course:course.id,date,until}]
  assert.equal(trainingStatus(dana,course,held,today).state,'expired')
  const newer=trainingStatus(dana,course,held,today,pass(ago(10),shift(today,90)))
  assert.deepEqual([newer.state,newer.expires,newer.id,newer.training],['current',shift(today,90),undefined,true])
  assert.equal(trainingStatus(dana,course,[{...held[0],date:ago(5)}],today,pass(ago(10),ago(1))).state,'current')
  assert.equal(trainingStatus(dana,course,[],today,pass(ago(10),ago(1))).state,'expired')
  assert.equal(trainingStatus(dana,course,[],today,pass(ago(10),today)).state,'expiring')
  assert.equal(trainingStatus(dana,course,[],today,pass(ago(10),null)).state,'current')
  assert.equal(trainingStatus(sam,course,[],today,pass(ago(10),null)).state,'missing')
})

test('a shared name matches nobody',()=>{
  const library={people:[{id:'EMP-0001',name:'Dana  Cole'},{id:'EMP-0002',name:'Sam'},{id:'EMP-0003',name:'Pat'},{id:'EMP-0004',name:'pat'}],
    courses:[{id:'TRN-0001',name:'Lift'}]}
  const data={people:[[1,'dana cole'],[2,'sam'],[3,'sam'],[4,'pat']].map(([id,name])=>({id,name})),courses:[{id:9,name:'lift'}],
    passes:[1,2,3,4].map(person=>({person,course:9,date:today,until:null}))}
  assert.deepEqual(match(library,data).passes,[{person:'EMP-0001',course:'TRN-0001',date:today,until:null}])
  assert.equal(match(library,null),null)
})

test('settings are checked and a failure never stops the register',async t=>{
  assert.equal(training({}),null)
  assert.match((await training({SAFETY_TRAINING_URL:'http://127.0.0.1:4400'}).read()).issue,/^Set SAFETY/)
  for(const url of ['http://example.org','http://127.0.0.1:4400/']) assert.match((await training(settings(url)).read()).issue,/must be/)
  let answer
  const url=await listen(t,createServer((req,res)=>res.end(JSON.stringify(answer))))
  const {store}=await register(t)
  for(const [reply,issue] of [[{user:null},/refused/],[{user:{role:'manager'},demo:true},/sample/],[{user:{role:'viewer',temporary:true}},/temporary/],
    [{user:{role:'learner'}},/viewer account/],[{user:{role:'viewer'}},/as expected/]]) {
    answer=reply
    const own=await listen(t,serve(store,false,training(settings(url),0)))
    const state=await (await fetch(own+'/api')).json()
    assert.match(state.training.issue,issue)
    assert.equal(state.library.people.length,2)
    assert.match(page(state),/was not read/)
  }
})

const sibling=['../../Training/server.mjs','../../Continuing-Education-Training/server.mjs'].map(p=>new URL(p,import.meta.url)).find(existsSync)
test('a pass in the real Training app fills the gap here',{skip:!sibling&&'No Training checkout beside this one'},async t=>{
  const theirs=await import(sibling),{openStore:openTraining}=await import(new URL('store.mjs',sibling))
  const db=openTraining(),url=await listen(t,theirs.serve(db,false))
  t.after(()=>db.close())
  const password=randomUUID()
  let cookie=''
  async function manager(body) {
    const res=await fetch(url+'/api',{method:'POST',headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(body)})
    cookie=res.headers.get('set-cookie')?.split(';')[0]??cookie
    assert.equal(res.status,200)
  }
  await manager({action:'setup',login:'boss',password})
  await manager({action:'invite',login:'safety',password,role:'viewer'})
  const add=(action,data)=>db.write({action,version:db.read().version,...data},'boss')
  add('person',{name:'dana cole',role:'Driver',goal:0})
  add('person',{name:'Somebody Else',role:'Driver',goal:0})
  add('course',{name:'Lift Truck Evaluation',days:365,hours:3})
  add('assign',{person:1,course:1,due:today})
  const {store}=await register(t)
  const own=await listen(t,serve(store,false,training(settings(url,{SAFETY_TRAINING_PASSWORD:password}),0)))
  const read=async()=>(await fetch(own+'/api')).json()
  assert.match(notices(await read()).find(n=>n.page==='training').text,/^2 /)
  add('record',{assignment:1,day:ago(3),outcome:'Passed',hours:3,instructor:'Confidential',evidence:'E-1'})
  const state=await read()
  assert.deepEqual(state.training,{people:[dana.id],courses:[course.id],passes:[{person:dana.id,course:course.id,date:ago(3),until:shift(ago(3),365)}]})
  assert.match(notices(state).find(n=>n.page==='training').text,/^1 /)
  assert.match(page(state),/From Training/)
  assert.match(page(state),/Not matched to one learner there: Sam Rivera/)
  assert.doesNotMatch(JSON.stringify(state),/Confidential|Somebody|E-1/)
  add('end',{assignment:1,reason:'Moved'})
  assert.deepEqual((await read()).training.passes,[])
  assert.equal(store.read().library.certificates.length,0,'nothing is copied')
})
