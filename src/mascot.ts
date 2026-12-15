// Spri mascot artwork (src/assets/mascot, 512×512 SVGs), imported as URLs so Vite fingerprints and caches them.
import base from "./assets/mascot/spri-base.svg?url";
import happy from "./assets/mascot/spri-happy.svg?url";
import celebrate from "./assets/mascot/spri-celebrate.svg?url";
import sad from "./assets/mascot/spri-sad.svg?url";
import thinking from "./assets/mascot/spri-thinking.svg?url";
import empty from "./assets/mascot/spri-empty.svg?url";
import onboarding from "./assets/mascot/spri-onboarding.svg?url";
import error from "./assets/mascot/spri-error.svg?url";
import avatar from "./assets/mascot/spri-avatar.svg?url";
import mark from "./assets/mascot/spri-mark.svg?url"; // head only, 276×368, for the sidebar logo

export const MASCOT = { base, happy, celebrate, sad, thinking, empty, onboarding, error, avatar, mark } as const;
export type MascotName = keyof typeof MASCOT;
