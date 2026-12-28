using System;
using System.Collections.Generic;

namespace GameBrain.Rules {
    [Serializable] public sealed class Stock {
        public string name;
        public int cap, initial;
    }

    [Serializable] public sealed class Move {
        public string name;
        public int[] pay, gain;
        public int gate, xp;
    }

    [Serializable] public sealed class Goal {
        public int[] items;
        public int xp;
    }

    [Serializable] public sealed class Definition {
        public string format, title;
        public int edition;
        public Stock[] stock;
        public Move[] moves;
        public Goal goal;
    }

    // Load a trusted edition 1 export. Each player owns a separate Session.
    public sealed class Session {
        public const int TurnLimit = 500, XPLimit = 9999;
        private readonly Definition rules;
        private int[] items;
        private readonly Stack<int[]> history = new Stack<int[]>();
        private readonly Stack<int> rewards = new Stack<int>();
        public int Turn { get { return history.Count; } }
        public int XP { get; private set; }
        public int Count(int index) { return items[index]; }
        public bool Won {
            get {
                if (XP < rules.goal.xp) return false;
                for (int i = 0; i < items.Length; i++)
                    if (items[i] < rules.goal.items[i]) return false;
                return true;
            }
        }

        public Session(Definition data) {
            if (data == null || data.format != "gamebrain-systems" || data.edition != 1)
                throw new ArgumentException("Use a GameBrain Systems lab export in edition 1.");
            rules = data;
            Reset();
        }

        public void Reset() {
            history.Clear();
            rewards.Clear();
            XP = 0;
            items = Array.ConvertAll(rules.stock, s => s.initial);
        }

        public string Blocked(int index) {
            if (Won) return "Goal reached";
            if (Turn >= TurnLimit) return "Turn limit";
            if (index < 0 || index >= rules.moves.Length) return "Choose an action";
            Move m = rules.moves[index];
            if (XP < m.gate) return "Need " + (m.gate - XP) + " more XP";
            bool change = m.xp > 0 && XP < XPLimit;
            for (int i = 0; i < items.Length; i++) {
                Stock resource = rules.stock[i];
                int rest = items[i] - m.pay[i];
                if (rest < 0) return "Need " + (-rest) + " more " + resource.name;
                int result = rest + m.gain[i];
                if (result > resource.cap) return "Make room for " + (result - resource.cap) + " " + resource.name;
                change |= items[i] != result;
            }
            return change ? "" : "Nothing would change";
        }

        public bool Take(int index, int expectedTurn) {
            if (Turn != expectedTurn || Blocked(index) != "") return false;
            Move m = rules.moves[index];
            history.Push((int[])items.Clone());
            rewards.Push(XP);
            for (int i = 0; i < items.Length; i++) items[i] += m.gain[i] - m.pay[i];
            XP = Math.Min(XPLimit, XP + m.xp);
            return true;
        }

        public bool Undo() {
            if (Turn == 0) return false;
            items = history.Pop();
            XP = rewards.Pop();
            return true;
        }
    }
}
