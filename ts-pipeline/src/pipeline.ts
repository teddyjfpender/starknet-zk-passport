import { RpcProvider, Account } from "starknet";
import { generateCalldataFromFiles } from "./calldata.js";
import { verifyProof } from "./verify.js";
import type { VerificationResult } from "./types.js";

/**
 * End-to-end pipeline: proof files -> calldata -> Starknet verification.
 */
export async function proofToStarknet(opts: {
  proofPath: string;
  publicInputsPath: string;
  vkPath: string;
  contractAddress: string;
  provider: RpcProvider;
  account?: Account;
}): Promise<VerificationResult> {
  const { proofPath, publicInputsPath, vkPath, contractAddress, provider, account } = opts;

  const calldata = await generateCalldataFromFiles(proofPath, publicInputsPath, vkPath);

  return verifyProof({
    calldata,
    contractAddress,
    provider,
    account,
  });
}
