# Follow the target of a prefab copy

In an isolated level, place two instances. Record the emitting and receiving entity IDs on each activation. Compare source prefab references with local overrides and any nested instances.

1. If both actions resolve to one receiver, inspect the serialized target and overrides before changing the shared prefab.
2. If the receiver IDs are distinct, follow the runtime binding or shared event route. Repeat in a standalone build using the same level.
