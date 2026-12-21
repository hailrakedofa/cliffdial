# Cliffdial

Cliffdial is an offline ERC-20 vesting schedule visualizer that separates linear accrual from one-time cliff unlocks. Review grant schedules, check what vests at an exact UTC second, and export an audit-friendly snapshot without connecting a wallet.

![Cliffdial's stacked vesting curve highlights the grouped July 1 cliff and timelock in the synthetic NOVA example.](docs/cliffdial.webp)

**Try it:** on July 1, 2026 at 00:00:00 UTC, the demo's core-team cliff and its reserve timelock vest **2,390,136.986301369863013698 NOVA** at once. Click that milestone and step one second back to see both grants still locked. The demo is fictional; the arithmetic uses whole raw token units.

## Quick start

1. Open [Cliffdial.html](Cliffdial.html) on GitHub and select **Download raw file**. Open the downloaded HTML in a modern browser. No install, server, or network connection is needed.
2. Try the demo or choose **New plan**. You can also **Import JSON** to load a [sample plan](docs/nova-plan.json) or any previously saved plan.
3. Select a milestone, scrub the curve, or enter a UTC timestamp. Download a **Snapshot JSON** or **Snapshot CSV** for that instant, or **Save plan JSON** to keep editing later.

Changes live in the current tab. Save the plan before closing or replacing it.

## Report vesting over a date range

Open **Period report** in the grant breakdown. It starts with the cursor’s UTC calendar month. Choose any inclusive start and end dates, or move the timeline cursor and choose **Use cursor month**. The report lists every grant, including grants with no releases in that window. Changing the dates does not move the timeline or change your plan.

For the demo, July 1–31, 2026 vests **2,798,368.131031829661966647 NOVA**: **2,390,136.986301369863013698** from accrued cliffs and timelocks, plus **408,231.144730459798952949** from linear accrual. Subtracting a snapshot taken *at* July 1 midnight would omit releases that already happened in that second.

The opening balance is measured one second **before** the first day, and the closing balance at **23:59:59 UTC** on the last day. Adjacent windows do not overlap. **Download period CSV** exports both boundaries, the token scale, and each grant’s opening, closing and release breakdown in exact raw units. Import raw columns as text in spreadsheets. Snapshot exports remain point-in-time.

## Three models, one timeline

| Model | At the cliff | After the cliff |
| --- | --- | --- |
| Accrued cliff | Releases the amount accrued since the original start timestamp | Linear from the original start |
| Delayed linear | Zero vested | Linear from the cliff timestamp |
| Timelock | Entire allocation vests at the configured timestamp | No further vesting |

The accrued-cliff model follows the fixed-allocation behavior of [OpenZeppelin VestingWalletCliff](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/finance/VestingWalletCliff.sol) on top of the default linear [VestingWallet](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/v5.4.0/contracts/finance/VestingWallet.sol). This is a comparison model, not a contract reader, a pro forma circulating-supply estimate, or a statement of what a beneficiary can claim. Cliff totals count discontinuities, not regular accrual in the same second. Next 24h is vested at cursor plus 86,400 seconds less vested at the cursor, so it excludes the jump already reflected at the selected instant.

## Bring your own plan

Use one token symbol and scale per plan, with 1–24 uniquely named grants. Dates must be `YYYY-MM-DD` at UTC midnight, or a UTC timestamp ending in `Z`. Supply `amount` as a decimal **string** in token units. Supported precisions are 0–36; individual and combined raw allocations must fit `uint256`. The plotting window supports up to 30 × 366 elapsed days.

```json
{
  "schema": "cliffdial/1",
  "name": "Example allocation",
  "symbol": "EXM",
  "decimals": 6,
  "grants": [{
    "label": "Contributors",
    "amount": "100000.125",
    "model": "accrued",
    "start": "2026-01-01",
    "cliff": "2026-07-01",
    "end": "2028-01-01"
  }]
}
```

Use `accrued`, `delayed`, or `timelock`. For a timelock, all three timestamp fields must be identical. For immediate linear vesting, set cliff equal to start. Invalid input does not replace the current plan.

JSON snapshots preserve every raw integer as a string. CSV also contains exact digits, but spreadsheet auto-detection can round long integers: import the `*_raw` columns as text. The curve and large headline figures are rounded for display. Inspect the grant breakdown or snapshot for exact amounts.

## Verify or rebuild

```sh
node --test
node build.mjs
node build.mjs --check
```

The browser test opens the standalone HTML with offline networking and needs Chromium, Python Playwright, and a local axe-core JavaScript file:

```sh
CHROMIUM=/path/to/chromium python test/browser.py ./Cliffdial.html --axe /path/to/axe.min.js
```

Verified in headless Chromium (desktop breakpoints, emulated touch, exact downloads), not physical mobile, Safari, or Firefox. No wallet, account, RPC endpoint, analytics, or third-party scripts. This app does not validate live contracts, changing deposits, actual releases, or revocations.

> Share: Cliffdial is a one-file token unlock and cliff calculator. Compare cohorts, scrub to an exact UTC second, and export a precise snapshot offline.
