/**
 * Generate Starknet/garaga-compatible proof fixtures for outer circuits.
 *
 * This reuses the same proof generation infrastructure as generate-fixtures.ts
 * but produces ultra_keccak_zk_honk proofs (ZK enabled, keccak oracle hash)
 * instead of ultra_honk EVM proofs (ZK disabled).
 *
 * Generates calldata for all 10 outer circuits (outer_count_4 through outer_count_13)
 * using the garaga npm WASM module for calldata generation.
 *
 * Usage:
 *   copy-paste this into the https://github.com/zkpassport/circuits repos /src/ts/scripts dir
 *   cd circuits
 *   npx tsx --max-old-space-size=8192 src/ts/scripts/generate-starknet-fixtures.ts
 */

import { poseidon2HashAsync } from "@zkpassport/poseidon2"
import type { IntegrityToDisclosureSalts, PackagedCertificate, Query } from "@zkpassport/utils"
import {
  Binary,
  ProofType,
  convertPemToPackagedCertificate,
  getAgeCircuitInputs,
  getBirthdateCircuitInputs,
  getBindCircuitInputs,
  getCircuitMerkleProof,
  getDiscloseCircuitInputs,
  getExpiryDateCircuitInputs,
  getNowTimestamp,
  getOuterCircuitInputs,
  getParameterCommitmentFromDisclosureProof,
  getServiceScopeHash,
  getServiceSubscopeHash,
} from "@zkpassport/utils"
import { calculateCircuitRoot } from "@zkpassport/utils/registry"
import * as garaga from "garaga"
import * as path from "path"
import * as fs from "fs"
import { exec } from "child_process"
import { promisify } from "util"
import { Circuit } from "../circuits"
import { generateSigningCertificates, loadKeypairFromFile, signSod } from "../passport-generator"
import { generateSod, wrapSodInContentInfo } from "../sod-generator"
import { TestHelper } from "../test-helper"
import { serializeAsn } from "../utils"

const execAsync = promisify(exec)

interface SubproofData {
  proof: string[]
  publicInputs: string[]
  vkey: string[]
  vkeyHash: string
  paramCommitment?: bigint
}

const STARKNET_IMPL_ROOT = path.resolve(__dirname, "..", "..", "..", "..", "starknet-impl")

class StarknetFixtureGenerator {
  private helper = new TestHelper()
  private cscaCerts: PackagedCertificate[] = []
  private subproofs = new Map<number, SubproofData>()
  private readonly FIXTURES_PATH = path.join(__dirname, "..", "tests", "fixtures")
  private readonly DSC_KEYPAIR_PATH = path.join(this.FIXTURES_PATH, "dsc-keypair-rsa.json")
  private readonly MAX_TBS_LENGTH = 700
  private readonly nowTimestamp = getNowTimestamp()
  private readonly INTEGRITY_TO_DISCLOSURE_SALTS: IntegrityToDisclosureSalts = {
    dg1Salt: 3n,
    expiryDateSalt: 3n,
    dg2HashSalt: 3n,
    privateNullifierSalt: 3n,
  }

  async setupPassport() {
    console.log("Setting up passport data...")
    const mrz =
      "P<AUSSILVERHAND<<JOHNNY<<<<<<<<<<<<<<<<<<<<<PA1234567_AUS881112_M300101_<CYBERCITY<<<<\0\0"
    const dg1 = Binary.fromHex("615B5F1F58").concat(Binary.from(mrz))
    const dscKeypair = await loadKeypairFromFile(this.DSC_KEYPAIR_PATH)

    const { cscPem, dsc, dscKeys } = await generateSigningCertificates({
      cscSigningHashAlgorithm: "SHA-512",
      cscKeyType: "RSA",
      cscKeySize: 4096,
      dscSigningHashAlgorithm: "SHA-256",
      dscKeyType: "RSA",
      dscKeySize: 2048,
      dscKeypair,
    })

    const { sod } = await generateSod(dg1, [dsc], "SHA-256")
    const { sod: signedSod } = await signSod(sod, dscKeys, "SHA-256")
    this.cscaCerts.push(convertPemToPackagedCertificate(cscPem))

    const contentInfoWrappedSod = serializeAsn(wrapSodInContentInfo(signedSod))
    await this.helper.loadPassport(dg1, Binary.from(contentInfoWrappedSod))
    this.helper.setCertificates(this.cscaCerts)
  }

