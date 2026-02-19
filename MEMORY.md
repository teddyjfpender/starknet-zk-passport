# ZK-Passport Starknet - Development Notes

## End-to-End Process (Proven Working)

The complete pipeline for generating and verifying ZK-passport proofs on Starknet:

### Step 1: Install Toolchain
```bash
# Noir compiler
curl -L https://raw.githubusercontent.com/noir-lang/noirup/refs/heads/main/install | bash
noirup -v 1.0.0-beta.16

# Barretenberg prover (MUST use this exact version for garaga 1.0.1)
curl -L https://raw.githubusercontent.com/AztecProtocol/barretenberg/master/bbup/install | bash
bbup -v 3.0.0-nightly.20251104

# Garaga (needs Python 3.10 specifically)
brew install python@3.10
pipx install garaga --python /opt/homebrew/bin/python3.10

# Add to PATH (not there by default)
export PATH="$HOME/.bb:$HOME/.nargo/bin:$PATH"
```

### Step 2: Compile Circuits
```bash
cd circuits
# Generate circuit source code (required before first compile)
./node_modules/.bin/tsx src/ts/scripts/circuit-builder.ts generate && nargo fmt

# Compile needed inner circuits
nargo compile --force --package sig_check_dsc_tbs_700_rsa_pkcs_4096_sha512
nargo compile --force --package sig_check_id_data_tbs_700_rsa_pkcs_2048_sha256
nargo compile --force --package data_check_integrity_sa_sha256_dg_sha256
nargo compile --force --package disclose_bytes
nargo compile --force --package bind
nargo compile --force --package outer_count_5  # or outer_count_N
```

### Step 3: Generate Inner Proofs + Custom Merkle Tree + Outer Proofs (All 10)
```bash
cd circuits
export PATH="$HOME/.bb:$HOME/.nargo/bin:$PATH"
npx tsx --max-old-space-size=8192 src/ts/scripts/generate-starknet-fixtures.ts
```
This script (`circuits/src/ts/scripts/generate-starknet-fixtures.ts`):
1. Generates passport test data (MRZ, DG1, certificates)
2. Generates 3 base sub-proofs (CSC→DSC, DSC→IDData, Integrity)
3. Generates 10 disclosure sub-proofs (disclose, bind, age, birthdate, expiry, + 5 disclose variants)
4. For each outer_count_N (N=4..13), builds custom Merkle tree and generates outer proof
5. Uses garaga npm WASM (`getZKHonkCallData`) to produce snforge-compatible calldata

**Subproof composition**:
| outer_count | Base (3) | + Disclosure subproofs |
|-------------|----------|----------------------|
| 4 | CSC→DSC, IDData, Integrity | + disclose_bytes (nationality, doc_type, fullname) |
| 5 | same | + bind |
| 6 | same | + compare_age |
| 7 | same | + compare_birthdate |
| 8 | same | + compare_expiry |
| 9 | same | + disclose_bytes (gender, issuing_country) |
| 10 | same | + disclose_bytes (birthdate) |
| 11 | same | + disclose_bytes (document_number) |
| 12 | same | + disclose_bytes (expiry_date) |
| 13 | same | + disclose_bytes (nationality) |

**Output files** (in `starknet-impl/`):
- `build/outer_count_N/proof` - Binary proof
- `build/outer_count_N/public_inputs` - Public inputs
- `build/outer_count_N/vk/vk` - Verification key
- `tests/outer_count_N_calldata.txt` - Garaga calldata

### Step 4: Generate Garaga Cairo Verifier
```bash
cd starknet-impl
garaga gen --system ultra_keccak_zk_honk \
  --vk build/outer_count_5/vk/vk \
  --project-name outer_count_5 \
  --no-include-test-sample

# Copy generated files into project
cp outer_count_5/src/honk_verifier.cairo src/outer_count_5/
cp outer_count_5/src/honk_verifier_circuits.cairo src/outer_count_5/
cp outer_count_5/src/honk_verifier_constants.cairo src/outer_count_5/

# Rename contract for unique declare() names
sed -i '' 's/^mod UltraKeccakZKHonkVerifier/mod OuterCount5Verifier/' src/outer_count_5/honk_verifier.cairo

# Clean up
rm -rf outer_count_5/
```

