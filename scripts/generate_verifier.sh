#!/usr/bin/env bash
set -euo pipefail

# Generate Starknet (Cairo) verifier contracts from Noir circuits using Garaga.
#
# Usage:
#   ./scripts/generate_verifier.sh <circuit_name> [--with-proof]
#
# Examples:
#   ./scripts/generate_verifier.sh outer_count_4
#   ./scripts/generate_verifier.sh outer_count_4 --with-proof
#
# Prerequisites: nargo, bb, garaga must be on PATH.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
CIRCUITS_ROOT="$(cd "$PROJECT_ROOT/../circuits" && pwd)"

CIRCUIT_NAME="${1:?Usage: $0 <circuit_name> [--with-proof]}"
WITH_PROOF="${2:-}"

# Map circuit name to directory path
# outer_count_N -> src/noir/bin/main/outer/count_N
if [[ "$CIRCUIT_NAME" =~ ^outer_count_([0-9]+)$ ]]; then
    COUNT="${BASH_REMATCH[1]}"
    CIRCUIT_DIR="$CIRCUITS_ROOT/src/noir/bin/main/outer/count_${COUNT}"
    NARGO_PACKAGE="outer_count_${COUNT}"
else
    echo "Error: Unsupported circuit name '$CIRCUIT_NAME'. Expected outer_count_N (N=4..13)."
    exit 1
fi

if [ ! -d "$CIRCUIT_DIR" ]; then
    echo "Error: Circuit directory not found: $CIRCUIT_DIR"
    exit 1
fi

echo "=== Generating Starknet verifier for $CIRCUIT_NAME ==="
echo "Circuit dir: $CIRCUIT_DIR"

# Step 1: Compile the circuit
echo ""
echo "--- Step 1: Compiling circuit with nargo ---"
(cd "$CIRCUITS_ROOT" && nargo build --package "$NARGO_PACKAGE")
echo "Build complete."

# The compiled output goes to target/
ACIR_DIR="$CIRCUITS_ROOT/target"
if [ ! -f "$ACIR_DIR/$NARGO_PACKAGE.json" ]; then
    echo "Error: Compiled circuit not found at $ACIR_DIR/$NARGO_PACKAGE.json"
    exit 1
fi

# Step 2: Generate verification key with bb
echo ""
echo "--- Step 2: Generating verification key with bb ---"
VK_DIR="$PROJECT_ROOT/build/$CIRCUIT_NAME"
mkdir -p "$VK_DIR"

bb write_vk \
    -b "$ACIR_DIR/$NARGO_PACKAGE.json" \
    -o "$VK_DIR/vk" \
    -s ultra_honk \
    --oracle_hash keccak

echo "VK written to $VK_DIR/vk"

# Step 3 (optional): Generate proof for test calldata
if [ "$WITH_PROOF" = "--with-proof" ]; then
    echo ""
    echo "--- Step 3: Generating proof with bb ---"

    PROVER_TOML="$CIRCUIT_DIR/Prover.toml"
    PROVER_MOCK_TOML="$CIRCUITS_ROOT/src/noir/bin/main/outer/Prover.mock.toml"

    if [ -f "$PROVER_TOML" ]; then
        INPUTS_TOML="$PROVER_TOML"
    elif [ -f "$PROVER_MOCK_TOML" ]; then
        INPUTS_TOML="$PROVER_MOCK_TOML"
    else
        echo "Error: No Prover.toml or Prover.mock.toml found"
        exit 1
    fi
    echo "Using inputs from: $INPUTS_TOML"

    # Execute the circuit to produce a witness
    (cd "$CIRCUITS_ROOT" && nargo execute --package "$NARGO_PACKAGE" --prover-name "$(basename "$INPUTS_TOML" .toml)")

    WITNESS_FILE="$ACIR_DIR/$NARGO_PACKAGE.gz"
    if [ ! -f "$WITNESS_FILE" ]; then
        echo "Error: Witness file not found at $WITNESS_FILE"
        exit 1
    fi

    # Generate the proof
    bb prove \
        -b "$ACIR_DIR/$NARGO_PACKAGE.json" \
        -w "$WITNESS_FILE" \
        -o "$VK_DIR/proof" \
        -s ultra_honk \
        --oracle_hash keccak

    echo "Proof written to $VK_DIR/proof"

    # Step 4: Generate test calldata with garaga
    echo ""
    echo "--- Step 4: Generating test calldata with garaga ---"
    mkdir -p "$PROJECT_ROOT/tests"

    garaga calldata \
        --system ultra_keccak_zk_honk \
        --vk "$VK_DIR/vk" \
        --proof "$VK_DIR/proof" \
        --format snforge \
        --output-path "$PROJECT_ROOT/tests"

    # Rename the generated calldata file
    if [ -f "$PROJECT_ROOT/tests/calldata.txt" ]; then
        mv "$PROJECT_ROOT/tests/calldata.txt" "$PROJECT_ROOT/tests/${CIRCUIT_NAME}_calldata.txt"
        echo "Calldata written to $PROJECT_ROOT/tests/${CIRCUIT_NAME}_calldata.txt"
    fi
