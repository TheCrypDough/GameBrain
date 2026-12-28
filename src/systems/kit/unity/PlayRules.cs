using UnityEngine;
using GameBrain.Rules;
using System.Collections.Generic;

// Attach to an empty scene object and assign rules.json to Rules.
public sealed class PlayRules : MonoBehaviour {
    public TextAsset Rules;
    Definition model;
    Session game;
    Vector2 position;

    void Awake() {
        if (Rules == null) return;
        model = JsonUtility.FromJson<Definition>(Rules.text);
        game = new Session(model);
    }

    string Amounts(int[] amounts, int xp) {
        List<string> parts = new List<string>();
        for (int i = 0; i < amounts.Length; i++) {
            if (amounts[i] > 0) parts.Add(amounts[i] + " " + model.stock[i].name);
        }
        if (xp > 0) parts.Add(xp + " XP");
        return string.Join(" + ", parts.ToArray());
    }

    void OnGUI() {
        GUILayout.BeginArea(new Rect(12, 12, Screen.width - 24, Screen.height - 24));
        if (game == null) {
            GUILayout.Label("Assign rules.json to Rules and play the scene again.");
            GUILayout.EndArea();
            return;
        }
        var text = new GUIStyle(GUI.skin.label) { richText = false, wordWrap = true, fontSize = 20 };
        var button = new GUIStyle(GUI.skin.button) { richText = false, wordWrap = true, fontSize = 19 };
        bool enabledBefore = GUI.enabled;
        position = GUILayout.BeginScrollView(position);
        GUILayout.Label(model.title + "    Turn " + game.Turn + "    " + game.XP + " XP", text);
        GUILayout.Label((game.Won ? "Goal reached    " : "Goal    ") + Amounts(model.goal.items, model.goal.xp), text);
        for (int i = 0; i < model.stock.Length; i++)
            GUILayout.Label(model.stock[i].name + "    " + game.Count(i) + " / " + model.stock[i].cap, text);
        for (int i = 0; i < model.moves.Length; i++) {
            Move move = model.moves[i];
            string reason = game.Blocked(i);
            string pay = Amounts(move.pay, 0);
            string reward = Amounts(move.gain, move.xp);
            string terms = (pay == "" ? "Free" : pay) + " → " + (reward == "" ? "Spend" : reward);
            GUI.enabled = enabledBefore && reason == "";
            if (GUILayout.Button(move.name + "\n" + terms + (reason == "" ? "" : "\n" + reason), button, GUILayout.MinHeight(54)))
                game.Take(i, game.Turn);
        }
        GUI.enabled = enabledBefore && game.Turn > 0;
        if (GUILayout.Button("Undo", button, GUILayout.MinHeight(46))) game.Undo();
        GUI.enabled = enabledBefore;
        if (GUILayout.Button("Restart", button, GUILayout.MinHeight(46))) game.Reset();
        GUILayout.EndScrollView();
        GUILayout.EndArea();
    }
}
