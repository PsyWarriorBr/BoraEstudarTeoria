export const NOTES = [
  "Do", "Do#", "Re", "Re#", "Mi", "Fa", "Fa#", "Sol", "Sol#", "La", "La#", "Si"
];

// MIDI for Standard Tuning (E2, A2, D3, G3, B3, E4)
// E2 = 40 (Low E - 6th String)
// A2 = 45 (5th String)
// D3 = 50 (4th String)
// G3 = 55 (3th String)
// B3 = 59 (2nd String)
// E4 = 64 (High E - 1st String)

// NEW CONVENTION: Index 0 = Low E (6th), Index 5 = High E (1st)
// Prompt Requirement: "stringIndex 0 = 6ª corda (Mi grave)"
export const STRING_TUNING = [40, 45, 50, 55, 59, 64]; 
// Index 0: 40 (E2)
// Index 1: 45 (A2)
// Index 2: 50 (D3)
// Index 3: 55 (G3)
// Index 4: 59 (B3)
// Index 5: 64 (E4)

export const FRET_COUNT = 24;
export const STRINGS_COUNT = 6;
