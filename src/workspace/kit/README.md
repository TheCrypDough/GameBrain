# Conversation kit · edition 1

The files contain the saved character name and spoken lines, the player choice if present, and scripted transitions. Check the actual words before sharing. No model, account, voice recording or project database is required.

## Play or edit

1. Extract the folder and open index.html for a private browser rehearsal. Try asking for a secret, interrupting and leaving. A choice, if present, can change a later answer. Each tab has independent memory. Start over to clear the take. Review take lets you time the spoken lines and save SRT captions. Only spoken lines take time.
2. With Godot 4.5 or newer, import godot/project.godot and run the main scene. The game reads godot/dialogue.json. Connect your own character UI to show_beat and choose in Conversation.gd. The web page embeds its own copy of the starting graph. Editing one copy leaves the other unchanged.
3. For Unity, copy csharp/DialogueSession.cs and godot/dialogue.json into a project. Assign the JSON as a TextAsset named textAsset. Use the GameBrain.Dialogue namespace.

    var graph = UnityEngine.JsonUtility.FromJson<Graph>(textAsset.text);
    var player = new Session(graph);
    // Show graph.name, player.Current.line and the options available here.
    foreach (var option in player.Current.options)
        UnityEngine.Debug.Log(option.label);
    // Call player.Choose(option.id) from the corresponding input.
    // Call player.Reset() to forget the choice and begin again.

Only the engine-independent C# classes are supplied. Bring your own Unity scene and controls.

## Use another engine

Load godot/dialogue.json. This UTF-8 file contains format, edition, name, start and nodes. Begin at the node with id equal to start. Draw its beat, memory indicator and line. Empty lines are silent beats. Show options as actions, using label only for display. A selected option changes the node to its to value. Reject action IDs that are absent on the current node. Never execute text as code or markup. Persist the current node only for the intended session. The flag memory records whether the choice has been made. Offline play uses the fallback line. No private profile, directing notes, review history or learned player data is needed.