  async generateBaseSubproofs() {
    console.log("Generating base subproofs (CSC→DSC, DSC→IDData, Integrity)...")

    // CSC to DSC proof
    const cscToDscCircuit = Circuit.from(
      `sig_check_dsc_tbs_${this.MAX_TBS_LENGTH}_rsa_pkcs_4096_sha512`,
    )
    const cscToDscInputs = await this.helper.generateCircuitInputs("dsc")
    const cscToDscProof = await cscToDscCircuit.prove(cscToDscInputs, {
      recursive: true,
      useCli: true,
      circuitName: `sig_check_dsc_tbs_${this.MAX_TBS_LENGTH}_rsa_pkcs_4096_sha512`,
    })
    const cscToDscVkey = (await cscToDscCircuit.getVerificationKey({ evm: false })).vkeyFields
    const cscToDscVkeyHash = `0x${(
      await poseidon2HashAsync(cscToDscVkey.map((x) => BigInt(x)))
    ).toString(16)}`
    this.subproofs.set(0, {
      proof: cscToDscProof.proof,
      publicInputs: cscToDscProof.publicInputs,
      vkey: cscToDscVkey,
      vkeyHash: cscToDscVkeyHash,
    })
    await cscToDscCircuit.destroy()
    console.log("  CSC→DSC proof generated")

    // ID Data proof
    const idDataCircuit = Circuit.from(
      `sig_check_id_data_tbs_${this.MAX_TBS_LENGTH}_rsa_pkcs_2048_sha256`,
    )
    const idDataInputs = await this.helper.generateCircuitInputs("id")
    const idDataProof = await idDataCircuit.prove(idDataInputs, {
      recursive: true,
      useCli: true,
      circuitName: `sig_check_id_data_tbs_${this.MAX_TBS_LENGTH}_rsa_pkcs_2048_sha256`,
    })
    const idDataVkey = (await idDataCircuit.getVerificationKey({ evm: false })).vkeyFields
    const idDataVkeyHash = `0x${(
      await poseidon2HashAsync(idDataVkey.map((x) => BigInt(x)))
    ).toString(16)}`
    this.subproofs.set(1, {
      proof: idDataProof.proof,
      publicInputs: idDataProof.publicInputs,
      vkey: idDataVkey,
      vkeyHash: idDataVkeyHash,
    })
    await idDataCircuit.destroy()
    console.log("  DSC→IDData proof generated")

    // Integrity proof
    const integrityCircuit = Circuit.from("data_check_integrity_sa_sha256_dg_sha256")
    const integrityInputs = await this.helper.generateCircuitInputs("integrity")
    const integrityProof = await integrityCircuit.prove(integrityInputs, {
      recursive: true,
      useCli: true,
      circuitName: `data_check_integrity_sa_sha256_dg_sha256`,
    })
    const integrityVkey = (await integrityCircuit.getVerificationKey({ evm: false })).vkeyFields
    const integrityVkeyHash = `0x${(
      await poseidon2HashAsync(integrityVkey.map((x) => BigInt(x)))
    ).toString(16)}`
    this.subproofs.set(2, {
      proof: integrityProof.proof,
      publicInputs: integrityProof.publicInputs,
      vkey: integrityVkey,
      vkeyHash: integrityVkeyHash,
    })
    await integrityCircuit.destroy()
    console.log("  Integrity proof generated")
  }

  // --- Disclosure subproof generators ---

  async generateDiscloseProof(): Promise<SubproofData> {
    console.log("Generating disclose proof (nationality, document_type, fullname)...")
    return this.generateDiscloseSubproof({
      nationality: { disclose: true },
      document_type: { disclose: true },
      fullname: { disclose: true },
    })
  }

