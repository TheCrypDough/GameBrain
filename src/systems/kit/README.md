# Play your game

This kit contains one saved Systems lab ruleset. Each play starts at turn zero. The kit has no model, account, analytics, project discussion, saved route or crew history. Check any names and text in your game before sharing it.

## Browser

Open **index.html** after unzipping. You can also share that single file. Use the buttons, keyboard focus or the number keys for the first nine actions. The whole game runs offline. Undo backs up one move. Restart clears this playthrough.

## Godot 4

Import **godot/project.godot** with the Project Manager. Run the main scene. **Workbench.gd** draws the controls. **Session.gd** owns the rules and inventory.

Copy **godot/rules.json** to another project or import it in Systems lab to edit the design. The browser copy is self-contained. Export a new kit after editing to update all copies.

## Unity and other C# projects

In a Unity project with the built-in IMGUI module, copy **csharp/RuleSession.cs**, **unity/PlayRules.cs** and **godot/rules.json** into Assets. Attach PlayRules to an empty object. Drag the imported rules file into Rules in the Inspector and enter Play mode. This is a preview component for a scene. Use the same C# Session with your own UI in production.

Outside Unity, deserialize **godot/rules.json** into GameBrain.Rules.Definition with a JSON reader that includes public fields. Create a separate GameBrain.Rules.Session for each player. Pass the zero-based action and the expected turn to Take. It returns false on an invalid action or stale turn. Keep the definition read-only during play.

## Bring the rules to another engine

Use only trusted GameBrain exports. The example runtimes assume a valid edition 1 ruleset. The order of stock entries defines each position in the pay, gain and goal arrays. Each item has a cap and an initial count. XP starts at zero.

1. Stop at the goal or after 500 actions. Check the requested turn, XP gate and every payment against the current inventory.
2. Reject increases above capacity and actions that change nothing. Leave all values untouched on rejection.
3. Apply all payments and gains together. Add XP up to 9,999. The XP gate never spends XP.
4. Advance one turn. The player wins when all goals, including XP, are met or exceeded.
