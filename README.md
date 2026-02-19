# ZK-Passport Starknet Verifiers

On-chain verification of ZK-Passport proofs on Starknet using [garaga](https://github.com/keep-starknet-strange/garaga). Each `outer_count_N` contract verifies an outer circuit that recursively checks N inner sub-proofs (3 base + variable disclosure proofs).

## Toolchain

These exact versions are required (garaga 1.0.1 is hardcoded to bb's binary format):

```bash
# Noir compiler
noirup -v 1.0.0-beta.14

# Barretenberg prover
bbup -v 3.0.0-nightly.20251104

# Scarb + Starknet Foundry
# scarb 2.14.0, snforge 0.55.0

# Ensure on PATH
export PATH="$HOME/.bb:$HOME/.nargo/bin:$PATH"
```

## Circuits

The `circuits/` directory (sibling to `starknet-impl/`) contains Noir circuits and the proof generation pipeline.

### Compiling

```bash
cd circuits
npm install

# Generate circuit source (required before first compile)
npx tsx src/ts/scripts/circuit-builder.ts generate && nargo fmt

# Compile inner circuits
nargo compile --force --package sig_check_dsc_tbs_700_rsa_pkcs_4096_sha512
nargo compile --force --package sig_check_id_data_tbs_700_rsa_pkcs_2048_sha256
nargo compile --force --package data_check_integrity_sa_sha256_dg_sha256
nargo compile --force --package disclose_bytes
nargo compile --force --package bind
nargo compile --force --package compare_age
nargo compile --force --package compare_birthdate
nargo compile --force --package compare_expiry

# Compile outer circuits (one per count)
for i in $(seq 4 13); do nargo compile --force --package outer_count_$i; done
```

### What each outer_count_N verifies

Every outer circuit verifies 3 **base** sub-proofs plus (N-3) **disclosure** sub-proofs:

| Contract | Sub-proofs | Disclosure circuits |
|----------|-----------|-------------------|
| `outer_count_4` | 3 base + 1 | disclose_bytes (nationality, doc type, full name) |
| `outer_count_5` | 3 base + 2 | + bind (address binding) |
| `outer_count_6` | 3 base + 3 | + compare_age (age >= 18) |
| `outer_count_7` | 3 base + 4 | + compare_birthdate (born after 1980) |
| `outer_count_8` | 3 base + 5 | + compare_expiry (not expired before 2025) |
| `outer_count_9` | 3 base + 6 | + disclose_bytes (gender, issuing country) |
| `outer_count_10` | 3 base + 7 | + disclose_bytes (birthdate) |
| `outer_count_11` | 3 base + 8 | + disclose_bytes (document number) |
| `outer_count_12` | 3 base + 9 | + disclose_bytes (expiry date) |
| `outer_count_13` | 3 base + 10 | + disclose_bytes (nationality) |

The 3 base sub-proofs are always: **CSC-to-DSC** (certificate chain), **DSC-to-IDData** (document signature), **Integrity** (data hash check).

> **Why does it start at 4?** Circuits `outer_count_1` through `outer_count_3` don't exist because the 3 base sub-proofs are mandatory and consume 3 of the N slots. `outer_count_3` would verify a passport is authentic but prove nothing about the holder (zero disclosure slots). `outer_count_4` is the smallest circuit that actually does something meaningful: verify a passport is authentic **and** prove at least one property about the holder.

## Generating test calldata

The fixture generator creates binary proofs for all 10 outer circuits, then converts them to snforge-compatible calldata using the garaga npm WASM module:

```bash
cd circuits
export PATH="$HOME/.bb:$HOME/.nargo/bin:$PATH"
npx tsx --max-old-space-size=8192 src/ts/scripts/generate-starknet-fixtures.ts
```

This produces `tests/outer_count_N_calldata.txt` for N=4..13 in `starknet-impl/`. Each file contains hex-encoded felt252 values, one per line.

## Running tests

```bash
cd starknet-impl
snforge test
```

Tests fork Starknet mainnet (garaga verifiers depend on predeployed helper contracts). Expects all 10 `outer_count_N_calldata.txt` files in `tests/`.

## TypeScript Pipeline (`ts-pipeline/`)

A TypeScript wrapper around the garaga npm WASM module. Replaces the Python `garaga calldata` CLI and provides a programmatic API for webapps.

### Setup

```bash
cd starknet-impl/ts-pipeline
npm install
```

### CLI usage

Generate snforge calldata from binary proof artifacts:

```bash
npx tsx src/cli.ts calldata \
  --proof ../build/outer_count_5/proof \
  --public-inputs ../build/outer_count_5/public_inputs \
  --vk ../build/outer_count_5/vk/vk \
  --output ../tests/outer_count_5_calldata.txt
```

### Programmatic usage

```typescript
import {
  generateCalldataFromFiles,
  calldataToSnforgeFormat,
  proofToStarknet,
} from "./src/index.js";

// Generate calldata from proof files
const calldata = await generateCalldataFromFiles(
  "build/outer_count_5/proof",
  "build/outer_count_5/public_inputs",
  "build/outer_count_5/vk/vk",
);

// Write snforge test fixture
import { writeFileSync } from "fs";
writeFileSync("tests/outer_count_5_calldata.txt", calldataToSnforgeFormat(calldata));

// Or verify directly on Starknet
import { RpcProvider } from "starknet";
const result = await proofToStarknet({
  proofPath: "build/outer_count_5/proof",
  publicInputsPath: "build/outer_count_5/public_inputs",
  vkPath: "build/outer_count_5/vk/vk",
  contractAddress: "0x...",
  provider: new RpcProvider({ nodeUrl: "https://..." }),
});
```

### In-browser (WASM)

```typescript
import { generateCalldata } from "./src/calldata.js";

// proof, publicInputs, vk as Uint8Array (e.g. from fetch)
const calldata: bigint[] = await generateCalldata(proof, publicInputs, vk);
```

## E2E flow

```
circuits/                             starknet-impl/

1. Compile inner circuits
   (nargo compile)

2. Generate fixture proofs  ────────> build/outer_count_N/
   (generate-starknet-fixtures.ts)      proof, public_inputs, vk/vk

3. Convert to calldata      ────────> tests/outer_count_N_calldata.txt
   (garaga npm WASM)

                                      4. Run tests (snforge test)
                                         - declares verifier contract
                                         - reads calldata from .txt
                                         - calls verify_ultra_keccak_zk_honk_proof()

                                      5. Deploy & verify on mainnet
                                         - ts-pipeline/src/pipeline.ts
                                         - proofToStarknet({ proof, vk, ... })
```

**Step 2-3** is a single command:
```bash
cd circuits && npx tsx --max-old-space-size=8192 src/ts/scripts/generate-starknet-fixtures.ts
```

**Step 5** uses `ts-pipeline/` to submit proofs to a deployed verifier contract via starknet.js.

## Project structure

```
starknet-impl/
├── src/
│   ├── lib.cairo                          # 10 module declarations
│   └── outer_count_N/
│       ├── honk_verifier.cairo            # garaga-generated verifier contract
│       ├── honk_verifier_circuits.cairo   # circuit-specific verification logic
│       └── honk_verifier_constants.cairo  # verification key constants
├── tests/
│   ├── test_contract.cairo                # snforge fork tests (10 tests)
│   └── outer_count_N_calldata.txt         # hex calldata fixtures
├── build/outer_count_N/
│   ├── proof                              # binary proof from bb
│   ├── public_inputs                      # binary public inputs
│   └── vk/vk                             # binary verification key
├── ts-pipeline/                           # TypeScript API (garaga npm WASM)
├── Scarb.toml                             # garaga v1.0.1 dep, scarb 2.14.0
└── README.md
```
