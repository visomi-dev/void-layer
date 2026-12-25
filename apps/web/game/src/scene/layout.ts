// Where combatants stand on the stage. Kept free of the renderer so content checks can read it.

/** Horizontal feet positions per side, front of the line first. A side holds no more combatants than this. */
export const stageSlots = { party: [100, 48], enemy: [220, 272] } as const;