### Step 5: Build & Test
```bash
scarb build  # Compile all verifier contracts

# Run verification test (uses forked mainnet for garaga predeployed contracts)
snforge test test_verify_outer_count_5
```

**Result**: `[PASS] test_verify_outer_count_5 (l2_gas: ~296251089)`

---

## Toolchain Version Requirements

### Garaga 1.0.1 Stack (MUST use these exact versions)
| Tool | Version | Notes |
|------|---------|-------|
| garaga (Python) | `1.0.1` | Requires Python >=3.10,<3.11 |
| bb (barretenberg) | `3.0.0-nightly.20251104` | Hardcoded in garaga proof parser |
| nargo (Noir) | `1.0.0-beta.14` or `beta.16` | beta.14 works, garaga docs say beta.16 |
| scarb | `2.14.0` | |
| snforge | `0.55.0` | 0.53.0 has RPC issues |
| snforge_std | `0.55.0` | Must match snforge version |
| garaga Cairo dep | `v1.0.1` tag | `git+https://github.com/keep-starknet-strange/garaga.git?tag=v1.0.1` |

### ZK-Passport Circuit CI Stack (different versions!)
| Tool | Version | Notes |
|------|---------|-------|
| bb | `2.0.3` | NOT compatible with garaga |
| nargo | `1.0.0-beta.14` | |
| Node | `24.3.0` | |

### Critical: bb Version Must Match Garaga
garaga 1.0.1's proof parser (`calldata.py`) is hardcoded for bb `3.0.0-nightly.20251104` binary format.
Proofs from bb 2.0.3 pass `bb verify` but fail garaga with `AssertionError` at `rlc_check.value == 0`.

---

## BB CLI Commands

```bash
# Generate verification key (keccak oracle hash for garaga)
bb write_vk -s ultra_honk --oracle_hash keccak -b target/circuit.json -o target/vk

# Generate proof (ZK enabled - NO --disable_zk flag)
bb prove -s ultra_honk --oracle_hash keccak \
  -b target/circuit.json -w target/witness.gz -k target/vk/vk -o target/

# Verify locally (sanity check)
bb verify -s ultra_honk --oracle_hash keccak -p target/proof -k target/vk/vk -i target/public_inputs
```

### Oracle Hash Options
| Option | Use Case |
|--------|----------|
| `poseidon2` | Recursive proofs verified inside circuits (default for inner proofs) |
| `keccak` | EVM and Starknet/garaga verification |
| `starknet` | Exists in bb but garaga uses `keccak` not `starknet` |

### EVM vs Starknet Proof Generation
- **EVM**: `--oracle_hash keccak --disable_zk` (ZK disabled)
- **Starknet/garaga**: `--oracle_hash keccak` (ZK enabled, no `--disable_zk`)

---

## Garaga CLI Commands

```bash
# Generate Cairo verifier from VK
garaga gen --system ultra_keccak_zk_honk --vk target/vk/vk \
  --project-name my_verifier --no-include-test-sample

# Generate test calldata
garaga calldata --system ultra_keccak_zk_honk \
  --proof target/proof \
  --vk target/vk/vk \
  --public-inputs target/public_inputs \
  --format snforge \
  --output-path tests/
```

### Important: `--public-inputs` IS Required for Honk
The `garaga calldata --help` says `--public-inputs` is "only for Groth16" but it
IS required for Honk proofs too. Without it you get `TypeError: expected str, bytes
or os.PathLike object, not NoneType`.

### Version Consistency Rule
**"Use the same Garaga SDK version that generated your verifier contract."**
Mismatched versions produce incompatible calldata and verification failures.

---

## Custom Merkle Tree Approach (Key Insight)

