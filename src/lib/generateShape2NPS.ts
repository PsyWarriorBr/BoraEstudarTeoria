import { FretboardNote } from './music';
import { STRING_TUNING } from './constants';

/**
 * Shifts a set of notes by a number of semitones (frets).
 */
export function transposePositions(notes: FretboardNote[], semitones: number): FretboardNote[] {
    return notes.map(n => ({
        ...n,
        fret: n.fret + semitones
    }));
}

/**
 * Generates a 2-Note-Per-String shape for Pentatonic scales.
 * 
 * Rules:
 * - Use strings 5 -> 1 (Indices 1, 2, 3, 4, 5).
 * - 2 notes per string.
 * - Always prefers the lowest valid position on the neck (closest to nut).
 */
export function generate2NPS(
    pentatonicNotes: number[], // Array of 5 notes (Root, 2, 3, 5, 6 etc.)
    rootNoteIndex: number,     // Original Root (for interval calc)
    patternIndex: number = 1   // 1 to 5
): { notes: FretboardNote[], valid: boolean } {
    
    if (!pentatonicNotes || pentatonicNotes.length === 0) {
        return { notes: [], valid: false };
    }

    // Strategy:
    // Generate on Strings 5 -> 1 (Indices 1, 2, 3, 4, 5)
    const stringIndices = [1, 2, 3, 4, 5];
    
    // Determine Anchor Note based on Pattern Index
    const anchorNoteIndex = (patternIndex - 1) % 5;
    const anchorNote = pentatonicNotes[anchorNoteIndex];
    
    // Find candidates for Anchor on String 5 (Index 1)
    const string5Open = STRING_TUNING[1]; 
    const string5OpenNote = string5Open % 12;
    
    // Base Fret calculation (0-11)
    const baseFret = (anchorNote - string5OpenNote + 12) % 12;
    
    // Generate candidates.
    // Default preference is lowest fret first, but for Pattern 5 we prefer positions >= 12.
    let candidates: number[] = [];
    const c0 = baseFret;
    const c12 = baseFret + 12;
    const c24 = baseFret + 24;
    if (c0 <= 24) candidates.push(c0);
    if (c12 <= 24) candidates.push(c12);
    if (c24 <= 24) candidates.push(c24);
    
    // Sorting strategy:
    // - Patterns 1-4: prefer lowest fret (ascending)
    // - Pattern 5: prefer starting at or beyond fret 12, then ascending
    if (patternIndex === 5) {
        candidates.sort((a, b) => {
            const aScore = a < 12 ? a + 1000 : a;
            const bScore = b < 12 ? b + 1000 : b;
            return aScore - bScore;
        });
    } else {
        candidates.sort((a, b) => a - b);
    }

    // Attempt generation for each candidate
    for (const startFret of candidates) {
        const rotatedNotes = [
            ...pentatonicNotes.slice(anchorNoteIndex),
            ...pentatonicNotes.slice(0, anchorNoteIndex)
        ];
        
        const shape = attemptShape2NPS(rotatedNotes, startFret, stringIndices, rootNoteIndex);
        if (shape.valid) {
            // FOUND A VALID SHAPE.
            // OPTIMIZATION: Check if we can shift it DOWN by 12 semitones 
            // even if the candidate loop didn't catch it (e.g. if baseFret was high).
            // (The candidate list should cover it, but let's be double sure).
            return shape;
        }
    }
    
    return { notes: [], valid: false };
}

function attemptShape2NPS(
    scaleNotes: number[],
    startFret: number,
    stringIndices: number[],
    rootNoteIndex: number
): { notes: FretboardNote[], valid: boolean } {
    const result: FretboardNote[] = [];
    
    let currentScaleIndex = 0; // Index in the scaleNotes array
    let lastMidiPitch = -1;
    
    for (const strIndex of stringIndices) {
        const openNoteMidi = STRING_TUNING[strIndex];
        
        for (let i = 0; i < 2; i++) { // 2 Notes per string
            const targetNoteIndex = scaleNotes[currentScaleIndex % scaleNotes.length];
            let fret = -1;
            let midiPitch = -1;
            
            if (result.length === 0) {
                // First note (Anchor)
                fret = startFret;
                midiPitch = openNoteMidi + fret;
                
                // Double check validity (should match)
                if (midiPitch % 12 !== targetNoteIndex) {
                    return { notes: [], valid: false };
                }
            } else {
                // Find next pitch > lastMidiPitch that matches targetNoteIndex
                // "Manter progressão no braço (não voltar oitava)"
                let p = lastMidiPitch + 1;
                while (p % 12 !== targetNoteIndex) {
                    p++;
                    // Safety break
                    if (p - lastMidiPitch > 24) return { notes: [], valid: false };
                }
                midiPitch = p;
                fret = midiPitch - openNoteMidi;
            }
            
            // "Se não couber até traste 24: recalcular desde o início mantendo shape inteiro"
            // This check causes the current attempt to fail, triggering the next candidate loop in parent.
            if (fret < 0 || fret > 24) {
                return { notes: [], valid: false };
            }
            
            // Calculate interval
            // Simple check: if note is Root, interval 0. Else 1 (just to not be root).
            const interval = (targetNoteIndex === rootNoteIndex) ? 0 : 1;
            
            result.push({
                stringIndex: strIndex,
                fret,
                noteIndex: targetNoteIndex,
                interval
            });
            
            lastMidiPitch = midiPitch;
            currentScaleIndex++;
        }
    }
    
    return { notes: result, valid: true };
}
