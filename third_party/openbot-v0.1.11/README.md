# OpenBot source attribution

GameBrain adapts two files from [OpenBot v0.1.11 at commit `e9cae2ac7c83936a6e7d22c820e9d7ec0726d880`](https://github.com/nightly-labs/openbot/tree/e9cae2ac7c83936a6e7d22c820e9d7ec0726d880). The original project is copyright 2026 Norbert Bodziony. Its [Apache-2.0 license](LICENSE) and [original notice](NOTICE) are reproduced here.

- [`src/backend/jsonl.ts`](https://github.com/nightly-labs/openbot/blob/e9cae2ac7c83936a6e7d22c820e9d7ec0726d880/src/backend/jsonl.ts) became [`json-lines.mjs`](../../src/openbot-source/json-lines.mjs). The JavaScript port limits line length and checks incoming message envelopes.
- [`src/backend/app-server-client.ts`](https://github.com/nightly-labs/openbot/blob/e9cae2ac7c83936a6e7d22c820e9d7ec0726d880/src/backend/app-server-client.ts) became [`codex-stdio.mjs`](../../src/openbot-source/codex-stdio.mjs). The port launches one local subprocess without a shell, bounds shutdown, and omits raw diagnostics. GameBrain reads turn notifications through this transport and rejects incoming requests to take actions during readiness checks, source reviews, and embedded specialist text missions.
