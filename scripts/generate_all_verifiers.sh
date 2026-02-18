#!/usr/bin/env bash
set -euo pipefail

# Generate Starknet verifier contracts for all outer circuits.
#
# Usage:
#   ./scripts/generate_all_verifiers.sh [--with-proof]

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WITH_PROOF="${1:-}"

CIRCUITS=(4 5 6 7 8 9 10 11 12 13)

for COUNT in "${CIRCUITS[@]}"; do
    echo ""
    echo "============================================"
    echo "  Processing outer_count_${COUNT}"
    echo "============================================"
    "$SCRIPT_DIR/generate_verifier.sh" "outer_count_${COUNT}" "$WITH_PROOF"
done

echo ""
echo "=== All verifiers generated successfully! ==="
