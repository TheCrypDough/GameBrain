import {basename,isAbsolute,join,posix} from 'node:path';

const distribution=/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,80}$/u;
const account=/^[a-z_][a-z0-9_-]{0,31}$/u;

// Fixed Bash source. Host settings, the generated directory name, deadline
// and CLI flags are separate argv values. Closing the stdin pipe signals
// cancellation across the Windows and Linux process boundary.
const supervise=`set -u
umask 077
[ "$EUID" != 0 ] && [ "\${PWD##*/}" = "$1" ] || exit 69
export HOME="$PWD" TMPDIR="$PWD" XDG_CACHE_HOME="$PWD" XDG_RUNTIME_DIR="$PWD"
deadline="$2"
shift 2
exec 3<&0
/usr/bin/setsid -- "$@" </dev/null 3<&- &
renderer=$!
(
  IFS= read -r -t "$deadline" _ <&3 || :
  kill -KILL -- "-$renderer" 2>/dev/null || kill -KILL "$renderer" 2>/dev/null || :
) &
watch=$!
wait "$renderer"
result=$?
kill "$watch" 2>/dev/null || :
wait "$watch" 2>/dev/null || :
exit "$result"`;

export function previewHost(executable,distro,user,platform=process.platform){
  if(typeof executable!=='string'||!executable||/[\0\r\n]/u.test(executable))return;
  if(platform!=='win32')return isAbsolute(executable)&&!distro&&!user?{executable}:undefined;
  if(typeof distro!=='string'||!distribution.test(distro)||typeof user!=='string'||!account.test(user)||user==='root'||
    !posix.isAbsolute(executable)||posix.normalize(executable)!==executable||executable.includes('\\'))return;
  return {executable,wsl:{distro,user}};
}

export function wslJob({executable,wsl},cwd,args,limit){
  const name=basename(cwd);
  if(!/^bloodshot-[A-Za-z0-9]{6}$/u.test(name)||!/^[A-Za-z]:\\/u.test(cwd))throw new Error('Check the local preview directory.');
  const {SystemRoot,USERPROFILE,LOCALAPPDATA}=process.env;
  return {file:join(SystemRoot,'System32','wsl.exe'),env:{SystemRoot,USERPROFILE,LOCALAPPDATA},
    args:['--distribution',wsl.distro,'--user',wsl.user,'--cd',cwd,'--exec','/usr/bin/env','-i',
      'PATH=/usr/local/bin:/usr/bin:/bin','LANG=C.UTF-8','/bin/bash','--norc','--noprofile','-c',
      supervise,'studio-preview',name,String(Math.ceil(limit/1000)),executable,...args]};
}
