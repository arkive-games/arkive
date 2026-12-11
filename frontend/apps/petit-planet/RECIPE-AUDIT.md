# Cooking source reconciliation

## Artwork backgrounds

Fact labels and icons use neutral foreground and surface tokens in either theme. An
artwork tint describes the depicted item, not an ingredient requirement, food group,
appliance, difficulty, or habitat. Cards and details use the same rule.

For dishes, match the finished-dish grade to the cooking notebook card's explicit
quality by numeric item ID. The recipe key to ID matches are in the audit table
below or the numeric icon keys. The current reconciliation is recorded in
`src/dish-evidence.json`: 157 routes map to 157 distinct cooking IDs.
White is not a finished-dish grade. Blue replacements for the old white
labels match explicit grade fields on the same numeric cards, not the recipe
difficulty, ingredient thresholds, or a blanket white-to-blue conversion.
The archived and current notebook agree; the owner's game capture also shows
the blue Steamed Seafood frame. Granny's Veggie Fried Rice (`2110062`, purple,
+110 stamina) and Field & Orchard Salad (`2110033`, blue, +60 stamina) were
subsequently reconciled against release client data (`xbgd.pid.im` and
`mumu-petitplanet.com`), bringing all 157 dishes to corroborated blue, purple,
or gold output grades with zero white or unresolved tiers.
Kabuto Rice Bun's purple grade is independent of its owner-confirmed +80 stamina.

