# Silver Palace city map

The local preview uses client build 1.0.0.25 (UE 5.4). Use UEX with a private
profile for the installation and matching SilverPalace.usmap. Use the generic GAME_UE5_4 profile for this build. Keep profiles
and raw exports outside the repository. No process dump is needed to rebuild.

1. Export the following paths under SilverPalace/Content/TableData/Binary/Client
   (each name ends in .data). The two point template tables come from Content/Paks;
   the remaining tables are in Saved/PersistentDownloadDir/Paks. Overlay the latter
   on the former in one export tree.

   Export the client directory explicitly with --only. The base archive contains raw tables, so a package-only doctor check can report no packages even when the tables are available. Mount the common parent of Content and Saved for the combined export.

   - p_savepointtemplatetable, p_teleportpointtemplatetable
   - c_maptable, c_maptile_sp, c_maplandmark, c_poiflag, c_claim
   - p_collectiontable, p_worldcollectobjtable, c_collectionenrichmentarea
   - c_interactingobjectentrytable, c_interactingactortypetable
   - p_functionalnpctable_main, p_ductinstanceobject, c_taskpersistenttable_poiquest
   - p_patrolmonsterclustertable, c_monsterinfotable, p_gametimetable
   - p_lockinstancetable, p_tasksteps_poiquest,
     p_taskactions_poiquest

   Also export SilverPalace/Content/LogicRes/DevelopGame/Puzzles as JSON.
   Resolve the collection unlock parameter against the patrol group, task
   step or lock instance. For task steps, use the required action reference
   (not the quest ID) to identify the puzzle or dynamic encounter. Puzzle
   positions are activity anchors, not individual movable object locations.

   Export these JSON tables under SilverPalace/Content/LogicRes:

   - DevelopGame/NPCMonster/DataTable: PatrolMonsterTypeTable,
     PatrolMonsterClusterTable and PatrolMonsterClusterTemplateTable
   - Configs/Data: DT_BattleArea_NoReparam, DT_BattleMonster and
     DT_BattleMonsterInstance

   Match patrols by ClusterID and use the linked BattleAreaID for the
   world-space center. Skip missing groups and areas. Task encounters
   use SystemType 11 placement records and their template rosters.
   Count configured patrol members only, excluding later battle waves.

   Export c_zh, c_en, c_task_zh, c_task_en, c_startup_zh, c_startup_en,
   c_zonedata, c_regiondata, c_subregiondata, c_functionalnpcinfo,
   c_ductinfotable, c_collectionbookcontenttable, c_itemuitable,
   p_droptable_system, c_tasktaskuitable_poi, p_taskslist_poiquest,
   c_tasktaskuitable, c_taskpersistenttable_questmain, p_tasksteps_questmain,
   and p_taskactions_questmain from the same client directory.

2. Mount the installation including the base global container. Export
   SilverPalace/Content/LogicRes/DevelopGame/WorldSubRegion/DT_WorldSubRegionDataTable
   as JSON. Region rectangles are offsets from OriginData in meters; world
   positions are centimeters. A collection's BlockID may be its surface address
   while ClientBlockID identifies a sewer location. Export
   SilverPalace/Content/UI/Common/Atlas/Sprites/CommonSubModule/MapUI/CBT2_Map
   as PNG. From the repository root run:

   ```powershell
   uv run --project tools python tools/apps/silverpalace/build.py <export>/SilverPalace/Content frontend/apps/silverpalace/public/data frontend/apps/silverpalace/public/resource
   pnpm -C frontend dev:silverpalace
   ```

The resource-silverpalace direct-upload project takes the data and resource
directories together with this tool's edgeone.json at the upload root. Its
two public subpaths are the bases in the production workflow.

The two output directories are ignored and included by Vite for standalone
local builds. For separate artifact hosts set VITE_DATA_BASE_URL and
VITE_RESOURCE_BASE_URL and generate to those repositories instead.

The map uses raw world coordinates. Tile IDs occupy columns 2–7 and rows 2–5
of the 10 by 8 grid. Crop the empty border before deriving bounds from the
center and 39.0625 world units per pixel. Both axes increase with image position.
Check the river, station and eastern peninsula after updating the export.

Use the actor class to distinguish chest sizes, safes and mailboxes.
Scene 100 includes some collectibles with a separate client scene (103–106).
They share the city transform; display their layer and Z. Exclude unrelated
instance maps. Prefer the UI POI_Point, then a same-world objective. Keep
unnamed persistent anchors and story stages as reference points only. The
aliases preserve saved progress for retired flags and duplicate pins.
The reference export yields 5,065 points, including all 19 landmarks,
85 distinct Cognito Pins, 333 named event positions, 382 chests and
317 monster groups (244 patrols, 21 event groups and 52 story groups).
