import { RpcProvider, Account, CallData } from "starknet";
import type { VerificationResult } from "./types.js";

// Minimal ABI for IUltraKeccakZKHonkVerifier
const VERIFIER_ABI = [
  {
    type: "function",
    name: "verify_ultra_keccak_zk_honk_proof",
    inputs: [
      {
        name: "full_proof_with_hints",
        type: "core::array::Span::<core::felt252>",
      },
    ],
    outputs: [
      {
        type: "core::option::Option::<core::array::Span::<core::felt252>>",
      },
    ],
    state_mutability: "view",
  },
] as const;

/**
 * Returns the verifier contract ABI.
 */
export function getVerifierABI() {
  return VERIFIER_ABI;
}

/**
 * Verify a proof on Starknet by calling the verifier contract.
 *
 * If `account` is provided, sends a transaction (invoke).
 * Otherwise, uses library_call (read-only, no gas cost).
 */
export async function verifyProof(opts: {
  calldata: bigint[];
  contractAddress: string;
  provider: RpcProvider;
  account?: Account;
}): Promise<VerificationResult> {
  const { calldata, contractAddress, provider, account } = opts;

  try {
    if (account) {
      // Send transaction
      const result = await account.execute({
        contractAddress,
        entrypoint: "verify_ultra_keccak_zk_honk_proof",
        calldata: CallData.compile({ full_proof_with_hints: calldata }),
      });

      return {
        success: true,
        transaction_hash: result.transaction_hash,
      };
    } else {
      // Read-only call
      const result = await provider.callContract({
        contractAddress,
        entrypoint: "verify_ultra_keccak_zk_honk_proof",
        calldata: CallData.compile({ full_proof_with_hints: calldata }),
      });

      // Result[0] will be 0 for Some (success) or 1 for None (failure)
      const success = result[0] === "0x0" || result[0] === "0";

      return { success };
    }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
