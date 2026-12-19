# Final Quantum Lab

Can one ML-DSA-44 account sponsor a Solana transfer from a second ML-DSA-44 account? On [Edgenet](https://edgenet.solana.com/), yes. The sender and fee payer each sign the same V2 message. This tests fee sponsorship, not a threshold wallet.

## First confirmed run · 19 December 2026

[GitHub Actions log](https://github.com/SrMessiSOL/final-quantum-lab/actions/runs/50524631345/job/155897358655) · slot 883345 · 150 CU · fee 10,000 test lamports

Transaction ID `a5d8ab0804d58b6f6740ea53128fb0a562d867e6ac5c25e01f11c5ff063e4e13`

The 196-byte message and two 3,734-byte signature entries occupied 7,664 of 8,192 bytes. That leaves 528 bytes for additional serialized data, including any new accounts and instruction headers.

The runner checked the genesis hash and simulated with signature verification enabled. It fetched the confirmed transaction, matched its bytes against the submitted packet, verified both signatures locally and checked the recipient gained 1,000,000 lamports.

## Reproduce

Choose **Actions → Edgenet sponsored transfer → Run workflow** on main. Editing the workflow on main also triggers a live test. Each run requests 0.1 test SOL per disposable signer. No wallet secrets required. A cluster reset can invalidate the pinned genesis hash or remove historical receipts.

For a local run with Node 24.11 or later:

```sh
node final-lab.mjs
npm install --ignore-scripts --no-save @solana/web3.js@1.98.4
node final-lab.mjs --live
```

The first command only measures offline fixtures with placeholder bumps. Only the live run derives actual signer addresses. Never send real assets to these addresses.

Wire format references: [Agave](https://github.com/apfitzge/agave/commit/4a6dd2f873daba301e5e67733742a0cde7295a42), [SDK](https://github.com/blueshift-gg/solana-sdk/tree/68650ae75301f169e060698457594c9339b1bb4f), [Edgenet Playground](https://github.com/hzpwe/edgenet-playground).


## TxV2 compatibility · 19 December 2026

[Hosted run](https://github.com/SrMessiSOL/final-quantum-lab/actions/runs/50526049237). PQ means ML-DSA-44. Ed means Ed25519. The fee payer is listed first. Click a case to inspect its transaction on Solana Explorer.

| Case | Bytes | Free of 8192 | CU | Fee (lamports) | Sign + verify (ms) | Observed confirmation (ms) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Ed / PQ](https://explorer.solana.com/tx/84cc2050d39f41df5ef1c3e4580fdefa7361dcfaf8681a0999583ed6b0864520?cluster=edgenet) | 3995 | 4197 | 150 | 10000 | 1.34 | 331 |
| [PQ / Ed](https://explorer.solana.com/tx/3e74438267b387ce68de310fea63ea4d76a27dc1fd19e703126e1987c0b71eec?cluster=edgenet) | 3995 | 4197 | 150 | 10000 | 0.75 | 329 |
| [PQ / PQ · two recipients](https://explorer.solana.com/tx/d568b95e84e57d1e036655992fd547548eb36f29d5d6cb7ae11e5de1e6ab4910?cluster=edgenet) | 7714 | 478 | 300 | 10000 | 1.25 | 1497 |
| [PQ / PQ · transfer and memo](https://explorer.solana.com/tx/cd43e3715e6ae53e05835266ee0b54b5dfb8d113f06cfb6fe4e5c714dd89640b?cluster=edgenet) | 7724 | 468 | 479 | 10000 | 1.65 | 330 |
| [Setup only · three Ed signers](https://explorer.solana.com/tx/efdffb84a5ce3b80e1f1421e2e697c8dab57db0575a1f0e905cf5e8537195627?cluster=edgenet) | 631 | 7561 | 758 | 15000 | 0.55 | 329 |
| [PQ / PQ · SPL wrapped SOL](https://explorer.solana.com/tx/ba6a588f0498913d24167309f7c0c57d54c4c4f5e7c7cb48afc6598608a9da2d?cluster=edgenet) | 7694 | 498 | 83 | 10000 | 2.07 | 329 |

Each row is a single observation. Signing time includes local verification. Confirmation time includes the send request and RPC polling at one-second intervals. These timings cannot rank the schemes. The runner checks the confirmed packet, signatures and balance changes.

The [first run](https://github.com/SrMessiSOL/final-quantum-lab/actions/runs/50525973755) failed during simulation of SPL TransferChecked with InvalidAccountData. No checked transfer was broadcast. The separate classic Transfer case checks source and destination token balances. The cause of the checked failure remains undetermined.

Run **Actions → TxV2 compatibility → Run workflow**. Changes to matrix.mjs or its workflow on main also start a run. Each run requests three 0.1 test SOL airdrops and submits at most six transactions including setup. No real assets or stored keys are used.
