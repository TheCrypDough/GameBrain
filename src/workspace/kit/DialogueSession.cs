using System;

namespace GameBrain.Dialogue {
    [Serializable]
    public sealed class Option {
        public string id;
        public string label;
        public string to;
    }

    [Serializable]
    public sealed class Beat {
        public string id;
        public string beat;
        public string line;
        public bool memory;
        public Option[] options;
    }

    [Serializable]
    public sealed class Graph {
        public string format;
        public int edition;
        public string name;
        public string start;
        public Beat[] nodes;
    }

    // Create one Session per player. The same Graph can be shared.
    public sealed class Session {
        private readonly Graph graph;
        public Beat Current { get; private set; }
        public Session(Graph graph) {
            if (graph == null || graph.format != "gamebrain-dialogue" || graph.edition != 1 || graph.nodes == null)
                throw new ArgumentException("Expected a GameBrain dialogue graph.");
            this.graph = graph;
            Reset();
        }
        private Beat Find(string id) {
            foreach (Beat node in graph.nodes)
                if (node.id == id) return node;
            throw new ArgumentException("Missing dialogue target.");
        }
        public void Reset() {
            Current = Find(graph.start);
        }
        public bool Choose(string action) {
            foreach (Option option in Current.options) {
                if (option.id == action) {
                    Current = Find(option.to);
                    return true;
                }
            }
            return false;
        }
    }
}
