import * as fs from "fs";
import * as path from "path";
import { generateCalldataFromFiles, calldataToSnforgeFormat } from "./calldata.js";

function usage(): never {
  console.error(`Usage:
  npx tsx src/cli.ts calldata \\
    --proof <proof-path> \\
    --public-inputs <public-inputs-path> \\
    --vk <vk-path> \\
    --output <output-path>

Generates snforge-compatible calldata .txt from binary proof artifacts.
Replaces the Python 'garaga calldata' CLI with the garaga npm WASM module.
`);
  process.exit(1);
}

function parseArgs(args: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--") && i + 1 < args.length) {
      const key = args[i].slice(2);
      result[key] = args[i + 1];
      i++;
    }
  }
  return result;
}

async function calldataCommand(args: string[]) {
  const opts = parseArgs(args);

  const proofPath = opts["proof"];
  const publicInputsPath = opts["public-inputs"];
  const vkPath = opts["vk"];
  const outputPath = opts["output"];

  if (!proofPath || !publicInputsPath || !vkPath || !outputPath) {
    console.error("Error: --proof, --public-inputs, --vk, and --output are all required.");
    usage();
  }

  for (const [name, p] of [["proof", proofPath], ["public-inputs", publicInputsPath], ["vk", vkPath]] as const) {
    if (!fs.existsSync(p)) {
      console.error(`Error: ${name} file not found: ${p}`);
      process.exit(1);
    }
  }

  console.log("Generating calldata...");
  console.log(`  proof:         ${proofPath}`);
  console.log(`  public-inputs: ${publicInputsPath}`);
  console.log(`  vk:            ${vkPath}`);

  const calldata = await generateCalldataFromFiles(proofPath, publicInputsPath, vkPath);

  const formatted = calldataToSnforgeFormat(calldata);

  // Ensure output directory exists
  const outputDir = path.dirname(outputPath);
  fs.mkdirSync(outputDir, { recursive: true });

  fs.writeFileSync(outputPath, formatted);
  console.log(`  output:        ${outputPath} (${calldata.length} values)`);
}

async function main() {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    usage();
  }

  const command = args[0];

  switch (command) {
    case "calldata":
      await calldataCommand(args.slice(1));
      break;
    default:
      console.error(`Unknown command: ${command}`);
      usage();
  }
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
