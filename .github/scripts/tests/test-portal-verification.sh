# Keep these tests with the selector: an edit under frontend/ triggers a site release.
# Exercise the same raw, NUL-delimited Git records used by the push selector.
node --input-type=module -e '
  import assert from "node:assert/strict"
  import { pathToFileURL } from "node:url"
  const { isPortalVerification, deploymentScope } = await import(pathToFileURL(process.env.SCRIPTS_DIR + "/moderation-deploy-scope.mjs"))
  const base = "412c7274e9879727d4f877402d1ca32bf9420791"
  const proof = "4a2fed027362323fe84c594f81405e805058fb49"
  const record = (a, b) => `:100644 100644 ${a} ${b} M\0frontend/apps/meta/index.html\0`
  const add = record(base, proof), undo = record(proof, base)
  assert.ok(isPortalVerification(add))
  assert.ok(isPortalVerification(undo))
  for (const change of [add + undo, add.replace("meta/", "palworld/"), add.replace("100644", "120000"),
    add.replace(proof, "0".repeat(40)), undo.replace(base, "f".repeat(40)), ""]) {
    assert.equal(isPortalVerification(change), false)
  }
  assert.equal(deploymentScope("workflow_dispatch"), "all")
  assert.equal(deploymentScope("push", "0".repeat(40), proof), "all")
'
assert_status 0 "$?" "only the reviewed portal verification edit and undo qualify"
