/**
 * The date of the timeline toolbar: one button with the icon and the date (2027-01-02).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { installFakeDom } from "../../../shared/test/helpers/fakeDom.js";

installFakeDom();
const { TimelineToolbar } = await import("../src/ui/TimelineToolbar.js");

test("a click on the date button changes its mode; the date is in the button and its hint", async () => {
  let mode = "center";
  const api = Object.assign(new EventTarget(), {
    getRange: () => ({ start: new Date("1900-01-01"), end: new Date("2000-01-01") }),
    toggleDateMode: () => (mode = mode === "center" ? "range" : "center")
  });
  const host = document.createElement("div");
  const container = document.createElement("div");
  host.append(container);
  const toolbar = new TimelineToolbar({ api, settings: { dateMode: "center" } });
  toolbar.mount(container);
  api.dispatchEvent(new Event("heurist-timeline-ready"));
  const button = host.querySelector(".htl-date-box");
  assert.equal(button.tagName.toLowerCase(), "button");
  const date = button.querySelector(".htl-date");
  const central = date.textContent;
  assert.ok(central);
  assert.ok(button.title.startsWith(central) && button.title.includes("Central date"));
  button.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(mode, "range");
  assert.notEqual(date.textContent, central);
  assert.ok(button.title.startsWith(date.textContent) && button.title.includes("Current range"));
  toolbar.destroy();
});
