import {spawn} from 'node:child_process';
import {win32} from 'node:path';

export function studioOptions(args){
  const options=args.filter(flag=>flag!=='--open');
  if(args.length-options.length>1||options.length&&options[0]!=='--subscriptions')
    throw new Error('Use npm start -- --open or npm run start:subscriptions -- --open.');
  const open=args.length!==options.length;
  return options.length?{open,subscriptionArgs:options.slice(1)}:{open};
}

// Launch the fixed sign-in route only after listen(). Do not pass any Studio
// options, subscription client flags, tokens or project data to the desktop.
const desktop=/^(?:HOME|PATH|LANG|LC_ALL|USER|USERPROFILE|USERNAME|SYSTEMROOT|WINDIR|SYSTEMDRIVE|TEMP|TMP|TMPDIR|APPDATA|LOCALAPPDATA|PROGRAMFILES|PROGRAMDATA|DISPLAY|WAYLAND_DISPLAY|XAUTHORITY|DBUS_SESSION_BUS_ADDRESS|DESKTOP_SESSION|XDG_(?:CURRENT_DESKTOP|RUNTIME_DIR|CONFIG_HOME|DATA_HOME|DATA_DIRS|SESSION_TYPE))$/iu;

function launchBrowser(command,args,options){
  // Some Linux openers stay alive with the user's first browser window.
  // Let that window outlive Studio without keeping the Node process alive.
  return new Promise((resolve,reject)=>{
    const child=spawn(command,args,options);
    child.on('error',reject);
    child.on('exit',code=>code===0?resolve():reject(new Error('Could not open browser.')));
    child.unref();
  });
}

export async function openLocalStudio(port,{platform=process.platform,env=process.env,
  launch=launchBrowser,warn=console.warn}={}){
  if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Check the Studio port.');
  const url='http://127.0.0.1:'+port+'/studio';
  const options={windowsHide:true,shell:false,stdio:'ignore',detached:platform==='linux',
    env:Object.fromEntries(Object.entries(env).filter(([key])=>desktop.test(key)))};
  try{
    if(platform==='win32'){
      const root=env.SystemRoot??env.SYSTEMROOT;
      if(!root||!win32.isAbsolute(root))throw new Error('Missing Windows directory.');
      const system=win32.join(root,'System32');
      await launch(win32.join(system,'rundll32.exe'),[win32.join(system,'url.dll')+',FileProtocolHandler',url],options);
    }else if(platform==='darwin')await launch('/usr/bin/open',[url],options);
    else if(platform==='linux')await launch('xdg-open',[url],options);
    else throw new Error('No desktop opener available.');
    return true;
  }catch{
    warn('Studio is running. If the browser did not open, visit '+url);
    return false;
  }
}