  async generateBindProof(): Promise<SubproofData> {
    console.log("Generating bind proof...")

    const bindQuery: Query = {
      bind: {
        user_address: "0x04Fb06E8BF44eC60b6A99D2F98551172b2F2dED8",
        chain: "local",
        custom_data: "starknet-test",
      },
    }

    const inputs = await getBindCircuitInputs(
      this.helper.passport as any,
      bindQuery,
      this.INTEGRITY_TO_DISCLOSURE_SALTS,
      0n,
      getServiceScopeHash("zkpassport.id"),
      getServiceSubscopeHash("starknet-test"),
      this.nowTimestamp,
    )
    if (!inputs) throw new Error("Unable to generate bind circuit inputs")

    const bindCircuit = Circuit.from("bind")
    const proof = await bindCircuit.prove(inputs, {
      recursive: true,
      useCli: true,
      circuitName: `bind`,
    })

    const paramCommitment = getParameterCommitmentFromDisclosureProof(proof)
    const vkey = (await bindCircuit.getVerificationKey({ evm: false })).vkeyFields
    const vkeyHash = `0x${(await poseidon2HashAsync(vkey.map((x) => BigInt(x)))).toString(16)}`

    await bindCircuit.destroy()

    return {
      proof: proof.proof,
      publicInputs: proof.publicInputs,
      vkey,
      vkeyHash,
      paramCommitment,
    }
  }

  async generateAgeProof(): Promise<SubproofData> {
    console.log("Generating age proof (compare_age, gte: 18)...")

    const query: Query = {
      age: { gte: 18 },
    }

    const inputs = await getAgeCircuitInputs(
      this.helper.passport as any,
      query,
      this.INTEGRITY_TO_DISCLOSURE_SALTS,
      0n,
      getServiceScopeHash("zkpassport.id"),
      getServiceSubscopeHash("starknet-test"),
      this.nowTimestamp,
    )
    if (!inputs) throw new Error("Unable to generate age circuit inputs")

    const circuit = Circuit.from("compare_age")
    const proof = await circuit.prove(inputs, {
      recursive: true,
      useCli: true,
      circuitName: "compare_age",
    })

    const paramCommitment = getParameterCommitmentFromDisclosureProof(proof)
    const vkey = (await circuit.getVerificationKey({ evm: false })).vkeyFields
    const vkeyHash = `0x${(await poseidon2HashAsync(vkey.map((x) => BigInt(x)))).toString(16)}`

    await circuit.destroy()

    return {
      proof: proof.proof,
      publicInputs: proof.publicInputs,
      vkey,
      vkeyHash,
      paramCommitment,
    }
  }

  async generateBirthdateProof(): Promise<SubproofData> {
    console.log("Generating birthdate proof (compare_birthdate, gte: 1980-01-01)...")

    const query: Query = {
      birthdate: { gte: new Date("1980-01-01") },
    }

    const inputs = await getBirthdateCircuitInputs(
      this.helper.passport as any,
      query,
      this.INTEGRITY_TO_DISCLOSURE_SALTS,
      0n,
      getServiceScopeHash("zkpassport.id"),
      getServiceSubscopeHash("starknet-test"),
      this.nowTimestamp,
    )
    if (!inputs) throw new Error("Unable to generate birthdate circuit inputs")

    const circuit = Circuit.from("compare_birthdate")
    const proof = await circuit.prove(inputs, {
      recursive: true,
      useCli: true,
      circuitName: "compare_birthdate",
    })

    const paramCommitment = getParameterCommitmentFromDisclosureProof(proof)
    const vkey = (await circuit.getVerificationKey({ evm: false })).vkeyFields
    const vkeyHash = `0x${(await poseidon2HashAsync(vkey.map((x) => BigInt(x)))).toString(16)}`

    await circuit.destroy()

    return {
      proof: proof.proof,
      publicInputs: proof.publicInputs,
      vkey,
      vkeyHash,
      paramCommitment,
    }
  }

