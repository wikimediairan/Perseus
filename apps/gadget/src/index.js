import "./index.css";
import { Gadget } from "./controller.js";
import { sourceWikiFromHost } from "./wiki.js";

if (typeof window !== "undefined" && window.mw && window.document) {
  if (
    sourceWikiFromHost(window.location.hostname) &&
    !document.getElementById("perseus-gadget-root")
  ) {
    window.mw.loader.using(["mediawiki.util"]).then(
      () => {
        if (document.getElementById("perseus-gadget-root")) return;
        try {
          new Gadget(window).mount();
        } catch (error) {
          window.mw.log.error("Perseus Gadget could not start", error);
        }
      },
      (error) => {
        window.mw.log.error("Perseus Gadget dependency failed", error);
      },
    );
  }
}
