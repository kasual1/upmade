/**
 * The kit of "/" (content/landing/infinite.ts): the components it renders, and only those, because what is here ships
 * with the page (kit.ts). Using a section type, media or agent the page did not use yet means one import and one line
 * here; the build names what is missing.
 */
import type { infinitePage } from "../../../content/landing/infinite";
import type { KitFor } from "../kit";
import Hero from "../sections/Hero";
import FeatureGrid from "../sections/FeatureGrid";
import Showcase from "../sections/Showcase";
import Faq from "../sections/Faq";
import DomCanvas from "../media/DomCanvas";
import CodeTyper from "../media/CodeTyper";
import StarBoard from "../media/StarBoard";
import ToolCycleDemo from "../../Agents/demos/toolCycle";
import KeyDemo from "../../Agents/demos/key";
import HandoffDemo from "../../Agents/demos/handoff";
import ShapeShiftDemo from "../../Agents/demos/shapeShift";
import ControlPanelDemo from "../../Agents/demos/controlPanel";
import DevicesDemo from "../../Agents/demos/devices";
import BookDemo from "../../Agents/demos/book";
import JugglerDemo from "../../Agents/demos/juggler";
import FrameworkSignDemo from "../../Agents/demos/frameworkSign";
import CyclingGlassesDemo from "../../Agents/demos/cyclingGlasses";

export const infiniteKit = {
  name: "LandingPage/kits/infinite.ts",
  sections: { hero: Hero, featureGrid: FeatureGrid, showcase: Showcase, faq: Faq },
  media: { domCanvas: DomCanvas, codeTyper: CodeTyper, starBoard: StarBoard },
  agents: {
    // hero
    toolCycle: ToolCycleDemo,
    // feature grid
    key: KeyDemo,
    handoff: HandoffDemo,
    shapeShift: ShapeShiftDemo,
    controlPanel: ControlPanelDemo,
    devices: DevicesDemo,
    book: BookDemo,
    // showcase corners
    juggler: JugglerDemo,
    frameworkSign: FrameworkSignDemo,
    cyclingGlasses: CyclingGlassesDemo,
  },
} satisfies KitFor<typeof infinitePage>;
