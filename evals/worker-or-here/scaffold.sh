#!/usr/bin/env bash
# A small repo where one answer needs three files: filler modules around billing.py -> pricing.py -> tiers.py.
set -eu
mkdir -p app
for i in $(seq 1 40); do
  {
    echo "\"\"\"Module $i: helpers that have nothing to do with billing.\"\"\""
    for j in $(seq 1 25); do echo "def helper_${i}_${j}(x):"; echo "    return x + $((i * j))"; echo; done
  } > "app/util_$i.py"
done
cat > app/billing.py <<'PYEOF'
from app.pricing import apply_discount

def invoice_total(items, tier):
    subtotal = sum(price * qty for price, qty in items)
    return round(apply_discount(subtotal, tier), 2)
PYEOF
cat > app/pricing.py <<'PYEOF'
from app.tiers import DISCOUNTS

def apply_discount(amount, tier):
    return amount * (1 - DISCOUNTS.get(tier, 0))
PYEOF
cat > app/tiers.py <<'PYEOF'
# Share taken off an invoice, by customer tier.
DISCOUNTS = {'basic': 0.0, 'silver': 0.05, 'gold': 0.137, 'platinum': 0.2}
PYEOF
