// The first specialist owns an exact engine or distribution target.
export function engine(leadRole){
  return {
    'documentation-researcher':['Find the primary documentation for this version and runtime.',
      [leadRole,'version','runtime']],
    'editor-automation-specialist':['Limit the proposed editor operation to supported behavior.',
      [leadRole,'build'],['documentation-researcher','evidence','confirm']],
    'test-engineer':['Rehearse the change and restoration on the exact tool version.',
      [leadRole,'version'],['editor-automation-specialist','operation','restore']]
  };
}

export function platform(leadRole){
  return {
    'platform-integration-specialist':['Identify the destination-specific behavior that needs an adapter.',
      [leadRole,'device','gate']],
    'packaging-specialist':['List the files and fallback needed on the target device.',
      [leadRole,'package'],['platform-integration-specialist','adapter','fallback']],
    'performance-qa-specialist':['Compare startup and performance after a clean install and an update.',
      [leadRole,'device'],['packaging-specialist','install','upgrade']],
    'publishing-coordinator':['Ask for evidence tied to one package before proposing release.',
      [leadRole,'gate'],['packaging-specialist','manifest'],['performance-qa-specialist','signals']]
  };
}
