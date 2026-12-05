import { isAbsolute, join } from 'node:path';
import { StudioError } from './studio-fields.mjs';

export function unrealInvocation(platform, executable, args, env) {
  if (platform === 'linux') return { file: executable, args };
  const systemRoot = env.SystemRoot ?? env.WINDIR;
  if (!systemRoot || !isAbsolute(systemRoot)) throw new StudioError('Windows could not locate its command interpreter.', 409);
  if ([executable, ...args].some(value => /[%!^&|<>"\x00-\x1f]/u.test(value))) {
    throw new StudioError('Use Unreal installation, Studio state, and project names without Windows command characters.', 409);
  }
  // The outer quote pair is removed by cmd. The inner quotes preserve each argument.
  const command = '"' + [executable, ...args].map(value => '"' + value + '"').join(' ') + '"';
  return { file: join(systemRoot, 'System32', 'cmd.exe'), args: ['/d', '/v:off', '/s', '/c', command],
    windowsVerbatimArguments: true };
}
