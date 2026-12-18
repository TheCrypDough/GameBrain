# Resume inside a scene

The player pauses halfway through a cinematic, then presses resume while holding forward. The same confirm control can also skip the cinematic.

1. Trace play to cinematic to pause. Only pause owns input until it consumes the resume event. Restore cinematic as owner, suppress movement and wait for a fresh skip press.
2. Repeat with the pause at the last cinematic frame. Settle completion once before restoring control. Verify one transition into play, no extra skip and no movement recorded during the pause.
