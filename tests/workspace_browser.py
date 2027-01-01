"""Run against a local Vite server with Python Playwright and Chromium.

GUMMER_URL defaults to http://127.0.0.1:5173. The test uses an isolated
offline browser context and the built-in Emberwilds campaign.
"""
import os
from playwright.sync_api import sync_playwright


def check(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    page.set_default_timeout(6000)
    page.goto(os.getenv("GUMMER_URL", "http://127.0.0.1:5173") + "/?offline=1")
    page.get_by_text("The Emberwilds", exact=True).first.click(timeout=20000)
    click = page.click
    find = page.locator

    def drag(selector, x, y, cancel=False):
        box = find(selector).bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
        page.mouse.move(x, y, steps=10)
        assert find(".dropPreview").is_visible()
        if cancel:
            page.keyboard.press("Escape")
        page.mouse.up()

    def split():
        assert find(".right .dockGroup:visible").count() == 2
        assert find(".right .turnTracker").is_visible()
        assert find(".right #chatPanel").is_visible()

    assert find(".activityRail").bounding_box()["x"] == 0
    click("#playMode")
    find(".playfield canvas").first.wait_for()
    drag("[data-activity=combat]", 1180, 145)
    split()
    click("#noteMode")
    split()
    for step in ["Choose combatants", "Set initiative", "Roll remaining", "Begin", "Next"]:
        find(".turnTracker button").filter(has_text=step).first.click()
    turn = find('.turnTracker [role="status"]').inner_text()
    click("[data-activity=entities]")
    drag("[data-tab=entities]", 710, 842, cancel=True)
    assert find(".right [data-tab=entities]").is_visible()
    drag("[data-tab=entities]", 710, 842)
    assert find(".bottom [data-tab=entities]").is_visible()
    drag("[data-tab=entities]", 570, 303)
    assert find('[data-dock="float"] [data-tab=entities]').is_visible()
    drag("[data-tab=entities]", 49, 65)
    assert find(".left [data-tab]").all_text_contents() == ["Entity Browser", "Navigation"]
    click("[data-activity=navigation]")
    click("#playMode")
    split()
    assert find('.turnTracker [role="status"]').inner_text() == turn
    page.wait_for_timeout(500)  # Debounced local workspace save
    page.reload()
    page.get_by_text("The Emberwilds", exact=True).first.click()
    split()
    page.dblclick("[data-tab=combat]")
    assert find(".fullGroup").count() == 1
    page.keyboard.press("Escape")
    click('[title="Workspace settings"]')
    find(".panelMenu").get_by_text("Reset workspace layout").click()
    assert find(".right .dockGroup:visible").count() == 1
    click(".activityRail", button="right", position={"x": 5, "y": 450})
    page.get_by_role("menuitem", name="Move activity bar to right").click()
    assert find(".activityRail").bounding_box()["x"] > 1300
    click(".activityRail", button="right", position={"x": 5, "y": 450})
    page.get_by_role("menuitem", name="Move activity bar to left").click()
    mark = find("#brand span").bounding_box()
    assert find("#perspective").bounding_box()["x"] - mark["x"] - mark["width"] >= 20
    click("#dice")
    find(".diceMini").wait_for()
    page.keyboard.press("Escape")
    page.evaluate("""() => {
      window.dieHits = 0
      const start = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function(...args) {
        window.dieHits++
        return start.apply(this, args)
      }
    }""")
    click("#dice", button="right")
    find(".diePreview canvas").wait_for()
    click('[title="Ember"]')
    find(".finishes").get_by_text("Marble").click()
    click("#tumble")
    page.wait_for_function("window.dieHits >= 4")
    find(".diceStudio").get_by_text("Save dice settings").click()
    find("#dice").focus()
    page.keyboard.press("Shift+F10")
    assert find("#colorName").inner_text() == "Ember"
    assert find(".finishes [aria-pressed=true]").inner_text() == "Marble"
    click("#discardDice")
    click("#dice")
    find(".diceMini input").fill("d10")
    page.evaluate("window.dieHits = 0")
    click(".diceMini .accent")
    page.wait_for_function("window.dieHits >= 4")
    if not find(".chatLog").is_visible():
        click("[data-activity=chat]")
    find(".chatLog").get_by_text("1d10", exact=False).first.wait_for()
    click("#noteMode")
    assert find("#documents i[data-lucide]").count() == 0
    if not find(".packageTree").first.evaluate("el=>el.open"):
        click(".packageTree summary")
    find(".packageTree").get_by_text("Character Options", exact=False).first.click()
    find("#content").get_by_text("Acrobatic Movement", exact=True).first.click()
    assert "Portrait" not in find("#content").inner_text()
    assert find(".ruleTools svg").count() >= 3
    first, second = [button.bounding_box() for button in find(".libraryCrumbs button").all()]
    assert first["x"] + first["width"] <= second["x"]
    click('[aria-label="Back to database"]')
    find(".databasePage h2").first.wait_for()
    for width in [1440, 650]:
        page.set_viewport_size({"width": width, "height": 850})
        box = find("#quickOpen").bounding_box()
        assert abs(box["x"] + box["width"] / 2 - width / 2) < 1
    click('[title="Help & shortcuts"]')
    assert "Quick open" in find("dialog[open]").inner_text()
    page.keyboard.press("Escape")
    click("#brand", button="right")
    assert find("#logos").is_visible()
    page.keyboard.press("Escape")
    click("#brand")
    assert find("#home").is_visible()
    assert not errors, errors


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM"))
        check(browser.new_page(viewport={"width": 1440, "height": 850}))
        browser.close()
