# Household

Open **index.html** offline or import **godot/project.godot** into Godot 4 and run Home. Start with both residents on Auto and choose **Next hour**. Try asking both to use the workshop at once. Miss the appointment and see how each resident reacts, then ask both to Meet. Finish the order, keep both people fed and rested, meet at least once and finish with trust at three or higher.

## Continue a day in either player

**Save** in Godot and **Save progress** in the browser write the same kind of play save. Use **Load** or **Load progress** with the matching rules. Every save includes the two character names and a replay of your decisions through the selected hour. Save to your own folder, outside the source project. Redo choices stay in the open game only. A different household, even with the same names, can have different rules.

To edit the original design, import **level.json** in Level Studio using **Import rules**. A play save is a separate file.

## Edit this desktop project

- **Home.tscn** holds the set, actors and cameras. Both GLB actors have their own rigs and motion clips. **Home.gd** directs their paths, lights and gestures.
- **Rules.gd** resolves each hour and controls rewind. **course.json** contains the names, rule settings, room positions and choices. Keep JSON in your export preset.
- **Hud.gd** provides the direction panel, replay controls and local save dialogs. The browser has its own daybook and presentation.

This is a single-day game. The characters follow the exported rules locally. The project requires no account, live model or add-on. A platform release still needs separate testing and packaging.
