$ErrorActionPreference='Stop'
Add-Type -Path ./FilmSession.cs
Get-ChildItem -LiteralPath . -Filter '*.cs' | ForEach-Object {
  $tree=[Microsoft.CodeAnalysis.CSharp.CSharpSyntaxTree]::ParseText([IO.File]::ReadAllText($_.FullName))
  foreach($item in $tree.GetDiagnostics()){if($item.Severity -eq 'Error'){throw "$($_.Name) $item"}}
}
[GameBrain.Film.FilmCatalog]$data=Get-Content -LiteralPath ./events.json -Raw | ConvertFrom-Json
$scene=$data.choice
if(!$data.HasChoice -or !$scene.Printed -or $scene.fps -ne 24){throw 'catalog'}
$frame=11
$seconds=$frame/$scene.fps
$patch=$scene.ink[$frame]
$bytes=[Convert]::FromBase64String($patch.bits)
$yes=$false
$no=$false
for($bit=0;$bit -lt $patch.w*$patch.h;$bit++){
  $live=($bytes[$bit -shr 3] -band (1 -shl ($bit -band 7))) -ne 0
  if(($live -and $yes) -or (!$live -and $no)){continue}
  $u=($patch.x+($bit%$patch.w)+0.5)/$scene.width
  $v=($patch.y+[Math]::Floor($bit/$patch.w)+0.5)/$scene.height
  if($scene.OnInk($seconds,$u,$v) -ne $live){throw 'hit'}
  if($live){$yes=$true}else{$no=$true}
  if($yes -and $no){break}
}
if(!$yes -or !$no -or $scene.OnInk($seconds,-1,0.5) -or $scene.OnInk($seconds,0.5,1)){throw 'bounds'}
if($scene.VisibleAt(-0.01) -or $scene.VisibleAt($scene.ink.Length/$scene.fps)){throw 'time'}
$scene.ink[0]=[GameBrain.Film.InkFrame]@{x=-1;y=-1;w=0;h=0;bits=''}
$session=[GameBrain.Film.FilmSession]::new($data)
$results=[Collections.Generic.List[GameBrain.Film.FilmChoiceResult]]::new()
$callback=[Action[GameBrain.Film.FilmChoiceResult]]{param($r) $results.Add($r)}
if($session.TryBeginChoice($callback,0) -ne 'Accepted' -or !$session.Opening){throw 'start'}
if($session.Choose($true,0,1) -or !$session.Opening){throw 'hidden'}
if(!$session.Choose($true,$seconds,2) -or $session.Current.name -cne 'Found' -or $session.Line -cne $scene.copy.found){throw 'hit'}
if($session.Choose($false,0,3) -or $results.Count){throw 'duplicate'}
$session.Finish('Skipped')
$session.Finish('Ended')
if($results.Count -ne 1 -or !$results[0].Committed -or $results[0].Choice -cne 'found'){throw 'skip'}
if($session.TryBeginChoice($callback,4) -ne 'Accepted' -or !$session.Choose($false,0,5)){throw 'pass'}
$session.Finish('Ended')
if(!$results[1].Committed -or $results[1].Choice -cne 'missed' -or $results[1].EventName -cne 'Passed'){throw 'result'}
if($session.TryBeginChoice($callback,6) -ne 'Accepted'){throw 'exit'}
$session.Finish('Cancelled')
if($results[2].Committed -or $session.Interactive -or $null -ne $session.Current){throw 'cancel'}
$patch.bits='not an image'
if($data.HasChoice -or $scene.VisibleAt($seconds)){throw 'invalid'}
'printed-unity-ok'
