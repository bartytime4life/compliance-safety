// Who may open the injury log. Until someone is added, it is open to everyone at this computer.
import {randomBytes,scrypt,timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'
import {check,Invalid} from './library.mjs'
// Adapted from the accounts in the suite's Training and Payroll apps.

const derive=promisify(scrypt), secret=()=>randomBytes(32).toString('hex')
const options={N:32768,r:8,p:1,maxmem:64*1024**2}
const life=2*3600000 // Without any request. The page itself locks sooner.

function normalize(login) {
  check(typeof login==='string' && /^[a-zA-Z0-9_.-]{2,48}$/.test(login),
    'Use 2 to 48 letters, digits, dots, underscores or hyphens for the user name.')
  return login.toLowerCase()
}
function digest(password,salt) {
  check(typeof password==='string' && password.length>=12 && password.length<=256,'Use a password with 12 to 256 characters.')
  return derive(password,salt,64,options)
}

// save(work,label,note) runs the change and its activity entry in one transaction.
export function openAccess(db,save) {
  db.exec('CREATE TABLE IF NOT EXISTS access (login TEXT PRIMARY KEY, salt TEXT NOT NULL, password BLOB NOT NULL)')
  const sessions=new Map(), attempts=new Map()
  const list=()=>db.prepare('SELECT login FROM access ORDER BY login').all().map(r=>r.login)
  const find=login=>db.prepare('SELECT * FROM access WHERE login=?').get(login)
  const revoke=login=>{for(const [key,s] of sessions) if(s.login===login) sessions.delete(key)}
  function current(key) {
    const session=sessions.get(key)
    if(!session) return null
    if(session.until<Date.now() || !find(session.login)) {
      sessions.delete(key)
      return null
    }
    session.until=Date.now()+life
    return session.login
  }
  function start(login) {
    const key=secret()
    sessions.set(key,{login,until:Date.now()+life})
    return key
  }
  async function verify(name,password) {
    const login=normalize(name), now=Date.now()
    for(const [key,entry] of attempts) if(entry.until<now) attempts.delete(key)
    for(const key of [login,'*']) {
      const entry=attempts.get(key)??{count:0,until:now+60000}
      if(entry.count>=(key==='*'?50:8)) throw new Invalid('Wait a minute before signing in again.',429)
      entry.count++
      attempts.set(key,entry)
    }
    const row=find(login), result=await digest(password,row?.salt??secret())
    if(!row || !timingSafeEqual(row.password,result) || find(login)?.salt!==row.salt)
      throw new Invalid('Check the user name and password.',401)
    attempts.delete(login)
    return login
  }
  // Returns the session key to set, '' to clear it, or undefined to leave it.
  const actions={
    signin:async p=>start(await verify(p.login,p.password)),
    async signout(p,key) {
      sessions.delete(key)
      return ''
    },
    async allow(p,key) {
      const login=normalize(p.login), salt=secret(), password=await digest(p.password,salt)
      const first=!list().length, user=current(key)
      if(!first && !user) throw new Invalid('Sign in to the injury log first.',403)
      check(!find(login),'That user name is taken.')
      save(()=>db.prepare('INSERT INTO access VALUES(?,?,?)').run(login,salt,password),
        first?'Injury log locked':'Injury log access given',login,user)
      return first?start(login):undefined
    },
    async disallow(p,key) {
      const login=normalize(p.login), user=current(key)
      if(!user) throw new Invalid('Sign in to the injury log first.',403)
      check(login!==user,'Ask someone else on the list to remove you.')
      check(find(login),'That user name is not on the list.')
      save(()=>db.prepare('DELETE FROM access WHERE login=?').run(login),'Injury log access removed',login,user)
      revoke(login)
    },
    async password(p,key) {
      const user=current(key)
      if(!user) throw new Invalid('Sign in to the injury log first.',403)
      const before=find(user).salt
      await verify(user,p.current)
      const salt=secret(), password=await digest(p.password,salt)
      check(find(user)?.salt===before,'The password was changed elsewhere. Sign in again.')
      save(()=>db.prepare('UPDATE access SET salt=?,password=? WHERE login=?').run(salt,password,user),'Injury log password changed',user,user)
      revoke(user)
      return start(user)
    }
  }
  return {list,current,handles:action=>Object.hasOwn(actions,action),run:(p,key)=>actions[p.action](p,key),
    reset() {
      if(list().length) save(()=>db.exec('DELETE FROM access'),'Injury log unlocked','The list was cleared from the command line.')
      sessions.clear()
    }}
}
