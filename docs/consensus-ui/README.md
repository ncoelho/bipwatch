# Consensus UI spec pack

A brief for building BipWatch's consensus views. UI only: how people declare and verify stances is defined later.

Start with SPEC.md. It is the contract.

| Path | What it is |
|---|---|
| `SPEC.md` | What to build, where, the rules, data sources, states, acceptance checklist |
| `expected/gates.expected.json` | Expected gate output for the tracked soft forks at repo commit c70f0fb. Use it as a test fixture |
| `fixtures/*.sample.json` | Sample data for parts with no real feed yet (chain, pools, economic nodes, companies, sentiment). Load it through one module and show the Sample badge |
| `fixtures/handle-merges.bip54.json` | Real observation: handles that are probably one person in BIP 54's claims |
| `fixtures/taproot-activation.historical.json` | Historical facts for the "reached" widget state. Verify before shipping |
| `reference/boards/*.dc.html` | The four design boards, the visual reference (see reference/README.md) |

Ground rules from the repo still apply (AGENTS.md): small commits, the validator before any data commit, no invented quotes, machine-written content stays "pending review".