  async generateExpiryProof(): Promise<SubproofData> {
    console.log("Generating expiry proof (compare_expiry, gte: 2025-01-01)...")

    const query: Query = {
      expiry_date: { gte: new Date("2025-01-01") },
    }

    const inputs = await getExpiryDateCircuitInputs(
      this.helper.passport as any,
      query,
      this.INTEGRITY_TO_DISCLOSURE_SALTS,
      0n,
      getServiceScopeHash("zkpassport.id"),
      getServiceSubscopeHash("starknet-test"),
      this.nowTimestamp,
    )
    if (!inputs) throw new Error("Unable to generate expiry date circuit inputs")

    const circuit = Circuit.from("compare_expiry")
    const proof = await circuit.prove(inputs, {
      recursive: true,
      useCli: true,
      circuitName: "compare_expiry",
    })

    const paramCommitment = getParameterCommitmentFromDisclosureProof(proof)
    const vkey = (await circuit.getVerificationKey({ evm: false })).vkeyFields
    const vkeyHash = `0x${(await poseidon2HashAsync(vkey.map((x) => BigInt(x)))).toString(16)}`

    await circuit.destroy()

    return {
      proof: proof.proof,
      publicInputs: proof.publicInputs,
      vkey,
      vkeyHash,
      paramCommitment,
    }
  }

  // Additional disclose_bytes variants with different field combinations

  async generateDiscloseProof2(): Promise<SubproofData> {
    console.log("Generating disclose proof 2 (gender, issuing_country)...")
    return this.generateDiscloseSubproof({
      gender: { disclose: true },
      issuing_country: { disclose: true },
    })
  }

  async generateDiscloseProof3(): Promise<SubproofData> {
    console.log("Generating disclose proof 3 (birthdate)...")
    return this.generateDiscloseSubproof({
      birthdate: { disclose: true },
    })
  }

  async generateDiscloseProof4(): Promise<SubproofData> {
    console.log("Generating disclose proof 4 (document_number)...")
    return this.generateDiscloseSubproof({
      document_number: { disclose: true },
    })
  }

  async generateDiscloseProof5(): Promise<SubproofData> {
    console.log("Generating disclose proof 5 (expiry_date)...")
    return this.generateDiscloseSubproof({
      expiry_date: { disclose: true },
    })
  }

  async generateDiscloseProof6(): Promise<SubproofData> {
    console.log("Generating disclose proof 6 (nationality)...")
    return this.generateDiscloseSubproof({
      nationality: { disclose: true },
    })
  }

  /**
   * Shared helper for generating disclose_bytes subproofs with different queries.
   */
  private async generateDiscloseSubproof(query: Query): Promise<SubproofData> {
    const discloseCircuit = Circuit.from("disclose_bytes")

    const inputs = await getDiscloseCircuitInputs(
      this.helper.passport as any,
      query,
      this.INTEGRITY_TO_DISCLOSURE_SALTS,
      0n,
      getServiceScopeHash("zkpassport.id"),
      getServiceSubscopeHash("starknet-test"),
      this.nowTimestamp,
    )
    if (!inputs) throw new Error("Unable to generate disclose circuit inputs")

    const proof = await discloseCircuit.prove(inputs, {
      recursive: true,
      useCli: true,
      circuitName: `disclose_bytes`,
    })

    const paramCommitment = getParameterCommitmentFromDisclosureProof(proof)
    const vkey = (await discloseCircuit.getVerificationKey({ evm: false })).vkeyFields
    const vkeyHash = `0x${(await poseidon2HashAsync(vkey.map((x) => BigInt(x)))).toString(16)}`

    await discloseCircuit.destroy()

    return {
      proof: proof.proof,
      publicInputs: proof.publicInputs,
      vkey,
      vkeyHash,
      paramCommitment,
    }
  }

