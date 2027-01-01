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
    drag("[data-tab=entities]", 8, 65)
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
