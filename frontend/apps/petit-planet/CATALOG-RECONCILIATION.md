# December 11 handbook reconciliation

The owner's in-game counters are 202 plants, 269 creatures and 157 dishes.
Compare identities, not page counters. Harvest forms, growing plants and seeds
have different IDs; the harvest ID is used for crop specimens. Existing links
to the ten ordinary crops are retained, not counted twice. This browser also
retains established ingredient references and flowers even if a reference
lists fewer records. No new third-party artwork is redistributed in this batch.

* [Crop specimens](https://xbgd.pid.im/gardening/crops/) and the
  [plant table](https://qingyanghuabendan.github.io/xbgd-wiki/p06.html):
  match the harvest title and family to exactly one fruit ID. The current
  plant table contains 196 unique data rows despite its index reporting 202.
  Ordinary crop colors disagree between sources and stay neutral. Distinct
  small, unusual, oversized and king fruit records use explicit agreed grades.
* [Gathering](https://xbgd.pid.im/gathering/): match the exact name and class
  to the plant table. Exclude ambiguous same-name variants; a material with
  the same name as a living plant is not an identification. Presentation tier
  without an explicit quality field is not a grade.
* [Flower cards](https://xbgd.pid.im/gardening/flowers/): existing plant ID
  and cultivar match; artwork grades use the explicit item quality, not the
  bloom color. The two unillustrated zinnias retain their unknown grade.
* [Creature roster](https://xbgd.pid.im/creatures/page/all/) and
  [conditions](https://qingyanghuabendan.github.io/xbgd-wiki/p05.html):
  269 collection IDs among 322 cards; exclude the other 53 cards. The
  supplement records the accepted unique IDs, normalized fields and links.
  Check the archived and current normal collection cards, a uniquely matching
  name in the conditions table, and the recorded habitat. Prior documented
  time or quality disagreements remain pending. No lengths were inferred.
* [Cooking cards](https://xbgd.pid.im/cooking/): see RECIPE-AUDIT.md. The
  record-to-ID manifest excludes ingredient grade thresholds and proficiency.
* [Glen's profile](https://xbgd.pid.im/neighbors/3/) identifies the character
  and a portrait, but does not establish a reusable license for that image.
  Keep an explicit missing-portrait state rather than reuse art of another
  character or present the shop icon as a likeness.