For creatures, the catalog's 205 explicit quality fields matched the same
numeric IDs and grades in the archived [creature notebook](https://xbgd.pid.im/creatures/).
The six additional coastal cards have individual grade evidence in CATALOG-SOURCES.txt.
See CATALOG-RECONCILIATION.md for additional creatures and ID-matched plant
grades. Plant color names and the color of the illustration are not grade data.

Checked December 7, 2026. The [notebook](https://xbgd.pid.im/cooking/) identifies its data version as 1.0.0-f42ad0a21234. Its 166 unique detail links identify records, not independently learned recipes. Compared every record against the original 49, the [release cooking tables](https://qingyanghuabendan.github.io/xbgd-wiki/p04.html) and the [dish index](https://qingyanghuabendan.github.io/xbgd-wiki/p07.html). The latter has 125 named rows, all labelled as obtained by cooking; its homepage counter differs. The English [Dish wiki](https://petitplanet.wiki/Dish) returned a Cloudflare interstitial on this check and was not used to approve new entries. This is not an exhaustive list of playable content.

An addition requires a named fixed formula, appliance and corroborating cooking acquisition, category and difficulty. Where the cooking table supplies a formula, the unordered ingredient groups and appliance must agree. Ingredient quality thresholds and bilingual labels follow the notebook; recorded effects for new dishes are names only. A craftable dish does not establish a separately unlockable recipe, a vendor, an event date or an unlock condition. Existing rows retain their previously published evidence; matching their identities is not re-verification of every field. The subsequent [icon audit](RECIPE-ICON-SOURCES.md) identifies the matching game-item illustrations for these records.

The notebook's separate food panel lists five fruits and expired food, not six additional recipes. The four mysterious results have no verified fixed formula; they are not asserted to be impossible to produce. The eight Miracle Feast outcomes are chance products, not eight independent unlocks. The nine mixed dishes are three quality tiers in each of three free-cooking families. Event and secret records without corroboration remain out. No independently verified non-craftable dish is counted as a recipe.

Original: 49. Added on Dec 7: 44 (total 93). Added on Dec 10: 64 (final total: 157, matching the full in-game Omnipedia dish collection counter).

### December 10 slot, acquisition, and full 157-dish expansion review

- **Slot-level purple thresholds (6 dishes):** Verified against `https://xbgd.pid.im/cooking/` (`1.0.0-fd3d9de7db80`) and the release cooking table (`p04.html`): `Carrot & Meat Stew` (`2110077`) requires purple carrot + meat; `Cloud-Froth Wheat Milk` (`2110104`) requires purple grain + milk; `Four Seasons Soup` (`2110504`) requires purple fruit + vegetable; `Chilled Fruit Noodles` (`2110503`) requires fruit + purple wheat; `Seafood Combo Noodle Soup` (`2110501`) requires purple seafood + wheat; `Fruit-Infused Fish Stew` (`2110049`) requires fruit + purple fish and uses the updated Chinese spelling while retaining its legacy spelling as a search alias.
- **Full 157 in-game collection reconciliation:** The live notebook (`1.0.0-fd3d9de7db80`) exposes the exact 157 Omnipedia dish IDs (`data-hub-category="cooking" data-total="157"`), and the updated release cooking guide (`p04.html`) confirms 157 craftable dishes. All 93 previously published entries belong to that 157-ID set. The remaining 64 entries were audited individually via their live detail pages (`https://xbgd.pid.im/cooking/<id>/`), `p04.html`, and `p07.html`, and imported with verified 128x128 standalone PNG icons (`RECIPE-ICON-SOURCES.md`):
  - 42 standard/signature/banquet fixed-formula dishes;
  - 9 free-cooking Medley (`Homestyle` / `Rare` / `Dreamy` across Claypot, Blend, and Mixed Grill);
  - 8 `Miracle Feast` chance-outcome dishes (`2140020`–`2140027`, one per dish category, `any` cookware, +180 stamina);
  - 5 Season of Snowfall (`2110070`–`2110073`, `2110340`) secret dishes;
  - 4 neighbor-related secret dishes (`2110060` Glistening Fruit Pie, `2110110` Tidal Wave Yogurt, `2110098` Pandan Peach Bun, `2110099` Blueberry Peach Bun).
- **Excluded 9 non-collection notebook entries:** 4 birthday cakes (`2110337`–`2110339`, `2110341`), 4 Mysterious failed-cooking outcomes (`2140000`, `2140001`, `2140003`, `2140004`), and duplicate `2140101` Grain Porridge.
- **Documented source discrepancies (client data in `xbgd.pid.im` used as primary):**
  - `2110048` Floral Melon Pie and `2110051` Dreamy Shellfish & Seafood Platter: client data specifies `oven`, whereas `p04.html` lists `pot`.
  - `2110328` Dreamy Strawberry Shortcake: client data specifies `egg + milk + wheat + gold strawberry` (+170 stamina), whereas `p04.html` lists `strawberry + wheat + milk + milk` (+130 stamina).
  - Medley stamina (`2110064`/`2110066`/`2140010`–`2140014`): client data uses uniform 30/50/110 tiers, whereas `p04.html` lists 40/45/60/70/100.
  - `2110050`, `2110306`, `2110314`, `2110078`: minor category/difficulty differences in `p07.html`; `p04.html` agrees with client data.
  - `2110118` (`Orchard Party No. 1`): English title is blank in `xbgd.pid.im`; cross-checked against public English guides (`gameta.gg`, `insider-gaming.com`).
  - `Granny's Veggie Fried Rice` (`2110062`) and `Waffle Fruit Tea` (`2110069`) retain prior documented values pending direct in-game screenshot verification.

| Detail | Notebook English label | Disposition | Evidence or reason |
| --- | --- | --- | --- |
| [2110024](https://xbgd.pid.im/cooking/2110024/) | Blissful Floral & Fruit Tea | existing | floralTea |
| [2110025](https://xbgd.pid.im/cooking/2110025/) | Chromabloom Melon Tea | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110026](https://xbgd.pid.im/cooking/2110026/) | Aromatic Fruit Tea | existing | aromaticTea |
| [2110027](https://xbgd.pid.im/cooking/2110027/) | Catch of the Day Soup | existing | fishSoup |
| [2110028](https://xbgd.pid.im/cooking/2110028/) | Steamed Seafood | existing | steamedSeafood |
| [2110029](https://xbgd.pid.im/cooking/2110029/) | Veggie Stir-Fry | existing | stirVeg |
| [2110030](https://xbgd.pid.im/cooking/2110030/) | Grain Porridge | existing | grainCongee |
| [2110031](https://xbgd.pid.im/cooking/2110031/) | Seabreeze Lobster Stew | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110032](https://xbgd.pid.im/cooking/2110032/) | Tomato Lobster Bisque | existing | tomatoLobster |
| [2110033](https://xbgd.pid.im/cooking/2110033/) | Field & Orchard Salad | existing | rainbowSalad |
| [2110034](https://xbgd.pid.im/cooking/2110034/) | Country-Style Congee | existing | countryCongee |
| [2110035](https://xbgd.pid.im/cooking/2110035/) | Jumbo Fish Temaki | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110036](https://xbgd.pid.im/cooking/2110036/) | Crab & Clam Stir-Fry | existing | crabStirFry |
| [2110037](https://xbgd.pid.im/cooking/2110037/) | Full Sail Shrimp & Fish Soup | existing | fishShrimpSoup |
| [2110038](https://xbgd.pid.im/cooking/2110038/) | Dreamy Coast Seafood Feast | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110039](https://xbgd.pid.im/cooking/2110039/) | Shellfish Congee | existing | shellfishCongee |
| [2110040](https://xbgd.pid.im/cooking/2110040/) | Urchin Shell Steamed Egg | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110041](https://xbgd.pid.im/cooking/2110041/) | Mushroom & Fish Broth | existing | mushroomBroth |
| [2110042](https://xbgd.pid.im/cooking/2110042/) | Seafood Congee | existing | seafoodCongee |
| [2110043](https://xbgd.pid.im/cooking/2110043/) | Hearty Mixed Stew | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110044](https://xbgd.pid.im/cooking/2110044/) | Rainbow Fruit Rice Bowl | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110045](https://xbgd.pid.im/cooking/2110045/) | Crystal Fish Rice | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110046](https://xbgd.pid.im/cooking/2110046/) | Tomato Braised Fish | existing | fishTomato |
| [2110047](https://xbgd.pid.im/cooking/2110047/) | Dreamy Garden's Bounty Feast | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110048](https://xbgd.pid.im/cooking/2110048/) | Floral Melon Pie | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110049](https://xbgd.pid.im/cooking/2110049/) | Fruit-Infused Fish Stew | existing | fruitFish |
| [2110050](https://xbgd.pid.im/cooking/2110050/) | Dreamy Ruby & Emerald Fish Feast | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110051](https://xbgd.pid.im/cooking/2110051/) | Dreamy Shellfish & Seafood Platter | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110052](https://xbgd.pid.im/cooking/2110052/) | Simmered Fish and Bamboo Soup | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110053](https://xbgd.pid.im/cooking/2110053/) | Shrimp & Fish Tempura | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110054](https://xbgd.pid.im/cooking/2110054/) | Rare Crab & Spring Bamboo Broth | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110055](https://xbgd.pid.im/cooking/2110055/) | Dreamy Fish Trio | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110056](https://xbgd.pid.im/cooking/2110056/) | Bamboo Apple Slushie | existing | slushie |
| [2110057](https://xbgd.pid.im/cooking/2110057/) | Kabuto Rice Bun | existing | beetleBun |
| [2110058](https://xbgd.pid.im/cooking/2110058/) | BBQ Meatshrooms | existing | mushroomBbq |
| [2110059](https://xbgd.pid.im/cooking/2110059/) | Caterpillar Fungus Herbal Remedy | existing | cordycepsStew |
| [2110060](https://xbgd.pid.im/cooking/2110060/) | Glistening Fruit Pie | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110061](https://xbgd.pid.im/cooking/2110061/) | Tomato & Bamboo Shoot Borscht | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110062](https://xbgd.pid.im/cooking/2110062/) | Granny's Veggie Fried Rice | existing | grandmasRice |
| [2110063](https://xbgd.pid.im/cooking/2110063/) | Dreamy Fresh-Catch Sushi | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110064](https://xbgd.pid.im/cooking/2110064/) | Homestyle Claypot Medley | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2110065](https://xbgd.pid.im/cooking/2110065/) | Mushroom Soup | existing | mushroomSoup |
| [2110066](https://xbgd.pid.im/cooking/2110066/) | Rare Claypot Medley | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2110067](https://xbgd.pid.im/cooking/2110067/) | Dreamy Claypot Medley | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2110068](https://xbgd.pid.im/cooking/2110068/) | Carapulcra Stew | existing | carapulcra |
| [2110069](https://xbgd.pid.im/cooking/2110069/) | Waffle Fruit Tea | existing | waffleTea |
| [2110070](https://xbgd.pid.im/cooking/2110070/) | Spring Revel Dumplings | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110071](https://xbgd.pid.im/cooking/2110071/) | Spring Revel Tangyuan | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110072](https://xbgd.pid.im/cooking/2110072/) | Baa-rilliant Cake | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110073](https://xbgd.pid.im/cooking/2110073/) | Net Fortune Braised Fish | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110074](https://xbgd.pid.im/cooking/2110074/) | Pineapple Risotto | existing | pineappleRice |
| [2110075](https://xbgd.pid.im/cooking/2110075/) | Di San Xian | existing | disanxian |
| [2110076](https://xbgd.pid.im/cooking/2110076/) | Sea Urchin Lobster Bisque | existing | lobsterBisque |
| [2110077](https://xbgd.pid.im/cooking/2110077/) | Carrot & Meat Stew | existing | carrotStew |
| [2110078](https://xbgd.pid.im/cooking/2110078/) | Spicy Smashatouille Rice | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110079](https://xbgd.pid.im/cooking/2110079/) | Golden Jade Salad | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110080](https://xbgd.pid.im/cooking/2110080/) | Pitaya Berry Bowl | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110081](https://xbgd.pid.im/cooking/2110081/) | Dreamy Urchin Jungle Feast | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110082](https://xbgd.pid.im/cooking/2110082/) | Dreamy Carrot Borscht | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110083](https://xbgd.pid.im/cooking/2110083/) | Dreamy Eggplant Meatball Feast | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110084](https://xbgd.pid.im/cooking/2110084/) | Dreamy Golden Fried Rice | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110085](https://xbgd.pid.im/cooking/2110085/) | Dreamy Cabbage Spring Rolls | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110086](https://xbgd.pid.im/cooking/2110086/) | Dreamy Volcano Seafood Rice | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110087](https://xbgd.pid.im/cooking/2110087/) | Dreamy All-in-One Taco | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110088](https://xbgd.pid.im/cooking/2110088/) | Dreamy Light Salad | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110089](https://xbgd.pid.im/cooking/2110089/) | Dreamy Chili-Garlic Crab Pot | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110090](https://xbgd.pid.im/cooking/2110090/) | Chakalaka Clam Chowder | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110091](https://xbgd.pid.im/cooking/2110091/) | Steamed Eggs with Meat Patty | existing | porkEgg |
| [2110092](https://xbgd.pid.im/cooking/2110092/) | Spicy Salsa Wrap | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110093](https://xbgd.pid.im/cooking/2110093/) | Mount Veggie Mash | existing | vegMash |
| [2110094](https://xbgd.pid.im/cooking/2110094/) | Forager's Salad | existing | gardenSalad |
| [2110095](https://xbgd.pid.im/cooking/2110095/) | Mille-Feuille Cabbage Pot | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110096](https://xbgd.pid.im/cooking/2110096/) | Fruity Seafood Laksa | existing | fruitSeafood |
| [2110097](https://xbgd.pid.im/cooking/2110097/) | Citrus Peach Bun | existing | citrusBun |
| [2110098](https://xbgd.pid.im/cooking/2110098/) | Pandan Peach Bun | unconfirmed | Secret outcome: independent availability or unlock not confirmed. |
| [2110099](https://xbgd.pid.im/cooking/2110099/) | Blueberry Peach Bun | unconfirmed | Secret outcome: independent availability or unlock not confirmed. |
| [2110100](https://xbgd.pid.im/cooking/2110100/) | Dazzling Juice | existing | fruitJuice |
| [2110101](https://xbgd.pid.im/cooking/2110101/) | Fruity Wheat Milk | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110102](https://xbgd.pid.im/cooking/2110102/) | Tranquil Fruity Rice Brew | existing | fruitGrainDrink |
| [2110103](https://xbgd.pid.im/cooking/2110103/) | Fruit & Veggie Juice | existing | greenJuice |
| [2110104](https://xbgd.pid.im/cooking/2110104/) | Cloud-Froth Wheat Milk | existing | grainMilk |
| [2110105](https://xbgd.pid.im/cooking/2110105/) | Hexian Rice & Wheat Milk | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110106](https://xbgd.pid.im/cooking/2110106/) | Prime Veggie Wheat Blend | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110107](https://xbgd.pid.im/cooking/2110107/) | Hexian Fruity Rice Drink | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110108](https://xbgd.pid.im/cooking/2110108/) | Veggie Rice Yogurt | existing | vegRiceDrink |
| [2110109](https://xbgd.pid.im/cooking/2110109/) | Vibrant Veggie Juice | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110110](https://xbgd.pid.im/cooking/2110110/) | Tidal Wave Yogurt | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110111](https://xbgd.pid.im/cooking/2110111/) | Hexian Fruit Blend | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110112](https://xbgd.pid.im/cooking/2110112/) | Floral Fruit Claypot Milk | existing | floralMilk |
| [2110113](https://xbgd.pid.im/cooking/2110113/) | Dragon Fruit & Mango Yogurt | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110114](https://xbgd.pid.im/cooking/2110114/) | Pinecarrot Blaze | existing | pineappleJuice |
| [2110115](https://xbgd.pid.im/cooking/2110115/) | Berry Bloom Milk | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110116](https://xbgd.pid.im/cooking/2110116/) | Dreamy Passionfruit Splash | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110117](https://xbgd.pid.im/cooking/2110117/) | Dreamy Melonberry Juice | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110118](https://xbgd.pid.im/cooking/2110118/) | (English name unavailable) | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110119](https://xbgd.pid.im/cooking/2110119/) | Taffean Fruit Blend | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110300](https://xbgd.pid.im/cooking/2110300/) | Fruit-Crusted Baked Fish | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110301](https://xbgd.pid.im/cooking/2110301/) | Seared Seafood Platter | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110302](https://xbgd.pid.im/cooking/2110302/) | Pineapple Fish Skewers | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110303](https://xbgd.pid.im/cooking/2110303/) | Fried Fish & Tomato Pizza | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110304](https://xbgd.pid.im/cooking/2110304/) | Fish Baked Clay Pot Rice | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110305](https://xbgd.pid.im/cooking/2110305/) | Grilled Fish & Veggies | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110306](https://xbgd.pid.im/cooking/2110306/) | Dreamy Grilled Shrimp with Fruit | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110307](https://xbgd.pid.im/cooking/2110307/) | Seaside Skewers | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110308](https://xbgd.pid.im/cooking/2110308/) | Ocean Breeze Pizza | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110309](https://xbgd.pid.im/cooking/2110309/) | Seafood Clay Pot Rice | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110310](https://xbgd.pid.im/cooking/2110310/) | Dreamy Miracle Garlic Lobster | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110311](https://xbgd.pid.im/cooking/2110311/) | Sizzling Mixed Fruit Skewers | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110312](https://xbgd.pid.im/cooking/2110312/) | Strawberry Shortcake | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110313](https://xbgd.pid.im/cooking/2110313/) | Fruity Rice Cake Trio | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110314](https://xbgd.pid.im/cooking/2110314/) | Mushroom, Fruit & Veggie Skewers | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110315](https://xbgd.pid.im/cooking/2110315/) | Wheat Cake | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110316](https://xbgd.pid.im/cooking/2110316/) | Steamed Rice Cake | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110317](https://xbgd.pid.im/cooking/2110317/) | Garden Fresh Pizza | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110318](https://xbgd.pid.im/cooking/2110318/) | Baked Rice Pudding | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110319](https://xbgd.pid.im/cooking/2110319/) | Tricolor Veggie Rice Bake | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110320](https://xbgd.pid.im/cooking/2110320/) | Seasonal Veggie BBQ Party | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110321](https://xbgd.pid.im/cooking/2110321/) | Campfire-Grilled Fish | existing | campFish |
| [2110322](https://xbgd.pid.im/cooking/2110322/) | Cloudlet Cookies | existing | cloudCookies |
| [2110323](https://xbgd.pid.im/cooking/2110323/) | Fruit Fiesta Donut | existing | donut |
| [2110324](https://xbgd.pid.im/cooking/2110324/) | Tomato Potato Cakes | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110325](https://xbgd.pid.im/cooking/2110325/) | Fruity Popcorn | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110326](https://xbgd.pid.im/cooking/2110326/) | Crimson Tassel Peach Bun | existing | crimsonBun |
| [2110327](https://xbgd.pid.im/cooking/2110327/) | Blueberry Souffle | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110328](https://xbgd.pid.im/cooking/2110328/) | Dreamy Strawberry Shortcake | unconfirmed | Conflicting station or ingredient multisets in p04 and notebook. |
| [2110329](https://xbgd.pid.im/cooking/2110329/) | Dreamy Cottage Pie | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110330](https://xbgd.pid.im/cooking/2110330/) | Dreamy Pineapple Lava Tart | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110331](https://xbgd.pid.im/cooking/2110331/) | Dreamy Dragon Lava Cake | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110332](https://xbgd.pid.im/cooking/2110332/) | Dreamy Wheatstack Burger | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110333](https://xbgd.pid.im/cooking/2110333/) | Dreamy Minced Garlic Seafood Platter | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110334](https://xbgd.pid.im/cooking/2110334/) | Dreamy Stargazy Blueberry Pie | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110335](https://xbgd.pid.im/cooking/2110335/) | Crispy Stuffed Eggplant | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110336](https://xbgd.pid.im/cooking/2110336/) | Cream Cheese Garlic Bun | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110340](https://xbgd.pid.im/cooking/2110340/) | Gingerbread Cookie | unconfirmed | No matched cooking acquisition in release dish index. |
| [2110500](https://xbgd.pid.im/cooking/2110500/) | Hearty Fish & Veggie Ramen | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110501](https://xbgd.pid.im/cooking/2110501/) | Seafood Combo Noodle Soup | existing | seafoodNoodles |
| [2110502](https://xbgd.pid.im/cooking/2110502/) | Spicy Lobster Soup | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110503](https://xbgd.pid.im/cooking/2110503/) | Chilled Fruit Noodles | existing | fruitNoodles |
| [2110504](https://xbgd.pid.im/cooking/2110504/) | Four Seasons Soup | existing | seasonsSoup |
| [2110505](https://xbgd.pid.im/cooking/2110505/) | Spring Noodle Soup | existing | sunnyNoodles |
| [2110506](https://xbgd.pid.im/cooking/2110506/) | Rice Cake Noodles with Veggies & Mushrooms | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2110507](https://xbgd.pid.im/cooking/2110507/) | Veggie Soba | existing | vegNoodles |
| [2110508](https://xbgd.pid.im/cooking/2110508/) | Dreamy Tomato Noodle Soup | added | Notebook formula and p07 cooking acquisition; p04 station and ingredient groups match. |
| [2140010](https://xbgd.pid.im/cooking/2140010/) | Homestyle Blend | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140011](https://xbgd.pid.im/cooking/2140011/) | Rare Blend | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140012](https://xbgd.pid.im/cooking/2140012/) | Dreamy Blend | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140013](https://xbgd.pid.im/cooking/2140013/) | Homestyle Mixed Grill | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140014](https://xbgd.pid.im/cooking/2140014/) | Rare Mixed Grill | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140015](https://xbgd.pid.im/cooking/2140015/) | Dreamy Mixed Grill | quality-family | One of three quality outcomes in each of three free-cooking families (p04). |
| [2140020](https://xbgd.pid.im/cooking/2140020/) | Miracle Feast Stew | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140021](https://xbgd.pid.im/cooking/2140021/) | Miracle Feast Mega Skewer | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140022](https://xbgd.pid.im/cooking/2140022/) | Miracle Feast Bountiful Rice | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140023](https://xbgd.pid.im/cooking/2140023/) | Miracle Feast Blazing Stir-Fry | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140024](https://xbgd.pid.im/cooking/2140024/) | Miracle Feast Dessert Tower | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140025](https://xbgd.pid.im/cooking/2140025/) | Miracle Feast Claypot Soup | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140026](https://xbgd.pid.im/cooking/2140026/) | Miracle Feast Golden Fry Bowl | chance-result | Chance result by dish category, not independently selected (p04). |
| [2140027](https://xbgd.pid.im/cooking/2140027/) | Miracle Feast Barrel Punch | chance-result | Chance result by dish category, not independently selected (p04). |
| [2110337](https://xbgd.pid.im/cooking/2110337/) | Strawberry Mousse Cake | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110338](https://xbgd.pid.im/cooking/2110338/) | Sunny Pineapple Cake | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110339](https://xbgd.pid.im/cooking/2110339/) | Golden Wheat Cake | unconfirmed | Category or difficulty not corroborated; no verified independent unlock. |
| [2110341](https://xbgd.pid.im/cooking/2110341/) | Celebration Cake | unconfirmed | No matched cooking acquisition in release dish index. |
| [2140000](https://xbgd.pid.im/cooking/2140000/) | Mysterious Tea | unconfirmed | No matched cooking acquisition in release dish index. |
| [2140001](https://xbgd.pid.im/cooking/2140001/) | Mysterious Dish | unconfirmed | No matched cooking acquisition in release dish index. |
| [2140003](https://xbgd.pid.im/cooking/2140003/) | Mysterious Juice | unconfirmed | No matched cooking acquisition in release dish index. |
| [2140004](https://xbgd.pid.im/cooking/2140004/) | Mysterious Baked Treat | unconfirmed | No matched cooking acquisition in release dish index. |
| [2140101](https://xbgd.pid.im/cooking/2140101/) | Grain Porridge | same-dish | Same named dish and slots; separate secret unlock not corroborated. |
