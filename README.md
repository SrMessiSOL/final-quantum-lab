# Final Quantum Lab

## Final Continuity

A disposable Edgenet wallet keeps its address while changing the authority that may instruct it. The program derives the wallet PDA from the original Ed25519 public key and a fixed seed. That key remains in the derivation after rotation. Only the current signer field authorizes payments. Both authorities must sign the rotation transaction.

The program holds test SOL directly. A separate SPL account is owned by the same PDA throughout. The fixture creates a zero-decimal test mint, issues 100 units and removes the mint authority. The transaction payer covers fees outside the wallet.

| Stage | Authority | Spendable test SOL above rent | Remaining SOL budget | SPL units |
| --- | --- | ---: | ---: | ---: |
| Funded | Ed25519 | 0.010 | 0.003 | 100 |
| Before rotation | Ed25519 | 0.009 | 0.002 | 100 |
| After rotation | ML-DSA-44 | 0.009 | 0.002 | 100 |
| After new signer pays | ML-DSA-44 | 0.007 | 0 | 99 |

Signed simulations check missing incoming consent, retired signer SOL and SPL attempts, a payment one lamport over the remaining budget, and a one-lamport payment after exhaustion. Those simulations never broadcast. Each successful step checks the confirmed packet and signatures. Account snapshots verify the authority, SOL balance, budget and both SPL balances.

### Scope and reproduction

[Program](continuity/src/lib.rs) · [TxV2 integration test](continuity/test.mjs) · [Actions](https://github.com/SrMessiSOL/final-quantum-lab/actions/workflows/continuity.yml)

Use **Actions → Final Continuity → Run workflow**. The default run uses the existing immutable program and fresh faucet-funded signers. Select redeploy to compile and deploy changed program code using a disposable Ed25519 deployer. Source edits alone do not change the deployed program. Both scripts pin the Edgenet genesis. No keys are retained. Only use test assets.

This demonstrates planned rotation with both keys available. It cannot recover a lost key or convert a standalone Ed25519 account in place. The program relies on runtime signer checks and accepts any consenting new signer. The test specifically rotates to ML-DSA-44. The allowance is a cumulative SOL-only cap. The separate SPL operation pays one base unit per call without a cumulative token cap. This prototype is unaudited and funds remaining in the demo are disposable.

### Confirmed receipts · 19 December 2026

[Successful test run](https://github.com/SrMessiSOL/final-quantum-lab/actions/runs/50533614194) · [Wallet PDA](https://explorer.solana.com/address/FqpvrXLhCsLbP8U7u3rEvv9n3Dc2ZpLnSRp9NMzGN2a9?cluster=edgenet) · [Program](https://explorer.solana.com/address/DPFp295YMGy8LkXRhNDSW74RQj4DVYKYkiVhcVrQkjDD?cluster=edgenet)

| Step | Slot | Bytes | Compute units |
| --- | ---: | ---: | ---: |
| [deploy](https://explorer.solana.com/tx/7905957deebb124308195c18a011d049c1065b8764044414a3db346f2dfe608c?cluster=edgenet) | 911107 | 518 | 2670 |
| [freeze](https://explorer.solana.com/tx/b519119748ac075b6fbe1df7f77ca4aa49462f0619c4d4285b04a80a5af7ec14?cluster=edgenet) | 911123 | 221 | 2370 |
| [initialize](https://explorer.solana.com/tx/2d6acb1f8d157c414009fc0c3b0c7b3417f7e1794b542bb56d3ad52d1fbc8ff8?cluster=edgenet) | 911443 | 269 | 5121 |
| [fund SPL](https://explorer.solana.com/tx/601ed892fa67367a11cf2cb2c1a175829d05e64047139a76886b5d57994185fd?cluster=edgenet) | 911448 | 819 | 1353 |
| [SOL 1000000](https://explorer.solana.com/tx/168b57857867fbee510700c69316cd458e246c85799b07d22f1517b9f1a4557c?cluster=edgenet) | 911457 | 259 | 3007 |
| [rotate](https://explorer.solana.com/tx/dc8b7659ee29f4ec8be82edc3b8d2b879f0e3bca04c93fee567a483b643416b4?cluster=edgenet) | 911467 | 3985 | 2487 |
| [SOL 2000000](https://explorer.solana.com/tx/2d67ac33f7f57c4e291962a502ce65720c9718cc333cfa89e42cb937e49e50f8?cluster=edgenet) | 911481 | 3928 | 3007 |
| [SPL](https://explorer.solana.com/tx/42b4914ebe0e0b9abbc0d31e521823ce0dbde8558c4325eb971f3cf3454ba4c1?cluster=edgenet) | 911490 | 3986 | 4654 |

The deployment and freeze confirmed in a separate run that subsequently failed to pass the address to the client. The linked successful lifecycle reused that deployment. Explorer links depend on cluster history retention.

## Sponsored transfers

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
