/**
 * How fast catch games run: 1 normally. Record perk "Wobble" (2026-12-14, the user's Medium spice):
 * a wobbled game runs PERKS.wobblePace times faster. RadarLock sets it when a wobble starts and puts
 * it back when the dialog closes; every game reads it each frame (ticker games multiply their step
 * by it) or when it (re)starts a tween (the radar sweeps).
 */
let pace = 1;
export const gamePace = () => pace;
export const setGamePace = (p: number) => {
  pace = p;
};