The static `circuit-manifest.json` was generated with bb 2.0.3 / nargo beta.14.
If your bb version differs (e.g., 3.0.0-nightly for garaga), VKey hashes won't match
the manifest, and `getCircuitMerkleProof()` will fail.

**Solution**: Since `circuit_registry_root` is a PUBLIC INPUT to the outer circuit
(not hardcoded), build your own Merkle tree:

```typescript
import { calculateCircuitRoot } from "@zkpassport/utils/registry"
import { getCircuitMerkleProof } from "@zkpassport/utils"

// 1. Collect VKey hashes from locally compiled circuits
const allHashes = subproofData.map(s => s.vkeyHash)

// 2. Compute custom root
const customRoot = await calculateCircuitRoot({ hashes: allHashes })

// 3. Build minimal manifest
const customManifest = {
  version: "local",
  root: customRoot,
  circuits: Object.fromEntries(
    allHashes.map((hash, i) => [`circuit_${i}`, { hash, cid: "", size: "0" }])
  ),
}

// 4. Get Merkle proofs
const merkleProof = await getCircuitMerkleProof(vkeyHash, customManifest)

// 5. Pass customRoot as circuit_registry_root to outer circuit
```

### Merkle Tree Specs
- Binary tree, depth 12 (4096 max leaves)
- Hash: Poseidon2
- Leaves sorted by value before construction

---

## Project Architecture

### Circuit Structure
- **Inner circuits**: sig_check, integrity_check, disclose_bytes, bind, compare_age, compare_birthdate, compare_expiry
- **Outer circuits**: `outer_count_N` (N=4..13) recursively verify N sub-proofs
- **3 base sub-proofs**: CSC→DSC, DSC→IDData, Integrity (always present)
- **Disclosure sub-proofs**: outer_count_N uses N-3 disclosure proofs (see composition table above)

### Starknet Project Layout
```
starknet-impl/
├── Scarb.toml                         # garaga dep, casm target, fork config
├── MEMORY.md                          # This file
├── ts-pipeline/                       # TypeScript pipeline API (garaga npm)
│   ├── package.json                   # garaga + starknet.js deps
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts                   # Public API exports
│       ├── calldata.ts                # garaga npm WASM calldata generation
│       ├── verify.ts                  # Starknet contract verification
│       ├── pipeline.ts                # End-to-end orchestration
│       ├── cli.ts                     # CLI replacing Python garaga calldata
│       └── types.ts                   # Shared types
├── src/
│   ├── lib.cairo                      # Module declarations (10 modules)
│   ├── outer_count_N.cairo            # Module file per circuit
│   └── outer_count_N/
│       ├── honk_verifier.cairo        # Contract (mod OuterCountNVerifier)
│       ├── honk_verifier_circuits.cairo
│       └── honk_verifier_constants.cairo
├── tests/
│   ├── test_contract.cairo            # Fork tests using snforge
│   └── outer_count_N_calldata.txt     # Test calldata from garaga
├── scripts/
│   ├── generate_verifier.sh           # Single circuit pipeline
│   └── generate_all_verifiers.sh      # Batch for all circuits
└── build/
    └── outer_count_N/
        ├── proof                      # Binary proof from bb
        ├── public_inputs              # Public inputs from bb
        └── vk/vk                      # Verification key
```

### TypeScript Pipeline API (`ts-pipeline/`)
Replaces the Python `garaga calldata` CLI with the garaga npm WASM module.

**CLI usage** (replaces `garaga calldata`):
```bash
cd starknet-impl/ts-pipeline
npx tsx src/cli.ts calldata \
  --proof ../build/outer_count_5/proof \
  --public-inputs ../build/outer_count_5/public_inputs \
  --vk ../build/outer_count_5/vk/vk \
  --output ../tests/outer_count_5_calldata.txt
```

**Programmatic usage** (for webapps):
```typescript
import { generateCalldataFromFiles, calldataToSnforgeFormat } from "zk-passport-starknet-pipeline";
const calldata = await generateCalldataFromFiles(proofPath, pubInputsPath, vkPath);
// For Starknet contract calls:
import { proofToStarknet } from "zk-passport-starknet-pipeline";
const result = await proofToStarknet({ proofPath, publicInputsPath, vkPath, contractAddress, provider });
```

