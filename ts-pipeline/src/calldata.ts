import * as garaga from "garaga";
import * as fs from "fs";

let initialized = false;

async function ensureInit(): Promise<void> {
  if (!initialized) {
    await garaga.init();
    initialized = true;
  }
}

/**
 * Generate Starknet calldata from binary proof artifacts.
 * Returns an array of bigints ready to pass to a garaga verifier contract.
 */
export async function generateCalldata(
  proof: Uint8Array,
  publicInputs: Uint8Array,
  vk: Uint8Array,
): Promise<bigint[]> {
  await ensureInit();
  return garaga.getZKHonkCallData(proof, publicInputs, vk);
}

/**
 * Generate calldata from file paths (Node.js only).
 */
export async function generateCalldataFromFiles(
  proofPath: string,
  publicInputsPath: string,
  vkPath: string,
): Promise<bigint[]> {
  const proof = new Uint8Array(fs.readFileSync(proofPath));
  const publicInputs = new Uint8Array(fs.readFileSync(publicInputsPath));
  const vk = new Uint8Array(fs.readFileSync(vkPath));
  return generateCalldata(proof, publicInputs, vk);
}

/**
 * Format calldata as snforge-compatible .txt file content.
 * Each value is a hex line: "0x..." per value.
 *
 * The garaga npm `getZKHonkCallData()` returns calldata with a length prefix
 * (first element = number of remaining elements). snforge's `read_txt` expects
 * raw values without this prefix, so we strip it.
 */
export function calldataToSnforgeFormat(calldata: bigint[]): string {
  // Strip length prefix: first element equals the count of remaining elements
  let data = calldata;
  if (data.length > 0 && data[0] === BigInt(data.length - 1)) {
    data = data.slice(1);
  }
  return data.map((v) => "0x" + v.toString(16)).join("\n") + "\n";
}
