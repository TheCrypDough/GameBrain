# Test a ZIP below a site folder

A web game loads at the development root but a blank canvas appears when the extracted build is served under a festival directory.

1. List the ZIP entries and locate the entry document. Serve an isolated copy below the intended directory with the same case. In a clean browser trace the first failed resource, its resolved location, response type and initiator.
2. Compare root-relative references, missing files and a server fallback returning HTML in place of data. After the smallest fix, repeat a fresh load, first input and replay without the development server.