**Note**: garaga npm `getZKHonkCallData()` returns calldata with a length prefix (first element = count of remaining elements). The pipeline strips this for snforge `.txt` format compatibility.

### Contract Naming Convention
Each garaga-generated contract is renamed:
- From: `mod UltraKeccakZKHonkVerifier`
- To: `mod OuterCountNVerifier` (e.g., `OuterCount5Verifier`)
This is required for unique `declare()` names in snforge tests.

### Test Pattern (Working)
```cairo
#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/<API_KEY>", block_number: 6900000)]
fn test_verify_outer_count_5() {
    let class_hash = *declare("OuterCount5Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher5 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_5_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_5 verify failed');
}
```

### RPC Requirements for Tests
- Tests use `#[fork]` against mainnet because garaga verifiers depend on predeployed helper contracts
- **Must use RPC v0.10.0** (snforge 0.55.0 requirement)
- Alchemy v0_10 endpoint works; Cartridge endpoint serves v0.9.0 (causes panic)
- Use `block_number` not `block_tag: latest` to avoid "Preconfirmed block" errors

---

## Common Pitfalls

1. **bb version mismatch**: garaga 1.0.1 ONLY works with bb 3.0.0-nightly.20251104
2. **bb/nargo not on PATH**: binaries at `~/.bb/bb` and `~/.nargo/bin/nargo`
3. **garaga Python version**: needs Python 3.10 (not 3.9, not 3.11, not 3.12)
4. **bbup install URL**: use `AztecProtocol/barretenberg/master/bbup/install` (not `aztec-packages`)
5. **Missing public_inputs**: `bb prove` outputs both `proof` and `public_inputs` - garaga needs both
6. **garaga --public-inputs**: IS required for Honk despite help text saying "only Groth16"
7. **VK changes with bb version**: must regenerate garaga verifiers when VK changes
8. **Manifest VKey mismatch**: use custom Merkle tree if your bb version differs from manifest
9. **RPC version**: snforge 0.55.0 needs RPC v0.10.0 (Alchemy works, Cartridge doesn't)
10. **snforge_std version**: must match snforge version (0.55.0 with 0.55.0)
11. **Circuit source generation**: run `circuit-builder.ts generate` before first compile
12. **Inner circuit flags**: CI uses `--force --force-brillig` which changes bytecode/VKeys
13. **chmod bb**: after `bbup` install, may need `chmod +x ~/.bb/bb`

---

## Key Files

| File | Purpose |
|------|---------|
| `circuits/src/ts/scripts/generate-starknet-fixtures.ts` | Generates proofs + garaga calldata for all 10 outer counts |
| `circuits/src/ts/circuits.ts` | `Circuit` class wrapping nargo/bb CLI |
| `circuits/src/ts/tests/fixtures/circuit-manifest.json` | Static VKey hash registry (from CI) |
| `circuits/src/noir/lib/outer/src/lib.nr` | Outer circuit proof structs and verification |
| `circuits/.github/workflows/test.yml` | CI versions: bb 2.0.3, nargo beta.14 |
| `starknet-impl/scripts/generate_verifier.sh` | Single circuit: compile → VK → garaga → copy |
| `starknet-impl/tests/test_contract.cairo` | snforge fork tests for all 10 verifiers |
| `starknet-impl/ts-pipeline/src/calldata.ts` | garaga npm WASM calldata generation |
| `starknet-impl/ts-pipeline/src/cli.ts` | CLI replacing Python garaga calldata |

---

## Reference: scaffold-garaga Example
https://github.com/keep-starknet-strange/scaffold-garaga

Minimal working example of the garaga flow. Uses `.tool-versions` for:
- scarb 2.14.0, snforge 0.53.0, starknet-devnet 0.6.1
- Makefile targets: `build-circuit`, `gen-vk`, `prove-circuit`, `gen-verifier`
- Same bb/nargo/garaga versions we use
