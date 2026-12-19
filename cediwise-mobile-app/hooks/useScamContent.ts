import { useEffect, useState } from "react";

import { bundledScamContent, loadScamContent, type ScamContent } from "@/utils/scamContent";

/**
 * The scam and fraud game content. Renders the bundled copy at once, then swaps in
 * the newest saved copy when it loads.
 */
export function useScamContent(): ScamContent {
  const [content, setContent] = useState<ScamContent>(bundledScamContent);

  useEffect(() => {
    let active = true;
    void loadScamContent().then((next) => {
      if (active) setContent(next);
    });
    return () => {
      active = false;
    };
  }, []);

  return content;
}