fi

# Step 5: Generate Cairo verifier with garaga
echo ""
echo "--- Step 5: Generating Cairo verifier with garaga ---"
GARAGA_OUT="$PROJECT_ROOT/build/${CIRCUIT_NAME}_garaga"
mkdir -p "$GARAGA_OUT"

garaga gen \
    --system ultra_keccak_zk_honk \
    --vk "$VK_DIR/vk" \
    --project-name "$CIRCUIT_NAME" \
    --no-include-test-sample

echo "Garaga output in: $(pwd)/${CIRCUIT_NAME}"

# Step 6: Copy generated Cairo files into src/
echo ""
echo "--- Step 6: Copying generated files to src/ ---"

# garaga gen creates a directory named after the project in CWD
GARAGA_PROJECT_DIR="$(pwd)/$CIRCUIT_NAME"
if [ ! -d "$GARAGA_PROJECT_DIR" ]; then
    # Try looking in the garaga output dir
    GARAGA_PROJECT_DIR="$GARAGA_OUT/$CIRCUIT_NAME"
fi

GARAGA_SRC="$GARAGA_PROJECT_DIR/src"
if [ ! -d "$GARAGA_SRC" ]; then
    echo "Warning: Could not find garaga-generated src/ directory."
    echo "Looking for generated files..."
    find "$PROJECT_ROOT/build" -name "*.cairo" -newer "$VK_DIR/vk" 2>/dev/null || true
    find "$(pwd)" -maxdepth 3 -name "*.cairo" -newer "$VK_DIR/vk" 2>/dev/null || true
    echo ""
    echo "Please manually copy the generated .cairo files to $PROJECT_ROOT/src/"
    exit 0
fi

# Create submodule directory
DEST_DIR="$PROJECT_ROOT/src/$CIRCUIT_NAME"
mkdir -p "$DEST_DIR"

# Copy verifier files into submodule
cp "$GARAGA_SRC/honk_verifier.cairo" "$DEST_DIR/"
cp "$GARAGA_SRC/honk_verifier_circuits.cairo" "$DEST_DIR/"
cp "$GARAGA_SRC/honk_verifier_constants.cairo" "$DEST_DIR/"
echo "  Copied honk_verifier*.cairo to src/$CIRCUIT_NAME/"

# Rename contract module for unique declare() names
# Convert outer_count_N -> OuterCountNVerifier
CONTRACT_NAME="OuterCount${COUNT}Verifier"
sed -i '' "s/^mod UltraKeccakZKHonkVerifier/mod ${CONTRACT_NAME}/" "$DEST_DIR/honk_verifier.cairo"
echo "  Renamed contract to $CONTRACT_NAME"

# Create module file
cat > "$PROJECT_ROOT/src/${CIRCUIT_NAME}.cairo" << 'MODEOF'
pub mod honk_verifier;
pub mod honk_verifier_circuits;
pub mod honk_verifier_constants;
MODEOF
echo "  Created src/${CIRCUIT_NAME}.cairo module file"

# Clean up generated project directory
rm -rf "$GARAGA_PROJECT_DIR"

echo ""
echo "=== Done! Verifier files for $CIRCUIT_NAME are in $PROJECT_ROOT/src/$CIRCUIT_NAME/ ==="
