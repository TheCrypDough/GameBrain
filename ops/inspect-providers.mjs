import { launchClients, messages } from '../src/subscriptions/host.mjs';
import { subscriptionRegistry } from '../src/subscriptions/registry.mjs';

const clients = launchClients(process.argv.slice(2));
const registry = subscriptionRegistry(clients);
await registry.refresh();
for (const {kind,name,version,code,models,login,url} of registry.status()) {
  if (code==='off') continue;
  if (code==='ready') {
    console.log(name+' '+version+' · '+models.length+(models.length===1?' model':' models'));
    for (const {model} of models) console.log('  '+model);
  } else {
    console.log(name+(version?' '+version:'')+' · '+messages[code]+'\n  '+(clients.find(c=>c.kind===kind)?.wsl?'In WSL · ':'')+login+' · '+url);
    process.exitCode=1;
  }
}
console.log('This check requested no generated content. Choose a model inside the project to use it.');
