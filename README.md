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
