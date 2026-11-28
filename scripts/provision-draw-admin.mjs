// One-time operator command. Never include secrets in arguments or console output.
import {spawnSync} from 'node:child_process'

function setting(name){
 const value=process.env[name]
 if(!value)throw Error('Missing operator setting '+name)
 return value
}
function sql(statement){
 const result=spawnSync('psql',['-X','-qAt','-v','ON_ERROR_STOP=1'],{input:statement,encoding:'utf8',windowsHide:true})
 if(result.status!==0)throw Error('Sports database preflight or assignment failed. Check psql access and applied migrations.')
 return result.stdout.trim()
}
async function provision(){
 const ref=setting('SPORTS_PROJECT_REF')
 const url=new URL(setting('SUPABASE_URL'))
 const direct=process.env.PGHOST==='db.'+ref+'.supabase.co'
 const pooled=process.env.PGHOST?.endsWith('.pooler.supabase.com')&&process.env.PGUSER==='postgres.'+ref
 if(url.origin!=='https://'+ref+'.supabase.co'||(!direct&&!pooled))throw Error('Auth and PostgreSQL must both identify the intended sports project.')
 if(process.env.PGSSLMODE!=='verify-full')throw Error('Configure the sports database CA and PGSSLMODE=verify-full.')
 const email=setting('DRAW_AUTH_EMAIL')
 const username=setting('DRAW_LOGIN_USERNAME')
 const key=setting('SUPABASE_SERVICE_ROLE_KEY')
 if(sql("select to_regclass('sports_draw.operators') is not null;")!=='t')throw Error('Apply the draw migration to the sports project first.')
 const recoveryId=process.env.DRAW_RECOVERY_USER_ID
 if(recoveryId&&!/^[0-9a-f-]{36}$/i.test(recoveryId))throw Error('Invalid recovery ID.')
 const response=await fetch(url.origin+'/auth/v1/admin/users'+(recoveryId?'/'+recoveryId:''),{
   method:recoveryId?'GET':'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:recoveryId?undefined:JSON.stringify({email,password:setting('DRAW_BOOTSTRAP_PASSWORD'),email_confirm:true,app_metadata:{draw_bootstrap:ref,draw_username:username}})
 })
 if(!response.ok)throw Error('Supabase Auth declined provisioning (HTTP '+response.status+'). Existing passwords are never reset.')
 const user=await response.json()
 if(user.email!==email||user.app_metadata?.draw_bootstrap!==ref||user.app_metadata?.draw_username!==username||!/^[0-9a-f-]{36}$/i.test(user.id))throw Error('The Auth identity does not match this draw provisioning request.')
 console.log('Verified Auth user ID:',user.id)
 sql("begin;do $$ begin if exists(select from public.staff where id='"+user.id+"') then raise exception 'Staff assignment conflict'; end if; end $$; insert into sports_draw.operators(user_id) values('"+user.id+"') on conflict(user_id) do nothing; commit;")
 console.log('Draw-only assignment ready. The operator must change the initial password.')
}
provision().catch(error=>{console.error(error.message);process.exitCode=1})