  /**
   * Generate an outer circuit proof using ultra_keccak_zk_honk
   * (ZK enabled, keccak oracle hash) for Starknet/garaga verification.
   */
  async generateStarknetOuterProof(
    subproofData: SubproofData[],
    circuitName: string,
  ): Promise<{ proofBinaryPath: string; vkPath: string; publicInputsPath: string }> {
    console.log(`Generating Starknet outer proof for ${circuitName}...`)

    const circuit = Circuit.from(circuitName)

    // Build a custom circuit manifest from locally compiled VKey hashes.
    // This avoids depending on the static manifest which was generated with
    // a potentially different toolchain version.
    // Deduplicate hashes: the Merkle tree requires unique leaves, but multiple
    // subproofs can use the same circuit (e.g. multiple disclose_bytes variants).
    const allHashes = subproofData.map((s) => s.vkeyHash)
    const uniqueHashes = [...new Set(allHashes)]
    console.log(`  Building custom Merkle tree from ${uniqueHashes.length} unique VKey hashes (${allHashes.length} total subproofs):`)
    for (let i = 0; i < allHashes.length; i++) {
      console.log(`    Subproof ${i}: ${allHashes[i]}`)
    }

    const customRoot = await calculateCircuitRoot({ hashes: uniqueHashes })
    console.log(`  Custom circuit registry root: ${customRoot}`)

    // Build a minimal manifest with unique VKey hashes
    const circuitNames = [
      "csc_to_dsc", "dsc_to_id_data", "integrity",
      "disclose", "bind", "compare_age", "compare_birthdate", "compare_expiry",
      "disclose_2", "disclose_3", "disclose_4", "disclose_5", "disclose_6",
    ]
    const customManifest: any = {
      version: "local",
      root: customRoot,
      circuits: {} as Record<string, { hash: string; cid: string; size: string }>,
    }
    // Only add unique hashes to manifest (duplicates would collide on the same name)
    const seenHashes = new Set<string>()
    for (let i = 0; i < subproofData.length; i++) {
      if (seenHashes.has(subproofData[i].vkeyHash)) continue
      seenHashes.add(subproofData[i].vkeyHash)
      const name = circuitNames[i] ?? `subproof_${i}`
      customManifest.circuits[name] = {
        hash: subproofData[i].vkeyHash,
        cid: "",
        size: "0",
      }
    }

    const merkleProofs = await Promise.all(
      subproofData.map(async (s, idx) => {
        try {
          return await getCircuitMerkleProof(s.vkeyHash, customManifest)
        } catch (e) {
          console.error(`  Failed to find Merkle proof for subproof ${idx}, vkeyHash: ${s.vkeyHash}`)
          throw e
        }
      }),
    )

    const baseSubproofs = [this.subproofs.get(0)!, this.subproofs.get(1)!, this.subproofs.get(2)!]
    const disclosureSubproofs = subproofData.slice(3)

    const inputs = await getOuterCircuitInputs(
      {
        proof: baseSubproofs[0].proof,
        publicInputs: baseSubproofs[0].publicInputs,
        vkey: baseSubproofs[0].vkey,
        keyHash: baseSubproofs[0].vkeyHash,
        treeHashPath: merkleProofs[0].path,
        treeIndex: merkleProofs[0].index.toString(),
      },
      {
        proof: baseSubproofs[1].proof,
        publicInputs: baseSubproofs[1].publicInputs,
        vkey: baseSubproofs[1].vkey,
        keyHash: baseSubproofs[1].vkeyHash,
        treeHashPath: merkleProofs[1].path,
        treeIndex: merkleProofs[1].index.toString(),
      },
      {
        proof: baseSubproofs[2].proof,
        publicInputs: baseSubproofs[2].publicInputs,
        vkey: baseSubproofs[2].vkey,
        keyHash: baseSubproofs[2].vkeyHash,
        treeHashPath: merkleProofs[2].path,
        treeIndex: merkleProofs[2].index.toString(),
      },
      disclosureSubproofs.map((subproof, idx) => ({
        proof: subproof.proof,
        publicInputs: subproof.publicInputs,
        vkey: subproof.vkey,
        keyHash: subproof.vkeyHash,
        treeHashPath: merkleProofs[3 + idx].path,
        treeIndex: merkleProofs[3 + idx].index.toString(),
      })),
      customRoot,
    )

    // First, generate witness using nargo execute via the Circuit class
    await circuit.init(false)
    const witness = await circuit.solve(inputs, false)

    // Write witness and circuit to temp files
    const os = await import("os")
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "starknet-prover-"))
    const witnessPath = path.join(tempDir, "witness.gz")
    const circuitPath = path.join(tempDir, "circuit.json")
    const proofPath = path.join(tempDir, "proof")
    const vkeyDir = path.join(tempDir, "vk")

    fs.writeFileSync(witnessPath, witness)
    fs.writeFileSync(circuitPath, JSON.stringify((circuit as any).manifest))

    // Generate VK with keccak oracle hash (for starknet)
    console.log(`  Generating VK with keccak oracle hash...`)
    fs.mkdirSync(vkeyDir, { recursive: true })
    await execAsync(
      `bb write_vk --scheme ultra_honk --oracle_hash keccak -b "${circuitPath}" -o "${vkeyDir}"`,
      { cwd: tempDir },
    )
    const vkeyPath = path.join(vkeyDir, "vk")

    // Generate proof with keccak oracle hash and ZK ENABLED
    // This is the key difference from the EVM fixtures which use --disable_zk
    console.log(`  Generating proof with ultra_keccak_zk_honk (ZK enabled)...`)
    await execAsync(
      `bb prove --scheme ultra_honk --oracle_hash keccak -b "${circuitPath}" -w "${witnessPath}" -k "${vkeyPath}" -o "${tempDir}"`,
      { cwd: tempDir },
    )

    if (!fs.existsSync(proofPath)) {
      throw new Error(`Proof file was not created at ${proofPath}`)
    }

    const publicInputsPath = path.join(tempDir, "public_inputs")

    // Copy proof, public_inputs and VK to starknet-impl build directory
    const outputDir = path.join(STARKNET_IMPL_ROOT, "build", circuitName)
    fs.mkdirSync(outputDir, { recursive: true })

    const finalProofPath = path.join(outputDir, "proof")
    const finalPublicInputsPath = path.join(outputDir, "public_inputs")
    const finalVkPath = path.join(outputDir, "vk", "vk")

    fs.copyFileSync(proofPath, finalProofPath)
    if (fs.existsSync(publicInputsPath)) {
      fs.copyFileSync(publicInputsPath, finalPublicInputsPath)
      console.log(`  Public inputs saved to: ${finalPublicInputsPath}`)
    }
    fs.mkdirSync(path.join(outputDir, "vk"), { recursive: true })
    fs.copyFileSync(vkeyPath, finalVkPath)

    console.log(`  Proof saved to: ${finalProofPath}`)
    console.log(`  VK saved to: ${finalVkPath}`)

    // Clean up temp dir
    fs.rmSync(tempDir, { recursive: true, force: true })

    await circuit.destroy()

    return { proofBinaryPath: finalProofPath, vkPath: finalVkPath, publicInputsPath: finalPublicInputsPath }
  }

  /**
   * Generate garaga calldata using the garaga npm WASM module.
   * Replaces the Python CLI `garaga calldata` command.
   */
  async generateGaragaCalldata(
    circuitName: string,
    proofPath: string,
    vkPath: string,
    publicInputsPath?: string,
  ) {
    console.log(`Generating garaga calldata for ${circuitName} (npm WASM)...`)

    await garaga.init()

    const proofBytes = new Uint8Array(fs.readFileSync(proofPath))
    const vkBytes = new Uint8Array(fs.readFileSync(vkPath))
    const pubInputBytes = publicInputsPath && fs.existsSync(publicInputsPath)
      ? new Uint8Array(fs.readFileSync(publicInputsPath))
      : new Uint8Array()

    const rawCalldata = garaga.getZKHonkCallData(proofBytes, pubInputBytes, vkBytes)

    // Strip length prefix: garaga npm returns [length, ...data] but snforge expects raw values
    let calldata = rawCalldata
    if (calldata.length > 0 && calldata[0] === BigInt(calldata.length - 1)) {
      calldata = calldata.slice(1)
    }

    const testsDir = path.join(STARKNET_IMPL_ROOT, "tests")
    fs.mkdirSync(testsDir, { recursive: true })

    const calldataFile = path.join(testsDir, `${circuitName}_calldata.txt`)
    const lines = calldata.map((v: bigint) => "0x" + v.toString(16))
    fs.writeFileSync(calldataFile, lines.join("\n") + "\n")

    console.log(`  Calldata saved to: ${calldataFile} (${calldata.length} values)`)
  }

  async generate() {
    console.log("=== Generating Starknet proof fixtures for all outer counts ===")
    console.log(`Output directory: ${STARKNET_IMPL_ROOT}`)
    console.log("")

    await this.setupPassport()
    await this.generateBaseSubproofs()

    // Generate all disclosure subproofs
    console.log("")
    console.log("--- Generating disclosure subproofs ---")
    const disclose = await this.generateDiscloseProof()       // disclose_bytes: nationality, doc_type, fullname
    this.subproofs.set(3, disclose)
    const bind = await this.generateBindProof()                // bind
    const age = await this.generateAgeProof()                  // compare_age (gte: 18)
    const birthdate = await this.generateBirthdateProof()      // compare_birthdate (gte: 1980-01-01)
    const expiry = await this.generateExpiryProof()            // compare_expiry (gte: 2025-01-01)
    const disclose2 = await this.generateDiscloseProof2()      // disclose_bytes: gender, issuing_country
    const disclose3 = await this.generateDiscloseProof3()      // disclose_bytes: birthdate
    const disclose4 = await this.generateDiscloseProof4()      // disclose_bytes: document_number
    const disclose5 = await this.generateDiscloseProof5()      // disclose_bytes: expiry_date
    const disclose6 = await this.generateDiscloseProof6()      // disclose_bytes: nationality

    const base = [this.subproofs.get(0)!, this.subproofs.get(1)!, this.subproofs.get(2)!]

    // Pool of disclosure subproofs, added incrementally for each outer count
    // outer_count_N uses 3 base + (N-3) disclosure subproofs
    const disclosurePool = [
      disclose,   // 1st disclosure → outer_count_4 (4 total: 3 base + 1)
      bind,       // 2nd disclosure → outer_count_5 (5 total: 3 base + 2)
      age,        // 3rd disclosure → outer_count_6
      birthdate,  // 4th disclosure → outer_count_7
      expiry,     // 5th disclosure → outer_count_8
      disclose2,  // 6th disclosure → outer_count_9
      disclose3,  // 7th disclosure → outer_count_10
      disclose4,  // 8th disclosure → outer_count_11
      disclose5,  // 9th disclosure → outer_count_12
      disclose6,  // 10th disclosure → outer_count_13
    ]

    // Generate for each outer count (4 through 13)
    console.log("")
    console.log("--- Generating outer proofs and calldata ---")
    for (let count = 4; count <= 13; count++) {
      const needed = count - 3 // number of disclosure subproofs needed
      const subproofs = [...base, ...disclosurePool.slice(0, needed)]

      console.log("")
      console.log(`=== outer_count_${count} (${subproofs.length} subproofs: 3 base + ${needed} disclosure) ===`)

      const result = await this.generateStarknetOuterProof(subproofs, `outer_count_${count}`)
      await this.generateGaragaCalldata(
        `outer_count_${count}`,
        result.proofBinaryPath,
        result.vkPath,
        result.publicInputsPath,
      )
    }

    console.log("")
    console.log("=== Starknet proof fixtures generated successfully! ===")
    console.log("")
    console.log("Generated calldata for outer_count_4 through outer_count_13.")
    console.log("Run 'snforge test' in starknet-impl/ to verify all tests pass.")
  }
}

async function main() {
  try {
    const generator = new StarknetFixtureGenerator()
    await generator.generate()
  } catch (error) {
    console.error("Error generating Starknet fixtures:", error)
    process.exit(1)
  }
}

;(async () => {
  await main()
})()
