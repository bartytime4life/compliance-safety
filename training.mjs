// Reads passes from Continuing Education & Training with its own viewer account.
// It never writes there, keeps nothing on disk, and never stops the register from loading.
const same=text=>text.trim().replace(/\s+/g,' ').toLowerCase()
const setup='Set SAFETY_TRAINING_URL, SAFETY_TRAINING_LOGIN and SAFETY_TRAINING_PASSWORD, then restart.'

// Hours, evidence, instructors, roles and reasons stay in Training.
function roster(d) {
  const open=list=>list.filter(i=>!i.archived)
  return {people:open(d.people).map(p=>({id:p.id,name:same(p.name)})),courses:open(d.courses).map(c=>({id:c.id,name:same(c.name)})),
    passes:d.assignments.filter(a=>a.passed&&!a.ended).map(a=>({person:a.person,course:a.course,date:a.passed,until:a.due}))}
}

export function training(env,life=30000) {
  const {SAFETY_TRAINING_URL:url,SAFETY_TRAINING_LOGIN:login,SAFETY_TRAINING_PASSWORD:password}=env
  if(!url && !login && !password) return null
  let cookie='',latest,expires=0,running
  async function call(body) {
    const res=await fetch(url+'/api',{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{origin:url,'content-type':'application/json',cookie},body:JSON.stringify(body)})
    if([400,401,429].includes(res.status)) return {user:null}
    if(!res.ok) throw Error()
    if(body) cookie=res.headers.get('set-cookie')?.split(';')[0]||''
    return res.json()
  }
  async function load() {
    if(!url || !login || !password || !URL.canParse(url)) return {issue:setup}
    const u=new URL(url)
    if(u.origin!==url || !(u.protocol==='https:' || (u.protocol==='http:' && u.hostname==='127.0.0.1')))
      return {issue:'SAFETY_TRAINING_URL must be http://127.0.0.1:4400 or a private HTTPS address, with no slash at the end.'}
    try {
      let d=cookie?await call():{}
      if(!d.user) d=await call({action:'login',login,password})
      if(!d.user) return {issue:'Training refused the sign-in.'}
      if(d.demo) return {issue:'That address is the Training sample.'}
      if(d.user.temporary) return {issue:'That Training account has a temporary password. Sign in to Training with it once and choose a new one.'}
      if(d.user.role==='learner') return {issue:'That Training account belongs to one learner. Use a viewer account.'}
      return roster(d)
    } catch { return {issue:'Training didn’t answer as expected. Check that it is running.'} }
  }
  return {async read() {
    if(latest && Date.now()<expires) return latest
    running??=load().then(r=>{latest=r;expires=Date.now()+life;return r}).finally(()=>{running=null})
    return running
  }}
}

// Turns Training's passes into this register's people and courses. Names must match, and
// a name that two people share matches nobody, because a wrong match could hide a gap.
export function match(library,data) {
  if(!data) return null
  if(data.issue) return {issue:data.issue,passes:[],courses:[],people:[]}
  const pair=list=>new Map(list.filter(i=>!i.archived).flatMap((item,_,all)=>{
    const theirs=data[list===library.people?'people':'courses'].filter(t=>t.name===same(item.name))
    return theirs.length===1 && all.filter(o=>same(o.name)===same(item.name)).length===1?[[theirs[0].id,item.id]]:[]
  }))
  const people=pair(library.people),courses=pair(library.courses)
  return {people:[...people.values()],courses:[...courses.values()],
    passes:data.passes.filter(p=>people.has(p.person)&&courses.has(p.course))
      .map(p=>({person:people.get(p.person),course:courses.get(p.course),date:p.date,until:p.until}))}
}
