/**
 * The kit of "/agentic" (content/landing/agentic.ts): the components it renders, and only those, because what is here
 * ships with the page (kit.ts). Using a section type, media or agent the page did not use yet means one import and
 * one line here; the build names what is missing.
 */
import type { agenticPage } from "../../../content/landing/agentic";
import type { KitFor } from "../kit";
import AgentHero from "../sections/AgentHero";
import FeatureGrid from "../sections/FeatureGrid";
import Showcase from "../sections/Showcase";
import Faq from "../sections/Faq";
import FramesDemo from "../media/FramesDemo";
import SkillTerminal from "../media/SkillTerminal";
import Themes from "../media/Themes";
import KeyDemo from "../../Agents/demos/key";
import CursorDemo from "../../Agents/demos/cursor";
import PlugDemo from "../../Agents/demos/plug";
import BookDemo from "../../Agents/demos/book";
import WizardDemo from "../../Agents/demos/wizard";
import PainterDemo from "../../Agents/demos/painter";
import BouquetDemo from "../../Agents/demos/bouquetReveal";
import LovestruckDemo from "../../Agents/demos/lovestruck";
import HatSwapDemo from "../../Agents/demos/hatSwap";
import { familyDemo } from "./family";

export const agenticKit = {
  name: "LandingPage/kits/agentic.ts",
  sections: { agentHero: AgentHero, featureGrid: FeatureGrid, showcase: Showcase, faq: Faq },
  media: { framesDemo: FramesDemo, skillTerminal: SkillTerminal, themes: Themes },
  agents: {
    // the hero's crew (the squircle is also the skill terminal's banner agent)
    squircle: familyDemo("squircle"),
    circle: familyDemo("circle"),
    triangle: familyDemo("triangle"),
    pill: familyDemo("pill"),
    bullet: familyDemo("bullet"),
    // feature grid
    key: KeyDemo,
    cursor: CursorDemo,
    plug: PlugDemo,
    book: BookDemo,
    wizard: WizardDemo,
    painter: PainterDemo,
    // showcase corners
    bouquetReveal: BouquetDemo,
    lovestruck: LovestruckDemo,
    hatSwap: HatSwapDemo,
  },
} satisfies KitFor<typeof agenticPage>;
