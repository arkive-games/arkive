# GMZZ rating modes

The calculator scores the two loadouts independently. The ledger compares what
is actually equipped; a piece tooltip compares the **same piece** in both
modes. Benchmarks grade the resulting points, never act as multipliers.

## Inputs

The original fields in a character or draft are the Adventure picks.
Competitive overrides only item IDs, suit choice, deployed puppet IDs, carried
skills and the selected connection relation. A missing override inherits the
old pick; an explicit null means empty or automatic. Snapshot the other pick
before changing either mode. A tab switch is a read, not a character edit.

Both views read one roster (levels, stars and unlocked slots), one progression
and one set of upgrades per equipment slot. A four-affix piece cannot consume
or erase the fifth affix of a five-affix piece. Losing ownership removes the
corresponding picks in both views.

## Scoring audit

Prefer the exported common mark plus the signed bonus for the selected mode,
including explicit zero. Apply these before weighting, scaling and flooring.
Suit tables instead supply final scores per effect and gear level.

| Species | Source of a difference for identical progression |
| --- | --- |
| 1–3: level, talents, pathway skill | Same formulas and inputs in both views. |
| 4–5: artifact grade and resonance | The published ladders are shared. Use explicit bonuses when present. |
| 6: material words | Monster vs. pathway words, then the knowledge coefficient. |
| 7, 9: puppet and connection skills | Same skill formulas, different carried choices and relations. See [skill calibration](gmzz-skill-scores.md). |
| 8: puppet attributes | Specialist marks at the shared level, then each lineup's deploy rates. Truncate the sum once. |
| 10: research | Shared rank from connection stars, plus its mode-specific percentages. |
| 11, 14: base equipment and suit | Stats and effects of the selected pieces. Both specialist families may occur on one item. |
| 12–13: reforge and enhancement | Shared slot inputs. Respect the worn item's affix limit and any explicit rung or threshold bonuses. |
| 15: mutation imprint | Separate user inputs, not derived from the material words. |

## Compatibility estimates

The first split catalog (data-gmzz build 2423112) omitted the separate mark
columns. The page discloses estimates; these are not server readings. To
reproduce the comparison, match IDs between data-gmzz commits `23153c9`
(build 2307645) and `0fbc315` (build 2423112):

- For puppets, join attributes by stat key. Fourteen ladders retained all
  50 values but lost all marks. Their old steps were 20 per level for the
  430-point ladders and 16 for the 344-point ladders. Count monster stats
  in Adventure and pathway stats in Competitive.
- For research, sum the corresponding suppression and resistance fractions.
  An estimated 1,000 points per 0.0208 reproduces both rank 17, 19, 21 and
  22 benchmark pairs, including 23,457 vs. 23,073 at rank 17.
- For equipment, compare the old mark minus the new common mark against the
  applicable specialist stat, not the item tag. A rate near 2.6193 fits the
  256 overlapping specialist pieces to within one point each. This is not
  an error bound on new items. Use the client suit level steps from build
  2456593 at levels 70–78, where the old linear formulas no longer hold.
- For the 272 zero-mark material words, the nine saturation rungs reproduce
  all 246 overlapping word IDs. The other 26 use the same stat values and
  saturations. Each physical or magical pathway word has half the monster
  word's mark, rounded down.

An equal score is valid for a shared stat, mirrored loadouts or a rank with
equal bonuses. Do not impose a global PvP discount or infer points from
expected or maximum scores.
