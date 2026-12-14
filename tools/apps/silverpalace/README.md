# Silver Palace city map

The local preview uses client build 1.0.0.25 (UE 5.4). Use UEX with a private
profile for the installation and matching SilverPalace.usmap. Keep profiles
and raw exports outside the repository. No process dump is needed to rebuild.

1. Export the following paths under SilverPalace/Content/TableData/Binary/Client
   (each name ends in .data). The two point template tables come from Content/Paks;
   the remaining tables are in Saved/PersistentDownloadDir/Paks. Overlay the latter
   on the former in one export tree.

   - p_savepointtemplatetable, p_teleportpointtemplatetable
   - c_maptable, c_maptile_sp, c_maplandmark, c_poiflag, c_claim
   - p_collectiontable, p_worldcollectobjtable, c_collectionenrichmentarea
   - c_interactingobjectentrytable, c_interactingactortypetable
   - p_functionalnpctable_main, p_ductinstanceobject, c_taskpersistenttable_poiquest
   - p_patrolmonsterclustertable, p_lockinstancetable, p_tasksteps_poiquest,
     p_taskactions_poiquest

   Also export SilverPalace/Content/LogicRes/DevelopGame/Puzzles as JSON.
   Resolve the collection unlock parameter against the patrol group, task
   step or lock instance. For task steps, use the required action reference
   (not the quest ID) to identify the puzzle or dynamic encounter. Puzzle
   positions are activity anchors, not individual movable object locations.

2. Mount the installation including the base global container. Export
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
instance maps. Quest pins use the earliest positioned step for each quest,
not necessarily its activation point. Progress is device-local and keyed by
source and instance ID. Co-located records can represent separate actions.
The reference export yields 4,489 records, 4,298 distinct XYZ positions and
382 chests (193 small, 125 medium, 34 large and 30 sky).
