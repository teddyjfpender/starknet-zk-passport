export interface VerificationResult {
  success: boolean;
  transaction_hash?: string;
  error?: string;
}

export interface CalldataOptions {
  proof: Uint8Array;
  publicInputs: Uint8Array;
  vk: Uint8Array;
}

export interface VerifyOptions {
  calldata: bigint[];
  contractAddress: string;
  provider: import("starknet").RpcProvider;
  account?: import("starknet").Account;
}

export interface PipelineOptions {
  proofPath: string;
  publicInputsPath: string;
  vkPath: string;
  contractAddress: string;
  provider: import("starknet").RpcProvider;
  account?: import("starknet").Account;
}
