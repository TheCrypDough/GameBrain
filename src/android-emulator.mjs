import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const androidAbis = ['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'];
export const androidEmulatorSerial = /^emulator-[0-9]{4,5}$/u;
export const androidLauncher = /^(?:\.)?[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/u;

export function androidEmulatorCommands({ adb, serial }) {
  return async (...args) => (await run(adb, ['-s', serial, ...args], {
    timeout: args[0] === 'install-multiple' ? 120_000 : args[0] === 'install' ? 60_000 : 12_000,
    maxBuffer: 1024 * 1024, windowsHide: true
  })).stdout.trim();
}

export async function inspectAndroidEmulator(adb) {
  const emulator = await adb('shell', 'getprop', 'ro.kernel.qemu');
  const booted = await adb('shell', 'getprop', 'sys.boot_completed');
  const api = Number(await adb('shell', 'getprop', 'ro.build.version.sdk'));
  const abi = await adb('shell', 'getprop', 'ro.product.cpu.abi');
  if (emulator !== '1' || booted !== '1' || !Number.isInteger(api) || api < 21 || !androidAbis.includes(abi)) {
    throw new Error('Start the configured Android test emulator and wait for it to finish booting.');
  }
  return { api, abi };
}
