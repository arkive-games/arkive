package core_test

import (
	"fmt"
	"net/http"
	"testing"
)

func TestUnifiedModerationCasesTrustAndNotifications(t *testing.T) {
	h := newHarness(t)

	site := h.registerAndLogin("modsite", "modsite@example.com", "hunter2hunter2")
	h.promoteToSiteAdmin(site)

	palMod := h.registerAndLogin("palmod", "palmod@example.com", "hunter2hunter2")
	if res := h.grantRole(site, "palworld", h.uidOf(palMod), "game_moderator"); res.status != http.StatusOK {
		t.Fatalf("grant palworld mod = %d: %s", res.status, res.body)
	}
	aionMod := h.registerAndLogin("aionmod", "aionmod@example.com", "hunter2hunter2")
	if res := h.grantRole(site, "aion2", h.uidOf(aionMod), "game_moderator"); res.status != http.StatusOK {
		t.Fatalf("grant aion2 mod = %d: %s", res.status, res.body)
	}

	author := h.registerAndLogin("newauthor", "newauthor@example.com", "hunter2hunter2")
	reporter := h.registerAndLogin("reporter", "reporter@example.com", "hunter2hunter2")
	h.trustForContent(reporter)

	// New author submits a Palworld forum post; it enters pending moderation.
	res := h.do(http.MethodPost, "/forum/posts", map[string]any{
		"channel": "games", "title": "Pending Guide", "body": "Initial guide content.", "gameIds": []string{"palworld"},
	}, withBearer(author))
	if res.status != http.StatusOK {
		t.Fatalf("create pending post = %d: %s", res.status, res.body)
	}
	postNo := int64(res.data(t)["postNo"].(float64))

	// Pending post is hidden from public reads.
	if r := h.do(http.MethodGet, fmt.Sprintf("/forum/posts/%d", postNo), nil); r.status != http.StatusNotFound {
		t.Fatalf("pending post public read = %d, want 404", r.status)
	}

	// Palworld moderator sees the pending unit; AION2 moderator does not.
	palUnits := h.do(http.MethodGet, "/moderation/units?state=pending", nil, withBearer(palMod))
	if palUnits.status != http.StatusOK {
		t.Fatalf("palMod list units = %d: %s", palUnits.status, palUnits.body)
	}
	unitsList, _ := palUnits.data(t)["results"].([]any)
	if len(unitsList) != 1 {
		t.Fatalf("palMod pending units = %d, want 1", len(unitsList))
	}
	unit := unitsList[0].(map[string]any)
	unitID := unit["id"].(string)

	aionUnits := h.do(http.MethodGet, "/moderation/units?state=pending", nil, withBearer(aionMod))
	if list, _ := aionUnits.data(t)["results"].([]any); len(list) != 0 {
		t.Fatalf("aionMod should see 0 palworld units, got %d", len(list))
	}

	// Reject with a serious violation; author gets restricted and notified.
	if r := h.do(http.MethodPost, "/moderation/units/"+unitID+"/decision", map[string]any{
		"expectedRevision": 1, "decision": "reject", "classification": "serious",
		"qualificationCredit": false, "reason": "Confirmed spam link.", "evidence": "Matched scam URL.",
	}, withBearer(palMod)); r.status != http.StatusOK {
		t.Fatalf("reject unit = %d: %s", r.status, r.body)
	}

	// Author sees the private decision with an appeal deadline and receives a notification.
	myDecisions := h.do(http.MethodGet, "/moderation/me/decisions", nil, withBearer(author))
	if myDecisions.status != http.StatusOK {
		t.Fatalf("list own decisions = %d: %s", myDecisions.status, myDecisions.body)
	}
	decRows, _ := myDecisions.data(t)["results"].([]any)
	if len(decRows) != 1 {
		t.Fatalf("own decisions = %d, want 1", len(decRows))
	}
	if decRows[0].(map[string]any)["appealDeadline"] == nil {
		t.Fatal("expected persisted appealDeadline on rejected decision")
	}

	// Unrelated user cannot appeal; author appeals once and duplicate is rejected with 409.
	if r := h.do(http.MethodPost, "/moderation/cases/appeals", map[string]any{
		"unitId": unitID, "reason": "Not mine.",
	}, withBearer(reporter)); r.status != http.StatusForbidden {
		t.Fatalf("stranger appeal = %d, want 403", r.status)
	}
	appealRes := h.do(http.MethodPost, "/moderation/cases/appeals", map[string]any{
		"unitId": unitID, "reason": "Link was to official wiki.", "evidence": "Verified domain.",
	}, withBearer(author))
	if appealRes.status != http.StatusCreated {
		t.Fatalf("create appeal = %d: %s", appealRes.status, appealRes.body)
	}
	caseID := appealRes.data(t)["id"].(string)
	if dup := h.do(http.MethodPost, "/moderation/cases/appeals", map[string]any{
		"unitId": unitID, "reason": "Second appeal.",
	}, withBearer(author)); dup.status != http.StatusConflict {
		t.Fatalf("duplicate appeal = %d, want 409", dup.status)
	}

	// Scoped case listing & forbidden role check on decision.
	if r := h.do(http.MethodGet, "/moderation/cases?kind=appeals&caseState=open", nil, withBearer(author)); r.status != http.StatusForbidden {
		t.Fatalf("ordinary user listing cases = %d, want 403", r.status)
	}
	if r := h.do(http.MethodPost, "/moderation/cases/"+caseID+"/decision", map[string]any{
		"expectedRevision": 1, "outcome": "overturned", "reason": "Wrong scope.",
	}, withBearer(aionMod)); r.status != http.StatusForbidden {
		t.Fatalf("unrelated game mod deciding palworld appeal = %d, want 403", r.status)
	}
	if r := h.do(http.MethodPost, "/moderation/cases/"+caseID+"/decision", map[string]any{
		"expectedRevision": 99, "outcome": "overturned", "reason": "Stale revision.",
	}, withBearer(site)); r.status != http.StatusConflict {
		t.Fatalf("stale case decision = %d, want 409", r.status)
	}

	// Site admin overturns appeal: post becomes public, violation overturned, author notified with unit & case IDs.
	overturnRes := h.do(http.MethodPost, "/moderation/cases/"+caseID+"/decision", map[string]any{
		"expectedRevision": 1, "outcome": "overturned", "reason": "Verified legitimate wiki link.",
	}, withBearer(site))
	if overturnRes.status != http.StatusOK {
		t.Fatalf("overturn appeal = %d: %s", overturnRes.status, overturnRes.body)
	}
	if r := h.do(http.MethodGet, fmt.Sprintf("/forum/posts/%d", postNo), nil); r.status != http.StatusOK {
		t.Fatalf("restored post public read = %d, want 200", r.status)
	}

	// Check author inbox carries the appeal outcome notification linked to unit + case.
	inbox := h.do(http.MethodGet, "/notifications?kind=system", nil, withBearer(author))
	if inbox.status != http.StatusOK {
		t.Fatalf("author inbox = %d: %s", inbox.status, inbox.body)
	}
	notifRows, _ := inbox.data(t)["results"].([]any)
	foundCaseNotice := false
	for _, raw := range notifRows {
		n := raw.(map[string]any)
		if n["moderationCaseId"] == caseID && n["moderationUnitId"] == unitID {
			foundCaseNotice = true
		}
	}
	if !foundCaseNotice {
		t.Fatalf("expected appeal outcome notification linking unit %s and case %s, got %v", unitID, caseID, notifRows)
	}

	// Unified report on published unit does not hide it.
	reportRes := h.do(http.MethodPost, "/moderation/cases/reports", map[string]any{
		"unitId": unitID, "reason": "Check formatting",
	}, withBearer(reporter))
	if reportRes.status != http.StatusCreated {
		t.Fatalf("create report = %d: %s", reportRes.status, reportRes.body)
	}
	reportID := reportRes.data(t)["id"].(string)
	if r := h.do(http.MethodGet, fmt.Sprintf("/forum/posts/%d", postNo), nil); r.status != http.StatusOK {
		t.Fatalf("reporting alone hid content: %d", r.status)
	}
	if r := h.do(http.MethodPost, "/moderation/cases/"+reportID+"/decision", map[string]any{
		"expectedRevision": 1, "outcome": "dismissed", "reason": "Formatting is fine.",
	}, withBearer(palMod)); r.status != http.StatusOK {
		t.Fatalf("dismiss report = %d: %s", r.status, r.body)
	}

	// Trust governance is site-admin only.
	if r := h.do(http.MethodGet, "/moderation/trust", nil, withBearer(palMod)); r.status != http.StatusForbidden {
		t.Fatalf("game mod listing trust = %d, want 403", r.status)
	}
	trustList := h.do(http.MethodGet, "/moderation/trust", nil, withBearer(site))
	if trustList.status != http.StatusOK {
		t.Fatalf("site admin listing trust = %d: %s", trustList.status, trustList.body)
	}

	// Verify author's email so admin can grant, restrict, and restore trust.
	authorID := h.do(http.MethodGet, "/users/me", nil, withBearer(author)).data(t)["id"].(string)
	if _, err := h.pool.Exec(t.Context(), `UPDATE core.users SET is_verified = true WHERE id = $1`, authorID); err != nil {
		t.Fatalf("verify author: %v", err)
	}
	var authorTrust map[string]any
	for _, raw := range h.do(http.MethodGet, "/moderation/trust?pageSize=50", nil, withBearer(site)).data(t)["results"].([]any) {
		row := raw.(map[string]any)
		if row["id"] == authorID {
			authorTrust = row
			break
		}
	}
	if authorTrust == nil {
		t.Fatalf("author %s not found in trust list", authorID)
	}
	rev := int64(authorTrust["revision"].(float64))

	// Game moderator cannot change trust.
	if r := h.do(http.MethodPost, "/moderation/trust/"+authorID+"/decision", map[string]any{
		"expectedRevision": rev, "action": "grant", "reason": "Unauthorized grant.",
	}, withBearer(palMod)); r.status != http.StatusForbidden {
		t.Fatalf("game mod changing trust = %d, want 403", r.status)
	}

	// Site admin grants trust, restricts with hold, then restores with audited reason.
	grantRes := h.do(http.MethodPost, "/moderation/trust/"+authorID+"/decision", map[string]any{
		"expectedRevision": rev, "action": "grant", "reason": "Established contributor.",
	}, withBearer(site))
	if grantRes.status != http.StatusOK {
		t.Fatalf("grant trust = %d: %s", grantRes.status, grantRes.body)
	}
	rev = int64(grantRes.data(t)["revision"].(float64))

	// Stale revision fails with 409.
	if r := h.do(http.MethodPost, "/moderation/trust/"+authorID+"/decision", map[string]any{
		"expectedRevision": rev - 1, "action": "restrict", "reason": "Stale.",
	}, withBearer(site)); r.status != http.StatusConflict {
		t.Fatalf("stale trust update = %d, want 409", r.status)
	}

	restrictRes := h.do(http.MethodPost, "/moderation/trust/"+authorID+"/decision", map[string]any{
		"expectedRevision": rev, "action": "restrict", "reason": "Temporary hold for audit.",
	}, withBearer(site))
	if restrictRes.status != http.StatusOK {
		t.Fatalf("restrict trust = %d: %s", restrictRes.status, restrictRes.body)
	}
	rev = int64(restrictRes.data(t)["revision"].(float64))

	restoreRes := h.do(http.MethodPost, "/moderation/trust/"+authorID+"/decision", map[string]any{
		"expectedRevision": rev, "action": "restore", "reason": "Audit cleared.",
	}, withBearer(site))
	if restoreRes.status != http.StatusOK {
		t.Fatalf("restore trust = %d: %s", restoreRes.status, restoreRes.body)
	}
	audit, _ := restoreRes.data(t)["audit"].([]any)
	if len(audit) != 3 {
		t.Fatalf("expected 3 trust audit entries (grant, restrict, restore), got %d", len(audit))
	}
}
